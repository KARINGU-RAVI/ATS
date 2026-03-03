/**
 * Tab Management Module
 * Handles multi-tab recording functionality including:
 * - Creating tab steps (open/switch)
 * - Managing tab state
 * - IPC handlers for tab operations
 */

const { ipcMain } = require("electron");

/**
 * Create a tab step (open tab or switch tab)
 * @param {string} action - "open tab" or "switch tab"
 * @param {number} tabId - Tab ID
 * @param {string} url - Tab URL
 * @param {string} title - Tab title
 * @param {string} dataField - Data field value for the step
 * @param {string} actionDescription - Description of the action
 * @param {Array} steps - Reference to steps array
 * @returns {Object} Step object ready to be recorded
 */
function createTabStep(
  action,
  tabId,
  url,
  title,
  dataField,
  actionDescription,
  steps,
) {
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
    action: action,
    actionType: 3,
    field: {
      id: "",
      tagName: "",
      nodeName: "",
      nodeValue: "",
      className: "",
      textContent: "",
      data: dataField,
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
      url: url || "",
      title: title || "",
      document: "",
    },
    additionalInfo: null,
    actionDescription: actionDescription,
    windowId: tabId,
    windowTitle: title || "Untitled",
    windowUrl: url || "",
  };
}

/**
 * Find a tab by its webContents ID
 * @param {number} webContentsId - WebContents ID to search for
 * @param {Map} browserTabs - Tab registry map
 * @returns {Object|null} Tab object if found, null otherwise
 */
function findTabByWebContentsId(webContentsId, browserTabs) {
  for (const tab of browserTabs.values()) {
    if (tab.webContentsId === webContentsId) return tab;
  }
  return null;
}

/**
 * Find a tab by its ID
 * @param {number} tabId - Tab ID to find
 * @param {Map} browserTabs - Tab registry map
 * @returns {Object|null} Tab object if found, null otherwise
 */
function findTabById(tabId, browserTabs) {
  return browserTabs.get(tabId) || null;
}

/**
 * Send current tabs list to renderer
 * @param {BrowserWindow} mainWindow - Main application window
 * @param {Map} browserTabs - Tab registry map
 * @param {Object} appState - Application state object
 * @param {Function} refreshBounds - Function to refresh view bounds
 * @param {Object} logger - Logger instance with info/warn methods
 */
function sendTabsToRenderer(
  mainWindow,
  browserTabs,
  appState,
  refreshBounds,
  logger,
) {
  if (!mainWindow?.webContents) return;
  try {
    const tabsList = Array.from(browserTabs.values()).map((t) => ({
      id: t.id,
      title: t.title || "Untitled",
      url: t.url || "",
      isMain: t.isMain || false,
    }));
    logger.info("Sending tabs to renderer:", tabsList);

    // Update showTabs state if we have multiple tabs
    const hasMultipleTabs = tabsList.length > 1;
    if (appState.showTabs !== hasMultipleTabs) {
      appState.showTabs = hasMultipleTabs;
      logger.info(`Updated showTabs: ${appState.showTabs}`);
      // Refresh BrowserView bounds to account for tabs height change
      refreshBounds();
    }

    mainWindow.webContents.send("tabs-updated", tabsList);
  } catch (e) {
    logger.warn("Failed to send tabs to renderer", e);
  }
}

/**
 * Register IPC handlers for tab management
 * @param {Map} browserTabs - Tab registry map
 * @param {Object} tabState - Tab state object with currentViewingTabId, etc.
 * @param {Object} recordingState - Recording state object
 * @param {Array} steps - Recording steps array
 * @param {BrowserWindow} mainWindow - Main application window
 * @param {BrowserView} view - Browser view instance
 * @param {Function} prepareTabForLoading - Function to prepare tab for loading
 * @param {Function} sendTabsToRenderer - Function to send tab list to renderer
 * @param {Object} appState - Application state object
 * @param {Function} refreshBounds - Function to refresh window bounds
 * @param {Object} logger - Logger instance
 * @param {Function} switchToTab - Function to switch active tab view
 */
function registerTabHandlers(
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
  logger,
  switchToTab,
) {
  // IPC handler to focus/switch to a specific tab
  ipcMain.on("focus-tab", (_evt, tabId) => {
    const tab = findTabById(tabId, browserTabs);
    if (!tab) return;

    try {
      logger.info(
        `Focusing tab ${tabId}: isMain=${tab.isMain}, url=${tab.url}, currentViewingTabId=${tabState.currentViewingTabId}`,
      );

      const previousTabId = tabState.currentViewingTabId;
      const isTabSwitch = previousTabId !== tabId;

      if (isTabSwitch) {
        tabState.currentViewingTabId = tabId;

        // Notify renderer about the active tab change
        if (mainWindow?.webContents) {
          mainWindow.webContents.send("active-tab-changed", tabId);
          logger.info(`Notified renderer that tab ${tabId} is now active`);
        }

        // Record "switch tab" step ONLY if recording and switching to a different tab
        if (recordingState.isRecording) {
          const now = Date.now();
          const last = steps[steps.length - 1];
          const isDuplicateSwitch =
            last?.action === "switch tab" &&
            last?.windowId === tabId &&
            now - (last?.timestamp || 0) < 500;

          if (isDuplicateSwitch) {
            logger.info(`Dropped duplicate switch tab step for tab ${tabId}`);
          } else {
            const tabStep = createTabStep(
              "switch tab",
              tabId,
              tab.url || "",
              tab.title || "Untitled",
              `${tabId}>{{${tab.title || tab.url}}}`,
              `Switch to tab ${tabId + 1}: ${tab.title || tab.url}`,
              steps,
            );
            tabStep.timestamp = now;
            steps.push(tabStep);
            if (mainWindow?.webContents) {
              try {
                mainWindow.webContents.send("record-step", tabStep);
                logger.info(
                  `Recorded switch tab step from ${previousTabId} to ${tabId}`,
                );
              } catch (e) {
                logger.warn("Failed to send switch tab step", e);
              }
            }
          }
        }

        // Swap to the tab's view WITHOUT reloading the URL
        if (switchToTab && tab.url) {
          logger.info(`Switching to tab ${tabId} view (no reload)`);
          const activeView = switchToTab(tabId);
          if (recordingState.isRecording) {
            try {
              activeView?.webContents?.send("resume-recording");
            } catch (e) {
              logger.warn("Failed to resume recording in tab view", e);
            }
          }
        }
      } else {
        // Clicked on the same tab - do nothing (no reload, no step)
        logger.info(`Tab ${tabId} already active, skipping switch`);
      }
    } catch (e) {
      logger.warn("Failed to focus tab", e);
    }
  });

  // IPC handler to close a specific tab
  ipcMain.on("close-tab", (_evt, tabId) => {
    const tab = findTabById(tabId, browserTabs);
    if (!tab) return;

    // Don't allow closing the main tab
    if (tab.isMain) {
      logger.warn("Cannot close the main tab");
      return;
    }

    try {
      logger.info(`Closing tab ${tabId}: ${tab.url}`);

      // Remove tab from tracking
      browserTabs.delete(tabId);

      // If we were viewing this tab, switch to the main tab
      if (tabState.currentViewingTabId === tabId) {
        tabState.currentViewingTabId = 0;
        logger.info(`Switched to main tab after closing tab ${tabId}`);

        // Switch to main tab view
        if (switchToTab) {
          switchToTab(0);
        }
      }

      // Update renderer with new tab list
      sendTabsToRenderer(
        mainWindow,
        browserTabs,
        appState,
        refreshBounds,
        logger,
      );
      logger.info(`Tab ${tabId} closed and renderer updated`);
    } catch (e) {
      logger.warn("Failed to close tab", e);
    }
  });
}

module.exports = {
  createTabStep,
  findTabByWebContentsId,
  findTabById,
  sendTabsToRenderer,
  registerTabHandlers,
};
