import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";
const KEY = "dsa-theme";

function initialTheme(): Theme {
  const stored = localStorage.getItem(KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

// Module-level store so every useTheme() consumer (header toggle, CodeMirror,
// dockview, ClerkProvider) re-renders together on toggle.
let current: Theme = initialTheme();
const listeners = new Set<() => void>();

function setTheme(theme: Theme) {
  current = theme;
  localStorage.setItem(KEY, theme);
  apply(theme);
  listeners.forEach((l) => l());
}

export function useTheme() {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
  return {
    theme,
    isDark: theme === "dark",
    toggle: () => setTheme(current === "dark" ? "light" : "dark"),
  };
}

// Apply the stored theme immediately on load to avoid a flash.
apply(current);
