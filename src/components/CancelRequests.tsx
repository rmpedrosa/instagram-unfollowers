import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { State } from "../model/state";
import { UserNode } from "../model/user";
import { CancelRequest, CancelStatus } from "../model/cancel-request";
import { FilterMode } from "../model/scanning-filter";
import { getCookie, sleep } from "../utils/utils";
import {
  buildCancelExportRows,
  cancelFollowRequest,
  copyCancelList,
  exportCancelCSV,
  exportCancelJSON,
  fetchProfile,
  formatDuration,
  formatRequestedAt,
  isViewer,
  loadCancelWhitelist,
  monthYearLabel,
  Relationship,
  ResolvedProfile,
  requestFollow,
  saveCancelWhitelist,
} from "../utils/cancel-requests";
import { getBlockedUntil, loadWhitelist, setBlockedUntil, loadTimings } from "../utils/whitelist-manager";
import { isLocalPreview } from "../utils/preview-mode";
import { useFocusTrap } from "../utils/a11y";
import {
  BLOCKED_COOLDOWN_MS,
  DEFAULT_CANCELS_BEFORE_PAUSE,
  DEFAULT_TIME_BETWEEN_CANCELS,
  DEFAULT_TIME_BETWEEN_SEARCH_CYCLES,
  DEFAULT_TIME_TO_WAIT_AFTER_BURST,
  DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES,
  EST_SCAN_REQUEST_MS,
  EST_CANCEL_REQUEST_MS,
  MIN_BURST_PAUSE,
  MIN_SCAN_DELAY,
  MIN_SCAN_LONG_PAUSE,
  MIN_TIME_BETWEEN_CANCELS,
  PROFILES_BEFORE_SCAN_PAUSE,
  RATE_LIMIT_COOLDOWN,
  MAX_BLOCK_RETRIES,
  MAX_CONSECUTIVE_BLOCKS,
  SCAN_BATCH_SIZES,
  UNFOLLOWERS_PER_PAGE,
  WITHOUT_PROFILE_PICTURE_URL_IDS,
} from "../constants/constants";
import { Logo } from "./icons/Logo";
import { SettingIcon } from "./icons/SettingIcon";
import { StarIcon } from "./icons/StarIcon";
import { ClearIcon, CopyIcon, FileCodeIcon, ListIcon, PageIcon, RecycleIcon, TableIcon, UserMinusIcon, VerifiedIcon, ClockIcon } from "./icons/ActionIcons";
import { DropdownMenu } from "./DropdownMenu";
import { SegmentedControl, SegmentedOption } from "./SegmentedControl";
import { ConfirmDialog } from "./ConfirmUnfollow";
import { Language, t, TranslationKey } from "../utils/i18n";

// Pending Requests (upstream #302 / #381). The scan, cancel and recycle loops below follow
// upstream's CancelRequests.tsx line by line, so its fixes can be ported by diffing; only the
// markup is redone in this fork's design. Differences from upstream, all in the UI layer:
// - confirm()/alert() become ConfirmDialog, the toast or an inline banner;
// - the live progress and countdowns show in the sidebar instead of a toast that changes every second;
// - filters use the three-way controls of the results screen;
// - the cancel whitelist is saved in the general backup instead of its own import/export.

interface CancelRequestsProps {
  state: State;
  setState: (state: State) => void;
  notify: (text: string) => void;
  lang: Language;
}

type AccountFilter = { readonly verified: FilterMode; readonly noPicture: FilterMode };
type WhitelistTab = "non_whitelisted" | "whitelisted";
type NoticeStyle = "info" | "success" | "error" | "warning";

// value 0 = "All" (label translated at render time).
const BATCH_OPTIONS: ReadonlyArray<number> = [...SCAN_BATCH_SIZES, 0];

const STATUS_LABELS: Record<CancelStatus, TranslationKey> = {
  unverified: "crStatusUnverified",
  pending: "crStatusPending",
  following: "crStatusFollowing",
  running: "crStatusRunning",
  done: "crStatusDone",
  failed: "crStatusFailed",
  skipped: "crStatusSkipped",
  accepted: "crStatusResolved",
  ghost: "crStatusNotFound",
};

// Instagram calls, swapped for sample answers in the local preview (?preview=pending).
// The stand-ins are only in the development build (see utils/preview-mode.ts).
const preview: typeof import("../utils/preview") | null = __PREVIEW__ ? require("../utils/preview") : null;
const api = isLocalPreview && preview
  ? preview.previewCancelApi
  : {
    fetchProfile,
    cancelFollowRequest,
    requestFollow,
    isViewer,
    csrfToken: () => getCookie("csrftoken"),
  };

// "skipped" is included so un-whitelisting a mid-run skipped account re-enables selection;
// "failed" so a failed account can be retried (it is re-resolved before acting).
const isActionable = (status: CancelStatus): boolean =>
  status === "pending" || status === "unverified" || status === "following" || status === "skipped" || status === "failed";

const applyProfile = (r: CancelRequest, p: ResolvedProfile): void => {
  r.id = p.id;
  r.fullName = p.fullName;
  r.profilePicUrl = p.profilePicUrl;
  r.isPrivate = p.isPrivate;
  r.isVerified = p.isVerified;
};

const matchesMode = (mode: FilterMode, value: boolean): boolean => mode === "all" || (mode === "only") === value;

// ConfirmDialog lists accounts by id and username only.
const asConfirmUsers = (list: readonly CancelRequest[]): readonly UserNode[] =>
  list.map(r => ({ id: r.username, username: r.username }) as unknown as UserNode);

// Unscanned accounts have no picture yet: initials on a neutral disc, drawn with the theme colours.
const Avatar = ({ request }: { readonly request: CancelRequest }) => {
  const [failed, setFailed] = useState(false);
  if (request.profilePicUrl && !failed) {
    return (
      <img
        className="account-avatar"
        alt=""
        src={request.profilePicUrl}
        width={44}
        height={44}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="account-avatar is-placeholder" aria-hidden="true">
      {(request.username || "?").slice(0, 2).toUpperCase()}
    </span>
  );
};

interface ConfirmRequest {
  readonly title: string;
  readonly users: readonly CancelRequest[];
  readonly notes: readonly string[];
  readonly confirmLabel: string;
  readonly danger: boolean;
  readonly resolve: (ok: boolean) => void;
}

interface CancelTimings {
  readonly scanDelay: number;
  readonly scanLongPause: number;
  readonly timeBetween: number;
  readonly burstPause: number;
}

interface CancelSettingsProps {
  readonly lang: Language;
  readonly values: CancelTimings;
  readonly cancelsBeforePause: number;
  readonly ownWhitelistCount: number;
  readonly onSave: (values: CancelTimings) => void;
  readonly onClearWhitelist: () => void;
  readonly onClose: () => void;
}

// Pacing for this screen, in seconds like the general settings; values below upstream's minimums
// are raised on save. Closing without saving keeps the previous values.
const CancelSettings = ({ lang, values, cancelsBeforePause, ownWhitelistCount, onSave, onClearWhitelist, onClose }: CancelSettingsProps) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef);
  const [draft, setDraft] = useState({
    scanDelay: values.scanDelay / 1000,
    scanLongPause: values.scanLongPause / 1000,
    timeBetween: values.timeBetween / 1000,
    burstPause: values.burstPause / 1000,
  });
  const [confirmClear, setConfirmClear] = useState(false);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const fields: ReadonlyArray<{ key: keyof typeof draft; label: string; min: number }> = [
    { key: "scanDelay", label: t(lang, "crDelayScanned"), min: MIN_SCAN_DELAY / 1000 },
    { key: "scanLongPause", label: t(lang, "crLongPauseScanned", PROFILES_BEFORE_SCAN_PAUSE), min: MIN_SCAN_LONG_PAUSE / 1000 },
    { key: "timeBetween", label: t(lang, "crDelayActions"), min: MIN_TIME_BETWEEN_CANCELS / 1000 },
    { key: "burstPause", label: t(lang, "crLongPauseActions", cancelsBeforePause), min: MIN_BURST_PAUSE / 1000 },
  ];

  const sheet = (
    <div
      className="sheet-backdrop"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={sheetRef} className="sheet" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="iu-cr-settings-title">
        <form
          className="sheet-form"
          onSubmit={(e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            onSave({
              scanDelay: Math.round(draft.scanDelay * 1000),
              scanLongPause: Math.round(draft.scanLongPause * 1000),
              timeBetween: Math.round(draft.timeBetween * 1000),
              burstPause: Math.round(draft.burstPause * 1000),
            });
          }}
        >
          <header className="sheet-head">
            <h2 id="iu-cr-settings-title">{t(lang, "crCancelSettings")}</h2>
            <button type="button" className="sheet-close" aria-label={t(lang, "close")} title={t(lang, "close")} onClick={onClose}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div className="sheet-body">
            <section className="sheet-section">
              <h3>{t(lang, "settingsPacing")}</h3>
              <p className="sheet-hint">{t(lang, "crSettingsWarning1")} {t(lang, "crSettingsWarning2")}</p>
              {fields.map(field => (
                <div className="field" key={field.key}>
                  <label htmlFor={`iu-cr-${field.key}`}>{field.label}</label>
                  <span className="field-control">
                    <input
                      className="ws-input"
                      type="number"
                      id={`iu-cr-${field.key}`}
                      min={field.min}
                      max={999}
                      step={0.5}
                      value={draft[field.key]}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        const value = Math.max(0, Number(e.currentTarget.value));
                        setDraft(d => ({ ...d, [field.key]: value }));
                      }}
                    />
                    <span className="field-unit">{t(lang, "unitSeconds")}</span>
                  </span>
                </div>
              ))}
            </section>

            <section className="sheet-section">
              <h3>{t(lang, "whitelist")}</h3>
              <p className="sheet-hint">{t(lang, "crWhitelistSummary", ownWhitelistCount)}</p>
              {cleared && <p className="inline-msg" role="status">{t(lang, "crWhitelistCleared")}</p>}
              {/* Two-step clear inside the sheet: a second modal on top of this one would fight over focus. */}
              {confirmClear ? (
                <div className="inline-confirm" role="group" aria-label={t(lang, "crClearWhitelistTitle")}>
                  <p className="inline-msg is-error">{t(lang, "crClearWhitelistConfirm")}</p>
                  <div className="wl-actions">
                    <button type="button" className="ws-btn ws-btn-ghost" onClick={() => setConfirmClear(false)}>
                      {t(lang, "cancel")}
                    </button>
                    <button
                      type="button"
                      className="ws-btn ws-btn-danger"
                      onClick={() => {
                        setConfirmClear(false);
                        onClearWhitelist();
                        setCleared(true);
                      }}
                    >
                      {t(lang, "crClearWhitelistTitle")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="wl-actions">
                  <button
                    type="button"
                    className="ws-btn ws-btn-danger"
                    disabled={ownWhitelistCount === 0}
                    onClick={() => { setCleared(false); setConfirmClear(true); }}
                  >
                    {t(lang, "crClearWhitelistTitle")}
                  </button>
                </div>
              )}
            </section>
          </div>

          <footer className="sheet-foot">
            <button className="ws-btn ws-btn-ghost" type="button" onClick={onClose}>
              {t(lang, "cancel")}
            </button>
            <button className="ws-btn ws-btn-primary" type="submit">
              {t(lang, "save")}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );

  return createPortal(sheet, document.getElementById("main") ?? document.body);
};

export const CancelRequests = ({ state, setState, notify: toast, lang }: CancelRequestsProps) => {
  // The parent only mounts this in the "cancelling" state; the guard return sits after all hooks.
  const requestsRef = useRef<CancelRequest[]>(state.status === "cancelling" ? state.requests.map(r => ({ ...r })) : []);
  // The account the requests were loaded for: every lookup and action stops if another one logs in.
  const viewerIdRef = useRef(isLocalPreview ? "preview" : getCookie("ds_user_id"));
  const [renderTick, setRenderTick] = useState(0);
  const forceRender = () => setRenderTick(v => v + 1);

  // Loop control flags in refs to avoid stale closures.
  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);
  // While true, the live progress line is replaced by a countdown.
  const suppressLiveToast = useRef(false);
  // Synchronous lock for the recycle flow (state updates are async and can race on double-click).
  const recyclingRef = useRef(false);

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [percentage, setPercentage] = useState(0);
  // Live progress ("Scanning… 3/20 · 1m left") and the current countdown, shown in the sidebar.
  const [liveText, setLiveText] = useState("");
  const [waitText, setWaitText] = useState("");

  // ETA progress in refs so the interval reads fresh values; shared by scan/cancel.
  const startTimeRef = useRef(0);
  const processedRef = useRef(0);
  const totalTargetsRef = useRef(0);
  // Total duration (ms) predicted up front, so the ETA counts DOWN instead of recomputing per item.
  const etaTotalRef = useRef(0);
  // Time spent paused, so the countdown freezes instead of running on while nothing happens.
  const pausedMsRef = useRef(0);
  const pausedAtRef = useRef<number | null>(null);
  // Why a run was aborted (session lost / Instagram refusing), so the generic "Stopped" toast doesn't hide it.
  const abortReasonRef = useRef<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState<AccountFilter>({ verified: "all", noPicture: "all" });
  const [currentTab, setCurrentTab] = useState<WhitelistTab>("non_whitelisted");
  const [page, setPage] = useState(1);
  const [scanBatchSize, setScanBatchSize] = useState<number>(SCAN_BATCH_SIZES[0]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [whitelist, setWhitelist] = useState<Set<string>>(() =>
    new Set<string>([...loadCancelWhitelist(), ...loadWhitelist().map(u => u.username.toLowerCase())]),
  );
  // Ref kept in sync so async loops read the latest whitelist (avoids stale-closure bugs mid-run).
  const whitelistRef = useRef(whitelist);
  whitelistRef.current = whitelist;
  const isWhitelisted = (username: string) => whitelistRef.current.has(username.toLowerCase());

  // Errors stay on screen until dismissed; everything else goes to the shared toast.
  const [errorText, setErrorText] = useState<string | null>(null);
  const notify = (text: string, style: NoticeStyle = "info") => {
    if (style === "error") {
      setErrorText(text);
    } else {
      toast(text);
    }
  };

  // confirm() replacement: resolves when the dialog closes.
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const askConfirm = (request: Omit<ConfirmRequest, "resolve">): Promise<boolean> =>
    new Promise(resolve => setConfirmRequest({ ...request, resolve }));
  const closeConfirm = (ok: boolean) => {
    confirmRequest?.resolve(ok);
    setConfirmRequest(null);
  };

  const [recycling, setRecycling] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [scanDelay, setScanDelay] = useState(() => Math.max(MIN_SCAN_DELAY, loadTimings()?.timeBetweenSearchCycles ?? DEFAULT_TIME_BETWEEN_SEARCH_CYCLES));
  const [scanLongPause, setScanLongPause] = useState(() => Math.max(MIN_SCAN_LONG_PAUSE, loadTimings()?.timeToWaitAfterFiveSearchCycles ?? DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES));
  const [timeBetween, setTimeBetween] = useState(DEFAULT_TIME_BETWEEN_CANCELS);
  const [burstPause, setBurstPause] = useState(DEFAULT_TIME_TO_WAIT_AFTER_BURST);
  const cancelsBeforePause = DEFAULT_CANCELS_BEFORE_PAUSE;

  const active = running || scanning;
  // `busy` also covers the recycle flow (recycleSelected doesn't set running/scanning).
  const busy = active || recycling;

  useEffect(() => {
    if (!active) {
      setLiveText("");
      return;
    }
    const tick = () => {
      const proc = processedRef.current;
      const total = totalTargetsRef.current;
      // The run is over: leave the final summary on screen.
      if (proc >= total) {
        return;
      }
      const now = Date.now();
      const el = now - startTimeRef.current - pausedMsRef.current - (pausedAtRef.current !== null ? now - pausedAtRef.current : 0);
      // Count down the up-front prediction, which already includes the waits and pauses between
      // items (the measured pace right after an item leaves those out and runs far too low). Only
      // when the run is slower than predicted does the measured pace take over.
      const predicted = etaTotalRef.current - el;
      let eta: string;
      if (predicted > 0) {
        eta = formatDuration(predicted);
      } else if (proc > 0) {
        eta = formatDuration((el / proc) * (total - proc));
      } else {
        eta = "…";
      }
      setLiveText(t(lang, scanning ? "crLiveScanning" : "crLiveCancelling", proc, total, eta));
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [active, scanning, lang]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!active) {
        return;
      }
      const msg = t(lang, "crUnsavedChanges");
      e.returnValue = msg;
      return msg;
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [active, lang]);

  const requests = requestsRef.current;
  // Memoized on renderTick + whitelist so the O(n) pass doesn't re-run on every countdown tick.
  const counts = useMemo(() => requests.reduce(
    (acc, r) => {
      acc.total++;
      if (r.status === "unverified") acc.unverified++;
      else if (r.status === "pending") acc.pending++;
      else if (r.status === "following") acc.following++;
      else if (r.status === "done") acc.done++;
      else if (r.status === "failed") acc.failed++;
      if (isWhitelisted(r.username)) acc.whitelisted++;
      return acc;
    },
    { total: 0, unverified: 0, pending: 0, following: 0, done: 0, failed: 0, whitelisted: 0 },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [renderTick, whitelist]);
  const selectedCount = useMemo(
    () => requests.filter(r => !!r.selected && isActionable(r.status) && !isWhitelisted(r.username)).length,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [renderTick, whitelist]);

  const recyclableSelCount = useMemo(
    () => requests.filter(r => isWhitelisted(r.username) && !!r.id && r.status === "pending" && !!r.selected).length,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [renderTick, whitelist]);

  const matchesFilter = (r: CancelRequest, f: AccountFilter = filter): boolean => {
    if (!matchesMode(f.verified, !!r.isVerified)) return false;
    // Only scanned accounts count as "no picture": unscanned ones simply haven't loaded it yet.
    const noPicture = r.status !== "unverified" &&
      (!r.profilePicUrl || WITHOUT_PROFILE_PICTURE_URL_IDS.some(id => r.profilePicUrl!.includes(id)));
    return f.noPicture === "all" || (r.status !== "unverified" && matchesMode(f.noPicture, noPicture));
  };
  const inTab = (r: CancelRequest): boolean => {
    const isWl = isWhitelisted(r.username);
    if (currentTab === "whitelisted") {
      // Show ALL whitelisted accounts so the counter stays in sync and any can be un-whitelisted.
      return isWl;
    }
    return !isWl;
  };
  // Sort by request date (newest first), grouped by month/year (the original groups A–Z instead).
  const displayed = useMemo(() => requests
    .filter(r => inTab(r) && matchesFilter(r) && (searchTerm === "" || r.username.toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [renderTick, whitelist, currentTab, filter, searchTerm]);
  const maxPage = Math.max(1, Math.ceil(displayed.length / UNFOLLOWERS_PER_PAGE));
  const currentPage = Math.min(page, maxPage);
  const pageItems = displayed.slice(UNFOLLOWERS_PER_PAGE * (currentPage - 1), UNFOLLOWERS_PER_PAGE * currentPage);

  // Bulk selection: scanned accounts that can be acted on and aren't protected. Unscanned ones
  // are picked by hand, so "select all" never grabs the whole file at once.
  const canSelect = (r: CancelRequest) => r.status !== "unverified" && isActionable(r.status) && !isWhitelisted(r.username);
  const pageSelectable = pageItems.filter(canSelect);
  const setSelected = (list: readonly CancelRequest[], checked: boolean) => {
    list.forEach(r => { r.selected = checked; });
    forceRender();
  };

  const toggleSelect = (target: CancelRequest, checked: boolean) => {
    target.selected = checked;
    forceRender();
  };
  const selectMatching = (predicate: (r: CancelRequest) => boolean) => {
    displayed.forEach(r => { if (predicate(r) && canSelect(r)) { r.selected = true; } });
    forceRender();
  };
  const clearSelection = () => {
    requests.forEach(r => { r.selected = false; });
    forceRender();
  };

  // Changing a filter deselects the accounts it hides, like the results screen (upstream asks first).
  const changeFilter = (patch: Partial<AccountFilter>) => {
    const next = { ...filter, ...patch };
    let dropped = 0;
    requests.forEach(r => {
      if (r.selected && !matchesFilter(r, next)) {
        r.selected = false;
        dropped++;
      }
    });
    setFilter(next);
    setPage(1);
    if (dropped > 0) {
      notify(dropped === 1 ? t(lang, "selectionPrunedByFilterOne") : t(lang, "selectionPrunedByFilter", dropped));
    }
  };

  // Whitelisted accounts move to the "Whitelisted" tab and are never cancelled.
  const toggleWhitelist = (username: string) => {
    const key = username.toLowerCase();
    const next = new Set(whitelist);
    const r = requests.find(x => x.username.toLowerCase() === key);
    if (next.has(key)) {
      next.delete(key);
      // Clear selection on un-protect, else an account selected in the Whitelisted tab silently
      // lands in the cancel list the moment it leaves the whitelist.
      if (r) { r.selected = false; }
    } else {
      next.add(key);
      if (r) { r.selected = false; }
    }
    setWhitelist(next);
    const sharedKeys = new Set(loadWhitelist().map(u => u.username.toLowerCase()));
    saveCancelWhitelist(Array.from(next).filter(u => !sharedKeys.has(u)));
    forceRender();
  };
  // Bulk version for the accounts selected in the current tab.
  const selectedInTab = displayed.filter(r => r.selected && isActionable(r.status));
  const whitelistSelected = () => {
    const next = new Set(whitelist);
    for (const r of selectedInTab) {
      const key = r.username.toLowerCase();
      if (currentTab === "whitelisted") { next.delete(key); } else { next.add(key); }
      r.selected = false;
    }
    setWhitelist(next);
    const sharedKeys = new Set(loadWhitelist().map(u => u.username.toLowerCase()));
    saveCancelWhitelist(Array.from(next).filter(u => !sharedKeys.has(u)));
    forceRender();
  };

  const applyWhitelist = (usernames: readonly string[]) => {
    // Re-merge with the shared unfollowers whitelist so clearing the cancel-specific list
    // does not silently drop protection for accounts protected via the other module.
    const sharedEntries = loadWhitelist().map(u => u.username.toLowerCase());
    const sharedKeys = new Set(sharedEntries);
    const next = new Set([...usernames.map(u => u.toLowerCase()), ...sharedEntries]);
    // Unselect every account whose protection changes, in either direction (see toggleWhitelist).
    const prev = whitelistRef.current;
    requests.forEach(r => { const k = r.username.toLowerCase(); if (next.has(k) !== prev.has(k)) { r.selected = false; } });
    setWhitelist(next);
    // Save ONLY cancel-specific entries (like toggleWhitelist).
    saveCancelWhitelist(Array.from(usernames).filter(u => !sharedKeys.has(u.toLowerCase())));
    forceRender();
  };

  const cancelExportRows = () => buildCancelExportRows(requests, isWhitelisted);
  const onCopy = async () => {
    if (requests.length === 0) { notify(t(lang, "crNothingToCopy"), "info"); return; }
    try {
      await copyCancelList(cancelExportRows());
      notify(t(lang, "copiedToClipboard"), "success");
    } catch {
      notify(t(lang, "crCopyFailed"), "error");
    }
  };
  const onExportJSON = () => {
    if (requests.length === 0) { notify(t(lang, "crNothingToExport"), "info"); return; }
    exportCancelJSON(cancelExportRows());
  };
  const onExportCSV = () => {
    if (requests.length === 0) { notify(t(lang, "crNothingToExport"), "info"); return; }
    exportCancelCSV(cancelExportRows());
  };

  const goBack = () => {
    if (active || recyclingRef.current) {
      return;
    }
    setState({ status: "initial" });
  };

  const interruptibleSleep = async (ms: number, message?: string) => {
    if (message) {
      suppressLiveToast.current = true;
    }
    // Count only non-paused time so pausing freezes the countdown instead of consuming it.
    let elapsed = 0;
    while (elapsed < ms && !stoppedRef.current) {
      while (pausedRef.current && !stoppedRef.current) {
        await sleep(250);
      }
      if (stoppedRef.current) {
        break;
      }
      const remaining = ms - elapsed;
      if (message) {
        setWaitText(`${message} (${Math.ceil(remaining / 1000)} s)`);
      }
      const tick = Math.max(1, Math.min(500, remaining));
      const t0 = Date.now();
      await sleep(tick);
      elapsed += Date.now() - t0;
    }
    if (message) {
      suppressLiveToast.current = false;
      setWaitText("");
    }
  };

  const togglePause = () => {
    pausedRef.current = !pausedRef.current;
    if (pausedRef.current) {
      pausedAtRef.current = Date.now();
    } else if (pausedAtRef.current !== null) {
      pausedMsRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    setPaused(pausedRef.current);
  };
  const stop = () => {
    stoppedRef.current = true;
    pausedRef.current = false;
    setPaused(false);
  };

  // Bounded block recovery: a growing cooldown per attempt on the same account, a cap on attempts,
  // and a hard stop once several accounts in a row are refused (a structural problem, not a block).
  const blockAttempts = useRef(new Map<string, number>());
  const consecutiveBlocks = useRef(0);
  const noteSuccess = () => { consecutiveBlocks.current = 0; };
  const abortWith = (reason: string) => {
    abortReasonRef.current = reason;
    notify(reason, "error");
    stop();
  };
  const authAbort = () => {
    const current = getCookie("ds_user_id");
    abortWith(t(lang, current !== null && current !== viewerIdRef.current ? "crAccountChanged" : "crSessionExpired"));
  };
  // Same persisted cooldown the unfollow queue uses (iu_blocked_until): a block in either flow pauses both.
  const markBlocked = () => setBlockedUntil(Date.now() + BLOCKED_COOLDOWN_MS);
  const refuseWhileBlocked = (): boolean => {
    const blockedUntil = getBlockedUntil();
    if (blockedUntil <= Date.now()) {
      return false;
    }
    notify(t(lang, "crBlockedWait", Math.ceil((blockedUntil - Date.now()) / 60000)), "warning");
    return true;
  };
  // Returns true when the caller should retry the same account, false when it should give up on it.
  // Only accounts given up on count towards the consecutive limit; a success resets it.
  const backOff = async (username: string): Promise<boolean> => {
    const attempt = (blockAttempts.current.get(username) ?? 0) + 1;
    blockAttempts.current.set(username, attempt);
    if (attempt > MAX_BLOCK_RETRIES) {
      consecutiveBlocks.current += 1;
      if (consecutiveBlocks.current >= MAX_CONSECUTIVE_BLOCKS) {
        markBlocked();
        abortWith(t(lang, "crKeepsRefusing"));
      }
      return false;
    }
    await interruptibleSleep(RATE_LIMIT_COOLDOWN * attempt, t(lang, "crCooldownRetry", attempt, MAX_BLOCK_RETRIES));
    return !stoppedRef.current;
  };

  // Following-list search, then profile page (id) + friendships/show. null: Instagram didn't confirm.
  const resolveRelationship = async (r: CancelRequest): Promise<Relationship | "RATE_LIMIT" | "AUTH" | "NOT_FOUND"> => {
    if (!api.isViewer(viewerIdRef.current)) { return "AUTH"; }
    let profile;
    try {
      profile = await api.fetchProfile(r.username);
    } catch (e) {
      console.error(e);
      profile = null;
    }
    // Looked up as another account: the answer says nothing about this one.
    if (!api.isViewer(viewerIdRef.current)) { return "AUTH"; }
    if (profile === "RATE_LIMIT" || profile === "AUTH") { return profile; }
    if (profile === "NOT_FOUND") { return "NOT_FOUND"; }
    if (profile === null) { return null; } // transient network/server error — skip without marking
    applyProfile(r, profile);
    return profile.relationship;
  };

  // Scan the next `scanBatchSize` unverified accounts (read-only; the user picks what to cancel afterwards).
  const preScan = async () => {
    if (active || recyclingRef.current) {
      if (recyclingRef.current) { notify(t(lang, "crWaitRecycle"), "warning"); }
      return;
    }
    if (refuseWhileBlocked()) {
      return;
    }
    // Accounts not attempted yet go first, so ones left unresolved don't block every next batch.
    const unverified = requests.filter(r => r.status === "unverified");
    const fresh = unverified.filter(r => !r.checked);
    const pool = fresh.length > 0 ? fresh : unverified;
    const batch = scanBatchSize > 0 ? pool.slice(0, scanBatchSize) : pool;
    if (batch.length === 0) {
      notify(t(lang, "crNoUnverifiedLeft"), "info");
      return;
    }

    setErrorText(null);
    stoppedRef.current = false;
    pausedRef.current = false;
    abortReasonRef.current = null;
    blockAttempts.current.clear();
    setPaused(false);
    setScanning(true);
    startTimeRef.current = Date.now();
    pausedMsRef.current = 0;
    pausedAtRef.current = null;
    processedRef.current = 0;
    totalTargetsRef.current = batch.length;
    // Predict the whole scan duration up front so the ETA is a stable global countdown.
    const scanLongPauses = Math.floor(Math.max(0, batch.length - 1) / PROFILES_BEFORE_SCAN_PAUSE);
    etaTotalRef.current =
      batch.length * EST_SCAN_REQUEST_MS +
      Math.max(0, batch.length - 1) * scanDelay * 1.075 +
      scanLongPauses * (scanLongPause + 2500);
    setPercentage(0);

    try {
    const markProgress = (idx: number) => {
      processedRef.current = idx + 1;
      setPercentage(Math.round(((idx + 1) / batch.length) * 100));
      forceRender();
    };

    consecutiveBlocks.current = 0;
    let pending = 0;
    let following = 0;
    let resolved = 0;
    let ghost = 0;

    for (let idx = 0; idx < batch.length; idx++) {
      if (stoppedRef.current) {
        break;
      }
      while (pausedRef.current && !stoppedRef.current) {
        await sleep(250);
      }
      if (stoppedRef.current) {
        break;
      }
      const r = batch[idx];

      const rel = await resolveRelationship(r);
      r.checked = true; // attempted: the next batch moves on to accounts not tried yet
      if (rel === "AUTH") { authAbort(); break; }
      if (rel === "RATE_LIMIT") {
        if (await backOff(r.username)) {
          idx--;
        } else {
          markProgress(idx); // give up: stays unverified
          if (idx < batch.length - 1) {
            await interruptibleSleep(Math.floor(scanDelay * (0.85 + Math.random() * 0.45)));
          }
        }
        continue;
      }
      // NOT_FOUND / null still cost a request, so they fall through to the pacing sleep below.
      if (rel === "NOT_FOUND") { r.status = "ghost"; r.selected = false; ghost++; }
      else if (rel !== null) { // null: Instagram did not confirm the relationship; stays unverified
        noteSuccess();
        // The scan only reads: it selects nothing and keeps what you picked (a resolved request drops out).
        if (rel === "pending") { r.status = "pending"; r.checked = true; pending++; }
        else if (rel === "following") { r.status = "following"; r.checked = true; following++; }
        else { r.status = "accepted"; r.checked = true; r.selected = false; resolved++; }
      }

      markProgress(idx);

      if (idx === batch.length - 1) {
        break;
      }
      await interruptibleSleep(Math.floor(scanDelay * (0.85 + Math.random() * 0.45)));
      // Longer pause every N profiles to avoid a temp block (like the original scan).
      if ((idx + 1) % PROFILES_BEFORE_SCAN_PAUSE === 0) {
        await interruptibleSleep(scanLongPause + Math.random() * 5000, t(lang, "crSleepingTempBlock"));
      }
    }

    const left = requests.filter(r => r.status === "unverified").length;
    if (stoppedRef.current) {
      const stoppedMsg = t(lang, "crScanStopped", pending + following + resolved + ghost, left);
      if (abortReasonRef.current) {
        notify(`${abortReasonRef.current} · ${stoppedMsg}`, "error");
      } else {
        notify(stoppedMsg, "warning");
      }
    } else {
      setPercentage(100);
      const parts = [t(lang, "crPartPending", pending)];
      if (following > 0) parts.push(t(lang, "crPartFollowing", following));
      if (resolved > 0) parts.push(t(lang, "crPartResolved", resolved));
      if (ghost > 0) parts.push(t(lang, "crPartNotFound", ghost));
      if (left > 0) parts.push(t(lang, "crPartLeft", left));
      notify(t(lang, "crScanResult", parts.join(" · ")), "success");
    }
    } finally {
      // Clear the pause flag too: if the last item finished while paused, a stale pausedRef
      // would freeze the next recycle (which has no Pause/Resume button).
      pausedRef.current = false;
      setPaused(false);
      setScanning(false);
    }
  };

  const run = async () => {
    if (active || recyclingRef.current) {
      if (recyclingRef.current) { notify(t(lang, "crWaitRecycle"), "warning"); }
      return;
    }
    if (refuseWhileBlocked()) {
      return;
    }
    const csrftoken = api.csrfToken();
    if (csrftoken === null) {
      notify(t(lang, "crCsrfMissing"), "error");
      return;
    }
    const targets = requests.filter(r => r.selected && isActionable(r.status) && !isWhitelisted(r.username));
    if (targets.length === 0) {
      notify(t(lang, "crSelectAccountFirst"), "error");
      return;
    }
    const cancelBursts = cancelsBeforePause > 0 ? Math.floor(Math.max(0, targets.length - 1) / cancelsBeforePause) : 0;
    const estimate =
      targets.length * EST_CANCEL_REQUEST_MS +
      Math.max(0, targets.length - 1) * timeBetween * 1.0 +
      cancelBursts * burstPause;
    if (!(await askConfirm({
      title: t(lang, "crCancelUnfollow", targets.length),
      users: targets,
      notes: [t(lang, "crProcessConfirm", targets.length), t(lang, "confirmDuration", formatDuration(estimate))],
      confirmLabel: t(lang, "crCancelUnfollow", targets.length),
      danger: true,
    }))) {
      return;
    }

    setErrorText(null);
    stoppedRef.current = false;
    pausedRef.current = false;
    abortReasonRef.current = null;
    blockAttempts.current.clear();
    setRunning(true);
    setPaused(false);
    startTimeRef.current = Date.now();
    pausedMsRef.current = 0;
    pausedAtRef.current = null;
    processedRef.current = 0;
    totalTargetsRef.current = targets.length;
    etaTotalRef.current = estimate;
    setPercentage(0);

    try {
    const advanceProgress = () => {
      processedRef.current += 1;
      setPercentage(Math.round((processedRef.current / totalTargetsRef.current) * 100));
      forceRender();
    };

    consecutiveBlocks.current = 0;
    let cancelsDone = 0; // actual cancel/unfollow calls, for burst-pause pacing
    let networkErrors = 0;
    for (let i = 0; i < targets.length; i++) {
      if (stoppedRef.current) {
        break;
      }
      while (pausedRef.current && !stoppedRef.current) {
        await sleep(300);
      }
      if (stoppedRef.current) {
        break;
      }
      const r = targets[i];
      if (!isActionable(r.status)) {
        continue;
      }
      if (isWhitelisted(r.username)) {
        r.status = "skipped";
        advanceProgress();
        continue;
      }
      const priorStatus = r.status;
      r.status = "running";
      forceRender();

      // Only never-scanned ("unverified") accounts are resolved here, to get the id + relationship.
      let rel: Relationship = priorStatus === "pending" ? "pending" : priorStatus === "following" ? "following" : null;
      // A lookup that ends the item early still cost a request, so keep the normal pacing gap.
      const paceAfterLookup = async () => {
        if (i < targets.length - 1) {
          await interruptibleSleep(Math.floor(timeBetween * (0.85 + Math.random() * 0.3)));
        }
      };
      // Retries exhausted. A Stop during the cooldown leaves the account as it was (nothing was attempted).
      const giveUp = async () => {
        if (stoppedRef.current) {
          r.status = priorStatus;
          forceRender();
          return;
        }
        r.status = "failed";
        r.selected = false;
        advanceProgress();
        await paceAfterLookup();
      };
      if (!r.id || rel === null) {
        // Nothing is sent until Instagram confirms the relationship.
        const resolved = await resolveRelationship(r);
        if (resolved === "AUTH") { r.status = priorStatus; authAbort(); break; }
        if (resolved === "RATE_LIMIT") {
          r.status = priorStatus;
          if (await backOff(r.username)) { i--; } else { await giveUp(); }
          continue;
        }
        if (resolved === "NOT_FOUND") { r.status = "ghost"; r.selected = false; advanceProgress(); await paceAfterLookup(); continue; }
        if (resolved === null) { r.status = priorStatus; networkErrors++; advanceProgress(); await paceAfterLookup(); continue; } // not confirmed; skip
        noteSuccess();
        rel = resolved;
      }

      if (rel === "resolved") { r.status = "accepted"; r.selected = false; advanceProgress(); await paceAfterLookup(); continue; }

      // Cancel pending / unfollow accepted: the same destroy call as the web client's buttons.
      const result = await api.cancelFollowRequest(r.id!, r.username, csrftoken, viewerIdRef.current, rel);
      if (result === "AUTH") { r.status = priorStatus; authAbort(); break; }
      if (result === "RATE_LIMIT") {
        r.status = priorStatus;
        if (await backOff(r.username)) { i--; } else { await giveUp(); }
        continue;
      }
      r.status = result ? "done" : "failed";
      r.selected = false; // processed: a failed one is not retried by the next run unless picked again
      if (result) {
        cancelsDone++;
        noteSuccess();
      }

      advanceProgress();

      if (i === targets.length - 1) {
        break;
      }
      await interruptibleSleep(Math.floor(timeBetween * (0.85 + Math.random() * 0.3)));
      // Burst pause every N successful cancels; guard cancelsDone > 0 so it doesn't fire at 0.
      if (cancelsBeforePause > 0 && cancelsDone > 0 && cancelsDone % cancelsBeforePause === 0) {
        await interruptibleSleep(burstPause, t(lang, "crCoolingDown"));
      }
    }

    setPercentage(100);
    // Recompute from the live list; render-time `counts` are stale after the loop mutations.
    const doneNow = targets.filter(r => r.status === "done").length;
    const failedNow = targets.filter(r => r.status === "failed").length;
    const errPart = networkErrors > 0 ? t(lang, "crNetworkSkipped", networkErrors) : "";
    if (stoppedRef.current && abortReasonRef.current) {
      notify(`${abortReasonRef.current} · ${t(lang, "crStoppedDone", doneNow, errPart)}`, "error");
    } else {
      notify(
        stoppedRef.current
          ? t(lang, "crStoppedDone", doneNow, errPart)
          : t(lang, "crDoneSummary", doneNow, failedNow, errPart),
        stoppedRef.current ? "warning" : "success",
      );
    }
    } finally {
      pausedRef.current = false;
      setRunning(false);
      setPaused(false);
    }
  };

  // Recycle one whitelisted account: cancel the pending request then re-send it via
  // POST /api/v1/friendships/create/ (requestFollow). csrftoken passed in (fetched once by caller).
  // Returns "abort" when the whole recycle must stop: carrying on while Instagram refuses would
  // cancel more protected requests without being able to send them again.
  const recycleAccount = async (username: string, csrftoken: string): Promise<boolean | "abort"> => {
    const req = requests.find(r => r.username.toLowerCase() === username.toLowerCase());
    if (!req || !req.id) {
      notify(t(lang, "crNotScanned", username), "error");
      return false;
    }

    try {
      const cancelResult = await api.cancelFollowRequest(req.id, req.username, csrftoken, viewerIdRef.current, "pending");
      if (cancelResult === "AUTH") {
        req.status = "unverified"; // it may have been cancelled before the session changed
        req.checked = false;
        forceRender();
        authAbort();
        return "abort";
      }
      if (cancelResult === "RATE_LIMIT") {
        markBlocked();
        abortWith(`${t(lang, "crRecycleRefused", username)} · ${t(lang, "crRecycleAborted")}`);
        return "abort";
      }
      if (!cancelResult) {
        // The cancel may have gone through without a confirmation: re-scan instead of trusting "pending".
        req.status = "unverified";
        req.checked = false;
        forceRender();
        // Stop here: going on could cancel more protected requests without sending them again.
        abortWith(`${t(lang, "crCancelFailed", username)} · ${t(lang, "crRecycleAborted")}`);
        return "abort";
      }

      // Interruptible gap between cancel and re-follow so the pair looks human.
      await interruptibleSleep(1500);

      const followResult = await api.requestFollow(req.id, csrftoken, viewerIdRef.current);
      if (followResult !== true) {
        // Cancel done but re-follow refused/failed: reset to "unverified" so it can be re-scanned,
        // and stop so no more protected requests are cancelled.
        req.status = "unverified";
        req.checked = false;
        forceRender();
        if (followResult === "AUTH") {
          authAbort();
        } else {
          if (followResult === "RATE_LIMIT") {
            markBlocked();
          }
          const key = followResult === "RATE_LIMIT" ? "crRefollowRefused" : "crRefollowFailed";
          abortWith(`${t(lang, key, username)} · ${t(lang, "crRecycleAborted")}`);
        }
        return "abort";
      }

      req.status = "unverified";
      req.checked = false;
      req.selected = false;
      forceRender();
      notify(t(lang, "crRecycled", username), "success");
      return true;
    } catch (e) {
      console.error(e);
      notify(t(lang, "crError"), "error");
      return false;
    }
  };

  // Recycle ALL selected pending whitelisted accounts sequentially, respecting the anti-ban pacing.
  const recycleSelected = async () => {
    // Synchronous guard (ref flips immediately, unlike state) against double-click / concurrent run.
    if (recyclingRef.current || active) {
      notify(t(lang, active ? "crWaitCurrentOp" : "crAlreadyRecycling"), "warning");
      return;
    }

    if (refuseWhileBlocked()) {
      return;
    }
    const toRecycle = requests.filter(r => isWhitelisted(r.username) && r.id && r.status === "pending" && r.selected);
    if (toRecycle.length === 0) {
      notify(t(lang, "crSelectPendingToRecycle"), "info");
      return;
    }
    if (!(await askConfirm({
      title: t(lang, "crRecycleTitle", toRecycle.length),
      users: toRecycle,
      notes: [t(lang, "crRecycleConfirm", toRecycle.length)],
      confirmLabel: t(lang, "crRecycleButton", toRecycle.length),
      danger: false,
    }))) {
      return;
    }
    const csrftoken = api.csrfToken();
    if (!csrftoken) {
      notify(t(lang, "crCsrfMissing"), "error");
      return;
    }
    setErrorText(null);
    recyclingRef.current = true;
    stoppedRef.current = false; // clear any stale stop flag from a previous scan/cancel run
    pausedRef.current = false; // no Pause/Resume button during recycle, so a stale pause would hang it
    abortReasonRef.current = null;
    setRecycling(true);
    let successCount = 0;
    let recyclesDone = 0;
    try {
      for (let i = 0; i < toRecycle.length; i++) {
        if (stoppedRef.current) break;
        const ok = await recycleAccount(toRecycle[i].username, csrftoken);
        if (ok === "abort") { stop(); break; }
        if (ok) { successCount++; recyclesDone++; }
        if (i < toRecycle.length - 1) {
          await interruptibleSleep(Math.floor(timeBetween * (0.85 + Math.random() * 0.3)));
          if (cancelsBeforePause > 0 && recyclesDone > 0 && recyclesDone % cancelsBeforePause === 0) {
            await interruptibleSleep(burstPause, t(lang, "crCoolingDown"));
          }
        }
      }
    } finally {
      recyclingRef.current = false;
      setRecycling(false);
      const countMsg = t(lang, "crRecycledCount", successCount, toRecycle.length);
      if (abortReasonRef.current) {
        notify(`${abortReasonRef.current} · ${countMsg}`, "error");
      } else {
        notify(countMsg, successCount === toRecycle.length ? "success" : "warning");
      }
    }
  };

  if (state.status !== "cancelling") {
    return null;
  }

  const batchOptions: readonly SegmentedOption<string>[] = BATCH_OPTIONS.map(value => ({
    value: String(value),
    label: value > 0 ? String(value) : t(lang, "crAll"),
  }));
  const verifiedOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "only", label: t(lang, "verifiedOnly") },
    { value: "exclude", label: t(lang, "notVerified") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const pictureOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "exclude", label: t(lang, "withPicture") },
    { value: "only", label: t(lang, "withoutPicture") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const tabTotal = currentTab === "whitelisted" ? counts.whitelisted : counts.total - counts.whitelisted;
  const pageFullySelected = pageSelectable.length > 0 && pageSelectable.every(r => r.selected);
  const filtersActive = (filter.verified !== "all" ? 1 : 0) + (filter.noPicture !== "all" ? 1 : 0);

  let currentGroup = "";
  const rows: React.ReactNode[] = [];
  for (const req of pageItems) {
    const group = monthYearLabel(req.timestamp, lang);
    if (group !== currentGroup) {
      currentGroup = group;
      rows.push(<div className="letter-row" key={`group-${group}`}>{group}</div>);
    }
    const protectedRow = isWhitelisted(req.username);
    const requestedAt = formatRequestedAt(req.timestamp);
    const detail = [req.fullName, requestedAt && t(lang, "crRequested", requestedAt)].filter(Boolean).join(" · ");
    rows.push(
      <label key={req.username} className={req.selected ? "account-row cr-row is-selected" : "account-row cr-row"}>
        <input
          className="account-check"
          type="checkbox"
          disabled={busy || !isActionable(req.status)}
          checked={!!req.selected}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => toggleSelect(req, e.currentTarget.checked)}
        />
        <Avatar request={req} />
        <span className="account-main">
          <span className="account-line">
            <a className="account-username" translate={false} target="_blank" href={`/${encodeURIComponent(req.username)}`} rel="noreferrer">
              {req.username}
            </a>
            {req.isVerified && (
              <span className="status-icon" role="img" aria-label={t(lang, "verifiedBadge")} title={t(lang, "verifiedBadge")}><VerifiedIcon /></span>
            )}
          </span>
          {detail && <span className="account-name">{detail}</span>}
        </span>
        <span className="account-tags">
          <span className={`tag cr-status is-${req.status}`}>{t(lang, STATUS_LABELS[req.status])}</span>
        </span>
        <span className="row-actions">
          <button
            type="button"
            className={protectedRow ? "star-btn is-on" : "star-btn"}
            aria-pressed={protectedRow}
            disabled={busy}
            title={t(lang, protectedRow ? "crClickToUnwhitelist" : "crClickToWhitelist")}
            aria-label={t(lang, protectedRow ? "crClickToUnwhitelist" : "crClickToWhitelist")}
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.preventDefault();
              toggleWhitelist(req.username);
            }}
          >
            <StarIcon filled={protectedRow} />
          </button>
        </span>
      </label>,
    );
  }

  return (
    <>
      <header className="app-header">
        {scanning && (
          <div className="scan-warning-banner" role="status">
            <span>{t(lang, "scanNoticeBanner")}</span>
          </div>
        )}
        {active && (
          <div className="progressbar" style={{ "--progress-width": `${percentage}%` } as React.CSSProperties} />
        )}
        <div className="app-header-content">
          <div className="logo" onClick={goBack}>
            <Logo />
            <div className="logo-text">
              <span>Instagram</span>
              <span>Unfollowers</span>
            </div>
          </div>
          <div className="toolbar-search">
            <input
              type="search"
              className="search-bar"
              autoComplete="off"
              spellcheck={false}
              aria-label={t(lang, "searchPlaceholder")}
              placeholder={t(lang, "searchPlaceholder")}
              value={searchTerm}
              onChange={e => { setSearchTerm(e.currentTarget.value); setPage(1); }}
            />
          </div>
          <div className="toolbar-actions">
            <DropdownMenu
              label={t(lang, "exportMenu")}
              align="right"
              disabled={active || counts.total === 0}
              items={[
                { label: t(lang, "copyList"), icon: <CopyIcon />, onSelect: () => { void onCopy(); } },
                { label: t(lang, "exportJson"), icon: <FileCodeIcon />, onSelect: onExportJSON },
                { label: t(lang, "exportCsv"), icon: <TableIcon />, onSelect: onExportCSV },
              ]}
            />
            <button
              className="icon-button"
              type="button"
              title={t(lang, "crCancelSettings")}
              aria-label={t(lang, "crCancelSettings")}
              disabled={busy}
              onClick={() => setShowSettings(true)}
            >
              <SettingIcon />
            </button>
          </div>
        </div>
      </header>

      <section className="workspace-layout">
        <aside className="app-sidebar">
          <div className="sidebar-content">
            {busy && (
              <div className="scan-status cr-run-status">
                <span>{t(lang, scanning ? "crScanning" : running ? "crCancelling" : "crRecycleTitle", recyclableSelCount)}</span>
                {active && <strong>{percentage}%</strong>}
                {active && (
                  <button type="button" className="ws-btn" onClick={togglePause}>
                    {t(lang, paused ? "resume" : "pause")}
                  </button>
                )}
                <button type="button" className="ws-btn ws-btn-danger" onClick={stop}>
                  {scanning ? t(lang, "crStopScan") : t(lang, "crStop")}
                </button>
                {(waitText || liveText) && <p className="side-hint cr-live">{waitText || liveText}</p>}
              </div>
            )}

            <p className="side-title">{t(lang, "crPendingRequests")}</p>
            <div className="side-stack">
              <SegmentedControl
                label={t(lang, "crScanBatch")}
                options={batchOptions}
                value={String(scanBatchSize)}
                disabled={busy}
                onChange={value => setScanBatchSize(Number(value))}
              />
              <button
                type="button"
                className="ws-btn ws-btn-primary"
                disabled={busy || counts.unverified === 0}
                onClick={() => { void preScan(); }}
              >
                {scanBatchSize > 0 ? t(lang, "crScanNext", scanBatchSize) : t(lang, "crScanAll")}
              </button>
              <p className="side-hint">{t(lang, "crScanHint", counts.unverified)}</p>
            </div>

            <button
              type="button"
              className="ws-btn filters-toggle side-section"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              {filtersActive > 0 ? `${t(lang, "filters")} (${filtersActive})` : t(lang, "filters")}
              <span className="menu-caret" aria-hidden="true" />
            </button>
            <div className={filtersOpen ? "side-panel is-open" : "side-panel"}>
              <div className="side-title-row side-section">
                <p className="side-title">{t(lang, "filters")}</p>
                {filtersActive > 0 && (
                  <button type="button" className="link-btn" onClick={() => changeFilter({ verified: "all", noPicture: "all" })}>
                    {t(lang, "resetFilters")}
                  </button>
                )}
              </div>
              <div className="side-stack">
                <SegmentedControl
                  label={t(lang, "verificationFilter")}
                  options={verifiedOptions}
                  value={filter.verified}
                  onChange={verified => changeFilter({ verified })}
                />
                <SegmentedControl
                  label={t(lang, "pictureFilter")}
                  options={pictureOptions}
                  value={filter.noPicture}
                  onChange={noPicture => changeFilter({ noPicture })}
                />
              </div>

              <p className="side-title side-section">{t(lang, "scanSummary")}</p>
              <dl className="scan-facts">
                <dt>{t(lang, "crLoaded")}</dt>
                <dd>{counts.total}</dd>
                <dt>{t(lang, "crStatusUnverified")}</dt>
                <dd>{counts.unverified}</dd>
                <dt>{t(lang, "crStatusPending")}</dt>
                <dd>{counts.pending}</dd>
                <dt>{t(lang, "crStatusFollowing")}</dt>
                <dd>{counts.following}</dd>
                <dt>{t(lang, "crStatusDone")}</dt>
                <dd>{counts.done}</dd>
                {counts.failed > 0 && (
                  <>
                    <dt>{t(lang, "crStatusFailed")}</dt>
                    <dd>{counts.failed}</dd>
                  </>
                )}
                <dt>{t(lang, "whitelistedTab")}</dt>
                <dd>{counts.whitelisted}</dd>
              </dl>
            </div>
          </div>
        </aside>

        <article className="results-container">
          <h1 className="sr-only">{t(lang, "crPendingRequests")}</h1>
          {errorText && (
            <div className="scan-error" role="alert">
              <p>{errorText}</p>
              <button type="button" className="ws-btn" onClick={() => setErrorText(null)}>
                {t(lang, "close")}
              </button>
            </div>
          )}

          <div className="list-head">
            <nav className="ws-tabs">
              {(["non_whitelisted", "whitelisted"] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  className={currentTab === tab ? "ws-tab is-active" : "ws-tab"}
                  onClick={() => {
                    if (currentTab !== tab) {
                      setCurrentTab(tab);
                      setPage(1);
                    }
                  }}
                >
                  {tab === "non_whitelisted" ? t(lang, "nonWhitelistedTab") : t(lang, "whitelistedTab")}
                  <span className="tab-count">{tab === "whitelisted" ? counts.whitelisted : counts.total - counts.whitelisted}</span>
                </button>
              ))}
            </nav>
            <div className="list-tools">
              <label className="page-check-hit">
                <input
                  type="checkbox"
                  className="page-check"
                  title={t(lang, "selectThisPage")}
                  aria-label={t(lang, "selectThisPage")}
                  disabled={busy || pageSelectable.length === 0}
                  checked={pageFullySelected}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSelected(pageSelectable, e.currentTarget.checked)}
                />
              </label>
              <DropdownMenu
                label={t(lang, "selectMenu")}
                disabled={busy || displayed.length === 0}
                items={[
                  { label: t(lang, "selectThisPage"), icon: <PageIcon />, onSelect: () => setSelected(pageSelectable, true) },
                  { label: t(lang, "selectAllShown"), icon: <ListIcon />, onSelect: () => selectMatching(() => true) },
                  { label: t(lang, "crStatusPending"), icon: <ClockIcon />, onSelect: () => selectMatching(r => r.status === "pending"), separated: true },
                  { label: t(lang, "crStatusFollowing"), icon: <UserMinusIcon />, onSelect: () => selectMatching(r => r.status === "following") },
                  { label: t(lang, "selectVerifiedShown"), icon: <VerifiedIcon />, onSelect: () => selectMatching(r => r.isVerified === true) },
                  { label: t(lang, "clearSelection"), icon: <ClearIcon />, onSelect: clearSelection, danger: true, separated: true },
                ]}
              />
              <span className="list-count">{t(lang, "shownCount", displayed.length, tabTotal)}</span>
            </div>
          </div>

          <div className="account-list">
            {rows}
            {displayed.length === 0 && (
              <div className="list-empty">
                <p>{t(lang, currentTab === "whitelisted" ? "crNoWhitelistedYet" : "crNoRequestsMatch")}</p>
                {tabTotal > 0 && (filtersActive > 0 || searchTerm !== "") && (
                  <button
                    type="button"
                    className="ws-btn"
                    onClick={() => { setFilter({ verified: "all", noPicture: "all" }); setSearchTerm(""); setPage(1); }}
                  >
                    {t(lang, "clearFiltersAndSearch")}
                  </button>
                )}
              </div>
            )}
          </div>

          {maxPage > 1 && (
            <nav className="pager">
              <button type="button" className="ws-btn" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                {t(lang, "previous")}
              </button>
              <span>{t(lang, "pageOf", currentPage, maxPage)}</span>
              <button type="button" className="ws-btn" disabled={currentPage >= maxPage} onClick={() => setPage(currentPage + 1)}>
                {t(lang, "next")}
              </button>
            </nav>
          )}

          {selectedInTab.length > 0 && (
            <div className="action-bar" role="region" aria-label={t(lang, "selectedCount", selectedInTab.length)}>
              <strong>
                {selectedInTab.length === 1 ? t(lang, "selectedCountOne") : t(lang, "selectedCount", selectedInTab.length)}
              </strong>
              <button type="button" className="ws-btn" disabled={busy} onClick={whitelistSelected}>
                <StarIcon filled={currentTab === "non_whitelisted"} />
                {currentTab === "whitelisted" ? t(lang, "removeFromWhitelist") : t(lang, "addToWhitelist")}
              </button>
              <button type="button" className="ws-btn ws-btn-ghost" disabled={busy} onClick={clearSelection}>
                {t(lang, "clearSelection")}
              </button>
              <span className="spacer" />
              {currentTab === "non_whitelisted" ? (
                <button
                  type="button"
                  className="ws-btn ws-btn-danger"
                  disabled={busy || selectedCount === 0}
                  onClick={() => { void run(); }}
                >
                  <UserMinusIcon />
                  {t(lang, "crCancelUnfollow", selectedCount)}
                </button>
              ) : (
                <button
                  type="button"
                  className="ws-btn"
                  disabled={busy || recyclableSelCount === 0}
                  title={recyclableSelCount > 0 ? t(lang, "crRecycleTitle", recyclableSelCount) : t(lang, "crRecycleHint")}
                  onClick={() => { void recycleSelected(); }}
                >
                  <RecycleIcon />
                  {t(lang, "crRecycleButton", recyclableSelCount)}
                </button>
              )}
            </div>
          )}
        </article>
      </section>

      {showSettings && (
        <CancelSettings
          lang={lang}
          values={{ scanDelay, scanLongPause, timeBetween, burstPause }}
          cancelsBeforePause={cancelsBeforePause}
          ownWhitelistCount={loadCancelWhitelist().length}
          onSave={values => {
            setScanDelay(Math.max(MIN_SCAN_DELAY, values.scanDelay));
            setScanLongPause(Math.max(MIN_SCAN_LONG_PAUSE, values.scanLongPause));
            setTimeBetween(Math.max(MIN_TIME_BETWEEN_CANCELS, values.timeBetween));
            setBurstPause(Math.max(MIN_BURST_PAUSE, values.burstPause));
            setShowSettings(false);
          }}
          onClearWhitelist={() => applyWhitelist([])}
          onClose={() => setShowSettings(false)}
        />
      )}

      {confirmRequest && (
        <ConfirmDialog
          title={confirmRequest.title}
          users={asConfirmUsers(confirmRequest.users)}
          notes={confirmRequest.notes}
          confirmLabel={confirmRequest.confirmLabel}
          danger={confirmRequest.danger}
          onConfirm={() => closeConfirm(true)}
          onCancel={() => closeConfirm(false)}
          lang={lang}
        />
      )}
    </>
  );
};
