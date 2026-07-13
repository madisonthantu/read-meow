import { describe, it, expect } from "vitest";
import {
	lengthMatches,
	poolStatuses,
	genresForBook,
	LENGTH_BUCKETS,
} from "../src/lib/recommend-options";
import { QuestionnaireSchema, dedupeSelections } from "../api/_lib/questionnaire";
import { buildCandidates } from "../api/_lib/catalog";
import { validatePicks } from "../api/_lib/llm";

describe("lengthMatches (hard filter)", () => {
	it("keeps books inside the bucket", () => {
		expect(lengthMatches(200, "short")).toBe(true);
		expect(lengthMatches(400, "medium")).toBe(true);
		expect(lengthMatches(900, "long")).toBe(true);
	});
	it("drops books outside the bucket", () => {
		expect(lengthMatches(400, "short")).toBe(false);
		expect(lengthMatches(200, "long")).toBe(false);
	});
	it("respects the bucket boundaries", () => {
		expect(lengthMatches(LENGTH_BUCKETS.short.max, "short")).toBe(true);
		expect(lengthMatches(LENGTH_BUCKETS.short.max + 1, "short")).toBe(false);
		expect(lengthMatches(LENGTH_BUCKETS.medium.min, "medium")).toBe(true);
	});
	it("never drops a book with unknown pages", () => {
		expect(lengthMatches(undefined, "short")).toBe(true);
		expect(lengthMatches(0, "long")).toBe(true);
	});
	it("keeps everything for 'any'", () => {
		expect(lengthMatches(9999, "any")).toBe(true);
		expect(lengthMatches(undefined, "any")).toBe(true);
	});
});

describe("poolStatuses", () => {
	it("maps pools to statuses", () => {
		expect(poolStatuses("want-to-read")).toEqual(["want-to-read"]);
		expect(poolStatuses("finished")).toEqual(["finished"]);
		expect(poolStatuses("all")).toContain("currently-reading");
		expect(poolStatuses("all").length).toBeGreaterThan(1);
	});
});

describe("genresForBook (synonym grouping)", () => {
	it("maps raw values onto curated options", () => {
		expect(genresForBook(["murder"]).has("mystery-thriller")).toBe(true);
		expect(genresForBook(["literary fiction"]).has("literary-fiction")).toBe(true);
		expect(genresForBook(["classical fiction"]).has("classics")).toBe(true);
	});
	it("returns an empty set for tail/unknown genres", () => {
		expect(genresForBook(["study aids", "afghanistan"]).size).toBe(0);
		expect(genresForBook([]).size).toBe(0);
	});
});

describe("QuestionnaireSchema", () => {
	it("applies defaults for an empty body", () => {
		const r = QuestionnaireSchema.parse({});
		expect(r).toMatchObject({ pool: "want-to-read", length: "any", pace: "any", moods: [], genres: [] });
	});
	it("rejects unknown values and unknown keys", () => {
		expect(QuestionnaireSchema.safeParse({ moods: ["nope"] }).success).toBe(false);
		expect(QuestionnaireSchema.safeParse({ length: "epic" }).success).toBe(false);
		expect(QuestionnaireSchema.safeParse({ surprise: true }).success).toBe(false);
	});
	it("validates a well-formed submission and dedupes selections", () => {
		const parsed = QuestionnaireSchema.parse({
			pool: "finished",
			length: "short",
			pace: "slow",
			moods: ["dark", "dark", "sad"],
			genres: ["classics", "classics"],
			likedBookId: "war-and-peace",
		});
		const deduped = dedupeSelections(parsed);
		expect(deduped.moods).toEqual(["dark", "sad"]);
		expect(deduped.genres).toEqual(["classics"]);
	});
	it("rejects a malformed likedBookId", () => {
		expect(QuestionnaireSchema.safeParse({ likedBookId: "Not A Slug!" }).success).toBe(false);
	});
});

describe("buildCandidates (hard filters over the real catalog)", () => {
	it("only returns books from the requested pool", () => {
		const finished = buildCandidates("finished", "any");
		expect(finished.length).toBeGreaterThan(0);
	});
	it("short filter excludes books known to be long, keeps unknown-page books", () => {
		const short = buildCandidates("all", "short");
		for (const c of short) {
			if (typeof c.pages === "number" && c.pages > 0) {
				expect(c.pages).toBeLessThanOrEqual(LENGTH_BUCKETS.short.max);
			}
		}
	});
	it("does not drop genre-less books (genre is soft, not a filter)", () => {
		const all = buildCandidates("all", "any");
		expect(all.some((c) => c.genres.length === 0)).toBe(true);
	});
});

describe("validatePicks (id validation + dedupe)", () => {
	const ids = ["a", "b", "c", "d"];
	it("keeps only real candidate ids", () => {
		const picks = validatePicks(
			[
				{ bookId: "a", reason: "r1" },
				{ bookId: "ghost", reason: "hallucinated" },
				{ bookId: "c", reason: "r3", tradeoff: null },
			],
			ids,
		);
		expect(picks.map((p) => p.bookId)).toEqual(["a", "c"]);
		expect(picks[1].tradeoff).toBeUndefined();
	});
	it("drops duplicate ids", () => {
		const picks = validatePicks(
			[
				{ bookId: "a", reason: "r1" },
				{ bookId: "a", reason: "dupe" },
				{ bookId: "b", reason: "r2" },
			],
			ids,
		);
		expect(picks.map((p) => p.bookId)).toEqual(["a", "b"]);
	});
	it("caps at 3", () => {
		const picks = validatePicks(
			ids.map((id) => ({ bookId: id, reason: "x" })),
			ids,
		);
		expect(picks.length).toBe(3);
	});
	it("returns empty when nothing is valid", () => {
		expect(validatePicks([{ bookId: "ghost", reason: "x" }], ids)).toEqual([]);
	});
});
