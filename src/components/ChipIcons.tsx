import type { ReactNode } from "react";

type IconProps = {
  className?: string;
};

function IconShell({
  className,
  children,
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function IconFilms({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M2.5 4.5h11v8h-11v-8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M2.5 4.5 5 2.5h6l2.5 2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 7v3.5M8 7v3.5M10.5 7v3.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </IconShell>
  );
}

export function IconPlaces({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M8 13.5s4-3.4 4-6.2A4 4 0 0 0 4 7.3c0 2.8 4 6.2 4 6.2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="7.2" r="1.4" stroke="currentColor" strokeWidth="1.3" />
    </IconShell>
  );
}

export function IconAll({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M3 4.5h4.2V8H3V4.5ZM8.8 4.5H13V8H8.8V4.5ZM3 9.2h4.2V12.5H3V9.2ZM8.8 9.2H13V12.5H8.8V9.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </IconShell>
  );
}

export function IconMovies({ className }: IconProps) {
  return <IconFilms className={className} />;
}

export function IconSeries({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <rect
        x="2.5"
        y="3.5"
        width="11"
        height="7.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.5 13h5M8 11v2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </IconShell>
  );
}

export function IconList({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M5 4.2h8M5 8h8M5 11.8h8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="3" cy="4.2" r="0.9" fill="currentColor" />
      <circle cx="3" cy="8" r="0.9" fill="currentColor" />
      <circle cx="3" cy="11.8" r="0.9" fill="currentColor" />
    </IconShell>
  );
}

export function IconGrid({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M3 3.5h4V7.5H3V3.5ZM9 3.5h4V7.5H9V3.5ZM3 8.5h4V12.5H3V8.5ZM9 8.5h4V12.5H9V8.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </IconShell>
  );
}

export function IconCard({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <rect
        x="3"
        y="3"
        width="10"
        height="10"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M3 7.5h10"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </IconShell>
  );
}

export function IconFilters({ className }: IconProps) {
  return (
    <IconShell className={className}>
      <path
        d="M3 4.5h10M5 8h6M6.5 11.5h3"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="5.5" cy="4.5" r="1.1" fill="currentColor" />
      <circle cx="9.5" cy="8" r="1.1" fill="currentColor" />
      <circle cx="7" cy="11.5" r="1.1" fill="currentColor" />
    </IconShell>
  );
}
