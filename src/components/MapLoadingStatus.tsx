"use client";

import { useTranslations } from "next-intl";

export default function MapLoadingStatus() {
  const t = useTranslations("Chrome");
  return (
    <div className="map-canvas map-loading" role="status">
      <span className="map-status-reel" aria-hidden />
      <span>{t("loadingMap")}</span>
    </div>
  );
}
