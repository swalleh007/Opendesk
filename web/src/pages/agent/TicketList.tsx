import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Inbox, Plus, Search } from "lucide-react";
import { clsx } from "clsx";
import { api, qs } from "../../lib/api";
import type { Ticket } from "../../lib/types";
import { PRIORITIES, STATUSES } from "../../lib/types";
import { humanize, slaState, timeAgo } from "../../lib/format";
import { useAgents, useGroups, useViews } from "../../lib/queries";
import { Avatar, Button, EmptyState, PriorityLabel, Spinner, StatusBadge } from "../../components/ui";

export function SlaPill({ ticket }: { ticket: Ticket }) {
  const s = slaState(ticket);
  if (!s) return <span className="text-slate-300">—</span>;
  return (
    <span
      className={clsx(
        "whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium",
        s.tone === "breach" && "bg-rose-100 text-rose-700",
        s.tone === "warn" && "bg-amber-100 text-amber-800",
        s.tone === "ok" && "bg-slate-100 text-slate-600",
      )}
    >
      {s.label}
    </span>
  );
}

export function TicketTable({
  tickets,
  selectable,
  selected,
  onToggle,
  onToggleAll,
  compact,
}: {
  tickets: Ticket[];
  selectable?: boolean;
  selected?: Set<number>;
  onToggle?: (id: number) => void;
  onToggleAll?: () => void;
  compact?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <table className="min-w-full divide-y divide-slate-200">
      <thead className="bg-slate-50">
        <tr>
          {selectable && (
            <th className="w-10 px-4">
              <input type="checkbox" aria-label="Select all" checked={tickets.length > 0 && tickets.every((t) => selected?.has(t.id))} onChange={onToggleAll} />
            </th>
          )}
          <th className="table-head w-16 whitespace-nowrap">ID</th>
          <th className="table-head whitespace-nowrap">Subject</th>
          {!compact && <th className="table-head">Requester</th>}
          <th className="table-head">Status</th>
          <th className="table-head">Priority</th>
          <th className="table-head">Assignee</th>
          {!compact && <th className="table-head">SLA</th>}
          <th className="table-head">Updated</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 bg-white">
        {tickets.map((t) => (
          <tr key={t.id} onClick={() => navigate(`/agent/tickets/${t.id}`)} className={clsx("cursor-pointer hover:bg-brand-50/50", selected?.has(t.id) && "bg-brand-50")}>
            {selectable && (
              <td className="px-4" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" aria-label={`Select ticket ${t.id}`} checked={selected?.has(t.id) ?? false} onChange={() => onToggle?.(t.id)} />
              </td>
            )}
            <td className="table-cell font-mono text-xs text-slate-500">#{t.id}</td>
            <td className="table-cell max-w-md">
              <Link to={`/agent/tickets/${t.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-700" onClick={(e) => e.stopPropagation()}>
                {t.subject}
              </Link>
              {t.group && <span className="text-xs text-slate-500">{t.group.name}</span>}
            </td>
            {!compact && (
              <td className="table-cell">
                <div className="flex items-center gap-2">
                  <Avatar name={t.requester.name} size="sm" />
                  <span className="truncate">{t.requester.name}</span>
                </div>
              </td>
            )}
            <td className="table-cell"><StatusBadge status={t.status} /></td>
            <td className="table-cell"><PriorityLabel priority={t.priority} /></td>
            <td className="table-cell text-slate-600">{t.assignee?.name ?? <span className="text-slate-400">Unassigned</span>}</td>
            {!compact && <td className="table-cell"><SlaPill ticket={t} /></td>}
            <td className="table-cell whitespace-nowrap text-slate-500" title={new Date(t.updatedAt).toLocaleString()}>{timeAgo(t.updatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function TicketList() {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const { data: views } = useViews();
  const { data: agents } = useAgents();
  const { data: groups } = useGroups();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const filters = {
    viewId: params.get("view") ?? undefined,
    q: params.get("q") ?? undefined,
    status: params.get("status") ?? undefined,
    priority: params.get("priority") ?? undefined,
    assignee: params.get("assignee") ?? undefined,
    groupId: params.get("groupId") ?? undefined,
    sort: params.get("sort") ?? undefined,
    page: params.get("page") ?? "1",
  };
  // Default to the first view when nothing is selected.
  useEffect(() => {
    if (!params.toString() && views?.length) setParams({ view: String(views[0].id) }, { replace: true });
  }, [views, params, setParams]);

  const { data, isLoading } = useQuery({
    queryKey: ["tickets", filters],
    queryFn: () => api.get<{ tickets: Ticket[]; total: number; page: number; pageSize: number }>(`/tickets${qs(filters)}`),
    refetchInterval: 30_000,
  });
  useEffect(() => setSelected(new Set()), [params]);

  const setParam = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  };

  const bulk = useMutation({
    mutationFn: (changes: Record<string, unknown>) => api.post("/tickets/bulk", { ids: [...selected], changes }),
    onSuccess: () => {
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["tickets"] });
      qc.invalidateQueries({ queryKey: ["views"] });
    },
  });

  const activeView = useMemo(() => views?.find((v) => String(v.id) === filters.viewId), [views, filters.viewId]);
  const tickets = data?.tickets ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const page = Number(filters.page);

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white md:block">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 className="text-sm font-semibold text-slate-900">Views</h2>
        </div>
        <nav className="px-2 pb-4">
          {views?.map((v) => (
            <button
              key={v.id}
              onClick={() => setParams({ view: String(v.id) })}
              className={clsx(
                "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm",
                String(v.id) === filters.viewId ? "bg-brand-50 font-medium text-brand-800" : "text-slate-700 hover:bg-slate-100",
              )}
            >
              <span className="truncate">{v.title}</span>
              <span className="ml-2 text-xs tabular-nums text-slate-500">{v.count}</span>
            </button>
          ))}
          <button
            onClick={() => setParams({})}
            className={clsx("mt-1 flex w-full rounded-md px-2.5 py-1.5 text-left text-sm", !filters.viewId && params.toString() ? "bg-brand-50 font-medium text-brand-800" : "text-slate-700 hover:bg-slate-100")}
          >
            All tickets
          </button>
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold">{activeView?.title ?? "All tickets"}</h1>
              <p className="text-sm text-slate-500">{data ? `${data.total} ticket${data.total === 1 ? "" : "s"}` : " "}</p>
            </div>
            <Link to="/agent/tickets/new"><Button><Plus className="h-4 w-4" />New ticket</Button></Link>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <form
              className="relative min-w-[16rem] flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                setParam("q", search.trim() || undefined);
              }}
            >
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input className="input pl-9" placeholder="Search subject, comments, requester, #id, tag…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </form>
            <select className="input w-auto" aria-label="Status filter" value={filters.status ?? ""} onChange={(e) => setParam("status", e.target.value)}>
              <option value="">Any status</option>
              {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
            <select className="input w-auto" aria-label="Priority filter" value={filters.priority ?? ""} onChange={(e) => setParam("priority", e.target.value)}>
              <option value="">Any priority</option>
              {PRIORITIES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
            <select className="input w-auto" aria-label="Assignee filter" value={filters.assignee ?? ""} onChange={(e) => setParam("assignee", e.target.value)}>
              <option value="">Any assignee</option>
              <option value="me">Me</option>
              <option value="unassigned">Unassigned</option>
              {agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select className="input w-auto" aria-label="Group filter" value={filters.groupId ?? ""} onChange={(e) => setParam("groupId", e.target.value)}>
              <option value="">Any group</option>
              {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <select className="input w-auto" aria-label="Sort" value={filters.sort ?? "updatedAt"} onChange={(e) => setParam("sort", e.target.value === "updatedAt" ? undefined : e.target.value)}>
              <option value="updatedAt">Recently updated</option>
              <option value="createdAt">Newest</option>
              <option value="id">Ticket ID</option>
            </select>
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-200 bg-brand-50 px-6 py-2 text-sm">
            <span className="font-medium text-brand-900">{selected.size} selected</span>
            <select className="input w-auto py-1" aria-label="Bulk status" value="" onChange={(e) => e.target.value && bulk.mutate({ status: e.target.value })}>
              <option value="">Set status…</option>
              {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
            <select className="input w-auto py-1" aria-label="Bulk priority" value="" onChange={(e) => e.target.value && bulk.mutate({ priority: e.target.value })}>
              <option value="">Set priority…</option>
              {PRIORITIES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
            <select
              className="input w-auto py-1"
              aria-label="Bulk assignee"
              value=""
              onChange={(e) => e.target.value && bulk.mutate({ assigneeId: e.target.value === "none" ? null : Number(e.target.value) })}
            >
              <option value="">Assign to…</option>
              <option value="none">Unassigned</option>
              {agents?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Clear</Button>
            {bulk.isPending && <span className="text-slate-500">Updating…</span>}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {isLoading ? (
            <Spinner />
          ) : tickets.length === 0 ? (
            <EmptyState icon={<Inbox className="h-10 w-10" />} title="No tickets here">Nice work — this view is empty.</EmptyState>
          ) : (
            <TicketTable
              tickets={tickets}
              selectable
              selected={selected}
              onToggle={(id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
              onToggleAll={() => setSelected((s) => (tickets.every((t) => s.has(t.id)) ? new Set() : new Set(tickets.map((t) => t.id))))}
            />
          )}
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-6 py-2 text-sm text-slate-600">
            Page {page} of {pages}
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setParam("page", String(page - 1))} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setParam("page", String(page + 1))} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        )}
      </section>
    </div>
  );
}
