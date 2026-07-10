# 🐾 Read Meow

A cozy, kawaii, dark-mode book tracker. Your reading lives in
[Hardcover](https://hardcover.app/); Read Meow syncs it into a single JSON file
and renders it as a static, themed public page. No database, no fragile
scraping — just a scheduled `sync` and a static Astro site on GitHub Pages.

**Live:** https://madisonthantu.github.io/read-meow/

> [!WARNING]
> **Everything in this repo is public.** `src/data/books.json` — including every
> `review` and `notes` field — is committed to a public repo and rendered on a
> public page. Don't write anything you wouldn't put on a billboard. (Hardcover
> `private_notes` are **never** imported — only public reviews are.)

## How it works

Hardcover is the **source of truth**. You log and rate books in Hardcover's own
app; Read Meow mirrors your shelves.

```
Hardcover shelves  ──►  npm run sync  ──►  src/data/books.json  ──►  git commit + push  ──►  GitHub Pages
```

`npm run sync` regenerates `books.json` from your shelves (want-to-read +
currently-reading + finished). You review the diff and commit — nothing is
pushed automatically, and the build re-validates before it can go live.

### Hardcover owns most fields; a few are curated locally

The sync **overwrites** these from Hardcover every run: `title`, `authors`,
`status`, `rating`, `reads` (dates/format), `review`, `cover`, `pages`,
`favorite` (from Hardcover's ⭐), `dateAdded`.

These are **local-only** and **preserved across syncs** — hand-edit them in
`books.json` and they'll survive (matched by `hardcoverId`):

| Field      | Why it's local |
| ---------- | -------------- |
| `moods`    | your own taxonomy, not Hardcover's |
| `tags`     | tropes/shelves you curate |
| `notes`    | your public "field notes" |
| `series`   | Hardcover's community series data is too noisy to trust |
| `favorite` | a local `true` wins even if the book isn't ⭐'d on Hardcover |

## Setup & sync

The sync needs a Hardcover API token (from your Hardcover account → **Settings →
API**). Put it in a git-ignored `.env`:

```bash
echo "HARDCOVER_API_KEY=Bearer eyJ..." >> .env   # the token as Hardcover gives it
```

Then:

```bash
nvm use            # Node 22 (see .nvmrc)
npm install
npm run sync       # pull Hardcover → books.json  (review the diff before committing)
npm run dev        # http://localhost:4321/read-meow/
```

| Command            | What it does                                                    |
| ------------------ | -------------------------------------------------------------- |
| `npm run sync`     | Regenerate `books.json` from Hardcover (needs `.env`)          |
| `npm run dev`      | Dev server (base path `/read-meow/` applies in dev too)        |
| `npm run build`    | Validates `books.json`, then builds to `dist/`                 |
| `npm run preview`  | Serve the production build locally                             |
| `npm run validate` | Friendly per-book validation + id-uniqueness check             |
| `npm run schema`   | Regenerate `books.schema.json` (only after editing `src/schemas/book.ts`) |

## Data model

Every book validates against a Zod schema
([`src/schemas/book.ts`](src/schemas/book.ts)) — the single source of truth from
which `books.schema.json` is generated. The `"$schema"` key in `books.json`
gives autocomplete + inline squiggles in VS Code. Only `id`, `title`, `authors`,
`status`, and `dateAdded` are required; everything else renders nothing when
absent.

**Statuses:** `currently-reading` · `finished` · `paused` · `dnf` ·
`want-to-read`. (The sync currently imports the first, second, and `finished`
shelves; `paused`/`dnf` are supported by the model but not synced.)

**Covers:** the sync stores Hardcover's cover URL in the `cover` field. If a book
has no cover, the site tries Open Library by `isbn`, then falls back to a kawaii
CSS placeholder. For a custom cover, set it on Hardcover (the sync overwrites the
`cover` field).

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`
(`withastro/action` → GitHub Pages). The build validates `books.json` first, so
a malformed entry fails CI before it can break the live site.

## Tech

Astro (static output), TypeScript strict, zero client framework — just a tiny
vanilla script for the Library filter. Data comes from Hardcover's GraphQL API
via [`src/lib/hardcover.ts`](src/lib/hardcover.ts) and
[`scripts/sync-hardcover.ts`](scripts/sync-hardcover.ts); JSON Schema is
generated with Zod v4's native `toJSONSchema`.
