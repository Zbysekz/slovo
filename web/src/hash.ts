// The day-file key: the first hashLen hex digits of sha256(date + "|" + lemma).

/** Returns the hex prefix that keys a word in the day file. */
export async function wordHash(date: string, lemma: string, hashLen: number): Promise<string> {
  const bytes = new TextEncoder().encode(`${date}|${lemma}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  let hex = "";
  for (const b of new Uint8Array(digest)) {
    hex += b.toString(16).padStart(2, "0");
  }
  return hex.slice(0, hashLen);
}
