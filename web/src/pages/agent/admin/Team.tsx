import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../../../lib/api";
import type { Role, User } from "../../../lib/types";
import { humanize } from "../../../lib/format";
import { useAgents, useGroups } from "../../../lib/queries";
import { useAuth } from "../../../lib/auth";
import { Avatar, Button, ErrorText, Field, Modal, PageHeader, Spinner, Toggle } from "../../../components/ui";

type Form = { id?: number; name: string; email: string; role: Role; password: string; groupIds: number[]; active: boolean };
const empty: Form = { name: "", email: "", role: "AGENT", password: "", groupIds: [], active: true };

export default function Team() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const { data: agents, isLoading } = useAgents();
  const { data: groups } = useGroups();
  const [form, setForm] = useState<Form | null>(null);

  const save = useMutation({
    mutationFn: (f: Form) => {
      const payload = { name: f.name, email: f.email, role: f.role, groupIds: f.groupIds, active: f.active, ...(f.password ? { password: f.password } : {}) };
      return f.id ? api.patch(`/users/${f.id}`, payload) : api.post("/users", payload);
    },
    onSuccess: () => {
      setForm(null);
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["groups"] });
    },
  });

  const edit = async (u: User) => {
    const full = await api.get<{ user: User }>(`/users/${u.id}`);
    setForm({ id: u.id, name: u.name, email: u.email, role: u.role, password: "", groupIds: full.user.groups?.map((g) => g.group.id) ?? [], active: u.active ?? true });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form) save.mutate(form);
  };

  return (
    <>
      <PageHeader title="Team members" subtitle="Agents work tickets; admins also manage settings." actions={<Button onClick={() => setForm(empty)}><Plus className="h-4 w-4" />Add team member</Button>} />
      <div className="p-6">
        <div className="card overflow-hidden">
          {isLoading ? <Spinner /> : (
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50"><tr><th className="table-head">Name</th><th className="table-head">Role</th><th className="table-head">Open tickets</th><th className="table-head">Status</th><th className="table-head" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {agents?.map((a) => (
                  <tr key={a.id}>
                    <td className="table-cell"><div className="flex items-center gap-2"><Avatar name={a.name} size="sm" /><div><div className="font-medium">{a.name}</div><div className="text-xs text-slate-500">{a.email}</div></div></div></td>
                    <td className="table-cell">{humanize(a.role)}</td>
                    <td className="table-cell tabular-nums">{a._count?.assignedTickets ?? 0}</td>
                    <td className="table-cell">{a.active ? <span className="text-emerald-700">Active</span> : <span className="text-slate-400">Suspended</span>}</td>
                    <td className="table-cell text-right"><Button variant="secondary" size="sm" onClick={() => edit(a)}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <Modal open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit team member" : "Add team member"}>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <ErrorText error={save.error} />
            <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Role">
              <select className="input" value={form.role} disabled={form.id === me?.id} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="AGENT">Agent</option>
                <option value="ADMIN">Admin</option>
              </select>
            </Field>
            <Field label={form.id ? "New password" : "Password"} hint={form.id ? "Leave blank to keep the current password" : "At least 8 characters"}>
              <input className="input" type="password" minLength={8} required={!form.id} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <div>
              <span className="label">Groups</span>
              <div className="flex flex-wrap gap-3">
                {groups?.map((g) => (
                  <label key={g.id} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={form.groupIds.includes(g.id)} onChange={(e) => setForm({ ...form, groupIds: e.target.checked ? [...form.groupIds, g.id] : form.groupIds.filter((x) => x !== g.id) })} />
                    {g.name}
                  </label>
                ))}
              </div>
            </div>
            {form.id && form.id !== me?.id && (
              <div className="flex items-center justify-between"><span className="text-sm font-medium">Active</span><Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active" /></div>
            )}
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending}>Save</Button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
