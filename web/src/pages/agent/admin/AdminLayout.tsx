import { NavLink, Outlet } from "react-router-dom";
import { clsx } from "clsx";
import { Clock, Filter, Palette, Radio, Users, UsersRound, Wand2, Zap } from "lucide-react";

const items = [
  { to: "team", label: "Team members", icon: Users },
  { to: "groups", label: "Groups", icon: UsersRound },
  { to: "views", label: "Views", icon: Filter },
  { to: "macros", label: "Macros", icon: Wand2 },
  { to: "triggers", label: "Triggers", icon: Zap },
  { to: "sla", label: "SLA policies", icon: Clock },
  { to: "settings", label: "Branding", icon: Palette },
  { to: "channels", label: "Channels", icon: Radio },
];

export default function AdminLayout() {
  return (
    <div className="flex min-h-0 flex-1 dark:bg-slate-950 dark:text-slate-100">
      <aside className="h-full w-48 shrink-0 overflow-y-auto border-r border-slate-200 bg-[#f8f9fa] md:w-52 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="px-4 pb-3 pt-5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Admin center</h2>
        <nav className="space-y-0.5 px-2">
          {items.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              className={({ isActive }) => clsx("flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm", isActive ? "bg-brand-50 font-medium text-brand-800" : "text-slate-700 hover:bg-slate-100")}
            >
              <i.icon className="h-4 w-4" />
              {i.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </div>
    </div>
  );
}
