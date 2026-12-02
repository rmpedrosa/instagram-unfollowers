import React, { memo, useEffect, useState } from "react";
import { UserNode } from "../model/user";
import { State } from "../model/state";
import { UnfollowFilter } from "../model/unfollow-filter";
import { Language, t } from "../utils/i18n";
import { SegmentedControl, SegmentedOption } from "./SegmentedControl";

interface UnfollowingProps {
  state: State;
  handleUnfollowFilter: (filter: UnfollowFilter) => void;
  onStop: () => void;
  onBack: () => void;
  lang: Language;
}

type QueueView = "all" | "done" | "failed";
type RowStatus = "done" | "failed" | "current" | "waiting" | "pending" | "skipped";

// 287000 ms -> "4:47"
const formatCountdown = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
};

const APP_TITLE = "InstagramUnfollowers";

const viewFromFilter = (filter: UnfollowFilter): QueueView => {
  if (filter.showSucceeded && !filter.showFailed) {
    return "done";
  }
  if (!filter.showSucceeded && filter.showFailed) {
    return "failed";
  }
  return "all";
};

const filterFromView = (view: QueueView): UnfollowFilter => ({
  showSucceeded: view !== "failed",
  showFailed: view !== "done",
});

const STATUS_CLASS: Record<RowStatus, string> = {
  done: "tag tag-follows",
  failed: "tag tag-failed",
  current: "tag tag-current",
  waiting: "tag tag-current",
  pending: "tag",
  skipped: "tag",
};

// Current time, updated four times a second until `until` (undefined: no ticking).
const useTicker = (until: number | undefined): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === undefined) {
      return undefined;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [until]);
  return now;
};

// The ticking parts live in their own small components, so the countdown re-renders only
// them and not the whole queue, which can hold thousands of rows.
const Countdown = ({ until, render }: { readonly until: number; readonly render: (remainingMs: number, now: number) => React.ReactNode }) => {
  const now = useTicker(until);
  return <>{render(Math.max(0, until - now), now)}</>;
};

// During the long pause the tab title shows the countdown, so it can be followed from another tab.
const TitleCountdown = ({ until, lang }: { readonly until: number; readonly lang: Language }) => {
  const now = useTicker(until);
  useEffect(() => {
    document.title = `${formatCountdown(until - now)} · ${t(lang, "pauseLongTitle")}`;
  }, [until, now, lang]);
  useEffect(() => () => {
    document.title = APP_TITLE;
  }, []);
  return null;
};

// One queue row. Memoised: while the queue waits, the countdown re-renders the view four
// times a second, and only the waiting row's label actually changes.
const QueueRow = memo(({ user, index, status, label }: {
  readonly user: UserNode;
  readonly index: number;
  readonly status: RowStatus;
  readonly label: React.ReactNode;
}) => (
  <div className={status === "current" || status === "waiting" ? "account-row queue-row is-current" : "account-row queue-row"}>
    <span className="queue-index">{index + 1}</span>
    <img className="account-avatar" alt="" src={user.profile_pic_url} width={44} height={44} loading="lazy" decoding="async" />
    <span className="account-main">
      <a className="account-username" translate={false} target="_blank" href={`/${user.username}`} rel="noreferrer">
        {user.username}
      </a>
      {user.full_name && <span className="account-name">{user.full_name}</span>}
    </span>
    <span className={STATUS_CLASS[status]}>{label}</span>
  </div>
));

export const Unfollowing = ({ state, handleUnfollowFilter, onStop, onBack, lang }: UnfollowingProps) => {
  const pause = state.status === "unfollowing" ? state.pause : undefined;
  const isLongPause = pause?.kind === "long";


  if (state.status !== "unfollowing") {
    return null;
  }

  const total = state.selectedResults.length;
  const processed = state.unfollowLog.length;
  const finished = processed === total;
  const outcomes = new Map(state.unfollowLog.map(entry => [entry.user.id, entry.unfollowedSuccessfully]));
  const succeededCount = state.unfollowLog.filter(entry => entry.unfollowedSuccessfully).length;
  const failedCount = processed - succeededCount;
  const view = viewFromFilter(state.filter);
  const search = state.searchTerm.toLowerCase();

  const nextUser = processed < total ? state.selectedResults[processed] : undefined;

  const statusLabel: Record<RowStatus, React.ReactNode> = {
    done: t(lang, "statusDone"),
    failed: t(lang, "statusFailed"),
    current: t(lang, "statusCurrent"),
    waiting: pause ? <Countdown until={pause.until} render={ms => t(lang, "statusWaiting", formatCountdown(ms))} /> : "",
    pending: t(lang, "statusPending"),
    skipped: t(lang, "statusSkipped"),
  };
  const ended = finished || Boolean(state.aborted) || Boolean(state.stopped);

  const viewOptions: readonly SegmentedOption<QueueView>[] = [
    { value: "all", label: t(lang, "filterAll") },
    { value: "done", label: t(lang, "succeeded") },
    { value: "failed", label: t(lang, "failed") },
  ];

  // The whole queue in order: processed accounts with their outcome, the one being
  // processed now, and the ones still waiting.
  const rows = state.selectedResults
    .map((user, index) => {
      const outcome = outcomes.get(user.id);
      let status: RowStatus;
      if (outcome === true) {
        status = "done";
      } else if (outcome === false) {
        status = "failed";
      } else if (state.stopped || state.aborted) {
        status = "skipped";
      } else if (index === processed) {
        status = pause ? "waiting" : "current";
      } else {
        status = "pending";
      }
      return { user, index, status };
    })
    .filter(({ status }) => view === "all" || status === view)
    .filter(({ user }) => search === "" || user.username.toLowerCase().includes(search));

  return (
    <section className="workspace-layout">
      <aside className="app-sidebar">
        <div className="sidebar-content">
          <div className="queue-status">
            <span className="side-title">{t(lang, "unfollowQueue")}</span>
            <strong>{t(lang, "queueProgress", processed, total)}</strong>
            <div className="queue-bar" aria-hidden="true">
              <span style={{ "--fill": `${total === 0 ? 0 : (processed / total) * 100}%` } as React.CSSProperties} />
            </div>
            {pause && !isLongPause && nextUser && !state.stopRequested && (
              <span className="queue-next">
                <Countdown until={pause.until} render={ms => t(lang, "pauseShort", Math.max(1, Math.ceil(ms / 1000)))} />
              </span>
            )}
            {ended ? (
              <button type="button" className="ws-btn ws-btn-primary queue-action" onClick={onBack}>
                {t(lang, "queueBack")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ws-btn queue-action is-danger"
                  disabled={Boolean(state.stopRequested)}
                  onClick={onStop}
                >
                  {state.stopRequested ? t(lang, "queueStopping") : t(lang, "queueStop")}
                </button>
                <span className="queue-next">{t(lang, "queueStopHint")}</span>
              </>
            )}
          </div>

          <div className="side-stack side-section">
            <SegmentedControl
              label={t(lang, "filters")}
              options={viewOptions}
              value={view}
              onChange={next => handleUnfollowFilter(filterFromView(next))}
            />
          </div>

          <dl className="scan-facts side-section">
            <dt>{t(lang, "succeeded")}</dt>
            <dd>{succeededCount}</dd>
            <dt>{t(lang, "failed")}</dt>
            <dd>{failedCount}</dd>
            <dt>{t(lang, "statusPending")}</dt>
            <dd>{total - processed}</dd>
          </dl>
        </div>
      </aside>

      <article className="unfollow-log-container">
        <h1 className="sr-only">{t(lang, "unfollowQueue")}</h1>
        {state.aborted && (
          <p className="notice is-error" role="alert">
            {t(lang, state.aborted === "sessionMissing" ? "sessionTokenMissing" : "actionBlockedWarning")}
          </p>
        )}
        {finished && <p className="notice is-success">{t(lang, "allDone")}</p>}
        {state.stopped === "user" && (
          <p className="notice" role="status">{t(lang, "queueStoppedByUser", succeededCount, total)}</p>
        )}
        {state.stopped === "failures" && (
          <p className="notice is-error" role="alert">{t(lang, "queueStoppedFailures")}</p>
        )}

        {isLongPause && pause && <TitleCountdown until={pause.until} lang={lang} />}
        {isLongPause && pause && !state.stopRequested && (
          <div className="pause-card" role="timer" aria-live="off">
            <Countdown
              until={pause.until}
              render={(ms, now) => (
                <>
                  <div className="pause-head">
                    <span>{t(lang, "pauseLongTitle")}</span>
                    <strong className="pause-time">{formatCountdown(ms)}</strong>
                  </div>
                  <div className="pause-bar" aria-hidden="true">
                    <span
                      style={{
                        "--fill": `${Math.min(100, ((now - pause.startedAt) / (pause.until - pause.startedAt)) * 100)}%`,
                      } as React.CSSProperties}
                    />
                  </div>
                </>
              )}
            />
            <p className="pause-hint">
              {nextUser ? t(lang, "pauseLongHint", nextUser.username) : t(lang, "pauseLongHintNoNext")}
            </p>
          </div>
        )}

        <div className="account-list">
          {rows.map(({ user, index, status }) => (
            <QueueRow key={user.id} user={user} index={index} status={status} label={statusLabel[status]} />
          ))}
        </div>
      </article>
    </section>
  );
};
