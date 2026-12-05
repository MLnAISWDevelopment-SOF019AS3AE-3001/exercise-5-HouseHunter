Pod::Spec.new do |s|
  s.name           = 'HouseHunterLocalLLM'
  s.version        = '1.0.0'
  s.summary        = 'On-device Gemma 4 inference for HEL Housing Hunter.'
  s.description    = 'An Expo native module backed by MLX on iPhone and llama.cpp in Simulator.'
  s.license        = { :type => 'MIT' }
  s.author         = 'HEL Housing Hunter'
  s.homepage       = 'https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter'
  s.source         = { :git => 'https://github.com/MLnAISWDevelopment-SOF019AS3AE-3001/exercise-5-HouseHunter.git' }
  s.platform       = :ios, '17.0'
  s.swift_version  = '6.0'
  s.static_framework = true
  s.source_files   = '*.swift'
  s.dependency 'ExpoModulesCore'
  s.user_target_xcconfig = {
    'FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*]' => '$(inherited) "$(BUILT_PRODUCTS_DIR)"',
    'OTHER_LDFLAGS[sdk=iphonesimulator*]' => '$(inherited) -framework llama'
  }

  spm_dependency(
    s,
    url: 'https://github.com/ml-explore/mlx-swift-lm',
    requirement: { kind: 'upToNextMinorVersion', minimumVersion: '3.32.3' },
    products: ['MLXLLM', 'MLXLMCommon']
  )
  spm_dependency(
    s,
    url: 'https://github.com/huggingface/swift-huggingface',
    requirement: { kind: 'upToNextMajorVersion', minimumVersion: '0.9.0' },
    products: ['HuggingFace']
  )
  spm_dependency(
    s,
    url: 'https://github.com/huggingface/swift-transformers',
    requirement: { kind: 'upToNextMajorVersion', minimumVersion: '1.3.0' },
    products: ['Tokenizers']
  )
  spm_dependency(
    s,
    url: File.expand_path('LlamaCppPackage', __dir__),
    requirement: { kind: 'upToNextMajorVersion', minimumVersion: '1.0.0' },
    products: ['llama']
  )
end
