const { ipcMain, app, os } = require("electron");

/**
 * Engine Defaults and Properties Management Module
 * Handles engine configuration and property synchronization
 */

// Initialize engine environment variables with defaults
let engineDefaults = {
  KITAP_SERVER_BASE_URL: "",
  LOWCODE_PORT: "8088",
  SAP_PORT: "8000",
  SAP_DESKTOP_PORT: "8000",
  SAP_DESKTOP_EXE_PATH:
    "C:\\Program Files (x86)\\SAP\\FrontEnd\\SAPgui\\saplogon.exe",
  SAP_DESKTOP_SERVER_NAME: "sapqre",
  SAP_DESKTOP_USER_NAME: "",
  SAP_DESKTOP_PASSWORD: "",
  COPILOT_VERSION: "1.4.76",
  COPILOT_EXE_PATH: "",
  HEADLESS: "false",
  RECORDER_TOKEN: "",
};

/**
 * Initialize engine defaults from environment
 */
function initializeEngineDefaults() {
  Object.keys(engineDefaults).forEach((key) => {
    if (!process.env[key]) {
      process.env[key] = engineDefaults[key];
    }
  });
}

/**
 * Get current engine defaults
 */
function getEngineDefaults() {
  return { ...engineDefaults };
}

/**
 * Update engine defaults from settings
 * Special handling: RECORDER_TOKEN can only be set (never cleared) to prevent
 * accidental loss of authentication tokens
 */
function updateEngineDefaults(updates) {
  Object.keys(updates).forEach((key) => {
    let value = updates[key];
    // Trim string values to remove whitespace
    if (typeof value === "string") {
      value = value.trim();
    }

    // Special handling for RECORDER_TOKEN: never clear it with an empty value
    if (key === "RECORDER_TOKEN" && !value) {
      console.warn("WARNING: Attempted to clear RECORDER_TOKEN - ignoring");
      return;
    }

    // Set the value (including empty strings after trimming)
    if (value !== undefined && value !== null) {
      engineDefaults[key] = value;
      process.env[key] = value;
    }
  });
}

/**
 * Sync engine defaults from settings form state
 * NOTE: RECORDER_TOKEN is NOT included here because it comes from login,
 * not from settings form. Settings should not overwrite authentication tokens.
 */
function syncEngineDefaultsFromSettings(settingsFormState) {
  if (!settingsFormState) {
    throw new Error("No settings form state provided");
  }

  // Map SettingsFormState fields to engineDefaults
  // IMPORTANT: RECORDER_TOKEN is NOT synced from settings - it's managed separately by login
  const updates = {
    KITAP_SERVER_BASE_URL: (settingsFormState.serverBaseUrl || "").trim(),
    LOWCODE_PORT: (settingsFormState.enginePort || "").trim(),
    SAP_PORT: (settingsFormState.sapEnginePort || "").trim(),
    SAP_DESKTOP_PORT: (settingsFormState.sapEnginePort || "").trim(),
    SAP_DESKTOP_EXE_PATH: (settingsFormState.sapDesktopExePath || "").trim(),
    SAP_DESKTOP_SERVER_NAME: (
      settingsFormState.sapDesktopServerName || ""
    ).trim(),
    SAP_DESKTOP_USER_NAME: (settingsFormState.sapDesktopUsername || "").trim(),
    SAP_DESKTOP_PASSWORD: (settingsFormState.sapDesktopPassword || "").trim(),
    HEADLESS:
      settingsFormState.headless === undefined ||
      settingsFormState.headless === null
        ? undefined
        : String(Boolean(settingsFormState.headless)).toLowerCase(),
    // Note: RECORDER_TOKEN NOT included - it comes from login response via updateProperties()
  };

  updateEngineDefaults(updates);
  return updates;
}

/**
 * Register IPC handlers for engine properties
 */
function registerEnginePropertyHandlers(logger, onPortsUpdated = () => {}) {
  ipcMain.handle("update-lowcode-properties", async (_, updates) => {
    try {
      if (!updates) {
        return { success: false, error: "No updates provided" };
      }

      // Update in-memory port values
      let updatedSapPort;
      let updatedJavaPort;

      if (updates.SAP_PORT) {
        const port = Number(updates.SAP_PORT);
        if (!Number.isNaN(port) && port > 0) {
          updatedSapPort = port;
          process.env.ATS_SAP_PORT = port.toString();
          process.env.SAP_PORT = port.toString();
          process.env.SAP_DESKTOP_PORT = port.toString();
        }
      }

      if (updates.SAP_DESKTOP_PORT) {
        const port = Number(updates.SAP_DESKTOP_PORT);
        if (!Number.isNaN(port) && port > 0) {
          updatedSapPort = port;
          process.env.ATS_SAP_PORT = port.toString();
          process.env.SAP_PORT = port.toString();
          process.env.SAP_DESKTOP_PORT = port.toString();
        }
      }

      if (updates.LOWCODE_PORT) {
        const port = Number(updates.LOWCODE_PORT);
        if (!Number.isNaN(port) && port > 0) {
          updatedJavaPort = port;
          process.env.ATS_JAVA_PORT = port.toString();
          process.env.LOWCODE_PORT = port.toString();
        }
      }

      // Update all other engine properties
      const engineProps = [
        "KITAP_SERVER_BASE_URL",
        "SAP_DESKTOP_EXE_PATH",
        "SAP_DESKTOP_PORT",
        "SAP_DESKTOP_SERVER_NAME",
        "SAP_DESKTOP_USER_NAME",
        "SAP_DESKTOP_PASSWORD",
        "COPILOT_VERSION",
        "COPILOT_EXE_PATH",
        "HEADLESS",
        "RECORDER_TOKEN",
      ];

      engineProps.forEach((prop) => {
        if (updates[prop] !== undefined) {
          process.env[prop] = updates[prop];
        }
      });

      if (updatedSapPort || updatedJavaPort) {
        onPortsUpdated({
          sapPort: updatedSapPort,
          javaPort: updatedJavaPort,
        });
      }

      logger.info("Properties updated in-memory:", updates);
      return { success: true };
    } catch (error) {
      logger.error("Failed to update properties:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("sync-engine-defaults", async (_, settingsFormState) => {
    console.log(settingsFormState, "settingsFormState 143");
    try {
      const updates = syncEngineDefaultsFromSettings(settingsFormState);

      logger.info("Engine defaults synced from settings:", {
        serverUrl: updates.KITAP_SERVER_BASE_URL,
        javaPort: updates.LOWCODE_PORT,
        sapPort: updates.SAP_PORT,
        updates,
      });

      return { success: true };
    } catch (error) {
      logger.error("Failed to sync engine defaults:", error);
      return { success: false, error: error.message };
    }
  });
}

module.exports = {
  initializeEngineDefaults,
  getEngineDefaults,
  updateEngineDefaults,
  syncEngineDefaultsFromSettings,
  registerEnginePropertyHandlers,
};
