import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UserNode } from "../model/user";
import { Timings } from "../model/timings";
import { Language, t } from "../utils/i18n";
import { useFocusTrap } from "../utils/a11y";

interface ConfirmUnfollowProps {
  readonly users: readonly UserNode[];
  readonly timings: Timings;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly lang: Language;
}

const PREVIEW_COUNT = 5;
// The confirm button stays disabled this long, so a double click on "Unfollow" cannot
// confirm without the dialog ever being read.
const ARM_DELAY_MS = 600;

// Rough length of the queue: the short wait between accounts (which runs up to 10% longer)
// plus the long safety pause after every fifth account.
export const estimateQueueMs = (count: number, timings: Timings): number => {
  if (count <= 1) {
    return 0;
  }
  return (count - 1) * timings.timeBetweenUnfollows * 1.1 + Math.floor((count - 1) / 5) * timings.timeToWaitAfterFiveUnfollows;
};

const formatDuration = (ms: number, lang: Language): string => {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) {
    return t(lang, "durationMinutes", minutes);
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? t(lang, "durationHours", hours) : t(lang, "durationHoursMinutes", hours, rest);
};

interface ConfirmDialogProps {
  readonly title: string;
  readonly users: readonly UserNode[];
  readonly notes: readonly string[];
  readonly confirmLabel: string;
  // Red confirm button for actions that cannot be undone.
  readonly danger?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly lang: Language;
}

// Confirmation before acting on a batch of accounts: names the first few, focuses Cancel and
// keeps the confirm button disabled for a moment.
export const ConfirmDialog = ({ title, users, notes, confirmLabel, danger = false, onConfirm, onCancel, lang }: ConfirmDialogProps) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [armed, setArmed] = useState(false);
  // Cancel gets the focus: pressing Enter by habit should not go ahead.
  useFocusTrap(sheetRef, true, () => cancelRef.current);

  useEffect(() => {
    const timer = setTimeout(() => setArmed(true), ARM_DELAY_MS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const shown = users.slice(0, PREVIEW_COUNT);

  const dialog = (
    <div
      className="sheet-backdrop"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target !== e.currentTarget) {
          return;
        }
        // Keep focus inside the dialog. Ignored at first: the second click of a double
        // click on the button that opened it lands on the backdrop.
        e.preventDefault();
        if (armed) {
          onCancel();
        }
      }}
    >
      <div
        ref={sheetRef}
        className="sheet confirm-sheet"
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="iu-confirm-title"
        aria-describedby="iu-confirm-body"
      >
        <header className="sheet-head">
          <h2 id="iu-confirm-title">{title}</h2>
        </header>
        <div className="sheet-body" id="iu-confirm-body">
          <ul className="confirm-list">
            {shown.map(user => (
              <li key={user.id} translate={false}>{user.username}</li>
            ))}
            {users.length > shown.length && <li className="confirm-more">{t(lang, "confirmMore", users.length - shown.length)}</li>}
          </ul>
          {notes.filter(Boolean).map(note => (
            <p key={note} className="sheet-hint">{note}</p>
          ))}
        </div>
        <footer className="sheet-foot">
          <button ref={cancelRef} type="button" className="ws-btn ws-btn-ghost" onClick={onCancel}>
            {t(lang, "cancel")}
          </button>
          <button type="button" className={danger ? "ws-btn ws-btn-danger" : "ws-btn ws-btn-primary"} disabled={!armed} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );

  return createPortal(dialog, document.getElementById("main") ?? document.body);
};

export const ConfirmUnfollow = ({ users, timings, onConfirm, onCancel, lang }: ConfirmUnfollowProps) => {
  const count = users.length;
  const estimate = estimateQueueMs(count, timings);
  return (
    <ConfirmDialog
      title={count === 1 ? t(lang, "unfollowConfirmInlineOne") : t(lang, "unfollowConfirmInline", count)}
      users={users}
      notes={[
        ...(estimate > 0 ? [t(lang, "confirmDuration", formatDuration(estimate, lang))] : []),
        t(lang, "confirmUndo"),
      ]}
      confirmLabel={count === 1 ? t(lang, "confirmUnfollowOne") : t(lang, "confirmUnfollowCount", count)}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
      lang={lang}
    />
  );
};
