const mockValues = new Map<string, string>();
const mockGetString = jest.fn((key: string) => mockValues.get(key));
const mockSet = jest.fn((key: string, value: string) => {
  mockValues.set(key, value);
});
const mockDelete = jest.fn((key: string) => {
  mockValues.delete(key);
});
const mockGetAllKeys = jest.fn(() => Array.from(mockValues.keys()));
const mockClearAll = jest.fn(() => {
  mockValues.clear();
});

jest.mock("react-native-mmkv", () => ({
  MMKV: jest.fn(() => ({
    clearAll: mockClearAll,
    delete: mockDelete,
    getAllKeys: mockGetAllKeys,
    getString: mockGetString,
    set: mockSet
  }))
}));

import {
  LOCAL_STORAGE_KEY_MAX_CHARS,
  LOCAL_STORAGE_VALUE_MAX_CHARS,
  clearLocalValues,
  deleteLocalValue,
  isBoundedLocalStorageKey,
  isBoundedLocalStorageValue,
  isSafeLocalStorageKey,
  readLocalKeys,
  readLocalString,
  writeLocalString
} from "./localStorage";

describe("local storage helpers", () => {
  beforeEach(() => {
    mockValues.clear();
    mockGetString.mockClear();
    mockSet.mockClear();
    mockDelete.mockClear();
    mockGetAllKeys.mockClear();
    mockClearAll.mockClear();
  });

  it("reads and writes bounded storage-safe keys", () => {
    const key = "saved_places_cache_v2:8b09097e-857d-4f41-9a0c-53da4ba7fb2c";

    expect(writeLocalString(key, "cached")).toBe(true);
    expect(readLocalString(key)).toBe("cached");
    expect(mockSet).toHaveBeenCalledWith(key, "cached");
    expect(mockGetString).toHaveBeenCalledWith(key);
  });

  it("rejects unsafe read and write keys before touching MMKV", () => {
    expect(writeLocalString("saved places", "cached")).toBe(false);
    expect(readLocalString("saved places")).toBeUndefined();
    expect(writeLocalString("x".repeat(LOCAL_STORAGE_KEY_MAX_CHARS + 1), "cached"))
      .toBe(false);

    expect(mockSet).not.toHaveBeenCalled();
    expect(mockGetString).not.toHaveBeenCalled();
  });

  it("rejects unbounded values before touching MMKV", () => {
    expect(writeLocalString("anonymous_session_id", "")).toBe(false);
    expect(writeLocalString("anonymous_session_id", "x".repeat(LOCAL_STORAGE_VALUE_MAX_CHARS + 1)))
      .toBe(false);

    expect(isBoundedLocalStorageValue("session")).toBe(true);
    expect(isBoundedLocalStorageValue("")).toBe(false);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("ignores unbounded values read from MMKV", () => {
    mockValues.set("anonymous_session_id", "x".repeat(LOCAL_STORAGE_VALUE_MAX_CHARS + 1));

    expect(readLocalString("anonymous_session_id")).toBeUndefined();
    expect(mockGetString).toHaveBeenCalledWith("anonymous_session_id");
  });

  it("allows bounded legacy keys to be deleted during cleanup", () => {
    const legacyKey = "last_discovery_response_v6:legacy key";
    mockValues.set(legacyKey, "cached");

    expect(isSafeLocalStorageKey(legacyKey)).toBe(false);
    expect(isBoundedLocalStorageKey(legacyKey)).toBe(true);
    expect(deleteLocalValue(legacyKey)).toBe(true);
    expect(mockValues.has(legacyKey)).toBe(false);
  });

  it("rejects unbounded delete keys before touching MMKV", () => {
    expect(deleteLocalValue("x".repeat(LOCAL_STORAGE_KEY_MAX_CHARS + 1))).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("enumerates only bounded local storage keys", () => {
    const boundedLegacyKey = "last_discovery_response_v6:legacy key";
    const safeKey = "anonymous_session_id";
    const oversizedKey = "x".repeat(LOCAL_STORAGE_KEY_MAX_CHARS + 1);
    mockValues.set(boundedLegacyKey, "cached");
    mockValues.set(safeKey, "session");
    mockValues.set(oversizedKey, "oversized");

    expect(readLocalKeys()).toEqual([boundedLegacyKey, safeKey]);
  });

  it("clears all local values through the shared boundary", () => {
    mockValues.set("anonymous_session_id", "session");

    expect(clearLocalValues()).toBe(true);
    expect(mockValues.size).toBe(0);
  });
});
