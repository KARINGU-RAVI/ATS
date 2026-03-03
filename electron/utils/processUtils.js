const { exec } = require("child_process");
const { checkPortOpen } = require("./healthCheck");

/**
 * Kills a process tree by PID
 * @param {number} pid - Process ID to kill
 */
function killProcessTree(pid) {
  if (!pid) return;

  if (process.platform === "win32") {
    exec(`taskkill /PID ${pid} /T /F`, (err) => {
      if (err) console.error("Kill error:", err);
    });
  } else {
    process.kill(-pid, "SIGKILL");
  }
}

/**
 * Kills all processes listening on a specific port (Windows only)
 * @param {number} port - Port number
 * @returns {Promise<void>}
 */
function killPort(port) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve();

    exec(`netstat -ano | findstr :${port}`, (err, stdout) => {
      if (!stdout) return resolve();

      const lines = stdout.trim().split("\n");
      const pids = new Set();

      lines.forEach((line) => {
        const parts = line.trim().split(/\s+/);
        const pid = parts[parts.length - 1];
        if (pid && pid !== "0") pids.add(pid);
      });

      pids.forEach((pid) => {
        exec(`taskkill /PID ${pid} /F /T`);
      });

      resolve();
    });
  });
}

/**
 * Repeatedly kills a port until it's closed
 * @param {number} port - Port number
 * @param {number} attempts - Number of kill attempts (default 8)
 * @param {number} delay - Delay between attempts in ms (default 400)
 * @returns {Promise<boolean>} - True if port is closed
 */
async function killPortUntilClosed(port, attempts = 8, delay = 400) {
  for (let i = 0; i < attempts; i++) {
    await killPort(port);
    const open = await checkPortOpen(port);
    if (!open) return true;
    await new Promise((r) => setTimeout(r, delay));
  }
  return !(await checkPortOpen(port));
}

/**
 * Kills a process by image name (Windows only)
 * @param {string} imageName - Image/process name (e.g., "java.exe")
 * @param {number} attempts - Number of kill attempts (default 3)
 * @returns {Promise<void>}
 */
function killImage(imageName, attempts = 3) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve();

    let attempt = 0;
    const tryKill = () => {
      attempt++;
      exec(`taskkill /IM ${imageName} /F /T`, (err, stdout, stderr) => {
        if (err && !err.message.includes("not found")) {
          if (attempt < attempts) {
            setTimeout(tryKill, 500);
          } else {
            resolve();
          }
        } else {
          resolve();
        }
      });
    };
    tryKill();
  });
}

module.exports = {
  killProcessTree,
  killPort,
  killPortUntilClosed,
  killImage,
};
