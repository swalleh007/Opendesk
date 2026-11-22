import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../../lib/api";
import type { Macro, MacroActions } from "../../../lib/types";
import { PRIORITIES, STATUSES, TYPES } from "../../../lib/types";
import { humanize } from "../../../lib/format";
import { useAgents, useGroups } from "../../../lib/queries";
import { Button, ErrorText, Field, Modal, PageHeader, Spinner, Tag, Toggle } from "../../../components/ui";

type Form = { id?: number; title: string; description: string; body: string; actions: MacroActions; active: boolean; addTags: string };

function summarize(a: MacroActions, agents: Record<number, string>, groups: Record<number, string>) {
  const out: string[] = [];
  if (a.status) out.push(`Status → ${humanize(a.status)}`);
  if (a.priority) out.push(`Priority → ${humanize(a.priority)}`);
  if (a.type) out.push(`Type → ${humanize(a.type)}`);
  if (a.assigneeId !== undefined) out.push(`Assignee → ${a.assigneeId === "me" ? "current agent" : a.assigneeId === null ? "unassigned" : agents[a.assigneeId]}`);
  if (a.groupId !== undefined) out.push(`Group → ${a.groupId === null ? "none" : groups[a.groupId]}`);
  if (a.addTags?.length) out.push(`+tags ${a.addTags.join(", ")}`);
  if (a.public === false) out.push("Internal note");
  return out;
}

export default function Macros() {
  const qc = useQueryClient();
  const { data: macros, isLoading } = useQuery({ queryKey: ["macros", "all"], queryFn: () => api.get<{ macros: Macro[] }>("/macros?all=1").then((r) => r.macros) });
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const [form, setForm] = useState<Form | null>(null);
  const agentNames = Object.fromEntries((agents ?? []).map((a) => [a.id, a.name]));
  const groupNames = Object.fromEntries((groups ?? []).map((g) => [g.id, g.name]));
  const done = () => {
    setForm(null);
    qc.invalidateQueries({ queryKey: ["macros"] });
  };
  const save = useMutation({
    mutationFn: (f: Form) => {
      const actions: MacroActions = { ...f.actions, addTags: f.addTags.split(/[\s,]+/).filter(Boolean) };
      const payload = { title: f.title, description: f.description || null, body: f.body || null, actions, active: f.active };
      return f.id ? api.patch(`/macros/${f.id}`, payload) : api.post("/macros", payload);
    },
    onSuccess: done,
  });
  const del = useMutation({ mutationFn: (id: number) => api.del(`/macros/${id}`), onSuccess: done });
  const setAction = <K extends keyof MacroActions>(k: K, v: MacroActions[K] | undefined) => {
    if (!form) return;
    const actions = { ...form.actions };
    if (v === undefined) delete actions[k];
    else actions[k] = v;
    setForm({ ...form, actions });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form) save.mutate(form);
  };

  return (
    <>
      <PageHeader title="Macros" subtitle="Canned responses that can also update ticket fields in one click." actions={<Button onClick={() => setForm({ title: "", description: "", body: "", actions: {}, active: true, addTags: "" })}><Plus className="h-4 w-4" />Add macro</Button>} />
      <div className="space-y-3 p-6">
        {isLoading ? <Spinner /> : macros?.map((m) => (
          <button key={m.id} className="card flex w-full items-start justify-between gap-4 p-4 text-left hover:shadow-md" onClick={() => setForm({ id: m.id, title: m.title, description: m.description ?? "", body: m.body ?? "", actions: m.actions, active: m.active, addTags: (m.actions.addTags ?? []).join(" ") })}>
            <div className="min-w-0">
              <div className="font-semibold">{m.title} {!m.active && <span className="text-xs font-normal text-slate-400">(inactive)</span>}</div>
              <div className="text-sm text-slate-500">{m.description}</div>
              <div className="mt-2 flex flex-wrap gap-1">{summarize(m.actions, agentNames, groupNames).map((s) => <Tag key={s}>{s}</Tag>)}</div>
            </div>
          </button>
        ))}
      </div>
      <Modal wide open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit macro" : "Add macro"}>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <ErrorText error={save.error ?? del.error} />
            <div className="grid grid-cols-2 gap-4">
              <Field label="Title"><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
              <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            </div>
            <Field label="Comment" hint="Placeholders: {{requester.first_name}}, {{requester.name}}, {{agent.name}}, {{ticket.id}}, {{ticket.subject}}">
              <textarea className="input min-h-[140px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Set status">
                <select className="input" value={form.actions.status ?? ""} onChange={(e) => setAction("status", (e.target.value || undefined) as MacroActions["status"])}>
                  <option value="">No change</option>{STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
                </select>
              </Field>
              <Field label="Set priority">
                <select className="input" value={form.actions.priority ?? ""} onChange={(e) => setAction("priority", (e.target.value || undefined) as MacroActions["priority"])}>
                  <option value="">No change</option>{PRIORITIES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
                </select>
              </Field>
              <Field label="Set type">
                <select className="input" value={form.actions.type ?? ""} onChange={(e) => setAction("type", (e.target.value || undefined) as MacroActions["type"])}>
                  <option value="">No change</option>{TYPES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
                </select>
              </Field>
              <Field label="Set assignee">
                <select
                  className="input"
                  value={form.actions.assigneeId === undefined ? "" : form.actions.assigneeId === null ? "none" : String(form.actions.assigneeId)}
                  onChange={(e) => setAction("assigneeId", e.target.value === "" ? undefined : e.target.value === "none" ? null : e.target.value === "me" ? "me" : Number(e.target.value))}
                >
                  <option value="">No change</option><option value="me">Current agent</option><option value="none">Unassigned</option>
                  {agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="Set group">
                <select className="input" value={form.actions.groupId === undefined ? "" : String(form.actions.groupId ?? "none")} onChange={(e) => setAction("groupId", e.target.value === "" ? undefined : e.target.value === "none" ? null : Number(e.target.value))}>
                  <option value="">No change</option><option value="none">No group</option>
                  {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </Field>
              <Field label="Add tags"><input className="input" value={form.addTags} onChange={(e) => setForm({ ...form, addTags: e.target.value })} /></Field>
            </div>
            <div className="flex items-center gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.actions.public === false} onChange={(e) => setAction("public", e.target.checked ? false : undefined)} />Post as internal note</label>
              <label className="flex items-center gap-2"><Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active" />Active</label>
            </div>
            <div className="flex justify-between">
              {form.id ? <Button type="button" variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this macro?") && del.mutate(form.id!)}><Trash2 className="h-4 w-4" />Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
