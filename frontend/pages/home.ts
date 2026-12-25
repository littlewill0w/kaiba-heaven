import { searchMusic } from "../lib/api/music.js";
import { searchPosts } from "../lib/api/posts.js";
import { element, find } from "../lib/dom.js";
import { musicCard, postCard } from "../lib/ui/cards.js";

export async function mountHome(): Promise<void> {
  const feed = find<HTMLElement>("#home-feed");
  const music = await searchMusic({ page: 1 }) ?? [];
  const posts = await searchPosts({ page: 1 }) ?? [];

  const items = [
    ...music.map((track) => ({ kind : "music", date: track.created_at, card: musicCard(track, music) })),
    ...posts.map((post) => ({ kind: "posts", date: post.created_at, card: postCard(post) })),
  ];
  items.sort((a, b) => b.date.localeCompare(a.date));

  const empty = element("p", "empty-state", "Nothing here yet. Be the first to share something.");
  feed.replaceChildren(empty, ...items.map((item) => item.card));

  const filters = document.querySelectorAll<HTMLButtonElement>("[data-filter]");

  function show(kind: string): void {
    let count = 0;
    for (const item of items) {
      const matches = kind === "all" || item.kind === kind;
      item.card.hidden = !matches;
      if (matches) {
        count += 1;
      }
    }
    empty.hidden = count > 0;
    for (const filter of filters) {
      filter.setAttribute("aria-pressed", String(filter.dataset.filter === kind));
    }
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => show(filter.dataset.filter ?? "all"));
  }
  show("all");
}