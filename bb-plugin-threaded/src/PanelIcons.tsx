// The icons on the settings panel's left rail. Where the plugin already draws a thing's icon, the rail shows that one.
import type { ReactNode } from "react";
import { NeedsIcon, SuperPinIcon } from "./Items";
import { SearchIcon } from "./SearchIcon";

const Line = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export const BellIcon = () => <Line d="M4 7a4 4 0 0 1 8 0c0 3 1.300 4 1.300 4H2.700S4 10 4 7zM6.700 13.500a1.500 1.500 0 0 0 2.600 0" />;

/** The two boxes on every page: what Threaded does, and how it looks. */
export const PART_ICONS = {
  behavior: <Line d="M4 2.500 12.500 8 8.600 8.900 10.800 13.200 9.200 14 7 9.700 4 12.300z" />,
  layout: <Line d="M2.500 3.500a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1zM2.500 6.500h11M7 6.500v7" />,
};

export const RAIL_ICONS: Record<string, ReactNode> = {
  Sidebar: <Line d="M3.500 2.500h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6.500 2.500v11" />,
  Animations: <Line d="M8 2v2.500M8 11.500V14M2 8h2.500M11.500 8H14M3.800 3.800l1.700 1.700M10.500 10.500l1.700 1.700M3.800 12.200l1.700-1.700M10.500 5.500l1.700-1.700" />,
  Search: <SearchIcon />,
  Notifications: <BellIcon />,
  "Needs You": <NeedsIcon />,
  "Super Pins": <SuperPinIcon />,
  Projects: <Line d="M2 4.500a1 1 0 0 1 1-1h3.200l1.500 1.700H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />,
  Threads: <Line d="M3 3v7a2 2 0 0 0 2 2h1.500M3 6.500h3.500M9 3.500h4.500M9 7h4.500M9 12h4.500" />,
  "Hover Card": <Line d="M3 2.500h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9l-1 2.500-1-2.500H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM5 5.500h6M5 8h3.500" />,
  Automation: <Line d="M8.800 1.800 3.500 9h4l-.5 5.200L12.500 7h-4z" />,
  Data: <Line d="M3 4c0-1 2.200-1.800 5-1.800S13 3 13 4s-2.200 1.800-5 1.800S3 5 3 4zM3 4v8c0 1 2.200 1.800 5 1.800s5-.8 5-1.800V4M3 8c0 1 2.200 1.800 5 1.800S13 9 13 8" />,
};
