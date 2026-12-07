import { defineRouting } from "next-intl/routing";

export const locales = ["en", "de", "sk", "cs", "fr", "es"] as const;
export type AppLocale = (typeof locales)[number];

export const localeNames: Record<AppLocale, string> = {
  en: "English",
  de: "Deutsch",
  sk: "Slovenčina",
  cs: "Čeština",
  fr: "Français",
  es: "Español",
};

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  localePrefix: "as-needed",
});
