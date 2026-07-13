/**
 * Restricted CORS. Only origins listed in ALLOWED_ORIGIN (comma-separated) get
 * an Access-Control-Allow-Origin header echoed back, so browsers on other sites
 * can't read a response. Requests with no Origin header (curl, server-to-server)
 * can't be cross-site browser calls, so they're allowed through to the rate
 * limiter. If ALLOWED_ORIGIN is unset we allow everything — a dev-only fallback.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

const ALLOWED = (process.env.ALLOWED_ORIGIN ?? "")
	.split(",")
	.map((s) => s.trim())
	.filter(Boolean);

export function applyCors(req: VercelRequest, res: VercelResponse): void {
	const origin = req.headers.origin;
	if (origin && (ALLOWED.length === 0 || ALLOWED.includes(origin))) {
		res.setHeader("Access-Control-Allow-Origin", origin);
		res.setHeader("Vary", "Origin");
	}
	res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
	res.setHeader("Access-Control-Allow-Headers", "Content-Type");
	res.setHeader("Access-Control-Max-Age", "86400");
}

/** True unless the request carries an Origin that isn't on the allowlist. */
export function originAllowed(req: VercelRequest): boolean {
	if (ALLOWED.length === 0) return true; // dev fallback
	const origin = req.headers.origin;
	if (!origin) return true; // non-browser caller; CORS isn't the relevant control
	return ALLOWED.includes(origin);
}
