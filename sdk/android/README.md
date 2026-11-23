# Opendesk Android Chat SDK

Lightweight Kotlin chat client for Android. It supports starting a support conversation, sending replies, and loading the public conversation history. It uses the public key for an **Application** channel connection; no server webhook token belongs in the mobile app.

The library includes a Jetpack Compose `OpendeskChatView` with a message list, composer, and send/loading/error states.

Add `sdk/android` as a module in your Android project:

```kotlin
// settings.gradle.kts
include(":opendesk-sdk")
project(":opendesk-sdk").projectDir = file("../Opendesk/sdk/android")
```

```kotlin
// app/build.gradle.kts
dependencies {
    implementation(project(":opendesk-sdk"))
}
```

The library uses `HttpURLConnection` and `org.json` from the Android SDK, so it does not add a networking dependency. Its manifest declares the `INTERNET` permission.

To compile the standalone module locally, install JDK 17 and Android SDK platform 35, then run `gradle build` from `sdk/android`. The native SDK workflow also builds this module on Linux.

Example:

```kotlin
val supportChat = OpendeskClient(
    baseUrl = "https://support.example.com",
    publicKey = "APPLICATION_PUBLIC_KEY",
    externalId = signedInUser.id,
    name = signedInUser.name,
    email = signedInUser.email,
)
val conversation = OpendeskConversation()

supportChat.sendMessage(
    conversation = conversation,
    subject = "Android app support",
    text = "Hi, I need help with my account.",
) { result ->
    result.onSuccess { response ->
        // Securely persist conversation.ticketId and conversation.sessionToken.
        println("Chat ticket #${response.ticketId}")
        supportChat.loadMessages(conversation) { historyResult ->
            historyResult.onSuccess { history ->
                history.messages.forEach { message ->
                    println("${message.authorName}: ${message.body}")
                }
            }
        }
    }.onFailure { error ->
        println("Could not send chat message: ${error.message}")
    }
}
```

For the ready-made Compose chat UI:

```kotlin
@Composable
fun SupportScreen(supportChat: OpendeskClient, conversation: OpendeskConversation) {
    OpendeskChatView(client = supportChat, conversation = conversation)
}
```

Call `sendMessage` again with the same `OpendeskConversation` to add a reply to the same ticket. `loadMessages` refreshes the conversation. The callback runs on the SDK's worker thread; switch to the main thread before updating Android views. Call `shutdown()` when the client is no longer needed.

The public key identifies the channel; the generated conversation session token grants access to that conversation. Persist the conversation (especially `sessionToken`) in platform-protected storage such as Android Keystore-backed encrypted storage. Authenticate users in your app and apply your own abuse controls for production deployments.
