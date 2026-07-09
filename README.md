# 🐾 Read Meow

A cozy, kawaii, dark-mode book tracker. Books are logged by hand into a single
JSON file; the site renders them. No third-party API, no database — just a
static Astro site deployed to GitHub Pages.

**Live:** https://madisonthantu.github.io/read-meow/

> [!WARNING]
> **Everything in this repo is public.** `src/data/books.json` — including every
> `review` and `notes` field — is committed to a public repo and rendered on a
> public page. Don't write anything in a book's notes you wouldn't put on a
> billboard. "Field notes" are a public feature, not a private journal.

## How to log a book

Edit [`src/data/books.json`](src/data/books.json) and add an entry to the
`books` array. Only five fields are required: `id`, `title`, `authors`,
`status`, and `dateAdded`. Everything else is optional — components render
nothing for fields you leave out.

The `"$schema"` key at the top of the file gives you autocomplete and inline
error squiggles in VS Code. If validation ever disagrees with the site, the
site wins — run `npm run validate` to see friendly, per-book errors.

### Copy-paste template

```jsonc
{
  "id": "unique-slug-lowercase-hyphens",   // required · a-z 0-9 - only
  "title": "Book Title",                    // required
  "authors": ["Author Name"],               // required · at least one
  "status": "finished",                     // required · see statuses below
  "dateAdded": "2026-07-09",                // required · YYYY-MM-DD

  "rating": 4.5,                            // 0.5–5 in half-paw steps
  "reads": [                                // one entry per read-through
    { "started": "2026-06-01", "finished": "2026-06-14" }
    // a re-read is just another entry; add "format" to override per read
  ],
  "review": "One or two lines. Public.",
  "notes": "Longer field notes. Also public.",
  "moods": ["cozy", "hopeful"],
  "tags": ["found-family", "space-opera"],  // tropes go here too
  "format": "print",                        // print · ebook · audio
  "favorite": true,
  "cover": "covers/unique-slug.jpg",        // see Covers below
  "isbn": "9780062444134",                  // ISBN-10 or ISBN-13
  "pages": 464,
  "series": { "name": "Series Name", "number": 1 }
}
```

### Statuses

`currently-reading` · `finished` · `paused` · `dnf` · `want-to-read`

A `want-to-read` entry is legitimately just the five required fields.

### Covers

Cover resolution, in order:

1. **`cover` field** — either a full `https://…` URL, or a path to an image
   you've dropped in `public/covers/` (e.g. `"covers/my-slug.jpg"`). Best for
   books you care about — always reliable.
2. **`isbn` field** — if there's no `cover`, the site tries Open Library by
   ISBN. Zero effort, but Open Library doesn't have every cover.
3. **Neither** — a kawaii CSS placeholder with the title. Always looks fine.

## Local development

```bash
nvm use            # Node 22 (see .nvmrc)
npm install
npm run dev        # http://localhost:4321/read-meow/
```

| Command            | What it does                                              |
| ------------------ | --------------------------------------------------------- |
| `npm run dev`      | Dev server (base path `/read-meow/` applies in dev too)   |
| `npm run build`    | Validates `books.json`, then builds to `dist/`            |
| `npm run preview`  | Serve the production build locally                        |
| `npm run validate` | Friendly per-book validation + id-uniqueness check        |
| `npm run schema`   | Regenerate `books.schema.json` (only after editing `src/schemas/book.ts`) |

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`
(`withastro/action` → GitHub Pages). The build validates `books.json` first,
so a malformed hand-edit fails CI before it can break the live site.

## Tech

Astro (static output), TypeScript strict, zero client framework — just a tiny
vanilla script for the Library filter. Data is validated at build time by a Zod
schema ([`src/schemas/book.ts`](src/schemas/book.ts)), the single source of
truth from which `books.schema.json` is generated.
