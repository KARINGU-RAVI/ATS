import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import ToastContainer from "./ToastContainer";
// Logo images
import zyrixWhiteLogo from "../../public/zyrix_white_logo.png";
import zyrixDarkLogo from "../../public/zyrix_dark_logo.png";

interface HeaderProps {
  userEmail: string;
  loggingOut: boolean;
  onLogout: () => void;
  onMenuClick?: () => void;
  // Recorder controls (optional)
  showRecorderControls?: boolean;
  url?: string;
  onChangeUrl?: (value: string) => void;
  isNavigating?: boolean;
  onGo?: () => void;
  engineOn?: boolean;
  engineLoading?: boolean;
  onEngineToggle?: () => void;
  // Incognito toggle
  incognitoMode?: boolean;
  onIncognitoToggle?: () => void;
  projectName?: string;
  recordingStatus?: "recording" | "paused" | "idle";
  // Theme and webview toggles
  isDarkMode?: boolean;
  onThemeToggle?: () => void;
  showWebview?: boolean;
  onWebviewToggle?: () => void;
  appType?: string | null;
  appTypeHighlight?: boolean;
  onAppTypeSelect?: (value: string, label: string) => void;
  onHelpClick?: () => void;
}

const AppTypeIcon: React.FC<{ type: string }> = ({ type }) => {
  switch (type) {
    case "Salesforce":
      return (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 3c-1.657 0-3 1.343-3 3v12c0 1.657 1.343 3 3 3h12c1.657 0 3-1.343 3-3V6c0-1.657-1.343-3-3-3H6zm0 2h12c.551 0 1 .449 1 1v12c0 .551-.449 1-1 1H6c-.551 0-1-.449-1-1V6c0-.551.449-1 1-1z" />
        </svg>
      );
    case "Dynamics 365":
      return (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z" />
        </svg>
      );
    default:
      return (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 2v3h-8V5h8zm-9 11H4v-4h7v4zm9 0h-7v-4h7v4zM7 9h7v2H7V9z" />
        </svg>
      );
  }
};

const Header: React.FC<HeaderProps> = ({
  userEmail,
  loggingOut,
  onLogout,
  onMenuClick,
  showRecorderControls,
  url,
  onChangeUrl,
  isNavigating,
  onGo,
  engineOn,
  engineLoading,
  onEngineToggle,
  incognitoMode,
  onIncognitoToggle,
  projectName = "Automation Workspace",
  recordingStatus = "idle",
  isDarkMode = true,
  onThemeToggle,
  showWebview = true,
  onWebviewToggle,
  appType,
  appTypeHighlight = false,
  onAppTypeSelect,
  onHelpClick,
}) => {
  const [appTypeDropdownOpen, setAppTypeDropdownOpen] = useState(false);
  const appTypeRef = useRef<HTMLDivElement | null>(null);
  const appTypeLabel = appType || "";
  const hasAppType = Boolean(appTypeLabel);
  const isDetecting = appTypeLabel === "Detecting...";

  // Close dropdowns on outside click or Escape
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        appTypeRef.current &&
        !appTypeRef.current.contains(event.target as Node)
      ) {
        // Check if the click is not on the portal dropdown either
        const target = event.target as HTMLElement;
        if (!target?.closest('[data-dropdown="apptype"]')) {
          setAppTypeDropdownOpen(false);
        }
      }
    };

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAppTypeDropdownOpen(false);
      }
    };

    if (appTypeDropdownOpen) {
      document.addEventListener("mousedown", handleClick);
      document.addEventListener("keydown", handleKey);
      return () => {
        document.removeEventListener("mousedown", handleClick);
        document.removeEventListener("keydown", handleKey);
      };
    }
  }, [appTypeDropdownOpen]);

  return (
    <header className="relative z-50 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-white/5 px-4 sm:px-6 py-3 flex items-center gap-4 shadow-lg shadow-slate-200/40 dark:shadow-black/40">
      {/* Left: Menu + Title */}
      <div className="flex items-center gap-3 min-w-[200px]">
        <button
          onClick={onMenuClick}
          className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500/60 transition"
          title="Toggle sidebar (Ctrl+K)"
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
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
        {/* Logo left of ATS badge */}
        <img
          src={isDarkMode ? zyrixWhiteLogo : zyrixDarkLogo}
          alt="Zyrix Logo"
          className="h-8 w-auto mr-2"
          style={{ display: "block" }}
        />
      </div>

      {/* Center: Recorder controls (URL + Go) */}
      {showRecorderControls && (
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {/* Browser Navigation Controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => (globalThis as any)?.electron?.browserBack?.()}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 hover:border-slate-400 dark:hover:border-slate-500/60 transition disabled:opacity-40 disabled:cursor-not-allowed"
              title="Back"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
            <button
              onClick={() => (globalThis as any)?.electron?.browserForward?.()}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 hover:border-slate-400 dark:hover:border-slate-500/60 transition disabled:opacity-40 disabled:cursor-not-allowed"
              title="Forward"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
            <button
              onClick={() => (globalThis as any)?.electron?.browserRefresh?.()}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 hover:border-slate-400 dark:hover:border-slate-500/60 transition disabled:opacity-40 disabled:cursor-not-allowed"
              title="Refresh"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-0 px-3 py-2 bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 rounded-lg focus-within:ring-2 focus-within:ring-sky-500/50">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4 text-slate-400 dark:text-slate-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 5c2.485 0 4.5 2.015 4.5 4.5S14.485 14 12 14s-4.5-2.015-4.5-4.5S9.515 5 12 5Z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20 20l-3.5-3.5"
              />
            </svg>
            <input
              value={url || ""}
              onChange={(e) => onChangeUrl?.(e.target.value)}
              placeholder="Navigate to URL and start training..."
              className="flex-1 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none min-w-0"
              onKeyDown={(e) => {
                if (e.key === "Enter") onGo?.();
              }}
            />

            {/* Incognito + Multi-tab toggles before Go button */}
            <div className="hidden sm:flex items-center gap-2 pl-2 ml-2 border-l border-slate-200 dark:border-white/10">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Incognito
              </span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={!!incognitoMode}
                  onChange={() => onIncognitoToggle?.()}
                />
                <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-sky-500/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-400 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500"></div>
              </label>
              {/* Multi-tab toggle removed: popups always allowed */}
            </div>
          </div>
          {hasAppType && (
            <div ref={appTypeRef} className="relative">
              <button
                type="button"
                onClick={() => setAppTypeDropdownOpen(!appTypeDropdownOpen)}
                disabled={isDetecting}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-all ${isDetecting
                  ? "border-amber-300/50 bg-amber-50/60 dark:bg-amber-950/40 text-amber-700 dark:text-amber-200 animate-pulse cursor-not-allowed"
                  : `border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-950/60 text-slate-700 dark:text-slate-200 cursor-pointer hover:border-slate-300 dark:hover:border-white/30 hover:bg-white/95 dark:hover:bg-slate-900/80 active:ring-2 active:ring-sky-400/50 ${appTypeHighlight
                    ? "ring-2 ring-amber-400/60 shadow-lg shadow-amber-300/40"
                    : ""
                  }`
                  }`}
                title={
                  isDetecting
                    ? "Detecting app type..."
                    : "Click to change app type"
                }
              >
                {isDetecting ? (
                  <>
                    <svg
                      className="w-4 h-4 animate-spin"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        opacity="0.25"
                        strokeWidth="2"
                      />
                      <path
                        d="M21 12a9 9 0 0 1-9 9"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                    </svg>
                    <span>Detecting…</span>
                  </>
                ) : (
                  <>
                    <AppTypeIcon type={appTypeLabel} />
                    <span>{appTypeLabel}</span>
                    <svg
                      className={`w-4 h-4 transition-transform ${appTypeDropdownOpen ? "rotate-180" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 14l-7 7m0 0l-7-7m7 7V3"
                      />
                    </svg>
                  </>
                )}
              </button>

              {/* App Type Dropdown - rendered via portal to avoid clipping */}
              {appTypeDropdownOpen &&
                ReactDOM.createPortal(
                  <div
                    data-dropdown="apptype"
                    className="fixed bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 rounded-lg shadow-2xl shadow-slate-400/30 dark:shadow-black/50 z-[9999] overflow-visible"
                    style={{
                      top:
                        (appTypeRef.current?.getBoundingClientRect().bottom ??
                          0) + 8,
                      right:
                        window.innerWidth -
                        (appTypeRef.current?.getBoundingClientRect().right ??
                          0),
                      minWidth: "208px",
                    }}
                  >
                    <div className="py-2">
                      {[
                        {
                          value: "SALESFORCE",
                          label: "Salesforce",
                          icon: "📘",
                        },
                        { value: "WEB", label: "Dynamics 365", icon: "📊" },
                        { value: "WEB", label: "Web App", icon: "🌐" },
                      ].map((option, index) => (
                        <button
                          type="button"
                          key={option.value}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onAppTypeSelect?.(option.value, option.label);
                            setAppTypeDropdownOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-all cursor-pointer ${index !== 0
                            ? "border-t border-slate-100 dark:border-white/5"
                            : ""
                            } ${appTypeLabel === option.label
                              ? "bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border-l-3 border-sky-500"
                              : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            }`}
                        >
                          <div className="flex-shrink-0">
                            <AppTypeIcon type={option.label} />
                          </div>
                          <span className="flex-1 font-medium text-sm">
                            {option.label}
                          </span>
                          {appTypeLabel === option.label && (
                            <svg
                              className="w-5 h-5 flex-shrink-0"
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                clipRule="evenodd"
                              />
                            </svg>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>,
                  document.body,
                )}
            </div>
          )}
          <button
            onClick={onGo}
            disabled={!url || isNavigating}
            className="px-4 py-2 bg-gradient-to-r from-sky-500 to-indigo-500 text-white rounded-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-semibold min-w-[72px] shadow-lg shadow-sky-500/20"
            title="Go (Enter)"
          >
            <span className="inline-flex items-center gap-2">
              {isNavigating ? (
                <>
                  <svg
                    className="animate-spin w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" opacity="0.25" />
                    <path d="M21 12a9 9 0 0 1-9 9" />
                  </svg>
                  {/* <span>Loading…</span> */}
                </>
              ) : (
                <>
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h12" />
                    <path d="M13 6l6 6-6 6" />
                  </svg>
                  <span>Go</span>
                </>
              )}
            </span>
          </button>
        </div>
      )}

      {/* Right Icons: Theme/Webview toggles + Profile Menu */}
      <div className="ml-auto flex items-center gap-3">
        {showRecorderControls && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (!url || url.trim() === "") return;
              onWebviewToggle?.();
            }}
            disabled={!url || url.trim() === ""}
            className={`p-2 rounded-lg border transition ${!url || url.trim() === ""
              ? "opacity-40 cursor-not-allowed border-slate-200 dark:border-white/10"
              : showWebview
                ? "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300"
                : "border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-400"
              }`}
            title={showWebview ? "Hide webview" : "Show webview"}
          >
            {showWebview ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-4.803m5.596-3.856a3.375 3.375 0 11-4.753 4.753m4.753-4.753L3.596 3.039m10.318 10.318L21 21"
                />
              </svg>
            )}
          </button>
        )}
        <button
          onClick={onEngineToggle}
          disabled={engineLoading}
          className={`p-2.5 rounded-lg font-semibold text-white border transition-all shadow-lg ${engineOn
            ? "bg-gradient-to-r from-emerald-500 to-green-600 border-emerald-400/40 shadow-emerald-500/30"
            : "bg-gradient-to-r from-rose-500 to-red-600 border-rose-400/40 shadow-rose-500/30"
            } disabled:opacity-60 hover:brightness-110`}
          title={engineOn ? "Stop engine" : "Start engine"}
        >
          {engineLoading ? (
            <svg
              className="animate-spin h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="9" opacity="0.25" />
              <path d="M21 12a9 9 0 0 1-9 9" />
            </svg>
          ) : engineOn ? (
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            <svg
              className="h-5 w-5 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <polygon points="5,3 19,12 5,21" fill="currentColor" />
            </svg>
          )}
        </button>
        {/* Dark/Light Mode Toggle */}
        <button
          onClick={onThemeToggle}
          className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500/60 transition"
          title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
        >
          {isDarkMode ? (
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
                d="M21 12.79A9 9 0 1111.21 3a7 7 0 109.79 9.79z"
              />
            </svg>
          ) : (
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
                d="M12 3v1m0 16v1m8.66-10.66l-.71.71M4.05 19.95l-.71-.71M21 12h1M3 12H2m16.95 7.95l-.71-.71M4.05 4.05l-.71.71M17 12a5 5 0 11-10 0 5 5 0 0110 0z"
              />
            </svg>
          )}
        </button>

        {/* Help Button */}
        <button
          onClick={() => {
            onHelpClick?.();
          }}
          className="p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500/60 transition"
          title="Help & Documentation"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </button>
      </div>
      {/* Toast rendered INSIDE header to guarantee visibility above OS-level BrowserView */}
      <ToastContainer />
    </header>
  );
};

export default Header;
