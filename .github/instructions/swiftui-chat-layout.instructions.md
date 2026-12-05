---
description: Keep chat message rows aligned when using Expo SwiftUI components.
applyTo: 'services/mobile/src/**/*.ios.tsx'
---

Build each message row as a full-width `HStack`, with `Spacer(minLength={0})`
before a user bubble and after an assistant bubble. Avoid putting a
`frame({ maxWidth: ... })` on the outer bubble `VStack`: with Expo SwiftUI, that
can stop the spacer from expanding and leave short messages centered. Verify
both short and multiline messages in the iOS Simulator; static checks do not
reveal this layout behavior.
