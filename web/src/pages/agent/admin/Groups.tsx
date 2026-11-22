import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../../lib/api";
import { useAgents, useGroups } from "../../../lib/queries";
import { Avatar, Button, ErrorText, Field, Modal, PageHeader, Spinner } from "../../../components/ui";

type Form = { id?: number; name: string; description: string; memberIds: number[] };

export default function Groups() {
  const qc = useQueryClient();
  const { data: groups, isLoading } = useGroups();
  const { data: agents } = useAgents();
  const [form, setForm] = useState<Form | null>(null);
  const done = () => {
    setForm(null);
    qc.invalidateQueries({ queryKey: ["groups"] });
  };
  const save = useMutation({
    mutationFn: (f: Form) => {
      const payload = { name: f.name, description: f.description || null, memberIds: f.memberIds };
      return f.id ? api.patch(`/groups/${f.id}`, payload) : api.post("/groups", payload);
    },
    onSuccess: done,
  });
  const del = useMutation({ mutationFn: (id: number) => api.del(`/groups/${id}`), onSuccess: done });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form) save.mutate(form);
  };

  return (
    <>
      <PageHeader title="Groups" subtitle="Organize agents into teams and route tickets to them." actions={<Button onClick={() => setForm({ name: "", description: "", memberIds: [] })}><Plus className="h-4 w-4" />Add group</Button>} />
      <div className="grid gap-4 p-6 md:grid-cols-2 xl:grid-cols-3">
        {isLoading ? <Spinner /> : groups?.map((g) => (
          <button key={g.id} className="card p-5 text-left transition hover:shadow-md" onClick={() => setForm({ id: g.id, name: g.name, description: g.description ?? "", memberIds: g.members.map((m) => m.user.id) })}>
            <div className="font-semibold">{g.name}</div>
            <div className="mt-0.5 text-sm text-slate-500">{g.description || "No description"}</div>
            <div className="mt-4 flex items-center justify-between">
              <div className="flex -space-x-2">{g.members.map((m) => <span key={m.user.id} className="rounded-full ring-2 ring-white"><Avatar name={m.user.name} size="sm" /></span>)}</div>
              <span className="text-xs text-slate-500">{g._count?.tickets ?? 0} tickets</span>
            </div>
          </button>
        ))}
      </div>
      <Modal open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit group" : "Add group"}>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <ErrorText error={save.error ?? del.error} />
            <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <div>
              <span className="label">Members</span>
              <div className="grid grid-cols-2 gap-2">
                {agents?.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.memberIds.includes(a.id)} onChange={(e) => setForm({ ...form, memberIds: e.target.checked ? [...form.memberIds, a.id] : form.memberIds.filter((x) => x !== a.id) })} />
                    {a.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-between">
              {form.id ? <Button type="button" variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this group?") && del.mutate(form.id!)}><Trash2 className="h-4 w-4" />Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
