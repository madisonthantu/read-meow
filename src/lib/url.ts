/**
 * The ONLY sanctioned way to build internal URLs. Wraps import.meta.env.BASE_URL
 * (derived from `base` in astro.config.mjs) so links work at the /read-meow/
 * subpath in dev, preview, and production alike.
 *
 *   withBase("/library/")  ->  "/read-meow/library/"
 */
export function withBase(path: string): string {
	const base = import.meta.env.BASE_URL; // e.g. "/read-meow/" (always trailing slash)
	const trimmedBase = base.endsWith("/") ? base.slice(0, -1) : base;
	const trimmedPath = path.startsWith("/") ? path : `/${path}`;
	return `${trimmedBase}${trimmedPath}`;
}
