import React, { useState, useEffect, useRef } from "react";
import { API_Services } from "../services/common.services";
import { useToast } from "../context/ToastContext";

interface AUT {
  id: number;
  name: string;
  description: string;
  type: string;
  path: string;
  noOfTestCases: number;
  createdBy: string;
  createdAt: number;
}

interface PublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  token?: string;
  steps?: any[];
  appType?: string | null;
}

const PublishModal: React.FC<PublishModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  token,
  steps = [],
  appType,
}) => {
  const { addToast } = useToast();
  const [testCaseName, setTestCaseName] = useState("");
  const [selectedAUT, setSelectedAUT] = useState<AUT | null>(null);
  const [autSearch, setAutSearch] = useState("");
  const [auts, setAuts] = useState<AUT[]>([]);
  const [filteredAuts, setFilteredAuts] = useState<AUT[]>([]);
  const [autLoading, setAutLoading] = useState(false);
  const [autError, setAutError] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const autInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fetch AUTs on component mount or when modal opens
  useEffect(() => {
    if (!isOpen) return;

    const fetchAUTs = async () => {
      setAutLoading(true);
      setAutError(null);
      try {
        const response = await API_Services.getAUTs(token);
        const autList = response.data?.autResponseWithPaths || [];
        setAuts(autList);
        setFilteredAuts(autList);
      } catch (error) {
        console.error("Failed to fetch AUTs:", error);
        setAutError("Failed to load AUTs. Please try again.");
      } finally {
        setAutLoading(false);
      }
    };

    fetchAUTs();
  }, [isOpen, token]);

  // Filter AUTs based on search input
  useEffect(() => {
    const filtered = auts.filter(
      (aut) =>
        aut.name.toLowerCase().includes(autSearch.toLowerCase()) ||
        aut.path.toLowerCase().includes(autSearch.toLowerCase()),
    );
    setFilteredAuts(filtered);
  }, [autSearch, auts]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        autInputRef.current &&
        !autInputRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleAutSelect = (aut: AUT) => {
    setSelectedAUT(aut);
    setAutSearch(aut.name);
    setShowDropdown(false);
  };

  const handleConfirm = async () => {
    if (!testCaseName.trim()) {
      addToast("Please enter a test case name", "warning");
      return;
    }
    if (!autSearch.trim()) {
      addToast("Please enter or select an AUT", "warning");
      return;
    }

    setIsPublishing(true);
    try {
      const payload = {
        userActivityList: steps,
        name: testCaseName,
        aut: selectedAUT ? selectedAUT.name : autSearch.trim(),
        autType: appType || "SALESFORCE",
      };
      console.log("Publishing:", payload);

      await API_Services.publishTestCaese(payload);
      addToast("Published successfully", "success");
      handleClose();
      onSuccess?.();
    } catch (err) {
      console.error("Failed to publish:", err);
      if (err?.code === "ERR_NETWORK") {
        addToast(
          "Engine currently down. Please ensure it's running and try again.",
          "error",
        );
      } else {
        addToast(
          err?.response?.data?.message || "Publish error. Please try again.",
          "error",
        );
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const handleClose = () => {
    if (isPublishing) return; // Prevent closing while publishing
    setTestCaseName("");
    setSelectedAUT(null);
    setAutSearch("");
    setShowDropdown(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 dark:bg-black/70 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 rounded-lg shadow-2xl w-full max-w-md p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Publish Test Case
          </h2>
          <button
            onClick={handleClose}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Test Case Name Input */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Test Case Name
          </label>
          <input
            type="text"
            value={testCaseName}
            onChange={(e) => setTestCaseName(e.target.value)}
            placeholder="Enter test case name"
            disabled={isPublishing}
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        {/* AUT Selection with Autocomplete */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Application Under Test (AUT)
          </label>
          <div className="relative">
            <input
              ref={autInputRef}
              type="text"
              value={autSearch}
              onChange={(e) => {
                setAutSearch(e.target.value);
                setShowDropdown(true);
                if (selectedAUT && selectedAUT.name !== e.target.value) {
                  setSelectedAUT(null);
                }
              }}
              onFocus={() => !isPublishing && setShowDropdown(true)}
              placeholder="Search AUT by name or path..."
              disabled={autLoading || isPublishing}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
            />

            {/* Loading indicator */}
            {autLoading && (
              <div className="absolute right-3 top-2.5">
                <svg
                  className="animate-spin h-5 w-5 text-blue-500"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
              </div>
            )}

            {/* Dropdown */}
            {showDropdown && (
              <div
                ref={dropdownRef}
                className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg shadow-lg max-h-64 overflow-y-auto z-10"
              >
                {autError && (
                  <div className="px-3 py-2 text-red-600 dark:text-red-400 text-sm border-b border-slate-200 dark:border-slate-700">
                    {autError}
                  </div>
                )}

                {filteredAuts.length === 0 && !autLoading && (
                  <div className="px-3 py-2 text-slate-500 dark:text-slate-400 text-sm">
                    {autSearch
                      ? "No AUTs found matching your search"
                      : "No AUTs available"}
                  </div>
                )}

                {filteredAuts.map((aut) => (
                  <button
                    key={aut.id}
                    onClick={() => handleAutSelect(aut)}
                    className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-slate-700 border-b border-slate-100 dark:border-slate-700 last:border-b-0 transition"
                  >
                    <div className="font-medium text-slate-900 dark:text-white">
                      {aut.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {aut.path}
                    </div>
                    <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Test Cases: {aut.noOfTestCases}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {autError && !showDropdown && (
            <p className="text-sm text-red-600 dark:text-red-400 mt-1">
              {autError}
            </p>
          )}
        </div>

        {/* Selected AUT Display */}
        {selectedAUT ? (
          <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <p className="text-sm font-medium text-blue-900 dark:text-blue-200">
              Selected: {selectedAUT.name}
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300">
              {selectedAUT.path}
            </p>
          </div>
        ) : autSearch.trim() && !showDropdown ? (
          <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
              Custom AUT: {autSearch.trim()}
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-300">
              This AUT will be created if it doesn't exist
            </p>
          </div>
        ) : null}

        {/* Action Buttons */}
        <div className="flex gap-2 pt-4">
          <button
            onClick={handleClose}
            disabled={isPublishing}
            className="flex-1 px-4 py-2 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={isPublishing || autLoading || !autSearch.trim()}
            className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isPublishing ? (
              <>
                <svg
                  className="animate-spin h-4 w-4"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Publishing...
              </>
            ) : (
              "Publish"
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PublishModal;
