/**
 * Fetches the application version from Electron API
 * @returns Promise<string> - The app version or "unknown" if fetch fails
 */
export const fetchAppVersion = async (): Promise<string> => {
  try {
    if (globalThis.electronAPI?.getAppVersion) {
      const result = await globalThis.electronAPI.getAppVersion();
      if (result?.success && result.version) {
        return result.version;
      }
    }
  } catch (error) {
    console.warn("Failed to fetch app version:", error);
  }
  return "unknown";
};
