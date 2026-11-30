// Word normalisation, as fixed in docs/DATA-FORMAT.md.

const VALID_WORD = /^[a-záčďéěíňóřšťúůýž]+$/u;

/** Turns raw input into the canonical form: NFC, trimmed, lower case. */
export function normalise(raw: string): string {
  return raw.normalize("NFC").trim().toLocaleLowerCase("cs");
}

/** True when a normalised word has only Czech letters. */
export function isValidWord(word: string): boolean {
  return VALID_WORD.test(word);
}

/** Replaces an inflected form with its base word, if the forms map knows it. */
export function toLemma(word: string, forms: ReadonlyMap<string, string>): string {
  return forms.get(word) ?? word;
}
