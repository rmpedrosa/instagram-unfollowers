// "all" ignores the attribute, "only" keeps accounts that have it, "exclude" hides them.
export type FilterMode = 'all' | 'only' | 'exclude';

export type RelationshipFilter = 'non_followers' | 'followers' | 'all';

// With several tags selected: 'any' keeps accounts with at least one, 'all' with every one.
export type TagMatch = 'any' | 'all';

export interface ScanningFilter {
  readonly relationship: RelationshipFilter;
  // Whether you follow the account. Accounts you don't follow only exist in scans that
  // also kept your followers.
  readonly following: FilterMode;
  readonly verified: FilterMode;
  readonly privateAccounts: FilterMode;
  readonly noPicture: FilterMode;
  readonly closeFriends: FilterMode;
  readonly hiddenStory: FilterMode;
  readonly tagIds: readonly string[];
  readonly tagMatch: TagMatch;
  // Also show accounts without any tag (on its own: only those).
  readonly untagged: boolean;
}

export const DEFAULT_SCANNING_FILTER: ScanningFilter = {
  relationship: 'non_followers',
  following: 'only',
  verified: 'all',
  privateAccounts: 'all',
  noPicture: 'all',
  closeFriends: 'all',
  hiddenStory: 'all',
  tagIds: [],
  tagMatch: 'any',
  untagged: false,
};
