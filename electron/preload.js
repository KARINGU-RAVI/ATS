const { contextBridge, ipcRenderer } = require("electron");

// Keep a map so off() works correctly
const listeners = new Map();

contextBridge.exposeInMainWorld("electron", {
  // ----- recorder controls -----
  startRecording: (options) => ipcRenderer.send("start-recording", options),
  // Kept for compatibility; UI will prefer pause/resume
  stopRecording: () => ipcRenderer.send("stop-recording"),
  pauseRecording: () => ipcRenderer.send("pause-recording"),
  resumeRecording: () => ipcRenderer.send("resume-recording"),

  play: (steps) => ipcRenderer.send("play-steps", steps),
  playRecording: (filePath) => ipcRenderer.send("play-recording", filePath),
  stopPlay: () => ipcRenderer.send("stop-play"),
  navigate: (url) => ipcRenderer.send("navigate", url),
  browserBack: () => ipcRenderer.send("browser-back"),
  browserForward: () => ipcRenderer.send("browser-forward"),
  browserRefresh: () => ipcRenderer.send("browser-refresh"),
  publish: (data) => ipcRenderer.invoke("publish-recording", data),
  toggleEngine: (action) => ipcRenderer.invoke("engine-toggle", action),
  getEngineStatus: () => ipcRenderer.invoke("engine-status"),

  setLeftPanelVisible: (visible, width) =>
    ipcRenderer.send("left-panel-visibility", { visible, width }),

  toggleBrowserView: (show) =>
    ipcRenderer.send("toggle-browser-view", { show }),

  clearBrowserView: () => ipcRenderer.send("clear-browser-view"),

  // Tab management
  focusTab: (tabId) => ipcRenderer.send("focus-tab", tabId),
  closeTab: (tabId) => ipcRenderer.send("close-tab", tabId),

  // ----- SAFE IPC EVENT API -----
  on: (channel, cb) => {
    // Remove existing listener before adding new one to prevent memory leaks
    const existing = listeners.get(cb);
    if (existing) {
      ipcRenderer.removeListener(channel, existing);
    }

    const wrapped = (_event, payload) => cb(payload);
    listeners.set(cb, wrapped);
    ipcRenderer.on(channel, wrapped);
  },

  off: (channel, cb) => {
    const wrapped = listeners.get(cb);
    if (wrapped) {
      ipcRenderer.removeListener(channel, wrapped);
      listeners.delete(cb);
    }
  },

  // Add cleanup method for removing all listeners
  removeAllListeners: (channel) => {
    listeners.forEach((wrapped, cb) => {
      ipcRenderer.removeListener(channel, wrapped);
    });
    listeners.clear();
  },

  invoke: (channel, data) => ipcRenderer.invoke(channel, data),
  send: (channel, data) => ipcRenderer.send(channel, data),
});

// Expose secure session API for authentication
contextBridge.exposeInMainWorld("electronAPI", {
  storeSession: (sessionData) =>
    ipcRenderer.invoke("store-session", sessionData),
  getSession: () => ipcRenderer.invoke("get-session"),
  clearSession: () => ipcRenderer.invoke("clear-session"),
  getMachineUUID: () => ipcRenderer.invoke("get-machine-uuid"),
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  updateProperties: (updates) =>
    ipcRenderer.invoke("update-lowcode-properties", updates),
  syncEngineDefaults: (settingsFormState) =>
    ipcRenderer.invoke("sync-engine-defaults", settingsFormState),
  refreshBrowserViewBounds: () =>
    ipcRenderer.invoke("refresh-browser-view-bounds"),
  // Generic IPC invoker for settings and other handlers
  invokeIPC: (channel, data) => ipcRenderer.invoke(channel, data),
});

// Signal renderer that Electron bridge is ready
window.dispatchEvent(new CustomEvent("electron-ready"));
