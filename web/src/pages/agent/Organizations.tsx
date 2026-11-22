import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { api } from "../../lib/api";
import type { Organization } from "../../lib/types";
import { Button, EmptyState, ErrorText, Field, Modal, PageHeader, Spinner } from "../../components/ui";

export default function Organizations() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", domain: "", notes: "" });
  const { data, isLoading } = useQuery({ queryKey: ["organizations"], queryFn: () => api.get<{ organizations: Organization[] }>("/organizations").then((r) => r.organizations) });
  const create = useMutation({
    mutationFn: () => api.post("/organizations", { name: form.name, domain: form.domain || null, notes: form.notes || null }),
    onSuccess: () => {
      setOpen(false);
      setForm({ name: "", domain: "", notes: "" });
      qc.invalidateQueries({ queryKey: ["organizations"] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader title="Organizations" actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add organization</Button>} />
      <div className="p-6">
        {isLoading ? (
          <Spinner />
        ) : !data?.length ? (
          <EmptyState icon={<Building2 className="h-10 w-10" />} title="No organizations yet" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((o) => (
              <Link key={o.id} to={`/agent/organizations/${o.id}`} className="card p-5 transition hover:shadow-md">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-100 text-brand-800"><Building2 className="h-5 w-5" /></span>
                  <div>
                    <div className="font-semibold">{o.name}</div>
                    <div className="text-xs text-slate-500">{o.domain ?? "No domain"}</div>
                  </div>
                </div>
                <div className="mt-4 flex gap-6 text-sm text-slate-600">
                  <span><strong className="text-slate-900">{o._count?.users ?? 0}</strong> users</span>
                  <span><strong className="text-slate-900">{o._count?.tickets ?? 0}</strong> tickets</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add organization">
        <form onSubmit={submit} className="space-y-4">
          <ErrorText error={create.error} />
          <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email domain" hint="Customers with this email domain are added automatically"><input className="input" placeholder="example.com" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} /></Field>
          <Field label="Notes"><textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.isPending}>Add</Button></div>
        </form>
      </Modal>
    </div>
  );
}
