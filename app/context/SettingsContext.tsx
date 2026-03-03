import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { API_Services, setServiceBaseUrl } from "../services/common.services";
import { getSession } from "../utils/session";
import { useAPI } from "./APIContext";

// Shape reused from SettingsPage
export type RaptorAttribute = {
  name: string;
  isIgnored: boolean;
};

export type RaptorAttributesConfig = {
  name: string;
  description: string | null;
  raptorAttributeList: RaptorAttribute[];
};

export type SettingsFormState = {
  serverBaseUrl: string;
  enginePort: string;
  sapEnginePort: string;
  sapDesktopExePath: string;
  sapDesktopServerName: string;
  sapDesktopUsername: string;
  sapDesktopPassword: string;
  CDPUrls: string;
  organisationId: string;
  createdBy: string;
  headless: boolean;
  standardScreenSize: boolean;
  createdAt: number;
  raptorAttributesConfigDtoList: RaptorAttributesConfig[];
};

const defaultForm: SettingsFormState = {
  serverBaseUrl: "https://dev-kitap.zyrix.ai/klabs/kitap/server/",
  enginePort: "8088",
  sapEnginePort: "",
  sapDesktopExePath: "",
  sapDesktopServerName: "",
  sapDesktopUsername: "",
  sapDesktopPassword: "",
  CDPUrls: "https://reuat01pos.sandbox.operatic.io",
  organisationId: "2",
  createdBy: "lakshminarayana.g@kairostech.com",
  headless: false,
  standardScreenSize: false,
  createdAt: 1767768694631,
  raptorAttributesConfigDtoList: [
    {
      name: "config1",
      description: "Default attribute preferences",
      raptorAttributeList: [],
    },
  ],
};

const buildInitialForm = (settings?: any): SettingsFormState => {
  const cdpValue = Array.isArray(settings?.CDPUrls)
    ? settings.CDPUrls.join(",")
    : settings?.CDPUrls;

  return {
    serverBaseUrl: settings?.serverBaseUrl || defaultForm.serverBaseUrl,
    enginePort: settings?.enginePort || defaultForm.enginePort,
    sapEnginePort: settings?.sapEnginePort || defaultForm.sapEnginePort,
    sapDesktopExePath:
      settings?.sapDesktopExePath || defaultForm.sapDesktopExePath,
    sapDesktopServerName:
      settings?.sapDesktopServerName || defaultForm.sapDesktopServerName,
    sapDesktopUsername:
      settings?.sapDesktopUsername || defaultForm.sapDesktopUsername,
    sapDesktopPassword:
      settings?.sapDesktopPassword || defaultForm.sapDesktopPassword,
    CDPUrls: cdpValue || defaultForm.CDPUrls,
    organisationId: settings?.organisationId || defaultForm.organisationId,
    createdBy: settings?.createdBy || defaultForm.createdBy,
    headless: settings?.headless ?? defaultForm.headless,
    standardScreenSize:
      settings?.standardScreenSize ?? defaultForm.standardScreenSize,
    createdAt: settings?.createdAt || defaultForm.createdAt,
    raptorAttributesConfigDtoList:
      settings?.raptorAttributesConfigDtoList ||
      defaultForm.raptorAttributesConfigDtoList,
  };
};

interface SettingsContextType {
  settings: SettingsFormState;
  loading: boolean;
  refreshSettings: () => Promise<void>;
  setSettings: (next: SettingsFormState) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(
  undefined,
);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [settings, setSettings] = useState<SettingsFormState>(defaultForm);
  const [loading, setLoading] = useState(false);
  const { setBaseUrl, setKitapServerUrl } = useAPI();

  // Load persisted settings from Electron
  const loadPersistedSettings = useCallback(async () => {
    try {
      if (window.electronAPI?.invokeIPC) {
        const persistedSettings =
          await window.electronAPI.invokeIPC("load-settings");
        if (persistedSettings) {
          const newSettings = buildInitialForm(persistedSettings);
          setSettings(newSettings);
          console.log("Loaded persisted settings from userData directory");

          // Keep global API URLs in sync with settings
          if (newSettings.serverBaseUrl) {
            try {
              const url = new URL(newSettings.serverBaseUrl);
              const base = `${url.protocol}//${url.host}`;
              setKitapServerUrl(newSettings.serverBaseUrl);
              setBaseUrl(base);
              setServiceBaseUrl(base);
            } catch (error) {
              console.warn("Invalid server base URL from settings:", error);
            }
          }

          // Sync engine defaults with settings state
          if (window.electronAPI?.syncEngineDefaults) {
            try {
              await window.electronAPI.syncEngineDefaults(newSettings);
              console.log("Engine defaults synced with settings");
            } catch (error) {
              console.error("Failed to sync engine defaults:", error);
            }
          }
        }
      }
    } catch (error) {
      console.warn("Failed to load persisted settings, using defaults:", error);
    }
  }, [setBaseUrl, setKitapServerUrl]);

  const refreshSettings = useCallback(async () => {
    try {
      setLoading(true);
      const session = await getSession();
      if (!session?.token) {
        console.warn("No token available for settings API call");
        return;
      }
      const response = await API_Services.getRaptorSettings(session.token);
      if (response?.data) {
        const newSettings = buildInitialForm(response.data);
        // Check if raptorAttributesConfigDtoList is empty and set default if needed
        if (
          !newSettings.raptorAttributesConfigDtoList ||
          newSettings.raptorAttributesConfigDtoList.length === 0
        ) {
          newSettings.raptorAttributesConfigDtoList = [
            {
              name: "config1",
              description: "Default attribute preferences",
              raptorAttributeList: [],
            },
          ];
          console.log(
            "Setting default raptorAttributesConfigDtoList as API response was empty",
          );
        }

        setSettings(newSettings);

        // Keep global API URLs in sync with settings
        if (newSettings.serverBaseUrl) {
          try {
            const url = new URL(newSettings.serverBaseUrl);
            const base = `${url.protocol}//${url.host}`;
            setKitapServerUrl(newSettings.serverBaseUrl);
            setBaseUrl(base);
            setServiceBaseUrl(base);
          } catch (error) {
            console.warn("Invalid server base URL from settings:", error);
          }
        }

        // Sync engine defaults with settings state
        if (window.electronAPI?.syncEngineDefaults) {
          try {
            await window.electronAPI.syncEngineDefaults(newSettings);
            console.log("Engine defaults synced with settings");
          } catch (error) {
            console.error("Failed to sync engine defaults:", error);
          }
        }

        // Save settings to persisted storage
        if (window.electronAPI?.invokeIPC) {
          try {
            await window.electronAPI.invokeIPC("save-settings", newSettings);
            console.log("Settings saved to userData directory");
          } catch (error) {
            console.error("Failed to save settings to storage:", error);
          }
        }
      }
    } catch (error) {
      console.error("Failed to fetch raptor settings:", error);
    } finally {
      setLoading(false);
    }
  }, [setBaseUrl, setKitapServerUrl]);

  // Load persisted settings on initial mount
  useEffect(() => {
    loadPersistedSettings();
  }, [loadPersistedSettings]);

  // Refresh from API after persisted settings are loaded
  useEffect(() => {
    const timer = setTimeout(() => {
      refreshSettings();
    }, 500);

    return () => clearTimeout(timer);
  }, [refreshSettings]);

  return (
    <SettingsContext.Provider
      value={{ settings, loading, refreshSettings, setSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = (): SettingsContextType => {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return ctx;
};

export { defaultForm, buildInitialForm };
