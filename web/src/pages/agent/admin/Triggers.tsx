import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X, Zap } from "lucide-react";
import { api } from "../../../lib/api";
import type { Trigger, TriggerAction, TriggerCondition } from "../../../lib/types";
import { PRIORITIES, STATUSES, TYPES } from "../../../lib/types";
import { humanize } from "../../../lib/format";
import { useAgents, useGroups } from "../../../lib/queries";
import { Button, ErrorText, Field, Modal, PageHeader, Spinner, Toggle } from "../../../components/ui";

type Form = Omit<Trigger, "id"> & { id?: number };

const CONDITION_FIELDS: { value: string; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "type", label: "Type" },
  { value: "channel", label: "Channel" },
  { value: "subject", label: "Subject" },
  { value: "comment", label: "Latest comment" },
  { value: "tags", label: "Tags" },
  { value: "requester_email", label: "Requester email" },
  { value: "assigneeId", label: "Assignee" },
  { value: "groupId", label: "Group" },
];
const ENUM_VALUES: Record<string, string[]> = { status: STATUSES, priority: PRIORITIES, type: TYPES, channel: ["WEB", "EMAIL", "AGENT", "API"] };
const ACTION_TYPES = [
  { value: "set:status", label: "Set status" },
  { value: "set:priority", label: "Set priority" },
  { value: "set:type", label: "Set type" },
  { value: "set:assigneeId", label: "Assign to" },
  { value: "set:groupId", label: "Set group" },
  { value: "add_tags", label: "Add tags" },
  { value: "remove_tags", label: "Remove tags" },
  { value: "public_reply", label: "Send public reply" },
  { value: "internal_note", label: "Add internal note" },
];

const actionKey = (a: TriggerAction) => (a.type === "set" ? `set:${a.field}` : a.type);

export default function Triggers() {
  const qc = useQueryClient();
  const { data: triggers, isLoading } = useQuery({ queryKey: ["triggers"], queryFn: () => api.get<{ triggers: Trigger[] }>("/triggers").then((r) => r.triggers) });
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const [form, setForm] = useState<Form | null>(null);
  const done = () => {
    setForm(null);
    qc.invalidateQueries({ queryKey: ["triggers"] });
  };
  const save = useMutation({
    mutationFn: (f: Form) => {
      const { id, ...payload } = f;
      return id ? api.patch(`/triggers/${id}`, payload) : api.post("/triggers", payload);
    },
    onSuccess: done,
  });
  const toggle = useMutation({ mutationFn: (t: Trigger) => api.patch(`/triggers/${t.id}`, { active: !t.active }), onSuccess: () => qc.invalidateQueries({ queryKey: ["triggers"] }) });
  const del = useMutation({ mutationFn: (id: number) => api.del(`/triggers/${id}`), onSuccess: done });

  const valueInput = (field: string, value: string, onChange: (v: string) => void) => {
    if (ENUM_VALUES[field]) {
      return (
        <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select…</option>{ENUM_VALUES[field].map((v) => <option key={v} value={v}>{humanize(v)}</option>)}
        </select>
      );
    }
    if (field === "assigneeId" || field === "groupId") {
      const opts = field === "assigneeId" ? agents?.map((a) => [a.id, a.name]) : groups?.map((g) => [g.id, g.name]);
      return (
        <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{field === "assigneeId" ? "Unassigned" : "No group"}</option>
          {opts?.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      );
    }
    return <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Value" />;
  };

  const updateCond = (i: number, patch: Partial<TriggerCondition>) => form && setForm({ ...form, conditions: form.conditions.map((c, j) => (i === j ? { ...c, ...patch } : c)) });
  const updateAction = (i: number, a: TriggerAction) => form && setForm({ ...form, actions: form.actions.map((x, j) => (i === j ? a : x)) });
  const changeActionType = (i: number, key: string) => {
    const a: TriggerAction = key.startsWith("set:") ? { type: "set", field: key.slice(4) as "status", value: "" } : { type: key as "add_tags", value: "" };
    updateAction(i, a);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const actions = form.actions.map((a) =>
      a.type === "set" && (a.field === "assigneeId" || a.field === "groupId") ? { ...a, value: a.value === "" || a.value === null ? null : Number(a.value) } : a,
    );
    save.mutate({ ...form, actions });
  };

  return (
    <>
      <PageHeader
        title="Triggers"
        subtitle="Business rules that run automatically when tickets are created or updated, in order."
        actions={<Button onClick={() => setForm({ title: "", active: true, position: triggers?.length ?? 0, event: "created", conditions: [{ field: "subject", operator: "contains", value: "" }], actions: [{ type: "add_tags", value: "" }] })}><Plus className="h-4 w-4" />Add trigger</Button>}
      />
      <div className="space-y-3 p-6">
        {isLoading ? <Spinner /> : triggers?.map((t) => (
          <div key={t.id} className="card flex items-center gap-4 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><Zap className="h-4 w-4" /></span>
            <button className="min-w-0 flex-1 text-left" onClick={() => setForm({ ...t })}>
              <div className="font-semibold hover:text-brand-700">{t.title}</div>
              <div className="truncate text-sm text-slate-500">
                On ticket {t.event === "any" ? "create or update" : t.event} · {t.conditions.length ? t.conditions.map((c) => `${c.field} ${c.operator.replace("_", " ")} "${c.value}"`).join(" AND ") : "always"} → {t.actions.length} action(s)
              </div>
            </button>
            <Toggle checked={t.active} onChange={() => toggle.mutate(t)} label={`Toggle ${t.title}`} />
          </div>
        ))}
      </div>
      <Modal wide open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit trigger" : "Add trigger"}>
        {form && (
          <form onSubmit={submit} className="space-y-5">
            <ErrorText error={save.error ?? del.error} />
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2"><Field label="Title"><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field></div>
              <Field label="Runs when ticket is">
                <select className="input" value={form.event} onChange={(e) => setForm({ ...form, event: e.target.value as Form["event"] })}>
                  <option value="created">Created</option><option value="updated">Updated</option><option value="any">Created or updated</option>
                </select>
              </Field>
            </div>
            <div>
              <span className="label">Meet ALL of the following conditions</span>
              <div className="space-y-2">
                {form.conditions.map((c, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_1.5fr_auto] gap-2">
                    <select className="input" value={c.field} onChange={(e) => updateCond(i, { field: e.target.value, value: "" })}>
                      {CONDITION_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </select>
                    <select className="input" value={c.operator} onChange={(e) => updateCond(i, { operator: e.target.value as TriggerCondition["operator"] })}>
                      <option value="is">Is</option><option value="is_not">Is not</option><option value="contains">Contains</option><option value="not_contains">Does not contain</option>
                    </select>
                    {valueInput(c.field, c.value, (v) => updateCond(i, { value: v }))}
                    <button type="button" className="p-2 text-slate-400 hover:text-rose-600" onClick={() => setForm({ ...form, conditions: form.conditions.filter((_, j) => j !== i) })} aria-label="Remove condition"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <Button type="button" variant="secondary" size="sm" onClick={() => setForm({ ...form, conditions: [...form.conditions, { field: "status", operator: "is", value: "" }] })}><Plus className="h-3.5 w-3.5" />Add condition</Button>
              </div>
            </div>
            <div>
              <span className="label">Perform these actions</span>
              <div className="space-y-2">
                {form.actions.map((a, i) => (
                  <div key={i} className="grid grid-cols-[1fr_2fr_auto] items-start gap-2">
                    <select className="input" value={actionKey(a)} onChange={(e) => changeActionType(i, e.target.value)}>
                      {ACTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                    {a.type === "set" ? (
                      valueInput(a.field, a.value === null ? "" : String(a.value), (v) => updateAction(i, { ...a, value: v }))
                    ) : a.type === "public_reply" || a.type === "internal_note" ? (
                      <textarea className="input min-h-[80px]" value={a.value} placeholder="Supports {{requester.first_name}}, {{ticket.id}}…" onChange={(e) => updateAction(i, { ...a, value: e.target.value })} />
                    ) : (
                      <input className="input" value={a.value} placeholder="tag_one tag_two" onChange={(e) => updateAction(i, { ...a, value: e.target.value })} />
                    )}
                    <button type="button" className="p-2 text-slate-400 hover:text-rose-600" onClick={() => setForm({ ...form, actions: form.actions.filter((_, j) => j !== i) })} aria-label="Remove action"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <Button type="button" variant="secondary" size="sm" onClick={() => setForm({ ...form, actions: [...form.actions, { type: "add_tags", value: "" }] })}><Plus className="h-3.5 w-3.5" />Add action</Button>
              </div>
            </div>
            <div className="flex justify-between">
              {form.id ? <Button type="button" variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this trigger?") && del.mutate(form.id!)}><Trash2 className="h-4 w-4" />Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
