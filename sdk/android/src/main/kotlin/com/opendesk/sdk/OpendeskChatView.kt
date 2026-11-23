package com.opendesk.sdk

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@Composable
fun OpendeskChatView(
    client: OpendeskClient,
    conversation: OpendeskConversation,
    subject: String = "Mobile app support",
    modifier: Modifier = Modifier,
) {
    var messages by remember(conversation.id) { mutableStateOf(emptyList<OpendeskChatMessage>()) }
    var draft by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun refresh() {
        if (conversation.sessionToken == null) return
        client.loadMessages(conversation) { result ->
            scope.launch(Dispatchers.Main) {
                result.onSuccess { messages = it.messages }
                    .onFailure { error = it.message ?: "Could not load messages" }
                loading = false
            }
        }
    }

    LaunchedEffect(conversation.sessionToken) {
        refresh()
    }

    Column(modifier = modifier.fillMaxSize().padding(16.dp)) {
        Text(text = "Support", style = MaterialTheme.typography.titleLarge)
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth().padding(vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(messages, key = { it.id }) { message ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (message.fromCustomer) Arrangement.End else Arrangement.Start,
                ) {
                    Surface(
                        color = if (message.fromCustomer) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                            Text(message.authorName, style = MaterialTheme.typography.labelSmall)
                            Text(message.body, modifier = Modifier.padding(top = 3.dp))
                        }
                    }
                }
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(bottom = 8.dp)) }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicTextField(
                value = draft,
                onValueChange = { draft = it },
                modifier = Modifier.weight(1f).padding(12.dp),
                enabled = !loading,
                decorationBox = { inner ->
                    if (draft.isEmpty()) Text("Write a message…", color = Color.Gray)
                    inner()
                },
            )
            Button(
                enabled = draft.isNotBlank() && !loading,
                onClick = {
                    val text = draft.trim()
                    loading = true
                    error = null
                    client.sendMessage(conversation, text, subject) { result ->
                        scope.launch(Dispatchers.Main) {
                            result.onSuccess {
                                draft = ""
                                refresh()
                            }.onFailure {
                                error = it.message ?: "Could not send message"
                                loading = false
                            }
                        }
                    }
                },
            ) {
                if (loading) CircularProgressIndicator()
                else Text("Send")
            }
        }
    }
}
