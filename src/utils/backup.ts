import { TagStore } from "../model/tags";
import { UserNode } from "../model/user";
import { mergeTagStores, sanitizeTagStore } from "./tags";
import { mergeWhitelists } from "./whitelist-manager";
import { loadCancelWhitelist } from "./cancel-requests";

// One file with everything made by hand: whitelist, tags and which accounts carry them, plus
// the pending-requests whitelist (usernames). That last field is optional so files made before
// it existed still import, and older versions of the tool ignore it.
interface BackupFile {
  readonly app: "instagram-unfollowers";
  readonly version: 1;
  readonly exportedAt: string;
  readonly whitelist: readonly UserNode[];
  readonly tags: TagStore;
  readonly cancelWhitelist?: readonly string[];
}

export const exportBackup = (whitelist: readonly UserNode[], tags: TagStore): void => {
  const data: BackupFile = {
    app: "instagram-unfollowers",
    version: 1,
    exportedAt: new Date().toISOString(),
    whitelist,
    tags,
    cancelWhitelist: loadCancelWhitelist(),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `instagram-unfollowers-copia-${new Date().toISOString().split("T")[0]}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

const isWhitelistEntry = (value: any): value is UserNode =>
  value !== null && typeof value === "object" && typeof value.id === "string" && typeof value.username === "string";

// Adds the file's contents to what is already there; nothing is removed.
export const mergeBackup = (
  text: string,
  whitelist: readonly UserNode[],
  tags: TagStore,
): {
  whitelist: readonly UserNode[];
  tags: TagStore;
  addedAccounts: number;
  tagCount: number;
  cancelWhitelist: readonly string[];
  addedCancelAccounts: number;
} => {
  const data = JSON.parse(text);
  // Whitelist files exported before backups existed (here or in the original tool) are a plain
  // array of accounts: they import as a backup with no tags.
  const isOldWhitelist = Array.isArray(data) && data.length > 0 && data.every(isWhitelistEntry);
  if (!isOldWhitelist && (data === null || typeof data !== "object" || data.app !== "instagram-unfollowers")) {
    throw new Error("not a backup file");
  }
  const importedWhitelist = isOldWhitelist ? data : Array.isArray(data.whitelist) ? data.whitelist.filter(isWhitelistEntry) : [];
  const importedTags = isOldWhitelist ? sanitizeTagStore(undefined) : sanitizeTagStore(data.tags);
  const mergedWhitelist = mergeWhitelists(whitelist, importedWhitelist);
  const currentCancel = loadCancelWhitelist();
  const importedCancel = !isOldWhitelist && Array.isArray(data.cancelWhitelist)
    ? data.cancelWhitelist.filter((u: unknown): u is string => typeof u === "string" && u.trim() !== "").map((u: string) => u.trim().toLowerCase())
    : [];
  const mergedCancel = Array.from(new Set([...currentCancel, ...importedCancel]));
  return {
    whitelist: mergedWhitelist,
    tags: mergeTagStores(tags, importedTags),
    addedAccounts: mergedWhitelist.length - whitelist.length,
    tagCount: importedTags.tags.length,
    cancelWhitelist: mergedCancel,
    addedCancelAccounts: mergedCancel.length - currentCancel.length,
  };
};
