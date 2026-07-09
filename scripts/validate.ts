/**
 * Validates src/data/books.json against the Zod schema with friendly,
 * per-book error messages, plus an id-uniqueness check the schema alone
 * cannot express. Runs in CI (and pre-build) so a malformed hand-edit
 * fails before it can reach the live site.
 *
 *   npm run validate
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { BooksFileSchema, type Book } from "../src/schemas/book.ts";

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(here, "../src/data/books.json");

function fail(message: string): never {
	console.error(`\n😿 ${message}\n`);
	process.exit(1);
}

let raw: string;
try {
	raw = readFileSync(dataPath, "utf-8");
} catch {
	fail(`Could not read ${dataPath}`);
}

let json: unknown;
try {
	json = JSON.parse(raw);
} catch (err) {
	fail(`books.json is not valid JSON: ${(err as Error).message}`);
}

const parsed = BooksFileSchema.safeParse(json);
if (!parsed.success) {
	const books = (json as { books?: unknown[] })?.books;
	const lines = parsed.error.issues.map((issue) => {
		const [key, index, ...rest] = issue.path;
		// Point at the offending book by id when the error is inside the array.
		if (key === "books" && typeof index === "number") {
			const book = Array.isArray(books) ? (books[index] as Partial<Book>) : undefined;
			const who = book?.id ? `"${book.id}"` : `books[${index}]`;
			const field = rest.length ? rest.join(".") : "(root)";
			return `  • ${who} → ${field}: ${issue.message}`;
		}
		return `  • ${issue.path.join(".") || "(root)"}: ${issue.message}`;
	});
	fail(`books.json failed validation:\n${lines.join("\n")}`);
}

// id-uniqueness — the schema validates each book but not cross-book identity.
const seen = new Map<string, number>();
const dupes: string[] = [];
parsed.data.books.forEach((book, i) => {
	if (seen.has(book.id)) {
		dupes.push(`  • "${book.id}" (books[${seen.get(book.id)}] and books[${i}])`);
	} else {
		seen.set(book.id, i);
	}
});
if (dupes.length) {
	fail(`Duplicate book ids:\n${dupes.join("\n")}`);
}

console.log(`😺 books.json is valid — ${parsed.data.books.length} books, all ids unique`);
