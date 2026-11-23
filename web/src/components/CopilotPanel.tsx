import { useEffect, useState, type FormEvent } from "react";
import { Bot, ChevronRight, LoaderCircle, MessageSquareText, RefreshCw, Sparkles, X } from "lucide-react";
import { clsx } from "clsx";
import { api } from "../lib/api";

const suggestions = [
  "Help me draft a reply to a customer.",
  "How should I prioritize this issue?",
  "Summarize the following request:",
];

type ChatMessage = { role: "user" | "assistant"; content: string };
type CopilotStatus = { available: boolean; modelAvailable: boolean; model: string; message: string };

export default function CopilotPanel() {
  const [open, setOpen] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<CopilotStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const checkStatus = async () => {
    setChecking(true);
    try {
      setStatus(await api.get<CopilotStatus>("/copilot/status"));
    } catch (reason) {
      setStatus({
        available: false,
        modelAvailable: false,
        model: "local model",
        message: reason instanceof Error ? reason.message : "Could not check the local model.",
      });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkStatus();
  }, []);

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || sending || !status?.available || !status.modelAvailable) return;

    const userMessage: ChatMessage = { role: "user", content };
    const conversation: ChatMessage[] = [...messages, userMessage].slice(-20);
    setMessages(conversation);
    setPrompt("");
    setError("");
    setSending(true);
    try {
      const result = await api.post<{ message: string; model: string }>("/copilot/chat", { messages: conversation });
      const assistantMessage: ChatMessage = { role: "assistant", content: result.message };
      setMessages([...conversation, assistantMessage].slice(-20));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Copilot could not respond.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {open && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/40 2xl:hidden"
          aria-label="Close Copilot panel"
        />
      )}
      <aside
        aria-label="Copilot panel"
        className={clsx(
          "fixed inset-y-0 right-0 z-40 flex h-dvh w-[min(22rem,100vw)] min-w-0 flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 2xl:static 2xl:h-auto 2xl:w-80 2xl:shrink-0 2xl:shadow-none",
          open ? "flex" : "hidden",
        )}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-900 dark:text-brand-100">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Copilot</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Support assistant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close Copilot panel"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          {checking ? (
            <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">Checking local model…</p>
          ) : (
            <div className={clsx("mb-5 rounded-lg p-3 text-xs leading-5", status?.available && status.modelAvailable ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" : "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200")}>
              <p>{status?.message}</p>
              <p className="mt-1 opacity-80">Model: {status?.model}</p>
              {(!status?.available || !status.modelAvailable) && (
                <button type="button" onClick={() => void checkStatus()} className="mt-2 inline-flex items-center gap-1 font-medium underline">
                  <RefreshCw className="h-3 w-3" /> Check again
                </button>
              )}
            </div>
          )}

          {messages.length === 0 ? (
            <>
              <div className="mb-5 flex gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <Bot className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-300" />
                <p className="text-sm leading-5 text-slate-600 dark:text-slate-300">Ask your local model for help. Copilot cannot access ticket details unless you include them in your prompt.</p>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Suggestions</h3>
                <div className="space-y-2">
                  {suggestions.map((suggestion) => (
                    <button
                      type="button"
                      key={suggestion}
                      onClick={() => setPrompt(suggestion)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-left text-sm text-slate-700 hover:border-brand-300 hover:bg-brand-50 dark:border-slate-700 dark:text-slate-200 dark:hover:border-brand-700 dark:hover:bg-slate-800"
                    >
                      <span>{suggestion}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {messages.map((message, index) => (
                <div key={`${index}-${message.role}`} className={clsx("rounded-lg p-3 text-sm leading-5", message.role === "user" ? "ml-5 bg-brand-50 text-slate-800 dark:bg-brand-950/50 dark:text-slate-100" : "mr-3 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200")}>
                  {message.content}
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <LoaderCircle className="h-4 w-4 animate-spin" /> Local model is responding…
                </div>
              )}
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">{error}</p>}
            </div>
          )}
        </div>

        <form className="shrink-0 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800" onSubmit={sendMessage}>
          <label htmlFor="copilot-prompt" className="sr-only">Ask Copilot</label>
          <textarea
            id="copilot-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask Copilot..."
            rows={3}
            className="w-full resize-none rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <MessageSquareText className="h-3 w-3" /> Runs locally with Ollama
            </span>
            <button type="submit" disabled={!prompt.trim() || sending || !status?.available || !status.modelAvailable} className="rounded-md bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">
              {sending ? "Thinking…" : "Send"}
            </button>
          </div>
        </form>
      </aside>

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 rounded-full bg-brand-700 px-4 py-3 text-sm font-medium text-white shadow-lg hover:bg-brand-800"
          aria-label="Open Copilot panel"
        >
          <Sparkles className="h-4 w-4" />
          Copilot
        </button>
      )}
    </>
  );
}
