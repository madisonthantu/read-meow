/**
 * Generates src/data/books.schema.json from the Zod schema so the "$schema"
 * key in books.json gives VS Code autocomplete + squiggles. Regenerate only
 * when src/schemas/book.ts changes.
 *
 *   npm run schema
 *
 * Uses Zod v4's built-in JSON Schema export (the Zod bundled in astro/zod).
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "astro/zod";
import { BooksFileSchema } from "../src/schemas/book.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, "../src/data/books.schema.json");

const jsonSchema = z.toJSONSchema(BooksFileSchema, { io: "input" });

writeFileSync(outPath, JSON.stringify(jsonSchema, null, 2) + "\n");
console.log(`🐾 wrote ${outPath}`);
