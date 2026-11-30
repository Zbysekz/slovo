# SLOVO

A Czech word game: **https://slovo.zz-doupe.com**

You guess a secret word. Each guess gets a rank by how close its meaning is to the secret
word: rank 1 is the word itself, rank 2 is the closest word, and so on. The closer the
rank, the warmer you are. Words are numbered and have no daily limit: solve one (or give
up) and the next one comes. Each week there is also a harder **mega word**, new every
Sunday at midnight, with its own leaderboard.

## Features

- Czech vocabulary of about 28,000 base words. Inflected forms count too ("psa" is "pes").
- Free, no ads, no tracking. You can play without an account.
- Progress is saved. It follows you to other devices once you link Google or an e-mail
  address.
- Statistics of all players: how others did on a word, the mega word leaderboard, and a
  ranking by solved words. Players appear under a nickname, never their e-mail.
- Own statistics, and a result to share without spoilers.

## How it works

- `generator/` (Python) turns a Czech word list into word vectors once. A GitHub Action
  uses them to rank every word against each secret word, and writes one small binary file
  per game.
- `web/` (TypeScript, Vite) is the game. GitHub Pages serves it with the game files.
- `supabase/` holds the database schema for player progress, nicknames and the statistics
  of all players. The browser talks to Supabase directly; access rules in the database let
  each player see only their own rows, and the statistics functions return only totals and
  nicknames.

The data files are described in [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md). The reasons
behind the design are in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it locally

Needs Python 3.12 with [uv](https://docs.astral.sh/uv/), Node.js 24 and a word bundle (see
[BUILDING.md](BUILDING.md)).

```bash
make install
make run        # game files with a dev seed, then http://localhost:5173
```

Without Supabase settings the game saves progress only in the browser.

## Configuration

| Variable | Where | What |
|---|---|---|
| `WORD_SEED` | GitHub secret | Decides the order of the secret words and mega words. Keep it secret. |
| `SUPABASE_URL` | GitHub variable → `VITE_SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | GitHub variable → `VITE_SUPABASE_PUBLISHABLE_KEY` | Public (anon) key; the database rules protect the data. |
| `TURNSTILE_SITE_KEY` | GitHub variable → `VITE_TURNSTILE_SITE_KEY` | Optional. Cloudflare Turnstile captcha for new anonymous players. |
| `SUPABASE_PROJECT_REF` | GitHub variable | For `supabase db push` in CI. |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | GitHub secrets | For `supabase db push` in CI. |

## Deployment and data

The `deploy.yml` workflow runs on every push to `main` and every night. It checks the code,
applies the database migrations, writes the game files, builds the app and deploys it to
GitHub Pages. The run on the night from Sunday to Monday brings the new mega word.
Set-up steps: [BUILDING.md](BUILDING.md).

Data lives in two places:
- **Supabase** (EU, Frankfurt): tables `public.progress` (one row per player and game) and
  `public.profiles` (nicknames). Players can delete their own data in the game.
- **GitHub release `bundle-v1`**: the word bundle (words, vectors, forms). It is built
  once and does not change from game to game.

## Licences

Word data: Czech Wiktionary via kaikki.org (CC BY-SA), wordfreq (CC BY-SA 4.0), fastText
vectors (CC BY-SA 3.0). The code and data of other word games are not used.
