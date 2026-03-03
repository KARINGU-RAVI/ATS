import { useEffect, useState, useRef } from "react";
import { API_Services } from "./services/common.services";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider, useToast } from "./context/ToastContext";
import { APIProvider } from "./context/APIContext";
import { SettingsProvider, useSettings } from "./context/SettingsContext";
import Login from "./components/Login";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import Tabs, { type Tab } from "./components/Tabs";
import PublishModal from "./components/PublishModal";
import RecorderPage from "./pages/RecorderPage";
import SettingsPage from "./pages/SettingsPage";
import { getSession, isSessionValid, clearSession } from "./utils/session";
import type { RecorderStep } from "../types/recorder";

// Keep legacy Step type for compatibility
type Step =
  | RecorderStep
  | {
    type: string;
    selector?: string;
    value?: string;
    url?: string;
    delay?: number;
    actionDescription?: string;
    field?: {
      innerHTML?: string;
      textContent?: string;
      value?: string;
      [key: string]: any;
    };
  };

function AppContent() {
  // Import toast hook
  const { addToast } = useToast();
  const [url, setUrl] = useState("");
  const [webViewEnabled, setWebViewEnabled] = useState(false);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [leftVisible, setLeftVisible] = useState(true);
  const [hasElectron, setHasElectron] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [appType, setAppType] = useState<string | null>(null);
  const [appTypeValue, setAppTypeValue] = useState<string | null>(null);
  const [appTypeHighlight, setAppTypeHighlight] = useState(false);
  const appTypeTimerRef = useRef<number | null>(null);
  const [appTypeManual, setAppTypeManual] = useState(false);

  // Authentication state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [userToken, setUserToken] = useState<string>("");

  // Navigation state
  const [currentPage, setCurrentPage] = useState("recorder");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const prevLeftVisible = useRef<boolean | null>(null);
  const [engineOn, setEngineOn] = useState(false);
  const [engineLoading, setEngineLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  // Track BrowserView visibility to hide welcome overlay when active
  const [browserViewVisible, setBrowserViewVisible] = useState(false);
  const browserViewVisibleRef = useRef(false);

  // Theme state
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [showWebview, setShowWebview] = useState(true);

  // Incognito mode state
  const [incognitoMode, setIncognitoMode] = useState(false);
  const { refreshSettings } = useSettings();

  // Tab management state
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<number | undefined>(undefined);

  // Publish modal state
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);

  const handleIncognitoToggle = () => {
    const newState = !incognitoMode;
    setIncognitoMode(newState);
    if ((window as any)?.electron?.ipcRenderer) {
      (window as any).electron.ipcRenderer.send("toggle-incognito-mode", {
        enabled: newState,
      });
    }
  };

  // Apply theme to document
  useEffect(() => {
    const html = document.documentElement;
    if (isDarkMode) {
      html.classList.remove("light");
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
      html.classList.add("light");
    }
  }, [isDarkMode]);

  const handleThemeToggle = () => {
    setIsDarkMode((prev) => !prev);
  };

  const handleWebviewToggle = () => {
    setShowWebview((prev) => !prev);
    if (showWebview) {
      hideBrowserView();
    } else {
      showBrowserView();
    }
  };

  const showBrowserView = () => {
    browserViewVisibleRef.current = true;
    setBrowserViewVisible(true);
    (globalThis as any)?.electron?.toggleBrowserView?.(true);
  };

  const hideBrowserView = () => {
    browserViewVisibleRef.current = false;
    setBrowserViewVisible(false);
    (globalThis as any)?.electron?.toggleBrowserView?.(false);
  };

  /* Check authentication on mount */
  useEffect(() => {
    checkAuthentication();
  }, []);

  // Disable Ctrl+R globally to prevent page reload
  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      const key = event.key?.toLowerCase?.();
      const isCtrlOrMeta = event.ctrlKey || event.metaKey;

      // Disable Ctrl+R globally to prevent page reload
      if (isCtrlOrMeta && key === "r") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return false;
      }
    };

    // Use capture phase to intercept before other handlers
    window.addEventListener("keydown", handleKeydown, true);
    return () => window.removeEventListener("keydown", handleKeydown, true);
  }, []);

  // Keyboard shortcuts for playing (Ctrl+P)
  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      const key = event.key?.toLowerCase?.();
      const isCtrlOrMeta = event.ctrlKey || event.metaKey;

      // Only handle Ctrl+P on the recorder page
      if (currentPage === "recorder" && isCtrlOrMeta && key === "p") {
        event.preventDefault();
        // Trigger play recording
        if (!playing && steps.length > 0) {
          const electron = (window as any)?.electron;
          if (electron?.play) {
            electron.play(steps);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [currentPage, playing, steps]);

  const checkAuthentication = async () => {
    try {
      const session = await getSession();

      if (session && isSessionValid(session, 24)) {
        setIsAuthenticated(true);
        setUserEmail(session.email || "");
        setUserToken(session.token || "");
        // Keep BrowserView hidden until user clicks Go button
        // This allows the welcome screen to show first
        hideBrowserView();
      } else {
        setIsAuthenticated(false);
        // Hide BrowserView on login screen
        hideBrowserView();
      }
    } catch (error) {
      console.error("Failed to check authentication:", error);
      setIsAuthenticated(false);
      // Hide BrowserView on error
      hideBrowserView();
    }
  };

  const handleLoginSuccess = () => {
    checkAuthentication();
    // Fetch settings after successful login
    console.log("Fetch settings after successful");
    refreshSettings();
    // Reset tabs and webview steps after login
    setSteps([]);
    setUrl("");
    setTabs([]);
    setActiveTabId(undefined);
    hideBrowserView();
  };

  const startEngineAfterLogin = async () => {
    try {
      setEngineLoading(true);

      const session = await getSession();
      const res = await (globalThis as any).electron.toggleEngine({
        action: "start",
        token: session?.token ? session.token.trim() : "",
      });
      if (res.success) {
        setEngineOn(res.running);
      } else {
        console.warn("Engine auto-start failed:", res.error);
      }
    } catch (error) {
      console.error("Failed to start engine after login:", error);
    } finally {
      setEngineLoading(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;

    try {
      setLoggingOut(true);
      const session = await getSession();

      // Stop engines before logout
      if (engineOn) {
        const stopResult = await (globalThis as any).electron.toggleEngine({
          action: "stop",
          token: session?.token ? session.token.trim() : "",
        });
        if (stopResult.success) {
          setEngineOn(false);
        } else {
          console.warn(
            "Failed to stop engines during logout:",
            stopResult.error,
          );
        }
      }

      await clearSession();
      setIsAuthenticated(false);
      setUserEmail("");
      setUserToken("");
      // Clear all steps and URL
      setSteps([]);
      setUrl("");
      // Hide BrowserView when logging out
      hideBrowserView();
    } catch (error) {
      console.error("Failed to logout:", error);
    } finally {
      setLoggingOut(false);
    }
  };

  /* Detect Electron */
  useEffect(() => {
    setHasElectron(
      typeof globalThis !== "undefined" &&
      Boolean((globalThis as any).electron),
    );
  }, []);

  /* Electron listeners */
  useEffect(() => {
    const electron = (globalThis as any)?.electron;
    if (!electron?.on) return;

    const onStep = (e: any) => {
      const step = e?.detail ?? e;
      setLeftVisible(true);
      setSteps((prev) => {
        const last = prev[prev.length - 1];
        const sameAction = last?.action === step?.action;
        const sameTarget =
          last?.field?.absoluteXPath &&
          last.field.absoluteXPath === step?.field?.absoluteXPath;
        const closeInTime =
          Math.abs((step?.timestamp || 0) - (last?.timestamp || 0)) < 500;

        if (sameAction && sameTarget && closeInTime) {
          return prev; // drop duplicate burst from recorder
        }

        // Ensure correct sequence number based on actual array position
        const newStep = {
          ...step,
          sequenceNumber: prev.length + 1,
        };
        return [...prev, newStep];
      });
    };

    const onRecordingStarted = () => {
      setSteps([]);
      setRecording(true);
      setPaused(false);
      setLeftVisible(true);
    };

    const onRecordingStopped = () => {
      setRecording(false);
      setPaused(false);
    };

    const onRecordingPaused = () => {
      setRecording(false);
      setPaused(true);
    };

    const onRecordingResumed = () => {
      setRecording(true);
      setPaused(false);
    };

    const onPlayStarted = () => setPlaying(true);
    const onPlayStopped = () => setPlaying(false);
    const onPlatformDetected = (payload: any) => {
      const platform = payload?.platform || "generic";
      const labelMap: Record<string, string> = {
        salesforce: "Salesforce",
        d365: "Dynamics 365",
        generic: "Web App",
      };
      const valueMap: Record<string, string> = {
        salesforce: "SALESFORCE",
        d365: "D365",
        generic: "WEB",
      };

      if (appTypeManual) {
        return;
      }

      setAppType(labelMap[platform] || "Web App");
      setAppTypeValue(valueMap[platform] || "WEB");
      setAppTypeHighlight(true);

      if (appTypeTimerRef.current) {
        window.clearTimeout(appTypeTimerRef.current);
      }
      appTypeTimerRef.current = window.setTimeout(() => {
        setAppTypeHighlight(false);
        appTypeTimerRef.current = null;
      }, 5000);
    };

    electron.on("record-step", onStep);
    electron.on("recording-started", onRecordingStarted);
    electron.on("recording-stopped", onRecordingStopped);
    electron.on("recording-paused", onRecordingPaused);
    electron.on("recording-resumed", onRecordingResumed);
    electron.on("play-started", onPlayStarted);
    electron.on("play-stopped", onPlayStopped);
    electron.on("platform-detected", onPlatformDetected);

    return () => {
      electron.off("record-step", onStep);
      electron.off("recording-started", onRecordingStarted);
      electron.off("recording-stopped", onRecordingStopped);
      electron.off("recording-paused", onRecordingPaused);
      electron.off("recording-resumed", onRecordingResumed);
      electron.off("play-started", onPlayStarted);
      electron.off("play-stopped", onPlayStopped);
      electron.off("platform-detected", onPlatformDetected);
    };
  }, [appTypeManual]);

  useEffect(() => {
    return () => {
      if (appTypeTimerRef.current) {
        window.clearTimeout(appTypeTimerRef.current);
        appTypeTimerRef.current = null;
      }
    };
  }, []);

  /* Track BrowserView load state to drive Go button loader */
  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onLoadState = (payload: any) => {
      const loading = Boolean(payload?.loading);

      if (loading) {
        showBrowserView();   // ✅ Enable only when load really begins
        return;
      }

      setIsNavigating(false);

      if (payload?.status?.startsWith("fail:")) {
        hideBrowserView();   // ❌ Keep disabled on failure
      }
    };

    electron.on("browserview-load-state", onLoadState);
    return () => {
      electron.off("browserview-load-state", onLoadState);
    };
  }, [isNavigating]);

  /* Sync URL from browser navigation */
  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onUrlChanged = (newUrl: string) => {
      setUrl(newUrl);
    };

    electron.on("browser-url-changed", onUrlChanged);
    return () => {
      electron.off("browser-url-changed", onUrlChanged);
    };
  }, []);

  /* Toast when Back/Forward navigation is blocked (no history) */
  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onNavigationBlocked = (payload: any) => {
      addToast(payload?.message || "Navigation not available.", "warning");
    };

    electron.on("navigation-blocked", onNavigationBlocked);
    return () => {
      electron.off("navigation-blocked", onNavigationBlocked);
    };
  }, [addToast]);

  /* Toast when navigation fails (invalid URL, network error, etc.) */
  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onNavigationError = (payload: any) => {
      const message = typeof payload === "string" ? payload : payload?.message || "Navigation failed. Check your network or URL.";
      addToast(message, "error");
      setIsNavigating(false);
      // Keep input for typo correction
    };



    electron.on("navigation-error", onNavigationError);
    return () => {
      electron.off("navigation-error", onNavigationError);
    };
  }, [addToast]);


  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onClearUrlInput = () => {
      setUrl("");
      setWebViewEnabled(false);
    };

    electron.on("clear-url-input", onClearUrlInput);

    return () => {
      electron.off("clear-url-input", onClearUrlInput);
    };
  }, []);

  /* Listen for tab updates from Electron */
  useEffect(() => {
    const electron = (window as any)?.electron;
    if (!electron?.on || !electron?.off) return;

    const onTabsUpdated = (tabsList: Tab[]) => {
      console.log("[App] Tabs updated:", tabsList);
      setTabs(tabsList);
      // Auto-select first tab if none selected yet
      setActiveTabId((prevId) => {
        if (prevId === undefined && tabsList.length > 0) {
          return tabsList[0].id;
        }
        return prevId;
      });
    };

    const onActiveTabChanged = (tabId: number) => {
      console.log("[App] Active tab changed to:", tabId);
      setActiveTabId(tabId);
    };

    electron.on("tabs-updated", onTabsUpdated);
    electron.on("active-tab-changed", onActiveTabChanged);
    return () => {
      electron.off("tabs-updated", onTabsUpdated);
      electron.off("active-tab-changed", onActiveTabChanged);
    };
  }, []); // Empty dependency - only set up once

  const handleTabClick = (tabId: number) => {
    console.log("[App] Tab clicked:", tabId);
    setActiveTabId(tabId);
    (window as any)?.electron?.focusTab?.(tabId);
  };

  const handleTabClose = (tabId: number) => {
    console.log("[App] Tab closed:", tabId);
    (window as any)?.electron?.closeTab?.(tabId);
  };

  /* Fallback timeout so loader does not get stuck (60 second safety net) */
  useEffect(() => {
    if (!isNavigating) return;
    // 60 second fallback timeout in case browserview-load-state event doesn't fire
    // This ensures loader never gets stuck indefinitely
    const t = setTimeout(() => {
      console.warn(
        "[App] Navigation timeout: load-state event did not complete after 60s",
      );
      setIsNavigating(false);
    }, 60000);
    return () => clearTimeout(t);
  }, [isNavigating]);

  /* Cleanup on window close */
  useEffect(() => {
    const handleBeforeUnload = () => {
      // Clear steps and URL before app closes
      setSteps([]);
      setUrl("");
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  /* Hide webview when navigating away from Recorder page */
  useEffect(() => {
    if (currentPage !== "recorder") {
      hideBrowserView();
    }
  }, [currentPage]);

  /* Sync panel width */
  useEffect(() => {
    const electron = (globalThis as any)?.electron;
    if (!hasElectron || !electron?.setLeftPanelVisible) return;

    // Ignore first mount (prevents reset-triggered layout jump)
    if (prevLeftVisible.current === null) {
      prevLeftVisible.current = leftVisible;
      return;
    }

    if (prevLeftVisible.current !== leftVisible) {
      prevLeftVisible.current = leftVisible;
      electron.setLeftPanelVisible(leftVisible, 320);
    }
  }, [leftVisible]);

  const getStatus = async () => {
    try {
      await API_Services.getEngineStatus();
      setEngineOn(true);
    } catch (e) {
      console.error("Failed to get engine status", e);
    }
  };

  useEffect(() => {
    getStatus();
  }, []);

  const handleEngineToggle = async () => {
    if (engineLoading) return;

    setEngineLoading(true);
    const action = engineOn ? "stop" : "start";
    const session = await getSession();

    const res = await (globalThis as any).electron.toggleEngine({
      action,
      token: session?.token,
    });

    if (res.success) {
      setEngineOn(res.running);
    } else {
      addToast(res.error || "Engine failed", "error");
    }

    setEngineLoading(false);
  };

  /* Play */
  const handlePlay = async () => {
    if (playing || steps.length === 0) return;
    setPlaying(true);
    const payload = {
      userActivityList: steps,
      name: new Date().toISOString(),
      aut: "AUT_RAVI",
      autType: appTypeValue || "WEB",
      executionPreferences: {
        stepExecutionDelay: 0.5,
        waitForAjaxToComplete: 20,
        waitForPageLoad: 5,
        maxRetriesToFindElement: 6,
        enableIncognito: incognitoMode,
      },
    };

    try {
      await API_Services.playTestCase(payload);
      setPlaying(false);
      addToast("Playback completed", "success");
    } catch (err) {
      setPlaying(false);
      if (err?.code === "ERR_NETWORK") {
        addToast(
          "Engine currently down. Please ensure it's running and try again.",
          "error",
        );
      } else {
        addToast(
          err?.response?.data?.message || "Publish error. Please try again.",
          "error",
        );
      }
    }
  };

  /* Publish (FIXED) */
  const handlePublish = async () => {
    if (steps.length === 0) {
      addToast("No steps to publish", "warning");
      return;
    }
    hideBrowserView();
    setIsPublishModalOpen(true);
  };

  /* Handle Publish Modal Confirmation */
  /* Step Renderer */
  const getStepIcon = (step: Step) => {
    switch (step.action) {
      case "navigate":
        return "🌐";
      case "click":
        return "🖱️";
      case "input":
        return "⌨️";
      default:
        return "📋";
    }
  };

  const getStepLabel = (step: Step) => {
    switch (step.type) {
      case "navigate":
        return "Navigate";
      case "click":
        return "Click";
      case "input":
        return "Input";
      default:
        return "Action";
    }
  };

  const getStepDetail = (step: Step) => {
    switch (step.action) {
      case "navigate":
        return `URL: ${step.url || ""}`;
      case "click":
        return `Click on ${step?.field?.meaningfulName}`;
      case "input":
        return `Entered ${step?.field?.type === "password" ? "***" : step?.field?.value
          } into ${step?.field?.meaningfulName}`;
      case "submit":
        return `${step?.actionDescription}`;
      default:
        return `${step?.actionDescription}`;
    }
  };

  const renderStep = (step: Step) => {
    const icon = getStepIcon(step);
    const label = getStepLabel(step);
    const detail = getStepDetail(step);
    const showLabel = label !== "Action";

    return (
      <div className="space-y-2 text-left">
        <div className="text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-md px-3 py-2 leading-relaxed max-h-28 overflow-hidden">
          <span className="text-lg leading-none">{icon}</span> {detail}
        </div>
      </div>
    );
  };

  // Show loading state while checking authentication
  if (isAuthenticated === null) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-100">
        <div className="text-gray-600">Loading...</div>
      </div>
    );
  }

  // Show login screen if not authenticated
  if (!isAuthenticated) {
    return (
      <Login
        onLoginSuccess={handleLoginSuccess}
        onEngineStart={startEngineAfterLogin}
      />
    );
  }

  return (
    <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Header */}
      <Header
        userEmail={userEmail}
        loggingOut={loggingOut}
        onLogout={handleLogout}
        onMenuClick={() => setSidebarOpen(true)}
        showRecorderControls={currentPage === "recorder"}
        url={url}
        onChangeUrl={setUrl}
        isNavigating={isNavigating}
        onGo={() => {
          if (!url || !hasElectron) return;

          // ── STAGE 1 – SYNTAX VALIDATION (before state change or IPC) ──
          let candidateUrl = url.trim();
          if (!candidateUrl) return;

          // Auto-prepend protocol if missing
          if (!/^https?:\/\//i.test(candidateUrl)) {
            candidateUrl = "https://" + candidateUrl;
          }

          // Validate syntax only via standard URL constructor
          try {
            const parsed = new URL(candidateUrl);
            if (!["http:", "https:"].includes(parsed.protocol)) {
              throw new Error("Only HTTP and HTTPS are supported.");
            }
          } catch (e: any) {
            addToast(
              e.message?.includes("URL") ? "Invalid URL format." : e.message || "Invalid URL. Please check your spelling.",
              "error",
            );
            return; // ← STOP: No BrowserView, no IPC
          }
          // ── END STAGE 1 ──

          setIsNavigating(true);
          setAppType("Detecting...");
          setAppTypeValue(null);
          setAppTypeHighlight(false);
          setAppTypeManual(false);
          // Stop recording if active
          if (recording) {
            (window as any)?.electron?.stopRecording?.();
            setRecording(false);
            setPaused(false);
          }

          // Reset steps, tabs, active tab and selection on Go
          setSteps([]);
          setTabs([]);
          setActiveTabId(undefined);

          // Hide browserview and close non-main tabs
          hideBrowserView();
          tabs.forEach((tab) => {
            if (!tab.isMain) {
              (window as any)?.electron?.closeTab?.(tab.id);
            }
          });

          // 🚫 DO NOT show browser view here
          (globalThis as any)?.electron?.navigate?.(candidateUrl);

          // 200ms allows cleanup and ensures smooth transition
        }}
        engineOn={engineOn}
        engineLoading={engineLoading}
        onEngineToggle={handleEngineToggle}
        incognitoMode={incognitoMode}
        onIncognitoToggle={handleIncognitoToggle}
        projectName="Agent Training Studio"
        recordingStatus={recording ? "recording" : paused ? "paused" : "idle"}
        appType={appType}
        appTypeHighlight={appTypeHighlight}
        onAppTypeSelect={(value, label) => {
          setAppType(label);
          setAppTypeValue(value);
          setAppTypeManual(true);
          setAppTypeHighlight(false);
        }}
        isDarkMode={isDarkMode}
        onThemeToggle={handleThemeToggle}
        showWebview={showWebview}
        onWebviewToggle={handleWebviewToggle}
        onHelpClick={() => {
          addToast("Help & documentation will be available soon.", "info");
        }}
      />

      {/* Tabs Bar - only show when recorder is active and multiple tabs exist */}
      {currentPage === "recorder" && (
        <Tabs
          tabs={tabs}
          activeTabId={activeTabId}
          onTabClick={handleTabClick}
          onTabClose={handleTabClose}
        />
      )}

      {/* Sidebar */}
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        userEmail={userEmail}
        loggingOut={loggingOut}
        onLogout={handleLogout}
      />

      {/* Publish Modal */}
      <PublishModal
        isOpen={isPublishModalOpen}
        onClose={() => {
          setIsPublishModalOpen(false);
          showBrowserView();
        }}
        onSuccess={() => {
          setIsPublishModalOpen(false);
          showBrowserView();
          // Reset all state after successful publish
          setSteps([]);
          setUrl("");
          setTabs([]);
          setActiveTabId(undefined);
          setRecording(false);
          setPaused(false);
          setAppType(null);
          setAppTypeValue(null);
          // Hide the browser view to show the welcome screen
          hideBrowserView();
        }}
        token={userToken}
        steps={steps}
        appType={appTypeValue}
      />

      {/* Page Content */}
      <div
        className={`flex-1 ${currentPage === "recorder" ? "overflow-hidden" : "overflow-auto"
          }`}
      >
        {currentPage === "recorder" ? (
          <RecorderPage
            url={url}
            setUrl={setUrl}
            recording={recording}
            paused={paused}
            playing={playing}
            steps={steps}
            leftVisible={leftVisible}
            setLeftVisible={setLeftVisible}
            setSteps={setSteps}
            hasElectron={hasElectron}
            isNavigating={isNavigating}
            browserViewVisible={browserViewVisible}
            handlePlay={handlePlay}
            handlePublish={handlePublish}
            renderStep={renderStep}
            hideBrowserView={hideBrowserView}
            userEmail={userEmail}
            setTabs={setTabs}
            setActiveTabId={setActiveTabId}
          />
        ) : (
          <SettingsPage
            engineOn={engineOn}
            engineLoading={engineLoading}
            handleEngineToggle={handleEngineToggle}
            incognitoMode={incognitoMode}
            setIncognitoMode={setIncognitoMode}
            setEngineLoading={setEngineLoading}
            onNavigate={setCurrentPage}
          />
        )}
      </div>
    </div>
  );
}

// Wrap AppContent with ErrorBoundary for crash protection
export default function App() {
  return (
    <ErrorBoundary>
      <APIProvider>
        <SettingsProvider>
          <ToastProvider>
            <AppContent />
          </ToastProvider>
        </SettingsProvider>
      </APIProvider>
    </ErrorBoundary>
  );
}
