import Foundation

public struct OpendeskMessageResult: Decodable, Sendable {
    public let ticketId: Int
    public let threaded: Bool
    public let conversationToken: String
}

public struct OpendeskChatMessage: Decodable, Sendable {
    public let id: Int
    public let body: String
    public let createdAt: String
    public let authorName: String
    public let fromCustomer: Bool
}

public struct OpendeskConversationHistory: Decodable, Sendable {
    public let ticketId: Int
    public let subject: String
    public let status: String
    public let messages: [OpendeskChatMessage]
}

public struct OpendeskConversation: Codable, Sendable {
    public let id: String
    public private(set) var ticketId: Int?
    public private(set) var sessionToken: String?

    public init(
        id: String = UUID().uuidString,
        ticketId: Int? = nil,
        sessionToken: String? = nil
    ) {
        self.id = id
        self.ticketId = ticketId
        self.sessionToken = sessionToken
    }
}

public struct OpendeskSendResult: Sendable {
    public let ticketId: Int
    public let threaded: Bool
    public let conversation: OpendeskConversation
}

public enum OpendeskError: Error {
    case invalidBaseURL
    case invalidResponse
    case conversationNotStarted
    case server(statusCode: Int, message: String)
}

public final class OpendeskClient {
    private let messageEndpoint: URL
    private let historyEndpoint: URL
    private let publicKey: String
    private let externalId: String
    private let name: String
    private let email: String
    private let phone: String?
    private let session: URLSession

    public init(
        baseURL: String,
        publicKey: String,
        externalId: String,
        name: String,
        email: String,
        phone: String? = nil,
        session: URLSession = .shared
    ) throws {
        guard let base = URL(string: baseURL),
              let messageEndpoint = URL(string: "/api/inbound/mobile/message", relativeTo: base)?.absoluteURL,
              let historyEndpoint = URL(string: "/api/inbound/mobile/conversation", relativeTo: base)?.absoluteURL else {
            throw OpendeskError.invalidBaseURL
        }
        self.messageEndpoint = messageEndpoint
        self.historyEndpoint = historyEndpoint
        self.publicKey = publicKey
        self.externalId = externalId
        self.name = name
        self.email = email
        self.phone = phone
        self.session = session
    }

    public func sendMessage(
        in conversation: OpendeskConversation,
        subject: String = "Mobile app support",
        text: String
    ) async throws -> OpendeskSendResult {
        var payload: [String: String] = [
            "publicKey": publicKey,
            "text": text
        ]
        if let token = conversation.sessionToken {
            payload["conversationToken"] = token
        } else {
            payload["externalId"] = externalId
            payload["name"] = name
            payload["email"] = email
            payload["subject"] = subject
            if let phone, !phone.isEmpty {
                payload["phone"] = phone
            }
        }
        var request = URLRequest(url: messageEndpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(payload)

        let data = try await perform(request)
        let result = try JSONDecoder().decode(OpendeskMessageResult.self, from: data)
        let updatedConversation = OpendeskConversation(
            id: conversation.id,
            ticketId: result.ticketId,
            sessionToken: result.conversationToken
        )
        return OpendeskSendResult(
            ticketId: result.ticketId,
            threaded: result.threaded,
            conversation: updatedConversation
        )
    }

    public func loadMessages(
        for conversation: OpendeskConversation
    ) async throws -> OpendeskConversationHistory {
        guard let token = conversation.sessionToken else {
            throw OpendeskError.conversationNotStarted
        }
        var request = URLRequest(url: historyEndpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode([
            "publicKey": publicKey,
            "conversationToken": token
        ])
        let data = try await perform(request)
        return try JSONDecoder().decode(OpendeskConversationHistory.self, from: data)
    }

    private func perform(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await session.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw OpendeskError.invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            throw OpendeskError.server(
                statusCode: httpResponse.statusCode,
                message: body?["error"] as? String ?? "Opendesk request failed"
            )
        }
        return data
    }
}
