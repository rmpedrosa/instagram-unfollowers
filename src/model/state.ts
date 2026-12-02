import { UserNode } from "./user";
import { ScanningTab } from "./scanning-tab";
import { ScanningFilter } from "./scanning-filter";
import { ResultsSort } from "./results-sort";
import { UnfollowLogEntry } from "./unfollow-log-entry";
import { UnfollowFilter } from "./unfollow-filter";
import { CancelRequest } from "./cancel-request";

type ScanningState = {
  readonly status: 'scanning';
  readonly page: number;
  readonly currentTab: ScanningTab;
  readonly searchTerm: string;
  readonly percentage: number;
  readonly results: readonly UserNode[];
  readonly whitelistedResults: readonly UserNode[];
  readonly selectedResults: readonly UserNode[];
  readonly filter: ScanningFilter;
  // Defaults to alphabetical when absent.
  readonly sort?: ResultsSort;
  readonly scanIncomplete?: boolean;
  // The results also hold the followers you don't follow back.
  readonly followersIncluded?: boolean;
  // Why the scan stopped without results; the list shows it with a retry button.
  readonly scanError?: ScanError;
  // Whether Instagram was limiting requests or answered something unexpected when the scan stopped.
  readonly scanErrorCause?: "limited" | "changed" | "network";
  readonly isScanningActive?: boolean;
  readonly totalScanned?: number;
};

type UnfollowingState = {
  readonly status: 'unfollowing';
  readonly searchTerm: string;
  readonly percentage: number;
  readonly selectedResults: readonly UserNode[];
  readonly unfollowLog: readonly UnfollowLogEntry[];
  readonly filter: UnfollowFilter;
  // Why the queue stopped early (action block / cooldown, or no csrftoken), so
  // the UI does not keep claiming a run is in progress.
  readonly aborted?: 'blocked' | 'sessionMissing';
  // Present while the queue waits between unfollows, so the UI can count down.
  // "long" is the safety pause every five accounts.
  readonly pause?: QueuePause;
  // Set when the user asks to stop; the request in flight still finishes.
  readonly stopRequested?: boolean;
  // Why the queue ended early: stopped by the user, or after several failures in a row.
  readonly stopped?: 'user' | 'failures';
};

export type ScanError = 'session' | 'followers' | 'following' | 'unexpected';

export interface QueuePause {
  readonly kind: 'short' | 'long';
  readonly startedAt: number;
  readonly until: number;
};

//TODO THIS TYPE OF MULTIPLE STATE NEEDS TO BE SEPARETED IN DIFFERENT FILES ASAP (Global state,unfollowing state, scanning state etc...)
// Pending Requests feature: holds the parsed pending requests being managed.
type CancellingState = {
  readonly status: 'cancelling';
  readonly requests: readonly CancelRequest[];
};

export type State = { readonly status: 'initial' } | ScanningState | UnfollowingState | CancellingState;
