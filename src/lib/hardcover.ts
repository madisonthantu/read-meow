import type { Book, Format, Read, Status } from "../schemas/book";

/**
 * Hardcover GraphQL client + mappers. Hardcover is Read Meow's source of truth:
 * `npm run sync` reads the user's shelves through here and regenerates books.json.
 *
 * Only ever used from Node scripts (never imported by an .astro component), so
 * reading the API key from the environment here is safe — it is never bundled
 * into the public site.
 */

const ENDPOINT = "https://api.hardcover.app/v1/graphql";

// Hardcover status_id -> our Status. 4 (paused) is included for completeness
// even though the current library has none.
const STATUS_BY_ID: Record<number, Status> = {
	1: "want-to-read",
	2: "currently-reading",
	3: "finished",
	4: "paused",
	5: "dnf",
};

// Hardcover reading_format_id -> our Format.
const FORMAT_BY_ID: Record<number, Format> = {
	1: "print",
	2: "audio",
	4: "ebook",
};

function authHeader(): string {
	const raw = process.env.HARDCOVER_API_KEY;
	if (!raw) {
		throw new Error(
			"HARDCOVER_API_KEY is not set. Add it to .env (see README) before running sync.",
		);
	}
	return raw.startsWith("Bearer ") ? raw : `Bearer ${raw}`;
}

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
	const res = await fetch(ENDPOINT, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: authHeader() },
		body: JSON.stringify({ query, variables }),
	});
	if (!res.ok) throw new Error(`Hardcover API HTTP ${res.status}`);
	const json = (await res.json()) as { data?: T; errors?: unknown };
	if (json.errors) throw new Error(`Hardcover API errors: ${JSON.stringify(json.errors)}`);
	if (!json.data) throw new Error("Hardcover API returned no data");
	return json.data;
}

// ---- Raw shapes returned by the query below ----
interface RawContribution {
	contribution: string | null;
	author: { name: string | null } | null;
}
interface RawSeries {
	position: number | null;
	featured: boolean | null;
	series: { name: string | null } | null;
}
interface RawRead {
	started_at: string | null;
	finished_at: string | null;
	edition: { reading_format_id: number | null } | null;
}
// One entry inside a cached_tags category array.
interface RawTag {
	tag?: string | null;
	count?: number | null;
}
// Hardcover's cached_tags: { Tag: [...], Mood: [...], Genre: [...], "Content Warning": [...] }
type RawCachedTags = Record<string, RawTag[]> | null;
export interface RawUserBook {
	status_id: number;
	rating: number | null;
	starred: boolean | null;
	review: string | null;
	date_added: string | null;
	book: {
		id: number;
		title: string;
		slug: string | null;
		pages: number | null;
		description: string | null;
		cached_tags: RawCachedTags;
		contributions: RawContribution[] | null;
		book_series: RawSeries[] | null;
		image: { url: string | null } | null;
	} | null;
	user_book_reads: RawRead[] | null;
}

const LIBRARY_QUERY = `
query Library($statuses: [Int!]!, $limit: Int!) {
  me {
    user_books(where: { status_id: { _in: $statuses } }, limit: $limit) {
      status_id
      rating
      starred
      review
      date_added
      book {
        id
        title
        slug
        pages
        description
        cached_tags
        contributions { contribution author { name } }
        book_series { position featured series { name } }
        image { url }
      }
      user_book_reads(order_by: { started_at: asc_nulls_last }) {
        started_at
        finished_at
        edition { reading_format_id }
      }
    }
  }
}`;

/** Fetch the user's shelves for the given statuses (default: want-to-read, reading, finished). */
export async function fetchLibrary(statuses: number[] = [1, 2, 3]): Promise<RawUserBook[]> {
	const data = await gql<{ me: { user_books: RawUserBook[] }[] }>(LIBRARY_QUERY, {
		statuses,
		limit: 1000,
	});
	return data.me[0]?.user_books ?? [];
}

// ---- Mapping ----

function slugify(s: string): string {
	return s
		.toLowerCase()
		.replace(/&/g, "and")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

// Hardcover's contribution roles are inconsistent: a primary author may be null
// or a compound like "Author/Narrator", while secondary contributors are labelled
// "Translator"/"Editor"/etc. Keep null + anything author-ish; drop known secondary
// roles; keep unknown roles (safer to over-include than lose the author).
function isAuthorRole(role: string | null): boolean {
	if (role == null) return true;
	if (/author/i.test(role)) return true;
	if (/translat|illustrat|editor|narrat|foreword|introduction|preface|contributor|cover/i.test(role)) {
		return false;
	}
	return true;
}

function primaryAuthors(contributions: RawContribution[] | null): string[] {
	const all = (contributions ?? [])
		.map((c) => ({ role: c.contribution, name: c.author?.name }))
		.filter((c): c is { role: string | null; name: string } => Boolean(c.name));
	const authors = all.filter((c) => isAuthorRole(c.role)).map((c) => c.name);
	// Fall back to every named contributor rather than emit "Unknown".
	const chosen = authors.length ? authors : all.map((c) => c.name);
	return [...new Set(chosen)];
}

// ---- cached_tags extraction ----
// Hardcover tags carry community vote counts. Prefer consensus (count >= min);
// if a book has none that strong, fall back to any voted (count >= 1) so sparse
// books still get something. Values are lowercased for a consistent vocabulary.
function extractTags(
	cached: RawCachedTags,
	category: string,
	opts: { min: number; cap: number; normalize?: (s: string) => string | null },
): string[] {
	const items = (cached?.[category] ?? [])
		.map((t) => ({ name: String(t.tag ?? "").trim().toLowerCase(), count: Number(t.count ?? 0) }))
		.filter((t) => t.name);
	const strong = items.filter((t) => t.count >= opts.min);
	const pool = (strong.length ? strong : items.filter((t) => t.count >= 1)).sort((a, b) => b.count - a.count);

	const seen = new Set<string>();
	const out: string[] = [];
	for (const t of pool) {
		const name = opts.normalize ? opts.normalize(t.name) : t.name;
		if (!name || seen.has(name)) continue; // normalize() returning null drops the tag
		seen.add(name);
		out.push(name);
		if (out.length >= opts.cap) break;
	}
	return out;
}

// Genre cleanup: drop too-generic buckets and collapse a few synonyms so the
// derived questionnaire vocabulary stays tight.
const GENRE_DROP = new Set([
	"fiction",
	"general",
	"general fiction",
	"genre fiction",
	"literature",
	"literature & fiction",
	"fiction & literature",
]);
const GENRE_SYNONYMS: Record<string, string> = {
	"sci-fi": "science fiction",
	scifi: "science fiction",
	literary: "literary fiction",
	ya: "young adult",
	"lgbtq+": "lgbtq",
	lgbt: "lgbtq",
};
function normalizeGenre(s: string): string | null {
	const mapped = GENRE_SYNONYMS[s] ?? s;
	return GENRE_DROP.has(mapped) ? null : mapped;
}

function mapRead(r: RawRead): Read | null {
	const read: Read = {};
	if (r.started_at) read.started = r.started_at;
	if (r.finished_at) read.finished = r.finished_at;
	const fmt = r.edition?.reading_format_id != null ? FORMAT_BY_ID[r.edition.reading_format_id] : undefined;
	if (fmt) read.format = fmt;
	// Drop reads that carry no information at all.
	return read.started || read.finished || read.format ? read : null;
}

function today(): string {
	const d = new Date();
	const p = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Local-only fields that a sync must preserve from the existing entry (Hardcover doesn't own these). */
export interface LocalOverrides {
	notes?: string; // hand-written "field notes"
	favorite?: boolean; // a locally-set favorite wins even if not starred on Hardcover
	series?: Book["series"]; // Hardcover series data is too noisy to trust; curate locally
}

/**
 * Map a Hardcover user_book to our Book, merging in local-only fields from a
 * previous sync so hand-curated moods/tags/notes/favorites survive.
 */
export function userBookToBook(raw: RawUserBook, id: string, local: LocalOverrides = {}): Book {
	const b = raw.book;
	if (!b) throw new Error(`user_book (id ${id}) has no book`);

	const authors = primaryAuthors(b.contributions);
	const reads = (raw.user_book_reads ?? [])
		.map(mapRead)
		.filter((r): r is Read => r !== null);

	// latest read's format doubles as the book-level format for the meta line
	const latestFormat = reads.filter((r) => r.format).at(-1)?.format;

	// Qualitative attributes come from Hardcover's community-voted cached_tags.
	const cached = b.cached_tags ?? null;
	const moods = extractTags(cached, "Mood", { min: 2, cap: 6 });
	const genres = extractTags(cached, "Genre", { min: 2, cap: 4, normalize: normalizeGenre });
	const tags = extractTags(cached, "Tag", { min: 2, cap: 6 });

	const book: Book = {
		id,
		title: b.title,
		authors: authors.length ? authors : ["Unknown"],
		status: STATUS_BY_ID[raw.status_id] ?? "want-to-read",
		reads,
		moods,
		genres,
		tags,
		favorite: Boolean(raw.starred) || Boolean(local.favorite),
		dateAdded: raw.date_added ?? today(),
		hardcoverId: String(b.id),
	};

	const rating = raw.rating != null ? Math.round(raw.rating * 2) / 2 : 0;
	if (rating >= 0.5) book.rating = Math.min(rating, 5);
	if (raw.review && raw.review.trim()) book.review = raw.review.trim();
	if (local.notes) book.notes = local.notes;
	const description = b.description?.trim();
	if (description) book.description = description;
	if (latestFormat) book.format = latestFormat;
	if (b.image?.url) book.cover = b.image.url;
	if (b.pages && b.pages > 0) book.pages = b.pages;
	// series is curated locally (Hardcover's data is unreliable), preserved across syncs
	if (local.series) book.series = local.series;
	if (b.slug) book.hardcoverSlug = b.slug;

	return book;
}

export { slugify, STATUS_BY_ID };
