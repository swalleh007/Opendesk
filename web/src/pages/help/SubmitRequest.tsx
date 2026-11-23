import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Lightbulb } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useSettings } from "../../lib/queries";
import type { Article, Ticket } from "../../lib/types";
import { Button, ErrorText, Field, Spinner } from "../../components/ui";

function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function SubmitRequest() {
  const { user, loading } = useAuth();
  const { data: settings } = useSettings();
  const navigate = useNavigate();
  const [form, setForm] = useState({ subject: "", body: "", type: "QUESTION", priority: "NORMAL" });
  const debounced = useDebounced(form.subject);
  const { data: suggestions } = useQuery({
    queryKey: ["hc", "deflect", debounced],
    enabled: debounced.trim().length > 3,
    queryFn: () => api.get<{ articles: Article[] }>(`/kb/articles?q=${encodeURIComponent(debounced)}&limit=4`).then((r) => r.articles),
  });
  const create = useMutation({
    mutationFn: () => api.post<{ ticket: Ticket }>("/tickets", form),
    onSuccess: (r) => navigate(`/requests/${r.ticket.id}?created=1`),
  });
  if (loading) return <Spinner />;
  if (settings?.allowPublicRequests === "false") return <Navigate to="/requests" replace />;
  if (!user) return <Navigate to="/login?next=/requests/new" replace />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-6 py-10 lg:grid-cols-3">
      <form onSubmit={submit} className="space-y-5 lg:col-span-2">
        <div>
          <h1 className="text-2xl font-bold">Submit a request</h1>
          <p className="mt-1 text-sm text-slate-600">Tell us what's going on and we'll get back to you by email at {user.email}.</p>
        </div>
        <ErrorText error={create.error} />
        <Field label="Subject"><input className="input" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="QUESTION">Question</option><option value="INCIDENT">Something is broken</option><option value="PROBLEM">Recurring problem</option><option value="TASK">Request a change</option>
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="LOW">Low</option><option value="NORMAL">Normal</option><option value="HIGH">High</option><option value="URGENT">Urgent</option>
            </select>
          </Field>
        </div>
        <Field label="Description" hint="Please include as much detail as possible. Markdown supported.">
          <textarea className="input min-h-[200px]" required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </Field>
        <Button loading={create.isPending}>Submit request</Button>
      </form>
      <aside>
        {suggestions && suggestions.length > 0 && (
          <div className="card border-amber-200 bg-amber-50 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900"><Lightbulb className="h-4 w-4" />These articles might help</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {suggestions.map((a) => <li key={a.id}><Link to={`/articles/${a.id}`} target="_blank" className="text-brand-800 hover:underline">{a.title}</Link></li>)}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
