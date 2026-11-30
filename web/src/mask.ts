// The rank files are masked (docs/DATA-FORMAT.md): byte i is XORed with byte i mod 32 of
// sha256("slovo|" + id). The mask hides the answer from a casual look, nothing more.

/** The 32-byte mask of a game. */
export async function maskKey(id: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`slovo|${id}`));
  return new Uint8Array(digest);
}

/** XORs the bytes with the key, repeated. The same call masks and unmasks. */
export function xorBytes(bytes: Uint8Array, key: Uint8Array): Uint8Array {
  if (key.length === 0) throw new Error("Prázdný klíč masky.");
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = (bytes[i] ?? 0) ^ (key[i % key.length] ?? 0);
  return out;
}

/** Reads unmasked bytes as unsigned 16-bit little-endian numbers. */
export function readRanks(bytes: Uint8Array): Uint16Array {
  if (bytes.length % 2 !== 0) throw new Error("Soubor s pořadím má lichou délku.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ranks = new Uint16Array(bytes.length / 2);
  for (let i = 0; i < ranks.length; i++) ranks[i] = view.getUint16(i * 2, true);
  return ranks;
}

/** Writes ranks as unsigned 16-bit little-endian bytes (for tests and fixtures). */
export function writeRanks(ranks: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(ranks.length * 2);
  const view = new DataView(bytes.buffer);
  ranks.forEach((r, i) => {
    view.setUint16(i * 2, r, true);
  });
  return bytes;
}
