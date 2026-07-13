import { z } from "astro/zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const STATUSES = [
	"currently-reading",
	"finished",
	"paused",
	"dnf",
	"want-to-read",
] as const;
export const StatusSchema = z.enum(STATUSES);

export const FormatSchema = z.enum(["print", "ebook", "audio"]);

export const ReadSchema = z.object({
	// one read-through; a re-read is another entry in the reads array
	started: isoDate.optional(),
	finished: isoDate.optional(),
	format: FormatSchema.optional(), // per-read override (e.g. re-read on audio)
});

export const BookSchema = z.object({
	id: z.string().regex(/^[a-z0-9-]+$/), // unique slug; future /books/[id]/ URL
	title: z.string().min(1),
	authors: z.array(z.string().min(1)).min(1),
	status: StatusSchema,
	rating: z.number().min(0.5).max(5).multipleOf(0.5).optional(), // paws, half-steps
	reads: z.array(ReadSchema).default([]),
	review: z.string().optional(), // short public review, on card
	notes: z.string().optional(), // "field notes" -- also public, in expanded card
	description: z.string().optional(), // Hardcover's book description (not shown on cards; for a future detail view)
	moods: z.array(z.string()).default([]), // from Hardcover cached_tags (Mood)
	genres: z.array(z.string()).default([]), // from Hardcover cached_tags (Genre)
	tags: z.array(z.string()).default([]), // tropes; from Hardcover cached_tags (Tag)
	format: FormatSchema.optional(),
	favorite: z.boolean().default(false),
	cover: z.string().optional(), // "covers/x.jpg" (public/) or full https URL
	// ISBN-10 (9 digits + check digit, which may be X) or ISBN-13 (13 digits)
	isbn: z.string().regex(/^(\d{9}[\dX]|\d{13})$/, "Use ISBN-10 or ISBN-13").optional(),
	pages: z.number().int().positive().optional(),
	series: z
		.object({
			name: z.string().min(1),
			number: z.number().positive().optional(),
		})
		.optional(),
	dateAdded: isoDate,
	hardcoverId: z.string().optional(), // source id when synced from Hardcover; used to merge on re-sync
	hardcoverSlug: z.string().optional(), // Hardcover slug -> https://hardcover.app/books/<slug> (for the future detail view)
});

export const BooksFileSchema = z.object({
	$schema: z.string().optional(),
	books: z.array(BookSchema),
});

export type Book = z.infer<typeof BookSchema>;
export type Read = z.infer<typeof ReadSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type Format = z.infer<typeof FormatSchema>;
