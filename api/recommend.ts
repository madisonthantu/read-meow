/**
 * POST /api/recommend — the LLM book-recommendation endpoint.
 *
 * Pipeline: CORS + method guard → per-IP rate limit → validate the questionnaire
 * → apply hard filters (pool + length) to the trusted catalog → ask Claude to
 * pick 2–3 → re-validate the returned ids → return minimal picks. The client
 * already holds book display data, so we return only ids + reasons.
 *
 * Secrets (ANTHROPIC_API_KEY, Upstash creds) come from the environment and are
 * never sent to the browser. Logging is intentionally minimal — no request
 * bodies, no prompts.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, originAllowed } from "./_lib/cors";
import { clientIp, checkRateLimit } from "./_lib/ratelimit";
import { QuestionnaireSchema, dedupeSelections } from "./_lib/questionnaire";
import { buildCandidates, getBook } from "./_lib/catalog";
import { recommend } from "./_lib/llm";

export const config = { maxDuration: 60 };

const MAX_BODY_BYTES = 4_000;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
	applyCors(req, res);

	if (req.method === "OPTIONS") {
		res.status(204).end();
		return;
	}
	if (req.method !== "POST") {
		res.status(405).json({ error: "Method not allowed." });
		return;
	}
	if (!originAllowed(req)) {
		res.status(403).json({ error: "Origin not allowed." });
		return;
	}

	// Cheap payload-size guard before doing any work.
	const len = Number(req.headers["content-length"] ?? 0);
	if (len > MAX_BODY_BYTES) {
		res.status(413).json({ error: "Request too large." });
		return;
	}

	if (!process.env.ANTHROPIC_API_KEY) {
		console.error("recommend: ANTHROPIC_API_KEY missing");
		res.status(503).json({ error: "Recommendations are not configured." });
		return;
	}

	// Rate limit per IP.
	try {
		const ok = await checkRateLimit(clientIp(req));
		if (!ok) {
			res.status(429).json({ error: "You've asked a lot just now — give it a minute. 🐾" });
			return;
		}
	} catch (err) {
		console.error("recommend: rate-limit error", (err as Error).message);
		// fail open on limiter errors rather than blocking the user
	}

	// Validate the questionnaire.
	const parsed = QuestionnaireSchema.safeParse(req.body);
	if (!parsed.success) {
		res.status(400).json({ error: "Invalid questionnaire.", issues: parsed.error.issues });
		return;
	}
	const q = dedupeSelections(parsed.data);

	// Hard filters → candidate set.
	const candidates = buildCandidates(q.pool, q.length);
	if (candidates.length < 2) {
		res.status(200).json({
			recommendations: [],
			message: "Not enough books match those filters. Try a different length or shelf.",
		});
		return;
	}

	// Resolve the optional "liked book" seed (must be a real book in the library).
	let liked: { title: string; authors: string[] } | null = null;
	if (q.likedBookId) {
		const b = getBook(q.likedBookId);
		if (b) liked = { title: b.title, authors: b.authors };
	}

	try {
		const picks = await recommend(q, candidates, liked);
		res.status(200).json({
			recommendations: picks,
			meta: { candidateCount: candidates.length, pool: q.pool },
		});
	} catch (err) {
		console.error("recommend: llm error", (err as Error).message);
		res.status(502).json({ error: "The librarian got distracted. Please try again." });
	}
}
