import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, isStaff } from "../lib/auth";
import { Button, ErrorText, Field } from "../components/ui";

const DEMO = [
  { label: "Admin", email: "admin@opendesk.local" },
  { label: "Agent", email: "sam@opendesk.local" },
  { label: "Customer", email: "alice@acme.com" },
];

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-800 to-slate-900 p-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2 text-xl font-semibold text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-brand-800">
            <svg viewBox="0 0 32 32" className="h-6 w-6"><path d="M9 11a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-4 4v-4a3 3 0 0 1-2-3z" fill="currentColor" /></svg>
          </span>
          Opendesk
        </Link>
        <div className="card p-6">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await login(email, password);
      const next = params.get("next");
      navigate(next && (isStaff(user) || !next.startsWith("/agent")) ? next : isStaff(user) ? "/agent" : "/requests");
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Sign in" subtitle={<>New here? <Link to="/register" className="font-medium text-brand-700 hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorText error={error} />
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>Sign in</Button>
      </form>
      <div className="mt-6 border-t border-slate-200 pt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts · password123</p>
        <div className="flex gap-2">
          {DEMO.map((d) => (
            <Button key={d.email} type="button" variant="secondary" size="sm" className="flex-1" onClick={() => { setEmail(d.email); setPassword("password123"); }}>
              {d.label}
            </Button>
          ))}
        </div>
      </div>
    </AuthShell>
  );
}
