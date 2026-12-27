import type { Post } from "./api/types.js";

const bookFile = /\/books\/[\w-]+\.(?:pdf|epub)/;

export function isBook(post: Post): boolean {
    return bookFile.test(post.content);
}

export function bookAddress(post: Post): string {
  return post.content.match(bookFile)?.[0] ?? "";
}