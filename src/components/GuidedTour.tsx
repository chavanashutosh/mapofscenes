"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";

export const TOUR_STORAGE_KEY = "mapofscenes-tour-v1";

const STEPS = [
  "search",
  "browse",
  "map",
  "nearContribute",
  "more",
] as const;

type StepId = (typeof STEPS)[number];

const STEP_TARGETS: Record<StepId, string> = {
  search: "[data-tour='search']",
  browse: "[data-tour='browse']",
  map: "[data-tour='map']",
  nearContribute: "[data-tour='near-contribute']",
  more: "[data-tour='more']",
};

type Props = {
  open: boolean;
  onClose: () => void;
};

type Spotlight = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function readDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

function markDismissed() {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function shouldAutoStartTour(): boolean {
  return !readDismissed();
}

export default function GuidedTour({ open, onClose }: Props) {
  const t = useTranslations("Tour");
  const titleId = useId();
  const [step, setStep] = useState(0);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const [cardPos, setCardPos] = useState({ top: 96, left: 16 });
  const [reduceMotion, setReduceMotion] = useState(false);

  const stepId = STEPS[step];
  const total = STEPS.length;

  const measure = useCallback(() => {
    const el = document.querySelector(STEP_TARGETS[stepId]);
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    if (!(el instanceof HTMLElement)) {
      setSpotlight(null);
      setCardPos({ top: 96, left: 16 });
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const next: Spotlight = {
      top: Math.max(8, rect.top - pad),
      left: Math.max(8, rect.left - pad),
      width: Math.min(vw - 16, rect.width + pad * 2),
      height: Math.min(vh - 16, rect.height + pad * 2),
    };
    setSpotlight(next);
    setCardPos({
      top: Math.min(vh - 220, next.top + next.height + 16),
      left: Math.min(vw - 320, Math.max(16, next.left)),
    });
  }, [stepId]);

  useEffect(() => {
    setReduceMotion(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  }, []);

  useEffect(() => {
    if (!open) {
      setStep(0);
      return;
    }
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        markDismissed();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const finish = () => {
    markDismissed();
    onClose();
  };

  return (
    <div
      className={`guided-tour ${reduceMotion ? "guided-tour-instant" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="guided-tour-scrim" onClick={finish} />
      {spotlight ? (
        <div
          className="guided-tour-spotlight"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      ) : null}
      <div
        className="guided-tour-card"
        style={{ top: cardPos.top, left: cardPos.left }}
      >
        <p className="guided-tour-step">
          {t("stepOf", { current: step + 1, total })}
        </p>
        <h2 id={titleId} className="guided-tour-title">
          {t(`${stepId}Title`)}
        </h2>
        <p className="guided-tour-body">{t(`${stepId}Body`)}</p>
        <div className="guided-tour-actions">
          <button type="button" className="ghost-btn" onClick={finish}>
            {t("skip")}
          </button>
          <div className="guided-tour-nav">
            {step > 0 ? (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setStep((s) => s - 1)}
              >
                {t("back")}
              </button>
            ) : null}
            {step < total - 1 ? (
              <button
                type="button"
                className="solid-btn"
                onClick={() => setStep((s) => s + 1)}
              >
                {t("next")}
              </button>
            ) : (
              <button type="button" className="solid-btn" onClick={finish}>
                {t("done")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
