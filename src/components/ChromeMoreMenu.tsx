"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import AuthNav from "@/components/AuthNav";
import type { PublicUser } from "@/lib/types";

type Props = {
  user: PublicUser | null;
  onNearMe: () => void;
};

export default function ChromeMoreMenu({ user, onNearMe }: Props) {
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
    <div className="chrome-more" ref={rootRef}>
      <button
        type="button"
        className="ghost-btn"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        More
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
            Near me
          </button>
          <Link
            href="/developers"
            className="chrome-more-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            Developers
          </Link>
          <a
            href="/llms.txt"
            className="chrome-more-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            llms.txt
          </a>
          {isAdmin && (
            <>
              <Link
                href="/admin"
                className="chrome-more-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Admin
              </Link>
              <Link
                href="/audit"
                className="chrome-more-item mobile-menu-only"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Audit
              </Link>
            </>
          )}
          <div className="chrome-more-divider" />
          <div className="chrome-more-auth">
            <AuthNav user={user} compact />
          </div>
        </div>
      )}
    </div>
  );
}
