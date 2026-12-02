// "Check connection with Instagram" (Settings): reads one small piece of each thing this tool
// depends on and says which one fails and why. Read-only: no follow, unfollow or settings change.
import { BESTIES_PATH, INSTAGRAM_ORIGIN } from "../constants/constants";
import { fetchFriendshipsPage, fetchFriendshipsPageFromUrl, getCookie, getWebSessionTokens, sleep } from "./utils";
import { fetchHiddenStoryIndex, getBloksVersion } from "./audience";
import { INSTAGRAM_PIECE_NAMES, InstagramFailure, InstagramPiece, isInstagramError, logInstagramError, snippetOf } from "./instagram-errors";

export type CheckId = "session" | "followers" | "following" | "besties" | "bloksVersion" | "hiddenStory";
// "skipped": not run because an earlier check found that Instagram is limiting the account.
export type CheckStatus = "pending" | "running" | "ok" | "skipped" | InstagramFailure;

export interface CheckResult {
  readonly id: CheckId;
  readonly status: CheckStatus;
  // Short and readable: a count, a version, or the error message.
  readonly detail: string;
  // Start of Instagram's answer when it failed, for the copied report.
  readonly snippet?: string;
}

export const CHECK_ORDER: readonly CheckId[] = ["session", "followers", "following", "besties", "bloksVersion", "hiddenStory"];

// Pause between requests, so the check itself never looks like a burst.
const PAUSE_MS = 900;

const PIECE_OF: Record<CheckId, InstagramPiece> = {
  session: "session",
  followers: "followers",
  following: "following",
  besties: "besties",
  bloksVersion: "bloksVersion",
  hiddenStory: "hiddenStory",
};

const failureOf = (error: unknown): InstagramFailure => {
  if (isInstagramError(error)) {
    return error.failure;
  }
  return error instanceof TypeError ? "network" : "changed";
};

const resultFromError = (id: CheckId, error: unknown): CheckResult => {
  logInstagramError(error, `Connection check (${INSTAGRAM_PIECE_NAMES[PIECE_OF[id]]})`);
  return {
    id,
    status: failureOf(error),
    detail: error instanceof Error ? error.message : String(error),
    snippet: isInstagramError(error) ? error.snippet : undefined,
  };
};

async function runOne(id: CheckId): Promise<CheckResult> {
  switch (id) {
    case "session": {
      const missing = ["csrftoken", "ds_user_id"].filter(name => getCookie(name) === null);
      if (missing.length > 0) {
        return { id, status: "session", detail: `missing cookie: ${missing.join(", ")}` };
      }
      const tokens = await getWebSessionTokens();
      if (tokens === null) {
        return { id, status: "changed", detail: "fb_dtsg / lsd not found in the page" };
      }
      return { id, status: "ok", detail: `cookies, fb_dtsg and lsd found${tokens.revision ? `, revision ${tokens.revision}` : ""}` };
    }
    case "followers":
    case "following": {
      const page = await fetchFriendshipsPage(id, undefined, 1);
      return { id, status: "ok", detail: `${(page.users ?? []).length} account(s) on the first page, next page ${page.next_max_id ? "available" : "none"}` };
    }
    case "besties": {
      const page = await fetchFriendshipsPageFromUrl(`${INSTAGRAM_ORIGIN}${BESTIES_PATH}`);
      return { id, status: "ok", detail: `${(page.users ?? []).length} account(s)` };
    }
    case "bloksVersion": {
      const version = await getBloksVersion();
      return version
        ? { id, status: "ok", detail: `version ${version.slice(0, 12)}…` }
        : { id, status: "changed", detail: "WebBloksVersioningID not found in the page" };
    }
    case "hiddenStory": {
      const index = await fetchHiddenStoryIndex();
      return { id, status: "ok", detail: `${index.ids.size} account(s)` };
    }
  }
}

// Runs every check in order and reports each result as it arrives.
export async function runConnectionCheck(onResult: (result: CheckResult) => void): Promise<void> {
  let limited = false;
  for (let i = 0; i < CHECK_ORDER.length; i++) {
    const id = CHECK_ORDER[i];
    if (limited) {
      onResult({ id, status: "skipped", detail: "not run: Instagram is limiting this account" });
      continue;
    }
    onResult({ id, status: "running", detail: "" });
    let result: CheckResult;
    try {
      result = await runOne(id);
    } catch (error) {
      result = resultFromError(id, error);
    }
    onResult(result);
    limited = result.status === "limited";
    if (i < CHECK_ORDER.length - 1 && !limited) {
      await sleep(PAUSE_MS);
    }
  }
}

// Sample run for the local preview (?preview=… on localhost): every check passes, except
// with ?check=mixed, which shows a limit and a change.
export async function runPreviewConnectionCheck(onResult: (result: CheckResult) => void, mixed: boolean): Promise<void> {
  const sample: Record<CheckId, CheckResult> = {
    session: { id: "session", status: "ok", detail: "cookies, fb_dtsg and lsd found, revision 1012345678" },
    followers: { id: "followers", status: "ok", detail: "1 account(s) on the first page, next page available" },
    following: mixed
      ? { id: "following", status: "changed", detail: "following list: Instagram returned HTTP 200 (text/html) (not JSON)", snippet: "<!DOCTYPE html><html lang=\"en\" class=\"_9dls\">…" }
      : { id: "following", status: "ok", detail: "1 account(s) on the first page, next page available" },
    besties: mixed
      ? { id: "besties", status: "limited", detail: "Close Friends list: Please wait a few minutes before you try again.", snippet: "{\"message\":\"Please wait a few minutes before you try again.\",\"status\":\"fail\"}" }
      : { id: "besties", status: "ok", detail: "12 account(s)" },
    bloksVersion: { id: "bloksVersion", status: "ok", detail: "version 3f1c9a77e0b2…" },
    hiddenStory: { id: "hiddenStory", status: "ok", detail: "3 account(s)" },
  };
  let limited = false;
  for (const id of CHECK_ORDER) {
    if (limited) {
      onResult({ id, status: "skipped", detail: "not run: Instagram is limiting this account" });
      continue;
    }
    onResult({ id, status: "running", detail: "" });
    await sleep(250);
    onResult(sample[id]);
    limited = sample[id].status === "limited";
  }
}

// Plain-text report to paste in an issue or a chat: one line per check, with the start of
// Instagram's answer when something failed. Session tokens are never included.
export function connectionReport(results: readonly CheckResult[]): string {
  const lines = [`Instagram connection check, ${new Date().toISOString()}`, `Page: ${location.href.split("?")[0]}`, ""];
  for (const result of results) {
    lines.push(`${INSTAGRAM_PIECE_NAMES[PIECE_OF[result.id]]}: ${result.status}${result.detail ? ` - ${result.detail}` : ""}`);
    if (result.snippet) {
      lines.push(`  answer: ${snippetOf(result.snippet, 200)}`);
    }
  }
  return lines.join("\n");
}
