import React, { useMemo, useState } from "react";
import Welcome from "../components/Welcome";

interface RecorderPageProps {
  url: string;
  setUrl: (url: string) => void;
  recording: boolean;
  multiTab: boolean;
  paused: boolean;
  playing: boolean;
  steps: any[];
  leftVisible: boolean;
  setLeftVisible: (visible: boolean) => void;
  setSteps: (steps: any[]) => void;
  hasElectron: boolean;
  isNavigating: boolean;
  browserViewVisible: boolean;
  handlePlay: () => void;
  handlePublish: () => void;
  renderStep: (step: any) => React.ReactNode;
  hideBrowserView?: () => void;
  userEmail?: string;
  setTabs?: (tabs: any[]) => void;
  setActiveTabId?: (tabId: number | undefined) => void;
}

const ACTION_ICONS: Record<string, string> = {
  click: "🖱️",
  doubleClick: "🖱️🖱️",
  rightClick: "🖱️",
  input: "⌨️",
  select: "🔽",
  check: "☑️",
  radio: "🔘",
  upload: "📎",
  date: "📅",
  color: "🎨",
  range: "🎚️",
  scroll: "📜",
  submit: "✅",
  navigate: "🧭",
  hover: "👆",
  dragStart: "✊",
  dragEnd: "✋",
  keypress: "⌨️",
};

const RecorderPage: React.FC<RecorderPageProps> = ({
  url,
  setUrl,
  recording,
  multiTab,
  paused,
  playing,
  steps,
  leftVisible,
  setLeftVisible,
  setSteps,
  hasElectron,
  isNavigating,
  browserViewVisible,
  handlePlay,
  handlePublish,
  renderStep,
  hideBrowserView,
  userEmail,
  setTabs,
  setActiveTabId,
}) => {
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [editingStep, setEditingStep] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const [draggedStep, setDraggedStep] = useState<number | null>(null);
  const [openMenuIndex, setOpenMenuIndex] = useState<number | null>(null);
  const [delaySeconds, setDelaySeconds] = useState<string>("2");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // Block recording until Go is clicked and navigation is complete
  const [navigationComplete, setNavigationComplete] = useState(false);
  // Listen for navigation completion from Electron (browserview-load-state)
  React.useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;
    const onLoadState = (payload: any) => {
      const loading = Boolean(payload?.loading);
      if (!loading) setNavigationComplete(true);
    };
    electron.on("browserview-load-state", onLoadState);
    return () => electron.off("browserview-load-state", onLoadState);
  }, []);
  // Reset navigationComplete when URL changes
  React.useEffect(() => {
    setNavigationComplete(false);
  }, [url]);

  // Treat browser URL changes as navigation completion (covers redirects)
  React.useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onUrlChanged = (_newUrl: string) => {
      setNavigationComplete(true);
    };

    electron.on("browser-url-changed", onUrlChanged);
    return () => electron.off("browser-url-changed", onUrlChanged);
  }, []);

  // Sync failed load status to disable training
  React.useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;
    const onNavError = (_payload: any) => {
      setNavigationComplete(false);
    };
    electron.on("navigation-error", onNavError);
    return () => electron.off("navigation-error", onNavError);
  }, []);
  const recordingBlocked = !url?.trim() || isNavigating || !navigationComplete;

  const remapIndex = (value: number | null, from: number, to: number) => {
    if (value === null) return null;
    if (from === to) return value;
    if (value === from) return to;
    if (from < to && value > from && value <= to) return value - 1;
    if (from > to && value < from && value >= to) return value + 1;
    return value;
  };

  const handleDragStart = (index: number) => {
    setDraggedStep(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
  };

  const handleDrop = (index: number) => {
    if (draggedStep === null || draggedStep === index) return;

    const newSteps = [...steps];
    const [draggedItem] = newSteps.splice(draggedStep, 1);
    newSteps.splice(index, 0, draggedItem);

    const resequenced = newSteps.map((step, idx) => ({
      ...step,
      sequenceNumber: idx + 1,
    }));

    setSteps(resequenced);
    setSelectedStep(remapIndex(selectedStep, draggedStep, index));
    setEditingStep(remapIndex(editingStep, draggedStep, index));
    setOpenMenuIndex(null);
    setDraggedStep(null);
  };

  const handleEditStep = (index: number) => {
    const step = steps[index];
    setEditingStep(index);
    setEditValue(step.field?.value || step.value || "");
  };

  const handleSaveEdit = (index: number) => {
    const newSteps = [...steps];
    if (newSteps[index].field) {
      newSteps[index].field.value = editValue;
    } else {
      newSteps[index].value = editValue;
    }
    setSteps(newSteps);
    setEditingStep(null);
    setEditValue("");
  };

  const handleCancelEdit = () => {
    setEditingStep(null);
    setEditValue("");
  };

  const handleDeleteStep = (index: number) => {
    const newSteps = steps.filter((_, i) => i !== index);
    setSteps(newSteps);
    if (selectedStep === index) {
      setSelectedStep(null);
    } else if (selectedStep && selectedStep > index) {
      setSelectedStep(selectedStep - 1);
    }
  };

  const handleUpdateStepProperty = (index: number, property: string) => {
    const newSteps = [...steps];
    newSteps[index] = {
      ...newSteps[index],
      [property]: !newSteps[index][property],
    };
    setSteps(newSteps);
  };

  const handleInsertDelayStep = (index: number) => {
    const parsed = Math.floor(Number(delaySeconds));
    const seconds = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const secondsText = seconds.toString();
    const description = `Pause execution for ${seconds === 1 ? "1 Second" : `${secondsText} Seconds`
      }`;
    const currentStep = steps[index] || {};
    const newStep = {
      sessionId: currentStep.sessionId ?? "",
      sessionName: currentStep.sessionName ?? "",
      aUTName: currentStep.aUTName ?? "",
      published: currentStep.published ?? false,
      isVerifiedText: false,
      isVerifiedValue: false,
      isVerifiedElement: false,
      isExtractText: false,
      isVerifiedImage: false,
      oid: 0,
      sequenceNumber: (currentStep.sequenceNumber ?? index + 1) + 1,
      action: "delay",
      actionType: 3,
      field: {
        id: "",
        tagName: "",
        nodeName: "",
        nodeValue: "",
        className: "",
        textContent: "",
        data: secondsText,
        type: "",
        role: "",
        name: "",
        value: "",
        placeholder: "",
        shadowRoot: false,
        labelForElement: "",
        innerHTML: "",
        outerHTML: "",
        parent1OuterHTML: "",
        parent2OuterHTML: "",
        parent3OuterHTML: "",
        absoluteXPath: "",
        nodeType: 0,
        href: "",
        seLocators: null,
        parentElement: null,
        meaningfulName: null,
        uuid: null,
      },
      screen: {
        url: currentStep.screen?.url ?? "",
        title: currentStep.screen?.title ?? "",
        document: currentStep.screen?.document ?? "",
      },
      additionalInfo: null,
      actionDescription: description,
    };

    const newSteps = [...steps];
    newSteps.splice(index + 1, 0, newStep);

    const resequenced = newSteps.map((step, idx) => ({
      ...step,
      sequenceNumber: idx + 1,
    }));

    setSteps(resequenced);
    setOpenMenuIndex(null);
  };

  const handleToggleStep = (index: number) => {
    const newSteps = [...steps];
    newSteps[index].disabled = !newSteps[index].disabled;
    setSteps(newSteps);
  };

  const getActionIcon = (action: string): string => {
    return ACTION_ICONS[action] || "▶️";
  };

  const getActionColor = (action: string): string => {
    const colors: Record<string, string> = {
      click: "text-sky-600 dark:text-sky-400",
      input: "text-emerald-600 dark:text-emerald-400",
      select: "text-purple-600 dark:text-purple-400",
      check: "text-indigo-600 dark:text-indigo-400",
      radio: "text-violet-600 dark:text-violet-400",
      upload: "text-amber-600 dark:text-amber-400",
      submit: "text-green-600 dark:text-green-400",
      navigate: "text-blue-600 dark:text-blue-400",
      scroll: "text-slate-600 dark:text-slate-400",
    };
    return colors[action] || "text-slate-600 dark:text-slate-400";
  };

  const showWelcome = steps.length === 0 && selectedStep === null;

  // Derive display-order steps — never mutates original array
  const displaySteps = useMemo(() => {
    if (sortOrder === "desc") return [...steps].reverse();
    return steps;
  }, [steps, sortOrder]);

  return (
    <div className="flex h-full relative bg-slate-100 dark:bg-slate-950/70 text-slate-900 dark:text-slate-100">
      <div
        className="fixed inset-0 pointer-events-none"
        style={{ zIndex: 0 }}
      />

      {!leftVisible && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            setLeftVisible(true);
          }}
          className="fixed left-0 top-1/2 -translate-y-1/2 bg-slate-700 dark:bg-slate-900/90 border border-sky-500/40 text-white px-2 py-4 rounded-r-lg shadow-lg shadow-sky-600/30 hover:bg-sky-700 transition-all hover:px-3 z-40 flex flex-col items-center gap-1 pointer-events-auto"
          title="Show actions panel"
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
              d="M9 5l7 7-7 7"
            />
          </svg>
          <span
            className="text-xs font-semibold writing-mode-vertical"
            style={{ writingMode: "vertical-rl" }}
          >
            Actions
          </span>
        </button>
      )}

      {leftVisible && (
        <aside className="w-80 border-r border-slate-200 dark:border-white/5 p-4 bg-white/90 dark:bg-slate-950/85 backdrop-blur flex flex-col pointer-events-auto relative z-30 flex-none">
          <header className="flex justify-between items-center mb-4">
            <div>
              <div className="flex items-center gap-2">
                <strong className="text-slate-900 dark:text-slate-100 text-lg">
                  Actions
                </strong>
                <span className="px-2 py-0.5 rounded-full text-xs bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-white/10">
                  {steps.length}
                </span>
                <button
                  onClick={() => setSortOrder((p) => (p === "asc" ? "desc" : "asc"))}
                  className="ml-1 p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors"
                  title={sortOrder === "asc" ? "Sorted: Oldest first" : "Sorted: Newest first"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    {sortOrder === "asc" ? (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
                    ) : (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h13M3 8h9m-9 4h9m5-4v12m0 0l-4-4m4 4l4-4" />
                    )}
                  </svg>
                </button>
              </div>
            </div>
            <button
              onClick={() => setLeftVisible(false)}
              className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 rounded transition-colors flex items-center gap-1"
              title="Hide panel"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
              <span className="text-sm">Hide</span>
            </button>
          </header>

          <div className="grid grid-cols-2 gap-2 mb-4">
            {!recording && !paused ? (
              <button
                className="col-span-2 bg-gradient-to-r from-rose-600 to-red-500 text-white px-3 py-3 rounded-lg text-sm font-semibold shadow-lg shadow-rose-600/30 hover:brightness-110 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => (window as any)?.electron?.startRecording?.()}
                disabled={recordingBlocked}
                title="Start Training"
              >
                <svg
                  className="h-5 w-5"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <circle cx="12" cy="12" r="8" />
                </svg>
                <span>Start Training</span>
              </button>
            ) : recording ? (
              <>
                <button
                  className="bg-amber-500 text-white px-3 py-2.5 rounded-lg text-sm font-semibold hover:brightness-110 flex items-center justify-center gap-1.5"
                  onClick={() => (window as any)?.electron?.pauseRecording?.()}
                  title="Pause training"
                >
                  <svg
                    className="h-4 w-4"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <rect x="6" y="4" width="4" height="16" />
                    <rect x="14" y="4" width="4" height="16" />
                  </svg>
                  <span>Pause</span>
                </button>
              </>
            ) : (
              <>
                <button
                  className="bg-emerald-600 text-white px-3 py-2.5 rounded-lg text-sm font-semibold hover:brightness-110 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => (window as any)?.electron?.resumeRecording?.()}
                  disabled={recordingBlocked}
                  title="Resume Training"
                >
                  <svg
                    className="h-4 w-4"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <polygon points="5 3 19 12 5 21" />
                  </svg>
                  <span>Resume</span>
                </button>
              </>
            )}

            <button
              onClick={handlePlay}
              disabled={
                playing || steps.filter((s) => !s.disabled).length === 0
              }
              className="bg-sky-600 text-white px-3 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 hover:brightness-110 flex items-center justify-center gap-1.5"
              title="Play steps "
            >
              {playing ? (
                <>
                  <svg
                    className="animate-spin h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <circle cx="12" cy="12" r="9" opacity="0.25" />
                    <path d="M21 12a9 9 0 0 1-9 9" />
                  </svg>
                  <span>Playing…</span>
                </>
              ) : (
                <>
                  <svg
                    className="h-4 w-4"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <polygon points="5 3 19 12 5 21" />
                  </svg>
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              onClick={() => {
                (window as any)?.electron?.stopRecording?.();
                setSteps([]);
                setUrl("");
                setTabs?.([]);
                setActiveTabId?.(undefined);
                // Clear BrowserView content + history so toggling WebView ON
                // after reset never restores the previous page
                (window as any)?.electron?.clearBrowserView?.();
                setSelectedStep(null);
                setEditingStep(null);
                setEditValue("");
                setDraggedStep(null);
                setOpenMenuIndex(null);
                setDelaySeconds("2");
                setSortOrder("asc");
              }}
              disabled={playing}
              className="bg-slate-300 dark:bg-slate-800 text-slate-900 dark:text-slate-200 px-3 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-40 border border-slate-400 dark:border-white/10 hover:border-slate-500 dark:hover:border-slate-400/60 flex items-center justify-center gap-1.5"
              title="Reset all recorded steps"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              <span>Reset</span>
            </button>

            <button
              onClick={handlePublish}
              disabled={steps.filter((s) => !s.disabled).length === 0}
              className="col-span-2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white px-3 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-40 shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2"
              title="Publish the recorded steps"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                />
              </svg>
              <span>Publish Flow</span>
            </button>
          </div>

          <div
            className="flex-1 overflow-y-auto space-y-2"
            style={{ minHeight: 0 }}
          >
            {steps.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center text-slate-500 dark:text-slate-500 p-6 text-sm rounded-lg border border-dashed border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-white/5">
                  <svg
                    className="h-12 w-12 mx-auto mb-3 opacity-50"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122"
                    />
                  </svg>
                  <p className="font-semibold mb-1">No actions recorded yet</p>
                  <p className="text-xs">
                    Press <strong>Start Training</strong> to begin
                  </p>
                </div>
              </div>
            ) : (
              displaySteps.map((step, displayIndex) => {
                // When DESC, map display index back to original array index
                const index =
                  sortOrder === "desc"
                    ? steps.length - 1 - displayIndex
                    : displayIndex;
                const isDraggable = sortOrder === "asc";
                return (
                  <div
                    key={index}
                    draggable={isDraggable}
                    onDragStart={() => isDraggable && handleDragStart(index)}
                    onDragOver={(e) => isDraggable && handleDragOver(e, index)}
                    onDrop={() => isDraggable && handleDrop(index)}
                    className={`group relative p-3 rounded-lg border transition-all cursor-move ${step.disabled
                      ? "opacity-50 bg-slate-50 dark:bg-slate-900/40 border-slate-300 dark:border-white/5"
                      : selectedStep === index
                        ? "border-sky-500/40 bg-slate-200 dark:bg-slate-900 shadow-sm"
                        : "border-slate-200 dark:border-white/5 bg-slate-100 dark:bg-slate-900/60 hover:border-sky-500/20 hover:shadow-sm"
                      } ${draggedStep === index ? "opacity-50" : ""}`}
                    onClick={() => setSelectedStep(index)}
                  >
                    <div className="flex items-start gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-500 min-w-[2rem]">
                          #{index + 1}
                        </span>
                        <span className="text-lg" title={step.action}>
                          {getActionIcon(step.action)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span
                            className={`text-xs font-semibold uppercase tracking-wide ${getActionColor(
                              step.action,
                            )}`}
                          >
                            {step.action}
                          </span>
                          {step.disabled && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-400 font-semibold">
                              DISABLED
                            </span>
                          )}
                          {/* {(step as any)?.windowId !== undefined &&
                          (step as any)?.windowId !== 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              <svg
                                className="h-2.5 w-2.5"
                                fill="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path d="M19 4h-4V2h-6v2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.11 0 2-.9 2-2V6c0-1.1-.89-2-2-2zm0 16H5V8h14v12z" />
                              </svg>
                              Tab {(step as any).windowId + 1}
                            </span>
                          )} */}
                        </div>

                        {editingStep === index ? (
                          <div className="space-y-2 mt-2">
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-full px-2 py-1 text-sm rounded border border-sky-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveEdit(index);
                                if (e.key === "Escape") handleCancelEdit();
                              }}
                            />
                            <div className="flex gap-1">
                              <button
                                onClick={() => handleSaveEdit(index)}
                                className="px-2 py-1 text-xs bg-emerald-500 text-white rounded hover:brightness-110"
                              >
                                Save
                              </button>
                              <button
                                onClick={handleCancelEdit}
                                className="px-2 py-1 text-xs bg-slate-300 dark:bg-slate-700 text-slate-900 dark:text-slate-100 rounded hover:brightness-110"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-sm text-slate-700 dark:text-slate-300 break-words">
                              {step.actionDescription ||
                                step.field?.labelForElement ||
                                step.field?.meaningfulName ||
                                "Action"}{" "}
                              {/* -{step.field.meaningfulName.toString()} */}
                            </p>
                            {/* {step.field?.value && (
                            <p className="text-sm text-slate-700 dark:text-slate-300 break-words">
                              {step.field.meaningfulName.toString()}
                            </p>
                          )} */}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuIndex(
                              openMenuIndex === index ? null : index,
                            );
                          }}
                          className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/10 hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:border-blue-400 dark:hover:border-blue-500 transition-colors"
                          title="Update step properties"
                        >
                          <svg
                            className="h-3 w-3"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2m0 7a1 1 0 110-2 1 1 0 010 2m0 7a1 1 0 110-2 1 1 0 010 2"
                            />
                          </svg>
                        </button>

                        {openMenuIndex === index && (
                          <div className="absolute right-0 mt-1 w-48 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/10 shadow-lg z-30">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateStepProperty(index, "isVerifiedText");
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between rounded-t-lg"
                            >
                              <span>Verify Text Content</span>
                              <span
                                className={`text-xs px-2 py-1 rounded ${(steps[index] as any)?.isVerifiedText
                                  ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                                  : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                                  }`}
                              >
                                {(steps[index] as any)?.isVerifiedText
                                  ? "ON"
                                  : "OFF"}
                              </span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateStepProperty(
                                  index,
                                  "isVerifiedValue",
                                );
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between"
                            >
                              <span>Verify Input Value</span>
                              <span
                                className={`text-xs px-2 py-1 rounded ${(steps[index] as any)?.isVerifiedValue
                                  ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                                  : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                                  }`}
                              >
                                {(steps[index] as any)?.isVerifiedValue
                                  ? "ON"
                                  : "OFF"}
                              </span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateStepProperty(
                                  index,
                                  "isVerifiedElement",
                                );
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between"
                            >
                              <span>Verify Element Presence</span>
                              <span
                                className={`text-xs px-2 py-1 rounded ${(steps[index] as any)?.isVerifiedElement
                                  ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                                  : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                                  }`}
                              >
                                {(steps[index] as any)?.isVerifiedElement
                                  ? "ON"
                                  : "OFF"}
                              </span>
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateStepProperty(index, "isExtractText");
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between"
                            >
                              <span>Extract Text Content</span>
                              <span
                                className={`text-xs px-2 py-1 rounded ${(steps[index] as any)?.isExtractText
                                  ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                                  : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                                  }`}
                              >
                                {(steps[index] as any)?.isExtractText
                                  ? "ON"
                                  : "OFF"}
                              </span>
                            </button>
                            <div
                              className="px-4 pb-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={delaySeconds}
                                placeholder="Delay seconds"
                                onChange={(e) => setDelaySeconds(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleInsertDelayStep(index);
                                  }
                                }}
                                className="w-full rounded-md border border-slate-300 dark:border-white/10 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                              />
                            </div>
                            <div className="border-t border-slate-200 dark:border-white/10" />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleInsertDelayStep(index);
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center justify-between rounded-b-lg"
                            >
                              <span className="flex items-center gap-2">
                                <span className="text-blue-600 dark:text-blue-300">
                                  ⏱
                                </span>
                                <span>Insert Delay After Step</span>
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                +1 step
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteStep(index);
                        }}
                        className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/10 hover:bg-rose-100 dark:hover:bg-rose-900/30 text-rose-600 dark:text-rose-400"
                        title="Delete step"
                      >
                        <svg
                          className="h-3 w-3"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {showWelcome ? (
        <main className="flex-1 w-full pointer-events-auto relative z-20">
          <Welcome userEmail={userEmail} />
        </main>
      ) : (
        <main
          className="flex-1 w-full pointer-events-auto relative z-20"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-col h-full w-full bg-white dark:bg-slate-950/70">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/5 flex items-center justify-between flex-shrink-0">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-slate-500 dark:text-slate-500">
                  Inspector
                </p>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  Element Details
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full text-xs bg-emerald-100 dark:bg-emerald-900/30 border border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
                Enhanced
              </span>
            </div>

            <div
              className="flex-1 p-6 space-y-4 overflow-y-auto w-full"
              style={{ minHeight: 0 }}
            >
              {selectedStep === null ? (
                <div className="h-full flex items-center justify-center text-slate-500 dark:text-slate-500 text-sm border border-dashed border-slate-300 dark:border-white/10 rounded-xl bg-slate-50 dark:bg-white/5">
                  <div className="text-center p-6">
                    <svg
                      className="h-16 w-16 mx-auto mb-4 opacity-50"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                    <p className="font-semibold mb-1">No step selected</p>
                    <p className="text-xs">
                      Click on an action to view details
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/30 dark:to-indigo-950/30">
                    <p className="text-xs text-slate-600 dark:text-slate-400 mb-2 uppercase tracking-wide">
                      Action Type
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">
                        {getActionIcon(steps[selectedStep].action)}
                      </span>
                      <p className="font-semibold text-lg text-slate-900 dark:text-slate-100">
                        {steps[selectedStep].action}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-900/70">
                    <p className="text-sm text-slate-600 dark:text-slate-400 mb-2 font-semibold">
                      CSS Selector
                    </p>
                    <p className="font-mono text-xs text-slate-900 dark:text-slate-100 break-words bg-white dark:bg-slate-950/50 p-2 rounded border border-slate-200 dark:border-white/5">
                      {steps[selectedStep].selector || "N/A"}
                    </p>
                  </div>

                  {steps[selectedStep].field?.value && (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-900/70">
                      <p className="text-sm text-slate-600 dark:text-slate-400 mb-2 font-semibold">
                        Value
                      </p>
                      <p className="font-mono text-xs text-slate-900 dark:text-slate-100 break-words bg-white dark:bg-slate-950/50 p-2 rounded border border-slate-200 dark:border-white/5">
                        {steps[selectedStep].field.value.toString()}
                      </p>
                    </div>
                  )}

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-900/70">
                    <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 font-semibold">
                      Element Info
                    </p>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-500">
                          Tag:
                        </span>
                        <span className="font-mono text-slate-900 dark:text-slate-100">
                          {steps[selectedStep].field?.tagName || "N/A"}
                        </span>
                      </div>
                      {steps[selectedStep].field?.id && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-500">
                            ID:
                          </span>
                          <span className="font-mono text-slate-900 dark:text-slate-100">
                            {steps[selectedStep].field.id}
                          </span>
                        </div>
                      )}
                      {steps[selectedStep].field?.name && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-500">
                            Name:
                          </span>
                          <span className="font-mono text-slate-900 dark:text-slate-100">
                            {steps[selectedStep].field.name}
                          </span>
                        </div>
                      )}
                      {steps[selectedStep].field?.type && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-500">
                            Type:
                          </span>
                          <span className="font-mono text-slate-900 dark:text-slate-100">
                            {steps[selectedStep].field.type}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-900/70">
                    <p className="text-sm text-slate-600 dark:text-slate-400 mb-2 font-semibold">
                      Full Payload
                    </p>
                    <pre className="text-[10px] text-slate-900 dark:text-slate-200 bg-slate-200 dark:bg-slate-950/70 p-3 rounded-lg border border-slate-300 dark:border-white/5 overflow-x-auto overflow-y-auto max-h-64 whitespace-pre-wrap break-words">
                      {JSON.stringify(steps[selectedStep], null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 dark:border-white/5 px-6 py-4 bg-white dark:bg-slate-950/70 flex-shrink-0">
              <div className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 mb-3">
                <span className="font-semibold">Live Logs</span>
                <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active
                </span>
              </div>
              <div className="space-y-2 max-h-32 overflow-y-auto text-xs">
                <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-emerald-700 dark:text-emerald-300">
                  ✓ Ready to capture actions
                </div>
                {playing && (
                  <div className="px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-400/30 text-sky-700 dark:text-sky-300 animate-pulse">
                    ▶ Playing back {steps.filter((s) => !s.disabled).length}{" "}
                    steps...
                  </div>
                )}
                {recording && (
                  <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-400/30 text-rose-700 dark:text-rose-300 animate-pulse">
                    ⏺ Training in progress
                  </div>
                )}
                {paused && (
                  <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-400/30 text-amber-700 dark:text-amber-300">
                    ⏸ Training paused
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      )}
    </div>
  );
};

export default RecorderPage;
