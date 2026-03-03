const {
  app,
  BrowserWindow,
  BrowserView,
  ipcMain,
  safeStorage,
  Menu,
  dialog,   // ✅ ADD THIS
} = require("electron");
const path = require("path");

// Remove default menu bar (File, Edit, Window, Help)
Menu.setApplicationMenu(null);
const fs = require("fs");
const fsPromises = require("fs").promises;
const os = require("os");
const { normalizeSteps, buildContext } = require("./recorder/normalizeSteps");
const { replaySteps } = require("./recorder/replaySteps");
const { spawn, exec } = require("child_process");

// use separated logger module
const { initLogger } = require("./logger");
const { L, morganStream, LOG_FILE, LOG_DIR } = initLogger(app);

// Modularized helpers
const {
  initializeEngineDefaults,
  registerEnginePropertyHandlers,
} = require("./modules/engineDefaults");
const {
  initializeDefaultSettings,
  registerSettingsHandlers,
} = require("./modules/settingsManager");

// ============= GLOBAL VARIABLES =============
let mainWindow;
let view; // Current active BrowserView
const tabViews = new Map(); // Map<tabId, BrowserView> for per-tab view persistence
let steps = [];
let isPlaying = false;
let cancelPlay = false;
let lastSavedRecordingPath = null;

// Tab/Window tracking for multi-tab recording
let tabCounter = 0;
const browserTabs = new Map(); // Map<windowId, {id, title, url, webContentsId}>
let currentViewingTabId = 0; // Track which tab's content is being displayed in main view
const tabsLoadingUrls = new Map(); // Map<tabId, expectedBaseUrl> for tabs currently loading
let isCreatingNewTab = false; // Flag to prevent main tab URL update during popup to tab conversion
let newTabBeingLoadedId = -1; // Track which tab ID is currently being loaded via setWindowOpenHandler

let javaProcess = null;
let pythonProcess = null;
let boundsUpdateTimer = null; // Timer for debounced bounds updates

// Default ports and server URL; will be overridden by environment variables if present
let currentSapPort = Number(process.env.ATS_SAP_PORT) || 8000;
let currentJavaPort = Number(process.env.ATS_JAVA_PORT) || 8088;

// Initialize engine defaults and refresh port tracking from env
initializeEngineDefaults();
currentSapPort =
  Number(process.env.ATS_SAP_PORT || process.env.SAP_PORT) || currentSapPort;
currentJavaPort =
  Number(process.env.ATS_JAVA_PORT || process.env.LOWCODE_PORT) ||
  currentJavaPort;

// Application state
const appState = {
  leftPanelVisible: true,
  leftPanelWidth: 320,
  showBrowserView: false, // Start hidden until user is authenticated
  showTabs: false, // Track if tabs bar should be shown
  incognitoMode: false, // Enable/disable incognito/private mode for BrowserView
  // Popups/new tabs are always allowed; recorder injection handled globally
};

const tabState = {
  currentViewingTabId: 0,
};

// ============= LOCAL WRAPPER FUNCTIONS =============
// These wrap the imported module functions with access to module-level variables

/**
 * Local wrapper for findTabById that has access to browserTabs
 */
function findTabByIdLocal(tabId) {
  return findTabById(tabId, browserTabs);
}

/**
 * Local wrapper for findTabByWebContentsId that has access to browserTabs
 */
function findTabByWebContentsIdLocal(webContentsId) {
  return findTabByWebContentsId(webContentsId, browserTabs);
}

/**
 * Local wrapper for sendTabsToRenderer that has access to module variables
 */
function sendTabsToRendererLocal() {
  sendTabsToRenderer(mainWindow, browserTabs, appState, refreshBounds, {
    info: L.info,
    warn: L.warn,
  });
}

// ============= UTILITY IMPORTS =============

// Import utility modules
const { resolveAppIconPath, resolveEnginePaths } = require("./utils/pathUtils");
const {
  checkHttp,
  waitForHealth,
  checkPortOpen,
  waitForJavaReady,
  waitForSapReady,
  waitForPortClose,
} = require("./utils/healthCheck");
const {
  killProcessTree,
  killPort,
  killPortUntilClosed,
  killImage,
} = require("./utils/processUtils");
const { isWritable, ensureWritableEngineDir } = require("./utils/engineUtils");
const {
  sleep,
  waitForLoad,
  saveRecording,
  playSteps: playStepsUtil,
} = require("./utils/playbackUtils");
const {
  createWindow: createMainWindow,
  updateViewBounds,
  createRecorderView,
  TOPBAR_HEIGHT,
} = require("./utils/windowUtils");

// Import tab management module
const {
  createTabStep,
  findTabByWebContentsId,
  findTabById,
  sendTabsToRenderer,
  registerTabHandlers,
} = require("./modules/tabManager");

// add isDev so startURL can use it
const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;
const recordingsDir = path.join(__dirname, "../recordings");

// Ensure possible production index.html locations are defined
const possibleIndexPaths = [
  path.join(__dirname, "../dist/index.html"),
  path.join(
    app.getAppPath ? app.getAppPath() : __dirname,
    "dist",
    "index.html",
  ),
  path.join(
    process.resourcesPath || "",
    "app.asar.unpacked",
    "dist/index.html",
  ),
  path.join(process.resourcesPath || "", "dist/index.html"),
];

const prodIndex = possibleIndexPaths.find((p) => fs.existsSync(p));

if (!prodIndex) {
  L.error("❌ No production index.html found. Checked:", possibleIndexPaths);
} else {
  L.info("✅ Using production index:", prodIndex);
}

const startURL = isDev
  ? "http://localhost:5173"
  : `file://${prodIndex || path.join(__dirname, "../dist/index.html")}`;

// ============= TAB MANAGEMENT UTILITIES =============

/**
 * Extract base URL (protocol + host + path, without query or hash)
 * @param {string} urlString - Full URL to parse
 * @returns {string} Base URL
 */
function getBaseUrl(urlString) {
  try {
    const urlObj = new URL(urlString);
    return `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
  } catch (e) {
    // Fallback for malformed URLs
    return (urlString || "").split("#")[0].split("?")[0];
  }
}

/**
 * Prepare a tab for loading by setting loading flags and base URL tracking
 * @param {number} tabId - Tab ID being loaded
 * @param {string} url - URL to be loaded
 */
function prepareTabForLoading(tabId, url) {
  isCreatingNewTab = true;
  newTabBeingLoadedId = tabId;
  const baseUrl = getBaseUrl(url);
  tabsLoadingUrls.set(tabId, baseUrl);
  L.debug(`Preparing tab ${tabId} for loading: ${url}`);
  return baseUrl;
}

/**
 * Swap the active BrowserView for a tab
 * Creates a new view for the tab if it doesn't exist yet
 * @param {number} tabId - Tab ID to activate
 * @returns {BrowserView} Active view for the tab
 */
function switchToTab(tabId) {
  // Get or create view for this tab
  if (!tabViews.has(tabId)) {
    const newView = createRecorderView(appState, {
      info: L.info,
      warn: L.warn,
    });
    attachWindowOpenHandler(newView);
    wireViewEvents(newView, tabId, detectPlatformAndNotify);
    tabViews.set(tabId, newView);
    L.info(`Created new BrowserView for tab ${tabId}`);
  }

  const newActiveView = tabViews.get(tabId);

  // If switching to a different tab, remove the old view from the window
  if (view && view !== newActiveView) {
    try {
      mainWindow.removeBrowserView(view);
      L.info(
        `Removed BrowserView for previous tab (tab ${currentViewingTabId})`,
      );
    } catch (e) {
      L.warn("Failed to remove previous BrowserView:", e);
    }
  }

  // Set the new view as active
  view = newActiveView;
  if (mainWindow && appState.showBrowserView) {
    try {
      mainWindow.setBrowserView(view);
      refreshBounds("switchToTab");
      L.info(`Switched BrowserView to tab ${tabId}`);
    } catch (e) {
      L.warn("Failed to set new BrowserView:", e);
    }
  }

  return view;
}

function broadcastToTabViews(channel) {
  for (const tabView of tabViews.values()) {
    if (!tabView?.webContents) continue;
    try {
      tabView.webContents.send(channel);
    } catch (e) {
      L.warn(`Failed to send ${channel} to tab view`, e);
    }
  }
}

/**
 * Wire up event handlers for a specific BrowserView
 * @param {BrowserView} tabView - The BrowserView to wire
 * @param {number} tabId - The tab ID
 * @param {Function} detectPlatformAndNotify - Platform detection callback
 */
function wireViewEvents(tabView, tabId, detectPlatformAndNotify) {
  if (!tabView || !tabView.webContents) {
    L.warn(`Cannot wire view events: view is null or invalid for tab ${tabId}`);
    return;
  }

  // Handlers for this view
  const titleHandler = (_evt, title) => {
    const currentTab = findTabByIdLocal(currentViewingTabId);
    if (currentTab) {
      currentTab.title = title;
      sendTabsToRendererLocal();
    }
  };

  const navHandler = (_evt, url) => {
    const currentTab = findTabByIdLocal(currentViewingTabId);
    if (!currentTab) return;

    if (isCreatingNewTab) {
      return;
    }

    // Only update the currently viewed tab
    if (currentViewingTabId !== currentViewingTabId) return;

    currentTab.url = url;
    sendTabsToRendererLocal();
  };

  const inPageNavHandler = (event, url) => {
    try {
      if (isCreatingNewTab) {
        return;
      }

      mainWindow?.webContents?.send("browser-url-changed", url);

      const currentTab = findTabByIdLocal(currentViewingTabId);
      if (currentTab) {
        currentTab.url = url;
        sendTabsToRendererLocal();
      }
      detectPlatformAndNotify("did-navigate-in-page");
    } catch (e) {
      L.warn("Failed to send URL update", e);
    }
  };

  const loadStartHandler = () => {
    try {
      mainWindow?.webContents?.send("browserview-load-state", {
        loading: true,
        status: null,
      });
    } catch { }
  };

  const loadFinishHandler = () => {
    try {
      mainWindow?.webContents?.send("browserview-load-state", {
        loading: false,
        status: "success",
      });
    } catch { }

    detectPlatformAndNotify("did-finish-load");

    if (isCreatingNewTab && newTabBeingLoadedId >= 0) {
      L.info(
        `Page finished loading for tab ${newTabBeingLoadedId}, clearing isCreatingNewTab flag`,
      );
      isCreatingNewTab = false;
      newTabBeingLoadedId = -1;
    }

    if (isRecording) {
      try {
        tabView.webContents.send("start-recording");
      } catch (e) {
        L.warn("Failed to restart recording after navigation", e);
      }
    }
  };

  function getFriendlyErrorMessage(code, desc) {
    switch (code) {
      case -105: // ERR_NAME_NOT_RESOLVED
        return {
          title: "Domain Not Found",
          message: "The domain name could not be resolved.",
          detail:
            "Please check the URL spelling or your internet connection.",
        };

      case -102: // ERR_CONNECTION_REFUSED
        return {
          title: "Connection Refused",
          message: "The server refused the connection.",
          detail:
            "The website may be down or not accepting requests.",
        };

      case -118: // ERR_CONNECTION_TIMED_OUT
        return {
          title: "Connection Timed Out",
          message: "The server took too long to respond.",
          detail:
            "Please check your internet connection or try again later.",
        };

      case -200: // ERR_CERT_COMMON_NAME_INVALID
        return {
          title: "Secure Connection Failed",
          message:
            "The website’s security certificate is invalid or does not match the domain.",
          detail:
            "This may indicate a security issue. Please verify the website address.",
        };

      default:
        return {
          title: "Navigation Error",
          message: "Unable to load the requested page.",
          detail:
            desc || "The website may be unavailable or the address is incorrect.",
        };
    }
  }


  const loadFailHandler = async (_e, code, desc) => {
    try {
      if (code === -3) return;

      try {
        mainWindow?.webContents?.send("browserview-load-state", {
          loading: false,
          status: `fail:${code}`,
        });
      } catch { }

      try {
        const errorInfo = getFriendlyErrorMessage(code, desc);
        mainWindow?.webContents?.send("navigation-error", {
          code,
          message: errorInfo.message,
          detail: errorInfo.detail,
        });
      } catch { }

      // appState.showBrowserView = false;

      // refreshBounds();

      mainWindow?.webContents?.send("clear-url-input");

      const errorInfo = getFriendlyErrorMessage(code, desc);

      await dialog.showMessageBox(mainWindow, {
        type: "error",
        title: errorInfo.title,
        message: errorInfo.message,
        detail: errorInfo.detail,
        buttons: ["OK"],
      });

    } catch (err) {
      console.error("loadFailHandler error:", err);
    }
  };

  tabView.webContents.on("page-title-updated", titleHandler);
  tabView.webContents.on("did-navigate", navHandler);
  tabView.webContents.on("did-navigate-in-page", inPageNavHandler);
  tabView.webContents.on("did-start-loading", loadStartHandler);
  tabView.webContents.on("did-finish-load", loadFinishHandler);
  tabView.webContents.on("did-fail-load", loadFailHandler);

  L.debug(`Wired event handlers for tab ${tabId}`);
}

function attachWindowOpenHandler(tabView) {
  try {
    if (!tabView?.webContents?.setWindowOpenHandler) return;
    if (tabView.webContents.__atsWindowOpenHandlerAttached) return;

    tabView.webContents.__atsWindowOpenHandlerAttached = true;

    tabView.webContents.setWindowOpenHandler((details) => {
      const targetUrl = details.url || "";

      L.info(`Window open requested: ${targetUrl}`);

      try {
        const currentUrl = tabView.webContents.getURL() || "";

        const currentHost = new URL(currentUrl).host;
        const targetHost = new URL(targetUrl).host;

        // ✅ SAME DOMAIN → Load in SAME TAB
        if (currentHost === targetHost) {
          L.info("Same-domain navigation detected. Loading in same tab.");

          tabView.webContents.loadURL(targetUrl).catch((e) => {
            L.warn("Failed same-tab load:", e);
          });

          return { action: "deny" };
        }
      } catch (e) {
        L.warn("Host comparison failed, treating as external tab.", e);
      }

      // 🚀 DIFFERENT DOMAIN → Create new tab
      const tabId = tabCounter++;

      L.info(`Creating new external tab ${tabId}: ${targetUrl}`);

      browserTabs.set(tabId, {
        id: tabId,
        title: "New Tab",
        url: targetUrl,
        webContentsId: -1,
        isMain: false,
      });

      sendTabsToRendererLocal();

      // Record tab step if recording
      if (isRecording) {
        const tabStep = createTabStep(
          "open tab",
          tabId,
          targetUrl,
          "New Tab",
          `${tabId}>{{${targetUrl}}}`,
          `Open new tab: ${targetUrl}`,
          steps,
        );

        steps.push(tabStep);

        if (mainWindow?.webContents) {
          mainWindow.webContents.send("record-step", tabStep);
        }
      }

      currentViewingTabId = tabId;
      tabState.currentViewingTabId = tabId;

      const activeView = switchToTab(tabId);

      if (mainWindow?.webContents) {
        mainWindow.webContents.send("active-tab-changed", tabId);
      }

      if (activeView?.webContents && targetUrl) {
        prepareTabForLoading(tabId, targetUrl);
        activeView.webContents.loadURL(targetUrl).catch((e) => {
          L.warn(`Failed to load URL in new tab ${tabId}:`, e);
        });
      }

      return { action: "deny" };
    });
  } catch (e) {
    L.warn("Failed to set window open handling for multi-tab", e);
  }
}

/**
 * Platform detection and notification
 */
const detectPlatformAndNotify = async (source) => {
  if (!view?.webContents || !mainWindow?.webContents) return;
  try {
    const platform = await view.webContents.executeJavaScript(
      `(() => {
        const host = (location.hostname || '').toLowerCase();
        const isSalesforceHost =
          host.endsWith('.salesforce.com') ||
          host.endsWith('.lightning.force.com') ||
          host.endsWith('.my.salesforce.com');
        const isD365Host =
          host.endsWith('.crm.dynamics.com') ||
          host.endsWith('.dynamics.com') ||
          host.endsWith('.powerplatform.com');
        const hasSalesforceDom =
          !!document.querySelector('[data-aura-class],[data-aura-rendered-by],[data-sfdc]') ||
          !!document.querySelector("script[src*='lightning'],script[src*='aura']");
        const hasD365Dom =
          typeof window.Xrm !== 'undefined' ||
          !!document.querySelector('[data-automation-id],[data-id]');
        if (isSalesforceHost || hasSalesforceDom) return 'salesforce';
        if (isD365Host || hasD365Dom) return 'generic';
        return 'generic';
      })()`,
      true,
    );

    const currentUrl = view.webContents.getURL() || "";
    let host = "";
    try {
      host = new URL(currentUrl).hostname || "";
    } catch { }
    mainWindow.webContents.send("platform-detected", {
      platform: platform || "generic",
      url: currentUrl,
      host,
      source: source || "unknown",
    });
  } catch (e) {
    const currentUrl = view?.webContents?.getURL?.() || "";
    let host = "";
    try {
      host = new URL(currentUrl).hostname || "";
    } catch { }
    mainWindow.webContents.send("platform-detected", {
      platform: "generic",
      url: currentUrl,
      host,
      source: source || "error",
    });
  }
};

const scheduleBoundsUpdate = () => {
  if (boundsUpdateTimer) {
    clearTimeout(boundsUpdateTimer);
  }

  // Debounce bounds updates - single update after 100ms
  boundsUpdateTimer = setTimeout(() => {
    // refreshBounds();
    boundsUpdateTimer = null;
  }, 100);
};

// Create a wrapper for updateViewBounds that applies current state and logger
const refreshBounds = () => {
  try {
    if (mainWindow && view) {
      updateViewBounds(mainWindow, view, appState, {
        info: L.info,
        warn: L.warn,
      });
    }
  } catch (e) {
    L.warn("refreshBounds failed:", e);
  }
};

function createWindow() {
  const { mainWindow: mw, view: v } = createMainWindow(startURL, appState, {
    info: L.info,
    warn: L.warn,
  });
  mainWindow = mw;
  view = v;

  // Register main BrowserView as tab 0
  const mainTabId = tabCounter++;
  currentViewingTabId = mainTabId; // Explicitly set main tab as the initially viewed tab
  tabState.currentViewingTabId = mainTabId;

  // Store the main tab's view in tabViews map for later switching
  tabViews.set(mainTabId, view);

  browserTabs.set(mainTabId, {
    id: mainTabId,
    title: "Main Tab",
    url: "",
    webContentsId: view.webContents.id,
    isMain: true,
  });

  // Send tabs immediately (in case window is already loaded)
  // and also when main window finishes loading (in case it's not ready yet)
  sendTabsToRendererLocal();
  mainWindow.webContents.once("did-finish-load", () => {
    L.info("Main window loaded, sending tabs again");
    sendTabsToRendererLocal();
  });

  // Handle popup/target="_blank" links - convert to tabs instead of opening popups
  attachWindowOpenHandler(view);

  // We're blocking popups with action: "deny", so web-contents-created won't be called for tabs
  // This is kept in case it's needed in the future for other window types
  app.on("web-contents-created", (_evt, contents) => {
    try {
      const type = contents.getType?.();
      L.info(`web-contents-created: type=${type}, id=${contents.id}`);
      if (type !== "window") return;

      if (isRecording) {
        contents.once("did-finish-load", () => {
          try {
            contents.send("start-recording");
          } catch (e) {
            L.warn("Failed to start recording in new window", e);
          }
        });
      }
    } catch (e) {
      L.warn("web-contents-created handler failed", e);
    }
  });

  // Wire up event handlers for the main tab view
  wireViewEvents(view, 0, detectPlatformAndNotify);

  // Register tab management IPC handlers (tabState was created earlier in this function)
  registerTabHandlers(
    browserTabs,
    tabState,
    recordingState,
    steps,
    mainWindow,
    view,
    prepareTabForLoading,
    sendTabsToRenderer,
    appState,
    refreshBounds,
    { info: L.info, warn: L.warn },
    switchToTab,
  );
}

ipcMain.handle("engine-status", async () => {
  const [sapUp, javaUp] = await Promise.all([
    waitForSapReady(currentSapPort, 2, 200),
    waitForJavaReady(currentJavaPort, 2, 200),
  ]);

  return {
    sap: sapUp,
    java: javaUp,
    running: sapUp && javaUp,
  };
});

let engineState = "stopped";

ipcMain.handle("engine-toggle", async (_, data) => {
  const action = data.action;
  // Sanitize token: trim whitespace and validate it's not empty
  const RECORDER_TOKEN = (data.token || "").trim();

  if (!RECORDER_TOKEN && action === "start") {
    L.warn("WARNING: No recorder token provided for engine start");
  }

  console.log("ENGINE TOGGLE:", action);

  try {
    if (action === "start") {
      if (engineState === "starting" || engineState === "running") {
        return {
          success: true,
          running: engineState === "running",
          sap: await waitForSapReady(currentSapPort, 2, 200),
          java: await waitForJavaReady(currentJavaPort, 2, 200),
        };
      }

      engineState = "starting";
      console.log("ENGINE STATE → STARTING");

      try {
        // ---- Resolve engine resources (works for dev + packaged) ----
        let {
          engineDir,
          engineExe,
          javaJar,
          engineDirCandidates,
          engineExeCandidates,
          javaJarCandidates,
        } = resolveEnginePaths();

        const writablePaths = ensureWritableEngineDir(engineDir);
        engineDir = writablePaths.engineDir || engineDir;
        engineExe = writablePaths.engineExe || engineExe;
        javaJar = writablePaths.javaJar || javaJar;
        const logsDir = writablePaths.logsDir;

        L.info("Engine path resolution:", {
          engineDir,
          engineExe,
          javaJar,
        });

        const isMac = os.platform() === "darwin";

        // On Windows, check for SAP engine .exe
        if (!isMac && !engineExe) {
          const msg = `kitap-sap-engine.exe not found. Checked: ${engineExeCandidates.join(
            " | ",
          )}`;
          L.error(msg);
          throw new Error(msg);
        }

        // On all platforms, check for Java JAR (critical)
        if (!javaJar) {
          const msg = `Java JAR not found. Checked: ${javaJarCandidates.join(
            " | ",
          )}`;
          L.error(msg);
          throw new Error(msg);
        }

        // Verify JAR file exists
        if (!fs.existsSync(javaJar)) {
          const msg = `Java JAR does not exist at path: ${javaJar}`;
          L.error(msg);
          throw new Error(msg);
        }

        // ---- Load ports from environment variables ----
        const envSapPort = Number(process.env.ATS_SAP_PORT);
        const envJavaPort = Number(process.env.ATS_JAVA_PORT);
        if (!Number.isNaN(envSapPort) && envSapPort > 0)
          currentSapPort = envSapPort;
        if (!Number.isNaN(envJavaPort) && envJavaPort > 0)
          currentJavaPort = envJavaPort;
        L.info("Engine ports:", {
          sapPort: currentSapPort,
          javaPort: currentJavaPort,
        });

        // ---- START SAP (Python) FIRST ----
        let sapUp = false;

        // Skip SAP engine on macOS (Windows-only executable)
        if (isMac) {
          L.info(
            "Skipping SAP engine start on macOS (SAP engine is Windows-only)",
          );
        } else {
          L.info("Attempting to spawn kitap-sap-engine.exe from:", engineExe);

          if (!fs.existsSync(engineExe)) {
            const msg = `Engine executable does not exist at path: ${engineExe}`;
            L.error(msg);
            throw new Error(msg);
          }

          // Ensure SAP port is free before starting
          const sapPortOpenBefore = await checkPortOpen(currentSapPort);
          if (sapPortOpenBefore) {
            L.warn(
              `Port ${currentSapPort} appears to be in use; attempting to free it.`,
            );
            await killPortUntilClosed(currentSapPort, 6, 500);
          }

          const pythonEnv = Object.assign({}, process.env);
          if (logsDir) {
            pythonEnv.LOG_DIR = logsDir;
          }

          pythonProcess = spawn(engineExe, [], {
            cwd: engineDir,
            detached: false,
            stdio: ["ignore", "pipe", "pipe"],
            shell: false, // absolute .exe path works without shell
            env: pythonEnv,
          });

          pythonProcess.on("error", (err) => {
            L.error("Failed to spawn kitap-sap-engine.exe:", err.message);
            engineState = "stopped";
          });

          L.info("Started kitap-sap-engine.exe", {
            pid: pythonProcess.pid,
            cwd: engineDir,
          });

          if (pythonProcess.stdout) {
            pythonProcess.stdout.on("data", (d) => {
              try {
                L.info("[SAP] " + d.toString());
              } catch { }
            });
          }
          if (pythonProcess.stderr) {
            pythonProcess.stderr.on("data", (d) => {
              try {
                L.warn("[SAP ERROR] " + d.toString());
              } catch { }
            });
          }

          // Prefer robust readiness: try multiple URLs, then fall back to raw port check
          sapUp = await waitForSapReady(currentSapPort, 60, 1000);
          if (!sapUp) {
            const portOpen8000 = await checkPortOpen(
              currentSapPort,
              "127.0.0.1",
              1000,
            );
            if (portOpen8000) {
              L.warn(
                `SAP HTTP readiness failed but TCP port ${currentSapPort} is open; proceeding.`,
              );
              sapUp = true;
            } else {
              throw new Error(
                `SAP (Python) engine failed to bind port ${currentSapPort}`,
              );
            }
          }
        }

        // ---- START JAVA ENGINE ----
        L.info("Starting Java:", javaJar);

        // Determine Java executable path
        let javaExePath = "java";

        if (!isMac) {
          // On Windows, try to use bundled JRE
          const bundledJavaExe = path.join(engineDir, "jre", "bin", "java.exe");
          if (fs.existsSync(bundledJavaExe)) {
            javaExePath = bundledJavaExe;
            L.info("Using bundled JRE:", javaExePath);
          } else {
            L.warn("Bundled JRE not found, using system Java");
          }
        } else {
          // On macOS, find Java executable
          L.info("Looking for Java on macOS...");

          // Try common Java locations
          const javaLocations = [
            "/usr/bin/java",
            "/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home/bin/java",
            "/Library/Java/JavaVirtualMachines/jdk-11.jdk/Contents/Home/bin/java",
            "/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home/bin/java",
          ];

          // Try to find java using /usr/libexec/java_home
          try {
            const javaHomeResult = require("child_process")
              .execSync("/usr/libexec/java_home 2>/dev/null", {
                encoding: "utf8",
                timeout: 5000,
              })
              .trim();

            if (javaHomeResult) {
              const javaFromHome = path.join(javaHomeResult, "bin", "java");
              if (fs.existsSync(javaFromHome)) {
                javaExePath = javaFromHome;
                L.info("Found Java via java_home:", javaExePath);
              }
            }
          } catch (e) {
            L.warn("java_home lookup failed:", e.message);
          }

          // If java_home didn't work, check common locations
          if (javaExePath === "java") {
            for (const location of javaLocations) {
              if (fs.existsSync(location)) {
                javaExePath = location;
                L.info("Found Java at:", javaExePath);
                break;
              }
            }
          }

          if (javaExePath === "java") {
            L.warn(
              "Using 'java' command from PATH (may not work in packaged app)",
            );
          }
        }

        L.info("Java executable path:", javaExePath);
        L.info("JAR path:", javaJar);
        L.info("Working directory:", path.dirname(javaJar));

        // Prepare Java system properties from environment
        // CRITICAL: Sanitize token - remove ALL whitespace including hidden newlines/carriage returns
        let sanitizedToken = RECORDER_TOKEN;

        const javaArgs = [
          `-Dserver.port=${currentJavaPort}`,
          `-Dkitap.server.base.url=${process.env.KITAP_SERVER_BASE_URL}`,
          `-Dlowcode.port=${process.env.LOWCODE_PORT}`,
          `-Dsap.port=${process.env.SAP_PORT}`,
          `-Dsap.desktop.port=${process.env.SAP_DESKTOP_PORT || process.env.SAP_PORT}`,
          `-Dsap.desktop.exe.path=${process.env.SAP_DESKTOP_EXE_PATH}`,
          `-Dsap.desktop.server.name=${process.env.SAP_DESKTOP_SERVER_NAME}`,
          `-Dsap.desktop.user.name=${process.env.SAP_DESKTOP_USER_NAME}`,
          `-Dsap.desktop.password=${process.env.SAP_DESKTOP_PASSWORD}`,
          `-Dcopilot.version=${process.env.COPILOT_VERSION}`,
          `-Dcopilot.exe.path=${process.env.COPILOT_EXE_PATH}`,
          `-Drecorder.token=${sanitizedToken}`,
          "-jar",
          javaJar,
        ];

        L.info("Starting Java with args:", javaArgs);

        // use top-level javaProcess handle for cleanup
        javaProcess = spawn(javaExePath, javaArgs, {
          cwd: path.dirname(javaJar),
          shell: false, // Don't use shell for better reliability
          env: Object.assign({}, process.env, {
            JAVA_HOME: path.dirname(path.dirname(javaExePath)),
            LOWCODE_PORT: process.env.LOWCODE_PORT || String(currentJavaPort),
            KITAP_SERVER_BASE_URL: process.env.KITAP_SERVER_BASE_URL || "",
            RECORDER_TOKEN: sanitizedToken,
            COPILOT_VERSION: process.env.COPILOT_VERSION || "1.4.76",
            SAP_DESKTOP_EXE_PATH: process.env.SAP_DESKTOP_EXE_PATH || "",
            SAP_DESKTOP_PORT:
              process.env.SAP_DESKTOP_PORT || process.env.SAP_PORT || "",
            COPILOT_EXE_PATH: process.env.COPILOT_EXE_PATH || "",
            HEADLESS: process.env.HEADLESS || "false",
            SAP_PORT: process.env.SAP_PORT || "",
          }),
        });

        javaProcess.on("error", (err) => {
          L.error("Failed to spawn Java process:", err.message);
          L.error("Java path attempted:", javaExePath);
          L.error("JAR path:", javaJar);
          engineState = "stopped";
        });

        javaProcess.stdout.on("data", (d) => {
          const output = d.toString();
          console.log("[JAVA]", output);
          L.info("[JAVA]", output);
        });

        javaProcess.stderr.on("data", (d) => {
          const output = d.toString();
          console.error("[JAVA ERROR]", output);
          L.error("[JAVA ERROR]", output);
        });

        javaProcess.on("exit", (code, signal) => {
          const msg = `JAVA EXITED WITH CODE: ${code}, SIGNAL: ${signal}`;
          console.error(msg);
          L.error(msg);
          engineState = "stopped";
        });

        // Prefer robust readiness: try multiple URLs, then fall back to raw port check
        let javaUp = await waitForJavaReady(currentJavaPort, 90, 1000);
        if (!javaUp) {
          const portOpen = await checkPortOpen(
            currentJavaPort,
            "127.0.0.1",
            1000,
          );
          if (portOpen) {
            L.warn(
              `Java HTTP readiness failed but TCP port ${currentJavaPort} is open; proceeding.`,
            );
            javaUp = true;
          } else {
            throw new Error(
              `Java engine failed to bind port ${currentJavaPort}`,
            );
          }
        }

        engineState = "running";
        console.log("ENGINE STATE → RUNNING");

        return {
          success: true,
          running: true,
          sap: sapUp,
          java: true,
        };
      } catch (e) {
        console.error("START FAILED:", e.message);
        engineState = "stopped";

        return {
          success: false,
          running: false,
          sap: await waitForSapReady(currentSapPort, 2, 200),
          java: await waitForJavaReady(currentJavaPort, 2, 200),
          error: e.message,
        };
      }
    }

    if (action === "stop") {
      if (engineState === "stopping" || engineState === "stopped") {
        return { success: true, running: false };
      }

      engineState = "stopping";
      console.log("ENGINE STATE → STOPPING");

      // Log current port status
      const port8000Before = await checkPortOpen(currentSapPort);
      const port8088Before = await checkPortOpen(currentJavaPort);
      L.info("Port status before stop:", {
        port8000: port8000Before,
        port8088: port8088Before,
      });

      // Immediate synchronous kill attempts for both engines
      const killPromises = [];
      const isMac = os.platform() === "darwin";

      if (javaProcess?.pid) {
        L.info("Killing Java JAR process", { pid: javaProcess.pid });
        killPromises.push(
          new Promise((resolve) => {
            const killCmd = isMac
              ? `kill -9 ${javaProcess.pid}`
              : `taskkill /PID ${javaProcess.pid} /F /T`;
            exec(killCmd, (err) => {
              if (err) L.warn("Java PID kill failed:", err.message);
              else L.info("Java process killed by PID");
              resolve();
            });
          }),
        );
      }

      if (pythonProcess?.pid && !isMac) {
        // Only try to kill SAP engine on Windows
        L.info("Killing kitap-sap-engine.exe process", {
          pid: pythonProcess.pid,
        });
        killPromises.push(
          new Promise((resolve) => {
            exec(`taskkill /PID ${pythonProcess.pid} /F /T`, (err) => {
              if (err) L.warn("Python PID kill failed:", err.message);
              else L.info("Python process killed by PID");
              resolve();
            });
          }),
        );
      }

      await Promise.all(killPromises);

      // give processes a moment to flush and shut down
      await new Promise((r) => setTimeout(r, 800));

      // fallback kill by image name (Windows only) - retry multiple times
      if (!isMac) {
        await killImage("java.exe", 5);
        await killImage("javaw.exe", 5);
        await killImage("python.exe", 3);
        await killImage("pythonw.exe", 3);
        await killImage("kitap-sap-engine.exe", 3);
      }

      // wait a bit for processes to fully terminate
      await new Promise((r) => setTimeout(r, 1500));

      await killPortUntilClosed(currentSapPort, 12, 500);
      await killPortUntilClosed(currentJavaPort, 12, 500);

      // verify ports are closed; retry briefly
      const sapClosed = await waitForPortClose(currentSapPort, 20, 250);
      const javaClosed = await waitForPortClose(currentJavaPort, 20, 250);

      // Final port check
      const port8000After = await checkPortOpen(currentSapPort);
      const port8088After = await checkPortOpen(currentJavaPort);

      L.info("Port status after stop:", {
        port8000: port8000After,
        port8088: port8088After,
        sapClosed,
        javaClosed,
      });

      if (!sapClosed || !javaClosed) {
        L.error("⚠️ Ports still open after all kill attempts", {
          port8000Open: port8000After,
          port8088Open: port8088After,
        });
      } else {
        L.info("✅ Both engines stopped successfully - ports closed");
      }

      javaProcess = null;
      pythonProcess = null;

      engineState = "stopped";
      console.log("ENGINE STATE → STOPPED");

      return {
        success: true,
        running: false,
        sap: !port8000After,
        java: !port8088After,
      };
    }
  } catch (e) {
    console.error("ENGINE ERROR:", e);
    return { success: false, error: e.message };
  }
});

ipcMain.handle("get-log-paths", async () => {
  return {
    appLogs: LOG_DIR,
    engineLogs: path.join(app.getPath("userData"), "engine", "logs"),
    userData: app.getPath("userData"),
  };
});

ipcMain.handle("get-app-version", async () => {
  try {
    const packageJsonPath = path.join(__dirname, "..", "package.json");
    const packageJsonContent = await fsPromises.readFile(
      packageJsonPath,
      "utf-8",
    );
    const packageJson = JSON.parse(packageJsonContent);
    return { success: true, version: packageJson.version || "unknown" };
  } catch (error) {
    L.warn("Failed to read app version from package.json:", error);
    return { success: false, version: "unknown" };
  }
});

ipcMain.on("navigate", async (_, url) => {
  if (!url || typeof url !== "string" || url.trim() === "") {
    L.error("Navigate called with invalid URL");
    return;
  }

  try {
    let fullUrl = url.trim();

    // Add protocol if missing
    if (!fullUrl.match(/^https?:\/\//i)) {
      fullUrl = "https://" + fullUrl;
    }

    // Validate and parse URL
    let parsedUrl;
    try {
      parsedUrl = new URL(fullUrl);
    } catch (e) {
      L.error("Invalid URL format:", fullUrl);
      if (mainWindow?.webContents) {
        mainWindow.webContents.send("navigation-error", "Invalid URL format");
      }
      return;
    }

    // Block dangerous protocols - only allow HTTP/HTTPS
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      L.error("Blocked dangerous protocol:", parsedUrl.protocol);
      if (mainWindow?.webContents) {
        mainWindow.webContents.send(
          "navigation-error",
          "Only HTTP/HTTPS protocols are allowed",
        );
      }
      return;
    }

    // Clean up non-main tab views and reset to main tab
    for (const [tabId, tabView] of tabViews.entries()) {
      if (tabId !== 0) {
        // Remove non-main tabs
        if (mainWindow) {
          try {
            mainWindow.removeBrowserView(tabView);
          } catch (e) {
            L.warn(`Failed to remove tabView for tab ${tabId}`, e);
          }
        }
        tabViews.delete(tabId);
        // Also remove from browserTabs
        browserTabs.delete(tabId);
      }
    }
    currentViewingTabId = 0; // Reset to main tab

    // Send updated tabs list (only main tab now)
    sendTabsToRendererLocal();

    // Ensure the BrowserView is attached and on top
    if (mainWindow && view) {
      // Mark BrowserView visible in state to force non-zero bounds
      // appState.showBrowserView = true;
      try {
        //  mainWindow.setBrowserView(view); 
        if (typeof mainWindow.setTopBrowserView === "function") {
          mainWindow.setTopBrowserView(view);
        }
      } catch (attachErr) {
        L.warn("navigate: failed to attach/top BrowserView:", attachErr);
      }
      // refreshBounds();
    }

    // Stop any in-flight navigation to avoid ERR_ABORTED (-3)
    if (view.webContents.isLoading()) {
      try {
        view.webContents.stop();
      } catch (stopErr) {
        L.warn("navigate: stop() failed:", stopErr);
      }
    }

    // Small deferral lets stop() settle in busy cases
    await new Promise((r) => setTimeout(r, 50));

    await view.webContents.loadURL(fullUrl);
    try {
      view.webContents.focus();
    } catch { }

    // Schedule debounced bounds update
    // scheduleBoundsUpdate();

    L.info("Navigated to:", fullUrl);
  } catch (error) {
    L.error("Failed to navigate:", error.message);

    // Show blank page so user doesn't see stale content
    try {
      view.webContents.loadURL("about:blank");
      // Prevent failed entry from showing in history
      view.webContents.clearHistory();
    } catch (error) {
      L.error("Failed to navigate:", error.message);
    }
  }
});

// Helper function to create navigation step
function createNavigationStep(actionDescription, navigationUrl = null) {
  const currentUrl = navigationUrl || view?.webContents?.getURL() || "";
  return {
    sessionId: "",
    sessionName: "",
    aUTName: "",
    published: false,
    isVerifiedText: false,
    isVerifiedValue: false,
    isVerifiedElement: false,
    isExtractText: false,
    isVerifiedImage: false,
    oid: 0,
    sequenceNumber: steps.length + 1,
    action: "navigate",
    actionType: 3,
    field: {
      id: "",
      tagName: "",
      nodeName: "",
      nodeValue: "",
      className: "",
      textContent: "",
      data: currentUrl,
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
      href: currentUrl,
      seLocators: null,
      parentElement: null,
      meaningfulName: null,
      uuid: null,
    },
    screen: {
      url: currentUrl,
      title: "",
      document: "",
    },
    additionalInfo: null,
    actionDescription: actionDescription,
  };
}

// Helper function to record and send navigation step
function recordNavigationStep(
  actionDescription,
  logContext,
  navigationUrl = null,
) {
  if (!isRecording) return;

  const navigationStep = createNavigationStep(actionDescription, navigationUrl);
  steps.push(navigationStep);

  if (mainWindow && mainWindow.webContents) {
    try {
      mainWindow.webContents.send("record-step", navigationStep);
    } catch (e) {
      L.warn(`${logContext}: failed to send navigation step`, e);
    }
  }
}

// Browser navigation controls
ipcMain.on("browser-back", () => {
  if (view?.webContents && view.webContents.canGoBack()) {
    try {
      // Listen for navigation completion to get the correct URL
      const handleNavigation = (_evt, url) => {
        view.webContents.removeListener("did-navigate", handleNavigation);
        if (isRecording) {
          recordNavigationStep("navigate back", "browser-back", url);
        }
      };

      view.webContents.once("did-navigate", handleNavigation);
      view.webContents.goBack();
      L.info("Browser navigated back");
    } catch (error) {
      L.error("Failed to go back:", error.message);
    }
  } else {
    // Notify renderer so it can show a toast
    if (mainWindow?.webContents) {
      mainWindow.webContents.send("navigation-blocked", {
        direction: "back",
        message: "No previous page in history.",
      });
    }
  }
});

ipcMain.on("browser-forward", () => {
  if (view?.webContents && view.webContents.canGoForward()) {
    try {
      // Listen for navigation completion to get the correct URL
      const handleNavigation = (_evt, url) => {
        view.webContents.removeListener("did-navigate", handleNavigation);
        if (isRecording) {
          recordNavigationStep("navigate forward", "browser-forward", url);
        }
      };

      view.webContents.once("did-navigate", handleNavigation);
      view.webContents.goForward();
      L.info("Browser navigated forward");
    } catch (error) {
      L.error("Failed to go forward:", error.message);
    }
  } else {
    // Notify renderer so it can show a toast
    if (mainWindow?.webContents) {
      mainWindow.webContents.send("navigation-blocked", {
        direction: "forward",
        message: "No next page in history.",
      });
    }
  }
});

ipcMain.on("browser-refresh", () => {
  if (view?.webContents) {
    try {
      // Listen for navigation completion to get the correct URL
      const handleNavigation = (_evt, url) => {
        view.webContents.removeListener("did-navigate", handleNavigation);
        if (isRecording) {
          recordNavigationStep("refresh page", "browser-refresh", url);
        }
      };

      view.webContents.once("did-navigate", handleNavigation);
      view.webContents.reload();
      L.info("Browser refreshed");
    } catch (error) {
      L.error("Failed to refresh:", error.message);
    }
  }
});

let isRecording = false;
let recordingLock = false;
const recordingState = { isRecording: false }; // Reference object for recording state

ipcMain.on("start-recording", async (_evt, options) => {
  L.info(
    "[Main] ==================== START RECORDING EVENT RECEIVED ====================",
  );
  steps = [];
  isRecording = true;
  recordingState.isRecording = true;
  L.info("[Main] Recording state set:", { isRecording, viewExists: !!view });

  const currentUrl = view.webContents.getURL();
  L.info("[Main] Current BrowserView URL:", currentUrl);

  if (currentUrl) {
    steps.push({
      type: "navigate",
      url: currentUrl,
    });

    // forward initial navigate step to the UI so the left panel shows it immediately
    if (mainWindow && mainWindow.webContents) {
      try {
        mainWindow.webContents.send("record-step", steps[steps.length - 1]);
      } catch (e) {
        L.warn(
          "start-recording: failed to forward initial step to mainWindow",
          e,
        );
      }
    }
  }

  L.info("[Main] Sending start-recording event to BrowserView webContents");
  broadcastToTabViews("start-recording");
  L.info("[Main] start-recording event sent to BrowserView");

  // inform the main renderer that recording has started
  if (mainWindow && mainWindow.webContents) {
    try {
      mainWindow.webContents.send("recording-started");
      // make sure left panel is visible and view is resized
      // appState.leftPanelVisible = true;
      // refreshBounds();
    } catch (e) {
      L.warn("start-recording: failed to notify mainWindow", e);
    }
  }

  L.info("🔴 Recording started at:", currentUrl);
});

// Pause recording without saving; allow UI to keep current steps
ipcMain.on("pause-recording", async () => {
  isRecording = false;
  recordingState.isRecording = false;
  try {
    broadcastToTabViews("pause-recording");
  } catch { }
  // Also pause any popup windows
  try {
    for (const bw of BrowserWindow.getAllWindows()) {
      if (bw === mainWindow) continue;
      try {
        bw.webContents.send("pause-recording");
      } catch { }
    }
  } catch { }
  if (mainWindow?.webContents) {
    mainWindow.webContents.send("recording-paused");
  }
  L.info("⏸️ Recording paused");
});

// Resume recording from where it was paused
ipcMain.on("resume-recording", async () => {
  isRecording = true;
  recordingState.isRecording = true;
  try {
    broadcastToTabViews("resume-recording");
  } catch { }
  // Also resume any popup windows
  try {
    for (const bw of BrowserWindow.getAllWindows()) {
      if (bw === mainWindow) continue;
      try {
        bw.webContents.send("resume-recording");
      } catch { }
    }
  } catch { }
  if (mainWindow?.webContents) {
    mainWindow.webContents.send("recording-resumed");
  }
  L.info("▶️ Recording resumed");
});

// forward individual recorded steps to the main window so the UI can display them live
ipcMain.on("record-step", async (evt, step) => {
  L.info(`[Main] Received record-step event:`, step.action, {
    isRecording,
    isPlaying,
  });

  // Don't record steps generated by playback (prevents playback from creating new steps and looping)
  if (isPlaying) {
    L.debug("record-step: ignored during playback");
    return;
  }

  // Ignore any incoming steps unless recording is explicitly active
  if (!isRecording) {
    L.debug("record-step: ignored — not recording");
    return;
  }

  // Prevent race conditions with lock
  if (recordingLock) {
    L.debug("record-step: dropped due to concurrent processing");
    return;
  }

  try {
    recordingLock = true;

    // Validate step structure
    if (!step || typeof step !== "object") {
      L.warn("record-step: invalid step structure");
      return;
    }

    // Tag step with windowId/tabId
    const senderWebContentsId = evt.sender.id;
    const tab = findTabByWebContentsIdLocal(senderWebContentsId);
    if (tab) {
      step.windowId = tab.id;
      step.windowTitle = tab.title;
      step.windowUrl = tab.url;
    }

    // Deduplicate using deep comparison with timeout
    const last = steps[steps.length - 1];
    if (last) {
      const isSameAction = last.action === step.action;
      const isSameTarget =
        JSON.stringify(last.field) === JSON.stringify(step.field);
      const timeDiff = Date.now() - (last.timestamp || 0);

      if (isSameAction && isSameTarget && timeDiff < 500) {
        L.debug("record-step: duplicate within 500ms, ignored");
        return;
      }
    }

    // Add timestamp for deduplication
    step.timestamp = Date.now();
    steps.push(step);

    // Ensure left panel is visible while recording
    // appState.leftPanelVisible = true;
    // refreshBounds();

    if (mainWindow?.webContents) {
      try {
        mainWindow.webContents.send("record-step", step);
      } catch (e) {
        L.warn("record-step: failed to forward step to mainWindow", e);
      }
    }

    L.debug("STEP:", step.action, step.field?.tagName);
  } catch (e) {
    L.warn("record-step: error processing step", e);
  } finally {
    recordingLock = false;
  }
});

ipcMain.on("stop-recording", async () => {
  broadcastToTabViews("stop-recording");
  // Also stop in any popup windows
  try {
    for (const bw of BrowserWindow.getAllWindows()) {
      if (bw === mainWindow) continue;
      try {
        bw.webContents.send("stop-recording");
      } catch { }
    }
  } catch { }

  // allow BrowserView to flush final record-step events
  await sleep(300);

  isRecording = false;
  recordingState.isRecording = false;

  L.info("STOP recording — steps count:", steps.length);

  const { currentPath, structuredPath, contextPath } = await saveRecording(
    steps,
    recordingsDir,
    {
      info: L.info,
      warn: L.warn,
      error: L.error,
    },
  );

  lastSavedRecordingPath = currentPath;

  // ---------- NOTIFY RENDERER ----------
  if (mainWindow?.webContents) {
    mainWindow.webContents.send("recording-stopped", steps);
    mainWindow.webContents.send("recording-saved", {
      current: currentPath,
      structured: structuredPath,
      context: contextPath,
    });
  }

  //appState.leftPanelVisible = steps.length > 0;
  // refreshBounds();
});

// Handle platform detection from renderer/recorder
ipcMain.on("platform-detected", (_, payload) => {
  try {
    if (mainWindow?.webContents) {
      mainWindow.webContents.send("platform-detected", payload);
    }
  } catch (error) {
    L.warn("Failed to forward platform-detected event:", error);
  }
});

// Wrapper function for playSteps that has access to main.js state
async function playSteps(stepsToPlay) {
  if (!view || !mainWindow) return;
  if (!Array.isArray(stepsToPlay) || stepsToPlay.length === 0) {
    L.info("playSteps: nothing to play");
    return;
  }
  if (isPlaying) {
    L.info("playSteps: already playing — ignoring new request");
    return;
  }

  const list = stepsToPlay.slice();
  const wasRecording = isRecording;
  isRecording = false;
  recordingState.isRecording = false;

  isPlaying = true;
  cancelPlay = false;
  if (mainWindow && mainWindow.webContents)
    mainWindow.webContents.send("play-started");

  try {
    for (const step of list) {
      if (cancelPlay) break;
      L.debug("playSteps: executing step", step);

      if (step.type === "navigate" && step.url) {
        try {
          await view.webContents.loadURL(step.url);
          await waitForLoad(view.webContents).catch(() => { });
        } catch (e) {
          L.warn("playSteps: navigation failed", e);
        }
      } else if (step.action === "click" && step.field?.seLocators) {
        // Use new seLocators-based approach with iframe support
        const seLocators = step.field.seLocators || [];
        const iframePath = step.field.iframePath;

        try {
          await view.webContents.executeJavaScript(`
            (function(){
              let targetElement = null;
              let currentDoc = document;
              
              // Navigate through iframes if needed
              const iframePath = ${JSON.stringify(iframePath)};
              if (iframePath && iframePath.length > 0) {
                for (const iframeSelector of iframePath) {
                  const iframe = currentDoc.querySelector(iframeSelector);
                  if (!iframe || !iframe.contentDocument) {
                    console.warn("[Playback] Failed to find iframe: " + iframeSelector);
                    return false;
                  }
                  currentDoc = iframe.contentDocument;
                }
              }
              
              // Now try to find the target element using seLocators
              const locators = ${JSON.stringify(seLocators)};
              for (const locator of locators) {
                try {
                  if (locator.type === 'XPath') {
                    const result = document.evaluate(locator.value, currentDoc, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
                    targetElement = result.singleNodeValue;
                  } else if (locator.type === 'CssSelector_Attribute') {
                    targetElement = currentDoc.querySelector(locator.value);
                  }
                  if (targetElement) break;
                } catch (e) {
                  console.warn("[Playback] Locator failed: " + locator.value);
                }
              }
              
              if (!targetElement) {
                console.warn("[Playback] Could not find element with any locator");
                return false;
              }
              
              targetElement.scrollIntoView({behavior:'auto', block:'center'});
              targetElement.click();
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: click failed", e);
        }
      } else if (step.action === "input" && step.field?.seLocators) {
        // Use new seLocators-based approach with iframe support
        const seLocators = step.field.seLocators || [];
        const iframePath = step.field.iframePath;
        const val = step.field.value ?? step.value ?? "";

        try {
          await view.webContents.executeJavaScript(`
            (function(){
              let targetElement = null;
              let currentDoc = document;
              
              // Navigate through iframes if needed
              const iframePath = ${JSON.stringify(iframePath)};
              if (iframePath && iframePath.length > 0) {
                for (const iframeSelector of iframePath) {
                  const iframe = currentDoc.querySelector(iframeSelector);
                  if (!iframe || !iframe.contentDocument) {
                    console.warn("[Playback] Failed to find iframe: " + iframeSelector);
                    return false;
                  }
                  currentDoc = iframe.contentDocument;
                }
              }
              
              // Now try to find the target element using seLocators
              const locators = ${JSON.stringify(seLocators)};
              for (const locator of locators) {
                try {
                  if (locator.type === 'XPath') {
                    const result = document.evaluate(locator.value, currentDoc, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
                    targetElement = result.singleNodeValue;
                  } else if (locator.type === 'CssSelector_Attribute') {
                    targetElement = currentDoc.querySelector(locator.value);
                  }
                  if (targetElement) break;
                } catch (e) {
                  console.warn("[Playback] Locator failed: " + locator.value);
                }
              }
              
              if (!targetElement) {
                console.warn("[Playback] Could not find element with any locator");
                return false;
              }
              
              targetElement.focus();
              targetElement.value = ${JSON.stringify(val)};
              const evt = new Event('input', { bubbles: true });
              targetElement.dispatchEvent(evt);
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: input failed", e);
        }
      } else if (step.type === "click" && step.selector) {
        // Fallback for old format
        const sel = JSON.stringify(step.selector);
        try {
          await view.webContents.executeJavaScript(`
            (function(){
              const el = document.querySelector(${sel});
              if (!el) return false;
              el.scrollIntoView({behavior:'auto', block:'center'});
              el.click();
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: click failed", e);
        }
      } else if (step.type === "input" && step.selector) {
        // Fallback for old format
        const sel = JSON.stringify(step.selector);
        const val = JSON.stringify(step.value ?? "");
        try {
          await view.webContents.executeJavaScript(`
            (function(){
              const el = document.querySelector(${sel});
              if (!el) return false;
              el.focus();
              el.value = ${val};
              const evt = new Event('input', { bubbles: true });
              el.dispatchEvent(evt);
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: input failed", e);
        }
      } else {
        try {
          view.webContents.send("perform-action", step);
        } catch (e) {
          L.warn("playSteps: perform-action failed", e);
        }
      }

      const delay = typeof step.delay === "number" ? step.delay : 300;
      await sleep(delay);
    }
  } catch (err) {
    L.error("playSteps failed", err);
  } finally {
    isPlaying = false;
    cancelPlay = false;
    isRecording = wasRecording;
    recordingState.isRecording = wasRecording;
    if (mainWindow && mainWindow.webContents)
      mainWindow.webContents.send("play-stopped");
  }
}

ipcMain.on("play-steps", (_, payload) => {
  const toPlay = Array.isArray(payload) ? payload : steps;
  playSteps(toPlay);
});

ipcMain.on("left-panel-visibility", (_, { visible, width = 320 }) => {
  appState.leftPanelVisible = Boolean(visible);
  appState.leftPanelWidth = width || 320;
  L.debug(
    "left-panel-visibility:",
    appState.leftPanelVisible,
    appState.leftPanelWidth,
  );
  refreshBounds();
});

// Toggle BrowserView visibility (for login screen)
ipcMain.on("toggle-browser-view", (_, { show }) => {
  appState.showBrowserView = Boolean(show);

  if (!mainWindow || !view) return;

  if (show) {
    try {
      mainWindow.setBrowserView(view);
    } catch (e) {
      L.warn("Failed to attach BrowserView:", e);
    }
  } else {
    try {
      mainWindow.removeBrowserView(view);
    } catch (e) {
      L.warn("Failed to remove BrowserView:", e);
    }
  }

  // Only place that recalculates layout
  refreshBounds();
});

// Toggle Incognito/Private Mode
ipcMain.on("toggle-incognito-mode", (_, { enabled }) => {
  const newState = Boolean(enabled);

  if (appState.incognitoMode === newState) {
    L.debug("Incognito mode already", newState ? "enabled" : "disabled");
    return; // No change needed
  }

  appState.incognitoMode = newState;
  L.info("Incognito mode:", appState.incognitoMode ? "enabled" : "disabled");

  // Recreate the BrowserView with the new session configuration
  if (mainWindow && view) {
    try {
      // Store current URL if any
      let currentUrl = null;
      try {
        currentUrl = view.webContents.getURL();
      } catch (e) {
        L.warn("Could not get current URL before view recreation:", e);
      }

      // Remove old view
      try {
        mainWindow.removeBrowserView(view);
      } catch (e) {
        L.warn("Could not remove old BrowserView:", e);
      }

      // Recreate window with new incognito setting
      const { view: newView } = require("./utils/windowUtils").createWindow(
        startURL,
        appState,
        { info: L.info, warn: L.warn },
      );
      view = newView;

      // Reattach to main window
      try {
        mainWindow.setBrowserView(view);
        if (typeof mainWindow.setTopBrowserView === "function") {
          mainWindow.setTopBrowserView(view);
        }
      } catch (e) {
        L.warn("Failed to reattach BrowserView:", e);
      }

      // Restore URL if we had one
      if (currentUrl && currentUrl !== "about:blank") {
        try {
          view.webContents.loadURL(currentUrl);
        } catch (e) {
          L.warn("Could not restore URL in new view:", e);
        }
      }

      // Update bounds
      // refreshBounds();
      L.info(
        "BrowserView recreated with incognito mode:",
        appState.incognitoMode,
      );
    } catch (e) {
      L.error("Failed to toggle incognito mode:", e);
    }
  }
});

// Allow renderer to request a bounds refresh explicitly
ipcMain.handle("refresh-browser-view-bounds", async () => {
  try {
    if (mainWindow && view) {
      scheduleBoundsUpdate();
    }
    return { success: true };
  } catch (e) {
    L.warn("refresh-browser-view-bounds failed:", e);
    return { success: false, error: String(e?.message || e) };
  }
});

// Clear browser view content, cookies, and cache
ipcMain.on("clear-browser-view", async () => {
  try {
    if (!view || !view.webContents) return;

    // 1️⃣ Stop loading
    try {
      view.webContents.stop();
    } catch { }

    // 2️⃣ Clear session data
    try {
      const ses = view.webContents.session;
      if (ses) {
        await ses.clearCache();
        await ses.clearStorageData({
          storages: [
            "appcache",
            "cookies",
            "filesystem",
            "indexdb",
            "localstorage",
            "shadercache",
            "websql",
            "serviceworkers",
            "cachestorage",
          ],
        });
      }
    } catch (e) {
      L.warn("Failed to clear session data:", e);
    }

    // 3️⃣ Load blank safely
    await view.webContents.loadURL("about:blank");
    view.webContents.clearHistory();

    // 4️⃣ RESET TAB STATE PROPERLY
    browserTabs.clear();
    tabViews.clear();

    tabCounter = 0;

    const mainTabId = tabCounter++;
    currentViewingTabId = mainTabId;
    tabState.currentViewingTabId = mainTabId;

    tabViews.set(mainTabId, view);

    browserTabs.set(mainTabId, {
      id: mainTabId,
      title: "Main Tab",
      url: "",
      webContentsId: view.webContents.id,
      isMain: true,
    });


    // 5️⃣ Ensure BrowserView remains attached but clean
    // if (appState.showBrowserView) {
    //   mainWindow.setBrowserView(view);

    //   updateViewBounds(mainWindow, view, appState, {
    //     info: L.info,
    //     warn: L.warn,
    //   });
    // }

    sendTabsToRendererLocal();

    L.info("Reset completed cleanly");
    try {
      appState.showBrowserView = false;

      if (mainWindow && view) {
        try {
          mainWindow.removeBrowserView(view);
        } catch (e) {
          L.warn("Failed to remove BrowserView after reset:", e);
        }
      }

      refreshBounds();
    } catch (e) {
      L.warn("Failed to force hide BrowserView after reset:", e);
    }

  } catch (e) {
    L.warn("clear-browser-view failed:", e);
  }
});

// ============= SECURE SESSION STORAGE =============
// Store session data securely using Electron's safeStorage
ipcMain.handle("store-session", async (_, sessionData) => {
  try {
    if (!safeStorage.isEncryptionAvailable()) {
      L.warn("Encryption not available, session storage may be insecure");
      return { success: false, error: "Encryption not available" };
    }

    const sessionJson = JSON.stringify(sessionData);
    const encryptedBuffer = safeStorage.encryptString(sessionJson);

    // Store in app data directory
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, "session.dat");

    // Use async file operations to avoid blocking
    await fsPromises.writeFile(sessionPath, encryptedBuffer);
    L.info("Session stored securely");

    return { success: true };
  } catch (error) {
    L.error("Failed to store session:", error);
    return { success: false, error: error.message };
  }
});

// Retrieve session data
ipcMain.handle("get-session", async () => {
  try {
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, "session.dat");

    // Use async file operations
    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      return { success: true, data: null };
    }

    const encryptedBuffer = await fsPromises.readFile(sessionPath);
    const decryptedString = safeStorage.decryptString(encryptedBuffer);
    const sessionData = JSON.parse(decryptedString);

    return { success: true, data: sessionData };
  } catch (error) {
    L.error("Failed to retrieve session:", error);
    return { success: false, error: error.message };
  }
});

// Clear session data
ipcMain.handle("clear-session", async () => {
  try {
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, "session.dat");

    // Use async file operations
    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      await fsPromises.unlink(sessionPath);
      L.info("Session cleared");
    }

    return { success: true };
  } catch (error) {
    L.error("Failed to clear session:", error);
    return { success: false, error: error.message };
  }
});

// Register engine property handlers (updates env + port tracking)
registerEnginePropertyHandlers(
  {
    info: L.info,
    error: L.error,
  },
  ({ sapPort, javaPort }) => {
    if (sapPort) {
      currentSapPort = sapPort;
    }
    if (javaPort) {
      currentJavaPort = javaPort;
    }
  },
);

// Get machine UUID (similar to Win32_ComputerSystemProduct UUID in .NET)
async function probeMachineUUID() {
  const tryExec = (cmd) =>
    new Promise((resolve) => {
      exec(cmd, { windowsHide: true }, (error, stdout, stderr) => {
        if (error) return resolve({ success: false, error: error.message });
        return resolve({ success: true, stdout: stdout || "" });
      });
    });
  try {
    if (os.platform() === "win32") {
      // Try PowerShell (more reliable on modern Windows) then fallback to wmic
      const psCmd =
        'powershell -NoProfile -Command "(Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID"';
      let res = await tryExec(psCmd);
      if (res.success && res.stdout) {
        const uuid = res.stdout.toString().trim();
        if (uuid) return { success: true, uuid };
      }

      // Fallback to wmic (may be absent on some systems)
      res = await tryExec("wmic csproduct get uuid 2>nul");
      if (res.success && res.stdout) {
        const lines = res.stdout
          .toString()
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        // Remove header if present
        const candidates = lines.filter((l) => !/uuid/i.test(l));
        const uuid = candidates.length ? candidates[0] : lines[1] || "";
        if (uuid) return { success: true, uuid };
      }

      return { success: false, error: "UUID not found or command unavailable" };
    } else if (os.platform() === "darwin") {
      // macOS: prefer ioreg, fallback to system_profiler
      let res = await tryExec(
        "ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID",
      );
      if (res.success && res.stdout) {
        const match = res.stdout
          .toString()
          .match(/IOPlatformUUID\s+=\s+"([^"]+)"/);
        if (match && match[1]) return { success: true, uuid: match[1] };
      }
      res = await tryExec(
        "system_profiler SPHardwareDataType | grep 'Hardware UUID'",
      );
      if (res.success && res.stdout) {
        const match = res.stdout.toString().match(/Hardware UUID:\s*(.+)/);
        if (match && match[1]) return { success: true, uuid: match[1].trim() };
      }
      return { success: false, error: "UUID not found" };
    } else {
      // Linux: try machine-id files then sysfs
      let res = await tryExec(
        "cat /etc/machine-id || cat /var/lib/dbus/machine-id",
      );
      if (res.success && res.stdout) {
        const uuid = res.stdout.toString().trim();
        if (uuid) return { success: true, uuid };
      }
      res = await tryExec("cat /sys/class/dmi/id/product_uuid 2> /dev/null");
      if (res.success && res.stdout) {
        const uuid = res.stdout.toString().trim();
        if (uuid) return { success: true, uuid };
      }
      return { success: false, error: "UUID not found" };
    }
  } catch (error) {
    L.error("Unexpected error probing machine UUID:", error);
    return { success: false, error: error.message };
  }
}

ipcMain.handle("get-machine-uuid", async () => {
  const result = await probeMachineUUID();
  if (result.success) {
    L.info("Machine UUID retrieved");
  } else {
    L.warn("Failed to retrieve machine UUID:", result.error);
  }
  return result;
});

// Cleanup function to stop engine on app close
async function cleanupEngine() {
  const isMac = os.platform() === "darwin";
  L.info("App closing - cleaning up processes", {
    platform: isMac ? "mac" : "windows",
  });

  try {
    // Kill tracked processes first with graceful shutdown
    if (javaProcess?.pid && !javaProcess.killed) {
      L.info("Terminating Java process gracefully", { pid: javaProcess.pid });
      try {
        process.kill(javaProcess.pid, "SIGTERM");

        // Wait for graceful shutdown
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Force kill if still running
        if (!javaProcess.killed) {
          L.info("Force killing Java process", { pid: javaProcess.pid });
          process.kill(javaProcess.pid, "SIGKILL");
        }
      } catch (e) {
        L.warn("Failed to kill Java process:", e.message);
      }
    }

    if (!isMac && pythonProcess?.pid && !pythonProcess.killed) {
      L.info("Terminating SAP process gracefully", { pid: pythonProcess.pid });
      try {
        process.kill(pythonProcess.pid, "SIGTERM");

        // Wait for graceful shutdown
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Force kill if still running
        if (!pythonProcess.killed) {
          L.info("Force killing SAP process", { pid: pythonProcess.pid });
          process.kill(pythonProcess.pid, "SIGKILL");
        }
      } catch (e) {
        L.warn("Failed to kill SAP process:", e.message);
      }
    }

    // Check which ports need to be stopped based on OS
    const portsToCheck = isMac
      ? [currentJavaPort]
      : [currentJavaPort, currentSapPort];

    // Kill by image name on Windows as fallback
    if (!isMac) {
      await killImage("java.exe", 3);
      await killImage("javaw.exe", 3);
      await killImage("python.exe", 2);
      await killImage("kitap-sap-engine.exe", 2);
    }

    // Kill ports as final fallback
    for (const port of portsToCheck) {
      await killPortUntilClosed(port, 5, 300);
    }

    L.info("Engine cleanup completed");
  } catch (err) {
    L.error("Error during engine cleanup:", err);
  }
}

app.whenReady().then(async () => {
  // Initialize default settings on first run
  try {
    const settingsResult = await initializeDefaultSettings(L);
    if (settingsResult.isFirstRun) {
      L.info("Application: First run detected - default settings created");
    }
  } catch (error) {
    L.error("Failed to initialize settings:", error);
  }

  // Register settings IPC handlers
  try {
    registerSettingsHandlers(L);
    L.info("Settings IPC handlers registered");
  } catch (error) {
    L.error("Failed to register settings handlers:", error);
  }

  // Clear session on app startup - force re-login
  try {
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, "session.dat");
    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      await fsPromises.unlink(sessionPath);
      L.info("Session cleared on app startup - user must login again");
    }
  } catch (error) {
    L.warn("Failed to clear session on startup:", error.message);
  }

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", async (event) => {
  event.preventDefault();

  // Clear session before quitting
  try {
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, "session.dat");
    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      await fsPromises.unlink(sessionPath);
      L.info("Session cleared on app quit");
    }
  } catch (error) {
    L.warn("Failed to clear session on quit:", error.message);
  }

  await cleanupEngine();
  app.exit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// Handle unexpected termination signals
process.on("SIGTERM", async () => {
  L.info("Received SIGTERM signal");
  await cleanupEngine();
  process.exit(0);
});

process.on("SIGINT", async () => {
  L.info("Received SIGINT signal");
  await cleanupEngine();
  process.exit(0);
});

