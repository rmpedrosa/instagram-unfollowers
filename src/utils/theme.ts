// Light/dark theme. "system" follows the operating system and updates when it changes.
export type ThemePreference = "system" | "light" | "dark";

const THEME_STORAGE_KEY = "iu_theme";

export const loadThemePreference = (): ThemePreference => {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch (e) {
    // Storage unavailable: fall through to the default.
  }
  return "system";
};

export const saveThemePreference = (preference: ThemePreference): void => {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch (e) {
    console.warn("Could not save theme preference:", e);
  }
};

const systemPrefersLight = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches;

export const applyTheme = (preference: ThemePreference): void => {
  const resolved = preference === "system" ? (systemPrefersLight() ? "light" : "dark") : preference;
  document.documentElement.setAttribute("data-iu-theme", resolved);
};

// Re-applies the theme when the OS switches between light and dark. Returns an unsubscribe function.
export const watchSystemTheme = (preference: ThemePreference): (() => void) => {
  if (preference !== "system" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia("(prefers-color-scheme: light)");
  const onChange = () => applyTheme("system");
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }
  query.addListener(onChange);
  return () => query.removeListener(onChange);
};
