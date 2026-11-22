import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, Clock, Inbox, Smile, UserX } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { formatMinutes, humanize } from "../../lib/format";
import { PageHeader, Spinner } from "../../components/ui";
import { useViews } from "../../lib/queries";

interface Stats {
  byStatus: Record<string, number>;
  unsolvedByPriority: Record<string, number>;
  byChannel: Record<string, number>;
  mine: number;
  unassigned: number;
  slaBreached: number;
  series: { date: string; created: number; solved: number }[];
  satisfaction: { good: number; bad: number; score: number | null };
  medianFirstReplyMinutes: number | null;
  agents: { id: number; name: string; open: number }[];
}

const tones: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700",
  teal: "bg-teal-100 text-teal-700",
  amber: "bg-amber-100 text-amber-700",
  rose: "bg-rose-100 text-rose-700",
  sky: "bg-sky-100 text-sky-700",
  emerald: "bg-emerald-100 text-emerald-700",
};

function Stat({ label, value, icon, tone = "slate", to }: { label: string; value: ReactNode; icon: ReactNode; tone?: string; to?: string }) {
  const body = (
    <div className="card flex items-center gap-4 p-4 transition hover:shadow-md">
      <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${tones[tone] ?? tones.slate}`}>{icon}</div>
      <div>
        <div className="text-2xl font-semibold">{value}</div>
        <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      </div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function Bars({ data, keys, raw }: { data: Record<string, number>; keys: string[]; raw?: boolean }) {
  const max = Math.max(1, ...keys.map((k) => data[k] ?? 0));
  return (
    <div className="space-y-2">
      {keys.map((k) => (
        <div key={k} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 truncate text-slate-600">{raw ? k : humanize(k)}</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${((data[k] ?? 0) / max) * 100}%` }} />
          </div>
          <span className="w-8 text-right font-medium tabular-nums">{data[k] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

function TrendChart({ series }: { series: Stats["series"] }) {
  const max = Math.max(1, ...series.flatMap((s) => [s.created, s.solved]));
  return (
    <div>
      <div className="flex h-44 items-end gap-1.5">
        {series.map((s) => (
          <div key={s.date} className="group relative flex h-full flex-1 items-end justify-center gap-0.5">
            <div className="w-1/2 rounded-t bg-brand-600" style={{ height: `${(s.created / max) * 100}%` }} />
            <div className="w-1/2 rounded-t bg-slate-300" style={{ height: `${(s.solved / max) * 100}%` }} />
            <div className="pointer-events-none absolute -top-10 z-10 hidden whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white group-hover:block">
              {s.date.slice(5)} · {s.created} new · {s.solved} solved
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-slate-400">
        <span>{series[0]?.date.slice(5)}</span>
        <span>{series[series.length - 1]?.date.slice(5)}</span>
      </div>
      <div className="mt-3 flex gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-600" />Created</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-300" />Solved</span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Stats>("/dashboard"), refetchInterval: 60_000 });
  const { data: views } = useViews();
  const viewId = (title: string) => views?.find((v) => v.title.toLowerCase().includes(title))?.id;
  const link = (title: string) => (viewId(title) ? `/agent/tickets?view=${viewId(title)}` : "/agent/tickets");

  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${user?.name.split(" ")[0]}`} subtitle="Here's what's happening in your helpdesk." />
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="space-y-6 p-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Your open tickets" value={data.mine} icon={<Inbox className="h-5 w-5" />} tone="teal" to={link("your unsolved")} />
            <Stat label="Unassigned" value={data.unassigned} icon={<UserX className="h-5 w-5" />} tone="amber" to={link("unassigned")} />
            <Stat label="SLA breaches" value={data.slaBreached} icon={<AlertTriangle className="h-5 w-5" />} tone="rose" to={link("sla")} />
            <Stat label="Median first reply (30d)" value={formatMinutes(data.medianFirstReplyMinutes)} icon={<Clock className="h-5 w-5" />} tone="sky" />
            <Stat
              label={`CSAT · ${data.satisfaction.good + data.satisfaction.bad} ratings`}
              value={data.satisfaction.score === null ? "—" : `${data.satisfaction.score}%`}
              icon={<Smile className="h-5 w-5" />}
              tone="emerald"
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="card p-5 lg:col-span-2">
              <h2 className="mb-4 font-semibold">Ticket volume · last 14 days</h2>
              <TrendChart series={data.series} />
            </div>
            <div className="card p-5">
              <h2 className="mb-4 font-semibold">Tickets by status</h2>
              <Bars data={data.byStatus} keys={["NEW", "OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"]} />
            </div>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="card p-5">
              <h2 className="mb-4 font-semibold">Unsolved by priority</h2>
              <Bars data={data.unsolvedByPriority} keys={["URGENT", "HIGH", "NORMAL", "LOW"]} />
            </div>
            <div className="card p-5">
              <h2 className="mb-4 font-semibold">Tickets by channel</h2>
              <Bars data={data.byChannel} keys={["WEB", "EMAIL", "AGENT", "API"]} />
            </div>
            <div className="card p-5">
              <h2 className="mb-4 font-semibold">Agent workload</h2>
              <Bars data={Object.fromEntries(data.agents.map((a) => [a.name, a.open]))} keys={data.agents.map((a) => a.name)} raw />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
