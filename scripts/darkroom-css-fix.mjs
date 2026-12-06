import { readFileSync, writeFileSync } from "node:fs";

const path = "src/app/globals.css";
let css = readFileSync(path, "utf8");

const reps = [
  [/rgba\(28,\s*25,\s*23,\s*0\.94\)/g, "color-mix(in oklab, var(--color-paper) 94%, transparent)"],
  [/rgba\(28,\s*25,\s*23,\s*0\.9\)/g, "var(--color-ink-2)"],
  [/rgba\(28,\s*25,\s*23,\s*0\.08\)/g, "var(--color-paper-3)"],
  [/rgba\(159,\s*18,\s*57,\s*0\.35\)/g, "color-mix(in oklab, var(--color-error) 35%, transparent)"],
  [/rgba\(159,\s*18,\s*57,\s*0\.1\)/g, "color-mix(in oklab, var(--color-error) 12%, transparent)"],
  [/#9f1239/g, "var(--color-error)"],
  [/rgba\(154,\s*69,\s*28,\s*0\.35\)/g, "color-mix(in oklab, var(--color-accent-deep) 35%, transparent)"],
  [/rgba\(255,\s*250,\s*243,\s*0\.75\)/g, "var(--color-paper-3)"],
  [/rgba\(196,\s*92,\s*38,\s*0\.15\)/g, "color-mix(in oklab, var(--color-accent) 15%, transparent)"],
  [/rgba\(196,\s*92,\s*38,\s*0\.14\)/g, "color-mix(in oklab, var(--color-accent) 14%, transparent)"],
  [/rgba\(196,\s*92,\s*38,\s*0\.4\)/g, "color-mix(in oklab, var(--color-accent) 40%, transparent)"],
  [/#3f6212/g, "var(--color-success)"],
  [/linear-gradient\(135deg,\s*var\(--color-paper-3\),\s*color-mix\([^)]+\)\)/g, "var(--color-paper-3)"],
  [/linear-gradient\(135deg,\s*var\(--color-paper-3\),\s*color-mix\(in oklab, var\(--color-accent\) 14%, transparent\)\)/g, "var(--color-paper-3)"],
];

for (const [re, to] of reps) css = css.replace(re, to);

// Collapse duplicate contribute-title blocks by leaving as-is; ensure no leftover hex
const leftover = [...css.matchAll(/#[0-9a-fA-F]{3,8}|rgba?\(/g)];
console.log("leftover color literals:", leftover.length, leftover.slice(0, 20).map((m) => m[0]));

writeFileSync(path, css);
