import { Link, Outlet } from "@tanstack/react-router";
import { BarChart3, ClipboardList, FileClock, LogOut, MapPin } from "lucide-react";
import { useState, type ReactNode } from "react";

import { logout } from "../api/adminApi";
import { clearAdminSession, getStoredAdminRefreshToken } from "../api/client";

export function AdminShell() {
  const [loggingOut, setLoggingOut] = useState(false);

  function startLogout() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    void logoutAdmin().catch(() => {
      setLoggingOut(false);
    });
  }

  return (
    <div className="min-h-full bg-surface">
      <aside
        className={[
          "fixed inset-y-0 left-0 hidden w-64 border-r border-line",
          "bg-white p-4 md:block"
        ].join(" ")}
      >
        <div className="text-lg font-black">Tourist Discovery</div>
        <nav className="mt-8 space-y-1">
          <NavLink to="/" icon={<MapPin size={18} />} label="Places" />
          <NavLink to="/reports" icon={<ClipboardList size={18} />} label="Reports" />
          <NavLink to="/quality" icon={<BarChart3 size={18} />} label="Quality" />
          <NavLink to="/audit" icon={<FileClock size={18} />} label="Audit" />
        </nav>
        <button
          aria-label="Log out of admin"
          className={[
            "absolute bottom-4 left-4 flex items-center gap-2",
            "rounded-md px-3 py-2 font-bold text-muted",
            "disabled:opacity-50"
          ].join(" ")}
          disabled={loggingOut}
          onClick={startLogout}
          type="button"
        >
          <LogOut size={18} />
          Logout
        </button>
      </aside>
      <header className="sticky top-0 z-10 border-b border-line bg-white p-3 md:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="font-black">Tourist Discovery</div>
          <button
            aria-label="Log out of admin"
            className={[
              "flex items-center gap-2 rounded-md px-3 py-2 font-bold text-muted",
              "disabled:opacity-50"
            ].join(" ")}
            disabled={loggingOut}
            onClick={startLogout}
            type="button"
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
        <nav className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <NavLink to="/" icon={<MapPin size={18} />} label="Places" />
          <NavLink to="/reports" icon={<ClipboardList size={18} />} label="Reports" />
          <NavLink to="/quality" icon={<BarChart3 size={18} />} label="Quality" />
          <NavLink to="/audit" icon={<FileClock size={18} />} label="Audit" />
        </nav>
      </header>
      <main className="md:pl-64">
        <Outlet />
      </main>
    </div>
  );
}

async function logoutAdmin() {
  const refreshToken = getStoredAdminRefreshToken();
  clearAdminSession();
  try {
    if (refreshToken) {
      await logout(refreshToken);
    }
  } finally {
    reloadAdminWindow();
  }
}

function reloadAdminWindow() {
  try {
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function NavLink({
  to,
  icon,
  label
}: {
  to: "/" | "/reports" | "/quality" | "/audit";
  icon: ReactNode;
  label: string;
}) {
  return (
    <Link
      to={to}
      className={[
        "flex shrink-0 items-center gap-2 rounded-md px-3 py-2 font-bold text-muted",
        "[&.active]:bg-ink [&.active]:text-white"
      ].join(" ")}
    >
      {icon}
      {label}
    </Link>
  );
}
