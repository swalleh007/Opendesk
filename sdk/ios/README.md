# Opendesk iOS Chat SDK

Swift Package for starting a support conversation, sending replies, and loading chat history from an iOS app. It uses the public key for an **Application** channel connection. Do not put an inbound webhook token in the iOS app.

The package includes a SwiftUI `OpendeskChatView` with a threaded message list and composer.

Add the local package at `sdk/ios` to the Xcode project using **File → Add Package Dependencies → Add Local...**, then import `OpendeskSDK`.

To compile the package for the iOS Simulator on macOS, run `xcodebuild -scheme OpendeskSDK -destination 'generic/platform=iOS Simulator' build` from `sdk/ios`. The native SDK workflow runs this build on macOS.

```swift
import OpendeskSDK

let supportChat = try OpendeskClient(
    baseURL: "https://support.example.com",
    publicKey: "APPLICATION_PUBLIC_KEY",
    externalId: signedInUser.id,
    name: signedInUser.name,
    email: signedInUser.email
)
var conversation = OpendeskConversation()

Task {
    do {
        let result = try await supportChat.sendMessage(
            in: conversation,
            subject: "iOS app support",
            text: "Hi, I need help with my account."
        )
        conversation = result.conversation
        // Securely persist the updated conversation, including its session token.
        print("Chat ticket #\(result.ticketId)")

        let history = try await supportChat.loadMessages(for: conversation)
        history.messages.forEach { message in
            print("\(message.authorName): \(message.body)")
        }
    } catch {
        print("Could not send chat message: \(error)")
    }
}
```

For the ready-made SwiftUI chat view:

```swift
struct SupportScreen: View {
    let supportChat: OpendeskClient
    @State private var conversation = OpendeskConversation()

    var body: some View {
        OpendeskChatView(client: supportChat, conversation: $conversation)
    }
}
```

Call `sendMessage` again using the returned `OpendeskConversation` to add a reply to the same ticket. Call `loadMessages(for:)` to refresh chat history. Securely persist the Codable conversation, especially its session token, in Keychain-backed storage.

The public key identifies the channel; the generated conversation session token grants access to that conversation. Authenticate users in your app and apply your own abuse controls for production deployments.
