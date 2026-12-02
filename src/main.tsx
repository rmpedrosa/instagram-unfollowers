import React, { useEffect, useMemo, useState } from "react";
import { render } from "react-dom";
import "./styles.scss";

import { Typename, UserNode } from "./model/user";
import { Toast } from "./components/Toast";
import { CancelRequests } from "./components/CancelRequests";
import { CancelRequest } from "./model/cancel-request";
// Sample data for ?preview=: only in the development build (see utils/preview-mode.ts).
const preview: typeof import("./utils/preview") | null = __PREVIEW__ ? require("./utils/preview") : null;
import { isInstagramError, logInstagramError } from "./utils/instagram-errors";
import {
  DEFAULT_TIME_BETWEEN_SEARCH_CYCLES,
  DEFAULT_TIME_BETWEEN_UNFOLLOWS,
  DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES,
  DEFAULT_TIME_TO_WAIT_AFTER_FIVE_UNFOLLOWS,
  DEFAULT_USERS_PER_SEARCH_CYCLE,
  BLOCKED_COOLDOWN_MS,
  FOLLOWERS_PAGE_SAFETY_LIMIT,
  FOLLOWING_PAGE_SAFETY_LIMIT,
  CHECKS_BEFORE_LONG_SLEEP,
  INSTAGRAM_HOSTNAME,
  RATE_LIMIT_COOLDOWN_SECONDS,
} from "./constants/constants";
import {
  addFollowerToIndex,
  assertUnreachable,
  createFollowerIndex,
  deduplicateUsersById,
  fetchCloseFriendsIndex,
  fetchFriendshipsPage,
  FollowerIndex,
  FriendshipsListKind,
  FriendshipsOrder,
  FriendshipsPage,
  getCookie,
  getUsersForDisplay,
  InstagramApiError,
  isProtectedByTag,
  isUserInFollowerIndex,
  RawFriendshipUser,
  rawFriendshipUserToUserNode,
  sleep,
  unfollowUser,
} from "./utils/utils";
import { NotSearching } from "./components/NotSearching";
import { State } from "./model/state";
import { DEFAULT_SCANNING_FILTER, ScanningFilter } from "./model/scanning-filter";
import { ResultsSort } from "./model/results-sort";
import { UnfollowFilter } from "./model/unfollow-filter";
import { TagStore } from "./model/tags";
import { loadTagStore, makeDisplayContext, saveTagStore } from "./utils/tags";
import { AudienceList, changeAudience, fetchAudienceIndex, fetchHiddenStoryIndex } from "./utils/audience";
import { Searching } from "./components/Searching";
import { Toolbar } from "./components/Toolbar";
import { Unfollowing } from "./components/Unfollowing";
import { Timings } from "./model/timings";
import { CachedScan, getBlockedUntil, loadCachedScanResults, removeFromCachedScan, loadTimings, loadWhitelist, saveCachedScanResults, saveTimings, saveWhitelist, setBlockedUntil } from "./utils/whitelist-manager";
import { getInitialLanguage, Language, saveLanguage, t } from "./utils/i18n";
import { applyTheme, loadThemePreference, saveThemePreference, ThemePreference, watchSystemTheme } from "./utils/theme";

const LOCAL_PREVIEW_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const MAX_CONSECUTIVE_UNFOLLOW_FAILURES = 3;
// Development build only (__PREVIEW__): the production bookmarklet never enters preview mode.
const isLocalPreview = __PREVIEW__ && LOCAL_PREVIEW_HOSTS.has(location.hostname);

const _avatarUrl = (seed: string): string =>
  `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(seed)}&backgroundColor=0f172a,1f2937,312e81&fontFamily=Verdana`;

const _createPreviewUser = (
  id: string,
  username: string,
  fullName: string,
  options: { readonly isPrivate?: boolean; readonly isVerified?: boolean; readonly followsViewer?: boolean } = {},
): UserNode => ({
  id,
  username,
  full_name: fullName,
  profile_pic_url: _avatarUrl(username),
  is_private: options.isPrivate ?? false,
  is_verified: options.isVerified ?? false,
  followed_by_viewer: true,
  follows_viewer: options.followsViewer ?? false,
  requested_by_viewer: false,
  reel: {
    id,
    expiring_at: 0,
    has_pride_media: false,
    latest_reel_media: 0,
    seen: null,
    owner: {
      __typename: Typename.GraphUser,
      id,
      profile_pic_url: _avatarUrl(username),
      username,
    },
  },
});

const _getPreviewUsers = (): readonly UserNode[] => [
  _createPreviewUser("1", "alina.frames", "Alina Moreno", { isVerified: true }),
  _createPreviewUser("2", "brassandbone", "Theo Walsh", { isPrivate: true }),
  _createPreviewUser("3", "citrus.archive", "Mara Kim", { followsViewer: true }),
  _createPreviewUser("4", "dawnledger", "Jon Bell", { isPrivate: true }),
  _createPreviewUser("5", "elias.market", "Elias Noor", { isVerified: true }),
  _createPreviewUser("6", "fieldnotes.studio", "Nadia Reyes"),
  _createPreviewUser("7", "glint.supply", "Remy Park", { followsViewer: true }),
  _createPreviewUser("8", "harbor.sequence", "Ivy Chen", { isPrivate: true }),
  _createPreviewUser("9", "inkline.daily", "Sofia Grant"),
  _createPreviewUser("10", "juniper.signal", "Cal Reed", { isVerified: true }),
  _createPreviewUser("11", "keystone.labs", "Mina Torres"),
  _createPreviewUser("12", "lowlight.club", "Owen Voss", { isPrivate: true }),
  // Scrambled ranks so the date sorts differ visibly from the alphabetical one; a few close friends.
].map((user, index): UserNode => ({ ...user, follow_rank: (index * 5) % 12, is_bestie: index % 4 === 1, is_story_hidden: index % 6 === 4 }))
  .concat(_extraPreviewUsers())
  // Followers you don't follow back.
  .concat([
    { ..._createPreviewUser("901", "mosaic.mornings", "Lena Ortiz", { followsViewer: true }), followed_by_viewer: false },
    { ..._createPreviewUser("902", "quietharbor", "Iker Sanz", { followsViewer: true, isPrivate: true }), followed_by_viewer: false, is_bestie: true },
    { ..._createPreviewUser("903", "sundial.notes", "Ari Blum", { followsViewer: true }), followed_by_viewer: false, is_story_hidden: true },
  ]);

// Local preview only: ?n=2000 adds that many generated accounts, to check speed with a real-size list.
function _extraPreviewUsers(): UserNode[] {
  const count = isLocalPreview ? Number(new URLSearchParams(location.search).get("n") ?? 0) : 0;
  const users: UserNode[] = [];
  for (let i = 0; i < count; i++) {
    const username = `user${String(i).padStart(5, "0")}.${["art", "studio", "daily", "club"][i % 4]}`;
    users.push({
      ..._createPreviewUser(String(1000 + i), username, `Person ${i}`, { isPrivate: i % 3 === 0, isVerified: i % 17 === 0, followsViewer: i % 5 === 0 }),
      follow_rank: 12 + ((i * 7919) % count),
      is_bestie: i % 9 === 0,
      is_story_hidden: i % 13 === 0,
    });
  }
  return users;
}



function App() {
  const [state, setState] = useState<State>({
    ...(
      isLocalPreview && new URLSearchParams(location.search).get("preview") === "scan-error"
        ? {
          status: "scanning",
          page: 1,
          searchTerm: "",
          currentTab: "non_whitelisted",
          percentage: 0,
          isScanningActive: false,
          scanError: "followers",
          results: [],
          selectedResults: [],
          whitelistedResults: [],
          filter: DEFAULT_SCANNING_FILTER,
        } as State
        : isLocalPreview && new URLSearchParams(location.search).get("preview") === "loading"
        ? {
          status: "scanning",
          page: 1,
          searchTerm: "",
          currentTab: "non_whitelisted",
          percentage: 10,
          isScanningActive: true,
          results: [],
          selectedResults: [],
          whitelistedResults: [],
          filter: DEFAULT_SCANNING_FILTER,
        } as State
        : isLocalPreview && new URLSearchParams(location.search).get("preview") === "scanning"
        ? {
          status: "scanning",
          page: 1,
          searchTerm: "",
          currentTab: "non_whitelisted",
          percentage: 100,
          results: _getPreviewUsers(),
          selectedResults: _getPreviewUsers().slice(0, 3),
          whitelistedResults: _getPreviewUsers().slice(10, 12),
          filter: DEFAULT_SCANNING_FILTER,
          followersIncluded: true,
        } as State
        : isLocalPreview && new URLSearchParams(location.search).get("preview") === "pending"
        ? { status: "cancelling", requests: preview?.previewCancelRequests() ?? [] } as State
        : { status: "initial" as const }
    ),
  });

  const [toast, setToast] = useState<{ readonly show: false } | { readonly show: true; readonly text: string }>({
    show: false,
  });

  const [timings, setTimings] = useState<Timings>(() => {
    const storedTimings = loadTimings();
    return {
      timeBetweenSearchCycles: storedTimings?.timeBetweenSearchCycles ?? DEFAULT_TIME_BETWEEN_SEARCH_CYCLES,
      timeToWaitAfterFiveSearchCycles: storedTimings?.timeToWaitAfterFiveSearchCycles ?? DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES,
      timeBetweenUnfollows: storedTimings?.timeBetweenUnfollows ?? DEFAULT_TIME_BETWEEN_UNFOLLOWS,
      timeToWaitAfterFiveUnfollows: storedTimings?.timeToWaitAfterFiveUnfollows ?? DEFAULT_TIME_TO_WAIT_AFTER_FIVE_UNFOLLOWS,
      usersPerSearchCycle: storedTimings?.usersPerSearchCycle ?? DEFAULT_USERS_PER_SEARCH_CYCLE,
    };
  });

  // Save timings whenever they change
  useEffect(() => {
    saveTimings(timings);
  }, [timings]);

  const [cachedScan, setCachedScan] = useState<CachedScan | null>(() =>
    loadCachedScanResults(),
  );

  const [lang, setLang] = useState<Language>(() => getInitialLanguage());
  // Applied in the initializer so the first paint already uses the right theme.
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    const preference = loadThemePreference();
    applyTheme(preference);
    return preference;
  });
  useEffect(() => {
    applyTheme(themePreference);
    return watchSystemTheme(themePreference);
  }, [themePreference]);
  const handleThemeChange = (preference: ThemePreference) => {
    setThemePreference(preference);
    saveThemePreference(preference);
  };

  // The scan / unfollow effects run for minutes and only re-run on status
  // changes, so they read language and timings through refs to pick up
  // changes the user makes while they are running.
  const langRef = React.useRef(lang);
  langRef.current = lang;
  const timingsRef = React.useRef(timings);
  timingsRef.current = timings;

  const [scanningPaused, setScanningPaused] = useState(false);
  const scanningPausedRef = React.useRef(false);
  // Checked by the unfollow loop before each account and during its pauses.
  const stopQueueRef = React.useRef(false);
  const handleStopQueue = () => {
    stopQueueRef.current = true;
    setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, stopRequested: true } : prevState));
  };
  // Back to the list after the queue: reload the saved scan (unfollowed accounts already
  // removed from it), or the start screen when there is none.
  const handleQueueBack = () => {
    const cached = loadCachedScanResults();
    if (cached && cached.results.length > 0 && !isLocalPreview) {
      onLoadCached();
    } else {
      setState({ status: "initial" });
    }
  };

  const pauseScan = () => {
    setScanningPaused(prev => {
      const next = !prev;
      scanningPausedRef.current = next;
      return next;
    });
  };

  const handleLanguageChange = (newLang: Language) => {
    setLang(newLang);
    saveLanguage(newLang);
  };


  let isActiveProcess: boolean;
  switch (state.status) {
    case "initial":
      isActiveProcess = false;
      break;
    case "scanning":
      isActiveProcess = Boolean(state.isScanningActive);
      break;
    case "unfollowing":
      isActiveProcess = !state.aborted && !state.stopped && state.percentage < 100;
      break;
    case "cancelling":
      isActiveProcess = false; // CancelRequests manages its own active-process / beforeunload guard
      break;
    default:
      assertUnreachable(state);
  }

  // Pending Requests: a parsed pending_follow_requests.json moves the app into the cancelling state.
  const onLoadRequests = (requests: readonly CancelRequest[]) => {
    setState({ status: "cancelling", requests });
  };

  const onLoadCached = () => {
    // Re-read instead of trusting the mount-time snapshot: the account may have
    // been switched in another tab, and the cache is scoped per account.
    const cached = loadCachedScanResults();
    setCachedScan(cached);
    if (!cached || cached.results.length === 0) {
      return;
    }
    const whitelistedResults = loadWhitelist();
    setState({
      status: "scanning",
      page: 1,
      searchTerm: "",
      currentTab: "non_whitelisted",
      percentage: 100,
      isScanningActive: false,
      results: cached.results,
      // Keep mass unfollow disabled for interrupted or legacy caches, same as after a live partial scan.
      scanIncomplete: !cached.complete,
      followersIncluded: cached.withFollowers,
      selectedResults: [],
      whitelistedResults,
      filter: DEFAULT_SCANNING_FILTER,
    });
    notify(t(lang, "loadedFromCache", cached.results.length));
  };

  // Bumped to run the scan effect again when a failed scan is retried (the status stays "scanning").
  const [scanAttempt, setScanAttempt] = useState(0);

  const onScan = async () => {
    if (state.status !== "initial") {
      return;
    }
    startScan();
  };

  const retryScan = () => {
    if (state.status !== "scanning" || state.isScanningActive) {
      return;
    }
    startScan();
    setScanAttempt(attempt => attempt + 1);
  };

  const startScan = () => {
    if (isLocalPreview) {
      const previewUsers = _getPreviewUsers();
      setState({
        status: "scanning",
        page: 1,
        searchTerm: "",
        currentTab: "non_whitelisted",
        percentage: 100,
        isScanningActive: false,
        results: previewUsers,
        selectedResults: previewUsers.slice(0, 3),
        whitelistedResults: previewUsers.slice(10, 12),
        filter: DEFAULT_SCANNING_FILTER,
        followersIncluded: true,
      });
      return;
    }
    const blockedUntil = getBlockedUntil();
    if (blockedUntil > Date.now()) {
      setToast({
        show: true,
        text: t(lang, "rateLimitPause", Math.ceil((blockedUntil - Date.now()) / 1000)),
      });
      return;
    }
    const whitelistedResults = loadWhitelist();
    setState({
      status: "scanning",
      page: 1,
      searchTerm: "",
      currentTab: "non_whitelisted",
      percentage: 0,
      isScanningActive: true,
      results: [],
      selectedResults: [],
      whitelistedResults,
      filter: DEFAULT_SCANNING_FILTER,
    });
  };

  // Short-lived message in the toast; scan progress messages overwrite it as usual.
  const notify = (text: string) => {
    setToast({ show: true, text });
    setTimeout(() => {
      setToast(current => (current.show && current.text === text ? { show: false } : current));
    }, 4000);
  };

  const [tagStore, setTagStore] = useState<TagStore>(() => loadTagStore());
  const displayContext = useMemo(() => makeDisplayContext(tagStore), [tagStore]);

  const updateTagStore = (next: TagStore) => {
    setTagStore(next);
    saveTagStore(next);
    const nextContext = makeDisplayContext(next);
    setState(prevState => {
      if (prevState.status !== "scanning") {
        return prevState;
      }
      // A tag that becomes protected moves its accounts to the whitelist tab, so they leave
      // a selection made in the other tab; deleted tags leave the filter.
      const selectedResults =
        prevState.currentTab === "non_whitelisted"
          ? prevState.selectedResults.filter(user => !isProtectedByTag(user.id, nextContext))
          : prevState.selectedResults;
      const tagIds = prevState.filter.tagIds.filter(id => next.tags.some(tag => tag.id === id));
      if (selectedResults.length === prevState.selectedResults.length && tagIds.length === prevState.filter.tagIds.length) {
        return prevState;
      }
      return { ...prevState, selectedResults, filter: { ...prevState.filter, tagIds } };
    });
  };

  const handleScanFilter = (change: Partial<ScanningFilter>) => {
    if (state.status !== "scanning") {
      return;
    }
    const filter: ScanningFilter = { ...state.filter, ...change };
    // Drop selected accounts the new filter hides, so nothing hidden can end up in the
    // unfollow queue. The rest of the selection is kept.
    const visible = getUsersForDisplay(state.results, state.whitelistedResults, state.currentTab, state.searchTerm, filter, displayContext);
    const visibleIds = new Set(visible.map(user => user.id));
    const selectedResults = state.selectedResults.filter(user => visibleIds.has(user.id));
    const dropped = state.selectedResults.length - selectedResults.length;
    setState({
      ...state,
      filter,
      selectedResults,
      // A narrower filter can leave fewer pages than the current one; go back to the first.
      page: 1,
    });
    if (dropped > 0) {
      notify(dropped === 1 ? t(lang, "selectionPrunedByFilterOne") : t(lang, "selectionPrunedByFilter", dropped));
    }
  };

  const handleSortChange = (sort: ResultsSort) => {
    if (state.status !== "scanning") {
      return;
    }
    // Sorting keeps the selection: it only changes the order of the same accounts.
    setState({ ...state, sort, page: 1 });
  };

  // Adds or removes accounts from Close Friends, or hides or shows your story to them, in
  // batches. Afterwards the list is read back from Instagram, which is what the flags in the
  // results are set from: a 200 answer alone does not prove the change happened.
  const [audienceBusy, setAudienceBusy] = useState(false);
  const handleAudienceChange = async (list: AudienceList, on: boolean, users: readonly UserNode[]) => {
    if (state.status !== "scanning" || audienceBusy) {
      return;
    }
    const flag = list === "besties" ? "is_bestie" : "is_story_hidden";
    // The selection keeps the account objects from when they were selected; read the flags
    // from the results, which hold the latest state.
    const latest = new Map(state.results.map(user => [user.id, user]));
    const targets = users.map(user => latest.get(user.id) ?? user).filter(user => (user[flag] === true) !== on);
    if (targets.length === 0) {
      notify(t(lang, "audienceNothingToDo"));
      return;
    }
    setAudienceBusy(true);
    // One request per account, as Instagram's settings screens do, with a short human-like
    // pause between them and a longer one every 25 accounts.
    const changed = new Set<string>();
    let failure: { readonly blocked: boolean; readonly detail: string } | null = null;
    for (let index = 0; index < targets.length; index++) {
      const user = targets[index];
      setToast({ show: true, text: t(lang, "audienceProgress", index, targets.length) });
      if (index > 0) {
        await sleep(index % 25 === 0 ? 6000 + Math.floor(Math.random() * 3000) : 900 + Math.floor(Math.random() * 900));
      }
      const result = isLocalPreview
        ? await sleep(150).then(() => ({ ok: true, blocked: false, detail: "preview" }))
        : await changeAudience(list, user, on);
      if (!result.ok) {
        console.error(`Instagram ${list} change failed:`, result.detail);
        failure = { blocked: result.blocked, detail: result.detail };
        break;
      }
      changed.add(user.id);
    }

    let inList: ((user: UserNode) => boolean) | null = null;
    if (!isLocalPreview) {
      try {
        const index = await fetchAudienceIndex(list);
        inList = user => index.ids.has(user.id) || index.usernames.has(user.username.toLowerCase());
      } catch (error) {
        console.warn("Could not read the list back to confirm the change:", error);
      }
    }
    const nowOn = (user: UserNode): boolean | undefined =>
      inList ? inList(user) : changed.has(user.id) ? on : user[flag];
    const unconfirmed = targets.filter(user => changed.has(user.id) && nowOn(user) !== on).length;
    const confirmed = targets.filter(user => nowOn(user) === on).length;

    // The results cannot change meanwhile: scanning is over and only one change runs at a time.
    const updatedResults = state.results.map(user => {
      const value = nowOn(user);
      return value === user[flag] ? user : { ...user, [flag]: value };
    });
    setState(prev => (prev.status === "scanning" ? { ...prev, results: updatedResults } : prev));
    const accountId = getCookie("ds_user_id");
    if (accountId && !isLocalPreview) {
      saveCachedScanResults(updatedResults, accountId, !state.scanIncomplete, Boolean(state.followersIncluded));
      setCachedScan(loadCachedScanResults());
    }
    setAudienceBusy(false);

    if (failure) {
      setToast({
        show: true,
        text: t(lang, failure.blocked ? "audienceBlocked" : "audienceFailed", changed.size, targets.length),
      });
    } else if (unconfirmed > 0) {
      setToast({ show: true, text: t(lang, "audienceUnconfirmed", unconfirmed) });
    } else {
      const key = list === "besties"
        ? (on ? "audienceDoneBestiesAdd" : "audienceDoneBestiesRemove")
        : (on ? "audienceDoneHide" : "audienceDoneShow");
      notify(t(lang, key, confirmed));
    }
  };

  const handleUnfollowFilter = (filter: UnfollowFilter) => {
    if (state.status !== "unfollowing") {
      return;
    }
    setState({ ...state, filter });
  };

  const toggleUser = (newStatus: boolean, user: UserNode) => {
    if (state.status !== "scanning") {
      return;
    }
    if (newStatus) {
      setState({
        ...state,
        selectedResults: [...state.selectedResults, user],
      });
    } else {
      setState({
        ...state,
        selectedResults: state.selectedResults.filter(result => result.id !== user.id),
      });
    }
  };

  const onWhitelistUpdate = (updatedWhitelist: readonly UserNode[]) => {
    saveWhitelist(updatedWhitelist);
    if (state.status === "scanning") {
      setState({
        ...state,
        whitelistedResults: updatedWhitelist,
      });
    }
  };

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      // Prompt user if he tries to leave while in the middle of a process (searching / unfollowing / etc..)
      // This is especially good for avoiding accidental tab closing which would result in a frustrating experience.
      if (!isActiveProcess) {
        return;
      }

      // `e` Might be undefined in older browsers, so silence linter for this one.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      e = e || window.event;

      // `e` Might be undefined in older browsers, so silence linter for this one.
      // For IE and Firefox prior to version 4
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (e) {
        e.returnValue = "Changes you made may not be saved.";
      }

      // For Safari
      return "Changes you made may not be saved.";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isActiveProcess, state]);

  useEffect(() => {
    if (state.status !== "scanning" || isLocalPreview || state.percentage === 100) {
      return;
    }

    const viewerId = getCookie("ds_user_id");
    if (viewerId === null) {
      setState(prevState =>
        prevState.status === "scanning" ? { ...prevState, isScanningActive: false } : prevState,
      );
      setState(prevState =>
        prevState.status === "scanning" ? { ...prevState, scanError: "session" } : prevState,
      );
      return;
    }

    const scanAccountChanged = new Error("Instagram account changed during scan");
    const checkScanAccount = () => {
      if (getCookie("ds_user_id") !== viewerId) {
        throw scanAccountChanged;
      }
    };

    // Fetches one page, retrying with backoff on rate limits / network errors.
    // `blocked` is true when retries were exhausted for such a transient error
    // (the scan should stop); false means a different, non-retryable error
    // (e.g. 404 / unavailable account), which callers may choose to skip.
    type PageResult =
      | { readonly ok: true; readonly page: FriendshipsPage }
      | { readonly ok: false; readonly blocked: boolean };
    // Kind of the last failed request, shown with the scan error.
    let lastFailure: "limited" | "changed" | "network" = "changed";

    const fetchPageWithRetry = async (
      kind: FriendshipsListKind,
      maxId?: string,
      count?: number,
      order?: FriendshipsOrder,
    ): Promise<PageResult> => {
      let retries = 0;
      const maxRetries = 3;
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      while (true) {
        checkScanAccount();
        try {
          return { ok: true, page: await fetchFriendshipsPage(kind, maxId, count, viewerId, order) };
        } catch (e: any) {
          checkScanAccount();
          const status = e?.status;
          const message = String(e?.message ?? "");
          // Limits and HTML-instead-of-JSON answers (a soft throttle on long lists) are retried;
          // see parsers.ts for how answers are classified.
          const isRateLimitOrSoftBlock =
            (e instanceof InstagramApiError || e?.name === "InstagramApiError") &&
            (status === 429 || e?.notJson === true || (isInstagramError(e) && e.failure === "limited"));
          const isNetworkError = e instanceof TypeError || /fetch|network/i.test(message);
          const isTransient = isRateLimitOrSoftBlock || isNetworkError;

          if (isTransient && retries < maxRetries) {
            retries++;
            const waitSeconds = isRateLimitOrSoftBlock
              ? RATE_LIMIT_COOLDOWN_SECONDS * retries
              : 5 * retries;
            for (let sec = waitSeconds; sec > 0; sec--) {
              checkScanAccount();
              setToast({
                show: true,
                text: t(langRef.current, "rateLimitPause", sec),
              });
              await sleep(1000);
            }
            setToast({ show: false });
            continue;
          }
          logInstagramError(e, `${kind} request failed`);
          lastFailure = isInstagramError(e) && e.failure === "limited" ? "limited" : isNetworkError ? "network" : "changed";
          if (isRateLimitOrSoftBlock) {
            // Remember the 429 so the next scan/unfollow does not walk straight back into it.
            setBlockedUntil(Date.now() + BLOCKED_COOLDOWN_MS);
          }
          return { ok: false, blocked: isTransient };
        }
      }
    };

    let requestsSinceLongSleep = 0;
    const paceRequest = async () => {
      // Pause scanning if user requested so.
      while (scanningPausedRef.current) {
        checkScanAccount();
        await sleep(1000);
        console.info("Scan paused");
      }

      await sleep(Math.floor(Math.random() * 700) + 300);
      await sleep(Math.floor(Math.random() * (timingsRef.current.timeBetweenSearchCycles - timingsRef.current.timeBetweenSearchCycles * 0.7)) + timingsRef.current.timeBetweenSearchCycles);

      requestsSinceLongSleep++;
      if (requestsSinceLongSleep >= CHECKS_BEFORE_LONG_SLEEP) {
        requestsSinceLongSleep = 0;
        const longSleepVar = Math.max(
          0,
          timingsRef.current.timeToWaitAfterFiveSearchCycles + (Math.random() * 10000 - 5000), // +/- 5 seconds
        );
        setToast({
          show: true,
          text: t(langRef.current, "sleepingSafety", Math.round(longSleepVar / 1000)),
        });
        await sleep(longSleepVar);
      }
      setToast({ show: false });
    };

    // Walks the viewer's own list (followers or following) page by page. `onPageUsers` is
    // awaited for each page before the next one is requested and returns
    // false to stop the walk early. Resolves true only if the whole list was
    // walked.
    const fetchList = async (
      kind: FriendshipsListKind,
      pageSafetyLimit: number,
      onPageUsers: (pageUsers: readonly RawFriendshipUser[]) => Promise<boolean>,
    ): Promise<boolean> => {
      let maxId: string | undefined;
      let pagesFetched = 0;
      // Ask for the following list newest-first so each account's position can be used to sort
      // by follow date. The followers list is only indexed, so its order does not matter.
      let order: FriendshipsOrder | undefined = kind === "following" ? "date_followed_latest" : undefined;

      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      while (true) {
        const result = await fetchPageWithRetry(kind, maxId, timingsRef.current.usersPerSearchCycle, order);
        checkScanAccount();
        if (!result.ok && !result.blocked && order !== undefined && maxId === undefined) {
          // If Instagram rejects the order parameter, fall back to its default order rather than
          // failing the scan. Date sorting then follows Instagram's default ranking.
          console.warn(`${kind} request with order=${order} failed; retrying with Instagram's default order.`);
          order = undefined;
          continue;
        }
        if (!result.ok) {
          console.error(`Stopping ${kind} scan early.`);
          return false;
        }
        const page = result.page;
        const pageUsers = page.users ?? [];

        if (!(await onPageUsers(pageUsers))) {
          return false;
        }

        const hasMore = Boolean(page.next_max_id) && page.has_more !== false;
        if (!hasMore || pageUsers.length === 0) {
          return true;
        }

        pagesFetched += 1;
        if (pagesFetched >= pageSafetyLimit) {
          console.error(`Stopping ${kind} scan early: hit the safety cap of ${pageSafetyLimit} pages.`);
          return false;
        }
        if (page.next_max_id === maxId) {
          // Instagram handed back the cursor we just sent: the walk would loop forever.
          console.error(`Stopping ${kind} scan early: Instagram returned the same page cursor twice.`);
          return false;
        }
        maxId = page.next_max_id;

        await paceRequest();
      }
    };

    const scan = async () => {
      // Phase 1: Retrieve and index all of the viewer's followers.
      // We dual-index by ID and normalized lowercase username to guarantee zero false positives.
      const followerIndex = createFollowerIndex();
      let followersCount = 0;

      // Followers are kept too, so the ones you don't follow back can be listed after the scan.
      const followerUsers: RawFriendshipUser[] = [];
      const indexFollowersPage = async (pageUsers: readonly RawFriendshipUser[]): Promise<boolean> => {
        for (const user of pageUsers) {
          addFollowerToIndex(followerIndex, user);
          followerUsers.push(user);
          followersCount++;
        }

        const followersProgress = Math.min(49, Math.round(50 * (1 - 1 / (1 + followersCount / 150))));
        setState(prevState =>
          prevState.status === "scanning"
            ? {
                ...prevState,
                percentage: followersProgress,
                totalScanned: followersCount,
              }
            : prevState,
        );

        setToast({
          show: true,
          text: t(langRef.current, "indexingFollowersProgress", followersCount),
        });

        return true;
      };

      const followersCompleted = await fetchList(
        "followers",
        FOLLOWERS_PAGE_SAFETY_LIMIT,
        indexFollowersPage,
      );
      checkScanAccount();

      if (!followersCompleted) {
        // If followers list could not be fully loaded, aborting is mandatory.
        // Proceeding with an incomplete follower index would cause true followers
        // to be falsely flagged as unfollowers.
        setState(prevState =>
          prevState.status === "scanning"
            ? { ...prevState, isScanningActive: false, scanIncomplete: true, scanError: "followers", scanErrorCause: lastFailure }
            : prevState,
        );
        setToast({ show: false });
        return;
      }

      // Mark Phase 1 complete at 50%
      setState(prevState =>
        prevState.status === "scanning"
          ? { ...prevState, percentage: 50 }
          : prevState,
      );

      // Close Friends: one extra request. If it fails the scan goes on and accounts are
      // simply not marked, rather than failing the whole scan over an optional detail.
      let closeFriendsIndex: FollowerIndex | null = null;
      try {
        closeFriendsIndex = await fetchCloseFriendsIndex();
      } catch (error) {
        console.warn("Could not load the Close Friends list; scanning without it.", error);
      }
      checkScanAccount();
      // Same for the accounts you hide your story from.
      let hiddenStoryIndex: FollowerIndex | null = null;
      try {
        hiddenStoryIndex = await fetchHiddenStoryIndex();
      } catch (error) {
        console.warn("Could not load the hidden-story list; scanning without it.", error);
      }
      checkScanAccount();

      // Phase 2: Walk the viewer's following list and check each against the follower index.
      // Every followed account is kept and flagged with follows_viewer, so the sidebar filters
      // can show non-followers, mutuals or both. Accounts are streamed to the UI as they are checked.
      const followingUsers: UserNode[] = [];
      const seenFollowingIds = new Set<string>();
      let checkedCount = 0;

      const checkFollowingPage = async (pageUsers: readonly RawFriendshipUser[]): Promise<boolean> => {
        const followingBatch: UserNode[] = [];

        for (const user of pageUsers) {
          const followsViewer = isUserInFollowerIndex(followerIndex, user);
          const isBestie = closeFriendsIndex === null ? undefined : isUserInFollowerIndex(closeFriendsIndex, user);
          const isStoryHidden = hiddenStoryIndex === null ? undefined : isUserInFollowerIndex(hiddenStoryIndex, user);
          followingBatch.push(rawFriendshipUserToUserNode(user, followsViewer, checkedCount, isBestie, isStoryHidden));
          checkedCount++;
        }

        const newFollowingBatch = deduplicateUsersById(followingBatch, seenFollowingIds);
        followingUsers.push(...newFollowingBatch);
        const followingProgress = Math.min(99, 50 + Math.round(50 * (1 - 1 / (1 + checkedCount / 150))));

        setState(prevState =>
          prevState.status === "scanning"
            ? {
                ...prevState,
                results: newFollowingBatch.length > 0 ? [...prevState.results, ...newFollowingBatch] : prevState.results,
                totalScanned: checkedCount,
                percentage: followingProgress,
              }
            : prevState,
        );

        setToast({
          show: true,
          text: t(langRef.current, "scanningFollowingProgress", checkedCount),
        });

        return true;
      };

      const followingCompleted = await fetchList(
        "following",
        FOLLOWING_PAGE_SAFETY_LIMIT,
        checkFollowingPage,
      );
      checkScanAccount();

      if (!followingCompleted && checkedCount === 0) {
        setState(prevState =>
          prevState.status === "scanning" ? { ...prevState, isScanningActive: false, scanError: "following", scanErrorCause: lastFailure } : prevState,
        );
        setToast({ show: false });
        return;
      }

      const scanIsComplete = followingCompleted;

      // Followers you don't follow back. Only once the following list was walked to the end:
      // with part of it missing, someone you do follow would show up here by mistake.
      const followingIndex = createFollowerIndex();
      followingUsers.forEach(user => addFollowerToIndex(followingIndex, { pk: user.id, username: user.username } as RawFriendshipUser));
      const fans: UserNode[] = [];
      if (scanIsComplete) {
        const seenFanIds = new Set<string>();
        for (const user of followerUsers) {
          if (isUserInFollowerIndex(followingIndex, user)) {
            continue;
          }
          const isBestie = closeFriendsIndex === null ? undefined : isUserInFollowerIndex(closeFriendsIndex, user);
          const isStoryHidden = hiddenStoryIndex === null ? undefined : isUserInFollowerIndex(hiddenStoryIndex, user);
          fans.push(rawFriendshipUserToUserNode(user, true, undefined, isBestie, isStoryHidden, false));
        }
        fans.splice(0, fans.length, ...deduplicateUsersById(fans, seenFanIds));
      }
      const allUsers = [...followingUsers, ...fans];

      if (scanIsComplete || followingUsers.length > 0) {
        saveCachedScanResults(allUsers, viewerId, scanIsComplete, scanIsComplete);
        setCachedScan({ results: allUsers, timestamp: Date.now(), complete: scanIsComplete, withFollowers: scanIsComplete });
      }

      setState(prevState => {
        if (prevState.status !== "scanning") {
          return prevState;
        }
        return {
          ...prevState,
          percentage: 100,
          scanIncomplete: !scanIsComplete,
          followersIncluded: scanIsComplete,
          isScanningActive: false,
          results: allUsers,
          totalScanned: checkedCount,
        };
      });

      setToast({
        show: true,
        text: scanIsComplete
          ? t(langRef.current, "scanCompleted")
          : t(langRef.current, "partialScanInterrupted", checkedCount),
      });
    };
    scan().catch(error => {
      if (error !== scanAccountChanged) {
        // Unexpected failure: stop the scan instead of leaving the UI stuck
        // in "scanning" forever. Unfollowing stays locked (scanIncomplete).
        console.error("Scan failed unexpectedly:", error);
        setState(prevState =>
          prevState.status === "scanning"
            ? { ...prevState, isScanningActive: false, scanIncomplete: true, scanError: "unexpected" }
            : prevState,
        );
        setToast({ show: false });
        return;
      }
      scanningPausedRef.current = false;
      setScanningPaused(false);
      setCachedScan(loadCachedScanResults());
      setState({ status: "initial" });
      setToast({ show: true, text: t(langRef.current, "scanAccountChanged") });
    });
    // Dependency array not entirely legit, but works this way. TODO: Find a way to fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, scanAttempt]);

  useEffect(() => {
    // Sleeps while exposing the wait in state, which drives the countdown in the queue view.
    const pauseQueue = async (ms: number, kind: "short" | "long") => {
      const startedAt = Date.now();
      const until = startedAt + ms;
      setState(prevState =>
        prevState.status === "unfollowing" ? { ...prevState, pause: { kind, startedAt, until } } : prevState,
      );
      // Sleep in short steps so a stop request does not wait out a five-minute pause.
      while (Date.now() < until && !stopQueueRef.current) {
        await sleep(Math.min(250, until - Date.now()));
      }
      setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, pause: undefined } : prevState));
    };

    const markStopped = (reason: "user" | "failures") =>
      setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, stopped: reason, pause: undefined } : prevState));

    const forgetUnfollowed = (ids: readonly string[]) => removeFromCachedScan(ids);

    const unfollow = async () => {
      if (state.status !== "unfollowing") {
        return;
      }
      stopQueueRef.current = false;
      if (isLocalPreview) {
        // Local preview only: walk the queue with fake results so the queue screen can be
        // reviewed without touching Instagram. Every fourth account "fails", and every fifth
        // is followed by a 10-second stand-in for the long safety pause.
        for (let i = 0; i < state.selectedResults.length; i++) {
          if (i > 0) {
            await pauseQueue(1500, "short");
            if (i % 5 === 0) {
              await pauseQueue(10000, "long");
            }
          }
          if (stopQueueRef.current) {
            markStopped("user");
            return;
          }
          const user = state.selectedResults[i];
          setState(prevState =>
            prevState.status === "unfollowing"
              ? {
                  ...prevState,
                  percentage: Math.round(((i + 1) / prevState.selectedResults.length) * 100),
                  unfollowLog: [...prevState.unfollowLog, { user, unfollowedSuccessfully: i % 4 !== 3 }],
                }
              : prevState,
          );
        }
        return;
      }

      const blockedUntil = getBlockedUntil();
      if (blockedUntil > Date.now()) {
        setToast({
          show: true,
          text: t(langRef.current, "rateLimitPause", Math.ceil((blockedUntil - Date.now()) / 1000)),
        });
        setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, aborted: "blocked" } : prevState));
        return;
      }

      const csrftoken = getCookie("csrftoken");
      if (csrftoken === null) {
        // Throwing here would be an unhandled rejection and freeze the queue UI.
        console.error("csrftoken cookie is null");
        setToast({ show: true, text: t(langRef.current, "sessionTokenMissing") });
        setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, aborted: "sessionMissing" } : prevState));
        return;
      }

      let counter = 0;
      // Several failures in a row usually mean Instagram is refusing requests without saying so.
      let consecutiveFailures = 0;
      const unfollowedIds: string[] = [];
      for (const user of state.selectedResults) {
        if (stopQueueRef.current) {
          markStopped("user");
          break;
        }
        counter += 1;
        // Fix: Changed from Math.floor to Math.round to ensure progress reaches 100%
        // Math.floor would leave progress at 99% when near completion
        const percentage = Math.round((counter / state.selectedResults.length) * 100);
        let succeeded = false;
        try {
          const result = await unfollowUser(user, csrftoken);
          const success = result.outcome === "unfollowed";
          succeeded = success;
          if (success) {
            unfollowedIds.push(user.id);
          }
          const isActionBlocked = result.outcome === "blocked";
          if (!success) {
            console.warn(`Unfollow for ${user.username} not confirmed: ${result.detail}`);
          }
          setState(prevState => {
            if (prevState.status !== "unfollowing") {
              return prevState;
            }
            return {
              ...prevState,
              percentage,
              unfollowLog: [
                ...prevState.unfollowLog,
                {
                  user,
                  unfollowedSuccessfully: success,
                },
              ],
            };
          });

          if (isActionBlocked) {
            setBlockedUntil(Date.now() + BLOCKED_COOLDOWN_MS);
            setToast({
              show: true,
              text: t(langRef.current, "actionBlockedWarning"),
            });
            setState(prevState => (prevState.status === "unfollowing" ? { ...prevState, aborted: "blocked" } : prevState));
            break;
          }
        } catch (e) {
          console.error(e);
          setState(prevState => {
            if (prevState.status !== "unfollowing") {
              return prevState;
            }
            return {
              ...prevState,
              percentage,
              unfollowLog: [
                ...prevState.unfollowLog,
                {
                  user,
                  unfollowedSuccessfully: false,
                },
              ],
            };
          });
        }
        consecutiveFailures = succeeded ? 0 : consecutiveFailures + 1;
        if (consecutiveFailures >= MAX_CONSECUTIVE_UNFOLLOW_FAILURES) {
          markStopped("failures");
          break;
        }
        // If unfollowing the last user in the list, no reason to wait.
        if (user === state.selectedResults[state.selectedResults.length - 1]) {
          break;
        }
        await pauseQueue(
          Math.floor(Math.random() * (timingsRef.current.timeBetweenUnfollows * 1.2 - timingsRef.current.timeBetweenUnfollows)) + timingsRef.current.timeBetweenUnfollows,
          "short",
        );

        if (counter % 5 === 0) {
          // Shown as a countdown in the queue view instead of a toast.
          await pauseQueue(timingsRef.current.timeToWaitAfterFiveUnfollows, "long");
        }
      }
      forgetUnfollowed(unfollowedIds);
    };
    unfollow();
    // Dependency array not entirely legit, but works this way. TODO: Find a way to fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  let markup: React.JSX.Element;
  switch (state.status) {
    case "initial":
      markup = <NotSearching onScan={onScan} lang={lang} cachedScan={cachedScan} onLoadCached={onLoadCached} onLoadRequests={onLoadRequests}></NotSearching>;
      break;

    case "scanning": {
      markup = <Searching
        state={state}
        handleScanFilter={handleScanFilter}
        handleSortChange={handleSortChange}
        toggleUser={toggleUser}
        pauseScan={pauseScan}
        setState={setState}
        scanningPaused={scanningPaused}
        notify={notify}
        onRetryScan={retryScan}
        onAudienceChange={handleAudienceChange}
        audienceBusy={audienceBusy}
        timings={timings}
        tagStore={tagStore}
        onTagStoreChange={updateTagStore}
        displayContext={displayContext}
        lang={lang}
      ></Searching>;
      break;
    }

    case "unfollowing":
      markup = <Unfollowing
        state={state}
        handleUnfollowFilter={handleUnfollowFilter}
        onStop={handleStopQueue}
        onBack={handleQueueBack}
        lang={lang}
      ></Unfollowing>;
      break;

    case "cancelling":
      markup = <CancelRequests state={state} setState={setState} notify={notify} lang={lang}></CancelRequests>;
      break;

    default:
      assertUnreachable(state);
  }

  const showScanWarning = state.status === "scanning" && state.results.length === 0 && !state.scanError;

  return (
    <main id="main" role="main" className={`iu ${showScanWarning ? "has-scan-warning" : ""}`}>
      <section className="overlay">
        <Toolbar
          state={state}
          setState={setState}
          isActiveProcess={isActiveProcess}
          notify={notify}
          setTimings={setTimings}
          currentTimings={timings}
          whitelistedUsers={state.status === "scanning" ? state.whitelistedResults : loadWhitelist()}
          onWhitelistUpdate={onWhitelistUpdate}
          lang={lang}
          onLanguageChange={handleLanguageChange}
          themePreference={themePreference}
          onThemeChange={handleThemeChange}
          tagStore={tagStore}
          onTagStoreChange={updateTagStore}
          displayContext={displayContext}
        ></Toolbar>

        {markup}

        {toast.show && <Toast show={toast.show} message={toast.text} closeLabel={t(lang, "close")} onClose={() => setToast({ show: false })} />}
      </section>
    </main>
  );
}

if (location.hostname !== INSTAGRAM_HOSTNAME && !isLocalPreview) {
  alert("Can be used only on Instagram routes");
} else {
  document.title = "InstagramUnfollowers";
  document.body.innerHTML = "";
  render(<App />, document.body);
}
