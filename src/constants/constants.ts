export const INSTAGRAM_HOSTNAME = "www.instagram.com";
export const UNFOLLOWERS_PER_PAGE = 50;

// ── Instagram: values copied from instagram.com's own web client ─────────────────────────
// Everything Instagram can change without notice lives here. Each entry says where it is
// used, what breaks when Instagram changes it, and how to read the new value in DevTools
// (F12 on instagram.com, Network tab, "Preserve log" on). MAINTENANCE.md has the same list
// as a table and the steps to follow when something stops working.
// utils/cancel-requests.ts (pending requests) is kept identical to upstream and has its
// own copies of a few of these values; see MAINTENANCE.md.

export const INSTAGRAM_ORIGIN = "https://www.instagram.com";

// App id of the instagram.com web client, sent as X-IG-App-ID on every /api/v1 call.
// Used in: utils.ts instagramApiHeaders (scan, besties, unfollow, following search).
// If it breaks: /api/v1 calls answer 400 "useragent mismatch" or an HTML page.
// Recapture: Network, filter "friendships", open any request, Request Headers > X-IG-App-ID.
export const INSTAGRAM_WEB_APP_ID = "936619743392459";
// Changed from "129477" to "359341" in Oct 2026.
// Used in: utils.ts instagramApiHeaders, as X-ASBD-ID.
// If it breaks: the friendships endpoints answer with the HTML page instead of JSON
// (scan error, console says "not JSON" / "Unexpected token '<'").
// Recapture: open your followers list on instagram.com, Network, filter "followers",
// Request Headers > X-ASBD-ID.
export const INSTAGRAM_ASBD_ID = "359341";

// The persisted GraphQL query instagram.com's own Unfollow button runs
// (fb_api_req_friendly_name "usePolarisUnfollowMutation"). Instagram can rotate
// this id on a deploy; if unfollows start failing with a GraphQL error, capture
// the button's /api/graphql request in DevTools and update it here.
// Not used at the moment: unfollows go through UNFOLLOW_PATH (REST). Kept because upstream has it.
export const INSTAGRAM_UNFOLLOW_DOC_ID = "27789106940691111";
export const INSTAGRAM_UNFOLLOW_FRIENDLY_NAME = "usePolarisUnfollowMutation";

// Followers / following of an account, one page per call.
// Used in: utils.ts friendshipsUrlGenerator (scan), isStillFollowing (unfollow check),
// the connection check.
// If it breaks: the scan stops on the first page with "could not load the followers/following".
// Recapture: open your following list on instagram.com, Network, filter "following": the
// request path, and its search_surface parameter.
export const friendshipsListPath = (userId: string, kind: "followers" | "following"): string =>
  `/api/v1/friendships/${userId}/${kind}/`;
export const FOLLOW_LIST_SEARCH_SURFACE = "follow_list_page";

// Close Friends list (one page on the web).
// Used in: utils.ts fetchCloseFriendsIndex (scan, audience changes read-back).
// If it breaks: the Close Friends filter stays disabled ("not known for this scan").
// Recapture: Settings > Close Friends on instagram.com, Network, filter "besties".
export const BESTIES_PATH = "/api/v1/friendships/besties/";

// Unfollow, as the profile's Following > Unfollow button does it.
// Used in: utils.ts unfollowUser.
// If it breaks: every account in the queue ends as "failed" with HTTP 404 or an HTML body.
// Recapture: unfollow someone from their profile, Network, filter "destroy": path, and the
// form fields container_module and nav_chain in the Payload tab.
export const unfollowPath = (userId: string): string => `/api/v1/friendships/destroy/${userId}/`;
export const UNFOLLOW_CONTAINER_MODULE = "profile";
export const UNFOLLOW_NAV_CHAIN = "PolarisProfilePostsTabRoot:profilePage:1:via_cold_start";

// X-IG-WWW-Claim: stored by instagram.com in sessionStorage and refreshed from a response header.
// Used in: utils.ts instagramApiHeaders / rememberWwwClaim.
// If it breaks: rarely matters ("0" is accepted); requests may start answering 401.
// Recapture: Application tab > Session Storage > www.instagram.com, and Response Headers
// of any /api/v1 call.
export const WWW_CLAIM_STORAGE_KEY = "www-claim-v2";
export const WWW_CLAIM_RESPONSE_HEADER = "x-ig-set-www-claim";

// Session tokens for form POSTs (fb_dtsg, lsd) and the client revision.
// Used in: utils.ts getWebSessionTokens / parsers.ts parseSessionTokens (unfollow, Bloks).
// If it breaks: unfollow fails with "could not find the fb_dtsg/lsd session tokens", and
// close friends / hidden story stop loading.
// Recapture: Console on instagram.com: require("DTSGInitialData").token, require("LSD").token,
// require("SiteData").client_revision. If require is gone, search the page source (Ctrl+U)
// for "DTSGInitialData" and "LSD" and adjust the patterns.
export const SESSION_TOKEN_MODULES = { dtsg: "DTSGInitialData", lsd: "LSD", siteData: "SiteData" } as const;
export const DTSG_HTML_PATTERNS: readonly RegExp[] = [/"DTSGInitialData",\[\],\{"token":"([^"]+)"/, /"dtsg":\{"token":"([^"]+)"/];
export const LSD_HTML_PATTERN = /"LSD",\[\],\{"token":"([^"]+)"/;
export const CLIENT_REVISION_HTML_PATTERN = /"client_revision":(\d+)/;

// Prefix Instagram puts before some JSON answers so they cannot be loaded as scripts.
// Used in: parsers.ts stripJsonPrefix (unfollow, Bloks).
export const JSON_GUARD_PREFIX = /^for \(;;\);/;

// Bloks: Meta's server-driven settings screens (Close Friends changes, hidden story).
// Used in: audience.ts bloks().
// If it breaks: close friends / hidden story changes and the hidden-story read fail with
// "not a Bloks answer" or a Bloks error.
// Recapture: Settings > Close Friends on instagram.com, tick someone, Network, filter "wbloks":
// path, query (appid, type, __bkv) and the Payload fields (__user, __a, __comet_req, params).
// __user must stay "0" even though the web client knows your id: the real id makes Bloks fail.
export const BLOKS_FETCH_PATH = "/async/wbloks/fetch/";
export const BLOKS_FORM_FIELDS = { __user: "0", __a: "1", __comet_req: "7" } as const;
// Version of the Bloks bundle the page was built with; requests without it get HTML back.
// Recapture: Console: require("WebBloksVersioningID").versioningID, or the __bkv query
// parameter of any wbloks request. If require is gone, search the page source for
// "WebBloksVersioningID" and adjust the pattern.
export const BLOKS_VERSION_MODULE = "WebBloksVersioningID";
export const BLOKS_VERSION_HTML_PATTERN = /"WebBloksVersioningID",\[\],\{"versioningID":"([0-9a-f]+)"/;
// Screen and action ids (the appid query parameter).
// Recapture: the appid of each wbloks request when you open Settings > Hide story from,
// tick/untick someone there, and tick/untick someone in Settings > Close Friends.
// The params of each action are in the request Payload, field "params".
export const BLOKS_PRIVACY_PREFIX = "com.instagram.portable_settings.privacy";
export const BLOKS_HIDE_STORY_SCREEN = `${BLOKS_PRIVACY_PREFIX}.hide_story_from_screen_v2`;
export const BLOKS_HIDE_STORY_ACTION = `${BLOKS_PRIVACY_PREFIX}.hide_story_from_screen.hide_story_from`;
export const BLOKS_CLOSE_FRIEND_ACTION = `${BLOKS_PRIVACY_PREFIX}.close_friends_screen.make_close_friend`;
// Error answer from Bloks (valid JSON, but an error instead of a screen).
export const BLOKS_ERROR_PATTERN = /^\{"__ar":1,"error":/;
// Hidden-story list inside the screen's layout. Each account is a map whose keys come first,
// ("user_id", "username", …), then the values (<id>, "<username>", …). The function names
// around them are minified and change between releases, so the pattern only relies on the
// key names and the value shapes. The marker must appear in a valid answer.
// If it breaks: the hidden-story filter stays disabled and the connection check reports
// "hidden-story list". Recapture: Settings > Hide story from, Network, filter "wbloks",
// Response of the hide_story_from_screen_v2 request; search it for "user_id".
export const BLOKS_HIDDEN_STORY_MARKER = "hide_story_from";
// Key header that opens each account of the list; used to notice when the entry pattern
// reads fewer accounts than the list has (then the list counts as unknown, not as shorter).
export const BLOKS_HIDDEN_STORY_LIST_HEADER = /"user_id",\s?"username",\s?"name"/;
export const BLOKS_HIDDEN_STORY_ENTRY_PATTERN = /"user_id",\s?"username"[^)]*\),\s?\([a-z0-9]{2,5},\s?\([a-z0-9]{2,5},\s?(\d{3,})\),\s?"([^"]{1,40})"/;

// "Instagram is limiting me" as opposed to "Instagram changed something": HTTP 429, or one of
// these texts in an error answer. Anything else that fails is treated as a change.
// Used in: parsers.ts isLimitAnswer (scan, unfollow, Bloks, connection check).
// Recapture: when Instagram blocks an action, copy the response body from the Network tab;
// add any new wording here.
export const LIMIT_HTTP_STATUS = 429;
export const LIMIT_TEXT_PATTERN = /feedback_required|checkpoint|action_blocked|rate limit|try again later|please wait|spam/i;

// Page-count safety cap for loading the viewer's own following and followers lists
// (see utils/utils.ts and main.tsx). Instagram returns ~25 users per page no
// matter what `count` asks for, so 250 pages stopped at ~5,700 accounts. The cap
// only guards against an endless walk (a stuck cursor is caught separately in
// main.tsx), so it sits far above any real list: following tops out at 7,500.
export const FOLLOWING_PAGE_SAFETY_LIMIT = 2000;
export const FOLLOWERS_PAGE_SAFETY_LIMIT = 2000;
// A long safety sleep is taken once every this many scan requests.
export const CHECKS_BEFORE_LONG_SLEEP = 15;
export const RATE_LIMIT_COOLDOWN_SECONDS = 30;
export const WHITELISTED_RESULTS_STORAGE_KEY = "iu_whitelisted-results";
export const TIMINGS_STORAGE_KEY = "iu_timings";
export const LAST_SCAN_RESULTS_STORAGE_KEY = "iu_last-scan-results";
export const LAST_SCAN_TIMESTAMP_STORAGE_KEY = "iu_last-scan-time";
export const LAST_SCAN_COMPLETE_STORAGE_KEY = "iu_last-scan-complete";
// "1" when the saved scan also holds the followers you don't follow back.
export const LAST_SCAN_FOLLOWERS_STORAGE_KEY = "iu_last-scan-followers";
// Persisted across reloads: starting a scan/unfollow before this is refused.
export const BLOCKED_UNTIL_STORAGE_KEY = "iu_blocked_until";
export const BLOCKED_COOLDOWN_MS = 10 * 60 * 1000;

//TIMINGS CONSTANTS
export const DEFAULT_TIME_BETWEEN_SEARCH_CYCLES = 1000;
export const DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES = 10000;
export const DEFAULT_TIME_BETWEEN_UNFOLLOWS = 4000;
export const DEFAULT_TIME_TO_WAIT_AFTER_FIVE_UNFOLLOWS = 300000;
export const DEFAULT_USERS_PER_SEARCH_CYCLE = 50;

// FILTER CONSTANTS
export const WITHOUT_PROFILE_PICTURE_URL_IDS = [
  "44884218_345707102882519_2446069589734326272_n",
  "464760996_1254146839119862_3605321457742435801_n",
];

// ── Pending Requests feature ──────────────────────────────────────────────
export const CANCEL_WHITELIST_STORAGE_KEY = "iucr_whitelist";
// Scan/cancel pacing (anti-ban). Reuses the search-cycle defaults above for the scan timings.
export const DEFAULT_TIME_BETWEEN_CANCELS = 5000;
export const DEFAULT_CANCELS_BEFORE_PAUSE = 5;
export const DEFAULT_TIME_TO_WAIT_AFTER_BURST = 60000;
// Block recovery: the cooldown grows with each attempt on the same account (1, 2, 3 minutes),
// attempts are capped, and several accounts refused in a row stop the run - that pattern means a
// session or header problem that no amount of waiting fixes.
export const RATE_LIMIT_COOLDOWN = 60000;
export const MAX_BLOCK_RETRIES = 3;
export const MAX_CONSECUTIVE_BLOCKS = 3;
// The pending scan makes up to three requests per account (the follower scan gets a whole page per request),
// so it needs a slower pace of its own to stay under Instagram's limits.
export const PROFILES_BEFORE_SCAN_PAUSE = 10;
export const SCAN_BATCH_SIZES: readonly number[] = [20, 50, 100];
// ETA estimates (ms per request) + minimums for the settings panel.
export const EST_SCAN_REQUEST_MS = 800;
export const EST_CANCEL_REQUEST_MS = 800;
export const MIN_SCAN_DELAY = 3000;
export const MIN_SCAN_LONG_PAUSE = 15000;
export const MIN_TIME_BETWEEN_CANCELS = 3000;
export const MIN_BURST_PAUSE = 30000;
