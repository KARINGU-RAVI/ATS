import CryptoJS from 'crypto-js';
import shajs from 'sha.js';

/**
 * SECURITY WARNING: This key should be moved to server-side or environment variables
 * Current implementation is for compatibility with existing web application
 * TODO: Implement proper key management (environment variables, secure vault, or asymmetric encryption)
 * 
 * Note: In production, retrieve this key from a secure backend API or use asymmetric encryption
 */
const DECRYPTION_KEY = 'AecECroRUgnGTa';
const IV = CryptoJS.enc.Utf8.parse('globalaesvectors');

/**
 * Generate encryption key using SHA256 hash
 */
const generateKey = () => {
  const hashString = shajs('sha256').update(DECRYPTION_KEY).digest('hex');
  return CryptoJS.enc.Utf8.parse(hashString.substring(0, 32));
};

/**
 * Decrypts encrypted data using AES CBC mode
 * @param encryptedString - The encrypted string (URL-safe encoded)
 * @returns Decrypted object or null if decryption fails
 */
export const decryptData = (encryptedString: any) => {
  if (!encryptedString) {
    console.error('Encrypted string is undefined or null');
    return null;
  }

  try {
    const key = generateKey();

    // Prepare the encrypted string for decryption
    const formattedString = encryptedString
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log('Decrypting data...');
    }
    
    const decrypted = CryptoJS.AES.decrypt(formattedString, key, {
      iv: IV,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });

    const decryptedUtf8 = decrypted.toString(CryptoJS.enc.Utf8);

    // Check if the decrypted output is valid JSON
    try {
      const parsed = JSON.parse(decryptedUtf8);
      if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
        console.log('Decryption successful');
      }
      return parsed;
    } catch (jsonError) {
      console.error('Decryption succeeded but JSON parsing failed:', jsonError);
      return null; // Return null if JSON parsing fails
    }
  } catch (error) {
    console.error('Error during decryption:', error);
    return null; // Return null if an error occurs during decryption
  }
};

/**
 * Encrypts data using AES CBC mode with SHA256 key
 * @param inputString - The string or object to encrypt
 * @returns Object with encryptedData property
 */
export const encryptData = (inputString: any) => {
  if (!inputString) {
    console.error('Input string is undefined or null');
    throw new Error('Input string cannot be null or undefined');
  }

  try {
    const key = generateKey();
    
    // Convert object to JSON string if needed
    const dataToEncrypt = typeof inputString === 'string' 
      ? inputString 
      : JSON.stringify(inputString);
    
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log('Encrypting data...');
    }

    // Encrypt the string using AES
    const encrypted = CryptoJS.AES.encrypt(
      CryptoJS.enc.Utf8.parse(dataToEncrypt),
      key,
      {
        iv: IV,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }
    );

    // Convert the encrypted data to Base64 format with URL-safe encoding
    let encryptedBase64 = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
    encryptedBase64 = encryptedBase64.replace(/\+/g, '-').replace(/\//g, '_');

    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
      console.log('Encryption successful');
    }

    return { encryptedData: encryptedBase64 };
  } catch (error) {
    console.error('Error during encryption:', error);
    throw error; // Rethrow the error after logging it
  }
};

/**
 * Encrypts a payload object to encrypted string
 * @param data - The object to encrypt
 * @returns Encrypted base64 string
 */
export function encryptPayload(data: object): string {
  try {
    const result = encryptData(data);
    return result.encryptedData;
  } catch (error) {
    console.error('Encryption failed:', error);
    throw new Error('Encryption failed');
  }
}

/**
 * Decrypts an encrypted string back to object
 * @param encryptedData - The encrypted base64 string
 * @returns Decrypted object
 */
export function decryptPayload(encryptedData: string): any {
  try {
    const decrypted = decryptData(encryptedData);
    
    if (!decrypted) {
      throw new Error('Decryption resulted in null');
    }
    
    return decrypted;
  } catch (error) {
    console.error('Decryption failed:', error);
    throw new Error('Decryption failed');
  }
}

/**
 * Encrypts a string value
 * @param value - The string to encrypt
 * @returns Encrypted base64 string
 */
export function encryptString(value: string): string {
  const result = encryptData(value);
  return result.encryptedData;
}

/**
 * Decrypts an encrypted string
 * @param encryptedValue - The encrypted base64 string
 * @returns Decrypted string
 */
export function decryptString(encryptedValue: string): string {
  const result = decryptData(encryptedValue);
  return result ? JSON.stringify(result) : '';
}
