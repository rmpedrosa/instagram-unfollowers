import React, { useEffect, useState } from 'react';
import { Language, t } from '../utils/i18n';
import { CachedScan, getBlockedUntil } from '../utils/whitelist-manager';
import { CancelRequest } from '../model/cancel-request';
import { PendingRequestsDropzone } from './PendingRequestsDropzone';

interface NotSearchingProps {
  onScan?: () => void;
  lang: Language;
  cachedScan?: CachedScan | null;
  onLoadCached?: () => void;
  onLoadRequests?: (requests: readonly CancelRequest[]) => void;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// "5 min ago", "3 h ago", "2 days ago": enough to judge whether a saved scan is still useful.
const formatAge = (lang: Language, timestamp: number, now: number): string => {
  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < HOUR) {
    return t(lang, "ageMinutes", Math.max(1, Math.round(elapsed / MINUTE)));
  }
  if (elapsed < DAY) {
    return t(lang, "ageHours", Math.round(elapsed / HOUR));
  }
  const days = Math.round(elapsed / DAY);
  return days === 1 ? t(lang, "ageOneDay") : t(lang, "ageDays", days);
};

const formatDate = (lang: Language, timestamp: number): string =>
  new Date(timestamp).toLocaleString(lang === "es" ? "es-ES" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export const NotSearching = ({ onScan, lang, cachedScan, onLoadCached, onLoadRequests }: NotSearchingProps) => {
  // Re-render every 30 s so the cooldown and the age of the saved scan stay current.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  const blockedUntil = getBlockedUntil();
  const blockedMinutes = blockedUntil > now ? Math.ceil((blockedUntil - now) / MINUTE) : 0;
  const hasCache = Boolean(cachedScan && cachedScan.results.length > 0 && onLoadCached);

  return (
    <section className="launch">
      <div className="launch-body">
        <h1 className="launch-title">{t(lang, "launchTitle")}</h1>
        <p className="launch-lead">{t(lang, "launchDescription")}</p>

        {blockedMinutes > 0 && (
          <p className="launch-alert" role="status">
            {t(lang, "launchCooldown", blockedMinutes)}
          </p>
        )}

        <button
          type="button"
          className="ws-btn ws-btn-primary launch-scan"
          onClick={onScan}
          disabled={blockedMinutes > 0}
        >
          {t(lang, "runScan")}
        </button>

        {hasCache && cachedScan && (
          <div className="cache-card">
            <div className="cache-info">
              <strong>{t(lang, "savedScan")}</strong>
              <span>
                {formatDate(lang, cachedScan.timestamp)} · {formatAge(lang, cachedScan.timestamp, now)} ·{" "}
                {t(lang, "savedScanAccounts", cachedScan.results.length)}
              </span>
              <span className={cachedScan.complete ? "cache-state" : "cache-state is-partial"}>
                {cachedScan.complete ? t(lang, "savedScanComplete") : t(lang, "savedScanPartial")}
              </span>
            </div>
            <button type="button" className="ws-btn" onClick={onLoadCached}>
              {t(lang, "loadSavedScan")}
            </button>
          </div>
        )}

        {onLoadRequests && <PendingRequestsDropzone lang={lang} onLoadRequests={onLoadRequests} />}

        <ul className="launch-notes">
          <li>{t(lang, "launchNoteReadOnly")}</li>
          <li>{t(lang, "launchNoteDuration")}</li>
          <li>{t(lang, "launchNoteLocal")}</li>
        </ul>
      </div>
    </section>
  );
};
