/**
 * The trusted catalog. books.json is our own data, so it's imported directly
 * (no per-request validation) and is the ONLY source of book ids the API will
 * ever return — the LLM can only choose from candidates built here.
 *
 * Hard filters live here: pool (status) and length. Everything else (moods,
 * genres, pace, liked book) is soft signal handled in the prompt, so a book is
 * never dropped for lacking qualitative tags.
 */
import type { Book } from "../../src/schemas/book";
import {
	lengthMatches,
	poolStatuses,
	genresForBook,
	type Pool,
	type Length,
} from "../../src/lib/recommend-options";
import booksFile from "../../src/data/books.json";

const BOOKS = (booksFile as { books: Book[] }).books;

/** Trimmed book shape handed to the LLM — enough to reason over, lean on tokens. */
export interface Candidate {
	id: string;
	title: string;
	authors: string[];
	pages?: number;
	moods: string[];
	/** curated genre options this book satisfies (may be empty) */
	genres: string[];
	/** tropes incl. character-driven / plot-driven signal used for pace */
	tags: string[];
	description?: string;
}

const DESC_CAP = 320;

function truncate(s: string, n: number): string {
	if (s.length <= n) return s;
	return s.slice(0, n).replace(/\s+\S*$/, "").trimEnd() + "…";
}

function toCandidate(b: Book): Candidate {
	return {
		id: b.id,
		title: b.title,
		authors: b.authors,
		pages: b.pages,
		moods: b.moods,
		genres: [...genresForBook(b.genres)],
		tags: b.tags,
		description: b.description ? truncate(b.description, DESC_CAP) : undefined,
	};
}

/** Look up a book by id (e.g. to resolve the "liked book" seed). */
export function getBook(id: string): Book | undefined {
	return BOOKS.find((b) => b.id === id);
}

/** Apply the hard filters and shape the survivors into LLM candidates. */
export function buildCandidates(pool: Pool, length: Length): Candidate[] {
	const statuses = new Set(poolStatuses(pool));
	return BOOKS.filter((b) => statuses.has(b.status))
		.filter((b) => lengthMatches(b.pages, length))
		.map(toCandidate);
}
