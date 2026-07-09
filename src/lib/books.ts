import type { Book } from "../schemas/book";

/**
 * Selectors + date helpers over the book list.
 *
 * IMPORTANT: dates are ISO strings ("YYYY-MM-DD"), which sort and compare
 * lexicographically. We never `new Date(iso)`-parse for sort or display —
 * that reintroduces the UTC off-by-one bug. formatDate() splits the string.
 */

const MONTHS = [
	"Jan", "Feb", "Mar", "Apr", "May", "Jun",
	"Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "2024-03-18" -> "Mar 18, 2024". Returns "" for undefined. */
export function formatDate(iso?: string): string {
	if (!iso) return "";
	const [y, m, d] = iso.split("-");
	const month = MONTHS[Number(m) - 1];
	if (!month) return iso; // defensive; schema already guarantees the shape
	return `${month} ${Number(d)}, ${y}`;
}

/** Latest `finished` date across all reads, or undefined if never finished. */
export function lastFinished(book: Book): string | undefined {
	return book.reads
		.map((r) => r.finished)
		.filter((f): f is string => Boolean(f))
		.sort()
		.at(-1);
}

/** Latest `started` date across all reads, or undefined if never started. */
export function lastStarted(book: Book): string | undefined {
	return book.reads
		.map((r) => r.started)
		.filter((s): s is string => Boolean(s))
		.sort()
		.at(-1);
}

/** Currently-reading shelf, most-recently-started first. */
export function currentlyReading(books: Book[]): Book[] {
	return books
		.filter((b) => b.status === "currently-reading")
		.sort((a, b) => (lastStarted(b) ?? "").localeCompare(lastStarted(a) ?? ""));
}

/** Recent Reads shelf: finished books, most-recently-finished first. */
export function recentReads(books: Book[], limit = 8): Book[] {
	return books
		.filter((b) => lastFinished(b) !== undefined)
		.sort((a, b) => (lastFinished(b) ?? "").localeCompare(lastFinished(a) ?? ""))
		.slice(0, limit);
}

/** Favorites shelf, highest-rated first (unrated favorites sort last). */
export function favorites(books: Book[]): Book[] {
	return books
		.filter((b) => b.favorite)
		.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
}
