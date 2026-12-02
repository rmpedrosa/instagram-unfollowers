import React, { useState } from "react";
import { State } from "../model/state";
import { assertUnreachable, copyListToClipboard, exportToCSV, exportToJSON, getUsersForDisplay, DisplayContext } from "../utils/utils";
import { DropdownMenu } from "./DropdownMenu";
import { ThemePreference } from "../utils/theme";
import { TagStore } from "../model/tags";
import { tagNamesOf } from "../utils/tags";
import { SettingMenu } from "./SettingMenu";
import { SettingIcon } from "./icons/SettingIcon";
import { Timings } from "../model/timings";
import { Logo } from "./icons/Logo";
import { CopyIcon, FileCodeIcon, TableIcon } from "./icons/ActionIcons";
import { UserNode } from "../model/user";
import { Language, t } from "../utils/i18n";

interface ToolBarProps {
  isActiveProcess: boolean;
  state: State;
  setState: (state: State) => void;
  notify: (text: string) => void;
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
  displayContext: DisplayContext;
}

export const Toolbar = ({
  isActiveProcess,
  state,
  setState,
  notify,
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
  displayContext,
}: ToolBarProps) => {
  const tagNames = (userId: string) => tagNamesOf(tagStore, userId);

  const [settingMenu, setSettingMenu] = useState(false);

  // Pending Requests renders its own header (same as upstream).
  if (state.status === "cancelling") {
    return null;
  }

  // Exports cover exactly what the list shows: current tab, filters and search.
  const displayedUsers = (): readonly UserNode[] =>
    state.status === "scanning"
      ? getUsersForDisplay(state.results, state.whitelistedResults, state.currentTab, state.searchTerm, state.filter, displayContext)
      : [];

  return (
    <header className="app-header">
      {state.status === "scanning" && state.isScanningActive && state.results.length === 0 && (
        <div className="scan-warning-banner" role="status">
          <span>{t(lang, "scanNoticeBanner")}</span>
        </div>
      )}
      {isActiveProcess && (
        <div
          className="progressbar"
          style={{ '--progress-width': `${state.status !== 'initial' ? state.percentage : 0}%` } as React.CSSProperties}
        />
      )}
      <div className="app-header-content">
        <div
          className="logo"
          onClick={() => {
            if (isActiveProcess) {
              // Avoid resetting state while active process.
              return;
            }
            switch (state.status) {
              case "initial":
                if (confirm(t(lang, "goBackConfirm"))) {
                  location.reload();
                }
                break;

              case "scanning":
              case "unfollowing":
                setState({
                  status: "initial",
                });
            }
          }}
        >
          <Logo />
          <div className="logo-text">
            <span>Instagram</span>
            <span>Unfollowers</span>
          </div>
        </div>
        {state.status !== "initial" && (
          <div className="toolbar-search">
            <input
              type="search"
              className="search-bar"
              autoComplete="off"
              spellcheck={false}
              aria-label={t(lang, "searchPlaceholder")}
              placeholder={t(lang, "searchPlaceholder")}
              value={state.searchTerm}
              onChange={e => {
                switch (state.status) {
                  case "scanning":
                    return setState({
                      ...state,
                      searchTerm: e.currentTarget.value,
                      // Search results may fit on fewer pages than the one being viewed.
                      page: 1,
                    });
                  case "unfollowing":
                    return setState({
                      ...state,
                      searchTerm: e.currentTarget.value,
                    });
                  default:
                    assertUnreachable(state);
                }
              }}
            />
          </div>
        )}
        <div className="toolbar-actions">
          {state.status !== "initial" && (
          <DropdownMenu
            label={t(lang, "exportMenu")}
            align="right"
            disabled={state.status !== "scanning"}
            items={[
              {
                label: t(lang, "copyList"),
                icon: <CopyIcon />,
                onSelect: () => {
                  if (state.status === "scanning") {
                    void copyListToClipboard(displayedUsers(), () => notify(t(lang, "copiedToClipboard")));
                  }
                },
              },
              {
                label: t(lang, "exportJson"),
                icon: <FileCodeIcon />,
                onSelect: () => {
                  if (state.status === "scanning") {
                    exportToJSON(displayedUsers(), tagNames);
                  }
                },
              },
              {
                label: t(lang, "exportCsv"),
                icon: <TableIcon />,
                onSelect: () => {
                  if (state.status === "scanning") {
                    exportToCSV(displayedUsers(), tagNames);
                  }
                },
              },
            ]}
          />
          )}
          <button
            className="icon-button"
            type="button"
            title={t(lang, "settings")}
            aria-label={t(lang, "settings")}
            onClick={() => { setSettingMenu(true); }}
          >
            <SettingIcon />
          </button>
        </div>
      </div>
      {settingMenu && (
        <SettingMenu
          setSettingState={setSettingMenu}
          currentTimings={currentTimings}
          setTimings={setTimings}
          whitelistedUsers={whitelistedUsers}
          onWhitelistUpdate={onWhitelistUpdate}
          lang={lang}
          onLanguageChange={onLanguageChange}
          themePreference={themePreference}
          onThemeChange={onThemeChange}
          tagStore={tagStore}
          onTagStoreChange={onTagStoreChange}
        />
      )}

    </header>
  );
};
