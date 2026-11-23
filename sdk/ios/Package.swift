// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OpendeskSDK",
    platforms: [.iOS(.v15)],
    products: [.library(name: "OpendeskSDK", targets: ["OpendeskSDK"])],
    targets: [.target(name: "OpendeskSDK")]
)
