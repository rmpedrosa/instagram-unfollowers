import { UserNode } from "../model/user";
import { DEFAULT_USERS_PER_SEARCH_CYCLE, INSTAGRAM_ASBD_ID, INSTAGRAM_WEB_APP_ID, UNFOLLOWERS_PER_PAGE, WITHOUT_PROFILE_PICTURE_URL_IDS } from "../constants/constants";
import { ScanningTab } from "../model/scanning-tab";
import { FilterMode, ScanningFilter } from "../model/scanning-filter";
import { ResultsSort } from "../model/results-sort";
import { UnfollowLogEntry } from "../model/unfollow-log-entry";
import { UnfollowFilter } from "../model/unfollow-filter";

export async function copyListToClipboard(nonFollowersList: readonly UserNode[], onCopied: () => void): Promise<void> {
  const sortedList = [...nonFollowersList].sort((a, b) => (a.username > b.username ? 1 : -1));

  let output = '';
  sortedList.forEach(user => {
    output += user.username + '\n';
  });

  await navigator.clipboard.writeText(output);
  onCopied();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// tagNamesOf adds each account's tag names to the export.
export function exportToJSON(users: readonly UserNode[], tagNamesOf?: (userId: string) => readonly string[]) {
  const data = tagNamesOf ? users.map(user => ({ ...user, tags: tagNamesOf(user.id) })) : users;
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "instagram_unfollowers.json");
}

// Spreadsheet apps execute cells starting with these characters, so they get a
// leading apostrophe and every cell is quoted.
function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportToCSV(users: readonly UserNode[], tagNamesOf?: (userId: string) => readonly string[]) {
  const headers = ['id', 'username', 'full_name', 'is_verified', 'is_private', 'you_follow', 'follows_you', 'close_friend', 'story_hidden', 'tags', 'profile_pic_url'];
  const rows = users.map(user => [
    user.id,
    user.username,
    user.full_name,
    user.is_verified,
    user.is_private,
    user.followed_by_viewer !== false,
    user.follows_viewer,
    user.is_bestie ?? '',
    user.is_story_hidden ?? '',
    tagNamesOf ? tagNamesOf(user.id).join('; ') : '',
    user.profile_pic_url
  ].map(csvCell).join(","));

  // BOM so Excel reads the file as UTF-8 (Turkish characters), CRLF for Windows.
  const csvContent = "\ufeff" + headers.join(",") + "\r\n" + rows.join("\r\n");
  downloadBlob(new Blob([csvContent], { type: "text/csv;charset=utf-8" }), "instagram_unfollowers.csv");
}

export function getMaxPage(nonFollowersList: readonly UserNode[]): number {
  const pageCalc = Math.ceil(nonFollowersList.length / UNFOLLOWERS_PER_PAGE);
  return pageCalc < 1 ? 1 : pageCalc;
}

export function deduplicateUsersById(users: readonly UserNode[], seenIds = new Set<string>()): UserNode[] {
  return users.filter(user => {
    if (seenIds.has(user.id)) {
      return false;
    }
    seenIds.add(user.id);
    return true;
  });
}

const compareUsernames = (a: UserNode, b: UserNode): number => (a.username > b.username ? 1 : -1);

// Accounts without a rank (older caches) go last in both date orders.
const rankOrInfinity = (user: UserNode): number => user.follow_rank ?? Number.POSITIVE_INFINITY;

export function sortUsers(users: readonly UserNode[], sort: ResultsSort = 'alphabetical'): UserNode[] {
  const sorted = [...users];
  switch (sort) {
    case 'alphabetical':
      return sorted.sort(compareUsernames);
    case 'recent':
      return sorted.sort((a, b) => rankOrInfinity(a) - rankOrInfinity(b) || compareUsernames(a, b));
    case 'oldest':
      return sorted.sort((a, b) => {
        const ra = rankOrInfinity(a);
        const rb = rankOrInfinity(b);
        if (ra === rb) {
          return compareUsernames(a, b);
        }
        if (ra === Number.POSITIVE_INFINITY) {
          return 1;
        }
        if (rb === Number.POSITIVE_INFINITY) {
          return -1;
        }
        return rb - ra;
      });
    default:
      return assertUnreachable(sort);
  }
}

export function getCurrentPageUnfollowers(nonFollowersList: readonly UserNode[], currentPage: number, sort: ResultsSort = 'alphabetical'): readonly UserNode[] {
  const sortedList = sortUsers(nonFollowersList, sort);
  const startIndex = UNFOLLOWERS_PER_PAGE * (currentPage - 1);
  return sortedList.slice(startIndex, startIndex + UNFOLLOWERS_PER_PAGE);
}

export function isWithoutProfilePicture(user: UserNode): boolean {
  if (!user.profile_pic_url) {
    return true;
  }
  return WITHOUT_PROFILE_PICTURE_URL_IDS.some(id => user.profile_pic_url.includes(id));
}

// True when two entries refer to the same Instagram account. Pasted whitelist
// entries only carry a reliable username, so the username is compared too.
export function isSameAccount(a: UserNode, b: UserNode): boolean {
  return a.id === b.id || a.username.trim().toLowerCase() === b.username.trim().toLowerCase();
}

export function matchesFilterMode(mode: FilterMode, hasAttribute: boolean): boolean {
  switch (mode) {
    case 'all':
      return true;
    case 'only':
      return hasAttribute;
    case 'exclude':
      return !hasAttribute;
    default:
      return assertUnreachable(mode);
  }
}

// What getUsersForDisplay needs from the tags. Without it, tag filters and tag
// protection are ignored.
export interface DisplayContext {
  readonly tagIdsOf: (userId: string) => readonly string[];
  readonly protectedTagIds: ReadonlySet<string>;
}

export function isProtectedByTag(userId: string, context?: DisplayContext): boolean {
  return Boolean(context && context.protectedTagIds.size > 0 && context.tagIdsOf(userId).some(id => context.protectedTagIds.has(id)));
}

function matchesTagFilter(userId: string, filter: ScanningFilter, context?: DisplayContext): boolean {
  if (!context || (filter.tagIds.length === 0 && !filter.untagged)) {
    return true;
  }
  const ids = context.tagIdsOf(userId);
  if (filter.untagged && ids.length === 0) {
    return true;
  }
  if (filter.tagIds.length === 0) {
    return false;
  }
  return filter.tagMatch === 'all'
    ? filter.tagIds.every(id => ids.includes(id))
    : filter.tagIds.some(id => ids.includes(id));
}

export function getUsersForDisplay(
  results: readonly UserNode[],
  whitelistedResults: readonly UserNode[],
  currentTab: ScanningTab,
  searchTerm: string,
  filter: ScanningFilter,
  context?: DisplayContext,
): readonly UserNode[] {
  const users: UserNode[] = [];
  const whitelistedIds = new Set(whitelistedResults.map(user => user.id));
  // Usernames pasted into the whitelist get a placeholder id that never matches a real
  // account, so whitelisted entries are matched by username as well.
  const whitelistedUsernames = new Set(whitelistedResults.map(user => user.username.trim().toLowerCase()));
  for (const result of results) {
    const isWhitelisted =
      whitelistedIds.has(result.id) ||
      whitelistedUsernames.has(result.username.trim().toLowerCase()) ||
      isProtectedByTag(result.id, context);
    switch (currentTab) {
      case "non_whitelisted":
        if (isWhitelisted) {
          continue;
        }
        break;
      case "whitelisted":
        if (!isWhitelisted) {
          continue;
        }
        break;
      default:
        assertUnreachable(currentTab);
    }
    if (!matchesFilterMode(filter.following ?? 'only', result.followed_by_viewer !== false)) {
      continue;
    }
    if (filter.relationship === 'non_followers' && result.follows_viewer) {
      continue;
    }
    if (filter.relationship === 'followers' && !result.follows_viewer) {
      continue;
    }
    if (!matchesFilterMode(filter.verified, result.is_verified)) {
      continue;
    }
    if (!matchesFilterMode(filter.privateAccounts, result.is_private)) {
      continue;
    }
    if (filter.noPicture !== 'all' && !matchesFilterMode(filter.noPicture, isWithoutProfilePicture(result))) {
      continue;
    }
    if (!matchesFilterMode(filter.closeFriends, result.is_bestie === true)) {
      continue;
    }
    if (!matchesFilterMode(filter.hiddenStory ?? 'all', result.is_story_hidden === true)) {
      continue;
    }
    if (!matchesTagFilter(result.id, filter, context)) {
      continue;
    }
    const userMatchesSearchTerm =
      result.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (result.full_name ?? "").toLowerCase().includes(searchTerm.toLowerCase());
    if (searchTerm !== "" && !userMatchesSearchTerm) {
      continue;
    }
    users.push(result);
  }
  return users;
}

export function getUnfollowLogForDisplay(log: readonly UnfollowLogEntry[], searchTerm: string, filter: UnfollowFilter) {
  const entries: UnfollowLogEntry[] = [];
  for (const entry of log) {
    if (!filter.showSucceeded && entry.unfollowedSuccessfully) {
      continue;
    }
    if (!filter.showFailed && !entry.unfollowedSuccessfully) {
      continue;
    }
    const userMatchesSearchTerm = entry.user.username.toLowerCase().includes(searchTerm.toLowerCase());
    if (searchTerm !== "" && !userMatchesSearchTerm) {
      continue;
    }
    entries.push(entry);
  }
  return entries;
}

/**
 * When writing a switch-case with a finite number of cases, use this function in the
 * `default` clause of switch-case statements for exhaustive checking. This will make
 * TS complain until ALL cases are handled. For example, if we have a switch-case
 * in-which we evaluate every possible status of a component's state, if we add this
 * to the default clause and then add a new status to the state type, TS will complain
 * and force us to handle it as well, thus avoiding forgetting it.
 */
export function assertUnreachable(_value: never): never {
  throw new Error('Statement should be unreachable');
}

export function sleep(ms: number): Promise<any> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length !== 2) {
    return null;
  }
  return parts.pop()!.split(';').shift()!;
}

// --- Headers instagram.com's own web client sends on /api/v1 calls --------
// X-IG-WWW-Claim: Instagram stores it in sessionStorage ("www-claim-v2") and
// refreshes it via the X-IG-Set-WWW-Claim response header. "0" is accepted
// when none is known yet.
const WWW_CLAIM_STORAGE_KEY = 'www-claim-v2';
let wwwClaim: string | null = null;

function getWwwClaim(): string {
  if (wwwClaim === null) {
    try {
      wwwClaim = sessionStorage.getItem(WWW_CLAIM_STORAGE_KEY) || '0';
    } catch {
      wwwClaim = '0';
    }
  }
  return wwwClaim;
}

export function rememberWwwClaim(response: Response): void {
  const claim = response.headers.get('x-ig-set-www-claim');
  if (claim) {
    wwwClaim = claim;
    try {
      sessionStorage.setItem(WWW_CLAIM_STORAGE_KEY, claim);
    } catch {
      // Storage unavailable; the in-memory copy is enough.
    }
  }
}

// X-Web-Session-ID: three 6-char base36 groups, generated once per page load.
const webSessionId = [0, 0, 0].map(() => Math.random().toString(36).slice(2, 8).padEnd(6, '0')).join(':');

export function instagramApiHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const csrftoken = getCookie('csrftoken') || '';
  const headers: Record<string, string> = {
    'X-IG-App-ID': INSTAGRAM_WEB_APP_ID,
    'X-ASBD-ID': INSTAGRAM_ASBD_ID,
    'X-IG-WWW-Claim': getWwwClaim(),
    'X-Web-Session-ID': webSessionId,
    'X-Requested-With': 'XMLHttpRequest',
    'Accept': '*/*',
    ...extra,
  };
  if (csrftoken) {
    headers['X-CSRFToken'] = csrftoken;
  }
  return headers;
}

export type UnfollowOutcome = 'unfollowed' | 'failed' | 'blocked';

export interface UnfollowResult {
  readonly outcome: UnfollowOutcome;
  readonly detail: string;
}

interface WebSessionTokens {
  readonly fbDtsg: string;
  readonly lsd: string;
  readonly revision?: string;
}

let cachedWebSessionTokens: WebSessionTokens | null = null;

function tokensFromHtml(html: string): WebSessionTokens | null {
  const fbDtsg = /"DTSGInitialData",\[\],\{"token":"([^"]+)"/.exec(html)?.[1] ?? /"dtsg":\{"token":"([^"]+)"/.exec(html)?.[1];
  const lsd = /"LSD",\[\],\{"token":"([^"]+)"/.exec(html)?.[1];
  if (!fbDtsg || !lsd) {
    return null;
  }
  return { fbDtsg, lsd, revision: /"client_revision":(\d+)/.exec(html)?.[1] };
}

// fb_dtsg and lsd are the per-session tokens instagram.com's GraphQL writes
// carry. They come from the page's module registry when it is still loaded,
// otherwise from the inline page data, otherwise from a fresh copy of the page.
export async function getWebSessionTokens(): Promise<WebSessionTokens | null> {
  if (cachedWebSessionTokens !== null) {
    return cachedWebSessionTokens;
  }
  try {
    const req = (window as any).require;
    if (typeof req === 'function') {
      const fbDtsg = req('DTSGInitialData')?.token;
      const lsd = req('LSD')?.token;
      if (fbDtsg && lsd) {
        cachedWebSessionTokens = { fbDtsg, lsd, revision: String(req('SiteData')?.client_revision ?? '') || undefined };
        return cachedWebSessionTokens;
      }
    }
  } catch {
    // Module registry unavailable; fall back to the HTML.
  }
  cachedWebSessionTokens = tokensFromHtml(document.documentElement.innerHTML);
  if (cachedWebSessionTokens === null) {
    try {
      const res = await fetch('https://www.instagram.com/', { credentials: 'same-origin' });
      cachedWebSessionTokens = tokensFromHtml(await res.text());
    } catch (e) {
      console.warn('Could not load Instagram session tokens:', e);
    }
  }
  return cachedWebSessionTokens;
}

// Instagram's checksum of fb_dtsg: "2" followed by the sum of its char codes.
export function jazoest(fbDtsg: string): string {
  let sum = 0;
  for (let i = 0; i < fbDtsg.length; i++) {
    sum += fbDtsg.charCodeAt(i);
  }
  return `2${sum}`;
}

export function findFriendshipStatus(node: any): any {
  if (node === null || typeof node !== 'object') {
    return undefined;
  }
  if (node.friendship_status && typeof node.friendship_status === 'object') {
    return node.friendship_status;
  }
  for (const value of Object.values(node)) {
    const found = findFriendshipStatus(value);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

// Searches the viewer's own following list for one account, the same way the
// followers search in probe/issue.md works. Returns null if the lookup failed.
export async function isStillFollowing(user: { readonly id: string; readonly username: string }): Promise<boolean | null> {
  const viewerId = getCookie('ds_user_id');
  if (viewerId === null) {
    return null;
  }
  const url = `https://www.instagram.com/api/v1/friendships/${viewerId}/following/?count=12&query=${encodeURIComponent(user.username)}&search_surface=follow_list_page`;
  try {
    const page = await fetchFriendshipsPageFromUrl(url);
    const target = user.username.toLowerCase();
    return (page.users ?? []).some(u => {
      const { ids, username } = extractUserIdentities(u);
      return ids.includes(user.id) || username === target;
    });
  } catch (e) {
    console.warn(`Could not verify unfollow of ${user.username}:`, e);
    return null;
  }
}

// Unfollows the way instagram.com's own Unfollow button does (Oct 2026):
// POST /api/v1/friendships/destroy/<id>/ with the same headers and form body
// the web client sends. It only counts once Instagram confirms the follow is
// gone: the response's friendship_status says so, or a follow-up search of
// the viewer's following list no longer finds the account. A 2xx alone proves
// nothing (Instagram answers unknown routes with a 200 HTML page).
export async function unfollowUser(user: { readonly id: string; readonly username: string }, csrftoken: string): Promise<UnfollowResult> {
  const tokens = await getWebSessionTokens();
  if (tokens === null) {
    return { outcome: 'failed', detail: 'could not find the fb_dtsg/lsd session tokens on the page' };
  }
  const body = new URLSearchParams({
    container_module: 'profile',
    nav_chain: 'PolarisProfilePostsTabRoot:profilePage:1:via_cold_start',
    user_id: user.id,
    jazoest: jazoest(tokens.fbDtsg),
    fb_dtsg: tokens.fbDtsg,
  });
  const extra: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'X-CSRFToken': csrftoken,
  };
  if (tokens.revision) {
    extra['X-Instagram-AJAX'] = tokens.revision;
  }

  const res = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${user.id}/`, {
    headers: instagramApiHeaders(extra),
    method: 'POST',
    credentials: 'same-origin',
    body: body.toString(),
  });
  rememberWwwClaim(res);
  const text = await res.text().catch(() => '');
  let data: any = null;
  try {
    data = JSON.parse(text.replace(/^for \(;;\);/, ''));
  } catch {
    // Not JSON; reported below with enough context to see what came back.
  }

  const errorText = JSON.stringify(data?.errors ?? data?.error ?? '') + ` ${data?.message ?? ''} ${data?.errorSummary ?? ''}`;
  const isActionBlocked =
    res.status === 429 ||
    data?.spam === true ||
    /feedback_required|checkpoint|action_blocked|try again later|rate limit/i.test(errorText);
  if (isActionBlocked) {
    return { outcome: 'blocked', detail: `HTTP ${res.status}: ${errorText.trim()}` };
  }
  if (!res.ok || data === null || data.errors || data.error || data.status !== 'ok') {
    const body = data === null
      ? `not JSON (content-type ${res.headers.get('content-type')}, redirected ${res.redirected}, final URL ${res.url}): ${text.slice(0, 300)}`
      : JSON.stringify(data).slice(0, 1000);
    return { outcome: 'failed', detail: `HTTP ${res.status}, body ${body}` };
  }

  const fs = findFriendshipStatus(data);
  if (fs && (fs.following === true || fs.outgoing_request === true)) {
    return { outcome: 'failed', detail: `Instagram answered but friendship_status still shows following: ${JSON.stringify(fs)}` };
  }
  if (fs && fs.following === false) {
    return { outcome: 'unfollowed', detail: 'confirmed' };
  }

  const stillFollowing = await isStillFollowing(user);
  if (stillFollowing === true) {
    return { outcome: 'failed', detail: `Instagram answered but the account is still in your following list. Response: ${JSON.stringify(data).slice(0, 500)}` };
  }
  if (stillFollowing === null) {
    return { outcome: 'failed', detail: `Instagram answered but the unfollow could not be confirmed. Response: ${JSON.stringify(data).slice(0, 500)}` };
  }
  return { outcome: 'unfollowed', detail: 'confirmed' };
}

export type FriendshipsListKind = 'following' | 'followers';

/**
 * A single user entry as returned by Instagram's private
 * /api/v1/friendships/<id>/following|followers/ REST endpoints. This is a
 * different (and much less rich) shape than the old public GraphQL
 * following-edges endpoint this app used to call, which was the actual
 * cause of scans always completing instantly with 0 results: that GraphQL
 * `query_hash` is a years-old, publicly-known value that Instagram now
 * serves as a structurally-valid but data-empty response (200 OK, correct
 * total count, zero edges, has_next_page: false) rather than an outright
 * error, so the old code had no way to detect the failure.
 */
export interface RawFriendshipUser {
  readonly pk: string | number;
  readonly pk_id?: string;
  readonly username: string;
  readonly full_name?: string;
  readonly profile_pic_url: string;
  readonly is_private?: boolean;
  readonly is_verified?: boolean;
}

export interface FriendshipsPage {
  readonly users?: readonly RawFriendshipUser[];
  // Instagram sometimes omits next_max_id even when has_more is true right
  // at the very end of a list; both are checked when deciding to continue.
  readonly next_max_id?: string;
  readonly has_more?: boolean;
}

// `userId` defaults to the logged-in viewer; pass another account's id to read
// that account's following/followers list instead.
// Same values as the "Sort by" menu of the following list in the Instagram app.
// Only honoured for the viewer's own following list.
export type FriendshipsOrder = 'date_followed_latest' | 'date_followed_earliest';

export function friendshipsUrlGenerator(kind: FriendshipsListKind, maxId?: string, count: number = DEFAULT_USERS_PER_SEARCH_CYCLE, userId?: string, order?: FriendshipsOrder): string {
  const targetId = userId ?? getCookie('ds_user_id');
  const orderParam = order === undefined ? '' : `&order=${order}`;
  const base = `https://www.instagram.com/api/v1/friendships/${targetId}/${kind}/?count=${count}&search_surface=follow_list_page${orderParam}`;
  return maxId === undefined ? base : `${base}&max_id=${encodeURIComponent(maxId)}`;
}

export class InstagramApiError extends Error {
  readonly status: number;
  // True when Instagram answered with its HTML page instead of JSON. On long
  // lists this happens mid-scan as a soft throttle (often after a few thousand
  // followers), so callers treat it as transient and retry after a pause.
  readonly notJson: boolean;
  constructor(status: number, message: string, notJson: boolean = false) {
    super(message);
    Object.setPrototypeOf(this, InstagramApiError.prototype);
    this.name = 'InstagramApiError';
    this.status = status;
    this.notJson = notJson;
  }
}

export async function fetchFriendshipsPage(kind: FriendshipsListKind, maxId?: string, count?: number, userId?: string, order?: FriendshipsOrder): Promise<FriendshipsPage> {
  return fetchFriendshipsPageFromUrl(friendshipsUrlGenerator(kind, maxId, count, userId, order));
}

export async function fetchFriendshipsPageFromUrl(url: string, headers?: Record<string, string>): Promise<FriendshipsPage> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: headers ?? instagramApiHeaders(),
  });
  rememberWwwClaim(response);
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text().catch(() => '');
  const describe = () =>
    `Instagram returned HTTP ${response.status} (${contentType || 'no content-type'}, redirected ${response.redirected}, final URL ${response.url}) for ${url}: ${text.slice(0, 200)}`;
  if (!response.ok) {
    throw new InstagramApiError(response.status, describe());
  }
  // Instagram answers throttled or unauthorised API calls with its 200 HTML
  // page, sometimes even labelled as JSON, so parse defensively.
  let data: any;
  try {
    if (!/json/i.test(contentType)) {
      throw new Error('not JSON');
    }
    data = JSON.parse(text);
  } catch {
    throw new InstagramApiError(response.status, describe(), true);
  }
  if (data?.status === 'fail' || (!data?.users && data?.message)) {
    throw new InstagramApiError(response.status, data?.message || `Instagram returned failure status for ${url}`);
  }
  return data as FriendshipsPage;
}

// The viewer's Close Friends list ("besties"). The web returns it in one page; next_max_id is
// still followed, with a cap, in case Instagram starts paging it.
export async function fetchCloseFriendsIndex(): Promise<FollowerIndex> {
  const index = createFollowerIndex();
  let maxId: string | undefined;
  for (let page = 0; page < 20; page++) {
    const query = maxId === undefined ? '' : `?max_id=${encodeURIComponent(maxId)}`;
    const data = await fetchFriendshipsPageFromUrl(`https://www.instagram.com/api/v1/friendships/besties/${query}`);
    for (const user of data.users ?? []) {
      addFollowerToIndex(index, user);
    }
    if (!data.next_max_id) {
      break;
    }
    maxId = data.next_max_id;
  }
  return index;
}

export function rawFriendshipUserToUserNode(
  raw: RawFriendshipUser,
  followsViewer: boolean,
  followRank?: number,
  isBestie?: boolean,
  isStoryHidden?: boolean,
  followedByViewer = true,
): UserNode {
  return {
    id: String(raw.pk_id ?? raw.pk),
    username: raw.username,
    full_name: raw.full_name ?? '',
    profile_pic_url: raw.profile_pic_url,
    is_private: raw.is_private ?? false,
    is_verified: raw.is_verified ?? false,
    // False only for followers you don't follow back, which come from the followers list.
    followed_by_viewer: followedByViewer,
    requested_by_viewer: false,
    follows_viewer: followsViewer,
    ...(followRank === undefined ? {} : { follow_rank: followRank }),
    ...(isBestie === undefined ? {} : { is_bestie: isBestie }),
    ...(isStoryHidden === undefined ? {} : { is_story_hidden: isStoryHidden }),
  };
}

export interface FollowerIndex {
  readonly ids: ReadonlySet<string>;
  readonly usernames: ReadonlySet<string>;
}

export function createFollowerIndex(): {
  readonly ids: Set<string>;
  readonly usernames: Set<string>;
} {
  return {
    ids: new Set<string>(),
    usernames: new Set<string>(),
  };
}

export function extractUserIdentities(user: RawFriendshipUser): {
  readonly ids: readonly string[];
  readonly username: string;
} {
  const ids: string[] = [];
  if (user.pk !== undefined && user.pk !== null) {
    const s = String(user.pk).trim();
    if (s) {
      ids.push(s);
    }
  }
  if (user.pk_id) {
    const s = String(user.pk_id).trim();
    if (s && !ids.includes(s)) {
      ids.push(s);
    }
  }
  if ((user as any).id) {
    const s = String((user as any).id).trim();
    if (s && !ids.includes(s)) {
      ids.push(s);
    }
  }
  const username = (user.username ?? "").trim().toLowerCase();
  return { ids, username };
}

export function addFollowerToIndex(
  index: { readonly ids: Set<string>; readonly usernames: Set<string> },
  user: RawFriendshipUser,
): void {
  const { ids, username } = extractUserIdentities(user);
  for (const id of ids) {
    index.ids.add(id);
  }
  if (username) {
    index.usernames.add(username);
  }
}

export function isUserInFollowerIndex(
  index: { readonly ids: ReadonlySet<string>; readonly usernames: ReadonlySet<string> },
  user: RawFriendshipUser,
): boolean {
  const { ids, username } = extractUserIdentities(user);
  if (ids.some(id => index.ids.has(id))) {
    return true;
  }
  if (username && index.usernames.has(username)) {
    return true;
  }
  return false;
}

