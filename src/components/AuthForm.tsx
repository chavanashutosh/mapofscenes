"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";

type Mode = "login" | "register";

type Props = {
  mode: Mode;
  nextPath?: string;
};

export default function AuthForm({ mode, nextPath = "/contribute" }: Props) {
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
        setMessage(data.error || "Something went wrong.");
        return;
      }
      router.push(safeNext);
      router.refresh();
    } catch {
      setStatus("error");
      setMessage("Network error. Try again.");
    }
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <MapOfScenesLogo />
        <div className="auth-header-actions">
          <Link href="/" className="back-link">
            ← Map
          </Link>
        </div>
      </header>

      <p className="auth-lede">
        {isRegister
          ? "Create an account to contribute film locations."
          : "Sign in to contribute film locations."}
      </p>

      <form className="auth-form" onSubmit={onSubmit}>
        <h1 className="auth-title">{isRegister ? "Register" : "Sign in"}</h1>

        {isRegister && (
          <label>
            Name
            <input
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}

        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label>
          Password
          <input
            required
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {isRegister && (
          <p className="form-hint">Use at least 8 characters. Demo storage only.</p>
        )}

        <button
          type="submit"
          className="solid-btn auth-submit"
          disabled={status === "saving"}
        >
          {status === "saving"
            ? isRegister
              ? "Creating…"
              : "Signing in…"
            : isRegister
              ? "Create account"
              : "Sign in"}
        </button>

        {message && (
          <p className={`form-status ${status === "error" ? "is-error" : "is-ok"}`}>
            {message}
          </p>
        )}

        <p className="auth-switch">
          {isRegister ? (
            <>
              Already have an account? <Link href="/login">Sign in</Link>
            </>
          ) : (
            <>
              Need an account? <Link href="/register">Register</Link>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
