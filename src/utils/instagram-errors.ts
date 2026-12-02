// Errors from talking to Instagram. Each one names the piece that failed and keeps the start
// of Instagram's answer, and says which of two very different things happened:
// - "limited": Instagram is limiting this account (HTTP 429, feedback_required, "please wait"…).
//   Waiting fixes it; retrying straight away makes it worse.
// - "changed": the answer does not look like what this tool expects (404, an HTML page instead
//   of JSON, a field or pattern missing). Waiting does not fix it; something in
//   constants/constants.ts has to be recaptured (see MAINTENANCE.md).
// - "incomplete": the answer looks right but its list is empty or shorter than it says. Used for
//   Close Friends and hidden story, where an empty read would make the filters claim "nobody"
//   instead of "unknown"; the scan then leaves those flags unknown.
// "network" (no answer at all) and "session" (logged out, missing cookie) are kept apart too.

export type InstagramPiece =
  | "session"
  | "followers"
  | "following"
  | "besties"
  | "unfollow"
  | "bloksVersion"
  | "hiddenStory"
  | "audienceChange";

export type InstagramFailure = "limited" | "changed" | "incomplete" | "network" | "session";

// English names for logs and the copied report (the UI uses i18n).
export const INSTAGRAM_PIECE_NAMES: Record<InstagramPiece, string> = {
  session: "session tokens",
  followers: "followers list",
  following: "following list",
  besties: "Close Friends list",
  unfollow: "unfollow",
  bloksVersion: "Bloks version",
  hiddenStory: "hidden-story list",
  audienceChange: "Close Friends / hidden-story change",
};

const SNIPPET_LENGTH = 300;

// Start of an answer, on one line, for logs. Long tokens are cut so a log never carries a
// whole session token.
export const snippetOf = (text: string, length = SNIPPET_LENGTH): string =>
  text
    .slice(0, length)
    .replace(/\s+/g, " ")
    .replace(/([A-Za-z0-9_:-]{24})[A-Za-z0-9_:-]{8,}/g, "$1…")
    .trim();

export class InstagramError extends Error {
  readonly piece: InstagramPiece;
  readonly failure: InstagramFailure;
  readonly status?: number;
  readonly snippet: string;

  constructor(piece: InstagramPiece, failure: InstagramFailure, message: string, status?: number, snippet = "") {
    super(`${INSTAGRAM_PIECE_NAMES[piece]}: ${message}`);
    Object.setPrototypeOf(this, InstagramError.prototype);
    this.name = "InstagramError";
    this.piece = piece;
    this.failure = failure;
    this.status = status;
    this.snippet = snippet;
  }
}

// Thrown by the /api/v1 friendships readers (upstream name and fields kept: main.tsx and the
// pending-requests code look at status and notJson).
export class InstagramApiError extends InstagramError {
  // True when Instagram answered with its HTML page instead of JSON. On long
  // lists this happens mid-scan as a soft throttle (often after a few thousand
  // followers), so callers treat it as transient and retry after a pause.
  readonly notJson: boolean;

  constructor(status: number, message: string, notJson = false, piece: InstagramPiece = "followers", failure: InstagramFailure = "changed", snippet = "") {
    super(piece, failure, message, status, snippet);
    Object.setPrototypeOf(this, InstagramApiError.prototype);
    this.name = "InstagramApiError";
    this.notJson = notJson;
  }
}

// Thrown by the Bloks requests (close friends / hidden story).
export class BloksError extends InstagramError {
  constructor(message: string, blocked = false, piece: InstagramPiece = "audienceChange", status?: number, snippet = "") {
    super(piece, blocked ? "limited" : "changed", message, status, snippet);
    Object.setPrototypeOf(this, BloksError.prototype);
    this.name = "BloksError";
  }

  // Rate limit or action block: stop and try later.
  get blocked(): boolean {
    return this.failure === "limited";
  }
}

export const isInstagramError = (error: unknown): error is InstagramError =>
  error instanceof InstagramError || (error instanceof Error && typeof (error as any).piece === "string" && typeof (error as any).failure === "string");

// One console line per failure: which piece, which kind, and what Instagram answered.
export function logInstagramError(error: unknown, context = ""): void {
  const prefix = context ? `${context}: ` : "";
  if (isInstagramError(error)) {
    const kind = error.failure === "limited"
      ? "Instagram is limiting requests"
      : error.failure === "changed"
        ? "Instagram changed something"
        : error.failure === "incomplete"
          ? "Incomplete list, treated as unknown"
          : error.failure === "session"
          ? "Instagram session problem"
          : "Network error";
    console.error(`${prefix}[${kind}] ${error.message}${error.snippet ? `\nAnswer started with: ${error.snippet}` : ""}`);
    return;
  }
  console.error(`${prefix}`, error);
}
