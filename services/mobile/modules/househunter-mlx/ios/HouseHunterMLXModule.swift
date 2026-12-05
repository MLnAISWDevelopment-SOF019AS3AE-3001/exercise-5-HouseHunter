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

    return try await HubClient().downloadSnapshot(
      of: repoID,
      revision: revision ?? "main",
      matching: patterns,
      progressHandler: { @MainActor progress in
        progressHandler(progress)
      }
    )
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

  func loadModel() async throws {
    guard modelContainer == nil else { return }
    modelContainer = try await LLMModelFactory.shared.loadContainer(
      from: HuggingFaceModelDownloader(),
      using: HuggingFaceTokenizerLoader(),
      configuration: LLMRegistry.gemma4_e2b_it_4bit
    )
  }

  func generate(prompt: String) async throws -> String {
    guard let modelContainer else {
      throw NSError(
        domain: "HouseHunterMLX",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Load the local model before generating."]
      )
    }

    let session = ChatSession(modelContainer)
    return try await session.respond(to: prompt)
  }
}

public class HouseHunterMLXModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HouseHunterMLX")

    AsyncFunction("loadModel") { () async throws -> Bool in
      try await Gemma4Runtime.shared.loadModel()
      return true
    }

    AsyncFunction("generate") { (prompt: String) async throws -> String in
      try await Gemma4Runtime.shared.generate(prompt: prompt)
    }
  }
}
