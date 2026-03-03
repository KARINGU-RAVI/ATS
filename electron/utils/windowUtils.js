const { BrowserWindow, BrowserView, session } = require("electron");
const path = require("path");
const { resolveAppIconPath } = require("./pathUtils");

const TOPBAR_HEIGHT = 60; // Header height
const TABS_HEIGHT = 50; // Tabs bar height (when visible)
// Reserve a small left gutter when the actions panel is hidden so
// the floating "Show Actions" button in the renderer remains clickable.
const HIDDEN_PANEL_GUTTER = 45; // px

function configureSessionForRecorder(viewSession, logger) {
  if (viewSession.__atsRecorderConfigured) return;
  viewSession.__atsRecorderConfigured = true;

  try {
    const recorderPath = path.join(__dirname, "../recorder-enhanced.js");
    const fs = require("fs");
    const recorderScript = fs.readFileSync(recorderPath, "utf8");

    viewSession.webRequest.onHeadersReceived((details, callback) => {
      const isHtml =
        details.responseHeaders?.["content-type"]?.[0]?.includes("text/html") ||
        details.url.endsWith(".html") ||
        details.url.endsWith(".htm") ||
        details.url.endsWith(".aspx");

      if (isHtml) {
        const responseHeaders = { ...details.responseHeaders };
        delete responseHeaders["x-frame-options"];
        delete responseHeaders["content-security-policy"];
        delete responseHeaders["content-security-policy-report-only"];

        callback({ responseHeaders });
      } else {
        callback({ responseHeaders: details.responseHeaders });
      }
    });

    logger?.info?.(
      "Session webRequest configured to inject recorder into all frames",
    );
  } catch (error) {
    logger?.warn?.("Failed to configure session webRequest:", error);
  }
}

function wireRecorderDiagnostics(view, logger) {
  try {
    const recorderPath = path.join(__dirname, "../recorder-enhanced.js");
    const recorderScript = require("fs").readFileSync(recorderPath, "utf8");

    view.webContents.on("did-finish-load", () => {
      try {
        const u = view.webContents.getURL();
        logger?.info?.("BrowserView finished load:", u);

        view.webContents
          .executeJavaScript(recorderScript, true)
          .then(() => {
            logger?.info?.("Recorder script injected into main frame:", u);
          })
          .catch((err) => {
            logger?.warn?.("Failed to inject recorder into main frame:", err);
          });
      } catch (err) {
        logger?.warn?.("Error in did-finish-load handler:", err);
      }
    });

    view.webContents.on(
      "did-frame-navigate",
      (
        event,
        url,
        httpResponseCode,
        httpStatusText,
        isMainFrame,
        frameProcessId,
        frameRoutingId,
      ) => {
        if (!isMainFrame) {
          logger?.info?.("Subframe navigated:", url);

          setTimeout(() => {
            view.webContents
              .executeJavaScript(
                `
                (function() {
                  try {
                    const iframes = document.querySelectorAll('iframe');
                    let injected = 0;
                    for (const iframe of iframes) {
                      try {
                        if (iframe.contentWindow && iframe.contentDocument) {
                          if (!iframe.contentWindow.__atsRecorderInjected) {
                            const script = iframe.contentDocument.createElement('script');
                            script.textContent = ${JSON.stringify(recorderScript)};
                            iframe.contentDocument.head.appendChild(script);
                            iframe.contentWindow.__atsRecorderInjected = true;
                            injected++;
                          }
                        }
                      } catch (e) {
                        console.log('[ATS] Cannot inject into cross-origin iframe:', iframe.src);
                      }
                    }
                    return injected;
                  } catch (e) {
                    console.error('[ATS] Frame injection error:', e);
                    return 0;
                  }
                })()
                `,
                true,
              )
              .then((count) => {
                if (count > 0) {
                  logger?.info?.(
                    `Injected recorder into ${count} same-origin iframes`,
                  );
                }
              })
              .catch((err) => {
                logger?.warn?.("Failed to inject into iframes:", err.message);
              });
          }, 100);
        }
      },
    );

    view.webContents.on("did-fail-load", (_e, code, desc, _url) => {
      logger?.warn?.("BrowserView did-fail-load:", code, desc);
    });
  } catch (error) {
    logger?.warn?.("Failed to wire BrowserView diagnostics:", error);
  }
}

function createRecorderView(state, logger = {}) {
  let viewSession;
  if (state.incognitoMode) {
    viewSession = session.fromPartition("incognito-partition", {
      cache: false,
    });
  } else {
    viewSession = session.fromPartition("persist:default-partition");
  }

  configureSessionForRecorder(viewSession, logger);

  const view = new BrowserView({
    webPreferences: {
      session: viewSession,
      preload: path.join(__dirname, "../recorder-enhanced.js"),
      contextIsolation: false,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });

  try {
    view.setBackgroundColor("#ffffff");
  } catch { }



  view.webContents.on(
    "console-message",
    (event, level, message, line, sourceId) => {
      const levelStr = ["VERBOSE", "INFO", "WARNING", "ERROR"][level] || "LOG";
      logger?.info?.(
        `[BrowserView Console ${levelStr}] ${message} (${sourceId}:${line})`,
      );
    },
  );

  view.webContents.on("before-input-event", (event, input) => {
    if (
      (input.control && input.key.toLowerCase() === "r") ||
      (input.meta && input.key.toLowerCase() === "r")
    ) {
      event.preventDefault();
      logger?.info?.("Ctrl+R (reload) action blocked");
    }
  });

  wireRecorderDiagnostics(view, logger);

  return view;
}

/**
 * Creates the main application window and BrowserView
 * @param {string} startURL - URL to load in main window
 * @param {object} state - Application state object to update
 * @param {object} logger - Logger instance
 * @returns {object} - { mainWindow, view }
 */
function createWindow(startURL, state, logger = {}) {
  const L = logger.info ? logger : { info: () => { } };

  const iconPath = resolveAppIconPath(logger);
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
    },
  });

  mainWindow.maximize();
  mainWindow.loadURL(startURL);

  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (
      (input.control && input.key.toLowerCase() === "r") ||
      (input.meta && input.key.toLowerCase() === "r")
    ) {
      event.preventDefault();
      L.info("Ctrl+R (reload) action blocked in main window");
    }
  });

  if (process.env.DEBUG_ELECTRON === "true") {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }

  const view = createRecorderView(state, logger);
  mainWindow.setBrowserView(view);

  const updateBounds = () => updateViewBounds(mainWindow, view, state, logger);
  updateBounds();

  mainWindow.on("resize", updateBounds);
  mainWindow.on("enter-full-screen", updateBounds);
  mainWindow.on("leave-full-screen", updateBounds);

  return { mainWindow, view };
}

/**
 * Updates BrowserView bounds based on left panel visibility and window size
 * @param {BrowserWindow} mainWindow - Main window
 * @param {BrowserView} view - BrowserView to resize
 * @param {object} state - State object with leftPanelVisible, leftPanelWidth
 * @param {object} logger - Logger instance
 */

function updateViewBounds(mainWindow, view, state, logger = {}) {
  if (!mainWindow || !view) return;

  const content = mainWindow.getContentBounds();

  const topOffset = TOPBAR_HEIGHT + (state.showTabs ? TABS_HEIGHT : 0);

  // 🔥 Bounds depend ONLY on left panel
  const leftWidth = state.leftPanelVisible
    ? state.leftPanelWidth
    : HIDDEN_PANEL_GUTTER; // gutter when hidden

  const bounds = {
    x: leftWidth,
    y: topOffset,
    width: Math.max(0, content.width - leftWidth),
    height: Math.max(0, content.height - topOffset),
  };
  console.log(
    "LEFT DEBUG:",
    "visible =", state.leftPanelVisible,
    "width =", state.leftPanelWidth
  );
  view.setBounds(bounds);
}

module.exports = {
  createWindow,
  createRecorderView,
  updateViewBounds,
  TOPBAR_HEIGHT,
};
