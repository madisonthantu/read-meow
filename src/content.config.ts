import { defineCollection } from "astro:content";
import { file } from "astro/loaders";
import { BookSchema } from "./schemas/book";

const books = defineCollection({
	loader: file("src/data/books.json", {
		parser: (text) => JSON.parse(text).books,
	}),
	schema: BookSchema,
});

export const collections = { books };
