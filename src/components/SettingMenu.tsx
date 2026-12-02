import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Timings } from "../model/timings";
import { UserNode } from "../model/user";
import { WhitelistManager } from "./WhitelistManager";
import { DEFAULT_USERS_PER_SEARCH_CYCLE } from "../constants/constants";
import { Language, t } from "../utils/i18n";
import { ThemePreference } from "../utils/theme";
import { SegmentedControl } from "./SegmentedControl";
import { TagStore } from "../model/tags";
import { exportBackup, mergeBackup } from "../utils/backup";
import { saveCancelWhitelist } from "../utils/cancel-requests";
import { useFocusTrap } from "../utils/a11y";
import { ConnectionCheck } from "./ConnectionCheck";

interface SettingMenuProps {
  setSettingState: (state: boolean) => void;
  currentTimings: Timings;
  setTimings: (timings: Timings) => void;
  whitelistedUsers: readonly UserNode[];
  onWhitelistUpdate: (users: readonly UserNode[]) => void;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  themePreference: ThemePreference;
  onThemeChange: (preference: ThemePreference) => void;
  tagStore: TagStore;
  onTagStoreChange: (store: TagStore) => void;
}

// Timings are stored in milliseconds but edited in seconds, which reads better (300 s, not 300000).
const toSeconds = (ms: number): number => Math.round(ms / 100) / 10;
const toMs = (seconds: number): number => Math.round(seconds * 1000);

interface NumberFieldProps {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly onChange: (value: number) => void;
}

const NumberField = ({ id, label, unit, value, min, max, step, onChange }: NumberFieldProps) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    <span className="field-control">
      <input
        className="ws-input"
        type="number"
        id={id}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(Math.max(0, Number(e.currentTarget.value)))}
      />
      <span className="field-unit">{unit}</span>
    </span>
  </div>
);

export const SettingMenu = ({
  setSettingState,
  currentTimings,
  setTimings,
  whitelistedUsers,
  onWhitelistUpdate,
  lang,
  onLanguageChange,
  themePreference,
  onThemeChange,
  tagStore,
  onTagStoreChange,
}: SettingMenuProps) => {
  const backupInputRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef);
  const [backupMessage, setBackupMessage] = useState<{ error: boolean; text: string } | null>(null);

  const handleBackupFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const merged = mergeBackup(String(reader.result), whitelistedUsers, tagStore);
        onWhitelistUpdate(merged.whitelist);
        onTagStoreChange(merged.tags);
        saveCancelWhitelist(merged.cancelWhitelist);
        const imported = t(lang, "backupImported", merged.addedAccounts, merged.tagCount);
        setBackupMessage({
          error: false,
          text: merged.addedCancelAccounts > 0 ? `${imported} ${t(lang, "backupImportedCancel", merged.addedCancelAccounts)}` : imported,
        });
      } catch (error) {
        setBackupMessage({ error: true, text: t(lang, "backupInvalid") });
      }
    };
    reader.readAsText(file);
  };
  const [timeBetweenSearchCycles, setTimeBetweenSearchCycles] = useState(toSeconds(currentTimings.timeBetweenSearchCycles));
  const [timeToWaitAfterFiveSearchCycles, setTimeToWaitAfterFiveSearchCycles] = useState(toSeconds(currentTimings.timeToWaitAfterFiveSearchCycles));
  const [timeBetweenUnfollows, setTimeBetweenUnfollows] = useState(toSeconds(currentTimings.timeBetweenUnfollows));
  const [timeToWaitAfterFiveUnfollows, setTimeToWaitAfterFiveUnfollows] = useState(toSeconds(currentTimings.timeToWaitAfterFiveUnfollows));
  const [usersPerSearchCycle, setUsersPerSearchCycle] = useState(currentTimings.usersPerSearchCycle ?? DEFAULT_USERS_PER_SEARCH_CYCLE);

  const close = () => setSettingState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTimings({
      timeBetweenSearchCycles: toMs(timeBetweenSearchCycles),
      timeToWaitAfterFiveSearchCycles: toMs(timeToWaitAfterFiveSearchCycles),
      timeBetweenUnfollows: toMs(timeBetweenUnfollows),
      timeToWaitAfterFiveUnfollows: toMs(timeToWaitAfterFiveUnfollows),
      usersPerSearchCycle,
    });
    close();
  };

  // Rendered into the app root: the header uses backdrop-filter, which would otherwise confine
  // this fixed-position overlay to the header box.
  const sheet = (
    <div
      className="sheet-backdrop"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          close();
        }
      }}
    >
      <div ref={sheetRef} className="sheet" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="iu-settings-title">
      <form className="sheet-form" onSubmit={handleSave}>
        <header className="sheet-head">
          <h2 id="iu-settings-title">{t(lang, "settingsTitle")}</h2>
          <button type="button" className="sheet-close" aria-label={t(lang, "close")} title={t(lang, "close")} onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="sheet-body">
          <section className="sheet-section">
            <h3>{t(lang, "settingsGeneral")}</h3>
            <div className="field">
              <label htmlFor="iu-language">{t(lang, "language")}</label>
              <select
                id="iu-language"
                className="ws-input ws-select"
                value={lang}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onLanguageChange(e.currentTarget.value as Language)}
              >
                <option value="es">Español</option>
                <option value="en">English</option>
                <option value="tr">Türkçe</option>
              </select>
            </div>
            <SegmentedControl
              label={t(lang, "theme")}
              options={[
                { value: "system", label: t(lang, "themeSystem") },
                { value: "light", label: t(lang, "themeLight") },
                { value: "dark", label: t(lang, "themeDark") },
              ]}
              value={themePreference}
              onChange={onThemeChange}
            />
          </section>

          <section className="sheet-section">
            <h3>{t(lang, "settingsPacing")}</h3>
            <p className="sheet-hint">{t(lang, "settingsPacingHint")}</p>
            <NumberField
              id="iu-search-pause"
              label={t(lang, "timeBetweenSearchCycles")}
              unit={t(lang, "unitSeconds")}
              min={0.5}
              max={999}
              step={0.5}
              value={timeBetweenSearchCycles}
              onChange={setTimeBetweenSearchCycles}
            />
            <NumberField
              id="iu-search-long-pause"
              label={t(lang, "timeToWaitAfterFiveCycles")}
              unit={t(lang, "unitSeconds")}
              min={4}
              max={999}
              step={1}
              value={timeToWaitAfterFiveSearchCycles}
              onChange={setTimeToWaitAfterFiveSearchCycles}
            />
            <NumberField
              id="iu-unfollow-pause"
              label={t(lang, "timeBetweenUnfollows")}
              unit={t(lang, "unitSeconds")}
              min={1}
              max={999}
              step={0.5}
              value={timeBetweenUnfollows}
              onChange={setTimeBetweenUnfollows}
            />
            <NumberField
              id="iu-unfollow-long-pause"
              label={t(lang, "timeToWaitAfterFiveUnfollows")}
              unit={t(lang, "unitSeconds")}
              min={70}
              max={999}
              step={1}
              value={timeToWaitAfterFiveUnfollows}
              onChange={setTimeToWaitAfterFiveUnfollows}
            />
            <NumberField
              id="iu-users-per-request"
              label={t(lang, "usersPerSearchCycle")}
              unit={t(lang, "unitAccounts")}
              min={1}
              max={200}
              step={1}
              value={usersPerSearchCycle}
              onChange={setUsersPerSearchCycle}
            />
          </section>

          <section className="sheet-section">
            <WhitelistManager
              whitelistedUsers={whitelistedUsers}
              onWhitelistUpdate={onWhitelistUpdate}
              lang={lang}
            />
          </section>

          <section className="sheet-section">
            <h3>{t(lang, "backupTitle")}</h3>
            <p className="sheet-hint">{t(lang, "backupHint")}</p>
            {backupMessage && (
              <p className={backupMessage.error ? "inline-msg is-error" : "inline-msg"} role="status">{backupMessage.text}</p>
            )}
            <div className="wl-actions">
              <button type="button" className="ws-btn" onClick={() => exportBackup(whitelistedUsers, tagStore)}>
                {t(lang, "backupExport")}
              </button>
              <button type="button" className="ws-btn" onClick={() => backupInputRef.current?.click()}>
                {t(lang, "backupImport")}
              </button>
              <input ref={backupInputRef} type="file" accept=".json" onChange={handleBackupFile} style={{ display: "none" }} />
            </div>
          </section>

          <section className="sheet-section">
            <ConnectionCheck lang={lang} />
          </section>
        </div>

        <footer className="sheet-foot">
          <button className="ws-btn ws-btn-ghost" type="button" onClick={close}>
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
