# Building slovo

## Word bundle (one-off)

The bundle is the vocabulary, its word vectors and the forms map. It is built on a
developer machine and goes up as a GitHub release asset. CI only downloads it.

Put the downloads in their own directory outside the repo (`../slovo-cache` by default):

```bash
mkdir -p ../slovo-cache/kaikki ../slovo-cache/fasttext
curl -L -o ../slovo-cache/kaikki/kaikki.org-dictionary-Czech.jsonl.gz \
  https://kaikki.org/dictionary/Czech/kaikki.org-dictionary-Czech.jsonl.gz
curl -L -o ../slovo-cache/fasttext/cc.cs.300.vec.gz \
  https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.cs.300.vec.gz   # 1.2 GB

cd generator && uv sync --extra vocab && cd ..
make vocab                          # out/vocab: vocab.tsv, forms.json, nouns_auto.txt
make bundle MODEL=fasttext          # out/bundle-fasttext
make select                         # out/select: words_auto.txt, hard_auto.txt
```

Other models, for comparison:

```bash
cd generator && uv sync --extra vocab --extra bge && cd ..
make bundle MODEL=bge               # BAAI/bge-m3, uses the GPU if there is one
OPENAI_API_KEY=... make bundle MODEL=openai
make compare                        # out/compare.md (blind), out/compare.key.txt
```

### Order of the nearest words (one-off)

`rerank.json` in the bundle holds, for each secret word, its nearest words in the order a
language model gave (see `docs/DECISIONS.md`). To score more secret words:

```bash
cd generator
uv run slovo-rerank candidates --bundle ../out/bundle-v3 --secrets ../out/rerank/todo.txt \
  --out ../out/rerank/batch-N      # cand-001.txt ... with 20 words each
```

Give each `cand-NNN.txt` with `generator/data/rerank-prompt.md` to Claude Sonnet, one
batch per agent, and save the answer as `scores-NNN-a.txt` (and `-b.txt` if it is split).
Keep `out/rerank/` out of git: it shows the secret words. Then merge every scored directory
into the bundle and publish it as a new tag:

```bash
uv run slovo-rerank merge --bundle ../out/bundle-v3 --scores ../out/rerank/<dir> ...
```

A batch of 20 words takes about 120 000 tokens.

### Publish the bundle

```bash
make bundle-tar BUNDLE=out/bundle-<model>      # out/bundle.tar.gz
gh release create bundle-v1 out/bundle.tar.gz --title "Word bundle v1" --notes "Model: <model>"
```

A new bundle gets a new tag (`bundle-v2`), and `BUNDLE_TAG` in `deploy.yml` changes in the
same commit. The cache key is the tag, so CI downloads the new bundle once.

### Secret words

`make select` writes two lists to `out/select/`:

- `words_auto.txt`: common nouns for the numbered words;
- `hard_auto.txt`: hard nouns for the weekly mega words, hardest first.

Review them by hand, remove bad words, and save them as `generator/data/words.txt` and
`generator/data/hard.txt`. `generator/data/first.txt` holds the first word games, in order:
easy common words with close neighbours, so that a new player learns the game on them.
The shuffled list follows. A word in both lists is used only as a mega word. When you add
or remove a word, the word of every numbered game (and every week) changes, because the
shuffle is over the whole list. Fix the lists before launch, or accept that the order
changes for players who are part way through.

## GitHub set-up (one-off)

1. Create the repo `slovo` and push `main`.
2. Settings → Pages → Source: **GitHub Actions**. Custom domain: `slovo.zz-doupe.com`,
   then tick **Enforce HTTPS** once the certificate is ready.
3. DNS at Namecheap: `CNAME  slovo  zbysekz.github.io.`
4. Settings → Secrets and variables → Actions:
   - secret `WORD_SEED`: a long random string (`openssl rand -hex 32`);
   - the Supabase variables and secrets in the README table.
5. Publish the bundle (above), then run the workflow once by hand (Actions → Check and
   deploy → Run workflow).

## Supabase set-up (one-off)

1. Create a free project at supabase.com, region **Central EU (Frankfurt)**.
2. Authentication → Sign In / Providers: turn on **Anonymous sign-ins** and **Email**
   (magic link). No other provider is used.
3. Authentication → URL Configuration: Site URL `https://slovo.zz-doupe.com`, redirect URLs
   `https://slovo.zz-doupe.com/**` and `http://localhost:5173/**`.
4. Optional: Authentication → Attack Protection → captcha with Cloudflare Turnstile. Put the
   secret key there, and the site key into the GitHub variable `TURNSTILE_SITE_KEY`.
5. Copy the project URL and the publishable key into the GitHub variables, and the project
   ref into `SUPABASE_PROJECT_REF`. Create an access token (Account → Access Tokens) for
   `SUPABASE_ACCESS_TOKEN`.
6. The next push to `main`, or `gh workflow run deploy.yml`, applies the migrations (`supabase db push`).

## Tests

```bash
make lint test e2e
```

The database tests need the local Supabase stack (Docker):

```bash
npx supabase start
npx supabase test db
npx supabase stop
```

## Pipeline

`.github/workflows/deploy.yml`:

- `check` (every push and pull request): lint, unit tests, browser tests.
- `deploy` (push to `main`, every night at 23:05 UTC, by hand): game files, build, GitHub Pages.
  The run on the night from Sunday to Monday brings the new mega word.
- `migrate` (push to `main` or a run by hand, before `deploy`): `supabase db push`, skipped until `SUPABASE_PROJECT_REF` is set.
