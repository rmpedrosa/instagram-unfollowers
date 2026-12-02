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
import {
  BLOKS_CLOSE_FRIEND_ACTION,
  BLOKS_FETCH_PATH,
  BLOKS_FORM_FIELDS,
  BLOKS_HIDE_STORY_ACTION,
  BLOKS_HIDE_STORY_SCREEN,
  BLOKS_VERSION_MODULE,
  INSTAGRAM_ORIGIN,
} from "../constants/constants";
import { BloksError, InstagramPiece } from "./instagram-errors";
import { parseBloksAnswer, parseBloksVersion, parseHiddenStoryScreen } from "./parsers";

export { BloksError };

export type AudienceList = "besties" | "hidden_story";

let bloksVersion: string | null = null;

// The Bloks version the page was built with; requests without it are answered with HTML.
export async function getBloksVersion(): Promise<string | null> {
  if (bloksVersion) {
    return bloksVersion;
  }
  try {
    const req = (window as any).require;
    const id = typeof req === "function" ? req(BLOKS_VERSION_MODULE)?.versioningID : undefined;
    if (typeof id === "string" && id) {
      bloksVersion = id;
      return id;
    }
  } catch {
    // Module registry unavailable (the page was cleared or is not the Instagram app).
  }
  bloksVersion = parseBloksVersion(document.documentElement.innerHTML);
  if (!bloksVersion) {
    try {
      bloksVersion = parseBloksVersion(await (await fetch(`${INSTAGRAM_ORIGIN}/`, { credentials: "same-origin" })).text());
    } catch (e) {
      console.warn("Could not load the Bloks version:", e);
    }
  }
  return bloksVersion;
}

// One Bloks request. Resolves with the raw response text (Bloks payloads are not plain JSON
// data: the values sit inside a Lisp-like layout language).
async function bloks(appId: string, type: "app" | "action", params: Record<string, unknown>, piece: InstagramPiece): Promise<string> {
  const [tokens, version] = await Promise.all([getWebSessionTokens(), getBloksVersion()]);
  if (!tokens || !version) {
    throw new BloksError(!tokens ? "missing session tokens (fb_dtsg/lsd)" : "missing Bloks version", false, !tokens ? "session" : "bloksVersion");
  }
  const body = new URLSearchParams({
    // The web client sends "0" as __user; the Instagram account id makes Bloks answer with an error.
    ...BLOKS_FORM_FIELDS,
    fb_dtsg: tokens.fbDtsg,
    jazoest: jazoest(tokens.fbDtsg),
    lsd: tokens.lsd,
    params: JSON.stringify(params),
  });
  const url = `${INSTAGRAM_ORIGIN}${BLOKS_FETCH_PATH}?appid=${encodeURIComponent(appId)}&type=${type}&__bkv=${encodeURIComponent(version)}`;
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-FB-LSD": tokens.lsd },
    body: body.toString(),
  });
  const text = await response.text();
  return parseBloksAnswer(
    { status: response.status, ok: response.ok, contentType: response.headers.get("content-type") || "", text, url },
    piece,
  );
}

// Accounts you hide your stories from, read from the settings screen (parsing in parsers.ts).
export async function fetchHiddenStoryIndex(): Promise<FollowerIndex> {
  return parseHiddenStoryScreen(await bloks(BLOKS_HIDE_STORY_SCREEN, "app", {}, "hiddenStory"));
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
      await bloks(BLOKS_CLOSE_FRIEND_ACTION, "action", { user_id: user.id, should_not_make_close_friend: !on }, "audienceChange");
    } else {
      await bloks(BLOKS_HIDE_STORY_ACTION, "action", { user_id: user.id, username: user.username, should_unhide: !on }, "audienceChange");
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
