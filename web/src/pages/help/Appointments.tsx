import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Appointment } from "../../lib/types";
import { Button, ErrorText, Field, Spinner } from "../../components/ui";

const localDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function Appointments() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [date, setDate] = useState(() => localDate(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [agentId, setAgentId] = useState("");
  const [slot, setSlot] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const { data: agents } = useQuery({
    queryKey: ["appointment-agents"],
    queryFn: () => api.get<{ agents: { id: number; name: string }[] }>("/appointments/agents").then((r) => r.agents),
  });
  const { data: availability, isLoading: loadingSlots } = useQuery({
    queryKey: ["appointment-availability", date, agentId],
    enabled: Boolean(date),
    queryFn: () =>
      api.get<{ slots: string[] }>(`/appointments/availability?date=${date}${agentId ? `&agentId=${agentId}` : ""}`).then((r) => r.slots),
  });
  const { data: mine } = useQuery({
    queryKey: ["my-appointments"],
    enabled: Boolean(user),
    queryFn: () => api.get<{ appointments: Appointment[] }>("/appointments").then((r) => r.appointments),
  });
  const create = useMutation({
    mutationFn: () =>
      api.post<{ appointment: Appointment }>("/appointments", {
        title,
        description: description || undefined,
        startAt: slot,
        agentId: agentId ? Number(agentId) : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-appointments"] });
      qc.invalidateQueries({ queryKey: ["appointment-availability"] });
      setSlot("");
      setTitle("");
      setDescription("");
      navigate("/appointments");
    },
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.patch<{ appointment: Appointment }>(`/appointments/${id}`, { status: "CANCELLED" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-appointments"] }),
  });

  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login?next=/appointments" replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (slot) create.mutate();
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Book an appointment</h1>
        <p className="mt-1 text-sm text-slate-600">Choose a 30-minute appointment with our support team.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <form onSubmit={submit} className="card space-y-5 p-5">
          <ErrorText error={create.error} />
          <Field label="Reason for appointment">
            <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Details">
            <textarea className="input min-h-24" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date">
              <input className="input" type="date" min={localDate(new Date())} value={date} onChange={(e) => { setDate(e.target.value); setSlot(""); }} />
            </Field>
            <Field label="Agent">
              <select className="input" value={agentId} onChange={(e) => { setAgentId(e.target.value); setSlot(""); }}>
                <option value="">Any available agent</option>
                {agents?.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
              </select>
            </Field>
          </div>
          <div>
            <span className="label">Available times</span>
            {loadingSlots ? <Spinner /> : availability?.length ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {availability.map((time) => (
                  <button
                    key={time}
                    type="button"
                    onClick={() => setSlot(time)}
                    className={`rounded-md border px-2 py-2 text-sm ${slot === time ? "border-brand-700 bg-brand-50 text-brand-800" : "border-slate-300 hover:bg-slate-50"}`}
                  >
                    {new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </button>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">No appointments available on this date.</p>}
          </div>
          <Button loading={create.isPending} disabled={!slot}>Book appointment</Button>
        </form>

        <aside className="card h-fit p-5">
          <h2 className="flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4 text-brand-700" />My appointments</h2>
          <div className="mt-4 space-y-3">
            {!mine?.length ? <p className="text-sm text-slate-500">No upcoming appointments.</p> : mine.map((appointment) => (
              appointment.status !== "CANCELLED" && (
                <div key={appointment.id} className="rounded-md border border-slate-200 p-3">
                  <div className="font-medium">{appointment.title}</div>
                  <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3 w-3" />
                    {new Date(appointment.startAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                  </div>
                  {appointment.status === "CONFIRMED" && (
                    <button type="button" onClick={() => cancel.mutate(appointment.id)} className="mt-2 text-xs font-medium text-rose-600 hover:underline">Cancel appointment</button>
                  )}
                </div>
              )
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
