# Data format (version 2)

The generator (`generator/`) writes static files. The web app (`web/`) reads them. Supabase
keeps player progress. This file is the contract between the three. A change here is a
breaking change for all sides.

## Games

There are two kinds of game. Each has a **game id**:

| Kind | Id | Example | Available |
|---|---|---|---|
| Word (no limit) | `p<n>`, n from 1 | `p1`, `p2`, `p37` | all published words, at any time |
| Weekly mega word | `w<monday>` | `w2026-11-30` | from Monday 00:00 to Sunday 24:00, `Europe/Prague` |

- Words are numbered. Every player gets the same word for the same number. A player plays
  them in order: the next word is the lowest number that the player has not finished.
  Finished means solved or given up.
- The mega word changes at midnight from Sunday to Monday (Prague time). Its id is the date
  of the Monday that starts its week. Mega words are chosen from harder words.

## Word normalisation

Both sides normalise a word in the same way before they look it up:

1. Unicode NFC.
2. Trim white space at both ends.
3. Lower case (`toLocaleLowerCase("cs")` in TS, `str.lower()` in Python).
4. A word is valid only if it matches `^[a-záčďéěíňóřšťúůýž]+$` after steps 1 to 3.
   Anything else is rejected before lookup.

## Files under `/data/`

### `/data/words.json`

The vocabulary, in a fixed order. The index of a word in this list is its **word index**.

```json
{ "v": 2, "words": ["být", "mít", "pes", "..."] }
```

### `/data/forms.json`

Maps inflected forms to their base word, so that a guess of "psa" counts as "pes".

```json
{ "v": 2, "forms": { "psa": "pes", "psovi": "pes", "domu": "dům" } }
```

The client normalises the guess, then replaces it with `forms[guess]` if present. If the
result differs from what the player typed, the UI says so ("„ruce“ beru jako „ruka“").

### `/data/games.json`

What is published now.

```json
{ "v": 2, "words": 1000, "week": "2026-11-30", "lastWeek": "2026-11-23", "nextWeek": "2026-12-07" }
```

- `words`: the highest published word number. Words `p1` to `p<words>` exist.
- `week`: the Monday of the current mega word on the day of the nightly run. `lastWeek`:
  the Monday of the previous one, whose answer file exists.
- `nextWeek`: the Monday of next week's mega word, whose game file is out already.
  GitHub starts the nightly run hours late, so the client picks the week by the Prague
  clock: from midnight on Sunday it plays `nextWeek`, and takes the previous answer from
  rank 1 of the `week` game file. Older files have no `nextWeek`; the client then plays
  `week`.

### `/data/games/<id>.bin`

The ranks of one game: `p17.bin`, `w2026-11-30.bin`.

- Content: one unsigned 16-bit little-endian number per word index, in the order of
  `words.json`. The number is the rank of that word: 1 is the secret word, 2 the closest
  word, up to the size of the vocabulary.
- The bytes are masked: byte `i` of the file is XORed with byte `i mod 32` of
  `sha256(utf8("slovo|" + id))`. The client applies the same XOR to read it.
- The client gets the secret word as the word whose rank is 1. "Vzdát se" shows it.

The mask stops a casual look at the file, not a determined one. Without a server, the
secret word cannot be hidden from a programmer (see `docs/DECISIONS.md`).

### `/data/games/w<monday>.answer.json`

The secret word of the previous week, published once that week has ended.

```json
{ "v": 2, "id": "w2026-11-23", "word": "pes" }
```

## Player progress (Supabase table `public.progress`)

One row per player and game:

| Column | Type | Note |
|---|---|---|
| `user_id` | uuid | the player |
| `game` | text | game id, `p<n>` or `w<YYYY-MM-DD>` |
| `guesses` | jsonb | `[{ "w": "pes", "r": 1532, "t": "2026-12-01T07:12:03.120Z" }]`, in order of entry |
| `solved_at` | timestamptz | set when a guess has rank 1 |
| `gave_up_at` | timestamptz | set when the player gave up |
| `updated_at` | timestamptz | set by the server |

- `w`: the base word (after normalisation and the forms map). `r`: its rank. `t`: time
  of the guess (ISO 8601, UTC).
- A game is **finished** when `solved_at` or `gave_up_at` is set. A player who gave up
  cannot solve the game later (the answer was shown).
- Merge of two copies (local cache and Supabase): the union of the guesses by `w`, keeping
  the earliest `t`; `solved_at` and `gave_up_at` are each the earliest of the two.

## Nicknames (Supabase table `public.profiles`)

`user_id`, `nickname` (3 to 20 letters, digits, spaces, `_ . -`; no space at either end;
unique without regard to case). Other players see only the nickname.

## Statistics of all players (Supabase functions)

Both functions run on the server and return JSON. They never return a user id, an e-mail
or a guessed word.

`public.game_stats(p_game text)`: one game.

```json
{ "game": "w2026-11-30", "players": 12, "solved": 7, "gaveUp": 2, "averageGuesses": 41.3,
  "buckets": [1, 2, 2, 1, 1],
  "top": [{ "nickname": "Béčko", "guesses": 9, "place": 1, "me": false }],
  "me": { "guesses": 30, "place": 4 } }
```

- `buckets`: solvers with 1–10, 11–25, 26–50, 51–100 and more than 100 guesses.
- `top`: the 10 solvers with the fewest guesses. `nickname` is "Anonymní hráč" when unset.
- `me`: the calling player's place, or `null` if not solved.

`public.player_ranking()`: words (`p…` games) solved per player, over all time.

```json
{ "players": 40,
  "top": [{ "nickname": "Béčko", "solved": 120, "place": 1, "me": false }],
  "me": { "solved": 12, "place": 17 } }
```
