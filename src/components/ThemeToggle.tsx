"use client";

import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { IconMoon, IconSun } from "@/components/Icons";
import {
  applyResolvedTheme,
  cycleThemePreference,
  readThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "@/lib/theme";

type Props = {
  /** Menu row with "Theme: Light" label (More menu). */
  compact?: boolean;
  /** Icon-only control for map chrome / auth header. */
  icon?: boolean;
};

const THEME_CHANGE_EVENT = "mapofscenes-theme-change";

function subscribeThemePreference(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: light)");
  media.addEventListener("change", callback);
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  return () => {
    media.removeEventListener("change", callback);
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

export default function ThemeToggle({ compact = false, icon = false }: Props) {
  const t = useTranslations("Chrome");
  const preference = useSyncExternalStore(
    subscribeThemePreference,
    readThemePreference,
    () => "light" as ThemePreference,
  );
  const resolved = resolveTheme(preference);

  useEffect(() => {
    applyResolvedTheme(resolved);
  }, [resolved]);

  const label =
    preference === "light"
      ? t("themeLight")
      : preference === "dark"
        ? t("themeDark")
        : t("themeSystem");

  const onClick = () => {
    const next = cycleThemePreference(preference);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  const aria = `${t("theme")}: ${label}`;

  if (icon) {
    return (
      <button
        type="button"
        className="ghost-btn icon-btn theme-icon-btn"
        onClick={onClick}
        aria-label={aria}
        title={aria}
      >
        {resolved === "light" ? <IconSun size={16} /> : <IconMoon size={16} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={compact ? "chrome-more-item" : "ghost-btn"}
      role={compact ? "menuitem" : undefined}
      onClick={onClick}
      aria-label={aria}
    >
      {t("theme")}: {label}
    </button>
  );
}
