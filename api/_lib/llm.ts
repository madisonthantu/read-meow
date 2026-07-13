/**
 * The Claude call. Given the pre-filtered candidate set and the questionnaire,
 * ask the model to pick 2–3 books and explain why. Structured output is enforced
 * with a Zod schema, and — critically — every returned id is re-validated
 * against the candidate set here, so a hallucinated or duplicated id can never
 * reach the client.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Candidate } from "./catalog";
import type { QuestionnaireInput } from "./questionnaire";
import { GENRE_OPTIONS, MOOD_OPTIONS, PACE_OPTIONS, LENGTH_OPTIONS } from "../../src/lib/recommend-options";

const MODEL = "claude-sonnet-5";

/** The model's structured answer. Ids are validated against candidates afterwards. */
const RecommendationSchema = z.object({
	picks: z
		.array(
			z.object({
				bookId: z.string().describe("the exact id of a book from the candidate list"),
				reason: z.string().describe("1–2 sentences on why this fits the reader's answers"),
				tradeoff: z
					.string()
					.nullable()
					.describe("an optional caveat, e.g. a way it doesn't perfectly match; null if none"),
			}),
		)
		.min(2)
		.max(3),
});

export interface Pick {
	bookId: string;
	reason: string;
	tradeoff?: string;
}

/** Raw pick shape as it comes back from the model (tradeoff may be null). */
export interface RawPick {
	bookId: string;
	reason: string;
	tradeoff?: string | null;
}

/**
 * Re-validate the model's picks against the trusted candidate ids. Drops any id
 * that isn't a real candidate and any duplicate, normalizes tradeoff, and caps
 * at 3. Pure + deterministic so it can be unit-tested without the network.
 */
export function validatePicks(rawPicks: RawPick[], candidateIds: Iterable<string>): Pick[] {
	const valid = new Set(candidateIds);
	const seen = new Set<string>();
	const picks: Pick[] = [];
	for (const p of rawPicks) {
		if (!valid.has(p.bookId) || seen.has(p.bookId)) continue;
		seen.add(p.bookId);
		picks.push({ bookId: p.bookId, reason: p.reason, tradeoff: p.tradeoff ?? undefined });
		if (picks.length >= 3) break;
	}
	return picks;
}

const SYSTEM = `You are the librarian for "Read Meow", a personal book tracker. You recommend books ONLY from the candidate list the user message provides — never invent titles or ids. The candidate list is the reader's own shelf and is the single source of truth.

Pick the 2–3 candidates that best fit the reader's answers, most-recommended first. For each, give a short, concrete reason grounded in that book's moods/genres/tags/description and the reader's answers. If a pick is strong overall but misses one of their preferences, note it briefly as a tradeoff; otherwise leave the tradeoff null. Prefer variety across your picks over three near-identical books.

How to weigh the answers:
- Length and pool are already enforced — every candidate satisfies them. Don't second-guess them.
- Moods and genres are PREFERENCES, not filters. Favor books matching them, but a book with few tags isn't disqualified — lean on its description. If the reader selected nothing for a dimension, treat it as "surprise me".
- Pace has no dedicated field; infer it from the tags and description. A "character driven" tag, reflective/emotional moods, or an introspective description read as slow & immersive; "plot driven", tense/adventurous moods, or a propulsive description read as fast; "a mix driven" or a balance reads as steady. Match the reader's pace when you can, but treat it as a soft nudge, not a hard rule.
- If a "liked book" seed is given, prioritize candidates that echo what makes it appealing (subject, tone, style), and say what the echo is.

Choose exactly 2–3 books. Use each id at most once, exactly as written in the candidate list.`;

function buildUserContent(
	q: QuestionnaireInput,
	candidates: Candidate[],
	liked: { title: string; authors: string[] } | null,
): string {
	const labelOf = <T extends { value: string; label: string }>(opts: T[], v: string) =>
		opts.find((o) => o.value === v)?.label ?? v;

	const answers = {
		length: labelOf(LENGTH_OPTIONS, q.length),
		pace: labelOf(PACE_OPTIONS, q.pace),
		moods: q.moods.map((m) => labelOf(MOOD_OPTIONS, m)),
		genres: q.genres.map((g) => labelOf(GENRE_OPTIONS, g)),
		likedBook: liked ? `${liked.title} — ${liked.authors.join(", ")}` : null,
	};

	return [
		"The reader's answers:",
		JSON.stringify(answers, null, 2),
		"",
		`Candidates (${candidates.length}) — choose only from these ids:`,
		JSON.stringify(candidates),
	].join("\n");
}

/**
 * Run the recommendation. Returns validated picks (2–3, unique, all ids present
 * in `candidates`). Throws if the model returns nothing usable.
 */
export async function recommend(
	q: QuestionnaireInput,
	candidates: Candidate[],
	liked: { title: string; authors: string[] } | null,
): Promise<Pick[]> {
	const client = new Anthropic({ timeout: 55_000, maxRetries: 1 });

	const message = await client.messages
		.stream({
			model: MODEL,
			max_tokens: 1200,
			thinking: { type: "adaptive" },
			system: SYSTEM,
			messages: [{ role: "user", content: buildUserContent(q, candidates, liked) }],
			output_config: { format: zodOutputFormat(RecommendationSchema) },
		})
		.finalMessage();

	const parsed = message.parsed_output;
	if (!parsed) throw new Error("model returned no structured output");

	// Re-validate every id against the candidate set; drop unknowns and dupes.
	const picks = validatePicks(parsed.picks, candidates.map((c) => c.id));
	if (picks.length === 0) throw new Error("model returned no valid candidate ids");
	return picks;
}
