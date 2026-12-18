import type { Entry } from "@/types/entry";

export type ReadingBookStatus = "to_read" | "reading" | "done";

export type ReadingBook = {
  id: string;
  title: string;
  status: ReadingBookStatus;
};

function isReadingBookStatus(value: unknown): value is ReadingBookStatus {
  return value === "to_read" || value === "reading" || value === "done";
}

export function getReadingBooks(entry: Entry): ReadingBook[] {
  const books = entry.metadata.reading_books;
  if (!Array.isArray(books)) return [];

  return books.flatMap((book) => {
    if (
      typeof book !== "object" ||
      book === null ||
      !("id" in book) ||
      typeof book.id !== "string" ||
      !("title" in book) ||
      typeof book.title !== "string" ||
      !("status" in book)
    ) {
      return [];
    }

    return [{
      id: book.id,
      title: book.title,
      status: isReadingBookStatus(book.status) ? book.status : "to_read",
    }];
  });
}
