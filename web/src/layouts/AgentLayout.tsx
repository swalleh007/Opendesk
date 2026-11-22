import { NavLink, Outlet, Navigate, useLocation, Link } from "react-router-dom";
import { BookOpen, Building2, Home, Inbox, LogOut, Settings, Users, ExternalLink, Plus } from "lucide-react";
import { clsx } from "clsx";
import { isStaff, useAuth } from "../lib/auth";
import { Avatar, Spinner } from "../components/ui";
import { useSettings } from "../lib/queries";

const nav = [
  { to: "/agent", label: "Dashboard", icon: Home, end: true },
  { to: "/agent/tickets", label: "Tickets", icon: Inbox },
  { to: "/agent/customers", label: "Customers", icon: Users },
  { to: "/agent/organizations", label: "Organizations", icon: Building2 },
  { to: "/agent/kb", label: "Knowledge base", icon: BookOpen },
];

export default function AgentLayout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const { data: settings } = useSettings();
  if (loading) return <Spinner className="h-screen" />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!isStaff(user)) return <Navigate to="/requests" replace />;

  const item = (n: { to: string; label: string; icon: typeof Home; end?: boolean }) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.end}
      title={n.label}
      className={({ isActive }) =>
        clsx("group relative flex h-11 w-11 items-center justify-center rounded-lg transition", isActive ? "bg-white/15 text-white" : "text-brand-100/80 hover:bg-white/10 hover:text-white")
      }
    >
      <n.icon className="h-5 w-5" />
      <span className="pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white opacity-0 shadow group-hover:opacity-100">{n.label}</span>
    </NavLink>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="flex w-16 shrink-0 flex-col items-center gap-1 bg-brand-900 py-3">
        <Link to="/agent" className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-white text-brand-800" title={settings?.helpdeskName ?? "Opendesk"}>
          <svg viewBox="0 0 32 32" className="h-6 w-6"><path d="M9 11a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-4 4v-4a3 3 0 0 1-2-3z" fill="currentColor" /></svg>
        </Link>
        {nav.map(item)}
        {user.role === "ADMIN" && item({ to: "/agent/admin", label: "Admin", icon: Settings })}
        <div className="mt-auto flex flex-col items-center gap-2">
          <Link to="/agent/tickets/new" title="New ticket" className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-500 text-white hover:bg-brand-600">
            <Plus className="h-5 w-5" />
          </Link>
          <a href="/" target="_blank" rel="noreferrer" title="Open Help Center" className="flex h-10 w-10 items-center justify-center rounded-lg text-brand-100/80 hover:bg-white/10 hover:text-white">
            <ExternalLink className="h-5 w-5" />
          </a>
          <button onClick={logout} title="Sign out" className="flex h-10 w-10 items-center justify-center rounded-lg text-brand-100/80 hover:bg-white/10 hover:text-white">
            <LogOut className="h-5 w-5" />
          </button>
          <Avatar name={user.name} />
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
