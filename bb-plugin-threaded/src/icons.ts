// Where a project's icon usually lives, and the letter that stands in when it has none. Pure.

export const ICON_PATHS = [
  "favicon.svg",
  "favicon.ico",
  "favicon.png",
  "icon.svg",
  "icon.png",
  "public/favicon.svg",
  "public/favicon.ico",
  "public/favicon.png",
  "app/favicon.ico",
  "app/icon.svg",
  "app/icon.png",
  "src/app/favicon.ico",
  "src/app/icon.svg",
  "assets/icon.svg",
  "assets/icon.png",
  "assets/logo.svg",
  "assets/logo.png",
] as const;

const MIME: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  ico: "image/x-icon",
};

export const iconMime = (path: string): string => MIME[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";

const SHARED_WORDS = new Set(["bb", "plugin", "the", "my"]);

/** One letter for a project: `bb-plugin-tasks` reads T, not a column of Bs. */
export function monogram(name: string): string {
  const base = name.trim().replace(/^@[^/]+\//u, "").split("/").at(-1) ?? "";
  const words = base.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const word = words.find((text, index) => index === words.length - 1 || !SHARED_WORDS.has(text.toLowerCase()));
  return word ? [...word][0]!.toLocaleUpperCase() : "#";
}
