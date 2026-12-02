// "recent" and "oldest" rely on UserNode.follow_rank, the position in the following
// list as Instagram returned it (requested in date-followed order, newest first).
export type ResultsSort = 'alphabetical' | 'recent' | 'oldest';
