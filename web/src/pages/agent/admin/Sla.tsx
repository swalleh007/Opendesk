import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import type { SlaPolicy } from "../../../lib/types";
import { PRIORITIES } from "../../../lib/types";
import { formatMinutes, humanize } from "../../../lib/format";
import { Button, ErrorText, PageHeader, PriorityLabel, Spinner } from "../../../components/ui";

type Row = { priority: string; firstReplyHours: string; resolutionHours: string };

export default function Sla() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["sla"], queryFn: () => api.get<{ policies: SlaPolicy[] }>("/sla").then((r) => r.policies) });
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    if (!data) return;
    setRows(
      [...PRIORITIES].reverse().map((p) => {
        const pol = data.find((d) => d.priority === p);
        return { priority: p, firstReplyHours: pol ? String(pol.firstReplyMinutes / 60) : "8", resolutionHours: pol ? String(pol.resolutionMinutes / 60) : "72" };
      }),
    );
  }, [data]);
  const save = useMutation({
    mutationFn: () =>
      api.put("/sla", {
        policies: rows.map((r) => ({ priority: r.priority, firstReplyMinutes: Math.round(Number(r.firstReplyHours) * 60), resolutionMinutes: Math.round(Number(r.resolutionHours) * 60) })),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sla"] }),
  });
  const update = (i: number, key: keyof Row, value: string) => setRows(rows.map((r, j) => (i === j ? { ...r, [key]: value } : r)));

  return (
    <>
      <PageHeader title="SLA policies" subtitle="Service level targets by priority. Applied when a ticket is created or its priority changes." actions={<Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>} />
      <div className="max-w-3xl p-6">
        <ErrorText error={save.error} />
        {save.isSuccess && <p className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">SLA policies saved. New targets apply to new tickets and priority changes.</p>}
        <div className="card overflow-hidden">
          {isLoading ? <Spinner /> : (
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50"><tr><th className="table-head">Priority</th><th className="table-head">First reply (hours)</th><th className="table-head">Resolution (hours)</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={r.priority}>
                    <td className="table-cell"><PriorityLabel priority={r.priority} /></td>
                    <td className="table-cell">
                      <input className="input w-28" type="number" min="0.1" step="0.25" aria-label={`${humanize(r.priority)} first reply hours`} value={r.firstReplyHours} onChange={(e) => update(i, "firstReplyHours", e.target.value)} />
                      <span className="ml-2 text-xs text-slate-500">{formatMinutes(Number(r.firstReplyHours) * 60)}</span>
                    </td>
                    <td className="table-cell">
                      <input className="input w-28" type="number" min="0.1" step="0.25" aria-label={`${humanize(r.priority)} resolution hours`} value={r.resolutionHours} onChange={(e) => update(i, "resolutionHours", e.target.value)} />
                      <span className="ml-2 text-xs text-slate-500">{formatMinutes(Number(r.resolutionHours) * 60)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
