// Whether the app runs in the local preview (localhost, development build only). The sample data
// itself is in preview.ts, which the production bundle does not include: load it with
// `__PREVIEW__ ? require("./preview") : null` so webpack drops it when __PREVIEW__ is false.
const LOCAL_PREVIEW_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export const isLocalPreview = __PREVIEW__ && LOCAL_PREVIEW_HOSTS.has(location.hostname);

export const previewParam = (name = "preview"): string | null => (isLocalPreview ? new URLSearchParams(location.search).get(name) : null);
