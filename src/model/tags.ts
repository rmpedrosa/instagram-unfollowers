// User-defined labels for followed accounts ("Colegio", "MUN"...). An account can carry
// several. A protected tag works like the whitelist for every account that has it.
export type TagColor = "gray" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink";

export const TAG_COLORS: readonly TagColor[] = ["blue", "purple", "pink", "red", "orange", "yellow", "green", "teal", "gray"];

export interface Tag {
  readonly id: string;
  readonly name: string;
  readonly color: TagColor;
  readonly protected: boolean;
}

export interface TagStore {
  readonly tags: readonly Tag[];
  // Account id -> ids of its tags.
  readonly assignments: Readonly<Record<string, readonly string[]>>;
}

export const EMPTY_TAG_STORE: TagStore = { tags: [], assignments: {} };
