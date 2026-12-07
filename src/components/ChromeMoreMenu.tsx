"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useEffect, useId, useRef, useState } from "react";
import AuthNav from "@/components/AuthNav";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import { getInstagramProfileUrl } from "@/lib/instagram-share";
import type { PublicUser } from "@/lib/types";

type Props = {
  user: PublicUser | null;
  onNearMe: () => void;
  onStartTour?: () => void;
};

export default function ChromeMoreMenu({ user, onNearMe, onStartTour }: Props) {
  const t = useTranslations("Chrome");
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!open) return;

    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="chrome-more" ref={rootRef} data-tour="more">
      <button
        type="button"
        className="ghost-btn"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        {t("more")}
      </button>
      {open && (
        <div id={menuId} className="chrome-more-menu" role="menu">
          <button
            type="button"
            className="chrome-more-item mobile-menu-only"
            role="menuitem"
            onClick={() => {
              onNearMe();
              setOpen(false);
            }}
          >
            {t("nearMe")}
          </button>
          {onStartTour ? (
            <button
              type="button"
              className="chrome-more-item"
              role="menuitem"
              onClick={() => {
                onStartTour();
                setOpen(false);
              }}
            >
              {t("takeTour")}
            </button>
          ) : null}
          <Link
            href="/developers"
            className="chrome-more-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            {t("developers")}
          </Link>
          <a
            href="/llms.txt"
            className="chrome-more-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            {t("llmsTxt")}
          </a>
          <a
            href={getInstagramProfileUrl()}
            className="chrome-more-item"
            role="menuitem"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            {t("instagram")}
          </a>
          {isAdmin && (
            <>
              <Link
                href="/admin"
                className="chrome-more-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                {t("admin")}
              </Link>
              <Link
                href="/audit"
                className="chrome-more-item mobile-menu-only"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                {t("audit")}
              </Link>
            </>
          )}
          <div className="chrome-more-divider" />
          <ThemeToggle compact />
          <LanguageSwitcher compact />
          <div className="chrome-more-auth">
            <AuthNav user={user} compact />
          </div>
        </div>
      )}
    </div>
  );
}
