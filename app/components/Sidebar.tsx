import React from "react";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onNavigate: (page: string) => void;
  userEmail?: string;
  loggingOut?: boolean;
  onLogout?: () => void;
  appVersion?: string;
}

const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  currentPage,
  onNavigate,
  userEmail,
  loggingOut = false,
  onLogout,
  appVersion,
}) => {
  const menuItems = [
    { id: "recorder", label: "Recorder", icon: "⏺" },
    { id: "settings", label: "Settings", icon: "⚙️" },
  ];

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 dark:bg-black/50 backdrop-blur-sm z-40"
          onClick={onClose}
        ></div>
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-72 bg-white/95 dark:bg-slate-950/95 border-r border-slate-200 dark:border-white/5 shadow-2xl shadow-slate-300/50 dark:shadow-black/50 z-50 transform transition-transform duration-300 flex flex-col ${isOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-white/5 flex items-center justify-between">
          <div className="flex flex-col">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Navigation
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg text-slate-600 dark:text-slate-300 transition"
            title="Close menu"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <nav className="p-4 space-y-3">
          <div className="text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-500">
            Workspace
          </div>
          <ul className="space-y-2">
            {menuItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => {
                    onNavigate(item.id);
                    onClose();
                  }}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-all flex items-center gap-3 border ${currentPage === item.id
                      ? "bg-slate-100 dark:bg-slate-800/80 border-sky-500/40 text-slate-900 dark:text-slate-50 shadow-lg shadow-sky-500/15"
                      : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-white/5 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500/40 hover:bg-slate-100 dark:hover:bg-slate-900"
                    }`}
                >
                  <span className="text-xl" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="font-medium">{item.label}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-6 p-4 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-white/5 text-sm text-slate-700 dark:text-slate-300">
            <div className="flex items-center justify-between mb-2">
              <span className="text-slate-900 dark:text-slate-200 font-semibold">
                Recorder
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Manage your test suites, recordings, and settings from a single
              panel.
            </p>
          </div>
        </nav>

        {/* Profile Section — pinned to bottom */}
        <div className="mt-auto p-4 border-t border-slate-200 dark:border-white/5">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-white text-sm font-bold">
              {(userEmail || "U").charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {userEmail || "User"}
              </p>
              {appVersion && (
                <p className="text-[11px] text-slate-500 dark:text-slate-500">
                  v{appVersion}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={() => {
              onClose();
              onLogout?.();
            }}
            disabled={loggingOut}
            className="w-full text-left px-3 py-2.5 rounded-lg text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 transition flex items-center gap-2 text-sm font-medium disabled:opacity-60"
          >
            {loggingOut && (
              <svg
                className="animate-spin h-4 w-4"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12" cy="12" r="10"
                  stroke="currentColor" strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            )}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span>{loggingOut ? "Logging out..." : "Logout"}</span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
