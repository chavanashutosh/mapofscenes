"use client";

import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useState, type FormEvent } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import ThemeToggle from "@/components/ThemeToggle";

type Mode = "login" | "register";

type Props = {
  mode: Mode;
  nextPath?: string;
};

export default function AuthForm({ mode, nextPath = "/contribute" }: Props) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [message, setMessage] = useState("");

  const isRegister = mode === "register";
  const safeNext =
    nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/contribute";

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus("saving");
    setMessage("");

    try {
      const res = await fetch(`/api/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isRegister ? { name, email, password } : { email, password },
        ),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error || t("somethingWrong"));
        return;
      }
      router.push(safeNext);
      router.refresh();
    } catch {
      setStatus("error");
      setMessage(t("networkError"));
    }
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <MapOfScenesLogo />
        <div className="auth-header-actions">
          <ThemeToggle icon />
          <LanguageSwitcher compact />
          <Link href="/" className="back-link">
            {t("backToMap")}
          </Link>
        </div>
      </header>

      <p className="auth-lede">
        {isRegister ? t("registerLede") : t("loginLede")}
      </p>

      <form className="auth-form" onSubmit={onSubmit}>
        <h1 className="auth-title">{isRegister ? t("register") : t("signIn")}</h1>

        {isRegister && (
          <label>
            {t("name")}
            <input
              id="auth-name"
              name="name"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}

        <label>
          {t("email")}
          <input
            id="auth-email"
            name="email"
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label>
          {t("password")}
          <input
            id="auth-password"
            name="password"
            required
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {isRegister && (
          <p className="form-hint">{t("passwordHint")}</p>
        )}

        <button
          type="submit"
          className="solid-btn auth-submit"
          disabled={status === "saving"}
        >
          {status === "saving"
            ? isRegister
              ? t("creating")
              : t("signingIn")
            : isRegister
              ? t("createAccount")
              : t("signIn")}
        </button>

        {message && (
          <p className={`form-status ${status === "error" ? "is-error" : "is-ok"}`}>
            {message}
          </p>
        )}

        <p className="auth-switch">
          {isRegister ? (
            <>
              {t("haveAccount")} <Link href="/login">{t("signIn")}</Link>
            </>
          ) : (
            <>
              {t("needAccount")} <Link href="/register">{t("register")}</Link>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
