"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PublicUser } from "@/lib/types";

type Props = {
  user: PublicUser | null;
  compact?: boolean;
};

export default function AuthNav({ user, compact = false }: Props) {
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
          Account
        </Link>
      );
    }
    return (
      <Link href="/login" className="ghost-btn">
        Account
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
          {busy ? "…" : "Log out"}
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
        {busy ? "…" : "Log out"}
      </button>
    </>
  );
}
