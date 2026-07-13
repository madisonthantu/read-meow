/**
 * Zod validation for a submitted questionnaire. Built straight from the shared
 * vocabulary tuples so the accepted values can never drift from what the form
 * renders. Unknown keys are rejected (strictObject) and every list is capped so
 * a request can't smuggle in an oversized payload.
 */
import { z } from "zod";
import { MOODS, GENRES, PACES, LENGTHS, POOLS } from "../../src/lib/recommend-options";

export const QuestionnaireSchema = z.strictObject({
	pool: z.enum(POOLS).default("want-to-read"),
	length: z.enum(LENGTHS).default("any"),
	pace: z.enum(PACES).default("any"),
	moods: z.array(z.enum(MOODS)).max(MOODS.length).default([]),
	genres: z.array(z.enum(GENRES)).max(GENRES.length).default([]),
	// a book id (slug) from the user's own library, used as a "more like this" seed
	likedBookId: z
		.string()
		.regex(/^[a-z0-9-]+$/)
		.max(120)
		.optional(),
});

export type QuestionnaireInput = z.infer<typeof QuestionnaireSchema>;

/** Collapse duplicate mood/genre selections that a hand-crafted request could send. */
export function dedupeSelections(q: QuestionnaireInput): QuestionnaireInput {
	return { ...q, moods: [...new Set(q.moods)], genres: [...new Set(q.genres)] };
}
