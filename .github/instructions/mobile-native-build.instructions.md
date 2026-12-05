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

MLX inference currently cannot be validated in the iOS Simulator: its Metal
backend can abort during device discovery or heap allocation. Validate inference
on a physical iOS device and surface this simulator limitation explicitly
instead of trying to force the simulator GPU path.
