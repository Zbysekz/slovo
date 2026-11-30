# Data format

The generator (`generator/`) writes static JSON files. The web app (`web/`) reads them. This
file is the contract between the two. A change here is a breaking change for both sides.

All files are UTF-8 JSON. They are served under `/data/` on the site.

## Word normalisation

Both sides normalise a word in the same way before they hash it or look it up:

1. Unicode NFC.
2. Trim white space at both ends.
3. Lower case (`toLocaleLowerCase("cs")` in TS, `str.lower()` in Python).
4. A word is valid only if it matches `^[a-záčďéěíňóřšťúůýž]+$` after steps 1 to 3.
   Anything else (spaces, digits, hyphens, foreign letters) is rejected before lookup.

## `/data/forms.json`

Maps inflected forms to their base word (lemma), so that a guess of "psa" counts as "pes".

```json
{ "v": 1, "forms": { "psa": "pes", "psovi": "pes", "domu": "dům" } }
```

- Only forms that differ from their lemma are listed.
- The client normalises the guess, then replaces it with `forms[guess]` if present.
- The file does not change from day to day (only when the vocabulary is rebuilt).

## `/data/days/<YYYY-MM-DD>.json`

The ranks for one day. The date is the game day in the `Europe/Prague` time zone.

```json
{ "v": 1, "date": "2026-12-01", "size": 38211, "hashLen": 10,
  "ranks": { "547f88e80f": 1, "ee0738ad6d": 2, "...": 38211 } }
```

- Key: the first `hashLen` hex characters of `sha256(utf8(date + "|" + lemma))`.
- Value: rank, from 1 (the secret word) to `size` (the least similar word).
- A lemma whose hash is not in `ranks` is not in the vocabulary: the UI says
  "Tohle slovo neznám".
- Test vectors for the hash: `docs/test-vectors.json`. Both test suites read that file.

The hash only stops a casual look at the file from showing the answer. The vocabulary is
public, so a programmer can find the answer by hashing every word. This is a known limit of
a game without a server (see `docs/DECISIONS.md`).

## `/data/days/<YYYY-MM-DD>.answer.json`

The secret word of a past day. It is published only after that day has ended in Prague.

```json
{ "v": 1, "date": "2026-11-30", "word": "pes" }
```

The UI shows "Včerejší slovo bylo: …" when the file for yesterday exists. When it is missing
(a 404), the UI shows nothing.

## Which files exist on the site

The daily deploy (shortly after midnight in Prague) publishes:

- `days/<today>.json` and `days/<tomorrow>.json` (tomorrow is there so that the game works
  at midnight before the next deploy has run);
- `days/<yesterday>.answer.json`;
- `forms.json`.

Older days are not kept.

## Player progress (Supabase table `public.progress`)

One row per player and game day. `guesses` is a JSON array in the order of entry:

```json
[ { "w": "pes", "r": 1532, "t": "2026-12-01T07:12:03.120Z" } ]
```

- `w`: the lemma (after normalisation and the forms map).
- `r`: its rank on that day.
- `t`: the time of the guess (ISO 8601, UTC).

`solved_at` is set when a guess has rank 1. A merge of two copies (local cache and
Supabase) takes the union of the guesses by `w`, keeps the earliest `t` of each, and is
solved if either copy is solved (the earliest `solved_at`).
