/**
 * Generates src/data/books.schema.json from the Zod schema so the "$schema"
 * key in books.json gives VS Code autocomplete + squiggles. Regenerate only
 * when src/schemas/book.ts changes.
 *
 *   npm run schema
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { zodToJsonSchema } from "zod-to-json-schema";
import { BooksFileSchema } from "../src/schemas/book.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, "../src/data/books.schema.json");

const jsonSchema = zodToJsonSchema(BooksFileSchema, {
	name: "BooksFile",
	$refStrategy: "none",
});

writeFileSync(outPath, JSON.stringify(jsonSchema, null, 2) + "\n");
console.log(`🐾 wrote ${outPath}`);
