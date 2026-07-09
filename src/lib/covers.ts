import type { Book } from "../schemas/book";
import { withBase } from "./url";

/**
 * Resolves a cover image URL for a book, in priority order:
 *   1. book.cover — a full https URL (used as-is) or a public/ path (base-prefixed)
 *   2. book.isbn  — Open Library cover by ISBN (?default=false so a miss 404s
 *      instead of returning a blank 1x1, letting CoverImage swap in the placeholder)
 *   3. null       — CoverImage renders the kawaii CSS placeholder
 */
export function resolveCover(book: Book): string | null {
	if (book.cover) {
		if (/^https?:\/\//.test(book.cover)) return book.cover;
		return withBase(book.cover);
	}
	if (book.isbn) {
		return `https://covers.openlibrary.org/b/isbn/${book.isbn}-M.jpg?default=false`;
	}
	return null;
}
