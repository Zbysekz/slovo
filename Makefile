# The one entry point for the generator (Python) and the web app (TypeScript).
# `make help` lists the targets.

GEN      := cd generator && uv run
CACHE    ?= ../slovo-cache
KAIKKI   ?= $(CACHE)/kaikki/kaikki.org-dictionary-Czech.jsonl.gz
FASTTEXT ?= $(CACHE)/fasttext/cc.cs.300.vec.gz
MODEL    ?= fasttext
BUNDLE   ?= out/bundle-$(MODEL)
# Local runs use a fixed seed. The real seed is the WORD_SEED secret of the repo.
DEV_SEED ?= local-development-seed
# Number of word games to publish.
COUNT    ?= 1000

.PHONY: help install lint test build run generate e2e vocab bundle select bundle-tar compare clean

help:
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed 's/:.*## /\t/'

install: ## install the Python and npm dependencies
	cd generator && uv sync --locked
	cd web && npm ci

lint: ## lint and type-check both parts
	cd generator && uv run ruff check . && uv run ruff format --check . && uv run mypy
	cd web && npm run lint && npm run typecheck

test: ## unit tests of both parts
	cd generator && uv run pytest -q
	cd web && npm test

build: ## production build of the web app into web/dist
	cd web && npm run build

e2e: ## browser tests against the production build (fixture data)
	cd web && npm run e2e

generate: ## data files (word games, mega word) from $(BUNDLE), into web/public/data
	cd generator && WORD_SEED=$(DEV_SEED) uv run slovo-games --bundle ../$(BUNDLE) \
		--words data/words.txt --hard data/hard.txt --first data/first.txt --replace data/replace.txt --count $(COUNT) \
		--out ../web/public/data

run: generate ## run the app locally with real data on http://localhost:5173
	cd web && npm run dev

vocab: ## one-off: vocabulary and forms map from the Wiktionary extract
	$(GEN) slovo-vocab --kaikki ../$(KAIKKI) --out ../out/vocab

bundle: ## one-off: bundle for MODEL=fasttext|bge|openai
	$(GEN) slovo-embed --vocab ../out/vocab --model $(MODEL) --vec ../$(FASTTEXT) --out ../$(BUNDLE)

select: ## one-off: common and hard secret words into out/select, to review into generator/data
	$(GEN) slovo-select --bundle ../$(BUNDLE) --nouns ../out/vocab/nouns_auto.txt --out ../out/select

bundle-tar: ## pack $(BUNDLE) for the GitHub release asset
	tar -C $(BUNDLE) -czf out/bundle.tar.gz words.txt vectors.f16.npy forms.json meta.json \
		$(notdir $(wildcard $(BUNDLE)/rerank.json))

compare: ## one-off: blind check of the fastText and BGE bundles
	$(GEN) slovo-compare --bundle ../out/bundle-fasttext --bundle ../out/bundle-bge \
		--candidates data/words.txt --out ../out/compare.md

clean:
	rm -rf web/dist web/public/data generator/.mypy_cache generator/.ruff_cache generator/.pytest_cache
