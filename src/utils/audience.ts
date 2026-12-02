// Close Friends and "Hide story from": reading both lists and changing them.
//
// What instagram.com itself does (checked on the web in Dec 2026):
// - Close Friends list: GET /api/v1/friendships/besties/ (REST, see fetchCloseFriendsIndex).
// - Everything else goes through Bloks, Meta's server-driven UI. The settings screens and
//   their actions are POSTs to /async/wbloks/fetch/?appid=<screen or action>&type=app|action
//   with the page's session tokens and a JSON `params` field:
//     close_friends_screen.make_close_friend  {user_id, should_not_make_close_friend}
//     hide_story_from_screen.hide_story_from  {user_id, username, should_unhide}
//     hide_story_from_screen_v2 (screen)      lists the accounts the story is hidden from
// The REST routes the mobile apps use (set_besties, blocked_reels, set_reel_block_status)
// answer 404 on the web. Every change is confirmed by reading the list back.
// The action params were captured from the settings screens themselves.
import { fetchCloseFriendsIndex, FollowerIndex, getWebSessionTokens, jazoest } from "./utils";

export type AudienceList = "besties" | "hidden_story";

const BLOKS = "com.instagram.portable_settings.privacy";
const HIDE_STORY_SCREEN = `${BLOKS}.hide_story_from_screen_v2`;
const HIDE_STORY_ACTION = `${BLOKS}.hide_story_from_screen.hide_story_from`;
const CLOSE_FRIEND_ACTION = `${BLOKS}.close_friends_screen.make_close_friend`;

let bloksVersion: string | null = null;

// The Bloks version the page was built with; requests without it are answered with HTML.
async function getBloksVersion(): Promise<string | null> {
  if (bloksVersion) {
    return bloksVersion;
  }
  try {
    const req = (window as any).require;
    const id = typeof req === "function" ? req("WebBloksVersioningID")?.versioningID : undefined;
    if (typeof id === "string" && id) {
      bloksVersion = id;
      return id;
    }
  } catch {
    // Module registry unavailable (the page was cleared or is not the Instagram app).
  }
  const fromHtml = (html: string) => html.match(/"WebBloksVersioningID",\[\],\{"versioningID":"([0-9a-f]+)"/)?.[1] ?? null;
  bloksVersion = fromHtml(document.documentElement.innerHTML);
  if (!bloksVersion) {
    try {
      bloksVersion = fromHtml(await (await fetch("https://www.instagram.com/", { credentials: "same-origin" })).text());
    } catch (e) {
      console.warn("Could not load the Bloks version:", e);
    }
  }
  return bloksVersion;
}

export class BloksError extends Error {
  readonly blocked: boolean;
  constructor(message: string, blocked = false) {
    super(message);
    Object.setPrototypeOf(this, BloksError.prototype);
    this.name = "BloksError";
    this.blocked = blocked;
  }
}

// One Bloks request. Resolves with the raw response text (Bloks payloads are not plain JSON
// data: the values sit inside a Lisp-like layout language).
async function bloks(appId: string, type: "app" | "action", params: Record<string, unknown>): Promise<string> {
  const [tokens, version] = await Promise.all([getWebSessionTokens(), getBloksVersion()]);
  if (!tokens || !version) {
    throw new BloksError("missing session tokens or Bloks version");
  }
  const body = new URLSearchParams({
    // The web client sends "0" here; the Instagram account id makes Bloks answer with an error.
    __user: "0",
    __a: "1",
    __comet_req: "7",
    fb_dtsg: tokens.fbDtsg,
    jazoest: jazoest(tokens.fbDtsg),
    lsd: tokens.lsd,
    params: JSON.stringify(params),
  });
  const url = `https://www.instagram.com/async/wbloks/fetch/?appid=${encodeURIComponent(appId)}&type=${type}&__bkv=${encodeURIComponent(version)}`;
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-FB-LSD": tokens.lsd },
    body: body.toString(),
  });
  const text = await response.text();
  const json = text.replace(/^for \(;;\);/, "");
  if (response.status === 429 || /feedback_required|checkpoint|rate limit|try again later|spam/i.test(json.slice(0, 1000))) {
    throw new BloksError(`HTTP ${response.status}: ${json.slice(0, 300)}`, true);
  }
  if (!response.ok || !json.startsWith("{")) {
    throw new BloksError(`HTTP ${response.status}, not a Bloks answer: ${text.slice(0, 200)}`);
  }
  if (/^\{"__ar":1,"error":/.test(json)) {
    throw new BloksError(json.slice(0, 300));
  }
  return json;
}

// Accounts you hide your stories from, read from the settings screen. Each account in the
// screen's data is a map whose keys are listed first: ("user_id", "username", …) followed by
// the values (<id>, "<username>", …). Function names in the layout are minified and change
// between releases, so the pattern only relies on the key names and the value shapes.
export async function fetchHiddenStoryIndex(): Promise<FollowerIndex> {
  const text = await bloks(HIDE_STORY_SCREEN, "app", {});
  const layout = text.replace(/\\\\\\"/g, '"').replace(/\\"/g, '"');
  if (!layout.includes("hide_story_from")) {
    throw new BloksError("the hide-story screen came back without its list");
  }
  const ids = new Set<string>();
  const usernames = new Set<string>();
  const entry = /"user_id",\s?"username"[^)]*\),\s?\([a-z0-9]{2,5},\s?\([a-z0-9]{2,5},\s?(\d{3,})\),\s?"([^"]{1,40})"/g;
  let match: RegExpExecArray | null;
  while ((match = entry.exec(layout)) !== null) {
    ids.add(match[1]);
    usernames.add(match[2].toLowerCase());
  }
  return { ids, usernames };
}

export const fetchAudienceIndex = (list: AudienceList): Promise<FollowerIndex> =>
  list === "besties" ? fetchCloseFriendsIndex() : fetchHiddenStoryIndex();

export interface AudienceChangeResult {
  readonly ok: boolean;
  // Rate limit or action block: stop and try later.
  readonly blocked: boolean;
  readonly detail: string;
}

// Changes one account, the way the settings screen does when its circle is tapped.
export async function changeAudience(
  list: AudienceList,
  user: { readonly id: string; readonly username: string },
  on: boolean,
): Promise<AudienceChangeResult> {
  try {
    if (list === "besties") {
      await bloks(CLOSE_FRIEND_ACTION, "action", { user_id: user.id, should_not_make_close_friend: !on });
    } else {
      await bloks(HIDE_STORY_ACTION, "action", { user_id: user.id, username: user.username, should_unhide: !on });
    }
    return { ok: true, blocked: false, detail: "sent" };
  } catch (error) {
    return {
      ok: false,
      blocked: error instanceof BloksError && error.blocked,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
