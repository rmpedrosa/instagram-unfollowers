import { EMPTY_TAG_STORE, Tag, TAG_COLORS, TagColor, TagStore } from "../model/tags";
import { DisplayContext, getCookie } from "./utils";

export const TAG_NAME_MAX_LENGTH = 30;
const TAGS_STORAGE_KEY = "iu_tags";

// Tags belong to the Instagram account they were made on, like the scan cache.
const storageKey = (): string => `${TAGS_STORAGE_KEY}-${getCookie("ds_user_id") ?? ""}`;

const isTag = (value: any): value is Tag =>
  value !== null &&
  typeof value === "object" &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  TAG_COLORS.includes(value.color) &&
  typeof value.protected === "boolean";

// Accepts anything and returns a valid store, dropping what does not fit (used for
// storage and for imported backups).
export const sanitizeTagStore = (raw: any): TagStore => {
  if (raw === null || typeof raw !== "object" || !Array.isArray(raw.tags)) {
    return EMPTY_TAG_STORE;
  }
  const tags = (raw.tags as any[]).filter(isTag);
  const tagIds = new Set(tags.map(tag => tag.id));
  const assignments: Record<string, readonly string[]> = {};
  if (raw.assignments && typeof raw.assignments === "object") {
    for (const [userId, ids] of Object.entries(raw.assignments)) {
      if (Array.isArray(ids)) {
        const valid = Array.from(new Set((ids as any[]).filter(id => typeof id === "string" && tagIds.has(id))));
        if (valid.length > 0) {
          assignments[userId] = valid;
        }
      }
    }
  }
  return { tags, assignments };
};

export const loadTagStore = (): TagStore => {
  try {
    const stored = localStorage.getItem(storageKey());
    return stored ? sanitizeTagStore(JSON.parse(stored)) : EMPTY_TAG_STORE;
  } catch (e) {
    return EMPTY_TAG_STORE;
  }
};

export const saveTagStore = (store: TagStore): void => {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(store));
  } catch (e) {
    console.warn("Could not save tags:", e);
  }
};

export const normalizeTagName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, TAG_NAME_MAX_LENGTH);

export const findTagByName = (store: TagStore, name: string): Tag | undefined => {
  const wanted = normalizeTagName(name).toLowerCase();
  return store.tags.find(tag => tag.name.toLowerCase() === wanted);
};

const newTagId = (): string => `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

// Next colour not in use yet, so new tags are told apart without choosing.
export const suggestTagColor = (store: TagStore): TagColor =>
  TAG_COLORS.find(color => !store.tags.some(tag => tag.color === color)) ?? TAG_COLORS[store.tags.length % TAG_COLORS.length];

// Returns the existing tag when the name is already taken (ignoring case).
export const createTag = (store: TagStore, name: string, color: TagColor = suggestTagColor(store)): { store: TagStore; tag: Tag } => {
  const existing = findTagByName(store, name);
  if (existing) {
    return { store, tag: existing };
  }
  const tag: Tag = { id: newTagId(), name: normalizeTagName(name), color, protected: false };
  return { store: { ...store, tags: [...store.tags, tag] }, tag };
};

export const updateTag = (store: TagStore, tagId: string, change: Partial<Omit<Tag, "id">>): TagStore => ({
  ...store,
  tags: store.tags.map(tag =>
    tag.id === tagId ? { ...tag, ...change, ...(change.name !== undefined ? { name: normalizeTagName(change.name) || tag.name } : {}) } : tag,
  ),
});

export const deleteTag = (store: TagStore, tagId: string): TagStore => {
  const assignments: Record<string, readonly string[]> = {};
  for (const [userId, ids] of Object.entries(store.assignments)) {
    const remaining = ids.filter(id => id !== tagId);
    if (remaining.length > 0) {
      assignments[userId] = remaining;
    }
  }
  return { tags: store.tags.filter(tag => tag.id !== tagId), assignments };
};

// Adds or removes one tag on several accounts at once.
export const setTagOnUsers = (store: TagStore, userIds: readonly string[], tagId: string, add: boolean): TagStore => {
  const assignments: Record<string, readonly string[]> = { ...store.assignments };
  for (const userId of userIds) {
    const current = assignments[userId] ?? [];
    const next = add ? (current.includes(tagId) ? current : [...current, tagId]) : current.filter(id => id !== tagId);
    if (next.length > 0) {
      assignments[userId] = next;
    } else {
      delete assignments[userId];
    }
  }
  return { ...store, assignments };
};

export const tagIdsOf = (store: TagStore, userId: string): readonly string[] => store.assignments[userId] ?? [];

export const countTagUses = (store: TagStore, userIds?: ReadonlySet<string>): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const [userId, ids] of Object.entries(store.assignments)) {
    if (userIds && !userIds.has(userId)) {
      continue;
    }
    for (const id of ids) {
      counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return counts;
};

export const protectedTagIds = (store: TagStore): ReadonlySet<string> =>
  new Set(store.tags.filter(tag => tag.protected).map(tag => tag.id));

// Merges an imported store: tags are matched by name, assignments are added to.
export const mergeTagStores = (current: TagStore, incoming: TagStore): TagStore => {
  let merged = current;
  const idMap: Record<string, string> = {};
  for (const tag of incoming.tags) {
    const result = createTag(merged, tag.name, tag.color);
    merged = result.store;
    if (tag.protected && !result.tag.protected) {
      merged = updateTag(merged, result.tag.id, { protected: true });
    }
    idMap[tag.id] = result.tag.id;
  }
  for (const [userId, ids] of Object.entries(incoming.assignments)) {
    for (const id of ids) {
      if (idMap[id]) {
        merged = setTagOnUsers(merged, [userId], idMap[id], true);
      }
    }
  }
  return merged;
};

export const makeDisplayContext = (store: TagStore): DisplayContext => ({
  tagIdsOf: userId => tagIdsOf(store, userId),
  protectedTagIds: protectedTagIds(store),
});

export const tagNamesOf = (store: TagStore, userId: string): readonly string[] => {
  const ids = tagIdsOf(store, userId);
  return store.tags.filter(tag => ids.includes(tag.id)).map(tag => tag.name);
};
