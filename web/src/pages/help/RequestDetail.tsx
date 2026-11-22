import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, ThumbsDown, ThumbsUp } from "lucide-react";
import { clsx } from "clsx";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Ticket } from "../../lib/types";
import { formatDate, humanize } from "../../lib/format";
import { Avatar, Button, ErrorText, Markdown, Spinner, StatusBadge } from "../../components/ui";

export default function RequestDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const [reply, setReply] = useState("");
  const [csatComment, setCsatComment] = useState("");
  const { data: ticket, isLoading, error } = useQuery({ queryKey: ["request", id], enabled: Boolean(user), queryFn: () => api.get<{ ticket: Ticket }>(`/tickets/${id}`).then((r) => r.ticket) });
  const send = useMutation({
    mutationFn: () => api.post(`/tickets/${id}/comments`, { body: reply, public: true }),
    onSuccess: () => {
      setReply("");
      qc.invalidateQueries({ queryKey: ["request", id] });
    },
  });
  const rate = useMutation({
    mutationFn: (rating: "GOOD" | "BAD") => api.post(`/tickets/${id}/satisfaction`, { rating, comment: csatComment || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["request", id] }),
  });

  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=/requests/${id}`} replace />;
  if (isLoading) return <Spinner />;
  if (!ticket) return <div className="mx-auto max-w-3xl p-10"><ErrorText error={error} /></div>;
  const solved = ticket.status === "SOLVED" || ticket.status === "CLOSED";

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <nav className="mb-6 flex items-center gap-1 text-sm text-slate-500"><Link to="/requests" className="hover:text-brand-700">My requests</Link><ChevronRight className="h-4 w-4" /><span>#{ticket.id}</span></nav>
      {params.get("created") && (
        <div className="mb-6 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" />Your request was submitted. We'll be in touch soon.</div>
      )}
      <div className="grid gap-8 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <h1 className="text-2xl font-bold">{ticket.subject}</h1>
          <div className="mt-6 space-y-4">
            {ticket.comments?.map((c) => {
              const mine = c.author?.id === user.id;
              return (
                <div key={c.id} className={clsx("rounded-lg border p-4", mine ? "border-slate-200 bg-white" : "border-brand-100 bg-brand-50/40")}>
                  <div className="mb-2 flex items-center gap-2 text-sm">
                    <Avatar name={c.author?.name ?? "Support"} size="sm" />
                    <span className="font-semibold">{c.author?.name ?? "Support Team"}</span>
                    <span className="text-xs text-slate-500">{formatDate(c.createdAt)}</span>
                  </div>
                  <Markdown>{c.body}</Markdown>
                </div>
              );
            })}
          </div>
          {ticket.status !== "CLOSED" && (
            <div className="mt-6">
              <textarea className="input min-h-[120px]" placeholder={solved ? "Reply to re-open this request…" : "Add a reply…"} value={reply} onChange={(e) => setReply(e.target.value)} />
              <ErrorText error={send.error} />
              <div className="mt-2 flex justify-end"><Button onClick={() => send.mutate()} loading={send.isPending} disabled={!reply.trim()}>Submit reply</Button></div>
            </div>
          )}
        </div>
        <aside className="space-y-4">
          <div className="card space-y-3 p-5 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Status</span><StatusBadge status={ticket.status} customer /></div>
            <div className="flex justify-between"><span className="text-slate-500">Request ID</span><span className="font-mono">#{ticket.id}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Type</span><span>{humanize(ticket.type)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Priority</span><span>{humanize(ticket.priority)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Created</span><span>{new Date(ticket.createdAt).toLocaleDateString()}</span></div>
            {ticket.assignee && <div className="flex justify-between"><span className="text-slate-500">Assignee</span><span>{ticket.assignee.name}</span></div>}
          </div>
          {solved && (
            <div className="card p-5 text-sm">
              <h2 className="font-semibold">How would you rate the support you received?</h2>
              {ticket.satisfaction && <p className="mt-1 text-slate-600">You rated this {ticket.satisfaction === "GOOD" ? "Good 👍" : "Bad 👎"}. You can change your rating.</p>}
              <textarea className="input mt-3" placeholder="Optional comment" value={csatComment} onChange={(e) => setCsatComment(e.target.value)} />
              <div className="mt-3 flex gap-2">
                <Button variant={ticket.satisfaction === "GOOD" ? "primary" : "secondary"} className="flex-1" onClick={() => rate.mutate("GOOD")} loading={rate.isPending && rate.variables === "GOOD"}><ThumbsUp className="h-4 w-4" />Good</Button>
                <Button variant={ticket.satisfaction === "BAD" ? "danger" : "secondary"} className="flex-1" onClick={() => rate.mutate("BAD")} loading={rate.isPending && rate.variables === "BAD"}><ThumbsDown className="h-4 w-4" />Bad</Button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
