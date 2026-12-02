// Reading Instagram's answers. Every function here is pure: it gets the text (and status) of an
// answer and returns data or throws an InstagramError, without fetch, DOM or storage, so it can
// be tested against saved answers (tests/parsers.test.ts). The patterns and ids it relies on are
// in constants/constants.ts.
import type { FollowerIndex, FriendshipsPage } from "./utils";
import {
  BLOKS_ERROR_PATTERN,
  BLOKS_HIDDEN_STORY_ENTRY_PATTERN,
  BLOKS_HIDDEN_STORY_LIST_HEADER,
  BLOKS_HIDDEN_STORY_MARKER,
  BLOKS_VERSION_HTML_PATTERN,
  CLIENT_REVISION_HTML_PATTERN,
  DTSG_HTML_PATTERNS,
  JSON_GUARD_PREFIX,
  LIMIT_HTTP_STATUS,
  LIMIT_TEXT_PATTERN,
  LSD_HTML_PATTERN,
} from "../constants/constants";
import { BloksError, InstagramApiError, InstagramError, InstagramPiece, snippetOf } from "./instagram-errors";

// What a fetch Response carries that the parsers need; tests build it by hand.
export interface RawAnswer {
  readonly status: number;
  readonly ok: boolean;
  readonly contentType: string;
  readonly text: string;
  // The URL that was requested, and where the answer finally came from (after redirects).
  readonly url?: string;
  readonly finalUrl?: string;
  readonly redirected?: boolean;
}

export interface WebSessionTokens {
  readonly fbDtsg: string;
  readonly lsd: string;
  readonly revision?: string;
}

export const stripJsonPrefix = (text: string): string => text.replace(JSON_GUARD_PREFIX, "");

// "Instagram is limiting me": HTTP 429 or a limit message in the answer.
export const isLimitAnswer = (status: number, text: string): boolean =>
  status === LIMIT_HTTP_STATUS || LIMIT_TEXT_PATTERN.test(text);

// fb_dtsg, lsd and the client revision from the page HTML. null when the tokens are missing.
export function parseSessionTokens(html: string): WebSessionTokens | null {
  let fbDtsg: string | undefined;
  for (const pattern of DTSG_HTML_PATTERNS) {
    fbDtsg = pattern.exec(html)?.[1];
    if (fbDtsg) {
      break;
    }
  }
  const lsd = LSD_HTML_PATTERN.exec(html)?.[1];
  if (!fbDtsg || !lsd) {
    return null;
  }
  return { fbDtsg, lsd, revision: CLIENT_REVISION_HTML_PATTERN.exec(html)?.[1] };
}

export const parseBloksVersion = (html: string): string | null => BLOKS_VERSION_HTML_PATTERN.exec(html)?.[1] ?? null;

// Which list a friendships URL reads, for error messages.
export const friendshipsPieceOf = (url: string): InstagramPiece =>
  /\/besties\//.test(url) ? "besties" : /\/followers\//.test(url) ? "followers" : "following";

// One page of /api/v1/friendships/<id>/followers|following/ or /besties/.
export function parseFriendshipsPage(answer: RawAnswer): FriendshipsPage {
  const url = answer.url ?? "";
  const piece = friendshipsPieceOf(url);
  const snippet = snippetOf(answer.text, 200);
  const describe = () =>
    `Instagram returned HTTP ${answer.status} (${answer.contentType || "no content-type"}, redirected ${answer.redirected ?? false}, final URL ${answer.finalUrl ?? url}) for ${url}: ${snippet}`;
  if (!answer.ok) {
    throw new InstagramApiError(answer.status, describe(), false, piece, isLimitAnswer(answer.status, answer.text) ? "limited" : "changed", snippet);
  }
  // Instagram answers throttled or unauthorised API calls with its 200 HTML
  // page, sometimes even labelled as JSON, so parse defensively.
  let data: any;
  try {
    if (!/json/i.test(answer.contentType)) {
      throw new Error("not JSON");
    }
    data = JSON.parse(answer.text);
  } catch {
    throw new InstagramApiError(answer.status, `${describe()} (not JSON)`, true, piece, "changed", snippet);
  }
  if (data?.status === "fail" || (!data?.users && data?.message)) {
    const message = String(data?.message || `Instagram returned failure status for ${url}`);
    throw new InstagramApiError(answer.status, message, false, piece, isLimitAnswer(answer.status, message) ? "limited" : "changed", snippet);
  }
  if (!Array.isArray(data?.users)) {
    throw new InstagramApiError(answer.status, `no "users" list in the answer: ${snippet}`, false, piece, "changed", snippet);
  }
  return data as FriendshipsPage;
}

// A Bloks answer: the JSON text without its guard prefix. Throws BloksError.
export function parseBloksAnswer(answer: RawAnswer, piece: InstagramPiece): string {
  const json = stripJsonPrefix(answer.text);
  const snippet = snippetOf(json);
  if (isLimitAnswer(answer.status, json.slice(0, 1000))) {
    throw new BloksError(`HTTP ${answer.status}: ${snippet}`, true, piece, answer.status, snippet);
  }
  if (!answer.ok || !json.startsWith("{")) {
    throw new BloksError(`HTTP ${answer.status}, not a Bloks answer: ${snippetOf(answer.text, 200)}`, false, piece, answer.status, snippet);
  }
  if (BLOKS_ERROR_PATTERN.test(json)) {
    throw new BloksError(`Bloks error: ${snippet}`, false, piece, answer.status, snippet);
  }
  return json;
}

// Accounts you hide your story from, from the hide_story_from_screen_v2 answer (already
// through parseBloksAnswer). The layout is escaped once or twice inside the JSON.
export function parseHiddenStoryScreen(json: string): FollowerIndex {
  const layout = json.replace(/\\\\\\"/g, '"').replace(/\\"/g, '"');
  if (!layout.includes(BLOKS_HIDDEN_STORY_MARKER)) {
    throw new BloksError("the hide-story screen came back without its list", false, "hiddenStory", undefined, snippetOf(json));
  }
  const ids = new Set<string>();
  const usernames = new Set<string>();
  const entry = new RegExp(BLOKS_HIDDEN_STORY_ENTRY_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  let matched = 0;
  while ((match = entry.exec(layout)) !== null) {
    matched++;
    ids.add(match[1]);
    usernames.add(match[2].toLowerCase());
  }
  // Every account in the list starts with the same key header; if the pattern read fewer
  // accounts than there are headers, part of the list was missed.
  const headers = (layout.match(new RegExp(BLOKS_HIDDEN_STORY_LIST_HEADER.source, "g")) ?? []).length;
  if (matched === 0 || matched < headers) {
    throw new InstagramError(
      "hiddenStory",
      "incomplete",
      matched === 0 ? "no accounts read from the list; treated as unknown" : `read ${matched} of ${headers} accounts; treated as unknown`,
      undefined,
      snippetOf(json),
    );
  }
  return { ids, usernames };
}

// Close Friends: an empty list, or a page with fewer users than its own page_size, means the
// read cannot be trusted. Throws so the caller keeps the flags unknown.
export function checkAudienceListComplete(piece: InstagramPiece, total: number, pageShortBy: number): void {
  if (total === 0) {
    throw new InstagramError(piece, "incomplete", "the list came back empty; treated as unknown");
  }
  if (pageShortBy > 0) {
    throw new InstagramError(piece, "incomplete", `${pageShortBy} account(s) fewer than the answer's page_size; treated as unknown`);
  }
}

export type UnfollowAnswer =
  | { readonly outcome: "blocked"; readonly detail: string }
  | { readonly outcome: "failed"; readonly detail: string }
  | { readonly outcome: "answered"; readonly data: any };

// The answer to POST /api/v1/friendships/destroy/<id>/. "answered" still has to be confirmed
// (friendship_status or a search of the following list): a 2xx alone proves nothing.
export function parseUnfollowAnswer(answer: RawAnswer): UnfollowAnswer {
  let data: any = null;
  try {
    data = JSON.parse(stripJsonPrefix(answer.text));
  } catch {
    // Not JSON; reported below with enough context to see what came back.
  }

  const errorText = JSON.stringify(data?.errors ?? data?.error ?? "") + ` ${data?.message ?? ""} ${data?.errorSummary ?? ""}`;
  if (data?.spam === true || isLimitAnswer(answer.status, errorText)) {
    return { outcome: "blocked", detail: `HTTP ${answer.status}: ${errorText.trim()}` };
  }
  if (!answer.ok || data === null || data.errors || data.error || data.status !== "ok") {
    const body = data === null
      ? `not JSON (content-type ${answer.contentType}, redirected ${answer.redirected ?? false}, final URL ${answer.finalUrl ?? answer.url ?? ""}): ${snippetOf(answer.text)}`
      : JSON.stringify(data).slice(0, 1000);
    return { outcome: "failed", detail: `HTTP ${answer.status}, body ${body}` };
  }
  return { outcome: "answered", data };
}
