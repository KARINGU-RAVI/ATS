const { ipcMain } = require("electron");
const { exec } = require("child_process");

/**
 * System Information Module
 * Handles system-level operations and queries
 */

/**
 * Get machine UUID
 * Similar to Win32_ComputerSystemProduct UUID in .NET
 */
function getMachineUUID() {
  return new Promise((resolve) => {
    try {
      if (process.platform === "win32") {
        // Windows: Use wmic to get UUID
        exec("wmic csproduct get uuid", (error, stdout, stderr) => {
          if (error) {
            resolve({ success: false, error: error.message });
            return;
          }

          const lines = stdout.trim().split("\n");
          const uuid = lines.length > 1 ? lines[1].trim() : "";

          if (uuid) {
            resolve({ success: true, uuid });
          } else {
            resolve({ success: false, error: "UUID not found" });
          }
        });
      } else if (process.platform === "darwin") {
        // macOS: Use ioreg
        exec(
          "ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID",
          (error, stdout, stderr) => {
            if (error) {
              resolve({ success: false, error: error.message });
              return;
            }

            const match = stdout.match(/IOPlatformUUID\s+=\s+"([^"]+)"/);
            const uuid = match ? match[1] : "";

            if (uuid) {
              resolve({ success: true, uuid });
            } else {
              resolve({ success: false, error: "UUID not found" });
            }
          },
        );
      } else {
        resolve({ success: false, error: "Unsupported platform" });
      }
    } catch (error) {
      resolve({ success: false, error: error.message });
    }
  });
}

/**
 * Register IPC handlers for system information
 */
function registerSystemHandlers(logger) {
  ipcMain.handle("get-machine-uuid", async () => {
    try {
      const result = await getMachineUUID();
      if (result.success) {
        logger.info("Machine UUID retrieved");
      } else {
        logger.warn("Failed to retrieve machine UUID:", result.error);
      }
      return result;
    } catch (error) {
      logger.error("Error retrieving machine UUID:", error);
      return { success: false, error: error.message };
    }
  });
}

module.exports = {
  getMachineUUID,
  registerSystemHandlers,
};
