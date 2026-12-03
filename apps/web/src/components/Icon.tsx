import type { SVGProps } from "react";

/** Small outline icon set (24px grid, 1.8 stroke). Paths are original and drawn for this app. */
const PATHS: Record<string, string> = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5",
  debt: "M3 7h18v11H3zM3 11h18M7 15h3",
  assistant: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  advisor: "M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3zM9.5 19h5M10.5 21.5h3",
  savings: "M4 14c0-4 3.6-7 8-7s8 3 8 7-3.6 6-8 6a9 9 0 0 1-3-.5L6 21l.5-3A6 6 0 0 1 4 14zM9.5 12.5h.01M15.5 4.5 14 7",
  construction: "M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6M3 9.5 12 3l9 6.5",
  documents: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  health: "M12 20.5S4 15.8 4 9.8A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 8 2.2c0 6-8 10.7-8 10.7zM8 12h2.5l1.2-2.5 1.6 5 1.2-2.5H16",
  career: "M4 8h16v11H4zM9 8V5.5h6V8M4 13h16M11 13v2h2v-2",
  knowledge: "M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9M9 8h5",
  insurance: "M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6zM9 12l2.2 2.2L15.5 10",
  tasks: "M9 6h11M9 12h11M9 18h11M4.5 6l1 1 2-2M4.5 12l1 1 2-2M4.5 18l1 1 2-2",
  calendar: "M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4M8 14h2M12 14h2M8 17h2",
  reminders: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
  download: "M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14",
  trendUp: "M4 16l5-5 4 4 7-8M15 7h5v5",
  trendDown: "M4 8l5 5 4-4 7 8M15 17h5v-5",
  wallet: "M4 7a2 2 0 0 1 2-2h12v4M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2zM16 14.5h.01",
  percent: "M6 18 18 6M7.5 8.5a1.5 1.5 0 1 0 0-.01zM16.5 17.5a1.5 1.5 0 1 0 0-.01z",
  alert: "M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2h.01",
  check: "M5 12.5l4.5 4.5L19 7.5",
  chevron: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  menu: "M4 7h16M4 12h16M4 17h16",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  close: "M6 6l12 12M18 6 6 18",
  arrowUR: "M7 17 17 7M8 7h9v9",
  grid: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  money: "M12 3v18M16.5 7.5C16 6 14.3 5 12 5S8 6.2 8 8c0 4.5 8 2.5 8 7 0 1.8-1.8 3-4 3s-4-1-4.5-2.5",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}
