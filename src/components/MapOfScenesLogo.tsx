"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

type Props = {
  className?: string;
  showWordmark?: boolean;
  href?: string | null;
};

/** Brand mark: a film reel whose hub is a map pin, in the amber/teal grade. */
export function MapOfScenesMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      className="reel-logo-mark"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id="mos-grade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7c36a" />
          <stop offset="0.55" stopColor="#f2a541" />
          <stop offset="1" stopColor="#c8742a" />
        </linearGradient>
        <linearGradient id="mos-teal" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2f9aa0" />
          <stop offset="1" stopColor="#7fe0e4" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="21" fill="#0d1016" stroke="url(#mos-grade)" strokeWidth="2.4" />
      <circle cx="24" cy="12.5" r="3.6" fill="none" stroke="url(#mos-grade)" strokeWidth="2" />
      <circle cx="35.5" cy="24" r="3.6" fill="none" stroke="url(#mos-grade)" strokeWidth="2" />
      <circle cx="24" cy="35.5" r="3.6" fill="none" stroke="url(#mos-grade)" strokeWidth="2" />
      <circle cx="12.5" cy="24" r="3.6" fill="none" stroke="url(#mos-grade)" strokeWidth="2" />
      <path
        d="M24 30.5s-5.2-4.6-5.2-8.6a5.2 5.2 0 0 1 10.4 0c0 4-5.2 8.6-5.2 8.6Z"
        fill="url(#mos-teal)"
      />
      <circle cx="24" cy="21.8" r="1.9" fill="#0d1016" />
    </svg>
  );
}

export default function MapOfScenesLogo({
  className = "",
  showWordmark = true,
  href = "/",
}: Props) {
  const t = useTranslations("Logo");

  const mark = (
    <span className={`reel-logo ${className}`.trim()}>
      <MapOfScenesMark />
      {showWordmark && (
        <span className="reel-logo-text">
          <span className="reel-logo-brand">
            {t.rich("brand", { em: (chunks) => <em>{chunks}</em> })}
          </span>
          <span className="reel-logo-tag">{t("tagline")}</span>
        </span>
      )}
    </span>
  );

  if (!href) return mark;

  return (
    <Link href={href} className="reel-logo-link" aria-label={t("homeAria")}>
      {mark}
    </Link>
  );
}
