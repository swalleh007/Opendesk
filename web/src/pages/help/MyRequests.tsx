import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { api, qs } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Ticket } from "../../lib/types";
import { timeAgo } from "../../lib/format";
import { Button, EmptyState, Spinner, StatusBadge } from "../../components/ui";

export default function MyRequests() {
  const { user, loading } = useAuth();
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["my-requests", q],
    enabled: Boolean(user),
    queryFn: () => api.get<{ tickets: Ticket[]; total: number }>(`/tickets${qs({ q, pageSize: 100 })}`),
  });
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login?next=/requests" replace />;
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">My requests</h1>
        <div className="flex gap-2">
          <input className="input w-64" placeholder="Search requests" value={q} onChange={(e) => setQ(e.target.value)} />
          <Link to="/requests/new"><Button>New request</Button></Link>
        </div>
      </div>
      <div className="card mt-6 overflow-hidden">
        {isLoading ? <Spinner /> : !data?.tickets.length ? (
          <EmptyState icon={<Inbox className="h-10 w-10" />} title="No requests yet">When you contact support, your requests will show up here.</EmptyState>
        ) : (
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50"><tr><th className="table-head">Subject</th><th className="table-head">ID</th><th className="table-head">Created</th><th className="table-head">Last activity</th><th className="table-head">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.tickets.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="table-cell"><Link to={`/requests/${t.id}`} className="font-medium text-brand-800 hover:underline">{t.subject}</Link></td>
                  <td className="table-cell font-mono text-xs text-slate-500">#{t.id}</td>
                  <td className="table-cell text-slate-500">{timeAgo(t.createdAt)}</td>
                  <td className="table-cell text-slate-500">{timeAgo(t.updatedAt)}</td>
                  <td className="table-cell"><StatusBadge status={t.status} customer /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
