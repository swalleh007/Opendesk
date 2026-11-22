import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { Organization, Ticket } from "../../lib/types";
import { Avatar, Button, EmptyState, ErrorText, Field, PageHeader, Spinner } from "../../components/ui";
import { TicketTable } from "./TicketList";

export default function OrganizationDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["organization", id], queryFn: () => api.get<{ organization: Organization; tickets: Ticket[] }>(`/organizations/${id}`) });
  const [form, setForm] = useState({ name: "", domain: "", notes: "" });
  useEffect(() => {
    if (data) setForm({ name: data.organization.name, domain: data.organization.domain ?? "", notes: data.organization.notes ?? "" });
  }, [data]);
  const save = useMutation({
    mutationFn: () => api.patch(`/organizations/${id}`, { name: form.name, domain: form.domain || null, notes: form.notes || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["organization", id] });
      qc.invalidateQueries({ queryKey: ["organizations"] });
    },
  });
  if (isLoading) return <Spinner className="flex-1" />;
  if (!data) return <div className="p-6"><ErrorText error={error} /></div>;
  const { organization, tickets } = data;
  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader title={organization.name} subtitle={organization.domain ?? undefined} />
      <div className="grid gap-6 p-6 lg:grid-cols-3">
        <div className="space-y-6">
          <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <ErrorText error={save.error} />
            <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Domain"><input className="input" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input min-h-[90px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <Button loading={save.isPending} className="w-full">Save</Button>
          </form>
          <div className="card p-5">
            <h2 className="mb-3 font-semibold">Users ({organization.users?.length ?? 0})</h2>
            <ul className="space-y-2">
              {organization.users?.map((u) => (
                <li key={u.id}>
                  <Link to={`/agent/customers/${u.id}`} className="flex items-center gap-2 text-sm hover:text-brand-700"><Avatar name={u.name} size="sm" />{u.name}<span className="truncate text-slate-400">{u.email}</span></Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="card overflow-hidden lg:col-span-2">
          <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">Tickets ({tickets.length})</h2>
          {tickets.length ? <TicketTable tickets={tickets} /> : <EmptyState title="No tickets yet" />}
        </div>
      </div>
    </div>
  );
}
