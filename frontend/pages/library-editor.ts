import { mediaBlob, request } from "../lib/api/base.js";
import { firstPage } from "../lib/pdf.js";
import { getPost, savePost } from "../lib/api/posts.js";
import type { User } from "../lib/api/types.js";
import { bookAddress } from "../lib/books.js";
import { button, errorMessage, find, formValue, notice, submit } from "../lib/dom.js";
import { tagValues } from "../lib/forms.js";
import { navigate } from "../lib/navigation.js";
import { canManageContent } from "../lib/permissions.js";

// Turns a file's name into a title, or nothing if there's no real word in it.
function titleFromFile(name: string): string {
  if (!/\.(pdf|epub)$/i.test(name)) {
    return "";
  }
  const title = name
    .replace(/\.(pdf|epub)$/i, "")
    .replace(/[-_+\s]+/g, " ")
    .trim();
  return /\p{L}{3,}/u.test(title) ? title : "";
}

// Finds the file's name inside a link.
function titleFromLink(address: string): string {
  try {
    const url = new URL(address);
    const lastPart = decodeURIComponent(url.pathname.split("/").pop() ?? "");
    return titleFromFile(url.searchParams.get("filename") ?? lastPart);
  } catch {
    return "";
  }
}

// The same boxes as the Book we made in Go.
type FoundBook = { title: string; author: string; year: number; description: string };

// Fills a box only if it's empty, and gives it a green edge.
function fill(form: HTMLFormElement, name: string, text: string): void {
  const box = find<HTMLInputElement>(`[name="${name}"]`, form);
  if (text === "" || box.value.trim() !== "") {
    return;
  }
  box.value = text;
  box.classList.add("looked-up");
  box.addEventListener("input", () => box.classList.remove("looked-up"), { once: true });
}

// Empties only the boxes that still have a green edge.
function clearLookup(form: HTMLFormElement): void {
  for (const box of form.querySelectorAll<HTMLInputElement>(".looked-up")) {
    box.value = "";
    box.classList.remove("looked-up");
  }
}

async function lookUp(form: HTMLFormElement, answer: HTMLElement): Promise<void> {
  clearLookup(form);
  const title = formValue(form, "title");
  if (title === "") {
    notice(answer, "Paste a link or type a title first.");
    return;
  }
  notice(answer, "Asking Open Library…");
  try {
    const book = await request<FoundBook>("/books/lookup", { query: { title } });
    const year = book.year ? String(book.year) : "";
    fill(form, "author", book.author);
    fill(form, "year", year);
    fill(form, "about", book.description);

    const details = [book.title, book.author, year].filter(Boolean).join(", ");
    const missing = book.description ? "" : "It has no description, so you can write one. ";
    notice(answer, `Found: ${details}. ${missing}Check it before you add the book. `, "success");
    answer.append(button("Not this book", () => {
      clearLookup(form);
      notice(answer, "Cleared. Try a different title, or fill it in yourself.");
    }, ""));
  } catch (error) {
    notice(answer, errorMessage(error));
  }
}

// Saves the book on the Pi, from a file or a link, and returns its address.
async function saveFile(link: string, file: File | undefined, status: HTMLElement): Promise<string> {
  if (!file && link === "") {
    throw new Error("Paste a link or choose a file first.");
  }
  if (file && file.size > 80 * 1024 * 1024) {
    throw new Error("Choose a file smaller than 80 MB.");
  }
  notice(status, "Saving the book. A big one can take a minute…");
  if (file) {
    const body = new FormData();
    body.set("book", file);
    return (await request<{ url: string }>("/books/upload", { method: "POST", body })).url;
  }
  return (await request<{ url: string }>("/books/new", { method: "POST", body: { link } })).url;
}

// Fills the form with a book that's already in the library, and returns its file's address.
async function openBook(form: HTMLFormElement, id: number, viewer: User): Promise<string> {
  const post = await getPost(id);
  if (!(await canManageContent(viewer, post.created_by))) {
    throw new Error("You can only edit books you added.");
  }
  const parts = post.content.replaceAll("\r\n", "\n").split("\n\n");
  const byline = (parts[0] ?? "").split(", ");
  const year = byline.length > 1 && /\d/.test(byline.at(-1) ?? "") ? byline.pop() ?? "" : "";
  const categories = (post.categories ?? "").split(",").map((one) => one.trim()).filter((one) => one !== "Library");

  const set = (name: string, value: string) => {
    find<HTMLInputElement>(`[name="${name}"]`, form).value = value;
  };
  set("title", post.title);
  set("author", byline.join(", "));
  set("year", year);
  set("about", parts.slice(2).join("\n\n"));
  set("categories", categories.join(", "));
  set("keywords", post.keywords ?? "");

  find<HTMLElement>("h1").textContent = "Edit book";
  find<HTMLElement>("#link-part").hidden = true;
  find<HTMLElement>("#cover-part").hidden = false;
  find<HTMLInputElement>('[name="link"]', form).required = false;
  find<HTMLButtonElement>('button[type="submit"]', form).textContent = "Save changes";
  find<HTMLAnchorElement>(".form-footer a", form).href = `/library/book.html?id=${id}`;
  return bookAddress(post);
}

export async function mountLibraryEditor(viewer: User): Promise<void> {
  const form = find<HTMLFormElement>("#book-form");
  const status = find<HTMLElement>("#book-status");
  const title = find<HTMLInputElement>('[name="title"]', form);
  const link = find<HTMLInputElement>('[name="link"]', form);
  const lookup = find<HTMLButtonElement>("#lookup", form);
  const answer = find<HTMLElement>("#lookup-status", form);
  const id = Number(new URLSearchParams(location.search).get("id"));
  const saved = id > 0 ? await openBook(form, id, viewer) : "";

  lookup.addEventListener("click", async () => {
    lookup.disabled = true;
    await lookUp(form, answer);
    lookup.disabled = false;
  });

  const upload = find<HTMLInputElement>('[name="book"]', form);
  upload.addEventListener("change", () => {
    const file = upload.files?.[0];
    if (!file) {
      return;
    }
    link.value = "";
    if (title.value.trim() === "") {
      title.value = titleFromFile(file.name);
    }
  });

  link.addEventListener("change", () => {
    upload.value = "";
    if (title.value.trim() === "") {
      title.value = titleFromLink(link.value.trim());
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit(form, status, async () => {
      if (title.value.trim() === "") {
        throw new Error("Please add a title. This link doesn't have one in it.");
      }
      const categories = ["Library", ...tagValues(form, "categories", 9)];
      const keywords = tagValues(form, "keywords", 20);

      let address = saved;
      if (address === "") {
        address = await saveFile(link.value.trim(), upload.files?.[0], status);
      }

      const byline = [formValue(form, "author"), formValue(form, "year")].filter(Boolean).join(", ");
      const body = new FormData();
      body.set("title", title.value.trim());
      body.set("content", `${byline}\n\n[Read the book](${address})\n\n${formValue(form, "about")}`);
      for (const category of new Set(categories)) {
        body.append("categories", category);
      }
      for (const keyword of keywords) {
        body.append("keywords", keyword);
      }
      const cover = find<HTMLInputElement>('[name="cover"]', form).files?.[0];
      if (cover) {
        body.set("thumbnail", cover);
      } else if (saved === "" && address.endsWith(".pdf")) {
      const picture = await firstPage(await mediaBlob(address));
        if (picture) {
          body.set("thumbnail", picture, "cover.jpg");
        }
      }
      if (saved !== "") {
        body.set("id", String(id));
      }
      await savePost(body, saved === "");
      await navigate(saved === "" ? "/library/index.html" : `/library/book.html?id=${id}`);
    });
  });
}