import { mediaBlob, request } from "../lib/api/base.js";
import { firstPage } from "../lib/pdf.js";
import { savePost } from "../lib/api/posts.js";
import { button, errorMessage, find, formValue, notice, submit } from "../lib/dom.js";
import { tagValues } from "../lib/forms.js";
import { navigate } from "../lib/navigation.js";

// Title extracted from URL
function titleFromLink(address: string): string {
  try {
    const url = new URL(address);
    const lastPart = decodeURIComponent(url.pathname.split("/").pop() ?? "");
    const file = url.searchParams.get("filename") ?? lastPart;
    if (!/\.(pdf|epub)$/i.test(file)) {
      return "";
    }
    const title = file
      .replace(/\.(pdf|epub)$/i, "")
      .replace(/[-_+\s]+/g, " ")
      .trim();
    // Only keep it if there's a real word in there.
    return /\p{L}{3,}/u.test(title) ? title : "";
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

export function mountLibraryEditor(): void {
  const form = find<HTMLFormElement>("#book-form");
  const status = find<HTMLElement>("#book-status");
  const title = find<HTMLInputElement>('[name="title"]', form);
  const link = find<HTMLInputElement>('[name="link"]', form);
  const lookup = find<HTMLButtonElement>("#lookup", form);
  const answer = find<HTMLElement>("#lookup-status", form);

  lookup.addEventListener("click", async () => {
    lookup.disabled = true;
    await lookUp(form, answer);
    lookup.disabled = false;
  });

  link.addEventListener("change", () => {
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

      notice(status, "Saving a copy of the book. A big one can take a minute…");
      const book = await request<{ url: string }>("/books/new", {
        method: "POST",
        body: { link: link.value.trim() },
      });

      const byline = [formValue(form, "author"), formValue(form, "year")].filter(Boolean).join(", ");
      const body = new FormData();
      body.set("title", title.value.trim());
      body.set("content", `${byline}\n\n[Read the book](${book.url})\n\n${formValue(form, "about")}`);
      for (const category of new Set(categories)) {
        body.append("categories", category);
      }
      for (const keyword of keywords) {
        body.append("keywords", keyword);
      }
      const cover = find<HTMLInputElement>('[name="cover"]', form).files?.[0];
      if (cover) {
        body.set("thumbnail", cover);
      } else if (book.url.endsWith(".pdf")) {
        const picture = await firstPage(await mediaBlob(book.url));
        if (picture) {
          body.set("thumbnail", picture, "cover.jpg");
        }
      }
      await savePost(body, true);
      await navigate("/library/index.html");
    });
  });
}