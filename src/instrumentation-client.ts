import posthog from "posthog-js";

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();

if (token) {
  posthog.init(token, {
    // First-party path so browser blockers do not drop EU ingestion.
    api_host: "/mos-ph",
    ui_host: "https://eu.posthog.com",
    defaults: "2026-08-30",
    capture_exceptions: true,
  });
}
