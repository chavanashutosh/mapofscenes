"use client";

import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useState } from "react";
import AdminInstagramSection from "@/components/AdminInstagramSection";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import type { FilmLocation, PublicUser } from "@/lib/types";

type Props = {
  admin: PublicUser;
  initialSubmissions: FilmLocation[];
  initialUsers: PublicUser[];
};

export default function AdminPanel({
  admin,
  initialSubmissions,
  initialUsers,
}: Props) {
  const t = useTranslations("Admin");
  const tChrome = useTranslations("Chrome");
  const router = useRouter();
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [users, setUsers] = useState(initialUsers);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const adminCount = users.filter((u) => u.role === "admin").length;

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setMessage("");
    try {
      await action();
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  };

  const approve = (id: string) =>
    run(id, async () => {
      const res = await fetch(`/api/admin/submissions/${id}/approve`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not approve.");
      setSubmissions((prev) => prev.filter((s) => s.id !== id));
      setMessage("Submission approved and published.");
    });

  const reject = (id: string) =>
    run(id, async () => {
      const res = await fetch(`/api/admin/submissions/${id}/reject`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not reject.");
      setSubmissions((prev) => prev.filter((s) => s.id !== id));
      setMessage("Submission rejected.");
    });

  const removeUser = (id: string) =>
    run(id, async () => {
      const res = await fetch(`/api/admin/users/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not delete user.");
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setMessage("User deleted.");
    });

  return (
    <div className="admin-page">
      <header className="admin-header">
        <MapOfScenesLogo />
        <div className="admin-header-actions">
          <Link href="/" className="back-link">
            ← {tChrome("account").replace("Account", "Map")}
          </Link>
          <Link href="/audit" className="ghost-btn">
            {tChrome("audit")}
          </Link>
          <Link href="/contribute" className="solid-btn">
            {tChrome("contribute")}
          </Link>
        </div>
      </header>

      <main className="admin-main">
        <h1 className="admin-title">{t("title")}</h1>
        <p className="admin-lede">
          Signed in as {admin.name} ({admin.email}). Review pending contributions and
          manage users.
        </p>

        {message && <p className="form-status is-ok">{message}</p>}

        <section className="admin-section">
          <p className="audit-eyebrow">{t("moderation")}</p>
          <h2>Pending submissions ({submissions.length})</h2>
          {submissions.length === 0 ? (
            <p className="audit-empty">{t("noPending")}</p>
          ) : (
            <ul className="admin-card-list">
              {submissions.map((sub) => (
                <li key={sub.id} className="admin-card">
                  <div className="admin-card-copy">
                    <strong>{sub.title}</strong>
                    <span className="admin-card-meta">
                      {sub.name} · {sub.country}
                      {sub.year ? ` · ${sub.year}` : ""}
                      {sub.titleQid ? ` · ${sub.titleQid}` : ""}
                      {` · ${sub.kind}`}
                    </span>
                    <span className="admin-card-meta">
                      {sub.submittedByEmail
                        ? `From ${sub.submittedByEmail}`
                        : "Anonymous submitter"}
                    </span>
                    <p className="admin-card-summary">{sub.summary}</p>
                  </div>
                  <div className="admin-card-actions">
                    <button
                      type="button"
                      className="solid-btn"
                      disabled={busyId === sub.id}
                      onClick={() => approve(sub.id)}
                    >
                      {t("approve")}
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={busyId === sub.id}
                      onClick={() => reject(sub.id)}
                    >
                      {t("reject")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <AdminInstagramSection />

        <section className="admin-section">
          <p className="audit-eyebrow">{t("accounts")}</p>
          <h2>Users ({users.length})</h2>
          <ul className="admin-card-list">
            {users.map((user) => {
              const isSelf = user.id === admin.id;
              const isLastAdmin = user.role === "admin" && adminCount <= 1;
              const canDelete = !isSelf && !isLastAdmin;
              return (
                <li key={user.id} className="admin-card admin-user-card">
                  <div className="admin-card-copy">
                    <strong>{user.name}</strong>
                    <span className="admin-card-meta">
                      {user.email} · {user.role}
                      {isSelf ? " · you" : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={!canDelete || busyId === user.id}
                    title={
                      isSelf
                        ? "You cannot delete your own account"
                        : isLastAdmin
                          ? "Cannot delete the last admin"
                          : "Delete user"
                    }
                    onClick={() => removeUser(user.id)}
                  >
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </div>
  );
}
