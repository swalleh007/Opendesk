import { Link, Outlet, useNavigate } from "react-router-dom";
import { isStaff, useAuth } from "../lib/auth";
import { useSettings } from "../lib/queries";
import { Avatar } from "../components/ui";

export default function HelpCenterLayout() {
  const { user, logout } = useAuth();
  const { data: settings } = useSettings();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-700 text-white">
              <svg viewBox="0 0 32 32" className="h-5 w-5"><path d="M9 11a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-4 4v-4a3 3 0 0 1-2-3z" fill="currentColor" /></svg>
            </span>
            {settings?.helpdeskName ?? "Opendesk"} <span className="font-normal text-slate-400">Help Center</span>
          </Link>
          <nav className="flex items-center gap-5 text-sm">
            {settings?.allowPublicRequests !== "false" && (
              <Link to="/requests/new" className="font-medium text-slate-700 hover:text-brand-700">Submit a request</Link>
            )}
            <Link to="/appointments" className="font-medium text-slate-700 hover:text-brand-700">Appointments</Link>
            {user ? (
              <>
                {isStaff(user) ? (
                  <Link to="/agent" className="font-medium text-slate-700 hover:text-brand-700">Agent workspace</Link>
                ) : (
                  <Link to="/requests" className="font-medium text-slate-700 hover:text-brand-700">My requests</Link>
                )}
                <div className="flex items-center gap-2">
                  <Avatar name={user.name} size="sm" />
                  <button
                    onClick={() => {
                      logout();
                      navigate("/");
                    }}
                    className="text-slate-500 hover:text-slate-900"
                  >
                    Sign out
                  </button>
                </div>
              </>
            ) : (
              <Link to="/login" className="rounded-md bg-brand-700 px-3 py-1.5 font-medium text-white hover:bg-brand-800">Sign in</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 py-6 text-center text-sm text-slate-500">
        Opendesk is powered by <span className="font-medium text-slate-700">Arch computing</span> · {settings?.supportEmail}
      </footer>
    </div>
  );
}
