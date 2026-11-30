// Rank bands: how hot a guess is.

export type Band = "win" | "hot" | "near" | "warm" | "cold";

// Up to about rank 30 the words are close in meaning. Further out they are only loose
// links ("auto" and "zvíře"), so they get a milder icon than the fire.
export const HOT_MAX = 30;
export const NEAR_MAX = 300;
export const WARM_MAX = 1500;

export function bandOf(rank: number): Band {
  if (rank === 1) return "win";
  if (rank <= HOT_MAX) return "hot";
  if (rank <= NEAR_MAX) return "near";
  if (rank <= WARM_MAX) return "warm";
  return "cold";
}

/** The icon of a band. The bars and the share text use the same icons. */
export const BAND_ICON: Readonly<Record<Band, string>> = {
  win: "🎯",
  hot: "🔥",
  near: "♨️",
  warm: "🌡️",
  cold: "🧊",
};

/** A short word for a band, for screen readers. */
export const BAND_LABEL: Readonly<Record<Band, string>> = {
  win: "uhodnuto",
  hot: "hoří",
  near: "přihořívá",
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
