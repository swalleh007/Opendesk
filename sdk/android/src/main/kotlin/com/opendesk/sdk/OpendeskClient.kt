package com.opendesk.sdk

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import org.json.JSONObject

data class OpendeskMessageResult(
    val ticketId: Int,
    val threaded: Boolean,
)

data class OpendeskChatMessage(
    val id: Int,
    val body: String,
    val createdAt: String,
    val authorName: String,
    val fromCustomer: Boolean,
)

data class OpendeskConversationHistory(
    val ticketId: Int,
    val subject: String,
    val status: String,
    val messages: List<OpendeskChatMessage>,
)

class OpendeskConversation(
    val id: String = UUID.randomUUID().toString(),
    var ticketId: Int? = null,
    var sessionToken: String? = null,
)

class OpendeskClient(
    baseUrl: String,
    private val publicKey: String,
    private val externalId: String,
    private val name: String,
    private val email: String,
    private val phone: String? = null,
    private val executor: ExecutorService = Executors.newSingleThreadExecutor(),
) {
    private val baseUrl = baseUrl.trimEnd('/')
    private val messageEndpoint = "$baseUrl/api/inbound/mobile/message"
    private val historyEndpoint = "$baseUrl/api/inbound/mobile/conversation"

    fun sendMessage(
        conversation: OpendeskConversation,
        text: String,
        subject: String = "Mobile app support",
        callback: (Result<OpendeskMessageResult>) -> Unit,
    ) {
        executor.execute {
            callback(runCatching {
                val payload = JSONObject()
                    .put("publicKey", publicKey)
                    .put("text", text)
                val token = conversation.sessionToken
                if (token != null) {
                    payload.put("conversationToken", token)
                } else {
                    payload.put("externalId", externalId)
                        .put("name", name)
                        .put("email", email)
                        .put("subject", subject)
                    if (!phone.isNullOrBlank()) payload.put("phone", phone)
                }

                val response = request(messageEndpoint, "POST", payload.toString())
                conversation.ticketId = response.getInt("ticketId")
                conversation.sessionToken = response.getString("conversationToken")
                OpendeskMessageResult(
                    ticketId = conversation.ticketId!!,
                    threaded = response.getBoolean("threaded"),
                )
            })
        }
    }

    fun loadMessages(
        conversation: OpendeskConversation,
        callback: (Result<OpendeskConversationHistory>) -> Unit,
    ) {
        executor.execute {
            callback(runCatching {
                val token = conversation.sessionToken ?: throw IllegalStateException("Send the first message before loading chat history")
                val payload = JSONObject()
                    .put("publicKey", publicKey)
                    .put("conversationToken", token)
                val response = request(historyEndpoint, "POST", payload.toString())
                val messages = response.getJSONArray("messages")
                OpendeskConversationHistory(
                    ticketId = response.getInt("ticketId"),
                    subject = response.getString("subject"),
                    status = response.getString("status"),
                    messages = (0 until messages.length()).map { index ->
                        val message = messages.getJSONObject(index)
                        OpendeskChatMessage(
                            id = message.getInt("id"),
                            body = message.getString("body"),
                            createdAt = message.getString("createdAt"),
                            authorName = message.getString("authorName"),
                            fromCustomer = message.getBoolean("fromCustomer"),
                        )
                    },
                )
            })
        }
    }

    private fun request(url: String, method: String, body: String? = null): JSONObject {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.setRequestProperty("Accept", "application/json")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }

            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = if (responseText.isNotEmpty()) JSONObject(responseText) else JSONObject()
            if (status !in 200..299) {
                throw IOException(response.optString("error", "Opendesk request failed ($status)"))
            }
            return response
        } finally {
            connection.disconnect()
        }
    }

    fun shutdown() {
        executor.shutdown()
    }
}
