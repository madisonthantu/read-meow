/**
 * The questionnaire vocabulary — the single source of truth shared by the
 * `/recommend` form (which renders these as controls) and the serverless API
 * (which validates submissions against exactly these values and builds the LLM
 * prompt from them).
 *
 * Every value here is DERIVED FROM THE REAL LIBRARY (Hardcover's community-voted
 * cached_tags in books.json), not invented:
 *   - moods  → the 14 distinct Mood tags present in the data
 *   - genres → a curated slice of the populated Genre tags, with near-synonyms
 *              grouped so one option matches several raw values
 *   - length → data-driven thirds of the page distribution (median ≈ 400p)
 *
 * Plain TypeScript only: no `astro/*`, DOM, or Zod imports, so the Vercel
 * function and the browser form can both import it without dragging extra deps
 * into either bundle. The API builds its Zod enums from the `*` value tuples.
 *
 * Filtering philosophy:
 *   - HARD filters (exclude candidates): pool (status) + length.
 *     Books with no page count are NEVER dropped by the length filter.
 *   - SOFT signal (ranking only, never excludes): moods, genres, pace, liked
 *     book. A book with no genres/moods stays a full candidate — the LLM just
 *     has less to match on.
 */

import type { Status } from "../schemas/book";

export type Option<T extends string> = { value: T; label: string };

// ---- Moods (soft) — the 14 Mood tags that actually occur in the library ----
export const MOODS = [
	"reflective",
	"emotional",
	"sad",
	"dark",
	"challenging",
	"tense",
	"mysterious",
	"adventurous",
	"hopeful",
	"inspiring",
	"funny",
	"informative",
	"lighthearted",
	"relaxing",
] as const;
export type Mood = (typeof MOODS)[number];
export const MOOD_OPTIONS: Option<Mood>[] = MOODS.map((value) => ({
	value,
	label: value.charAt(0).toUpperCase() + value.slice(1),
}));

// ---- Genres (soft) — curated groups. Each option's `match` lists the raw
// books.json genre values that count as it, so "mystery & thriller" also catches
// murder/crime, etc. The tuple is declared `as const` first so `Genre` is a
// literal union and the API can build a Zod enum straight from it.
export const GENRES = [
	"classics",
	"literary-fiction",
	"historical-fiction",
	"science-fiction",
	"fantasy",
	"romance",
	"dystopian",
	"lgbtq",
	"mystery-thriller",
	"horror",
	"adventure",
	"magical-realism",
	"young-adult",
	"war",
	"contemporary",
] as const;
export type Genre = (typeof GENRES)[number];

export interface GenreOption extends Option<Genre> {
	/** raw genre values from books.json that satisfy this option */
	match: string[];
}
const GENRE_LABELS: Record<Genre, string> = {
	classics: "Classics",
	"literary-fiction": "Literary fiction",
	"historical-fiction": "Historical fiction",
	"science-fiction": "Science fiction",
	fantasy: "Fantasy",
	romance: "Romance",
	dystopian: "Dystopian",
	lgbtq: "LGBTQ",
	"mystery-thriller": "Mystery & thriller",
	horror: "Horror",
	adventure: "Adventure",
	"magical-realism": "Magical realism",
	"young-adult": "Young adult",
	war: "War",
	contemporary: "Contemporary",
};
const GENRE_MATCH: Record<Genre, string[]> = {
	classics: ["classics", "classical fiction"],
	"literary-fiction": ["literary fiction", "literary"],
	"historical-fiction": ["historical fiction", "historical", "family saga", "sagas"],
	"science-fiction": ["science fiction", "time travel"],
	fantasy: ["fantasy", "paranormal & urban"],
	romance: ["romance", "hockey romance", "mm romance", "sports romance", "man-woman relationships"],
	dystopian: ["dystopian"],
	lgbtq: ["lgbtq"],
	"mystery-thriller": ["mystery", "thriller", "murder", "crime"],
	horror: ["horror", "gothic horror"],
	adventure: ["adventure"],
	"magical-realism": ["magical realism"],
	"young-adult": ["young adult", "juvenile fiction"],
	war: ["war"],
	contemporary: ["contemporary"],
};
export const GENRE_OPTIONS: GenreOption[] = GENRES.map((value) => ({
	value,
	label: GENRE_LABELS[value],
	match: GENRE_MATCH[value],
}));

/** Raw genre value (from books.json) → the set of curated genre options it satisfies. */
export function genresForBook(rawGenres: string[]): Set<string> {
	const out = new Set<string>();
	for (const opt of GENRE_OPTIONS) {
		if (opt.match.some((m) => rawGenres.includes(m))) out.add(opt.value);
	}
	return out;
}

// ---- Pace (soft) — no page-level pace data exists, so the LLM infers pace from
// the character-driven/plot-driven tags + description (see the API prompt).
export const PACES = ["slow", "steady", "fast", "any"] as const;
export type Pace = (typeof PACES)[number];
export const PACE_OPTIONS: Option<Pace>[] = [
	{ value: "any", label: "No preference" },
	{ value: "slow", label: "Slow & immersive" },
	{ value: "steady", label: "Steady" },
	{ value: "fast", label: "Fast & propulsive" },
];

// ---- Length (hard filter) — even thirds of the real page distribution ----
export const LENGTHS = ["short", "medium", "long", "any"] as const;
export type Length = (typeof LENGTHS)[number];
export const LENGTH_OPTIONS: Option<Length>[] = [
	{ value: "any", label: "No preference" },
	{ value: "short", label: "Short · ≤ 320p" },
	{ value: "medium", label: "Medium · 321–460p" },
	{ value: "long", label: "Long · 460p+" },
];
/** Inclusive page bounds for each concrete length bucket. */
export const LENGTH_BUCKETS: Record<Exclude<Length, "any">, { min: number; max: number }> = {
	short: { min: 0, max: 320 },
	medium: { min: 321, max: 460 },
	long: { min: 461, max: Number.POSITIVE_INFINITY },
};

/**
 * Hard length filter. Unknown page counts (missing/0) are kept, never dropped,
 * so a book is only excluded when we KNOW it falls outside the chosen bucket.
 */
export function lengthMatches(pages: number | undefined, length: Length): boolean {
	if (length === "any") return true;
	if (pages == null || pages <= 0) return true;
	const b = LENGTH_BUCKETS[length];
	return pages >= b.min && pages <= b.max;
}

// ---- Candidate pool (hard filter) — which shelf to draw from; default is want-to-read ----
export const POOLS = ["want-to-read", "finished", "all"] as const;
export type Pool = (typeof POOLS)[number];
export const POOL_OPTIONS: Option<Pool>[] = [
	{ value: "want-to-read", label: "My want-to-read list" },
	{ value: "finished", label: "Books I've finished" },
	{ value: "all", label: "Anything on my shelves" },
];

/** Statuses that belong to a pool. "all" spans every status the library can hold. */
export function poolStatuses(pool: Pool): Status[] {
	switch (pool) {
		case "want-to-read":
			return ["want-to-read"];
		case "finished":
			return ["finished"];
		case "all":
			return ["want-to-read", "currently-reading", "finished", "paused", "dnf"];
	}
}

// ---- The shape a submitted questionnaire takes (validated with Zod in the API) ----
export interface Questionnaire {
	pool: Pool;
	length: Length;
	pace: Pace;
	moods: Mood[];
	genres: Genre[];
	/** id of a book from the user's library to use as a "more like this" seed */
	likedBookId?: string;
}
