import { searchPosts } from "../lib/api/posts.js";
import type { Post } from "../lib/api/types.js";
import { element, find, link } from "../lib/dom.js";
import { image } from "../lib/media.js";

export function bookCard(post: Post): HTMLElement {
  const page = `/library/book.html?id=${post.id}`;
  const pdf = post.content.match(/https?:\/\/[^\s)]+/)?.[0];
  const byline = post.content.split("\n")[0] ?? "";

  const cover = link("", pdf ?? page, "cover-link");
  cover.setAttribute("aria-label", `Read ${post.title}`);
  if (pdf) {
    cover.target = "_blank";
    cover.rel = "noopener noreferrer";
  }
  cover.append(image(post.thumbnail_url, post.title));

  const card = element("article", "library-book");
  card.append(cover, link(post.title, page, "card-title"), element("p", "muted small", byline));
  return card;
}

export async function mountLibrary(): Promise<void> {
  const wall = find<HTMLElement>("#library-wall");
  const books = await searchPosts({ page: 1, categories: ["Library"] }) ?? [];
  if (books.length === 0) {
    wall.replaceChildren(element("p", "empty-state", "The shelves are empty. Add the first one."));
    return;
  }
  wall.replaceChildren(...books.map(bookCard));
}