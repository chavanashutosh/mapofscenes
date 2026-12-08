"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { IconMoon, IconSun } from "@/components/Icons";
import {
  applyResolvedTheme,
  cycleThemePreference,
  readThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

type Props = {
  /** Menu row with "Theme: Light" label (More menu). */
  compact?: boolean;
  /** Icon-only control for map chrome / auth header. */
  icon?: boolean;
};

export default function ThemeToggle({ compact = false, icon = false }: Props) {
  const t = useTranslations("Chrome");
  const [preference, setPreference] = useState<ThemePreference>("light");
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  useEffect(() => {
    const initial = readThemePreference();
    setPreference(initial);
    const nextResolved = resolveTheme(initial);
    setResolved(nextResolved);
    applyResolvedTheme(nextResolved);

    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      const current = readThemePreference();
      if (current === "system") {
        const sys = resolveTheme("system");
        setResolved(sys);
        applyResolvedTheme(sys);
      }
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const label =
    preference === "light"
      ? t("themeLight")
      : preference === "dark"
        ? t("themeDark")
        : t("themeSystem");

  const onClick = () => {
    const next = cycleThemePreference(preference);
    setPreference(next);
    const nextResolved = resolveTheme(next);
    setResolved(nextResolved);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    applyResolvedTheme(nextResolved);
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
