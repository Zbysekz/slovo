# AGENTS.md – slovo

Instructions for coding agents. `CLAUDE.md` only contains `@AGENTS.md`.

## What this is

"slovo" is a daily Czech word game at https://slovo.zz-doupe.com. The player guesses the
secret word of the day. Each guess gets a rank by how close its meaning is to the secret
word. A personal project of Zbyšek Zapadlík; it is not a Spacemanic product.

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
| `make generate` | day files from a local bundle, with a dev seed |
| `make run` | `generate`, then the Vite dev server |

Run `make lint test` before every commit.

## Layout

- `generator/`: Python. Vocabulary, word vectors (one-off), daily rank files (CI).
- `web/`: Vite + strict TypeScript, no framework. The game UI.
- `supabase/`: database migrations and tests (player progress).
- `docs/`: data contract, decisions, shared test vectors.
- `.github/workflows/deploy.yml`: checks, the daily build and the deploy to GitHub Pages.

## Rules for this project

- Commits: Conventional Commits; commit only the files of the task.
- No new dependency unless a human asks for it.
- No secrets in git. `WORD_SEED` is a GitHub secret; never print it or a future day's word.
- Never commit day files, the bundle or anything that shows a future secret word.
- No text, image or code from other word games.
