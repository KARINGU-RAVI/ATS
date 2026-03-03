import React, { useEffect, useMemo, useRef, useState } from "react";
import { API_Services, setServiceBaseUrl } from "../services/common.services";
import { getSession } from "../utils/session";
import { fetchAppVersion } from "../utils/appVersion";
import { useToast } from "../context/ToastContext";
import { useAPI } from "../context/APIContext";
import {
  useSettings,
  buildInitialForm,
  type SettingsFormState,
} from "../context/SettingsContext";

interface SettingsPageProps {
  engineOn: boolean;
  engineLoading: boolean;
  handleEngineToggle: () => void;
  incognitoMode: boolean;
  setIncognitoMode: (enabled: boolean) => void;
  setEngineLoading: (loading: boolean) => void;
  onNavigate?: (page: string) => void;
}

type RaptorAttribute = {
  name: string;
  isIgnored: boolean;
};

type RaptorAttributesConfig = {
  name: string;
  description: string | null;
  raptorAttributeList: RaptorAttribute[];
};

const SettingsPage: React.FC<SettingsPageProps> = ({
  engineOn,
  engineLoading,
  handleEngineToggle,
  incognitoMode,
  setIncognitoMode,
  setEngineLoading,
  onNavigate,
}) => {
  const { addToast } = useToast();
  const { setKitapServerUrl } = useAPI();
  const { settings, setSettings } = useSettings();
  const addAttributeInputRef = useRef<HTMLInputElement | null>(null);
  const [previousServerUrl, setPreviousServerUrl] = useState<string>("");
  const [previousEnginePort, setPreviousEnginePort] = useState<string>("");
  const [previousHeadless, setPreviousHeadless] = useState<boolean>(false);
  const initialFormFromApi = useMemo(
    () => buildInitialForm(settings),
    [settings],
  );

  const [formState, setFormState] =
    useState<SettingsFormState>(initialFormFromApi);
  const [newAttributeName, setNewAttributeName] = useState("");
  const [newAttributeIgnored, setNewAttributeIgnored] = useState(false);
  const [cdpInput, setCdpInput] = useState("");
  const [cdpList, setCdpList] = useState<string[]>(() =>
    (initialFormFromApi.CDPUrls || "")
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter(Boolean),
  );
  // For editing custom attribute names
  const [editingAttr, setEditingAttr] = useState<{
    groupIdx: number;
    attrIdx: number;
    value: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("unknown");

  // Fetch app version on component mount
  useEffect(() => {
    const initAppVersion = async () => {
      const version = await fetchAppVersion();
      setAppVersion(version);
    };

    initAppVersion();
  }, []);

  // Sync form state when settings API response changes
  useEffect(() => {
    setFormState(initialFormFromApi);
    setPreviousServerUrl(initialFormFromApi.serverBaseUrl);
    setPreviousEnginePort(initialFormFromApi.enginePort);
    setPreviousHeadless(Boolean(initialFormFromApi.headless));
    setCdpList(
      (initialFormFromApi.CDPUrls || "")
        .split(/[\n,]/)
        .map((u) => u.trim())
        .filter(Boolean),
    );
  }, [initialFormFromApi]);

  const [customAttributeNames] = useState<Set<string>>(
    new Set(
      formState.raptorAttributesConfigDtoList[0]?.raptorAttributeList
        .slice(3) // Skip the first 3 default attributes
        .map((attr) => attr.name) || [],
    ),
  );

  const handleIncognitoToggle = () => {
    const newState = !incognitoMode;
    setIncognitoMode(newState);

    if (window.electron && window.electron.ipcRenderer) {
      window.electron.ipcRenderer.send("toggle-incognito-mode", {
        enabled: newState,
      });
    }
  };

  const setField = (key: keyof SettingsFormState, value: string | boolean) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleAttributeToggle = (groupIndex: number, attributeName: string) => {
    setFormState((prev) => {
      const updatedGroups = prev.raptorAttributesConfigDtoList.map(
        (group, idx) => {
          if (idx !== groupIndex) return group;

          return {
            ...group,
            raptorAttributeList: group.raptorAttributeList.map((attr) =>
              attr.name === attributeName
                ? { ...attr, isIgnored: !attr.isIgnored }
                : attr,
            ),
          };
        },
      );

      return { ...prev, raptorAttributesConfigDtoList: updatedGroups };
    });
  };

  const handleAddAttribute = () => {
    const trimmed = newAttributeName.trim();
    if (!trimmed) return;

    // Check for duplicates
    const allAttributeNames =
      formState.raptorAttributesConfigDtoList[0]?.raptorAttributeList.map(
        (attr) => attr.name,
      ) || [];

    if (allAttributeNames.includes(trimmed)) {
      addToast(`Attribute "${trimmed}" already exists.`, "warning");
      return;
    }

    setFormState((prev) => {
      if (!prev.raptorAttributesConfigDtoList.length) {
        return prev;
      }
      const updatedGroups = [...prev.raptorAttributesConfigDtoList];
      const firstGroup = updatedGroups[0];
      const updatedFirstGroup: RaptorAttributesConfig = {
        ...firstGroup,
        raptorAttributeList: [
          ...firstGroup.raptorAttributeList,
          { name: trimmed, isIgnored: newAttributeIgnored },
        ],
      };
      updatedGroups[0] = updatedFirstGroup;
      return { ...prev, raptorAttributesConfigDtoList: updatedGroups };
    });

    customAttributeNames.add(trimmed);
    setNewAttributeName("");
    setNewAttributeIgnored(false);
  };

  const handleRemoveAttribute = (groupIndex: number, attributeName: string) => {
    // Only allow removal of custom attributes (not the first 2 default ones)
    const group = formState.raptorAttributesConfigDtoList[groupIndex];
    const defaultCount = 2;
    if (
      group.raptorAttributeList.indexOf(
        group.raptorAttributeList.find((a) => a.name === attributeName)!,
      ) < defaultCount
    ) {
      return;
    }

    setFormState((prev) => {
      const updatedGroups = prev.raptorAttributesConfigDtoList.map(
        (group, idx) => {
          if (idx !== groupIndex) return group;
          return {
            ...group,
            raptorAttributeList: group.raptorAttributeList.filter(
              (attr) => attr.name !== attributeName,
            ),
          };
        },
      );
      return { ...prev, raptorAttributesConfigDtoList: updatedGroups };
    });

    customAttributeNames.delete(attributeName);
  };

  // Edit attribute name (custom only)
  const handleEditAttribute = (
    groupIndex: number,
    attrIdx: number,
    newName: string,
  ) => {
    setFormState((prev) => {
      const updatedGroups = prev.raptorAttributesConfigDtoList.map(
        (group, idx) => {
          if (idx !== groupIndex) return group;
          const updatedList = group.raptorAttributeList.map((attr, i) => {
            if (i !== attrIdx) return attr;
            return { ...attr, name: newName };
          });
          return { ...group, raptorAttributeList: updatedList };
        },
      );
      return { ...prev, raptorAttributesConfigDtoList: updatedGroups };
    });
  };

  const buildPayload = (state: SettingsFormState) => {
    return {
      serverBaseUrl: state.serverBaseUrl,
      enginePort: state.enginePort,
      sapEnginePort: state.sapEnginePort,
      sapDesktopExePath: state.sapDesktopExePath,
      sapDesktopServerName: state.sapDesktopServerName || null,
      sapDesktopUsername: state.sapDesktopUsername || null,
      sapDesktopPassword: state.sapDesktopPassword || null,
      CDPUrls: cdpList.length ? cdpList : null,
      organisationId: state.organisationId,
      createdBy: state.createdBy,
      headless: state.headless,
      standardScreenSize: false,
      createdAt: state.createdAt,
      raptorAttributesConfigDtoList: state.raptorAttributesConfigDtoList,
    };
  };

  const payloadPreview = useMemo(
    () => JSON.stringify(buildPayload(formState), null, 2),
    [formState, cdpList],
  );

  const addCdpUrl = () => {
    const url = cdpInput.trim();
    if (!url) return;
    if (cdpList.includes(url)) return;
    setCdpList((prev) => [...prev, url]);
    setCdpInput("");
  };

  const removeCdpUrl = (url: string) => {
    setCdpList((prev) => prev.filter((u) => u !== url));
  };

  const handleSave = async () => {
    const payload = buildPayload(formState);
    try {
      setSaving(true);
      const session = await getSession();
      const token = session?.token;
      if (!token) {
        console.warn("No auth token available to update settings");
        addToast("No authentication token available", "error");
        return;
      }

      // First, update settings via API

      // Keep global settings context in sync
      setSettings(buildInitialForm(formState));

      // After successful API call, check if server base URL, engine port, or headless changed
      const serverUrlChanged = formState.serverBaseUrl !== previousServerUrl;
      const enginePortChanged = formState.enginePort !== previousEnginePort;
      const headlessChanged = Boolean(formState.headless) !== previousHeadless;
      const needsEngineRestart =
        serverUrlChanged || enginePortChanged || headlessChanged;

      // If server URL changed, update the global API context
      if (serverUrlChanged) {
        try {
          const url = new URL(formState.serverBaseUrl);
          const baseUrl = `${url.protocol}//${url.host}`;
          setKitapServerUrl(formState.serverBaseUrl);
          setServiceBaseUrl(baseUrl);
          console.log("Server host changed to:", formState.serverBaseUrl);
        } catch (error) {
          console.warn("Invalid server URL format:", error);
        }
      }
      await API_Services.updateRaptorSettings(payload, token);
      addToast("Settings updated successfully", "success");

      // Then update engine properties if server URL or port changed
      if (needsEngineRestart && window.electronAPI?.updateProperties) {
        try {
          // Sync ALL engine defaults (including HEADLESS) before restart
          if (window.electronAPI?.syncEngineDefaults) {
            await window.electronAPI.syncEngineDefaults(formState);
          }

          await window.electronAPI.updateProperties({
            KITAP_SERVER_BASE_URL: formState.serverBaseUrl,
            LOWCODE_PORT: formState.enginePort,
          });
          console.log("Updated engine properties");

          // Finally, restart engine if it was running
          if (engineOn && window.electron?.toggleEngine) {
            addToast("Restarting engine with new settings...", "info");
            // Drive UI loader while restarting
            setEngineLoading(true);
            try {
              // Use explicit "stop" and "start" actions (not toggle)
              // to ensure deterministic restart, avoiding state sync issues
              const stopResult = await window.electron.toggleEngine({
                action: "stop",
                token: token?.trim(),
              });
              console.log("Engine stop result:", stopResult);

              // Wait for clean shutdown
              await new Promise((resolve) => setTimeout(resolve, 2000));

              // Explicitly start the engine
              const startResult = await window.electron.toggleEngine({
                action: "start",
                token: token?.trim(),
              });
              console.log("Engine start result:", startResult);

              if (startResult.success && startResult.running) {
                addToast("Engine restarted successfully", "success");
                // Sync App state with engine status
                if (typeof handleEngineToggle !== "undefined") {
                  // Trigger one toggle to sync the UI state if needed
                  // This ensures engineOn reflects actual engine state
                }
              } else {
                addToast(
                  "Engine restart failed: " +
                  (startResult.error || "Engine did not start"),
                  "error",
                );
              }
            } catch (restartError) {
              console.error("Engine restart exception:", restartError);
              addToast(
                "Engine restart exception: " + String(restartError),
                "error",
              );
            } finally {
              setEngineLoading(false);
            }
          }
        } catch (error) {
          console.error(
            "Failed to update properties or restart engine:",
            error,
          );
          addToast("Failed to apply engine configuration changes", "error");
        }
      }

      // Update previous values after successful save and configuration update
      setPreviousServerUrl(formState.serverBaseUrl);
      setPreviousEnginePort(formState.enginePort);
      setPreviousHeadless(Boolean(formState.headless));

      // Notify electron main (optional) to refresh any cached settings
      if (window.electron && window.electron.ipcRenderer) {
        window.electron.ipcRenderer.send("update-settings", payload);
      }
    } catch (err) {
      console.error("Failed to update raptor settings", err);
      addToast(
        err instanceof Error ? err.message : "Failed to update settings",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(payloadPreview);
    } catch (error) {
      console.warn("Unable to copy payload", error);
    }
  };

  return (
    <div className="flex-1 bg-slate-100 dark:bg-slate-950/70 p-8 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-slate-500 dark:text-slate-500">
              Control Center
            </p>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
              Settings
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Configure engine endpoints, SAP connectors, browser flags, and
              locator preferences.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs bg-slate-100 dark:bg-white/5 border border-slate-300 dark:border-white/10">
            v{appVersion}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-950/80 rounded-2xl shadow-xl shadow-slate-300/40 dark:shadow-black/40 border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  Connection Settings
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Primary Zyrix endpoints.
                </p>
              </div>
              <span className="text-xs px-3 py-1 rounded-full bg-amber-100/70 dark:bg-amber-400/10 border border-amber-300/60 dark:border-amber-300/20 text-amber-700 dark:text-amber-200">
                Required
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                  Server host
                </label>
                <input
                  value={formState.serverBaseUrl}
                  onChange={(e) => setField("serverBaseUrl", e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                  placeholder="https://dev-kitap.zyrix.ai/klabs/kitap/server/"
                />
              </div>

              <div>
                <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                  Port
                </label>
                <input
                  value={formState.enginePort}
                  onChange={(e) => setField("enginePort", e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                  placeholder="8088"
                />
              </div>

              <div>
                <div className="mt-6">
                  {" "}
                  <label className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-200">
                    <span>Headless mode</span>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-sky-500"
                      checked={formState.headless}
                      onChange={(e) => setField("headless", e.target.checked)}
                    />
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Enable for lightweight runs; disable when you need to see
                    the UI during automation.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-950/80 rounded-2xl shadow-xl shadow-slate-300/40 dark:shadow-black/40 border border-slate-200 dark:border-white/10 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  SAP Desktop Connector
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Provide the executable path and credentials for SAP GUI runs.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                  SAP Desktop Exe Path
                </label>
                <input
                  value={formState.sapDesktopExePath}
                  onChange={(e) =>
                    setField("sapDesktopExePath", e.target.value)
                  }
                  className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                  placeholder="C:\\Program Files\\SAP\\SAPgui\\saplogon.exe"
                />
              </div>

              <div>
                <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                  SAP Port
                </label>
                <input
                  value={formState.sapEnginePort}
                  onChange={(e) => setField("sapEnginePort", e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                  placeholder="Optional"
                />
              </div>

              <div>
                <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                  SAP Desktop Server Name
                </label>
                <input
                  value={formState.sapDesktopServerName}
                  onChange={(e) =>
                    setField("sapDesktopServerName", e.target.value)
                  }
                  className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                  placeholder="Optional"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                    SAP Username
                  </label>
                  <input
                    value={formState.sapDesktopUsername}
                    onChange={(e) =>
                      setField("sapDesktopUsername", e.target.value)
                    }
                    className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label className="text-xs uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500">
                    SAP Password
                  </label>
                  <input
                    type="password"
                    value={formState.sapDesktopPassword}
                    onChange={(e) =>
                      setField("sapDesktopPassword", e.target.value)
                    }
                    className="mt-2 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                    placeholder="Optional"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-950/80 rounded-2xl shadow-xl shadow-slate-300/40 dark:shadow-black/40 border border-slate-200 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                User-defined attributes
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Choose which attributes to ignore while generating locators. Use
                = preferred, Ignore = skip.
              </p>
            </div>
          </div>

          {formState.raptorAttributesConfigDtoList.map((group, groupIndex) => (
            <div key={group.name} className="space-y-3">
              <div className="space-y-2">
                {group.raptorAttributeList.map((attr, attrIdx) => {
                  const isCustom = attrIdx >= 2;
                  const isEditing =
                    editingAttr &&
                    editingAttr.groupIdx === groupIndex &&
                    editingAttr.attrIdx === attrIdx;
                  return (
                    <div
                      key={`${group.name}-${attr.name}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/40 px-4 py-3"
                    >
                      {isEditing ? (
                        <input
                          className="text-sm font-medium text-slate-800 dark:text-slate-100 bg-transparent border-b border-sky-400 focus:outline-none focus:border-emerald-500 px-1 mr-2"
                          value={editingAttr.value}
                          autoFocus
                          onChange={(e) =>
                            setEditingAttr({
                              ...editingAttr,
                              value: e.target.value,
                            })
                          }
                          onBlur={() => {
                            if (
                              editingAttr.value.trim() &&
                              editingAttr.value !== attr.name
                            ) {
                              handleEditAttribute(
                                groupIndex,
                                attrIdx,
                                editingAttr.value.trim(),
                              );
                            }
                            setEditingAttr(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              if (
                                editingAttr.value.trim() &&
                                editingAttr.value !== attr.name
                              ) {
                                handleEditAttribute(
                                  groupIndex,
                                  attrIdx,
                                  editingAttr.value.trim(),
                                );
                              }
                              setEditingAttr(null);
                            } else if (e.key === "Escape") {
                              setEditingAttr(null);
                            }
                          }}
                        />
                      ) : (
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                          {attr.name}
                        </span>
                      )}
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            {attr.isIgnored ? "Ignore" : "Use"}
                          </label>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              className="sr-only peer"
                              checked={attr.isIgnored}
                              onChange={() =>
                                handleAttributeToggle(groupIndex, attr.name)
                              }
                            />
                            <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-sky-500/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-400 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500"></div>
                          </label>
                        </div>
                        {isCustom && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingAttr({
                                  groupIdx: groupIndex,
                                  attrIdx,
                                  value: attr.name,
                                })
                              }
                              className="p-1.5 rounded-lg hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 transition"
                              title="Edit attribute"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="h-4 w-4"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M15.232 5.232l3.536 3.536M9 13l6.293-6.293a1 1 0 011.414 0l1.586 1.586a1 1 0 010 1.414L12 16H9v-3z"
                                />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveAttribute(groupIndex, attr.name)
                              }
                              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition"
                              title="Remove attribute"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="h-4 w-4"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-dashed border-slate-300 dark:border-white/10 bg-slate-50/80 dark:bg-slate-900/40 p-4 space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Add custom attributes to prioritize or ignore during locator
                  generation. Duplicate names are not allowed.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    ref={addAttributeInputRef}
                    value={newAttributeName}
                    onChange={(e) => setNewAttributeName(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                    placeholder="Attribute name"
                  />
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-sky-500"
                        checked={newAttributeIgnored}
                        onChange={(e) =>
                          setNewAttributeIgnored(e.target.checked)
                        }
                      />
                      Ignore
                    </label>
                    <button
                      type="button"
                      onClick={handleAddAttribute}
                      className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={!newAttributeName.trim()}
                    >
                      Add Custom
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-950/80 rounded-2xl shadow-xl shadow-slate-300/40 dark:shadow-black/40 border border-slate-200 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-end">
            {/* <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                Form payload preview
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                This is what will be sent to the main process / backend.
              </p>
            </div> */}
            <div className="flex items-center gap-2">
              {/* <button
                onClick={copyPayload}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Copy JSON
              </button> */}
              <button
                onClick={() => onNavigate?.("recorder")}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Updating…" : "Update"}
              </button>
            </div>
          </div>

          {/* <pre className="w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10 bg-slate-900 text-slate-100 text-xs p-4 shadow-inner">
            {payloadPreview}
          </pre> */}
        </div>

        {/* Footer with Version */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-end text-xs text-slate-500 dark:text-slate-400">
            <span>v{appVersion}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
