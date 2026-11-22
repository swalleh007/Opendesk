import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Users } from "lucide-react";
import { api, qs } from "../../lib/api";
import type { Organization, User } from "../../lib/types";
import { timeAgo } from "../../lib/format";
import { Avatar, Button, EmptyState, ErrorText, Field, Modal, PageHeader, Spinner } from "../../components/ui";

export default function Customers() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", organizationId: "" });
  const { data, isLoading } = useQuery({
    queryKey: ["users", "customers", q],
    queryFn: () => api.get<{ users: User[]; total: number }>(`/users${qs({ role: "CUSTOMER", q, pageSize: 100 })}`),
  });
  const { data: orgs } = useQuery({ queryKey: ["organizations"], queryFn: () => api.get<{ organizations: Organization[] }>("/organizations").then((r) => r.organizations) });
  const create = useMutation({
    mutationFn: () =>
      api.post("/users", { name: form.name, email: form.email, phone: form.phone || null, organizationId: form.organizationId ? Number(form.organizationId) : null, role: "CUSTOMER" }),
    onSuccess: () => {
      setOpen(false);
      setForm({ name: "", email: "", phone: "", organizationId: "" });
      qc.invalidateQueries({ queryKey: ["users"] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader title="Customers" subtitle={data ? `${data.total} customers` : undefined} actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add customer</Button>} />
      <div className="p-6">
        <div className="relative mb-4 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="card overflow-hidden">
          {isLoading ? (
            <Spinner />
          ) : !data?.users.length ? (
            <EmptyState icon={<Users className="h-10 w-10" />} title="No customers found" />
          ) : (
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="table-head">Name</th>
                  <th className="table-head">Email</th>
                  <th className="table-head">Organization</th>
                  <th className="table-head">Tickets</th>
                  <th className="table-head">Since</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="table-cell">
                      <Link to={`/agent/customers/${u.id}`} className="flex items-center gap-2 font-medium hover:text-brand-700"><Avatar name={u.name} size="sm" />{u.name}</Link>
                    </td>
                    <td className="table-cell text-slate-600">{u.email}</td>
                    <td className="table-cell">{u.organization ? <Link className="hover:text-brand-700" to={`/agent/organizations/${u.organization.id}`}>{u.organization.name}</Link> : <span className="text-slate-400">—</span>}</td>
                    <td className="table-cell tabular-nums">{u._count?.requestedTickets ?? 0}</td>
                    <td className="table-cell text-slate-500">{u.createdAt && timeAgo(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add customer">
        <form onSubmit={submit} className="space-y-4">
          <ErrorText error={create.error} />
          <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Organization">
            <select className="input" value={form.organizationId} onChange={(e) => setForm({ ...form, organizationId: e.target.value })}>
              <option value="">—</option>
              {orgs?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.isPending}>Add customer</Button></div>
        </form>
      </Modal>
    </div>
  );
}
