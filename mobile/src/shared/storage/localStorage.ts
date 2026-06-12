import { MMKV } from "react-native-mmkv";

import { LOCAL_STORAGE_VALUE_MAX_CHARS } from "./storageLimits";

export const localStorage = new MMKV({ id: "tourist-discovery" });
export const LOCAL_STORAGE_KEY_MAX_CHARS = 160;

const safeLocalStorageKeyPattern = /^[A-Za-z0-9:_-]+$/;

export function isSafeLocalStorageKey(key: string) {
  return (
    isBoundedLocalStorageKey(key) &&
    safeLocalStorageKeyPattern.test(key)
  );
}

export function isBoundedLocalStorageKey(key: string) {
  return key.length > 0 && key.length <= LOCAL_STORAGE_KEY_MAX_CHARS;
}

export function isBoundedLocalStorageValue(value: string) {
  return value.length > 0 && value.length <= LOCAL_STORAGE_VALUE_MAX_CHARS;
}

export function readLocalString(key: string) {
  if (!isSafeLocalStorageKey(key)) {
    return undefined;
  }
  try {
    const value = localStorage.getString(key);
    return value && isBoundedLocalStorageValue(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalString(key: string, value: string) {
  if (!isSafeLocalStorageKey(key) || !isBoundedLocalStorageValue(value)) {
    return false;
  }
  try {
    localStorage.set(key, value);
    return true;
  } catch {
    return false;
  }
}

export function deleteLocalValue(key: string) {
  if (!isBoundedLocalStorageKey(key)) {
    return false;
  }
  try {
    localStorage.delete(key);
    return true;
  } catch {
    return false;
  }
}

export function readLocalKeys() {
  try {
    return localStorage.getAllKeys().filter(isBoundedLocalStorageKey);
  } catch {
    return [];
  }
}

export function clearLocalValues() {
  try {
    localStorage.clearAll();
    return true;
  } catch {
    return false;
  }
}
