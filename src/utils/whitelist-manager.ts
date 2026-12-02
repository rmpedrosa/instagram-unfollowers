import { UserNode } from "../model/user";
import { Timings } from "../model/timings";
import { WHITELISTED_RESULTS_STORAGE_KEY, TIMINGS_STORAGE_KEY, LAST_SCAN_RESULTS_STORAGE_KEY, LAST_SCAN_TIMESTAMP_STORAGE_KEY, LAST_SCAN_COMPLETE_STORAGE_KEY, LAST_SCAN_FOLLOWERS_STORAGE_KEY, BLOCKED_UNTIL_STORAGE_KEY } from "../constants/constants";
import { deduplicateUsersById, getCookie } from "./utils";

/**
 * Export whitelist to a JSON file
 */
export const exportWhitelist = (whitelistedUsers: readonly UserNode[]): void => {
  if (whitelistedUsers.length === 0) {
    alert("No users in whitelist to export");
    return;
  }

  const dataStr = JSON.stringify(whitelistedUsers, null, 2);
  const dataBlob = new Blob([dataStr], { type: "application/json" });
  const url = URL.createObjectURL(dataBlob);
  
  const link = document.createElement("a");
  link.href = url;
  link.download = `instagram-whitelist-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  
  URL.revokeObjectURL(url);
};

/**
 * Import whitelist from a JSON file
 */
export const importWhitelist = (
  file: File,
  onSuccess: (users: readonly UserNode[]) => void,
  onError: (message: string) => void
): void => {
  const reader = new FileReader();
  
  reader.onload = (e) => {
    try {
      const content = e.target?.result as string;
      const importedUsers = JSON.parse(content) as UserNode[];
      
      // Validate the imported data
      if (!Array.isArray(importedUsers)) {
        onError("Invalid file format: Expected an array of users");
        return;
      }
      
      // Basic validation of user structure
      const isValid = importedUsers.every(user => 
        user.id && 
        user.username && 
        typeof user.id === "string" && 
        typeof user.username === "string"
      );
      
      if (!isValid) {
        onError("Invalid file format: Users missing required fields (id, username)");
        return;
      }
      
      onSuccess(importedUsers);
    } catch (error) {
      onError(`Failed to parse JSON file: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  };
  
  reader.onerror = () => {
    onError("Failed to read file");
  };
  
  reader.readAsText(file);
};

/**
 * Clear all whitelist data
 */
// The caller asks for confirmation (WhitelistManager); asking twice here also let the
// in-memory list be cleared while storage kept it when the second dialog was cancelled.
export const clearWhitelist = (): void => {
  localStorage.removeItem(WHITELISTED_RESULTS_STORAGE_KEY);
};

/**
 * Load whitelist from localStorage
 */
export const loadWhitelist = (): readonly UserNode[] => {
  try {
    const whitelistedResultsFromStorage = localStorage.getItem(WHITELISTED_RESULTS_STORAGE_KEY);
    if (!whitelistedResultsFromStorage) {
      return [];
    }
    const parsed = JSON.parse(whitelistedResultsFromStorage);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/**
 * Save whitelist to localStorage
 */
export const saveWhitelist = (whitelistedUsers: readonly UserNode[]): void => {
  try {
    localStorage.setItem(WHITELISTED_RESULTS_STORAGE_KEY, JSON.stringify(whitelistedUsers));
  } catch (e) {
    console.warn("Could not save whitelist to storage:", e);
  }
};

/**
 * Merge imported whitelist with existing whitelist (avoiding duplicates)
 */
export const mergeWhitelists = (
  existing: readonly UserNode[],
  imported: readonly UserNode[]
): readonly UserNode[] => {
  const existingIds = new Set(existing.map(user => user.id));
  const uniqueImported = imported.filter(user => !existingIds.has(user.id));
  return [...existing, ...uniqueImported];
};

const isTimings = (value: unknown): value is Timings => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  return Object.values(value).every((timing) => typeof timing === "number");
};

/**
 * Load timings from localStorage
 */
export const loadTimings = (): Timings | null => {
  const timingsFromStorage = localStorage.getItem(TIMINGS_STORAGE_KEY);

  if (timingsFromStorage === null) {
    return null;
  }

  try {
    const parsedTimings: unknown = JSON.parse(timingsFromStorage);
    return isTimings(parsedTimings) ? parsedTimings : null;
  } catch {
    return null;
  }
};

/**
 * Save timings to localStorage
 */
export const saveTimings = (timings: Timings): void => {
  try {
    localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(timings));
  } catch (e) {
    console.warn("Could not save timings to storage:", e);
  }
};

/**
 * Cache completed scan results locally for instant recall.
 * Scoped to the logged-in account: one shared key would show the previous
 * account's results after switching accounts.
 */
const cacheKeySuffix = (accountId?: string | null): string => `-${accountId ?? getCookie("ds_user_id") ?? ""}`;

/**
 * `accountId` is the viewer captured when the scan started. Passing it keeps a
 * scan that outlives an account switch under the account it came from, instead
 * of overwriting the new account's cache.
 */
export const saveCachedScanResults = (
  results: readonly UserNode[],
  accountId: string | null | undefined,
  complete: boolean,
  withFollowers = false,
): void => {
  try {
    const suffix = cacheKeySuffix(accountId);
    localStorage.setItem(LAST_SCAN_RESULTS_STORAGE_KEY + suffix, JSON.stringify(results));
    localStorage.setItem(LAST_SCAN_TIMESTAMP_STORAGE_KEY + suffix, String(Date.now()));
    localStorage.setItem(LAST_SCAN_COMPLETE_STORAGE_KEY + suffix, complete ? "1" : "0");
    localStorage.setItem(LAST_SCAN_FOLLOWERS_STORAGE_KEY + suffix, withFollowers ? "1" : "0");
  } catch (e) {
    console.warn("Could not cache scan results:", e);
  }
};

/**
 * Load cached scan results from localStorage
 */
export interface CachedScan {
  readonly results: readonly UserNode[];
  readonly timestamp: number;
  // False for interrupted scans, and for caches written before this flag existed
  // (those only stored non-followers, so they cannot feed the followers filter).
  readonly complete: boolean;
  // True when the results also hold the followers you don't follow back.
  readonly withFollowers: boolean;
}

export const loadCachedScanResults = (): CachedScan | null => {
  try {
    const suffix = cacheKeySuffix();
    const raw = localStorage.getItem(LAST_SCAN_RESULTS_STORAGE_KEY + suffix);
    const time = localStorage.getItem(LAST_SCAN_TIMESTAMP_STORAGE_KEY + suffix);
    const complete = localStorage.getItem(LAST_SCAN_COMPLETE_STORAGE_KEY + suffix) === "1";
    const withFollowers = localStorage.getItem(LAST_SCAN_FOLLOWERS_STORAGE_KEY + suffix) === "1";
    if (!raw || !time) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    return {
      results: deduplicateUsersById(parsed as readonly UserNode[]),
      timestamp: Number(time),
      complete,
      withFollowers,
    };
  } catch {
    return null;
  }
};

// Drops unfollowed accounts from the saved scan, so loading it afterwards does not
// list them as still followed. The scan's date and completeness are kept.
export const removeFromCachedScan = (ids: readonly string[]): void => {
  if (ids.length === 0) {
    return;
  }
  try {
    const key = LAST_SCAN_RESULTS_STORAGE_KEY + cacheKeySuffix();
    const raw = localStorage.getItem(key);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return;
    }
    const removed = new Set(ids);
    localStorage.setItem(key, JSON.stringify(parsed.filter((user: UserNode) => !removed.has(user.id))));
  } catch (e) {
    console.warn("Could not update the saved scan:", e);
  }
};

/**
 * Timestamp (ms) until which scans and unfollows must not start.
 */
export const getBlockedUntil = (): number => {
  try {
    return Number(localStorage.getItem(BLOCKED_UNTIL_STORAGE_KEY) ?? 0);
  } catch {
    return 0;
  }
};

export const setBlockedUntil = (until: number): void => {
  try {
    localStorage.setItem(BLOCKED_UNTIL_STORAGE_KEY, String(until));
  } catch (e) {
    console.warn("Could not persist the cooldown:", e);
  }
};
