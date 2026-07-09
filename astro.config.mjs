// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
	// Deployed as a GitHub Pages project page at
	// https://madisonthantu.github.io/read-meow/
	// `base` applies in dev too, so subpath bugs surface immediately.
	site: 'https://madisonthantu.github.io',
	base: '/read-meow',
});
