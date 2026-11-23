import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Globe, MessageCircle, Radio, Smartphone, Trash2 } from "lucide-react";
import { api } from "../../../lib/api";
import type { ChannelConnection } from "../../../lib/types";
import { Button, ErrorText, Field, Modal, PageHeader, Spinner, Toggle } from "../../../components/ui";

const channelTypes = [
  { type: "WEBSITE", label: "Website", description: "Embed a support request widget on your website.", icon: Globe },
  { type: "APPLICATION", label: "Applications & mobile SDKs", description: "Add support chat to browser apps, Android, and iOS.", icon: Smartphone },
  { type: "WHATSAPP", label: "WhatsApp", description: "Route WhatsApp webhook messages into tickets.", icon: MessageCircle },
  { type: "SMS", label: "SMS", description: "Connect SMS providers and turn text messages into tickets.", icon: Radio },
  { type: "EMAIL", label: "Email", description: "Connect an inbound email provider to the email webhook.", icon: Radio },
] as const;

export default function Channels() {
  const qc = useQueryClient();
  const [form, setForm] = useState<{ type: ChannelConnection["type"]; name: string; allowedOrigins: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["channels"],
    queryFn: () => api.get<{ connections: ChannelConnection[] }>("/channels").then((r) => r.connections),
  });
  const save = useMutation({
    mutationFn: () => api.post<{ connection: ChannelConnection }>("/channels", {
      name: form?.name,
      type: form?.type,
      enabled: true,
      config: form?.type === "WEBSITE" || form?.type === "APPLICATION"
        ? (() => {
            const allowedOrigins = form.allowedOrigins.split(/[\s,]+/).filter(Boolean);
            return allowedOrigins.length ? { allowedOrigins } : {};
          })()
        : {},
    }),
    onSuccess: () => {
      setForm(null);
      qc.invalidateQueries({ queryKey: ["channels"] });
    },
  });
  const toggle = useMutation({
    mutationFn: (connection: ChannelConnection) => api.patch<{ connection: ChannelConnection }>(`/channels/${connection.id}`, { enabled: !connection.enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["channels"] }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/channels/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["channels"] }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form) save.mutate();
  };
  const channelOrigin = window.location.origin;
  const snippet = (connection: ChannelConnection) => {
    const url = `${channelOrigin}/api/inbound`;
    if (connection.type === "APPLICATION" && connection.publicKey) {
      return `<script src="${channelOrigin}/api/inbound/application.js" data-key="${connection.publicKey}" async></script>`;
    }
    if (connection.type === "WEBSITE" && connection.publicKey) {
      return `<script src="${channelOrigin}/api/inbound/widget.js" data-key="${connection.publicKey}" async></script>`;
    }
    const type = connection.type.toLowerCase();
    const subjectLine = connection.type === "EMAIL" ? "" : `  "subject": "${connection.type === "WHATSAPP" ? "WhatsApp" : connection.type} support request",\n`;
    const externalId = connection.type === "EMAIL" ? "" : `  "externalId": "provider-customer-id",\n`;
    const emailFields = connection.type === "EMAIL" ? `"from": "customer@example.com",\n  "name": "Jane Customer",\n  "subject": "Support request",\n  "text": "I need help with ..."` : `${externalId}  "name": "Jane Customer",\n  "phone": "+15551234567",\n  "email": "jane@example.com",\n${subjectLine}  "text": "I need help with ...",\n  "conversationId": "provider-conversation-id"`;
    return `curl -X POST "${url}/${type}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-Inbound-Token: $INBOUND_CHANNEL_TOKEN" \\\n  -d '${`{${emailFields}}`}'`;
  };
  const copySnippet = async (connection: ChannelConnection) => {
    await navigator.clipboard.writeText(snippet(connection));
    setCopied(`connection-${connection.id}`);
    window.setTimeout(() => setCopied((current) => current === `connection-${connection.id}` ? null : current), 1800);
  };
  const copyCode = async (id: string, code: string) => {
    const compatibleCode = id.startsWith("ios-")
      ? code.replace("in: &conversation", "in: conversation").replace(
          ')\nlet history = try await chat.loadMessages(for: conversation)',
          ')\nconversation = result.conversation\nlet history = try await chat.loadMessages(for: conversation)',
        )
      : code;
    await navigator.clipboard.writeText(compatibleCode);
    setCopied(id);
    window.setTimeout(() => setCopied((current) => current === id ? null : current), 1800);
  };

  return (
    <>
      <PageHeader title="Channels" subtitle="Connect customer conversations from websites, applications, WhatsApp and SMS." />
      <div className="p-6">
        <ErrorText error={save.error ?? toggle.error ?? remove.error} />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {channelTypes.map((channel) => {
            const Icon = channel.icon;
            const connected = data?.filter((connection) => connection.type === channel.type) ?? [];
            return (
              <section key={channel.type} className="card p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold">{channel.label}</h2>
                    <p className="mt-1 text-sm text-slate-500">{channel.description}</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {isLoading ? <Spinner /> : connected.length ? connected.map((connection) => (
                    <div key={connection.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
                      <span className={`h-2 w-2 rounded-full ${connection.enabled ? "bg-emerald-500" : "bg-slate-300"}`} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{connection.name}</span>
                      <Toggle checked={connection.enabled} onChange={() => toggle.mutate(connection)} label={`Toggle ${connection.name}`} />
                      <button type="button" onClick={() => confirm(`Remove ${connection.name}?`) && remove.mutate(connection.id)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${connection.name}`}><Trash2 className="h-4 w-4" /></button>
                    </div>
                  )) : <p className="text-sm text-slate-400">Not connected</p>}
                </div>
                {connected.map((connection) => (
                  <div key={`${connection.id}-snippet`} className="mt-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">{connection.name} setup code</span>
                      <button type="button" onClick={() => copySnippet(connection)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800">
                        {copied === `connection-${connection.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied === `connection-${connection.id}` ? "Copied" : "Copy"}
                      </button>
                    </div>
                    {connection.type === "WHATSAPP" && <p className="mb-2 text-xs text-slate-500">In Meta WhatsApp Cloud API, configure your webhook to forward inbound messages to this endpoint. Keep the token on your server.</p>}
                    {connection.type === "SMS" && <p className="mb-2 text-xs text-slate-500">Configure your SMS provider's inbound webhook to call this endpoint from your server.</p>}
                    {connection.type === "EMAIL" && <p className="mb-2 text-xs text-slate-500">Configure your inbound email parser to forward normalized message data from your server.</p>}
                    {connection.type === "APPLICATION" && <p className="mb-2 text-xs text-slate-500">Web apps can embed the script. Android and iOS apps can use the native chat SDKs below. Never ship the shared webhook token in a client app.</p>}
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">{snippet(connection)}</pre>
                    {connection.type === "APPLICATION" && (
                      <div className="mt-4 space-y-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-600">Android · Kotlin chat SDK</span>
                            <button type="button" onClick={() => copyCode(`android-${connection.id}`, `val chat = OpendeskClient(\n    baseUrl = "${channelOrigin}",\n    publicKey = "${connection.publicKey}",\n    externalId = user.id,\n    name = user.name,\n    email = user.email,\n)\nval conversation = OpendeskConversation()\nchat.sendMessage(conversation, "Hi, I need help") { result ->\n    result.onSuccess { ticket -> println("Chat #\${ticket.ticketId}") }\n}\nchat.loadMessages(conversation) { result -> /* render result.getOrNull()?.messages */ }`)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700">
                              {copied === `android-${connection.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                              {copied === `android-${connection.id}` ? "Copied" : "Copy"}
                            </button>
                          </div>
                          <pre className="overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">{`val chat = OpendeskClient(
    baseUrl = "${channelOrigin}",
    publicKey = "${connection.publicKey}",
    externalId = user.id,
    name = user.name,
    email = user.email,
)
val conversation = OpendeskConversation()
chat.sendMessage(conversation, "Hi, I need help") { result ->
    result.onSuccess { ticket -> println("Chat #\${ticket.ticketId}") }
}
chat.loadMessages(conversation) { result -> /* render result.getOrNull()?.messages */ }`}</pre>
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-600">iOS · Swift chat SDK</span>
                            <button type="button" onClick={() => copyCode(`ios-${connection.id}`, `let chat = try OpendeskClient(\n    baseURL: "${channelOrigin}",\n    publicKey: "${connection.publicKey}",\n    externalId: user.id,\n    name: user.name,\n    email: user.email\n)\nvar conversation = OpendeskConversation()\nlet result = try await chat.sendMessage(\n    in: &conversation,\n    text: "Hi, I need help"\n)\nlet history = try await chat.loadMessages(for: conversation)`)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700">
                              {copied === `ios-${connection.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                              {copied === `ios-${connection.id}` ? "Copied" : "Copy"}
                            </button>
                          </div>
                          <pre className="overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">{`let chat = try OpendeskClient(
    baseURL: "${channelOrigin}",
    publicKey: "${connection.publicKey}",
    externalId: user.id,
    name: user.name,
    email: user.email
)
var conversation = OpendeskConversation()
let result = try await chat.sendMessage(
    in: conversation,
    text: "Hi, I need help"
)
conversation = result.conversation
let history = try await chat.loadMessages(for: conversation)`}</pre>
                        </div>
                        <p className="text-xs text-slate-500">SDK source and setup: <code>sdk/android</code> and <code>sdk/ios</code>. Store conversation session tokens in protected device storage.</p>
                      </div>
                    )}
                    {(connection.type === "WEBSITE" || connection.type === "APPLICATION") && (
                      <p className="mt-2 text-xs text-slate-500">Allowed origins: {(connection.config.allowedOrigins as string[] | undefined)?.join(", ") || "Not set"}</p>
                    )}
                  </div>
                ))}
                <Button variant="secondary" size="sm" className="mt-4" onClick={() => setForm({ type: channel.type, name: "", allowedOrigins: channel.type === "WEBSITE" || channel.type === "APPLICATION" ? window.location.origin : "" })}>Add connection</Button>
              </section>
            );
          })}
        </div>
      </div>
      <Modal open={Boolean(form)} onClose={() => setForm(null)} title="Add channel connection">
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Connection name"><input className="input" required placeholder="e.g. Main website or Sales WhatsApp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            {(form.type === "WEBSITE" || form.type === "APPLICATION") && (
              <Field label={form.type === "APPLICATION" ? "Allowed application origins (optional for native SDKs)" : "Allowed website origins"} hint={form.type === "APPLICATION" ? "Required only for browser-based embeds. Native Android/iOS SDKs do not need an origin." : "Enter full origins, separated by commas. Example: https://example.com"}>
                <textarea className="input min-h-20" required value={form.allowedOrigins} onChange={(e) => setForm({ ...form, allowedOrigins: e.target.value })} />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button loading={save.isPending}>Connect</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
