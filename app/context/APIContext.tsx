import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";

interface APIContextType {
  baseUrl: string;
  setBaseUrl: (url: string) => void;
  kitapServerUrl: string;
  setKitapServerUrl: (url: string) => void;
}

const APIContext = createContext<APIContextType | undefined>(undefined);

// Default base URL
const DEFAULT_BASE_URL = "https://kitap.zyrix.ai";
const DEFAULT_KITAP_SERVER_URL = "https://kitap.zyrix.ai/klabs/kitap/server";

export const APIProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [baseUrl, setBaseUrlState] = useState<string>(DEFAULT_BASE_URL);
  const [kitapServerUrl, setKitapServerUrlState] = useState<string>(
    DEFAULT_KITAP_SERVER_URL
  );

  // Initialize from session storage if available
  useEffect(() => {
    const initializeFromSession = async () => {
      try {
        if (globalThis.electronAPI?.getSession) {
          const session = await globalThis.electronAPI.getSession();
          console.log(session, "session");
          if (session?.kitapServerUrl) {
            setKitapServerUrlState(session.kitapServerUrl);
            // Extract base URL from kitap server URL
            // e.g., "https://dev-kitap.zyrix.ai/klabs/kitap/server" -> "https://dev-kitap.zyrix.ai"
            const url = new URL(session.kitapServerUrl);
            const base = `${url.protocol}//${url.host}`;
            setBaseUrlState(base);
          }
        }
      } catch (error) {
        console.warn("Failed to initialize API context from session:", error);
      }
    };

    initializeFromSession();
  }, []);

  const setBaseUrl = useCallback((url: string) => {
    setBaseUrlState(url);
  }, []);

  const setKitapServerUrl = useCallback((url: string) => {
    setKitapServerUrlState(url);
    // Also update baseUrl when kitap server URL changes
    try {
      const urlObj = new URL(url);
      const base = `${urlObj.protocol}//${urlObj.host}`;
      setBaseUrlState(base);
    } catch (error) {
      console.warn("Invalid URL format:", error);
    }
  }, []);

  return (
    <APIContext.Provider
      value={{ baseUrl, setBaseUrl, kitapServerUrl, setKitapServerUrl }}
    >
      {children}
    </APIContext.Provider>
  );
};

export const useAPI = (): APIContextType => {
  const context = useContext(APIContext);
  if (!context) {
    throw new Error("useAPI must be used within an APIProvider");
  }
  return context;
};
