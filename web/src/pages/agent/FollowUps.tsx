import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Clock, Plus, X } from "lucide-react";
import { api } from "../../lib/api";
import type { FollowUp, Ticket } from "../../lib/types";
import { Button, ErrorText, Field, Modal, PageHeader, Spinner } from "../../components/ui";

function futureDateTime() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function FollowUps() {
  const qc = useQueryClient();
  const [form, setForm] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const [title, setTitle] = useState("Follow up on your support request");
  const [message, setMessage] = useState("Hi {{requester.first_name}},\n\nI wanted to check whether this issue is resolved. Please reply here if you need more help.\n\nBest,\n{{agent.name}}");
  const [scheduledAt, setScheduledAt] = useState(futureDateTime);

  const { data, isLoading } = useQuery({
    queryKey: ["follow-ups"],
    queryFn: () => api.get<{ followUps: FollowUp[] }>("/follow-ups").then((r) => r.followUps),
  });
  const { data: tickets } = useQuery({
    queryKey: ["follow-up-tickets"],
    queryFn: () => api.get<{ tickets: Ticket[] }>("/tickets?pageSize=100").then((r) => r.tickets),
  });
  const create = useMutation({
    mutationFn: () =>
      api.post<{ followUp: FollowUp }>("/follow-ups", {
        ticketId: Number(ticketId),
        title,
        message,
        scheduledAt: new Date(scheduledAt).toISOString(),
      }),
    onSuccess: () => {
      setForm(false);
      qc.invalidateQueries({ queryKey: ["follow-ups"] });
    },
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "PENDING" | "CANCELLED" }) =>
      api.patch<{ followUp: FollowUp }>(`/follow-ups/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["follow-ups"] }),
  });
  const process = useMutation({
    mutationFn: () => api.post<{ sent: number }>("/follow-ups/process-due"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["follow-ups"] }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ticketId) create.mutate();
  };

  return (
    <>
      <PageHeader
        title="Proactive follow-ups"
        subtitle="Schedule personalized check-ins for customers."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => process.mutate()} loading={process.isPending}><BellRing className="h-4 w-4" />Process due</Button>
            <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" />Schedule follow-up</Button>
          </div>
        }
      />
      <div className="p-6">
        <ErrorText error={create.error ?? update.error ?? process.error} />
        <div className="card overflow-hidden">
          {isLoading ? <Spinner /> : !data?.length ? (
            <div className="flex flex-col items-center p-10 text-slate-500"><BellRing className="mb-2 h-8 w-8" /><p>No follow-ups scheduled.</p></div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.map((followUp) => (
                <div key={followUp.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <div className="font-medium">{followUp.title}</div>
                    <div className="mt-0.5 text-sm text-slate-500">
                      #{followUp.ticket.id} · {followUp.ticket.requester.name} · {followUp.ticket.subject}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="h-3 w-3" />
                      {followUp.status === "SENT" ? `Sent ${new Date(followUp.sentAt!).toLocaleString()}` : new Date(followUp.scheduledAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded px-2 py-1 text-xs font-semibold ring-1 ring-inset ring-slate-200">{followUp.status}</span>
                    {followUp.status === "PENDING" && (
                      <button type="button" onClick={() => update.mutate({ id: followUp.id, status: "CANCELLED" })} className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Cancel follow-up"><X className="h-4 w-4" /></button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={form} onClose={() => setForm(false)} title="Schedule a follow-up" wide>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Ticket">
            <select className="input" required value={ticketId} onChange={(e) => setTicketId(e.target.value)}>
              <option value="">Select a ticket</option>
              {tickets?.filter((ticket) => ticket.status !== "CLOSED").map((ticket) => (
                <option key={ticket.id} value={ticket.id}>#{ticket.id} · {ticket.subject}</option>
              ))}
            </select>
          </Field>
          <Field label="Title"><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Send at"><input className="input" type="datetime-local" required value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /></Field>
          <Field label="Message" hint="Supports {{requester.first_name}} and {{agent.name}}">
            <textarea className="input min-h-36" required value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setForm(false)}>Cancel</Button>
            <Button loading={create.isPending}>Schedule</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
