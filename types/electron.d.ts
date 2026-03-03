export {};

declare global {
  interface Window {
    electron: {
      navigate: (url: string) => void;
      startRecording: (options?: { multiTab?: boolean }) => void;
      // Kept for compatibility; prefer pause/resume in UI
      stopRecording: () => void;
      pauseRecording: () => void;
      resumeRecording: () => void;
      play: (steps?: any[]) => void;
      playRecording: (filePath: string) => void;
      stopPlay: () => void;
      publish: (data: any) => Promise<any>;
      toggleEngine: (action: string) => Promise<any>;
      getEngineStatus: () => Promise<any>;
      setLeftPanelVisible: (visible: boolean, width: number) => void;
      toggleBrowserView: (show: boolean) => void;
      focusTab: (tabId: number) => void;
      on: (channel: string, callback: (data: any) => void) => void;
      off: (channel: string, callback: (data: any) => void) => void;
    };
    electronAPI: {
      storeSession: (sessionData: any) => Promise<{ success: boolean; error?: string }>;
      getSession: () => Promise<{ success: boolean; data?: any; error?: string }>;
      clearSession: () => Promise<{ success: boolean; error?: string }>;
      getMachineUUID: () => Promise<{ success: boolean; uuid?: string; error?: string }>;
      refreshBrowserViewBounds: () => Promise<{ success: boolean; error?: string }>;
    };
  }
}
