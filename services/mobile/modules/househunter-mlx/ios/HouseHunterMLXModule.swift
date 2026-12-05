import Dispatch
import Foundation
import ExpoModulesCore
import HuggingFace
import MLXLLM
import MLXLMCommon
import Tokenizers

private struct HuggingFaceModelDownloader: Downloader {
  func download(
    id: String,
    revision: String?,
    matching patterns: [String],
    useLatest: Bool,
    progressHandler: @Sendable @escaping (Progress) -> Void
  ) async throws -> URL {
    guard let repoID = Repo.ID(rawValue: id) else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Invalid Hugging Face model repository: \(id)"]
      )
    }

    let directory = try Gemma4ModelStorage.directory()
    if !useLatest && Gemma4ModelStorage.isComplete(directory) {
      let progress = Progress(totalUnitCount: 1)
      progress.completedUnitCount = 1
      progressHandler(progress)
      return directory
    }

    let hubClient = HubClient(cache: nil)
    let entries = try await hubClient.listFiles(
      in: repoID,
      revision: revision ?? "main",
      recursive: true
    )
    let files = entries.filter {
      $0.type == .file && Self.matches($0.path, patterns: patterns)
    }

    guard !files.isEmpty else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "No downloadable Gemma 4 model files were found."]
      )
    }

    let fileWeights = files.map { Int64(max($0.effectiveSize ?? 1, 1)) }
    let totalWeight = max(fileWeights.reduce(0, +), 1)
    let totalProgress = Progress(totalUnitCount: totalWeight)
    progressHandler(totalProgress)

    var completedWeight: Int64 = 0
    for (file, weight) in zip(files, fileWeights) {
      let destination = try Gemma4ModelStorage.fileURL(
        for: file.path,
        inside: directory
      )
      try FileManager.default.createDirectory(
        at: destination.deletingLastPathComponent(),
        withIntermediateDirectories: true
      )

      let existingSize = Gemma4ModelStorage.fileSize(at: destination)
      if !useLatest,
        let existingSize,
        existingSize == weight
      {
        completedWeight += weight
        totalProgress.completedUnitCount = completedWeight
        progressHandler(totalProgress)
        continue
      }

      let fileProgress = Progress(totalUnitCount: weight)
      let completedBeforeFile = completedWeight
      let progressTimer = DispatchSource.makeTimerSource(queue: .main)
      progressTimer.schedule(deadline: .now(), repeating: .milliseconds(100))
      progressTimer.setEventHandler {
        let downloadedWeight = Int64(
          Double(weight) * min(max(fileProgress.fractionCompleted, 0), 1)
        )
        totalProgress.completedUnitCount = min(
          totalWeight,
          completedBeforeFile + downloadedWeight
        )
        progressHandler(totalProgress)
      }
      progressTimer.resume()

      do {
        _ = try await hubClient.downloadFile(
          file,
          from: repoID,
          to: destination,
          revision: revision ?? "main",
          progress: fileProgress
        )
      } catch {
        progressTimer.cancel()
        throw error
      }

      progressTimer.cancel()
      completedWeight += weight
      totalProgress.completedUnitCount = completedWeight
      progressHandler(totalProgress)
    }

    guard Gemma4ModelStorage.isComplete(directory) else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 4,
        userInfo: [NSLocalizedDescriptionKey: "Gemma 4 download completed without its required model files."]
      )
    }

    return directory
  }

  private static func matches(_ path: String, patterns: [String]) -> Bool {
    patterns.isEmpty
      || patterns.contains { pattern in
        guard pattern.hasPrefix("*.") else { return pattern == path }
        return URL(fileURLWithPath: path).pathExtension == String(pattern.dropFirst(2))
      }
  }
}

private enum Gemma4ModelStorage {
  private static let requiredFiles = [
    "config.json",
    "tokenizer.json",
    "model.safetensors",
  ]

  static func directory() throws -> URL {
    guard
      let supportDirectory = FileManager.default.urls(
        for: .applicationSupportDirectory,
        in: .userDomainMask
      ).first
    else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 5,
        userInfo: [NSLocalizedDescriptionKey: "The app's model storage directory is unavailable."]
      )
    }

    let directory = supportDirectory
      .appendingPathComponent("HouseHunter", isDirectory: true)
      .appendingPathComponent("Gemma4", isDirectory: true)
    try FileManager.default.createDirectory(
      at: directory,
      withIntermediateDirectories: true
    )
    var resourceValues = URLResourceValues()
    resourceValues.isExcludedFromBackup = true
    var writableDirectory = directory
    try writableDirectory.setResourceValues(resourceValues)
    return directory
  }

  static func isComplete(_ directory: URL) -> Bool {
    requiredFiles.allSatisfy { filename in
      guard let size = fileSize(at: directory.appendingPathComponent(filename)) else {
        return false
      }
      return size > 0
    }
  }

  static func fileSize(at url: URL) -> Int64? {
    guard
      let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
      let size = attributes[.size] as? NSNumber
    else {
      return nil
    }
    return size.int64Value
  }

  static func fileURL(for path: String, inside directory: URL) throws -> URL {
    let components = path.split(separator: "/", omittingEmptySubsequences: false)
    guard
      !path.hasPrefix("/"),
      !components.isEmpty,
      components.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." })
    else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 6,
        userInfo: [NSLocalizedDescriptionKey: "The model repository returned an invalid file path."]
      )
    }

    return components.reduce(directory) {
      $0.appendingPathComponent(String($1), isDirectory: false)
    }
  }
}

private struct HuggingFaceTokenizerLoader: TokenizerLoader {
  func load(from directory: URL) async throws -> any MLXLMCommon.Tokenizer {
    let tokenizer = try await AutoTokenizer.from(modelFolder: directory)
    return HuggingFaceTokenizerBridge(tokenizer)
  }
}

private struct HuggingFaceTokenizerBridge: MLXLMCommon.Tokenizer {
  private let upstream: any Tokenizers.Tokenizer

  init(_ upstream: any Tokenizers.Tokenizer) {
    self.upstream = upstream
  }

  func encode(text: String, addSpecialTokens: Bool) -> [Int] {
    upstream.encode(text: text, addSpecialTokens: addSpecialTokens)
  }

  func decode(tokenIds: [Int], skipSpecialTokens: Bool) -> String {
    upstream.decode(tokens: tokenIds, skipSpecialTokens: skipSpecialTokens)
  }

  func convertTokenToId(_ token: String) -> Int? {
    upstream.convertTokenToId(token)
  }

  func convertIdToToken(_ id: Int) -> String? {
    upstream.convertIdToToken(id)
  }

  var bosToken: String? { upstream.bosToken }
  var eosToken: String? { upstream.eosToken }
  var unknownToken: String? { upstream.unknownToken }

  func applyChatTemplate(
    messages: [[String: any Sendable]],
    tools: [[String: any Sendable]]?,
    additionalContext: [String: any Sendable]?
  ) throws -> [Int] {
    do {
      return try upstream.applyChatTemplate(
        messages: messages,
        tools: tools,
        additionalContext: additionalContext
      )
    } catch Tokenizers.TokenizerError.missingChatTemplate {
      throw MLXLMCommon.TokenizerError.missingChatTemplate
    }
  }
}

private actor Gemma4Runtime {
  static let shared = Gemma4Runtime()

  private var modelContainer: ModelContainer?
  private var modelLoadTask: Task<ModelContainer, Error>?

  func loadModel(progressHandler: @escaping @Sendable (Double) -> Void) async throws {
    if modelContainer != nil {
      progressHandler(1)
      return
    }

    let task: Task<ModelContainer, Error>
    if let modelLoadTask {
      task = modelLoadTask
    } else {
      task = Task {
        try await LLMModelFactory.shared.loadContainer(
          from: HuggingFaceModelDownloader(),
          using: HuggingFaceTokenizerLoader(),
          configuration: LLMRegistry.gemma4_e2b_it_4bit,
          progressHandler: { progress in
            progressHandler(progress.fractionCompleted)
          }
        )
      }
      modelLoadTask = task
    }

    do {
      modelContainer = try await task.value
      modelLoadTask = nil
    } catch {
      modelLoadTask = nil
      throw error
    }
  }

  func generate(
    prompt: String,
    textHandler: @escaping @Sendable (String) -> Void
  ) async throws -> String {
    guard let modelContainer else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Load the local model before generating."]
      )
    }

    let session = ChatSession(modelContainer)
    var generated = ""
    for try await text in session.streamResponse(to: prompt) {
      generated += text
      textHandler(text)
    }
    return generated
  }

  func generate(prompt: String) async throws -> String {
    try await generate(prompt: prompt) { _ in }
  }

  func stream(
    prompt: String,
    textHandler: @escaping @Sendable (String) -> Void
  ) async throws -> String {
    try await generate(prompt: prompt, textHandler: textHandler)
  }
}

// Progress callbacks only use Expo's thread-safe event dispatcher.
public class HouseHunterLocalLLMModule: Module, @unchecked Sendable {
  public func definition() -> ModuleDefinition {
    Name("HouseHunterLocalLLM")

    Events("onDownloadProgress", "onGenerationText")

    AsyncFunction("getModelInfo") { () -> [String: String] in
      #if targetEnvironment(simulator)
        return [
          "name": "Gemma 4 E2B-it",
          "backend": "llama.cpp CPU",
          "quantization": "Q4_0 GGUF",
          "downloadSize": "2.8 GB",
        ]
      #else
        return [
          "name": "Gemma 4 E2B-it",
          "backend": "MLX",
          "quantization": "4-bit",
          "downloadSize": "3.6 GB",
        ]
      #endif
    }

    AsyncFunction("loadModel") { () async throws -> Bool in
      #if targetEnvironment(simulator)
        try await LlamaCppRuntime.shared.loadModel { fractionCompleted in
          self.sendEvent(
            "onDownloadProgress",
            ["fractionCompleted": fractionCompleted]
          )
        }
      #else
        try await Gemma4Runtime.shared.loadModel { fractionCompleted in
          self.sendEvent(
            "onDownloadProgress",
            ["fractionCompleted": fractionCompleted]
          )
        }
      #endif
      return true
    }

    AsyncFunction("generate") { (prompt: String) async throws -> String in
      #if targetEnvironment(simulator)
        try await LlamaCppRuntime.shared.generate(prompt: prompt)
      #else
        try await Gemma4Runtime.shared.generate(prompt: prompt)
      #endif
    }

    AsyncFunction("stream") { (prompt: String) async throws -> String in
      #if targetEnvironment(simulator)
        try await LlamaCppRuntime.shared.stream(prompt: prompt) { text in
          self.sendEvent("onGenerationText", ["text": text])
        }
      #else
        try await Gemma4Runtime.shared.stream(prompt: prompt) { text in
          self.sendEvent("onGenerationText", ["text": text])
        }
      #endif
    }
  }

}
