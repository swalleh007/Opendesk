import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../../lib/api";
import type { View, ViewConditions } from "../../../lib/types";
import { PRIORITIES, STATUSES, TYPES } from "../../../lib/types";
import { humanize } from "../../../lib/format";
import { useAgents, useGroups } from "../../../lib/queries";
import { Button, ErrorText, Field, Modal, PageHeader, Spinner, Toggle } from "../../../components/ui";

type Form = { id?: number; title: string; conditions: ViewConditions; position: number; active: boolean };

function MultiCheck<T extends string>({ label, options, value, onChange }: { label: string; options: T[]; value?: T[]; onChange: (v: T[] | undefined) => void }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={value?.includes(o) ?? false}
              onChange={(e) => {
                const next = e.target.checked ? [...(value ?? []), o] : (value ?? []).filter((x) => x !== o);
                onChange(next.length ? next : undefined);
              }}
            />
            {humanize(o)}
          </label>
        ))}
      </div>
    </div>
  );
}

export default function Views() {
  const qc = useQueryClient();
  const { data: views, isLoading } = useQuery({ queryKey: ["views", "all"], queryFn: () => api.get<{ views: View[] }>("/views?all=1").then((r) => r.views) });
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const [form, setForm] = useState<Form | null>(null);
  const done = () => {
    setForm(null);
    qc.invalidateQueries({ queryKey: ["views"] });
  };
  const save = useMutation({
    mutationFn: (f: Form) => {
      const payload = { title: f.title, conditions: f.conditions, position: f.position, active: f.active };
      return f.id ? api.patch(`/views/${f.id}`, payload) : api.post("/views", payload);
    },
    onSuccess: done,
  });
  const del = useMutation({ mutationFn: (id: number) => api.del(`/views/${id}`), onSuccess: done });
  const setCond = <K extends keyof ViewConditions>(k: K, v: ViewConditions[K] | undefined) => {
    if (!form) return;
    const conditions = { ...form.conditions };
    if (v === undefined || v === "") delete conditions[k];
    else conditions[k] = v;
    setForm({ ...form, conditions });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form) save.mutate(form);
  };

  return (
    <>
      <PageHeader title="Views" subtitle="Saved ticket filters shown in every agent's sidebar." actions={<Button onClick={() => setForm({ title: "", conditions: {}, position: views?.length ?? 0, active: true })}><Plus className="h-4 w-4" />Add view</Button>} />
      <div className="p-6">
        <div className="card divide-y divide-slate-100">
          {isLoading ? <Spinner /> : views?.map((v) => (
            <button key={v.id} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50" onClick={() => setForm({ id: v.id, title: v.title, conditions: v.conditions, position: v.position, active: v.active })}>
              <span className="font-medium">{v.title} {!v.active && <span className="text-xs font-normal text-slate-400">(inactive)</span>}</span>
              <span className="text-sm tabular-nums text-slate-500">{v.count} tickets</span>
            </button>
          ))}
        </div>
      </div>
      <Modal open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit view" : "Add view"} wide>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <ErrorText error={save.error ?? del.error} />
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2"><Field label="Title"><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field></div>
              <Field label="Position"><input className="input" type="number" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value) })} /></Field>
            </div>
            <MultiCheck label="Status is" options={STATUSES} value={form.conditions.status} onChange={(v) => setCond("status", v)} />
            <MultiCheck label="Priority is" options={PRIORITIES} value={form.conditions.priority} onChange={(v) => setCond("priority", v)} />
            <MultiCheck label="Type is" options={TYPES} value={form.conditions.type} onChange={(v) => setCond("type", v)} />
            <div className="grid grid-cols-3 gap-4">
              <Field label="Assignee">
                <select className="input" value={form.conditions.assignee === undefined ? "" : String(form.conditions.assignee)} onChange={(e) => setCond("assignee", e.target.value === "" ? undefined : e.target.value === "me" || e.target.value === "unassigned" ? e.target.value : Number(e.target.value))}>
                  <option value="">Anyone</option><option value="me">Current agent</option><option value="unassigned">Unassigned</option>
                  {agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="Group">
                <select className="input" value={form.conditions.groupId ?? ""} onChange={(e) => setCond("groupId", e.target.value ? Number(e.target.value) : undefined)}>
                  <option value="">Any</option>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </Field>
              <Field label="Has tag"><input className="input" value={form.conditions.tag ?? ""} onChange={(e) => setCond("tag", e.target.value.trim().toLowerCase() || undefined)} /></Field>
            </div>
            <div className="flex items-center gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.conditions.slaBreached ?? false} onChange={(e) => setCond("slaBreached", e.target.checked || undefined)} />Only SLA-breached tickets</label>
              <label className="flex items-center gap-2"><Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active" />Active</label>
            </div>
            <div className="flex justify-between">
              {form.id ? <Button type="button" variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this view?") && del.mutate(form.id!)}><Trash2 className="h-4 w-4" />Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
