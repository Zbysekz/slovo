# Decisions

Decisions with their reasons, and deviations from the `web-standards` skill with the rule ID.
"slovo" is a personal, public, static web game. It is not a Spacemanic product and is not
reachable from the company network, so the rules that exist to protect company systems or
to carry the company identity do not apply.

## Architecture

- **No server of our own.** GitHub Pages serves the app and the day files. Supabase
  (hosted Postgres) keeps player progress, and the browser talks to it directly. There is
  no backend to patch, scan or keep running.
- **Ranks are computed ahead of time.** A GitHub Action writes the files for today and
  tomorrow just after midnight in Prague. Only those days are on the site.
- **The answer is only hashed, not secret.** The vocabulary is public, so a programmer can
  find the day's word by hashing every word. Only a server can stop that, and the game
  does not need that level of protection. The hash stops a casual look at the file.
- **No leaderboard.** The browser computes the rank, so a score could be faked.
- **Word data:** base words and their inflected forms come from the Czech Wiktionary
  (kaikki.org extract, CC BY-SA). The frequency comes from `wordfreq` (CC BY-SA 4.0). The
  Hunspell dictionary was tried and dropped: it mixes inflected forms ("psa", "domu") into
  its base-word list.
- **Secret words** are ~3000 common nouns, chosen by frequency and filtered automatically
  (no function words, no vulgar, rare or dated words). The list is public; the order of the
  days comes from the `WORD_SEED` secret. A person reviews the list once by hand.
- **Day boundary** is midnight `Europe/Prague`. The schedule runs at 23:05 UTC (00:05 in
  winter, 01:05 in summer). Tomorrow's file is already on the site, so the game works at
  midnight before the run.
- **Schedule keep-alive:** GitHub turns off schedules in a public repo after 60 days
  without a commit. The deploy job turns the workflow on again every day.
- **Web app without a framework:** 4 views (game, stats, help, account), so strict
  TypeScript without Vue (`WS-LANG-02` allows it below 5 views). Bundled Nunito font, no
  analytics.
- **CSP** is a `<meta>` tag that only the production build adds (`web/build/csp.ts`); the dev
  server injects styles and would break it. It allows the Supabase URL and, if set,
  Cloudflare Turnstile.
- **Accounts:** every player starts as an anonymous Supabase user. Linking Google needs
  "manual identity linking" turned on in Supabase. Signing in on another device merges that
  device's local guesses into the account; the old anonymous user stays unused in the
  database. Signing out clears the local cache.
- **Game number** 1 is `FIRST_DAY` in `web/src/day.ts`. Set it to the launch day.

## Deviations from web-standards

| Rule | Why it does not apply |
|---|---|
| `WS-UI-01`…`WS-UI-04` | Not a Spacemanic product: own look, no company brand or logo. |
| `WS-ID-01`…`WS-ID-04` | No company login. Players sign in anonymously to Supabase and may link Google or an e-mail address. |
| `WS-HDR-01`, `WS-HDR-02`, `WS-HDR-07` | GitHub Pages cannot set response headers. The CSP is a `<meta>` tag in the built `index.html`; `frame-ancestors` and HSTS cannot be set that way (GitHub Pages sends HSTS for its own HTTPS). |
| `WS-WK-01` | No `security.txt` with the company contact: not a company service. |
| `WS-WK-02` | `robots.txt` allows indexing: a public game wants players. |
| `WS-WK-03`, `WS-API-*`, `WS-DOC-01` | No API of our own. Supabase's API is used through its own client. |
| `WS-IMG-*`, `WS-RUN-*` | No container and no service: static files only. |
| `WS-DATA-04` | The day files and the bundle are static build output, not a data store. Player data is in Postgres (Supabase). |
| `WS-DATA-05` | Progress rows are game state, not business records; the player can delete them (GDPR). |
| `WS-LANG-01` | The generator is Python because numpy and the embedding models are Python. It is a build tool, not a service. |
| `WS-REL-02` | No CI release job yet; `cz bump` runs by hand. |
