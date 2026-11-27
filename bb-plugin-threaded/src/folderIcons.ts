// The icons a folder can have: one stroked path each, drawn in a 16 by 16 box like the section icons.
import type { FOLDER_ICON_KEYS } from "./shared.ts";

export type FolderIcon = (typeof FOLDER_ICON_KEYS)[number];

export const FOLDER_ICONS: Record<FolderIcon, string> = {
  folder: "M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z",
  star: "M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z",
  flag: "M3.5 14V2.5M3.5 3h8l-1.5 3 1.5 3h-8",
  bookmark: "M4.5 2.5h7v11L8 10.5l-3.5 3z",
  tag: "M2.5 2.5h5l6 6-5 5-6-6zM5.5 5.5h.01",
  bolt: "M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z",
  heart: "M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z",
  box: "M2.5 5L8 2.5 13.5 5v6L8 13.5 2.5 11zM2.5 5L8 7.5 13.5 5M8 7.5v6",
  clock: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 4.5V8l2.5 1.5",
  code: "M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5",
  book: "M2.5 3.5h4A1.5 1.5 0 0 1 8 5v8.5a1 1 0 0 0-1-1H2.5zM13.5 3.5h-4A1.5 1.5 0 0 0 8 5v8.5a1 1 0 0 1 1-1h4.5z",
  bug: "M5.5 6a2.5 2.5 0 0 1 5 0v3.5a2.5 2.5 0 0 1-5 0zM8 6v6M5.5 8H2.5M10.5 8h3M3 4.5l2.5 2M13 4.5l-2.5 2M3 12.5l2.5-1.5M13 12.5l-2.5-1.5",
};

export const FOLDER_ICON_NAMES: Record<FolderIcon, string> = {
  folder: "Folder",
  star: "Star",
  flag: "Flag",
  bookmark: "Bookmark",
  tag: "Tag",
  bolt: "Bolt",
  heart: "Heart",
  box: "Box",
  clock: "Clock",
  code: "Code",
  book: "Book",
  bug: "Bug",
};

export const folderIconPath = (icon: string) => FOLDER_ICONS[icon as FolderIcon] ?? FOLDER_ICONS.folder;
