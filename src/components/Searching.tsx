import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { assertUnreachable, DisplayContext, getMaxPage, getUsersForDisplay, isProtectedByTag, isSameAccount, isWithoutProfilePicture, sortUsers } from "../utils/utils";
import { UNFOLLOWERS_PER_PAGE } from "../constants/constants";
import { State } from "../model/state";
import { UserNode } from "../model/user";
import { saveWhitelist } from "../utils/whitelist-manager";
import { Language, t, TranslationKey } from "../utils/i18n";
import { DEFAULT_SCANNING_FILTER, FilterMode, RelationshipFilter, ScanningFilter } from "../model/scanning-filter";
import { ScanningTab } from "../model/scanning-tab";
import { ResultsSort } from "../model/results-sort";
import { SegmentedControl, SegmentedOption } from "./SegmentedControl";
import { DropdownMenu } from "./DropdownMenu";
import { StarIcon } from "./icons/StarIcon";
import {
  ClearIcon,
  CloseFriendsIcon,
  CloseFriendsRemoveIcon,
  EyeIcon,
  EyeOffIcon,
  ListIcon,
  LockIcon,
  NoPhotoIcon,
  PageIcon,
  TagIcon,
  UserMinusIcon,
  VerifiedIcon,
} from "./icons/ActionIcons";
import { TagStore } from "../model/tags";
import { countTagUses, createTag, setTagOnUsers, tagIdsOf } from "../utils/tags";
import { Popover } from "./Popover";
import { TagChip, TagDot, TagPicker, TagState } from "./TagPicker";
import { TagManager } from "./TagManager";
import { ConfirmDialog, ConfirmUnfollow } from "./ConfirmUnfollow";
import { Timings } from "../model/timings";
import { AudienceList } from "../utils/audience";

const AVATAR_PREVIEW_SIZE = 200;
const AVATAR_PREVIEW_GAP = 8;

export interface SearchingProps {
  state: State;
  setState: (state: State | ((prevState: State) => State)) => void;
  scanningPaused: boolean;
  pauseScan: () => void;
  handleScanFilter: (change: Partial<ScanningFilter>) => void;
  handleSortChange: (sort: ResultsSort) => void;
  toggleUser: (checked: boolean, user: UserNode) => void;
  notify: (text: string) => void;
  onRetryScan: () => void;
  onAudienceChange: (list: AudienceList, on: boolean, users: readonly UserNode[]) => void;
  audienceBusy: boolean;
  timings: Timings;
  tagStore: TagStore;
  onTagStoreChange: (store: TagStore) => void;
  displayContext: DisplayContext;
  lang: Language;
}

// Every account of a tab, ignoring filters and search: the "of N" in the list header.
const UNFILTERED: ScanningFilter = {
  relationship: "all",
  following: "all",
  verified: "all",
  privateAccounts: "all",
  noPicture: "all",
  closeFriends: "all",
  hiddenStory: "all",
  tagIds: [],
  tagMatch: "any",
  untagged: false,
};

const isDefaultFilter = (filter: ScanningFilter): boolean =>
  filter.relationship === DEFAULT_SCANNING_FILTER.relationship &&
  (filter.following ?? "only") === DEFAULT_SCANNING_FILTER.following &&
  filter.verified === DEFAULT_SCANNING_FILTER.verified &&
  filter.privateAccounts === DEFAULT_SCANNING_FILTER.privateAccounts &&
  filter.noPicture === DEFAULT_SCANNING_FILTER.noPicture &&
  filter.closeFriends === DEFAULT_SCANNING_FILTER.closeFriends &&
  (filter.hiddenStory ?? "all") === DEFAULT_SCANNING_FILTER.hiddenStory &&
  filter.tagIds.length === 0 &&
  !filter.untagged;

export const Searching = ({
  state,
  setState,
  scanningPaused,
  pauseScan,
  handleScanFilter,
  handleSortChange,
  toggleUser,
  notify,
  onRetryScan,
  onAudienceChange,
  audienceBusy,
  timings,
  tagStore,
  onTagStoreChange,
  displayContext,
  lang,
}: SearchingProps) => {
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  // Enlarged photo shown while the pointer is over an avatar (mouse only).
  const [avatarPreview, setAvatarPreview] = useState<{ url: string; top: number; left: number } | null>(null);
  // The unfollow button opens a confirmation dialog before the queue starts.
  const [confirmingUnfollow, setConfirmingUnfollow] = useState(false);
  // On narrow screens the filters fold into a toggle so the list is reachable without scrolling.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Close friends / hidden story change waiting for confirmation.
  const [audienceConfirm, setAudienceConfirm] = useState<{
    readonly list: AudienceList;
    readonly on: boolean;
    readonly users: readonly UserNode[];
  } | null>(null);
  const selectedCount = state.status === "scanning" ? state.selectedResults.length : 0;
  useEffect(() => {
    if (selectedCount === 0) {
      setConfirmingUnfollow(false);
    }
  }, [selectedCount]);

  // Filtering and sorting walk every scanned account, so they run only when one of their
  // inputs changes, not on every selection click or keystroke elsewhere.
  const scan = state.status === "scanning" ? state : undefined;
  const lists = useMemo(() => {
    if (!scan) {
      return undefined;
    }
    const displayFor = (tab: ScanningTab, filter: ScanningFilter, searchTerm: string) =>
      getUsersForDisplay(scan.results, scan.whitelistedResults, tab, searchTerm, filter, displayContext);
    const shown = sortUsers(displayFor(scan.currentTab, scan.filter, scan.searchTerm), scan.sort ?? "alphabetical");
    const otherTab: ScanningTab = scan.currentTab === "non_whitelisted" ? "whitelisted" : "non_whitelisted";
    return {
      shown,
      otherTabCount: displayFor(otherTab, scan.filter, scan.searchTerm).length,
      tabTotal: displayFor(scan.currentTab, UNFILTERED, "").length,
    };
  }, [scan?.results, scan?.whitelistedResults, scan?.currentTab, scan?.searchTerm, scan?.filter, scan?.sort, displayContext]);

  if (state.status !== "scanning" || !lists) {
    return null;
  }

  const usersForDisplay = lists.shown;
  const tabCounts: Record<ScanningTab, number> = {
    non_whitelisted: state.currentTab === "non_whitelisted" ? usersForDisplay.length : lists.otherTabCount,
    whitelisted: state.currentTab === "whitelisted" ? usersForDisplay.length : lists.otherTabCount,
  };
  const tabTotal = lists.tabTotal;

  const sort: ResultsSort = state.sort ?? "alphabetical";
  const showLetterHeadings = sort === "alphabetical";
  const maxPage = getMaxPage(usersForDisplay);
  const pageStart = UNFOLLOWERS_PER_PAGE * (state.page - 1);
  const pageUsers = usersForDisplay.slice(pageStart, pageStart + UNFOLLOWERS_PER_PAGE);
  const selectedIds = new Set(state.selectedResults.map(user => user.id));
  const pageFullySelected = pageUsers.length > 0 && pageUsers.every(user => selectedIds.has(user.id));
  const selectionLocked = Boolean(state.isScanningActive);

  const verifiedOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "only", label: t(lang, "verifiedOnly") },
    { value: "exclude", label: t(lang, "notVerified") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const privacyOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "exclude", label: t(lang, "publicAccount") },
    { value: "only", label: t(lang, "privateAccount") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const pictureOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "exclude", label: t(lang, "withPicture") },
    { value: "only", label: t(lang, "withoutPicture") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const followingOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "only", label: t(lang, "closeFriendsYes") },
    { value: "exclude", label: t(lang, "closeFriendsNo") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  const relationshipOptions: readonly SegmentedOption<RelationshipFilter>[] = [
    { value: "non_followers", label: t(lang, "nonFollowers") },
    { value: "followers", label: t(lang, "followers") },
    { value: "all", label: t(lang, "filterAll") },
  ];
  // Close Friends are only known for scans made since that list is fetched.
  const closeFriendsKnown = state.results.some(user => user.is_bestie !== undefined);
  const hiddenStoryKnown = state.results.some(user => user.is_story_hidden !== undefined);
  const closeFriendsOptions: readonly SegmentedOption<FilterMode>[] = [
    { value: "only", label: t(lang, "closeFriendsYes") },
    { value: "exclude", label: t(lang, "closeFriendsNo") },
    { value: "all", label: t(lang, "filterAll") },
  ];

  const resultIds = new Set(state.results.map(user => user.id));
  const tagCounts = countTagUses(tagStore, resultIds);
  const tagsById = new Map(tagStore.tags.map(tag => [tag.id, tag]));

  // For the tag picker: whether all, some or none of these accounts have the tag.
  const tagStateFor = (users: readonly UserNode[]) => (tagId: string): TagState => {
    const withTag = users.filter(user => tagIdsOf(tagStore, user.id).includes(tagId)).length;
    return withTag === 0 ? "none" : withTag === users.length ? "all" : "some";
  };
  const setTagFor = (users: readonly UserNode[]) => (tagId: string, add: boolean) =>
    onTagStoreChange(setTagOnUsers(tagStore, users.map(user => user.id), tagId, add));
  const createTagFor = (users: readonly UserNode[]) => (name: string) => {
    const { store, tag } = createTag(tagStore, name);
    onTagStoreChange(setTagOnUsers(store, users.map(user => user.id), tag.id, true));
  };

  const toggleTagFilter = (tagId: string) => {
    const tagIds = state.filter.tagIds.includes(tagId)
      ? state.filter.tagIds.filter(id => id !== tagId)
      : [...state.filter.tagIds, tagId];
    handleScanFilter({ tagIds });
  };

  // Accounts on the whitelist itself (not only through a protected tag).
  const whitelistIds = new Set(state.whitelistedResults.map(user => user.id));
  const whitelistUsernames = new Set(state.whitelistedResults.map(user => user.username.trim().toLowerCase()));
  const isOnWhitelist = (user: UserNode) => whitelistIds.has(user.id) || whitelistUsernames.has(user.username.trim().toLowerCase());
  const protectingTagName = (user: UserNode): string | undefined =>
    tagIdsOf(tagStore, user.id)
      .map(id => tagsById.get(id))
      .find(tag => tag && tag.protected)?.name;

  const sortOptions: readonly SegmentedOption<ResultsSort>[] = [
    { value: "alphabetical", label: t(lang, "sortAlphabetical") },
    { value: "recent", label: t(lang, "sortRecent") },
    { value: "oldest", label: t(lang, "sortOldest") },
  ];

  const addToSelection = (users: readonly UserNode[]) => {
    const toAdd = users.filter(user => !selectedIds.has(user.id));
    setState({ ...state, selectedResults: [...state.selectedResults, ...toAdd] });
  };

  const removeFromSelection = (users: readonly UserNode[]) => {
    const ids = new Set(users.map(user => user.id));
    setState({ ...state, selectedResults: state.selectedResults.filter(user => !ids.has(user.id)) });
  };

  const updateWhitelist = (whitelistedResults: readonly UserNode[], selectedResults: readonly UserNode[]) => {
    saveWhitelist(whitelistedResults);
    setState({ ...state, whitelistedResults, selectedResults });
  };

  const toggleWhitelist = (user: UserNode) => {
    // Whatever moves to the other tab leaves the selection, so it cannot be unfollowed unseen.
    const selectedResults = state.selectedResults.filter(selected => selected.id !== user.id);
    switch (state.currentTab) {
      case "non_whitelisted":
        // A second click before the list re-renders must not add the account twice.
        updateWhitelist(
          state.whitelistedResults.some(entry => entry.id === user.id) ? state.whitelistedResults : [...state.whitelistedResults, user],
          selectedResults,
        );
        break;
      case "whitelisted":
        updateWhitelist(state.whitelistedResults.filter(entry => !isSameAccount(entry, user)), selectedResults);
        break;
      default:
        assertUnreachable(state.currentTab);
    }
  };

  const moveSelectionToOtherList = () => {
    switch (state.currentTab) {
      case "non_whitelisted": {
        const existingIds = new Set(state.whitelistedResults.map(user => user.id));
        const usersToAdd = state.selectedResults.filter(user => !existingIds.has(user.id));
        updateWhitelist([...state.whitelistedResults, ...usersToAdd], []);
        notify(t(lang, "addedToWhitelistCount", usersToAdd.length));
        break;
      }
      case "whitelisted":
        updateWhitelist(
          state.whitelistedResults.filter(entry => !state.selectedResults.some(selected => isSameAccount(entry, selected))),
          [],
        );
        notify(t(lang, "removedFromWhitelistCount", state.selectedResults.length));
        break;
      default:
        assertUnreachable(state.currentTab);
    }
  };

  const startUnfollow = () => {
    setState(prevState => {
      if (prevState.status !== "scanning" || prevState.selectedResults.length === 0) {
        return prevState;
      }
      // Last safety net: whitelisted or tag-protected accounts never enter the queue.
      const queue = prevState.selectedResults.filter(
        (user: UserNode) => user.followed_by_viewer !== false && !isOnWhitelist(user) && !isProtectedByTag(user.id, displayContext),
      );
      if (queue.length === 0) {
        return prevState;
      }
      const newState: State = {
        ...prevState,
        selectedResults: queue,
        status: "unfollowing",
        percentage: 0,
        unfollowLog: [],
        filter: {
          showSucceeded: true,
          showFailed: true,
        },
      };
      return newState;
    });
  };

  // Only the accounts the change would actually affect, with the flags as they are now (the
  // selection keeps the objects from when the accounts were selected).
  const askAudienceChange = (list: AudienceList, on: boolean) => {
    const latest = new Map(state.results.map(user => [user.id, user]));
    const users = state.selectedResults
      .map(user => latest.get(user.id) ?? user)
      .filter(user => ((list === "besties" ? user.is_bestie : user.is_story_hidden) === true) !== on);
    if (users.length === 0) {
      notify(t(lang, "audienceNothingToDo"));
      return;
    }
    setAudienceConfirm({ list, on, users });
  };

  // Followers you don't follow can be selected (for tags or close friends) but not unfollowed.
  const unfollowable = state.selectedResults.filter(user => user.followed_by_viewer !== false);

  const unfollowBlockedReason = state.isScanningActive
    ? t(lang, "scanInProgressWait")
    : state.scanIncomplete
      ? t(lang, "unfollowDisabledPartialScan")
      : state.currentTab === "whitelisted"
        ? t(lang, "protectedCannotUnfollow")
        : undefined;

  const goToPage = (page: number) => {
    if (page >= 1 && page <= maxPage) {
      setState({ ...state, page });
    }
  };

  const activeFilterCount =
    (state.filter.relationship !== DEFAULT_SCANNING_FILTER.relationship ? 1 : 0) +
    ((state.filter.following ?? "only") !== DEFAULT_SCANNING_FILTER.following ? 1 : 0) +
    (state.filter.verified !== DEFAULT_SCANNING_FILTER.verified ? 1 : 0) +
    (state.filter.privateAccounts !== DEFAULT_SCANNING_FILTER.privateAccounts ? 1 : 0) +
    (state.filter.noPicture !== DEFAULT_SCANNING_FILTER.noPicture ? 1 : 0) +
    (state.filter.closeFriends !== DEFAULT_SCANNING_FILTER.closeFriends ? 1 : 0) +
    ((state.filter.hiddenStory ?? "all") !== DEFAULT_SCANNING_FILTER.hiddenStory ? 1 : 0) +
    (state.filter.tagIds.length > 0 || state.filter.untagged ? 1 : 0) +
    (sort !== "alphabetical" ? 1 : 0);

  const followed = state.results.filter(user => user.followed_by_viewer !== false);
  const nonFollowersTotal = followed.filter(user => !user.follows_viewer).length;
  const followersTotal = followed.length - nonFollowersTotal;
  const notFollowedTotal = state.results.length - followed.length;
  const closeFriendsTotal = state.results.filter(user => user.is_bestie === true).length;
  const hiddenStoryTotal = state.results.filter(user => user.is_story_hidden === true).length;

  let currentLetter = "";
  const rows = pageUsers.reduce<React.ReactNode[]>((list, user) => {
    const firstLetter = user.username.substring(0, 1).toUpperCase();
    if (showLetterHeadings && firstLetter !== currentLetter) {
      currentLetter = firstLetter;
      list.push(<div key={`letter-${firstLetter}`} className="letter-row">{firstLetter}</div>);
    }
    const isSelected = selectedIds.has(user.id);
    const isWhitelisted = state.currentTab === "whitelisted";
    // Protected only through a tag: the star cannot undo that, the tag has to change.
    const tagProtection = isWhitelisted && !isOnWhitelist(user) ? protectingTagName(user) : undefined;
    const userTags = tagIdsOf(tagStore, user.id)
      .map(id => tagsById.get(id))
      .filter((tag): tag is NonNullable<typeof tag> => tag !== undefined);
    list.push(
      <label key={user.id} className={isSelected ? "account-row is-selected" : "account-row"}>
        <input
          className="account-check"
          type="checkbox"
          disabled={selectionLocked}
          checked={isSelected}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => toggleUser(e.currentTarget.checked, user)}
        />
        <img
          className="account-avatar"
          alt=""
          src={user.profile_pic_url}
          width={44}
          height={44}
          loading="lazy"
          decoding="async"
          onMouseEnter={(e: React.MouseEvent<HTMLImageElement>) => showAvatarPreview(e.currentTarget, user)}
          onMouseLeave={() => setAvatarPreview(null)}
        />
        <span className="account-main">
          <span className="account-line">
            <a className="account-username" translate={false} target="_blank" href={`/${user.username}`} rel="noreferrer">
              {user.username}
            </a>
            {user.is_verified && (
              <span className="verified-mark" role="img" aria-label={t(lang, "verifiedBadge")} title={t(lang, "verifiedBadge")}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.1z" />
                  <path fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M7.8 12.3l2.8 2.8 5.6-5.8" />
                </svg>
              </span>
            )}
            {/* Status marks sit with the name, like the verified badge: they describe the
                account, while the right side of the row holds what can be clicked. */}
            {user.is_bestie && (
              <span className="status-icon" role="img" aria-label={t(lang, "bestieBadge")} title={t(lang, "bestieBadge")}><CloseFriendsIcon /></span>
            )}
            {user.is_story_hidden && (
              <span className="status-icon" role="img" aria-label={t(lang, "hiddenStoryBadge")} title={t(lang, "hiddenStoryBadge")}><EyeOffIcon /></span>
            )}
            {user.is_private && (
              <span className="status-icon" role="img" aria-label={t(lang, "privateBadge")} title={t(lang, "privateBadge")}><LockIcon /></span>
            )}
          </span>
          {user.full_name && <span className="account-name">{user.full_name}</span>}
        </span>
        <span className="account-tags">
          {userTags.map(tag => <TagChip key={tag.id} tag={tag} lang={lang} />)}
          {/* Accounts you don't follow are always followers: one label says it all. */}
          {user.followed_by_viewer === false
            ? <span className="tag">{t(lang, "notFollowingBadge")}</span>
            : user.follows_viewer && <span className="tag tag-follows">{t(lang, "followsYouBadge")}</span>}
        </span>
        <span className="row-actions">
          <Popover
            triggerClassName={userTags.length > 0 ? "star-btn is-on" : "star-btn"}
            title={t(lang, "tagAccountButton", user.username)}
            align="right"
            label={<TagIcon />}
          >
            {() => (
              <TagPicker
                tags={tagStore.tags}
                stateOf={tagStateFor([user])}
                onSet={setTagFor([user])}
                onCreate={createTagFor([user])}
                lang={lang}
              />
            )}
          </Popover>
          <button
            type="button"
            className={isWhitelisted ? "star-btn is-on" : "star-btn"}
            aria-pressed={isWhitelisted}
            disabled={Boolean(tagProtection)}
            title={
              tagProtection
                ? t(lang, "protectedByTag", tagProtection)
                : isWhitelisted
                  ? t(lang, "removeFromWhitelist")
                  : t(lang, "addToWhitelist")
            }
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.preventDefault();
              toggleWhitelist(user);
            }}
          >
            <StarIcon filled={isWhitelisted} />
          </button>
        </span>
      </label>,
    );
    return list;
  }, []);

  const showAvatarPreview = (avatar: HTMLImageElement, user: UserNode) => {
    if (isWithoutProfilePicture(user)) {
      return;
    }
    const rect = avatar.getBoundingClientRect();
    const size = AVATAR_PREVIEW_SIZE + AVATAR_PREVIEW_GAP;
    // Right of the avatar, or left of it when there is no room; kept inside the window vertically.
    const left = rect.right + size > window.innerWidth ? rect.left - size : rect.right + AVATAR_PREVIEW_GAP;
    const top = Math.max(AVATAR_PREVIEW_GAP, Math.min(rect.top + rect.height / 2 - AVATAR_PREVIEW_SIZE / 2, window.innerHeight - AVATAR_PREVIEW_SIZE - AVATAR_PREVIEW_GAP));
    setAvatarPreview({ url: user.profile_pic_url, top, left });
  };

  return (
    <section className="workspace-layout">
      {avatarPreview &&
        createPortal(
          <img className="avatar-preview" alt="" src={avatarPreview.url} style={{ top: avatarPreview.top, left: avatarPreview.left }} />,
          document.getElementById("main") ?? document.body,
        )}
      <aside className="app-sidebar">
        <div className="sidebar-content">
          {state.isScanningActive && (
            <div className="scan-status">
              <span>{t(lang, "scanner")}</span>
              <strong>{state.percentage}%</strong>
              <button type="button" className="ws-btn" onClick={pauseScan}>
                {scanningPaused ? t(lang, "resume") : t(lang, "pause")}
              </button>
            </div>
          )}

          <button
            type="button"
            className="ws-btn filters-toggle"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            {activeFilterCount > 0 ? t(lang, "filtersToggleActive", activeFilterCount) : t(lang, "filtersToggle")}
            <span className="menu-caret" aria-hidden="true" />
          </button>

          <div className={filtersOpen ? "side-panel is-open" : "side-panel"}>
          <div className="side-title-row">
            <p className="side-title">{t(lang, "filters")}</p>
            {!isDefaultFilter(state.filter) && (
              <button type="button" className="link-btn" onClick={() => handleScanFilter(DEFAULT_SCANNING_FILTER)}>
                {t(lang, "resetFilters")}
              </button>
            )}
          </div>
          <div className="side-stack">
            <SegmentedControl
              label={t(lang, "followingFilter")}
              options={followingOptions}
              value={state.filter.following ?? "only"}
              disabled={!state.followersIncluded}
              onChange={following =>
                handleScanFilter({
                  following,
                  // Accounts you don't follow are all followers, so "doesn't follow you" would
                  // leave the list empty.
                  ...(following === "exclude" && state.filter.relationship === "non_followers" ? { relationship: "all" as const } : {}),
                })
              }
            />
            {!state.followersIncluded && !state.isScanningActive && <p className="side-hint">{t(lang, "followingUnknown")}</p>}
            <SegmentedControl
              label={t(lang, "relationship")}
              options={relationshipOptions}
              value={state.filter.relationship}
              onChange={relationship => handleScanFilter({ relationship })}
            />
            <SegmentedControl
              label={t(lang, "verificationFilter")}
              options={verifiedOptions}
              value={state.filter.verified}
              onChange={verified => handleScanFilter({ verified })}
            />
            <SegmentedControl
              label={t(lang, "privacyFilter")}
              options={privacyOptions}
              value={state.filter.privateAccounts}
              onChange={privateAccounts => handleScanFilter({ privateAccounts })}
            />
            <SegmentedControl
              label={t(lang, "pictureFilter")}
              options={pictureOptions}
              value={state.filter.noPicture}
              onChange={noPicture => handleScanFilter({ noPicture })}
            />
            <SegmentedControl
              label={t(lang, "closeFriendsFilter")}
              options={closeFriendsOptions}
              value={state.filter.closeFriends}
              disabled={!closeFriendsKnown}
              onChange={closeFriends => handleScanFilter({ closeFriends })}
            />
            {!closeFriendsKnown && !state.isScanningActive && <p className="side-hint">{t(lang, "closeFriendsUnknown")}</p>}
            <SegmentedControl
              label={t(lang, "hiddenStoryFilter")}
              options={closeFriendsOptions}
              value={state.filter.hiddenStory ?? "all"}
              disabled={!hiddenStoryKnown}
              onChange={hiddenStory => handleScanFilter({ hiddenStory })}
            />
            {!hiddenStoryKnown && !state.isScanningActive && <p className="side-hint">{t(lang, "hiddenStoryUnknown")}</p>}
          </div>

          <div className="side-title-row side-section">
            <p className="side-title">{t(lang, "tagsSection")}</p>
            <button type="button" className="link-btn" onClick={() => setTagManagerOpen(true)}>
              {tagStore.tags.length > 0 ? t(lang, "tagsManage") : t(lang, "tagsCreateFirst")}
            </button>
          </div>
          {tagStore.tags.length === 0 ? null : (
            <div className="side-stack">
              <div className="tag-filter" role="group" aria-label={t(lang, "tagsSection")}>
                {tagStore.tags.map(tag => (
                  <button
                    key={tag.id}
                    type="button"
                    className={state.filter.tagIds.includes(tag.id) ? "tag-filter-chip is-active" : "tag-filter-chip"}
                    aria-pressed={state.filter.tagIds.includes(tag.id)}
                    onClick={() => toggleTagFilter(tag.id)}
                  >
                    <TagDot color={tag.color} />
                    {tag.name}
                    <span className="tag-filter-count">{tagCounts[tag.id] ?? 0}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className={state.filter.untagged ? "tag-filter-chip is-active" : "tag-filter-chip"}
                  aria-pressed={state.filter.untagged}
                  onClick={() => handleScanFilter({ untagged: !state.filter.untagged })}
                >
                  {t(lang, "untaggedChip")}
                </button>
              </div>
              {state.filter.tagIds.length >= 2 && (
                <SegmentedControl
                  label={t(lang, "tagMatchLabel")}
                  options={[
                    { value: "any", label: t(lang, "tagMatchAny") },
                    { value: "all", label: t(lang, "tagMatchAll") },
                  ]}
                  value={state.filter.tagMatch}
                  onChange={tagMatch => handleScanFilter({ tagMatch })}
                />
              )}
            </div>
          )}

          <div className="side-stack side-section">
            <SegmentedControl
              label={t(lang, "sortBy")}
              options={sortOptions}
              value={sort}
              onChange={handleSortChange}
            />
          </div>

          <p className="side-title side-section">{t(lang, "scanSummary")}</p>
          <dl className="scan-facts">
            <dt>{t(lang, "nonFollowers")}</dt>
            <dd>{nonFollowersTotal}</dd>
            <dt>{t(lang, "mutualsTotal")}</dt>
            <dd>{followersTotal}</dd>
            {state.followersIncluded && (
              <>
                <dt>{t(lang, "notFollowedTotal")}</dt>
                <dd>{notFollowedTotal}</dd>
              </>
            )}
            {closeFriendsKnown && (
              <>
                <dt>{t(lang, "closeFriendsFilter")}</dt>
                <dd>{closeFriendsTotal}</dd>
              </>
            )}
            {hiddenStoryKnown && (
              <>
                <dt>{t(lang, "hiddenStoryFilter")}</dt>
                <dd>{hiddenStoryTotal}</dd>
              </>
            )}
            <dt>{t(lang, "whitelist")}</dt>
            <dd>{state.whitelistedResults.length}</dd>
            <dt>{t(lang, "totalScanned")}</dt>
            <dd>{state.totalScanned ?? state.results.length}</dd>
          </dl>
          </div>
        </div>
      </aside>

      <article className="results-container">
        <h1 className="sr-only">{t(lang, "scanSummary")}</h1>
        {state.scanError ? (
          <div className="scan-error" role="alert">
            <p>
              {state.scanError === "session"
                ? t(lang, "scanFailedSession")
                : state.scanError === "followers"
                  ? t(lang, "scanFailedFollowers")
                  : state.scanError === "unexpected"
                    ? t(lang, "scanUnexpectedError")
                    : t(lang, "scanFailedFollowing")}
            </p>
            {(state.scanError === "followers" || state.scanError === "following") && state.scanErrorCause && (
              <p className="scan-error-cause">
                {t(lang, state.scanErrorCause === "limited" ? "scanCauseLimited" : state.scanErrorCause === "network" ? "scanCauseNetwork" : "scanCauseChanged")}
              </p>
            )}
            <button type="button" className="ws-btn ws-btn-primary" onClick={onRetryScan}>
              {t(lang, "retryScan")}
            </button>
          </div>
        ) : (
          state.scanIncomplete && (
            <div className="scan-warning-banner scan-incomplete-banner" role="alert">
              <span>{t(lang, "partialScanWarning")}</span>
              {!state.isScanningActive && (
                <button type="button" className="ws-btn" onClick={onRetryScan}>
                  {t(lang, "retryScan")}
                </button>
              )}
            </div>
          )
        )}

        <div className="list-head">
          <nav className="ws-tabs">
            {(["non_whitelisted", "whitelisted"] as const).map(tab => (
              <button
                key={tab}
                type="button"
                className={state.currentTab === tab ? "ws-tab is-active" : "ws-tab"}
                onClick={() => {
                  if (state.currentTab !== tab) {
                    setState({ ...state, currentTab: tab, page: 1 });
                  }
                }}
              >
                {tab === "non_whitelisted" ? t(lang, "nonWhitelistedTab") : t(lang, "whitelistedTab")}
                <span className="tab-count">{tabCounts[tab]}</span>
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
                disabled={selectionLocked || pageUsers.length === 0}
                checked={pageFullySelected}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  e.currentTarget.checked ? addToSelection(pageUsers) : removeFromSelection(pageUsers)
                }
              />
            </label>
            <DropdownMenu
              label={t(lang, "selectMenu")}
              disabled={selectionLocked || usersForDisplay.length === 0}
              items={[
                { label: t(lang, "selectThisPage"), icon: <PageIcon />, onSelect: () => addToSelection(pageUsers) },
                { label: t(lang, "selectAllShown"), icon: <ListIcon />, onSelect: () => addToSelection(usersForDisplay) },
                { label: t(lang, "selectVerifiedShown"), icon: <VerifiedIcon />, onSelect: () => addToSelection(usersForDisplay.filter(u => u.is_verified)), separated: true },
                { label: t(lang, "selectPrivateShown"), icon: <LockIcon />, onSelect: () => addToSelection(usersForDisplay.filter(u => u.is_private)) },
                { label: t(lang, "selectNoPicShown"), icon: <NoPhotoIcon />, onSelect: () => addToSelection(usersForDisplay.filter(isWithoutProfilePicture)) },
                {
                  label: t(lang, "clearSelection"),
                  icon: <ClearIcon />,
                  onSelect: () => setState({ ...state, selectedResults: [] }),
                  disabled: state.selectedResults.length === 0,
                  danger: true,
                  separated: true,
                },
              ]}
            />
            <span className="list-count">{t(lang, "shownCount", usersForDisplay.length, tabTotal)}</span>
          </div>
        </div>

        <div className="account-list">
          {rows}
          {state.isScanningActive && state.results.length === 0 && (
            <div className="list-skeleton" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map(index => (
                <div key={index} className="skeleton-row">
                  <span className="skeleton-avatar" />
                  <span className="skeleton-lines">
                    <span className="skeleton-line" />
                    <span className="skeleton-line is-short" />
                  </span>
                </div>
              ))}
            </div>
          )}
          {usersForDisplay.length === 0 && !state.isScanningActive && !state.scanError && (
            <div className="list-empty">
              <p>{tabTotal > 0 ? t(lang, "noUsersFound") : t(lang, "noUsersInTab")}</p>
              {tabTotal > 0 && (!isDefaultFilter(state.filter) || state.searchTerm !== "") && (
                <button
                  type="button"
                  className="ws-btn"
                  // Widening the view never hides a selected account, so the selection stays as is.
                  onClick={() => setState({ ...state, filter: DEFAULT_SCANNING_FILTER, searchTerm: "", page: 1 })}
                >
                  {t(lang, "clearFiltersAndSearch")}
                </button>
              )}
            </div>
          )}
        </div>

        {maxPage > 1 && (
          <nav className="pager">
            <button type="button" className="ws-btn" disabled={state.page <= 1} onClick={() => goToPage(state.page - 1)}>
              {t(lang, "previous")}
            </button>
            <span>{t(lang, "pageOf", state.page, maxPage)}</span>
            <button type="button" className="ws-btn" disabled={state.page >= maxPage} onClick={() => goToPage(state.page + 1)}>
              {t(lang, "next")}
            </button>
          </nav>
        )}

        {state.selectedResults.length > 0 && (
          <div className="action-bar" role="region" aria-label={t(lang, "selectedCount", state.selectedResults.length)}>
            <strong>
              {state.selectedResults.length === 1
                ? t(lang, "selectedCountOne")
                : t(lang, "selectedCount", state.selectedResults.length)}
            </strong>
            <Popover triggerClassName="ws-btn" label={<><TagIcon />{t(lang, "tagButton")}</>} dialogLabel={t(lang, "tagButton")}>
              {() => (
                <TagPicker
                  tags={tagStore.tags}
                  stateOf={tagStateFor(state.selectedResults)}
                  onSet={setTagFor(state.selectedResults)}
                  onCreate={createTagFor(state.selectedResults)}
                  lang={lang}
                />
              )}
            </Popover>
            <DropdownMenu
              label={t(lang, "audienceMenu")}
              icon={<CloseFriendsIcon />}
              placement="above"
              disabled={selectionLocked || audienceBusy}
              items={[
                { label: t(lang, "audienceAddBesties"), icon: <CloseFriendsIcon />, onSelect: () => askAudienceChange("besties", true) },
                { label: t(lang, "audienceRemoveBesties"), icon: <CloseFriendsRemoveIcon />, onSelect: () => askAudienceChange("besties", false) },
                { label: t(lang, "audienceHideStory"), icon: <EyeOffIcon />, onSelect: () => askAudienceChange("hidden_story", true), separated: true },
                { label: t(lang, "audienceShowStory"), icon: <EyeIcon />, onSelect: () => askAudienceChange("hidden_story", false) },
              ]}
            />
            <button type="button" className="ws-btn" onClick={moveSelectionToOtherList}>
              <StarIcon filled={state.currentTab === "non_whitelisted"} />
              {state.currentTab === "non_whitelisted" ? t(lang, "addToWhitelist") : t(lang, "removeFromWhitelist")}
            </button>
            <button type="button" className="ws-btn ws-btn-ghost" onClick={() => setState({ ...state, selectedResults: [] })}>
              {t(lang, "clearSelection")}
            </button>
            <span className="spacer" />
            {/* With only accounts you don't follow selected there is nothing to unfollow. */}
            {unfollowable.length > 0 && (
              <>
              {unfollowBlockedReason && <span className="action-note">{unfollowBlockedReason}</span>}
              <button
                type="button"
                className="ws-btn ws-btn-danger"
                disabled={Boolean(unfollowBlockedReason)}
                onClick={() => setConfirmingUnfollow(true)}
              >
                <UserMinusIcon />
                {t(lang, "unfollowCount", unfollowable.length)}
              </button>
              </>
            )}
          </div>
        )}
      </article>
      {confirmingUnfollow && (
        <ConfirmUnfollow
          users={unfollowable}
          timings={timings}
          onCancel={() => setConfirmingUnfollow(false)}
          onConfirm={() => {
            setConfirmingUnfollow(false);
            startUnfollow();
          }}
          lang={lang}
        />
      )}
      {audienceConfirm && (() => {
        const { list, on, users } = audienceConfirm;
        const kind = list === "besties" ? (on ? "BestiesAdd" : "BestiesRemove") : (on ? "Hide" : "Show");
        const one = users.length === 1;
        return (
          <ConfirmDialog
            title={one ? t(lang, `audienceConfirm${kind}One` as TranslationKey) : t(lang, `audienceConfirm${kind}` as TranslationKey, users.length)}
            users={users}
            notes={[t(lang, `audienceNote${kind}` as TranslationKey), t(lang, "audienceNoteUndo")]}
            confirmLabel={t(lang, `audienceButton${kind}` as TranslationKey)}
            onCancel={() => setAudienceConfirm(null)}
            onConfirm={() => {
              setAudienceConfirm(null);
              onAudienceChange(list, on, users);
            }}
            lang={lang}
          />
        );
      })()}
      {tagManagerOpen && (
        <TagManager
          tagStore={tagStore}
          onChange={onTagStoreChange}
          counts={tagCounts}
          onClose={() => setTagManagerOpen(false)}
          lang={lang}
        />
      )}
    </section>
  );
};
