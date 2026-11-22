import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { Ticket, User } from "../../lib/types";
import { PRIORITIES, STATUSES, TYPES } from "../../lib/types";
import { humanize } from "../../lib/format";
import { useAgents, useGroups } from "../../lib/queries";
import { Button, ErrorText, Field, PageHeader } from "../../components/ui";

export default function NewTicket() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const [requesterQuery, setRequesterQuery] = useState("");
  const [requester, setRequester] = useState<User | null>(null);
  const [newRequester, setNewRequester] = useState({ name: "", email: "" });
  const [form, setForm] = useState({
    subject: "",
    body: "",
    priority: "NORMAL",
    type: "QUESTION",
    status: "OPEN",
    assigneeId: "",
    groupId: "",
    tags: "",
  });

  const prefillId = params.get("requesterId");
  useQuery({
    queryKey: ["user", prefillId],
    enabled: Boolean(prefillId),
    queryFn: () => api.get<{ user: User }>(`/users/${prefillId}`).then((r) => { setRequester(r.user); return r.user; }),
  });

  const { data: matches } = useQuery({
    queryKey: ["users", "search", requesterQuery],
    enabled: requesterQuery.length > 1 && !requester,
    queryFn: () => api.get<{ users: User[] }>(`/users?role=CUSTOMER&pageSize=8&q=${encodeURIComponent(requesterQuery)}`).then((r) => r.users),
  });

  const create = useMutation({
    mutationFn: () =>
      api.post<{ ticket: Ticket }>("/tickets", {
        subject: form.subject,
        body: form.body,
        priority: form.priority,
        type: form.type,
        status: form.status,
        assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
        groupId: form.groupId ? Number(form.groupId) : null,
        tags: form.tags,
        ...(requester ? { requesterId: requester.id } : newRequester.email ? { requester: newRequester } : {}),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["tickets"] });
      qc.invalidateQueries({ queryKey: ["views"] });
      navigate(`/agent/tickets/${r.ticket.id}`);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader title="New ticket" subtitle="Log a request on behalf of a customer (phone, chat, walk-in…)" />
      <form onSubmit={submit} className="mx-auto grid max-w-5xl gap-6 p-6 lg:grid-cols-3">
        <div className="card space-y-4 p-5 lg:col-span-2">
          <ErrorText error={create.error} />
          <div>
            <span className="label">Requester</span>
            {requester ? (
              <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm">
                <span><span className="font-medium">{requester.name}</span> <span className="text-slate-500">· {requester.email}</span></span>
                <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setRequester(null)}>Change</button>
              </div>
            ) : (
              <div className="relative">
                <input className="input" placeholder="Search existing customers by name or email…" value={requesterQuery} onChange={(e) => setRequesterQuery(e.target.value)} />
                {matches && matches.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
                    {matches.map((u) => (
                      <li key={u.id}>
                        <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setRequester(u); setRequesterQuery(""); }}>
                          <span className="font-medium">{u.name}</span> <span className="text-slate-500">· {u.email}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-slate-500">Or create a new customer:</p>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input className="input" placeholder="Name" value={newRequester.name} onChange={(e) => setNewRequester({ ...newRequester, name: e.target.value })} />
                  <input className="input" type="email" placeholder="Email" value={newRequester.email} onChange={(e) => setNewRequester({ ...newRequester, email: e.target.value })} />
                </div>
              </div>
            )}
          </div>
          <Field label="Subject">
            <input className="input" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </Field>
          <Field label="Description" hint="Markdown supported. This becomes the first public comment.">
            <textarea className="input min-h-[180px]" required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </Field>
        </div>
        <div className="card h-fit space-y-4 p-5">
          <Field label="Status">
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
              </select>
            </Field>
            <Field label="Priority">
              <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {PRIORITIES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Group">
            <select className="input" value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
              <option value="">—</option>
              {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          <Field label="Assignee">
            <select className="input" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              <option value="">Unassigned</option>
              {agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Tags" hint="Space or comma separated">
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </Field>
          <Button type="submit" className="w-full" loading={create.isPending} disabled={!requester && !newRequester.email}>Create ticket</Button>
        </div>
      </form>
    </div>
  );
}
