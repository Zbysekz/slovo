# AGENTS.md – SLOVO

Instructions for coding agents. `CLAUDE.md` only contains `@AGENTS.md`.

## What this is

"SLOVO" is a Czech word game at https://slovo.zz-doupe.com. The player guesses a secret
word; each guess gets a rank by how close its meaning is to the secret word. Words are
numbered with no daily limit, and a harder mega word changes every week. A personal
project of Zbyšek Zapadlík; it is not a Spacemanic product.

## Standards

Apply the `web-standards` skill where it fits a static public site, with the deviations
in `docs/DECISIONS.md`. A new deviation is written there with the rule ID (`WS-…`).
`docs/DATA-FORMAT.md` is the contract between the generator and the web app: a change to
one side changes the other side and the contract in the same commit.

## Commands

| Command | Does |
|---|---|
| `make install` | Python (uv) and npm dependencies |
| `make lint` | ruff, mypy, ESLint, tsc; fails on any warning |
| `make test` | pytest and vitest |
| `make e2e` | Playwright against the production build with fixture data |
| `make build` | production build into `web/dist` |
| `make generate` | game files from a local bundle, with a dev seed |
| `make run` | `generate`, then the Vite dev server |

Run `make lint test` before every commit.

## Layout

- `generator/`: Python. Vocabulary, word vectors and secret-word lists (one-off), rank files per game (CI).
- `web/`: Vite + strict TypeScript, no framework. The game UI.
- `supabase/`: database migrations and tests (progress, nicknames, statistics of all players).
- `docs/`: data contract, decisions, shared test vectors.
- `.github/workflows/deploy.yml`: checks, migrations, the nightly build and the deploy to GitHub Pages.

## Rules for this project

- Commits: Conventional Commits; commit only the files of the task.
- No new dependency unless a human asks for it.
- No secrets in git. `WORD_SEED` is a GitHub secret; never print it or a secret word.
- Never commit game files, the bundle or anything that shows the order of the secret words.
- No text, image or code from other word games.
