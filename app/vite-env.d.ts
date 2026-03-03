/// <reference types="vite/client" />

interface Window {
  electron?: {
    on: (channel: string, callback: (data: any) => void) => void;
    off: (channel: string, callback: (data: any) => void) => void;
    startRecording: () => void;
    pauseRecording: () => void;
    resumeRecording: () => void;
    stopRecording: () => void;
    navigate: (url: string) => void;
    setLeftPanelVisible: (visible: boolean, width: number) => void;
    toggleEngine: (action: "start" | "stop") => Promise<{
      success: boolean;
      running: boolean;
      sap?: boolean;
      java?: boolean;
      error?: string;
    }>;
  };
}
