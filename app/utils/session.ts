/**
 * Session Management Utilities
 * Handles secure storage and retrieval of user session data
 */

export interface SessionData {
  userId: string;
  email: string;
  token: string;
  timestamp: string;
}

/**
 * Store session data securely using Electron safeStorage
 * @param sessionData - User session data to store
 * @returns Promise<boolean> - Success status
 */
export async function storeSession(sessionData: SessionData): Promise<boolean> {
  try {
    if (!globalThis.electronAPI?.storeSession) {
      console.error('Electron API not available');
      return false;
    }

    const result = await globalThis.electronAPI.storeSession(sessionData);
    return result.success;
  } catch (error) {
    console.error('Failed to store session:', error);
    return false;
  }
}

/**
 * Retrieve stored session data
 * @returns Promise<SessionData | null> - Session data or null if not found
 */
export async function getSession(): Promise<SessionData | null> {
  try {
    if (!globalThis.electronAPI?.getSession) {
      console.error('Electron API not available');
      return null;
    }

    const result = await globalThis.electronAPI.getSession();
    return result.success ? result.data : null;
  } catch (error) {
    console.error('Failed to retrieve session:', error);
    return null;
  }
}

/**
 * Clear stored session data (logout)
 * @returns Promise<boolean> - Success status
 */
export async function clearSession(): Promise<boolean> {
  try {
    if (!globalThis.electronAPI?.clearSession) {
      console.error('Electron API not available');
      return false;
    }

    const result = await globalThis.electronAPI.clearSession();
    return result.success;
  } catch (error) {
    console.error('Failed to clear session:', error);
    return false;
  }
}

/**
 * Check if user has an active session
 * @returns Promise<boolean> - True if session exists and is valid
 */
export async function hasActiveSession(): Promise<boolean> {
  const session = await getSession();
  return session !== null;
}

/**
 * Validate session timestamp (optional - for session expiry)
 * @param session - Session data to validate
 * @param maxAgeHours - Maximum session age in hours (default: 24)
 * @returns boolean - True if session is still valid
 */
export function isSessionValid(session: SessionData | null, maxAgeHours: number = 24): boolean {
  if (!session?.timestamp) {
    return false;
  }

  const sessionTime = new Date(session.timestamp).getTime();
  const currentTime = Date.now();
  const ageHours = (currentTime - sessionTime) / (1000 * 60 * 60);

  return ageHours < maxAgeHours;
}
