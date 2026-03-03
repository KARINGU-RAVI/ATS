// src/services/userServices.js
import axios from "axios";
import {
  KITAP_SERVER_URL,
  KITAP_ENGINE_URL,
  TEST_CASE_PUBLISH_URL,
  TEST_CASE_PLAYBACK_URL,
} from "../constants";
import { getSession } from "../utils/session";

// Default base URL
const DEFAULT_BASE_URL = "https://kitap.zyrix.ai";

// Helper function to get current base URL from API context or fallback to default
let currentBaseUrl = DEFAULT_BASE_URL;

export const setServiceBaseUrl = (baseUrl) => {
  currentBaseUrl = baseUrl || DEFAULT_BASE_URL;
};

const getBaseUrl = () => currentBaseUrl;

const publishTestCaese = (payload) => {
  return axios.post(`${TEST_CASE_PUBLISH_URL}`, payload);
};
const getEngineStatus = () => {
  return axios.get(`${KITAP_ENGINE_URL}`);
};
const playTestCase = (data) => {
  return axios.post(`${TEST_CASE_PLAYBACK_URL}`, data);
};

const getRaptorSettings = (token) => {
  const baseUrl = getBaseUrl();
  const settingsUrl = `${baseUrl}/klabs/kitap/server/v1/raptor-settings`;
  return axios.get(settingsUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
};

const updateRaptorSettings = async (payload, token) => {
  const baseUrl = getBaseUrl();
  const settingsUrl = `${baseUrl}/klabs/kitap/server/v1/raptor-settings`;
  const response = await axios.post(settingsUrl, payload, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  try {
    await updateServerBaseUrl();
  } catch (error) {
    console.error("Failed to update server base URL:", error);
  }

  return response;
};

const getAUTs = (token) => {
  const baseUrl = getBaseUrl();
  const autsUrl = `${baseUrl}/klabs/kitap/server/v2/auts?autType=WEB`;
  return axios.get(autsUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
};

const updateServerBaseUrl = async () => {
  const session = await getSession();
  const email = session?.email;

  if (!email) {
    throw new Error("Cannot update server base URL without session email");
  }

  const baseUrl = getBaseUrl();
  const settingsServerUrl = `${baseUrl}/klabs/kitap/server`;
  return axios.get(
    "https://kairos-tech.net/DQG-AuthNZ/api/Login/UpdateServerUrl?serverUrl=" +
      encodeURIComponent(settingsServerUrl) +
      "&email=" +
      encodeURIComponent(email),
  );
};

// Export as userServices
export const API_Services = {
  publishTestCaese,
  getEngineStatus,
  playTestCase,
  getRaptorSettings,
  updateRaptorSettings,
  getAUTs,
};
