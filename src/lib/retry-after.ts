const DEFAULT_WAIT_SECONDS = 60;
const MAX_WAIT_SECONDS = 3600;

/** Turn a Retry-After header into a safe whole number of seconds. */
export function parseRetryAfter(value: string | null | undefined): number {
  const raw = value?.trim();
  if (!raw) return DEFAULT_WAIT_SECONDS;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_WAIT_SECONDS;
  return Math.min(Math.ceil(seconds), MAX_WAIT_SECONDS);
}

/** One countdown tick: never goes below zero. */
export function nextRetrySeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 1) return 0;
  return Math.ceil(seconds) - 1;
}

/** The Try again button stays disabled while time remains. */
export function isRetryDisabled(seconds: number): boolean {
  return seconds > 0;
}
