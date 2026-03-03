import React from "react";

export interface Tab {
  id: number;
  title: string;
  url: string;
  isMain: boolean;
}

interface TabsProps {
  tabs: Tab[];
  activeTabId?: number;
  onTabClick: (tabId: number) => void;
  onTabClose?: (tabId: number) => void;
}

const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTabId,
  onTabClick,
  onTabClose,
}) => {
  // Only show when there are multiple tabs
  if (tabs.length <= 1) return null;

  const handleClose = (e: React.MouseEvent, tabId: number) => {
    e.stopPropagation(); // Prevent tab click event
    onTabClose?.(tabId);
  };

  return (
    <div className="flex items-center bg-slate-100 dark:bg-slate-900/60 border-b border-slate-200 dark:border-white/5 px-2 py-1.5 overflow-x-auto overflow-y-hidden flex-shrink-0">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className="group relative flex items-center flex-shrink-0"
        >
          <button
            onClick={() => onTabClick(tab.id)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-t-lg text-sm font-medium transition-colors min-w-[120px] max-w-[200px] ${
              activeTabId === tab.id
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm border-t border-x border-slate-200 dark:border-white/10"
                : "bg-slate-200/50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800/60 border-t border-x border-transparent"
            }`}
            title={`${tab.title}\n${tab.url}`}
          >
            {/* Tab icon */}
            <svg
              className="h-3.5 w-3.5 flex-shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              {tab.isMain ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                />
              )}
            </svg>

            {/* Tab title - truncated */}
            <span className="truncate flex-1 text-left">
              {tab.title || "Untitled"}
            </span>
          </button>

          {/* Close button - only for non-main tabs */}
          {!tab.isMain && (
            <button
              onClick={(e) => handleClose(e, tab.id)}
              className="ml-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 hover:bg-slate-300 dark:hover:bg-slate-700 rounded p-0.5 transition-opacity"
              title="Close tab"
            >
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          )}

          {/* Active indicator */}
          {activeTabId === tab.id && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500" />
          )}
        </div>
      ))}
    </div>
  );
};

export default Tabs;
