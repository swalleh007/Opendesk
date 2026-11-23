import SwiftUI

public struct OpendeskChatView: View {
    private let client: OpendeskClient
    private let subject: String
    @Binding private var conversation: OpendeskConversation
    @State private var messages: [OpendeskChatMessage] = []
    @State private var draft = ""
    @State private var isSending = false
    @State private var errorMessage: String?

    public init(
        client: OpendeskClient,
        conversation: Binding<OpendeskConversation>,
        subject: String = "Mobile app support"
    ) {
        self.client = client
        self._conversation = conversation
        self.subject = subject
    }

    public var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        ForEach(messages, id: \.id) { message in
                            messageBubble(message)
                                .id(message.id)
                        }
                    }
                    .padding()
                }
                .onChange(of: messages.count) { _ in
                    guard let last = messages.last else { return }
                    withAnimation {
                        proxy.scrollTo(last.id, anchor: .bottom)
                    }
                }
            }

            if let errorMessage {
                Text(errorMessage)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
            }

            HStack(spacing: 8) {
                TextField("Write a message…", text: $draft)
                    .textFieldStyle(.roundedBorder)
                    .disabled(isSending)
                Button(action: send) {
                    if isSending {
                        ProgressView()
                    } else {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.title2)
                    }
                }
                .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSending)
                .accessibilityLabel("Send message")
            }
            .padding()
        }
        .navigationTitle("Support")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await refresh()
        }
    }

    @ViewBuilder
    private func messageBubble(_ message: OpendeskChatMessage) -> some View {
        HStack {
            if message.fromCustomer {
                Spacer(minLength: 48)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(message.authorName)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Text(message.body)
                    .font(.body)
            }
            .padding(12)
            .background(message.fromCustomer ? Color.accentColor.opacity(0.14) : Color.gray.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            if !message.fromCustomer {
                Spacer(minLength: 48)
            }
        }
    }

    private func refresh() async {
        guard conversation.sessionToken != nil else { return }
        do {
            messages = try await client.loadMessages(for: conversation).messages
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func send() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        isSending = true
        errorMessage = nil
        Task {
            do {
                let result = try await client.sendMessage(in: conversation, subject: subject, text: text)
                conversation = result.conversation
                draft = ""
                await refresh()
            } catch {
                errorMessage = error.localizedDescription
            }
            isSending = false
        }
    }
}
