"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { IconCheck, IconCopy } from "@/components/Icons";
import {
  buildLocationShareCaption,
  getInstagramProfileUrl,
  locationPageUrl,
} from "@/lib/instagram-share";
import type { FilmLocation } from "@/lib/types";

type Props = {
  location: FilmLocation;
  compact?: boolean;
};

export default function LocationShareActions({ location, compact = false }: Props) {
  const t = useTranslations("Share");
  const [copied, setCopied] = useState<"caption" | "link" | null>(null);

  const caption = buildLocationShareCaption(location);
  const link = locationPageUrl(location.id);

  const flash = (kind: "caption" | "link") => {
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const copyCaption = async () => {
    await navigator.clipboard?.writeText(caption);
    flash("caption");
  };

  const copyLink = async () => {
    await navigator.clipboard?.writeText(link);
    flash("link");
  };

  const shareNative = async () => {
    if (!navigator.share) {
      await copyCaption();
      return;
    }
    try {
      await navigator.share({
        title: `${location.name} — ${location.title}`,
        text: caption,
        url: link,
      });
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div className={`share-actions ${compact ? "is-compact" : ""}`}>
      <p className="share-tip">{t("tip")}</p>
      <div className="share-buttons">
        <button type="button" className="ghost-btn" onClick={() => void copyCaption()}>
          {copied === "caption" ? <IconCheck size={14} /> : <IconCopy size={14} />}
          {copied === "caption" ? t("copied") : t("copyCaption")}
        </button>
        <button type="button" className="ghost-btn" onClick={() => void copyLink()}>
          {copied === "link" ? <IconCheck size={14} /> : <IconCopy size={14} />}
          {copied === "link" ? t("copied") : t("copyLink")}
        </button>
        {"share" in navigator ? (
          <button type="button" className="ghost-btn" onClick={() => void shareNative()}>
            {t("share")}
          </button>
        ) : null}
        <a
          href={getInstagramProfileUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="ghost-btn"
        >
          {t("openInstagram")}
        </a>
      </div>
    </div>
  );
}
