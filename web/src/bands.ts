// Rank bands: how hot a guess is.

export type Band = "win" | "hot" | "warm" | "cold";

export const HOT_MAX = 300;
export const WARM_MAX = 1500;

export function bandOf(rank: number): Band {
  if (rank === 1) return "win";
  if (rank <= HOT_MAX) return "hot";
  if (rank <= WARM_MAX) return "warm";
  return "cold";
}

/** The icon of a band. The bars and the share text use the same icons. */
export const BAND_ICON: Readonly<Record<Band, string>> = {
  win: "🎯",
  hot: "🔥",
  warm: "🌡️",
  cold: "🧊",
};

/** A short word for a band, for screen readers. */
export const BAND_LABEL: Readonly<Record<Band, string>> = {
  win: "uhodnuto",
  hot: "hoří",
  warm: "teplo",
  cold: "zima",
};

/** Bar width in percent. Log scale, so the top ranks spread out. */
export function barPercent(rank: number, size: number): number {
  if (rank <= 1) return 100;
  if (size <= 1) return 0;
  const p = 100 * (1 - Math.log(rank) / Math.log(size));
  return Math.max(2, Math.min(100, Math.round(p)));
}
