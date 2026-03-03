import axios, { AxiosInstance, AxiosError, AxiosResponse } from 'axios';
import { LOGIN_API_URL, API_TIMEOUT, API_HEADERS } from '../constants/api';

/**
 * Centralized Axios instance with interceptors
 */
const apiClient: AxiosInstance = axios.create({
  timeout: API_TIMEOUT,
  headers: API_HEADERS,
});

/**
 * Request Interceptor
 * Add any global request configurations here
 */
apiClient.interceptors.request.use(
  (config) => {
    // No logging of sensitive data
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

/**
 * Response Interceptor
 * Global error handling
 */
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    return response;
  },
  (error: AxiosError) => {
    // Global error handling
    let errorMessage = 'An unexpected error occurred';
    
    if (error.response) {
      // Server responded with error status
      const status = error.response.status;
      
      switch (status) {
        case 400:
          errorMessage = 'Invalid request. Please check your input.';
          break;
        case 401:
          errorMessage = 'Invalid credentials. Please try again.';
          break;
        case 403:
          errorMessage = 'Access denied.';
          break;
        case 404:
          errorMessage = 'Service not found.';
          break;
        case 500:
          errorMessage = 'Server error. Please try again later.';
          break;
        case 503:
          errorMessage = 'Service unavailable. Please try again later.';
          break;
        default:
          errorMessage = `Error: ${status}`;
      }
    } else if (error.request) {
      // Request made but no response received
      errorMessage = 'Network error. Please check your connection.';
    } else {
      // Error in request setup
      errorMessage = error.message || errorMessage;
    }
    
    return Promise.reject(new Error(errorMessage));
  }
);

/**
 * Login API Service
 */
export interface LoginResponse {
  success: boolean;
  data?: any;
  message?: string;
}

/**
 * Calls the login API with encrypted payload
 * @param encryptedPayload - The encrypted login payload string
 * @returns Promise with login response
 */
export async function loginUser(encryptedPayload: string): Promise<LoginResponse> {
  try {
    const requestBody = {
      encryptedData: encryptedPayload,
    };
    
    // Only log non-sensitive information in development
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log('=== LOGIN API REQUEST ===');
      console.log('URL:', LOGIN_API_URL);
      console.log('Request initiated');
    }
    
    const response = await apiClient.post(LOGIN_API_URL, requestBody);
    
    // Only log success in development
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log('=== LOGIN API RESPONSE ===');
      console.log('Status:', response.status);
      console.log("Login Response",response.data)
      console.log('Login successful');
      console.log('========================');
    }
    
    return {
      success: true,
      data: response.data,
    };
  } catch (error) {
    // Only log error type in development, not sensitive details
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.error('=== LOGIN API ERROR ===');
      console.error('Error type:', error instanceof Error ? 'Error' : 'Unknown');
      console.error('======================');
    }
    
    if (error instanceof Error) {
      return {
        success: false,
        message: error.message,
      };
    }
    
    return {
      success: false,
      message: 'Login failed. Please try again.',
    };
  }
}

/**
 * Export the configured axios instance for other services if needed
 */
export default apiClient;
