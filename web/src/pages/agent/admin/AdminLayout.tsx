import { NavLink, Outlet } from "react-router-dom";
import { clsx } from "clsx";
import { Clock, Filter, Palette, Users, UsersRound, Wand2, Zap } from "lucide-react";

const items = [
  { to: "team", label: "Team members", icon: Users },
  { to: "groups", label: "Groups", icon: UsersRound },
  { to: "views", label: "Views", icon: Filter },
  { to: "macros", label: "Macros", icon: Wand2 },
  { to: "triggers", label: "Triggers", icon: Zap },
  { to: "sla", label: "SLA policies", icon: Clock },
  { to: "settings", label: "Branding", icon: Palette },
];

export default function AdminLayout() {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="w-56 shrink-0 border-r border-slate-200 bg-white">
        <h2 className="px-4 pb-2 pt-4 text-sm font-semibold">Admin center</h2>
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
