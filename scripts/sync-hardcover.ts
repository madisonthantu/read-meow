/**
 * Regenerates src/data/books.json from the user's Hardcover shelves.
 * Hardcover is the source of truth; this mirrors it into Read Meow.
 *
 *   npm run sync
 *
 * Merge policy: Hardcover owns title/authors/status/rating/reads/review/cover/
 * pages/favorite(starred)/dateAdded and the qualitative attributes from
 * cached_tags — moods/genres/tags — plus description and slug.
 * Local-only fields — notes, series, and a locally-set favorite — are PRESERVED
 * across syncs (keyed by hardcoverId). Private notes are never imported.
 *
 * Imports statuses want-to-read + currently-reading + finished (not DNF).
 * The write is reviewed as a git diff before you commit; nothing is pushed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { BookSchema, type Book } from "../src/schemas/book.ts";
import {
	fetchLibrary,
	userBookToBook,
	slugify,
	type LocalOverrides,
} from "../src/lib/hardcover.ts";

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(here, "../src/data/books.json");

// Node loads .env natively; also works if HARDCOVER_API_KEY is already exported.
try {
	process.loadEnvFile(resolve(here, "../.env"));
} catch {
	/* no .env file — rely on an exported env var */
}

function die(msg: string): never {
	console.error(`\n😿 ${msg}\n`);
	process.exit(1);
}

// ---- 1. Read existing books.json to preserve local-only fields ----
const localByHardcoverId = new Map<string, LocalOverrides>();
try {
	const existing = JSON.parse(readFileSync(dataPath, "utf-8")) as { books?: Book[] };
	for (const b of existing.books ?? []) {
		if (!b.hardcoverId) continue;
		localByHardcoverId.set(b.hardcoverId, {
			notes: b.notes,
			favorite: b.favorite || undefined,
			series: b.series,
		});
	}
} catch {
	/* no existing file / first run */
}

// ---- 2. Fetch from Hardcover ----
console.log("😺 fetching your Hardcover shelves…");
let rawBooks;
try {
	rawBooks = await fetchLibrary([1, 2, 3]);
} catch (err) {
	die((err as Error).message);
}
console.log(`   got ${rawBooks.length} books`);

// ---- 3. Map + merge, assigning unique slug ids ----
const usedIds = new Set<string>();
function uniqueId(preferred: string, hardcoverId: string): string {
	// Clean a Hardcover slug (strip UUID-ish tails) or fall back to a title slug.
	let base = preferred.replace(/-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, "");
	base = slugify(base) || `book-${hardcoverId}`;
	let id = base;
	if (usedIds.has(id)) id = `${base}-${hardcoverId}`;
	usedIds.add(id);
	return id;
}

const books: Book[] = [];
const errors: string[] = [];
for (const raw of rawBooks) {
	const hcId = String(raw.book?.id ?? "");
	const id = uniqueId(raw.book?.slug || raw.book?.title || "", hcId);
	const local = localByHardcoverId.get(hcId) ?? {};
	try {
		const book = userBookToBook(raw, id, local);
		const parsed = BookSchema.safeParse(book);
		if (!parsed.success) {
			errors.push(`  • "${book.title}" (${id}): ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
			continue;
		}
		books.push(parsed.data);
	} catch (err) {
		errors.push(`  • ${raw.book?.title ?? "?"}: ${(err as Error).message}`);
	}
}

if (errors.length) {
	die(`Some books failed to map/validate — nothing written:\n${errors.join("\n")}`);
}

// Stable order (by hardcoverId) so re-syncs produce minimal diffs.
books.sort((a, b) => Number(a.hardcoverId) - Number(b.hardcoverId));

// ---- 4. Write ----
const out = { $schema: "./books.schema.json", books };
writeFileSync(dataPath, JSON.stringify(out, null, 2) + "\n");

// ---- 5. Report ----
const byStatus: Record<string, number> = {};
let preserved = 0;
for (const b of books) {
	byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
	if (b.hardcoverId && localByHardcoverId.has(b.hardcoverId)) preserved++;
}
const withCover = books.filter((b) => b.cover).length;
const withRating = books.filter((b) => b.rating).length;
const withDates = books.filter((b) => b.reads.some((r) => r.started || r.finished)).length;
const withMoods = books.filter((b) => b.moods.length).length;
const withGenres = books.filter((b) => b.genres.length).length;
const withDesc = books.filter((b) => b.description).length;

console.log(`\n😻 wrote ${books.length} books to src/data/books.json`);
console.log(`   by status: ${JSON.stringify(byStatus)}`);
console.log(`   covers: ${withCover} · ratings: ${withRating} · with read-dates: ${withDates}`);
console.log(`   moods: ${withMoods} · genres: ${withGenres} · descriptions: ${withDesc}`);
console.log(`   preserved local fields on: ${preserved} book(s)`);
console.log(`\nReview the diff, then commit when you're happy. (Nothing pushed.)`);
