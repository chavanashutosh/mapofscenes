"use client";

import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useState } from "react";
import type { PublicUser } from "@/lib/types";

type Props = {
  user: PublicUser | null;
  compact?: boolean;
};

export default function AuthNav({ user, compact = false }: Props) {
  const t = useTranslations("Chrome");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const logout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    if (compact) {
      return (
        <Link href="/login" className="chrome-more-item">
          {t("account")}
        </Link>
      );
    }
    return (
      <Link href="/login" className="ghost-btn">
        {t("account")}
      </Link>
    );
  }

  if (compact) {
    return (
      <>
        <span className="chrome-more-user" title={user.email}>
          {user.name}
        </span>
        <button
          type="button"
          className="chrome-more-item"
          disabled={busy}
          onClick={logout}
        >
          {busy ? "…" : t("logOut")}
        </button>
      </>
    );
  }

  return (
    <>
      <span className="auth-user" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        className="ghost-btn"
        disabled={busy}
        onClick={logout}
      >
        {busy ? "…" : t("logOut")}
      </button>
    </>
  );
}
