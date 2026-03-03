const path = require("path");
const fs = require("fs");

/**
 * Resolves the first existing path from a list of candidates
 * @param {string[]} possiblePaths - Array of paths to check
 * @returns {string|null} - First existing path or null
 */
function resolveExistingPath(possiblePaths) {
  for (const p of possiblePaths) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

/**
 * Resolves application icon path depending on platform
 * @param {object} logger - Logger instance with info, warn methods
 * @returns {string|null} - Path to icon file or null if none found
 */
function resolveAppIconPath(logger = {}) {
  const L = logger.info ? logger : { info: () => {}, warn: () => {} };
  const { app } = require("electron");

  const appPath = app.getAppPath ? app.getAppPath() : __dirname;
  const resPath = process.resourcesPath || "";
  const isWin = process.platform === "win32";
  const isMac = process.platform === "darwin";

  const candidates = [];

  if (isWin) {
    candidates.push(
      path.join(appPath, "engine", "app-icon.ico"),
      path.join(appPath, "engine", "icon.ico"),
      path.join(appPath, "engine", "ats.ico"),
      path.join(__dirname, "../engine", "app-icon.ico"),
      path.join(__dirname, "../engine", "icon.ico"),
      path.join(__dirname, "../engine", "ats.ico"),
      path.join(resPath, "engine", "app-icon.ico"),
      path.join(resPath, "engine", "icon.ico"),
      path.join(resPath, "engine", "ats.ico"),
      path.join(__dirname, "../public", "icon.ico"),
      path.join(__dirname, "../public", "favicon.ico")
    );
  } else if (isMac) {
    candidates.push(
      path.join(appPath, "engine", "app-icon.icns"),
      path.join(appPath, "engine", "icon.icns"),
      path.join(appPath, "engine", "ats.icns"),
      path.join(__dirname, "../engine", "app-icon.icns"),
      path.join(__dirname, "../engine", "icon.icns"),
      path.join(__dirname, "../engine", "ats.icns"),
      path.join(resPath, "engine", "app-icon.icns"),
      path.join(resPath, "engine", "icon.icns"),
      path.join(resPath, "engine", "ats.icns")
    );
  } else {
    candidates.push(
      path.join(appPath, "engine", "app-icon.png"),
      path.join(appPath, "engine", "icon.png"),
      path.join(appPath, "engine", "ats.png"),
      path.join(__dirname, "../engine", "app-icon.png"),
      path.join(__dirname, "../engine", "icon.png"),
      path.join(__dirname, "../engine", "ats.png"),
      path.join(resPath, "engine", "app-icon.png"),
      path.join(resPath, "engine", "icon.png"),
      path.join(resPath, "engine", "ats.png"),
      path.join(__dirname, "../public", "icon.png")
    );
  }

  const found = resolveExistingPath(candidates);
  if (found) {
    L.info("Using application icon:", found);
  } else {
    L.warn("No application icon found in common locations; using default.");
  }
  return found;
}

/**
 * Resolves engine resource paths (works in dev and packaged)
 * @param {object} logger - Logger instance with debug, info methods
 * @returns {object} - Object with engineDir, engineExe, javaJar, and candidate paths
 */
function resolveEnginePaths(logger = {}) {
  const L = logger.debug ? logger : { debug: () => {}, error: () => {} };
  const { app } = require("electron");

  const appPath = app.getAppPath ? app.getAppPath() : __dirname;
  const resPath = process.resourcesPath || "";

  const engineDirCandidates = [
    path.join(appPath, "engine"),
    path.join(__dirname, "../engine"),
    path.join(resPath, "engine"),
    path.join(resPath, "app.asar.unpacked", "engine"),
    path.join(resPath, "app", "engine"),
    path.join(appPath, "..", "engine"),
  ];

  L.debug("Engine dir candidates:", engineDirCandidates);

  const engineExeCandidates = engineDirCandidates.map((d) =>
    path.join(d, "kitap-sap-engine.exe")
  );

  const javaJarCandidates = engineDirCandidates.map((d) =>
    path.join(d, "low-code-framework-SNAPSHOT-1.0.jar")
  );

  const engineExe = resolveExistingPath(engineExeCandidates);
  const javaJar = resolveExistingPath(javaJarCandidates);
  const engineDir = engineExe
    ? path.dirname(engineExe)
    : resolveExistingPath(engineDirCandidates);

  L.debug("Resolved engine paths:", { engineExe, javaJar, engineDir });

  return {
    engineDir,
    engineExe,
    javaJar,
    engineDirCandidates,
    engineExeCandidates,
    javaJarCandidates,
  };
}

module.exports = {
  resolveExistingPath,
  resolveAppIconPath,
  resolveEnginePaths,
};
