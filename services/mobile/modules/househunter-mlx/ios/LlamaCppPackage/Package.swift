// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "HouseHunterLlamaCpp",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "llama", targets: ["llama"])
    ],
    targets: [
        .binaryTarget(
            name: "llama",
            url: "https://github.com/dylanroy/llama-xcframework/releases/download/b12015/llama-b12015-xcframework.zip",
            checksum: "183b19169ed27bf8bf342577e0a57350950a1e025165e9899a44fae8cbf56ba3"
        )
    ]
)
