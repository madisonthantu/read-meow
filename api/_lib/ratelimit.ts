/**
 * Per-IP rate limiting backed by Upstash Redis. Each request hits Claude, which
 * costs money, so this is the main abuse guard on a public endpoint. If Upstash
 * isn't configured (no env vars) limiting is skipped — a dev-only fallback.
 *
 * Two windows must both pass: a short burst window and a daily cap. Tune the
 * numbers below to taste.
 */
import type { VercelRequest } from "@vercel/node";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

let burst: Ratelimit | null = null;
let daily: Ratelimit | null = null;
let configured: boolean | null = null;

function init(): boolean {
	if (configured !== null) return configured;
	const url = process.env.UPSTASH_REDIS_REST_URL;
	const token = process.env.UPSTASH_REDIS_REST_TOKEN;
	if (!url || !token) {
		configured = false;
		return false;
	}
	const redis = new Redis({ url, token });
	burst = new Ratelimit({
		redis,
		limiter: Ratelimit.slidingWindow(6, "1 m"),
		prefix: "readmeow:burst",
		analytics: false,
	});
	daily = new Ratelimit({
		redis,
		limiter: Ratelimit.slidingWindow(60, "1 d"),
		prefix: "readmeow:daily",
		analytics: false,
	});
	configured = true;
	return true;
}

/** Best-effort client IP from Vercel's forwarding headers. */
export function clientIp(req: VercelRequest): string {
	const fwd = req.headers["x-forwarded-for"];
	const first = Array.isArray(fwd) ? fwd[0] : (fwd ?? "").split(",")[0];
	return first.trim() || (req.headers["x-real-ip"] as string) || "unknown";
}

export async function checkRateLimit(ip: string): Promise<boolean> {
	if (!init() || !burst || !daily) return true; // not configured -> allow
	const [b, d] = await Promise.all([burst.limit(ip), daily.limit(ip)]);
	return b.success && d.success;
}
