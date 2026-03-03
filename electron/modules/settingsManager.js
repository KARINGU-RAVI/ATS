const path = require("path");
const fsPromises = require("fs").promises;
const fs = require("fs");
const { app, ipcMain } = require("electron");

/**
 * Settings Management Module
 * Handles persistent settings initialization and management
 */

const SETTINGS_FILE_NAME = "settings.json";

/**
 * Default settings object - applied on first run
 */
const DEFAULT_SETTINGS = {
  serverBaseUrl: "https://dev-kitap.zyrix.ai/klabs/kitap/server/",
  enginePort: "8088",
  sapEnginePort: "8000",
  sapDesktopExePath: "",
  sapDesktopServerName: "",
  sapDesktopUsername: "",
  sapDesktopPassword: "",
  CDPUrls: "https://reuat01pos.sandbox.operatic.io",
  organisationId: "2",
  createdBy: "default",
  headless: false,
  standardScreenSize: false,
  createdAt: Date.now(),
  raptorAttributesConfigDtoList: [
    {
      name: "config1",
      description: "Default attribute preferences",
      raptorAttributeList: [],
    },
  ],
};

/**
 * Get the path to the settings file in userData
 */
function getSettingsPath() {
  const userDataPath = app.getPath("userData");
  return path.join(userDataPath, SETTINGS_FILE_NAME);
}

/**
 * Check if settings file exists
 */
async function settingsExist() {
  try {
    const settingsPath = getSettingsPath();
    await fsPromises.access(settingsPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Initialize default settings on first run
 * Creates settings.json if it doesn't exist
 */
async function initializeDefaultSettings(logger) {
  try {
    const exists = await settingsExist();

    if (!exists) {
      const settingsPath = getSettingsPath();
      const userDataPath = app.getPath("userData");

      // Ensure userData directory exists
      if (!fs.existsSync(userDataPath)) {
        fs.mkdirSync(userDataPath, { recursive: true });
      }

      // Write default settings
      await fsPromises.writeFile(
        settingsPath,
        JSON.stringify(DEFAULT_SETTINGS, null, 2),
      );

      if (logger) {
        logger.info("Default settings initialized in userData directory");
      }
      return { initialized: true, isFirstRun: true };
    }

    if (logger) {
      logger.info("Settings already exist, skipping initialization");
    }
    return { initialized: true, isFirstRun: false };
  } catch (error) {
    if (logger) {
      logger.error("Failed to initialize default settings:", error);
    }
    throw new Error(`Failed to initialize settings: ${error.message}`);
  }
}

/**
 * Load settings from file
 */
async function loadSettings() {
  try {
    const settingsPath = getSettingsPath();
    const exists = await settingsExist();

    if (!exists) {
      return {
        success: false,
        error: "Settings file not found",
        data: DEFAULT_SETTINGS,
      };
    }

    const fileContent = await fsPromises.readFile(settingsPath, "utf-8");
    const settings = JSON.parse(fileContent);

    return { success: true, data: settings };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      data: DEFAULT_SETTINGS,
    };
  }
}

/**
 * Save settings to file
 */
async function saveSettings(settings) {
  try {
    const settingsPath = getSettingsPath();
    const userDataPath = app.getPath("userData");

    // Ensure userData directory exists
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true });
    }

    await fsPromises.writeFile(settingsPath, JSON.stringify(settings, null, 2));

    return { success: true };
  } catch (error) {
    throw new Error(`Failed to save settings: ${error.message}`);
  }
}

/**
 * Get default settings
 */
function getDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

/**
 * Register IPC handlers for settings management
 */
function registerSettingsHandlers(logger) {
  ipcMain.handle("load-settings", async () => {
    try {
      const result = await loadSettings();
      if (!result.success && logger) {
        logger.warn("Failed to load settings:", result.error);
      }
      return result.data;
    } catch (error) {
      if (logger) {
        logger.error("Failed to load settings:", error);
      }
      return DEFAULT_SETTINGS;
    }
  });

  ipcMain.handle("save-settings", async (_, settings) => {
    try {
      await saveSettings(settings);
      if (logger) {
        logger.info("Settings saved successfully");
      }
      return { success: true };
    } catch (error) {
      if (logger) {
        logger.error("Failed to save settings:", error);
      }
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("get-default-settings", async () => {
    return getDefaultSettings();
  });
}

module.exports = {
  initializeDefaultSettings,
  loadSettings,
  saveSettings,
  getDefaultSettings,
  getSettingsPath,
  settingsExist,
  registerSettingsHandlers,
};
