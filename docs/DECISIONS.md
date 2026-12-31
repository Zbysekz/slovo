# Decisions

Decisions with their reasons, and deviations from the `web-standards` skill with the rule ID.
"slovo" is a personal, public, static web game. It is not a Spacemanic product and is not
reachable from the company network, so the rules that exist to protect company systems or
to carry the company identity do not apply.

## Architecture

- **No server of our own.** GitHub Pages serves the app and the game files. Supabase
  (hosted Postgres) keeps player progress, and the browser talks to it directly. There is
  no backend to patch, scan or keep running.
- **Two kinds of game.** Numbered words (`p1`, `p2`, …) have no daily limit: a player goes
  on to the next word after solving one or giving up. Every player gets the same word for
  the same number, so the statistics of a word mean something. The weekly mega word
  (`w<monday>`) changes at midnight from Sunday to Monday, Prague time, and is chosen from
  harder words. (The first version had one word a day; the owner dropped the daily limit.)
- **Ranks are computed ahead of time.** A GitHub Action writes one rank file per game:
  1000 word games, the mega word of this week and that of next week. It runs every
  night. GitHub starts it 4 to 19 hours late, so the browser itself moves to next week's
  game at midnight on Sunday; it does not wait for the run. (Before, players saw last
  week's mega word until the run came, and a player who had finished it could not type.)
  Next week's word is a week early in a public file, masked like all the others.
- **Rank files are binary.** One 16-bit rank per word index, 57 KB per game. JSON with a
  hash per word was 260 KB per game; 1000 games would not have fitted well on GitHub Pages.
- **The answer is only masked, not secret.** The rank file holds the answer (rank 1), so
  "Vzdát se" can show it without a server. A XOR mask stops a casual look at the file; a
  programmer can still read it. Only a server could stop that, and the game does not need
  that level of protection.
- **Statistics of all players are for fun.** The browser computes the ranks, so a player
  can fake a result. The server functions (`game_stats`, `player_ranking`) return only
  totals, nicknames and counts, never a user id, an e-mail or a guessed word.
- **Word data:** base words and their inflected forms come from the Czech Wiktionary
  (kaikki.org extract, CC BY-SA). The frequency comes from `wordfreq` (CC BY-SA 4.0). The
  Hunspell dictionary was tried and dropped: it mixes inflected forms ("psa", "domu") into
  its base-word list.
- **Word vectors:** fastText cc.cs.300, one vector per base word: the mean of the unit
  vectors of the base form and all its inflected forms. fastText learns one vector per
  written form, and the base form alone carries a lot of grammar: "kniha" was close to
  other feminine nouns and far from "slovník" (rank 1050) or "číst" (943). With the mean
  they are 143 and 35. (`bundle-v1` used the base form only.)
- **The nearest 300 words are ordered by a language model** (`bundle-v3`, `rerank.json`).
  The vectors put words close when they stand in the same place in a sentence, not when
  they belong together: "hrudník" had "hýždě" at rank 2 and "hruď" at 7, "pivo" had
  "limonáda" at 8 and "chmel" at 15. Claude Sonnet scored the 300 nearest words of each
  secret word from 0 to 100 (prompt: `generator/data/rerank-prompt.md`); they take ranks
  2 to 301 by score, and the vectors order the rest. Now "hruď" is 3 and "chmel" 4. Only
  the published words (p1–p1000) and the mega words of two weeks are scored so far; a
  secret word without a list keeps the vector order. It was a one-off run, so the lists are
  fixed and the nightly run does not call any model. The change applies to all games, from
  p1: a game opened again takes the new ranks from its file.
- **A bad secret word is swapped, not removed** (`generator/data/replace.txt`). Removing a
  word from `words.txt` changes the shuffle and with it the word of about half the games.
  The swap is made after the shuffle, so only the one game changes. "ron" became "rozum":
  the vectors knew "ron" only as a foreign word, and its nearest words were noise.
- **Secret words** (`generator/data/words.txt`, `generator/data/hard.txt`) are plain nouns:
  no function words, proper names, vulgar, rare or dated words. Common words are the most
  frequent nouns. Hard words have scattered nearest neighbours, so the ranks help less; the
  most scattered tenth is skipped as noise (abbreviations, foreign words). The lists are
  public; the order comes from the `WORD_SEED` secret. The first 10 words are hand-picked
  easy words (`generator/data/first.txt`), so that a new player does not start on a hard
  word. Adding or removing a word changes
  the order of all games, so the lists are fixed before launch.
- **Schedule keep-alive:** GitHub turns off schedules in a public repo after 60 days
  without a commit. The deploy job turns the workflow on again every day.
- **The start never hangs.** Each data file has 30 s, download included; then the board
  says the network is too slow. Any error on the way to the first word shows on the
  board, not only in the status line, which goes away after 10 s. A saved game in the
  browser that cannot be read is left out (and kept as it is), so it cannot stop the start
  or the sync; the next sync writes the server copy over it.
- **Web app without a framework** (see `WS-LANG-02` below). Bundled Nunito font, no analytics.
- **Dark theme by default**, with a switch in the header; the choice is kept in the browser
  (`slovo:theme`). A 10-line plain script, `web/public/theme-init.js`, applies a saved
  light theme before the first paint, so the page does not flash dark. It is the only
  plain JavaScript (`WS-LANG-03` allows small helper snippets); CSP `script-src 'self'`
  covers it.
- **CSP** is a `<meta>` tag that only the production build adds (`web/build/csp.ts`); the dev
  server injects styles and would break it. It allows the Supabase URL and, if set,
  Cloudflare Turnstile.
- **Accounts:** every player starts as an anonymous Supabase user and may link an e-mail
  address (magic link). There is no Google or other social login: e-mail is enough, and it
  needs no OAuth client to keep. Signing in on another device merges that
  device's local guesses into the account; the old anonymous user stays unused in the
  database. Signing out clears the local cache. Players may set a nickname; other players
  see only the nickname.

## Deviations from web-standards

| Rule | Why it does not apply |
|---|---|
| `WS-UI-01`…`WS-UI-04` | Not a Spacemanic product: own look, no company brand or logo. |
| `WS-ID-01`…`WS-ID-04` | No company login. Players sign in anonymously to Supabase and may link an e-mail address. |
| `WS-HDR-01`, `WS-HDR-02`, `WS-HDR-07` | GitHub Pages cannot set response headers. The CSP is a `<meta>` tag in the built `index.html`; `frame-ancestors` and HSTS cannot be set that way (GitHub Pages sends HSTS for its own HTTPS). |
| `WS-WK-01` | No `security.txt` with the company contact: not a company service. |
| `WS-WK-02` | `robots.txt` allows indexing: a public game wants players. |
| `WS-WK-03`, `WS-API-*`, `WS-DOC-01` | No API of our own. Supabase's API is used through its own client. |
| `WS-IMG-*`, `WS-RUN-*` | No container and no service: static files only. |
| `WS-DATA-04` | The game files and the bundle are static build output, not a data store. Player data is in Postgres (Supabase). |
| `WS-DATA-05` | Progress rows are game state, not business records; the player can delete them (GDPR). |
| `WS-LANG-02` | 5 views (word, mega word, stats, help, account) without Vue. The views share one game component and one data layer; a framework would add more than it saves for a small static game. |
| `WS-LANG-01` | The generator is Python because numpy and the embedding models are Python. It is a build tool, not a service. |
| `WS-REL-02` | No CI release job yet; `cz bump` runs by hand. |
