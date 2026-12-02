// Local preview (localhost, ?preview=...): sample data and stand-ins for Instagram calls, so every
// screen can be reviewed without an Instagram session. Only in the development build
// (__PREVIEW__, npm run build:preview); the production bundle drops it.
import { CancelRequest } from "../model/cancel-request";
import { CancelResult, ProfileResult, Relationship } from "./cancel-requests";
import { sleep } from "./utils";
import { CHECK_ORDER, CheckId, CheckResult } from "./connection-check";

const DAY = 24 * 60 * 60;
const NOW = Math.floor(new Date("2026-11-20T12:00:00Z").getTime() / 1000);

// Pending follow requests as parsePendingRequests returns them: usernames and dates only.
export const previewCancelRequests = (): CancelRequest[] =>
  [
    "amber.loft", "basalt.studio", "cobalt.notes", "dune.radio", "ember.kitchen", "fjord.letters", "granite.club",
    "harbor.lights", "indigo.press", "jasper.daily", "kelp.garden", "lumen.works", "moss.archive", "nadir.sound",
  ].map((username, index) => ({
    username,
    id: null,
    timestamp: NOW - index * 19 * DAY,
    status: "unverified" as const,
  }));

// Deterministic outcome per account, so the preview shows every status.
const relationshipOf = (username: string): Relationship | "NOT_FOUND" => {
  const n = username.split("").reduce((sum, c) => sum + c.charCodeAt(0), 0) % 7;
  return n === 0 ? "following" : n === 1 ? "resolved" : n === 2 && username.startsWith("n") ? "NOT_FOUND" : "pending";
};

export const previewCancelApi = {
  // No Instagram session on localhost: the preview behaves as if one account stayed logged in.
  isViewer: (): boolean => true,
  csrfToken: (): string | null => "preview",
  async fetchProfile(username: string): Promise<ProfileResult> {
    await sleep(250);
    const relationship = relationshipOf(username);
    if (relationship === "NOT_FOUND") {
      return "NOT_FOUND";
    }
    return {
      id: String(5000 + username.length * 37 + username.charCodeAt(0)),
      fullName: username.split(".")[0].replace(/^./, c => c.toUpperCase()),
      profilePicUrl: "",
      isPrivate: true,
      isVerified: username.startsWith("l"),
      relationship,
    };
  },
  async cancelFollowRequest(userId: string): Promise<CancelResult> {
    await sleep(250);
    return Number(userId) % 5 !== 0;
  },
  async requestFollow(): Promise<CancelResult> {
    await sleep(250);
    return true;
  },
};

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
