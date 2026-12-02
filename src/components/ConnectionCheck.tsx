import React, { useState } from "react";
import { Language, t, TranslationKey } from "../utils/i18n";
import { CHECK_ORDER, CheckId, CheckResult, CheckStatus, connectionReport, runConnectionCheck } from "../utils/connection-check";
import { isLocalPreview, previewParam } from "../utils/preview-mode";

const preview: typeof import("../utils/preview") | null = __PREVIEW__ ? require("../utils/preview") : null;

const CHECK_LABELS: Record<CheckId, TranslationKey> = {
  session: "checkSession",
  followers: "checkFollowers",
  following: "checkFollowing",
  besties: "checkBesties",
  bloksVersion: "checkBloksVersion",
  hiddenStory: "checkHiddenStory",
};

const STATUS_LABELS: Record<CheckStatus, TranslationKey> = {
  pending: "checkStatusPending",
  running: "checkStatusRunning",
  ok: "checkStatusOk",
  skipped: "checkStatusSkipped",
  limited: "checkStatusLimited",
  changed: "checkStatusChanged",
  incomplete: "checkStatusIncomplete",
  network: "checkStatusNetwork",
  session: "checkStatusSession",
};

// Settings section: runs the read-only connection check and lists one line per piece.
export const ConnectionCheck = ({ lang }: { readonly lang: Language }) => {
  const [results, setResults] = useState<Partial<Record<CheckId, CheckResult>>>({});
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const start = async () => {
    setRunning(true);
    setCopied(false);
    setResults({});
    const onResult = (result: CheckResult) => setResults(current => ({ ...current, [result.id]: result }));
    try {
      if (isLocalPreview && preview) {
        await preview.runPreviewConnectionCheck(onResult, previewParam("check") === "mixed");
      } else {
        await runConnectionCheck(onResult);
      }
    } finally {
      setRunning(false);
    }
  };

  const done = CHECK_ORDER.map(id => results[id]).filter((r): r is CheckResult => r !== undefined && r.status !== "running");
  const finished = !running && done.length === CHECK_ORDER.length;
  const anyLimited = done.some(r => r.status === "limited");
  const anyChanged = done.some(r => r.status === "changed");
  const anyIncomplete = done.some(r => r.status === "incomplete");

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(connectionReport(done));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <h3>{t(lang, "checkTitle")}</h3>
      <p className="sheet-hint">{t(lang, "checkHint")}</p>
      {Object.keys(results).length > 0 && (
        <ul className="check-list" aria-live="polite">
          {CHECK_ORDER.map(id => {
            const result = results[id];
            const status: CheckStatus = result?.status ?? "pending";
            return (
              <li key={id} className={`check-row is-${status}`}>
                <span className="check-name">{t(lang, CHECK_LABELS[id])}</span>
                <span className={`tag check-status is-${status}`}>{t(lang, STATUS_LABELS[status])}</span>
                {/* Technical detail (English, as in the copied report) only where something failed. */}
                {result?.detail && status !== "ok" && status !== "skipped" && status !== "running" && (
                  <span className="check-detail" lang="en">{result.detail}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {finished && (
        <p className={anyLimited || anyChanged || anyIncomplete ? "inline-msg is-error" : "inline-msg"} role="status">
          {[
            anyLimited && t(lang, "checkSummaryLimited"),
            anyChanged && t(lang, "checkSummaryChanged"),
            anyIncomplete && t(lang, "checkSummaryIncomplete"),
          ].filter(Boolean).join(" ") || t(lang, "checkSummaryOk")}
        </p>
      )}
      <div className="wl-actions">
        <button type="button" className="ws-btn" disabled={running} onClick={() => { void start(); }}>
          {running ? t(lang, "checkRunning") : t(lang, "checkButton")}
        </button>
        {finished && (
          <button type="button" className="ws-btn ws-btn-ghost" onClick={() => { void copyReport(); }}>
            {copied ? t(lang, "checkCopied") : t(lang, "checkCopyReport")}
          </button>
        )}
      </div>
    </>
  );
};
