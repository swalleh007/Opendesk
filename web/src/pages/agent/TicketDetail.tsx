import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, Clock, History, Lock, Mail, MessageSquare, ThumbsDown, ThumbsUp, Trash2, Wand2, Zap } from "lucide-react";
import { clsx } from "clsx";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Comment, Status, Ticket, TicketEvent } from "../../lib/types";
import { PRIORITIES, STATUSES, TYPES } from "../../lib/types";
import { formatDate, humanize, splitTags, timeAgo } from "../../lib/format";
import { useAgents, useGroups, useMacros } from "../../lib/queries";
import { Avatar, Button, ErrorText, Markdown, PriorityLabel, Spinner, StatusBadge, Tag } from "../../components/ui";
import { SlaPill } from "./TicketList";

type Draft = {
  status: Status;
  priority: string;
  type: string;
  assigneeId: number | null;
  groupId: number | null;
  tags: string[];
};

const toDraft = (t: Ticket): Draft => ({
  status: t.status,
  priority: t.priority,
  type: t.type,
  assigneeId: t.assigneeId,
  groupId: t.groupId,
  tags: splitTags(t.tags),
});

function diffDraft(t: Ticket, d: Draft) {
  const changes: Record<string, unknown> = {};
  if (d.status !== t.status) changes.status = d.status;
  if (d.priority !== t.priority) changes.priority = d.priority;
  if (d.type !== t.type) changes.type = d.type;
  if (d.assigneeId !== t.assigneeId) changes.assigneeId = d.assigneeId;
  if (d.groupId !== t.groupId) changes.groupId = d.groupId;
  if (d.tags.join(" ") !== splitTags(t.tags).join(" ")) changes.tags = d.tags.join(" ");
  return changes;
}

function CommentItem({ c, requesterId }: { c: Comment; requesterId: number }) {
  const system = !c.author;
  const fromRequester = c.author?.id === requesterId;
  return (
    <div className={clsx("flex gap-3 px-6 py-4", !c.public && "bg-amber-50/80")}>
      {system ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600"><Zap className="h-4 w-4" /></span>
      ) : (
        <Avatar name={c.author?.name} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold text-slate-900">{c.author?.name ?? "Opendesk automation"}</span>
          {!system && !fromRequester && <span className="rounded bg-brand-100 px-1.5 text-[10px] font-semibold uppercase text-brand-800">Agent</span>}
          {!c.public && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-200 px-1.5 text-[10px] font-semibold uppercase text-amber-900"><Lock className="h-3 w-3" />Internal note</span>
          )}
          <span className="text-xs text-slate-500" title={formatDate(c.createdAt)}>{timeAgo(c.createdAt)}</span>
          {c.via !== "WEB" && <span className="text-xs text-slate-400">via {humanize(c.via)}</span>}
        </div>
        <Markdown className="mt-1">{c.body}</Markdown>
      </div>
    </div>
  );
}

function describeEvent(e: TicketEvent, names: Record<string, string>, groups: Record<string, string>) {
  const val = (v: string | null) => {
    if (v === null || v === "") return "empty";
    if (e.field === "assigneeId") return names[v] ?? `user ${v}`;
    if (e.field === "groupId") return groups[v] ?? `group ${v}`;
    if (["status", "priority", "type"].includes(e.field)) return humanize(v);
    return v;
  };
  if (e.field === "created") return `created the ticket via ${humanize(e.toValue ?? "web")}`;
  if (e.field === "trigger") return `trigger fired: ${e.fromValue}`;
  if (e.field === "satisfaction") return `rated the ticket ${e.toValue === "GOOD" ? "good" : "bad"}`;
  const label = { assigneeId: "assignee", groupId: "group", requesterId: "requester" }[e.field] ?? e.field;
  return `changed ${label} from ${val(e.fromValue)} to ${val(e.toValue)}`;
}

export default function TicketDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const { data: macros } = useMacros();

  const { data: ticket, isLoading, error } = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => api.get<{ ticket: Ticket }>(`/tickets/${id}`).then((r) => r.ticket),
  });
  const { data: requesterTickets } = useQuery({
    queryKey: ["tickets", "requester", ticket?.requesterId],
    enabled: Boolean(ticket),
    queryFn: () => api.get<{ tickets: Ticket[] }>(`/tickets?requesterId=${ticket!.requesterId}&pageSize=6`).then((r) => r.tickets),
  });

  const [draft, setDraft] = useState<Draft | null>(null);
  const [body, setBody] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [tagInput, setTagInput] = useState("");
  const [submitStatus, setSubmitStatus] = useState<Status | "">("");
  const [showEvents, setShowEvents] = useState(false);
  const [editingSubject, setEditingSubject] = useState(false);
  const [subject, setSubject] = useState("");

  useEffect(() => {
    if (ticket) {
      setDraft(toDraft(ticket));
      setSubject(ticket.subject);
      setSubmitStatus("");
    }
  }, [ticket]);

  const changes = useMemo(() => (ticket && draft ? diffDraft(ticket, draft) : {}), [ticket, draft]);
  const dirty = Object.keys(changes).length > 0;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["ticket", id] });
    qc.invalidateQueries({ queryKey: ["tickets"] });
    qc.invalidateQueries({ queryKey: ["views"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const submit = useMutation({
    mutationFn: async () => {
      const allChanges = { ...changes, ...(submitStatus ? { status: submitStatus } : {}) };
      if (body.trim()) {
        await api.post(`/tickets/${id}/comments`, { body, public: isPublic, changes: allChanges });
      } else {
        await api.patch(`/tickets/${id}`, allChanges);
      }
    },
    onSuccess: () => {
      setBody("");
      setIsPublic(true);
      refresh();
    },
  });

  const saveSubject = useMutation({
    mutationFn: () => api.patch(`/tickets/${id}`, { subject }),
    onSuccess: () => {
      setEditingSubject(false);
      refresh();
    },
  });

  const del = useMutation({
    mutationFn: () => api.del(`/tickets/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickets"] });
      navigate("/agent/tickets");
    },
  });

  const applyMacro = useMutation({
    mutationFn: (macroId: number) =>
      api.post<{ body: string; public: boolean; changes: Partial<Draft> & { tags?: string; assigneeId?: number | null } }>(`/tickets/${id}/apply-macro`, { macroId }),
    onSuccess: (r) => {
      if (r.body) setBody((b) => (b.trim() ? `${b}\n\n${r.body}` : r.body));
      setIsPublic(r.public);
      setDraft((d) => {
        if (!d) return d;
        const next = { ...d };
        if (r.changes.status) next.status = r.changes.status as Status;
        if (r.changes.priority) next.priority = r.changes.priority;
        if (r.changes.type) next.type = r.changes.type;
        if ("assigneeId" in r.changes) next.assigneeId = r.changes.assigneeId ?? null;
        if ("groupId" in r.changes) next.groupId = r.changes.groupId ?? null;
        if (typeof r.changes.tags === "string") next.tags = splitTags(r.changes.tags);
        return next;
      });
    },
  });

  if (isLoading) return <Spinner className="flex-1" />;
  if (error || !ticket || !draft) return <div className="p-6"><ErrorText error={error ?? "Ticket not found"} /></div>;

  const names = Object.fromEntries((agents ?? []).map((a) => [String(a.id), a.name]));
  const groupNames = Object.fromEntries((groups ?? []).map((g) => [String(g.id), g.name]));
  const agentsInGroup = draft.groupId ? (groups?.find((g) => g.id === draft.groupId)?.members.map((m) => m.user.id) ?? []) : null;
  const finalStatus = (submitStatus || draft.status) as Status;
  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/\s+/g, "_");
    if (t && !draft.tags.includes(t)) setDraft({ ...draft, tags: [...draft.tags, t] });
    setTagInput("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <Link to="/agent/tickets" className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Back to tickets"><ArrowLeft className="h-4 w-4" /></Link>
        <StatusBadge status={ticket.status} />
        <span className="font-mono text-sm text-slate-500">#{ticket.id}</span>
        {editingSubject ? (
          <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); saveSubject.mutate(); }}>
            <input className="input py-1" value={subject} onChange={(e) => setSubject(e.target.value)} autoFocus />
            <Button size="sm" loading={saveSubject.isPending}>Save</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => { setEditingSubject(false); setSubject(ticket.subject); }}>Cancel</Button>
          </form>
        ) : (
          <h1 className="flex-1 cursor-text truncate text-base font-semibold hover:text-brand-800" onClick={() => setEditingSubject(true)} title="Click to edit subject">{ticket.subject}</h1>
        )}
        {user?.role === "ADMIN" && (
          <Button variant="ghost" size="sm" onClick={() => confirm(`Delete ticket #${ticket.id}? This cannot be undone.`) && del.mutate()} aria-label="Delete ticket">
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Properties */}
        <aside className="w-64 shrink-0 space-y-4 overflow-y-auto border-r border-slate-200 bg-white p-4">
          <div>
            <span className="label">Requester</span>
            <Link to={`/agent/customers/${ticket.requester.id}`} className="flex items-center gap-2 rounded-md border border-slate-200 p-2 hover:bg-slate-50">
              <Avatar name={ticket.requester.name} size="sm" />
              <span className="truncate text-sm font-medium">{ticket.requester.name}</span>
            </Link>
          </div>
          <label className="block">
            <span className="label">Group</span>
            <select className="input" value={draft.groupId ?? ""} onChange={(e) => setDraft({ ...draft, groupId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">—</option>
              {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Assignee</span>
            <select className="input" value={draft.assigneeId ?? ""} onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Unassigned</option>
              {agents?.filter((a) => !agentsInGroup || agentsInGroup.includes(a.id) || a.id === draft.assigneeId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            {user && draft.assigneeId !== user.id && (
              <button type="button" className="mt-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => setDraft({ ...draft, assigneeId: user.id })}>Take it</button>
            )}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Type</span>
              <select className="input px-2" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
                {TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Priority</span>
              <select className="input px-2" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
                {PRIORITIES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="label">Status</span>
            <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Status })}>
              {STATUSES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
            </select>
          </label>
          <div>
            <span className="label">Tags</span>
            <div className="flex flex-wrap gap-1">
              {draft.tags.map((t) => <Tag key={t} onRemove={() => setDraft({ ...draft, tags: draft.tags.filter((x) => x !== t) })}>{t}</Tag>)}
            </div>
            <input
              className="input mt-2 py-1"
              placeholder="Add tag + Enter"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addTag();
                }
              }}
            />
          </div>
          {dirty && !body.trim() && (
            <div className="rounded-md bg-brand-50 p-2 text-xs text-brand-900">
              Unsaved property changes.
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => submit.mutate()} loading={submit.isPending}>Save</Button>
                <Button size="sm" variant="ghost" onClick={() => setDraft(toDraft(ticket))}>Discard</Button>
              </div>
            </div>
          )}
        </aside>

        {/* Conversation */}
        <section className="flex min-w-0 flex-1 flex-col bg-white">
          <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
            {ticket.comments?.map((c) => <CommentItem key={c.id} c={c} requesterId={ticket.requesterId} />)}
          </div>
          <div className="border-t border-slate-200 bg-slate-50 p-4">
            <div className="mb-2 flex items-center gap-1">
              <button
                onClick={() => setIsPublic(true)}
                className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", isPublic ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-800")}
              >
                <MessageSquare className="h-4 w-4" />Public reply
              </button>
              <button
                onClick={() => setIsPublic(false)}
                className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", !isPublic ? "bg-amber-100 text-amber-900 shadow-sm ring-1 ring-amber-200" : "text-slate-500 hover:text-slate-800")}
              >
                <Lock className="h-4 w-4" />Internal note
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <Wand2 className="h-4 w-4 text-slate-400" />
                <select className="input w-48 py-1" aria-label="Apply macro" value="" onChange={(e) => e.target.value && applyMacro.mutate(Number(e.target.value))}>
                  <option value="">Apply macro…</option>
                  {macros?.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
              </div>
            </div>
            <textarea
              className={clsx("input min-h-[120px] resize-y font-[inherit]", !isPublic && "border-amber-300 bg-amber-50 focus:border-amber-500 focus:ring-amber-500/20")}
              placeholder={isPublic ? `Reply to ${ticket.requester.name}… (Markdown supported)` : "Add an internal note visible only to agents…"}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim()) submit.mutate();
              }}
            />
            <ErrorText error={submit.error} />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">{dirty ? `${Object.keys(changes).length} property change(s) will be saved` : "Ctrl/⌘ + Enter to submit"}</span>
              <div className="flex items-center">
                <Button className="rounded-r-none" onClick={() => submit.mutate()} loading={submit.isPending} disabled={!body.trim() && !dirty && !submitStatus}>
                  Submit as {humanize(finalStatus)}
                </Button>
                <select
                  aria-label="Submit as status"
                  className="h-9 rounded-r-md border-l border-brand-800 bg-brand-700 px-1 text-sm text-white focus:outline-none"
                  value={submitStatus}
                  onChange={(e) => setSubmitStatus(e.target.value as Status | "")}
                >
                  <option value="">▾</option>
                  {STATUSES.filter((s) => s !== "NEW").map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Context panel */}
        <aside className="hidden w-80 shrink-0 space-y-5 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4 xl:block">
          <div className="card p-4">
            <div className="flex items-center gap-3">
              <Avatar name={ticket.requester.name} size="lg" />
              <div className="min-w-0">
                <Link to={`/agent/customers/${ticket.requester.id}`} className="block truncate font-semibold hover:text-brand-700">{ticket.requester.name}</Link>
                <div className="flex items-center gap-1 truncate text-xs text-slate-500"><Mail className="h-3 w-3" />{ticket.requester.email}</div>
                {ticket.organization && (
                  <Link to={`/agent/organizations/${ticket.organization.id}`} className="flex items-center gap-1 text-xs text-slate-500 hover:text-brand-700"><Building2 className="h-3 w-3" />{ticket.organization.name}</Link>
                )}
              </div>
            </div>
          </div>

          <div className="card space-y-2 p-4 text-sm">
            <h3 className="flex items-center gap-1.5 font-semibold"><Clock className="h-4 w-4" />SLA & details</h3>
            <div className="flex justify-between"><span className="text-slate-500">Target</span><SlaPill ticket={ticket} /></div>
            <div className="flex justify-between"><span className="text-slate-500">Priority</span><PriorityLabel priority={ticket.priority} /></div>
            <div className="flex justify-between"><span className="text-slate-500">Channel</span><span>{humanize(ticket.channel)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Created</span><span title={formatDate(ticket.createdAt)}>{timeAgo(ticket.createdAt)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">First reply</span><span>{ticket.firstRepliedAt ? timeAgo(ticket.firstRepliedAt) : "—"}</span></div>
            {ticket.satisfaction && (
              <div className="flex justify-between">
                <span className="text-slate-500">Satisfaction</span>
                {ticket.satisfaction === "GOOD" ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700"><ThumbsUp className="h-3.5 w-3.5" />Good</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-700"><ThumbsDown className="h-3.5 w-3.5" />Bad</span>
                )}
              </div>
            )}
            {ticket.satisfactionComment && <p className="rounded bg-slate-50 p-2 text-xs italic text-slate-600">"{ticket.satisfactionComment}"</p>}
          </div>

          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold">Requester's tickets</h3>
            <ul className="space-y-1.5">
              {requesterTickets?.map((t) => (
                <li key={t.id}>
                  <Link to={`/agent/tickets/${t.id}`} className={clsx("flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50", t.id === ticket.id && "font-semibold")}>
                    <StatusBadge status={t.status} />
                    <span className="truncate">{t.subject}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-4">
            <button className="flex w-full items-center justify-between text-sm font-semibold" onClick={() => setShowEvents((s) => !s)}>
              <span className="flex items-center gap-1.5"><History className="h-4 w-4" />Activity ({ticket.events?.length ?? 0})</span>
              <span className="text-xs font-normal text-brand-700">{showEvents ? "Hide" : "Show"}</span>
            </button>
            {showEvents && (
              <ol className="mt-3 space-y-2 border-l border-slate-200 pl-3">
                {ticket.events?.map((e) => (
                  <li key={e.id} className="text-xs">
                    <span className="font-medium text-slate-800">{e.actor?.name ?? (e.source.startsWith("trigger:") ? e.source.replace("trigger:", "⚡ ") : "System")}</span>{" "}
                    <span className="text-slate-600">{describeEvent(e, names, groupNames)}</span>
                    <div className="text-slate-400">{timeAgo(e.createdAt)}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
