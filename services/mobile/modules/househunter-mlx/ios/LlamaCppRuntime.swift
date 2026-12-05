#if targetEnvironment(simulator)
import Foundation
import llama

private enum LlamaCppModelStorage {
  static let modelFilename = "gemma-4-E2B-it-Q4_0.gguf"
  static let expectedSize: Int64 = 2_841_481_184
  static let downloadURL =
    "https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF/resolve/2a8538c2e2d4687953a86c422c7c623cfd022880/gemma-4-E2B-it-Q4_0.gguf?download=true"

  static func modelURL() throws -> URL {
    let supportDirectory = try FileManager.default.url(
      for: .applicationSupportDirectory,
      in: .userDomainMask,
      appropriateFor: nil,
      create: true
    )
    let directory = supportDirectory
      .appendingPathComponent("HouseHunter", isDirectory: true)
      .appendingPathComponent("Gemma4-LlamaCpp", isDirectory: true)
    try FileManager.default.createDirectory(
      at: directory,
      withIntermediateDirectories: true
    )
    var resourceValues = URLResourceValues()
    resourceValues.isExcludedFromBackup = true
    var writableDirectory = directory
    try writableDirectory.setResourceValues(resourceValues)
    return directory.appendingPathComponent(modelFilename)
  }

  static func prepare(
    progressHandler: @escaping @Sendable (Double) -> Void
  ) async throws -> URL {
    let destination = try modelURL()
    if fileSize(at: destination) == expectedSize {
      progressHandler(1)
      return destination
    }

    if fileSize(at: destination) != nil {
      try FileManager.default.removeItem(at: destination)
    }

    let partial = destination.appendingPathExtension("part")
    var partialSize = fileSize(at: partial) ?? 0
    if partialSize == expectedSize {
      try FileManager.default.moveItem(at: partial, to: destination)
      progressHandler(1)
      return destination
    }
    if partialSize > expectedSize {
      try FileManager.default.removeItem(at: partial)
      partialSize = 0
    }

    guard let url = URL(string: downloadURL) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 10,
        userInfo: [NSLocalizedDescriptionKey: "The Gemma 4 download URL is invalid."]
      )
    }
    return try await LlamaModelDownloadDelegate.download(
      from: url,
      to: destination,
      partialFile: partial,
      offset: partialSize,
      expectedSize: expectedSize,
      progressHandler: progressHandler
    )
  }

  private static func fileSize(at url: URL) -> Int64? {
    guard
      let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
      let size = attributes[.size] as? NSNumber
    else {
      return nil
    }
    return size.int64Value
  }
}

private final class LlamaModelDownloadDelegate: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private let destination: URL
  private let partialFile: URL
  private let expectedSize: Int64
  private let progressHandler: @Sendable (Double) -> Void
  private var offset: Int64
  private var receivedBytes: Int64 = 0
  private var fileHandle: FileHandle?
  private var continuation: CheckedContinuation<URL, Error>?
  private var responseError: Error?
  private var hasCompleted = false
  var session: URLSession?

  private init(
    destination: URL,
    partialFile: URL,
    offset: Int64,
    expectedSize: Int64,
    progressHandler: @escaping @Sendable (Double) -> Void,
    continuation: CheckedContinuation<URL, Error>
  ) {
    self.destination = destination
    self.partialFile = partialFile
    self.offset = offset
    self.expectedSize = expectedSize
    self.progressHandler = progressHandler
    self.continuation = continuation
  }

  static func download(
    from url: URL,
    to destination: URL,
    partialFile: URL,
    offset: Int64,
    expectedSize: Int64,
    progressHandler: @escaping @Sendable (Double) -> Void
  ) async throws -> URL {
    try await withCheckedThrowingContinuation { continuation in
      let delegate = LlamaModelDownloadDelegate(
        destination: destination,
        partialFile: partialFile,
        offset: offset,
        expectedSize: expectedSize,
        progressHandler: progressHandler,
        continuation: continuation
      )
      let session = URLSession(
        configuration: .default,
        delegate: delegate,
        delegateQueue: nil
      )
      delegate.session = session

      var request = URLRequest(url: url)
      if offset > 0 {
        request.setValue("bytes=\(offset)-", forHTTPHeaderField: "Range")
      }
      session.dataTask(with: request).resume()
    }
  }

  func urlSession(
    _ session: URLSession,
    dataTask: URLSessionDataTask,
    didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let httpResponse = response as? HTTPURLResponse else {
      responseError = downloadError("The model server returned an invalid response.")
      completionHandler(.cancel)
      return
    }

    if httpResponse.statusCode == 200 {
      offset = 0
    } else if httpResponse.statusCode == 206 {
      let range = httpResponse.value(forHTTPHeaderField: "Content-Range") ?? ""
      let rangeStart = range
        .split(separator: " ")
        .last?
        .split(separator: "-")
        .first
      guard Int64(rangeStart ?? "") == offset else {
        responseError = downloadError("The model server returned an invalid byte range.")
        completionHandler(.cancel)
        return
      }
    } else {
      responseError = downloadError(
        "The model download failed with HTTP \(httpResponse.statusCode)."
      )
      completionHandler(.cancel)
      return
    }

    do {
      if !FileManager.default.fileExists(atPath: partialFile.path) {
        FileManager.default.createFile(atPath: partialFile.path, contents: nil)
      }
      let handle = try FileHandle(forWritingTo: partialFile)
      if offset == 0 {
        try handle.truncate(atOffset: 0)
      } else {
        try handle.seekToEnd()
      }
      fileHandle = handle
      completionHandler(.allow)
    } catch {
      responseError = error
      completionHandler(.cancel)
    }
  }

  func urlSession(
    _ session: URLSession,
    dataTask: URLSessionDataTask,
    didReceive data: Data
  ) {
    guard let fileHandle else {
      responseError = downloadError("The model download could not open its cache file.")
      dataTask.cancel()
      return
    }

    do {
      try fileHandle.write(contentsOf: data)
      receivedBytes += Int64(data.count)
      progressHandler(
        min(Double(offset + receivedBytes) / Double(expectedSize), 1)
      )
    } catch {
      responseError = error
      dataTask.cancel()
    }
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    didCompleteWithError error: Error?
  ) {
    if let responseError {
      finish(.failure(responseError))
      return
    }
    if let error {
      finish(.failure(error))
      return
    }

    do {
      try fileHandle?.synchronize()
      try fileHandle?.close()
      fileHandle = nil
      guard fileSize(at: partialFile) == expectedSize else {
        throw downloadError("The downloaded Gemma 4 model has an unexpected size.")
      }
      if FileManager.default.fileExists(atPath: destination.path) {
        try FileManager.default.removeItem(at: destination)
      }
      try FileManager.default.moveItem(at: partialFile, to: destination)
      progressHandler(1)
      finish(.success(destination))
    } catch {
      finish(.failure(error))
    }
  }

  private func finish(_ result: Result<URL, Error>) {
    guard !hasCompleted else { return }
    hasCompleted = true
    do {
      try fileHandle?.close()
      fileHandle = nil
    } catch {
      continuation?.resume(throwing: error)
      continuation = nil
      session?.finishTasksAndInvalidate()
      return
    }
    continuation?.resume(with: result)
    continuation = nil
    session?.finishTasksAndInvalidate()
  }

  private func fileSize(at url: URL) -> Int64? {
    guard
      let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
      let size = attributes[.size] as? NSNumber
    else {
      return nil
    }
    return size.int64Value
  }

  private func downloadError(_ message: String) -> NSError {
    NSError(
      domain: "HouseHunterLocalLLM",
      code: 11,
      userInfo: [NSLocalizedDescriptionKey: message]
    )
  }
}

actor LlamaCppRuntime {
  static let shared = LlamaCppRuntime()

  private var model: OpaquePointer?
  private var context: OpaquePointer?
  private var loadTask: Task<Void, Error>?

  func loadModel(progressHandler: @escaping @Sendable (Double) -> Void) async throws {
    if context != nil {
      progressHandler(1)
      return
    }
    if let loadTask {
      try await loadTask.value
      return
    }

    let task = Task {
      try await loadModelInternal(progressHandler: progressHandler)
    }
    loadTask = task
    do {
      try await task.value
      loadTask = nil
    } catch {
      loadTask = nil
      throw error
    }
  }

  func generate(
    prompt: String,
    textHandler: @escaping @Sendable (String) -> Void
  ) throws -> String {
    guard let model, let context else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 12,
        userInfo: [NSLocalizedDescriptionKey: "Load the local model before generating."]
      )
    }
    guard let vocab = llama_model_get_vocab(model) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 27,
        userInfo: [NSLocalizedDescriptionKey: "The Gemma 4 vocabulary is unavailable."]
      )
    }
    let formattedPrompt =
      "<start_of_turn>user\n\(prompt)<end_of_turn>\n<start_of_turn>model\n"
    let tokens = try tokenize(formattedPrompt, vocab: vocab)
    guard tokens.count < Int(llama_n_ctx(context)) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 13,
        userInfo: [NSLocalizedDescriptionKey: "The prompt is longer than the local model context."]
      )
    }

    llama_memory_clear(llama_get_memory(context), true)
    guard let batch = llama_batch_ext_init(context) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 14,
        userInfo: [NSLocalizedDescriptionKey: "The local model could not allocate an inference batch."]
      )
    }
    defer { llama_batch_ext_free(batch) }

    try process(tokens, startingAt: 0, batch: batch, context: context)
    let samplerParameters = llama_sampler_chain_default_params()
    guard let sampler = llama_sampler_chain_init(samplerParameters) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 15,
        userInfo: [NSLocalizedDescriptionKey: "The local model could not initialize text sampling."]
      )
    }
    defer { llama_sampler_free(sampler) }
    guard let greedySampler = llama_sampler_init_greedy() else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 16,
        userInfo: [NSLocalizedDescriptionKey: "The local model could not initialize deterministic sampling."]
      )
    }
    llama_sampler_chain_add(sampler, greedySampler)

    var generatedBytes: [UInt8] = []
    let maximumOutputTokens = 512
    for generatedCount in 0..<maximumOutputTokens {
      let token = llama_sampler_sample(sampler, context, -1)
      if llama_vocab_is_eog(vocab, token) {
        break
      }

      let pieceBytes = try tokenToBytes(token, vocab: vocab)
      generatedBytes.append(contentsOf: pieceBytes)
      textHandler(String(decoding: pieceBytes, as: UTF8.self))
      if generatedCount + 1 < maximumOutputTokens {
        try process(
          [token],
          startingAt: tokens.count + generatedCount,
          batch: batch,
          context: context
        )
      }
    }

    return String(decoding: generatedBytes, as: UTF8.self)
  }

  func generate(prompt: String) throws -> String {
    try generate(prompt: prompt) { _ in }
  }

  func stream(
    prompt: String,
    textHandler: @escaping @Sendable (String) -> Void
  ) throws -> String {
    try generate(prompt: prompt, textHandler: textHandler)
  }

  private func loadModelInternal(
    progressHandler: @escaping @Sendable (Double) -> Void
  ) async throws {
    let modelURL = try await LlamaCppModelStorage.prepare(
      progressHandler: progressHandler
    )
    llama_backend_init()

    var modelParameters = llama_model_default_params()
    modelParameters.n_gpu_layers = 0
    let loadedModel = modelURL.path.withCString {
      llama_model_load_from_file($0, modelParameters)
    }
    guard let loadedModel else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 17,
        userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not load the Gemma 4 GGUF model."]
      )
    }

    var contextParameters = llama_context_default_params()
    contextParameters.n_ctx = 2_048
    let threadCount = Int32(max(1, min(8, ProcessInfo.processInfo.processorCount - 2)))
    contextParameters.n_threads = threadCount
    contextParameters.n_threads_batch = threadCount
    guard let loadedContext = llama_init_from_model(loadedModel, contextParameters) else {
      llama_model_free(loadedModel)
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 18,
        userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not create the Gemma 4 inference context."]
      )
    }

    model = loadedModel
    context = loadedContext
  }

  private func process(
    _ tokens: [llama_token],
    startingAt position: Int,
    batch: OpaquePointer,
    context: OpaquePointer
  ) throws {
    llama_batch_ext_clear(batch)
    for (index, token) in tokens.enumerated() {
      let batchIndex = llama_batch_ext_add_token(batch, 0, token)
      guard batchIndex >= 0 else {
        throw NSError(
          domain: "HouseHunterLocalLLM",
          code: 19,
          userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not add a prompt token."]
        )
      }
      var tokenPosition = Int32(position + index)
      guard
        llama_batch_ext_set_pos(batch, batchIndex, &tokenPosition),
        llama_batch_ext_set_output_logits(
          batch,
          batchIndex,
          index == tokens.count - 1
        )
      else {
        throw NSError(
          domain: "HouseHunterLocalLLM",
          code: 20,
          userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not prepare an inference token."]
        )
      }
    }

    guard llama_process(context, LLAMA_PROCESS_TYPE_DECODE, batch) == 0 else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 21,
        userInfo: [NSLocalizedDescriptionKey: "llama.cpp failed while evaluating the Gemma 4 prompt."]
      )
    }
  }

  private func tokenize(
    _ text: String,
    vocab: OpaquePointer
  ) throws -> [llama_token] {
    let utf8Count = text.utf8.count
    guard utf8Count < Int(Int32.max) else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 22,
        userInfo: [NSLocalizedDescriptionKey: "The prompt is too large to tokenize."]
      )
    }

    var tokens = [llama_token](repeating: 0, count: max(utf8Count + 2, 1))
    var tokenCount: Int32 = text.withCString { textPointer in
      tokens.withUnsafeMutableBufferPointer { buffer -> Int32 in
        guard let baseAddress = buffer.baseAddress else { return 0 }
        return llama_tokenize(
          vocab,
          textPointer,
          Int32(utf8Count),
          baseAddress,
          Int32(buffer.count),
          true,
          true
        )
      }
    }

    if tokenCount < 0 {
      guard tokenCount != Int32.min else {
        throw NSError(
          domain: "HouseHunterLocalLLM",
          code: 23,
          userInfo: [NSLocalizedDescriptionKey: "The Gemma 4 prompt could not be tokenized."]
        )
      }
      tokens = [llama_token](repeating: 0, count: Int(-tokenCount))
      tokenCount = text.withCString { textPointer in
        tokens.withUnsafeMutableBufferPointer { buffer -> Int32 in
          guard let baseAddress = buffer.baseAddress else { return 0 }
          return llama_tokenize(
            vocab,
            textPointer,
            Int32(utf8Count),
            baseAddress,
            Int32(buffer.count),
            true,
            true
          )
        }
      }
    }

    guard tokenCount > 0, Int(tokenCount) <= tokens.count else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 24,
        userInfo: [NSLocalizedDescriptionKey: "The Gemma 4 prompt could not be tokenized."]
      )
    }
    return Array(tokens.prefix(Int(tokenCount)))
  }

  private func tokenToBytes(
    _ token: llama_token,
    vocab: OpaquePointer
  ) throws -> [UInt8] {
    var buffer = [CChar](repeating: 0, count: 128)
    var byteCount: Int32 = buffer.withUnsafeMutableBufferPointer { bytes -> Int32 in
      guard let baseAddress = bytes.baseAddress else { return -1 }
      return llama_token_to_piece(
        vocab,
        token,
        baseAddress,
        Int32(bytes.count),
        0,
        false
      )
    }
    if byteCount < 0 {
      guard byteCount != Int32.min else {
        throw NSError(
          domain: "HouseHunterLocalLLM",
          code: 25,
          userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not decode a generated token."]
        )
      }
      buffer = [CChar](repeating: 0, count: Int(-byteCount))
      byteCount = buffer.withUnsafeMutableBufferPointer { bytes -> Int32 in
        guard let baseAddress = bytes.baseAddress else { return -1 }
        return llama_token_to_piece(
          vocab,
          token,
          baseAddress,
          Int32(bytes.count),
          0,
          false
        )
      }
    }
    guard byteCount >= 0, Int(byteCount) <= buffer.count else {
      throw NSError(
        domain: "HouseHunterLocalLLM",
        code: 26,
        userInfo: [NSLocalizedDescriptionKey: "llama.cpp could not decode a generated token."]
      )
    }
    return buffer.prefix(Int(byteCount)).map { UInt8(bitPattern: $0) }
  }
}
#endif
