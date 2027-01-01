import { addComment, deleteComment, deletePost, getComments, getPost } from "../lib/api/posts.js";
import type { User } from "../lib/api/types.js";
import { button, element, find, link } from "../lib/dom.js";
import { markdown } from "../lib/markdown.js";
import { image } from "../lib/media.js";
import { author, tags } from "../lib/ui/cards.js";
import { setupComments } from "../lib/ui/comments.js";
import { contentActions } from "../lib/ui/content-actions.js";
import { mediaBlob } from "../lib/api/base.js";
import { bookAddress } from "../lib/books.js";

async function saveCopy(address: string, title: string): Promise<void> {
  const file = await mediaBlob(address);
  const copy = link("", URL.createObjectURL(file));
  copy.download = title + address.slice(address.lastIndexOf("."));
  copy.click();
}

export async function mountBook(viewer: User): Promise<void> {
  const id = Number(new URLSearchParams(location.search).get("id"));
  const post = await getPost(id);
  const page = find<HTMLElement>("#book-detail");
  const parts = post.content.replaceAll("\r\n", "\n").split("\n\n");
  const byline = parts[0] ?? "";
  const description = parts.slice(2).join("\n\n");

  const cover = image(post.thumbnail_url, post.title, "artwork book-cover");
  const words = element("div", "markdown");
  words.append(markdown(description));

  const info = element("div", "book-info");
  info.append(element("h1", "", post.title));
  info.append(element("p", "book-byline", byline));

  const addedBy = element("p", "muted small", "Added by ");
  addedBy.append(author(post.created_by_username, post.created_by));
  info.append(addedBy);
  info.append(tags(post.categories, post.keywords));
  info.append(words);

  const actions = element("div", "card-actions");
  
  if (bookAddress(post).endsWith(".pdf")) {
    actions.append(link("Read", `/library/read.html?id=${id}`, "button"));
  }

  actions.append(button("Download", () => void saveCopy(bookAddress(post), `${post.title} - ${byline}`)));
  info.append(actions);

  info.append(await contentActions(viewer, {
    id, ownerID: post.created_by, kind: "book",
    editURL: `/library/edit.html?id=${id}`, listURL: "/library/index.html",
    remove: deletePost,
  }));

  page.replaceChildren(cover, info);
  await setupComments(id, viewer, { list: getComments, add: addComment, remove: deleteComment });
}