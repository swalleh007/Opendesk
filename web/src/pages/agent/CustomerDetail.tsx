import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../../lib/api";
import type { Organization, Ticket, User } from "../../lib/types";
import { formatDate, humanize } from "../../lib/format";
import { Avatar, Button, EmptyState, ErrorText, Field, PageHeader, Spinner } from "../../components/ui";
import { TicketTable } from "./TicketList";

export default function CustomerDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["user", id], queryFn: () => api.get<{ user: User; tickets: Ticket[] }>(`/users/${id}`) });
  const { data: orgs } = useQuery({ queryKey: ["organizations"], queryFn: () => api.get<{ organizations: Organization[] }>("/organizations").then((r) => r.organizations) });
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "", organizationId: "" });
  useEffect(() => {
    if (data) setForm({ name: data.user.name, email: data.user.email, phone: data.user.phone ?? "", notes: data.user.notes ?? "", organizationId: data.user.organizationId ? String(data.user.organizationId) : "" });
  }, [data]);
  const save = useMutation({
    mutationFn: () => api.patch(`/users/${id}`, { ...form, phone: form.phone || null, notes: form.notes || null, organizationId: form.organizationId ? Number(form.organizationId) : null }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["user", id] }),
  });

  if (isLoading) return <Spinner className="flex-1" />;
  if (!data) return <div className="p-6"><ErrorText error={error} /></div>;
  const { user, tickets } = data;
  const staff = user.role !== "CUSTOMER";

  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader
        title={<span className="flex items-center gap-3"><Avatar name={user.name} />{user.name}</span>}
        subtitle={`${humanize(user.role)} · joined ${user.createdAt ? formatDate(user.createdAt) : ""}`}
        actions={!staff && <Link to={`/agent/tickets/new?requesterId=${user.id}`}><Button><Plus className="h-4 w-4" />New ticket</Button></Link>}
      />
      <div className="grid gap-6 p-6 lg:grid-cols-3">
        <form className="card h-fit space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <ErrorText error={save.error} />
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Organization">
            <select className="input" value={form.organizationId} onChange={(e) => setForm({ ...form, organizationId: e.target.value })}>
              <option value="">—</option>
              {orgs?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Notes"><textarea className="input min-h-[90px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <Button loading={save.isPending} className="w-full">Save</Button>
          {save.isSuccess && <p className="text-center text-xs text-emerald-700">Saved</p>}
        </form>
        <div className="card overflow-hidden lg:col-span-2">
          <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">{staff ? "Requested & assigned tickets" : "Tickets"} ({tickets.length})</h2>
          {tickets.length ? <TicketTable tickets={tickets} compact /> : <EmptyState title="No tickets yet" />}
        </div>
      </div>
    </div>
  );
}
