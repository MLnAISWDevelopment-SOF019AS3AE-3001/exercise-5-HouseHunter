---
description: Avoid unnecessary native iOS builds when working on the Expo mobile app.
applyTo: 'services/mobile/**'
---

For JavaScript/TypeScript-only changes, use focused tests, typecheck, and Expo
configuration checks; do not rerun CocoaPods or Xcode builds when native
sources and native configuration are unchanged. Run prebuild, CocoaPods, and
an iOS build when changing Swift/Objective-C code, native dependencies,
podspec/SPM configuration, or Expo config/plugins that affect generated native
projects. Reuse a successful native build for unchanged native inputs rather
than repeating it during the same task.

## Learnings

Use MLX for inference on physical iPhones. In the iOS Simulator, route inference
to llama.cpp with GPU offload disabled; MLX's Metal backend can abort during
device discovery or heap allocation there. The Simulator uses a separate GGUF
download/cache from the physical-device MLX safetensors model, and its pinned
llama.cpp XCFramework already includes device and Simulator slices. Do not
rebuild that dependency for JavaScript-only changes.

When a CocoaPods static Expo module consumes a dynamic SPM binary product, the
module may compile against the product without propagating its link or embed
steps to the app. Check the Mach-O linkage and app link command; add explicit
host-app linking/embedding for the needed SDK rather than switching all React
Native pods to dynamic frameworks.
