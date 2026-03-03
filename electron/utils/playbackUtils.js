const { normalizeSteps, buildContext } = require("../recorder/normalizeSteps");
const fs = require("fs");
const path = require("path");
const os = require("os");

/**
 * Sleep helper
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Waits for webContents to load
 * @param {object} wc - WebContents object
 * @param {number} timeout - Timeout in milliseconds (default 15000)
 * @returns {Promise<void>}
 */
function waitForLoad(wc, timeout = 15000) {
  return new Promise((resolve) => {
    let done = false;
    const onFinish = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    };
    const onFail = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    };
    const cleanup = () => {
      wc.removeListener("did-finish-load", onFinish);
      wc.removeListener("did-fail-load", onFail);
    };
    wc.once("did-finish-load", onFinish);
    wc.once("did-fail-load", onFail);
    setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    }, timeout);
  });
}

/**
 * Saves recording steps to file
 * @param {array} steps - Recording steps
 * @param {string} recordingsDir - Output directory
 * @param {object} logger - Logger instance
 * @returns {object} - Paths to saved files
 */
async function saveRecording(steps, recordingsDir, logger = {}) {
  const L = logger.info
    ? logger
    : { info: () => {}, warn: () => {}, error: () => {} };

  let currentPath = null;
  let structuredPath = null;
  let contextPath = null;

  try {
    if (!Array.isArray(steps) || steps.length === 0) {
      L.warn("saveRecording: no steps captured, skipping save");
      return { currentPath, structuredPath, contextPath };
    }

    if (!fs.existsSync(recordingsDir)) {
      fs.mkdirSync(recordingsDir, { recursive: true });
    }

    // ---------- RAW ----------
    currentPath = path.join(recordingsDir, "current.json");
    fs.writeFileSync(currentPath, JSON.stringify(steps, null, 2));

    // ---------- STRUCTURED ----------
    const structuredSteps = normalizeSteps(steps);
    const context = buildContext(structuredSteps);

    structuredPath = path.join(recordingsDir, "structured-steps.json");
    contextPath = path.join(recordingsDir, "context.json");

    fs.writeFileSync(structuredPath, JSON.stringify(structuredSteps, null, 2));
    fs.writeFileSync(contextPath, JSON.stringify(context, null, 2));

    L.info("🧠 AI structured steps saved:", structuredPath);
  } catch (err) {
    L.error("saveRecording: primary save failed", err);

    // ---------- FALLBACK ----------
    try {
      const fallbackDir = path.join(os.tmpdir(), "ats-recordings");
      fs.mkdirSync(fallbackDir, { recursive: true });

      currentPath = path.join(fallbackDir, "current.json");
      structuredPath = path.join(fallbackDir, "structured-steps.json");
      contextPath = path.join(fallbackDir, "context.json");

      fs.writeFileSync(currentPath, JSON.stringify(steps, null, 2));

      const structuredSteps = normalizeSteps(steps);
      const context = buildContext(structuredSteps);

      fs.writeFileSync(
        structuredPath,
        JSON.stringify(structuredSteps, null, 2)
      );
      fs.writeFileSync(contextPath, JSON.stringify(context, null, 2));

      L.info("💾 Saved to fallback path:", fallbackDir);
    } catch (e) {
      L.error("saveRecording: fallback save also failed", e);
    }
  }

  return { currentPath, structuredPath, contextPath };
}

/**
 * Plays a sequence of recorded steps
 * @param {array} stepsToPlay - Steps to play
 * @param {object} view - BrowserView object
 * @param {object} mainWindow - Main window object
 * @param {object} state - Playback state { isPlaying, cancelPlay }
 * @param {object} logger - Logger instance
 * @returns {Promise<void>}
 */
async function playSteps(stepsToPlay, view, mainWindow, state, logger = {}) {
  const L = logger.debug
    ? logger
    : { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

  if (!view || !mainWindow) return;
  if (!Array.isArray(stepsToPlay) || stepsToPlay.length === 0) {
    L.info("playSteps: nothing to play");
    return;
  }
  if (state.isPlaying) {
    L.info("playSteps: already playing — ignoring new request");
    return;
  }

  // work from a snapshot so newly-recorded steps won't extend the run
  const list = stepsToPlay.slice();

  // temporarily disable recording to avoid capturing playback actions
  const wasRecording = state.isRecording;
  state.isRecording = false;

  state.isPlaying = true;
  state.cancelPlay = false;
  if (mainWindow && mainWindow.webContents)
    mainWindow.webContents.send("play-started");

  try {
    for (const step of list) {
      if (state.cancelPlay) break;
      L.debug("playSteps: executing step", step);

      if (step.type === "navigate" && step.url) {
        try {
          await view.webContents.loadURL(step.url);
          await waitForLoad(view.webContents).catch(() => {});
        } catch (e) {
          L.warn("playSteps: navigation failed", e);
        }
      } else if (step.type === "click" && step.selector) {
        const sel = JSON.stringify(step.selector);
        try {
          await view.webContents.executeJavaScript(`
            (function(){
              const el = document.querySelector(${sel});
              if (!el) return false;
              el.scrollIntoView({behavior:'auto', block:'center'});
              el.click();
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: click failed", e);
        }
      } else if (step.type === "input" && step.selector) {
        const sel = JSON.stringify(step.selector);
        const val = JSON.stringify(step.value ?? "");
        try {
          await view.webContents.executeJavaScript(`
            (function(){
              const el = document.querySelector(${sel});
              if (!el) return false;
              el.focus();
              el.value = ${val};
              const evt = new Event('input', { bubbles: true });
              el.dispatchEvent(evt);
              return true;
            })()
          `);
        } catch (e) {
          L.warn("playSteps: input failed", e);
        }
      } else {
        try {
          view.webContents.send("perform-action", step);
        } catch (e) {
          L.warn("playSteps: perform-action failed", e);
        }
      }

      const delay = typeof step.delay === "number" ? step.delay : 300;
      await sleep(delay);
    }
  } catch (err) {
    L.error("playSteps failed", err);
  } finally {
    state.isPlaying = false;
    state.cancelPlay = false;
    state.isRecording = wasRecording;
    if (mainWindow && mainWindow.webContents)
      mainWindow.webContents.send("play-stopped");
  }
}

module.exports = {
  sleep,
  waitForLoad,
  saveRecording,
  playSteps,
};
