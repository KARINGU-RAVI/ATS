const path = require("path");
const fsPromises = require("fs").promises;
const { safeStorage, app, ipcMain } = require("electron");

/**
 * Session Management Module
 * Handles session persistence, retrieval, and clearing
 */

const SESSION_FILE_NAME = "session.dat";

/**
 * Clear session file from disk
 */
async function clearSession() {
  try {
    const userDataPath = app.getPath("userData");
    const sessionPath = path.join(userDataPath, SESSION_FILE_NAME);

    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);

    if (exists) {
      await fsPromises.unlink(sessionPath);
      return { success: true };
    }

    return { success: true };
  } catch (error) {
    throw new Error(`Failed to clear session: ${error.message}`);
  }
}

/**
 * Get session path
 */
function getSessionPath() {
  const userDataPath = app.getPath("userData");
  return path.join(userDataPath, SESSION_FILE_NAME);
}

/**
 * Store session data
 */
async function storeSession(sessionData) {
  try {
    if (!sessionData) {
      return { success: false, error: "No session data provided" };
    }

    const sessionPath = getSessionPath();
    const encrypted = safeStorage.encryptString(JSON.stringify(sessionData));
    await fsPromises.writeFile(sessionPath, encrypted);

    return { success: true };
  } catch (error) {
    throw new Error(`Failed to store session: ${error.message}`);
  }
}

/**
 * Retrieve session data
 */
async function getSession() {
  try {
    const sessionPath = getSessionPath();

    const exists = await fsPromises
      .access(sessionPath)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      return { success: false, error: "No session found" };
    }

    const encrypted = await fsPromises.readFile(sessionPath);
    const decrypted = safeStorage.decryptString(encrypted);
    const sessionData = JSON.parse(decrypted);

    return { success: true, data: sessionData };
  } catch (error) {
    throw new Error(`Failed to get session: ${error.message}`);
  }
}

/**
 * Register IPC handlers for session management
 */
function registerSessionHandlers(logger) {
  ipcMain.handle("store-session", async (_, sessionData) => {
    try {
      const result = await storeSession(sessionData);
      logger.info("Session stored");
      return result;
    } catch (error) {
      logger.error("Failed to store session:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("get-session", async () => {
    try {
      const result = await getSession();
      if (!result.success) {
        logger.warn("No session found");
      }
      return result.success ? result.data : null;
    } catch (error) {
      logger.error("Failed to get session:", error);
      return null;
    }
  });

  ipcMain.handle("clear-session", async () => {
    try {
      const result = await clearSession();
      logger.info("Session cleared");
      return result;
    } catch (error) {
      logger.error("Failed to clear session:", error);
      return { success: false, error: error.message };
    }
  });
}

module.exports = {
  clearSession,
  storeSession,
  getSession,
  getSessionPath,
  registerSessionHandlers,
};
