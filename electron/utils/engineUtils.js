const fs = require("fs");
const path = require("path");
const os = require("os");
const { app } = require("electron");

/**
 * Parses a .properties file and returns key-value pairs
 * @param {string} filePath - Path to .properties file
 * @returns {object} - Parsed properties
 */
function parseProperties(filePath) {
  const result = {};
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    raw.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim();
        result[key] = val;
      }
    });
  } catch {}
  return result;
}

/**
 * Writes key-value pairs to a .properties file
 * @param {string} filePath - Path to .properties file
 * @param {object} properties - Object with key-value pairs to write
 */
function writeLowCodeProperties(filePath, properties) {
  try {
    let content = "";
    for (const [key, value] of Object.entries(properties)) {
      content += `${key}=${value}\n`;
    }
    fs.writeFileSync(filePath, content, "utf-8");
  } catch (error) {
    throw new Error(`Failed to write properties file: ${error.message}`);
  }
}

/**
 * Checks if a directory is writable
 * @param {string} dirPath - Directory path to check
 * @returns {boolean} - True if directory is writable
 */
function isWritable(dirPath) {
  try {
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ensures engine directory is in a writable location
 * If not writable, copies to user data directory
 * @param {string} engineDir - Engine directory path
 * @param {object} logger - Logger instance with info, warn, error methods
 * @returns {object} - Object with engineDir, engineExe, javaJar, logsDir paths
 */
function ensureWritableEngineDir(engineDir, logger = {}) {
  const L = logger.info
    ? logger
    : { info: () => {}, warn: () => {}, error: () => {} };

  if (!engineDir) {
    return { engineDir, engineExe: null, javaJar: null, logsDir: null };
  }

  const userEngineDir = path.join(app.getPath("userData"), "engine");
  const isMac = os.platform() === "darwin";

  const ensureLogsDir = (dir) => {
    const logsPath = path.join(dir, "logs");
    try {
      fs.mkdirSync(logsPath, { recursive: true });
      return logsPath;
    } catch {
      return null;
    }
  };

  // If writable, just ensure logs folder exists and return
  if (isWritable(engineDir)) {
    const logsDir = ensureLogsDir(engineDir);
    const engineExe = path.join(engineDir, "kitap-sap-engine.exe");
    const javaJar = path.join(engineDir, "low-code-framework-SNAPSHOT-1.0.jar");
    return { engineDir, engineExe, javaJar, logsDir };
  }

  // If not writable (e.g., macOS app bundle or Windows Program Files), copy to userData/engine
  try {
    const userJar = path.join(
      userEngineDir,
      "low-code-framework-SNAPSHOT-1.0.jar"
    );
    const userExe = path.join(userEngineDir, "kitap-sap-engine.exe");

    if (!fs.existsSync(userEngineDir)) {
      L.info(`Engine dir not writable, copying to userData: ${userEngineDir}`);
      fs.mkdirSync(userEngineDir, { recursive: true });
      fs.cpSync(engineDir, userEngineDir, { recursive: true });
      L.info("Engine copied successfully");
    } else {
      // Check if JAR exists (critical for both platforms)
      if (!fs.existsSync(userJar)) {
        L.info("JAR missing in userData, re-copying engine...");
        fs.cpSync(engineDir, userEngineDir, { recursive: true });
      }
      // On Windows, also check for .exe
      if (!isMac && !fs.existsSync(userExe)) {
        L.info("SAP engine .exe missing, re-copying engine...");
        fs.cpSync(engineDir, userEngineDir, { recursive: true });
      }
    }

    const logsDir = ensureLogsDir(userEngineDir);
    L.info(`Using writable engine directory: ${userEngineDir}`);

    return {
      engineDir: userEngineDir,
      engineExe: path.join(userEngineDir, "kitap-sap-engine.exe"),
      javaJar: userJar,
      logsDir,
    };
  } catch (e) {
    L.error("Failed to copy engine to writable location", e.message);
    return {
      engineDir,
      engineExe: path.join(engineDir, "kitap-sap-engine.exe"),
      javaJar: path.join(engineDir, "low-code-framework-SNAPSHOT-1.0.jar"),
      logsDir: null,
    };
  }
}

module.exports = {
  parseProperties,
  writeLowCodeProperties,
  isWritable,
  ensureWritableEngineDir,
};
