"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  applyResolvedTheme,
  cycleThemePreference,
  readThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "@/lib/theme";

type Props = {
  compact?: boolean;
};

export default function ThemeToggle({ compact = false }: Props) {
  const t = useTranslations("Chrome");
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const initial = readThemePreference();
    setPreference(initial);
    applyResolvedTheme(resolveTheme(initial));
    setReady(true);

    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      const current = readThemePreference();
      if (current === "system") {
        applyResolvedTheme(resolveTheme("system"));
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
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    applyResolvedTheme(resolveTheme(next));
  };

  return (
    <button
      type="button"
      className={compact ? "chrome-more-item" : "ghost-btn"}
      role={compact ? "menuitem" : undefined}
      onClick={onClick}
      disabled={!ready}
      aria-label={t("theme")}
    >
      {t("theme")}: {label}
    </button>
  );
}
