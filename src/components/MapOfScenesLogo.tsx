"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

type Props = {
  className?: string;
  showWordmark?: boolean;
  href?: string | null;
};

export default function MapOfScenesLogo({
  className = "",
  showWordmark = true,
  href = "/",
}: Props) {
  const t = useTranslations("Logo");

  const mark = (
    <span className={`reel-logo ${className}`.trim()}>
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
