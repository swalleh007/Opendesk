import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock } from "lucide-react";
import { api } from "../../lib/api";
import type { Appointment } from "../../lib/types";
import { ErrorText, PageHeader, Spinner } from "../../components/ui";

export default function AgentAppointments() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["agent-appointments"],
    queryFn: () => api.get<{ appointments: Appointment[] }>("/appointments").then((r) => r.appointments),
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "CONFIRMED" | "COMPLETED" | "CANCELLED" }) =>
      api.patch<{ appointment: Appointment }>(`/appointments/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["agent-appointments"] }),
  });

  return (
    <>
      <PageHeader title="Appointments" subtitle="View and manage booked customer appointments." />
      <div className="p-6">
        <ErrorText error={update.error} />
        <div className="card overflow-hidden">
          {isLoading ? <Spinner /> : !data?.length ? (
            <div className="flex flex-col items-center p-10 text-slate-500">
              <CalendarDays className="mb-2 h-8 w-8" />
              <p>No appointments booked.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.map((appointment) => (
                <div key={appointment.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div>
                    <div className="font-medium">{appointment.title}</div>
                    <div className="mt-1 text-sm text-slate-500">{appointment.requester.name} · {appointment.requester.email}</div>
                    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="h-3 w-3" />
                      {new Date(appointment.startAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {appointment.ticket && (
                      <a href={`/agent/tickets/${appointment.ticket.id}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">View ticket</a>
                    )}
                    {appointment.status === "CONFIRMED" && (
                      <>
                        <button type="button" onClick={() => update.mutate({ id: appointment.id, status: "COMPLETED" })} className="rounded-md bg-brand-700 px-3 py-1.5 text-sm text-white hover:bg-brand-800">Complete</button>
                        <button type="button" onClick={() => update.mutate({ id: appointment.id, status: "CANCELLED" })} className="rounded-md border border-rose-200 px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50">Cancel</button>
                      </>
                    )}
                    {appointment.status !== "CONFIRMED" && <span className="text-xs font-medium uppercase text-slate-500">{appointment.status}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
