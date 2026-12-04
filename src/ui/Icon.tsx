const PATHS = {
  search: "M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4ZM10.8 10.8 14.5 14.5",
  close: "m3.5 3.5 9 9M12.5 3.5l-9 9",
  plus: "M8 3v10M3 8h10",
  minus: "M3 8h10",
  home: "M8 1.8v2.4M8 11.8v2.4M1.8 8h2.4M11.8 8h2.4M8 10.4A2.4 2.4 0 1 0 8 5.6a2.4 2.4 0 0 0 0 4.8Z",
  play: "M5 3.2v9.6l7.5-4.8L5 3.2Z",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  chevron: "m6 3.8 4.2 4.2L6 12.2",
  back: "M10 3.8 5.8 8l4.2 4.2",
  graph: "M4 5.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM12.3 8a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM6 14.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM5.6 4l5.1 1.6M4.4 5.1l1.2 5.8M11.2 7.6l-4 3.7",
  help: "M5.9 6a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.7-.9 1.4M8 11.8v.1M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z",
  mic: "M8 1.8a2 2 0 0 0-2 2v3.8a2 2 0 1 0 4 0V3.8a2 2 0 0 0-2-2ZM3.6 7.4a4.4 4.4 0 0 0 8.8 0M8 11.8v2.6",
  sound: "M2.5 6.2v3.6h2.4l3.3 2.7v-9L4.9 6.2H2.5ZM10.8 5.8a3.2 3.2 0 0 1 0 4.4M12.6 4a5.8 5.8 0 0 1 0 8",
  menu: "M2.5 4.5h11M2.5 8h11M2.5 11.5h7",
  check: "m3.2 8.4 3.1 3.1 6.5-7",
  miss: "M4 8h8",
  copy: "M5.8 5.8h6.7v6.7H5.8zM3.5 10.2V3.5h6.7",
  pr: "M4.5 5.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM4.5 13.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM11.5 13.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM4.5 5.6v4.8M11.5 10.4V6.8a2 2 0 0 0-2-2H7.4M8.8 3.4 7.4 4.8l1.4 1.4",
  sliders: "M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6M10 6.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM6 12.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A lensed star: two arcs of bent light around something you cannot see. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 4.5A11.5 11.5 0 0 1 27.5 16" stroke="var(--ink)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 27.5A11.5 11.5 0 0 1 4.5 16" stroke="var(--ink)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="16" r="6.2" stroke="var(--ember)" strokeWidth="1.5" />
    </svg>
  );
}
