// Local preview (localhost, ?preview=...): sample data and stand-ins for Instagram calls, so every
// screen can be reviewed without an Instagram session. Nothing here runs on instagram.com.
import { CancelRequest } from "../model/cancel-request";
import { CancelResult, ProfileResult, Relationship } from "./cancel-requests";
import { sleep } from "./utils";

const LOCAL_PREVIEW_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export const isLocalPreview = LOCAL_PREVIEW_HOSTS.has(location.hostname);

export const previewParam = (): string | null => (isLocalPreview ? new URLSearchParams(location.search).get("preview") : null);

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
