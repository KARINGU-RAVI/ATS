const { ipcMain, app } = require("electron");
const path = require("path");

/**
 * Application Lifecycle and Cleanup Module
 * Handles app initialization, cleanup, and IPC handlers
 */

let javaProcess = null;
let pythonProcess = null;

/**
 * Set process references
 */
function setProcessReferences(java, python) {
  javaProcess = java;
  pythonProcess = python;
}

/**
 * Get process references
 */
function getProcessReferences() {
  return { javaProcess, pythonProcess };
}

/**
 * Clean up engine processes
 */
async function cleanupEngine(logger, killFunctions) {
  const { killPortUntilClosed, killImage } = killFunctions;
  const isMac = process.platform === "darwin";
  let currentSapPort, currentJavaPort;

  // Get current ports (need to be passed in)
  return async (sapPort, javaPort) => {
    currentSapPort = sapPort;
    currentJavaPort = javaPort;

    logger.info("Cleaning up engine...");

    // Kill Java process
    if (javaProcess?.pid) {
      logger.info("Killing Java process", { pid: javaProcess.pid });
      try {
        const killCmd = isMac
          ? `kill -9 ${javaProcess.pid}`
          : `taskkill /PID ${javaProcess.pid} /F /T`;
        await new Promise((resolve) => {
          require("child_process").exec(killCmd, () => resolve());
        });
      } catch (error) {
        logger.warn("Java process kill failed:", error.message);
      }
    }

    // Kill Python process (Windows only)
    if (pythonProcess?.pid && !isMac) {
      logger.info("Killing Python process", { pid: pythonProcess.pid });
      try {
        await new Promise((resolve) => {
          require("child_process").exec(
            `taskkill /PID ${pythonProcess.pid} /F /T`,
            () => resolve()
          );
        });
      } catch (error) {
        logger.warn("Python process kill failed:", error.message);
      }
    }

    // Give processes time to shut down
    await new Promise((r) => setTimeout(r, 800));

    // Fallback kill by image name (Windows only)
    if (!isMac) {
      await killImage("java.exe", 5);
      await killImage("javaw.exe", 5);
      await killImage("python.exe", 3);
      await killImage("pythonw.exe", 3);
      await killImage("kitap-sap-engine.exe", 3);
    }

    await new Promise((r) => setTimeout(r, 1500));

    // Kill by port
    await killPortUntilClosed(currentSapPort, 12, 500);
    await killPortUntilClosed(currentJavaPort, 12, 500);

    logger.info("Engine cleanup completed");
  };
}

/**
 * Register IPC handlers for app info and logs
 */
function registerAppHandlers(logger) {
  ipcMain.handle("get-log-paths", async () => {
    return {
      appLogs: require("./logger").LOG_DIR,
      engineLogs: path.join(app.getPath("userData"), "engine", "logs"),
      userData: app.getPath("userData"),
    };
  });
}

module.exports = {
  setProcessReferences,
  getProcessReferences,
  cleanupEngine,
  registerAppHandlers,
};
