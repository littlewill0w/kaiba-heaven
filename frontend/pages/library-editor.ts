import { mediaBlob, request } from "../lib/api/base.js";
import { firstPage } from "../lib/pdf.js";
import { savePost } from "../lib/api/posts.js";
import { find, formValue, notice, submit } from "../lib/dom.js";
import { tagValues } from "../lib/forms.js";
import { navigate } from "../lib/navigation.js";

// ".../The%20Machine%20Stops.pdf" becomes "The Machine Stops"
function titleFromLink(address: string): string {
  try {
    const file = decodeURIComponent(new URL(address).pathname.split("/").pop() ?? "");
    return file.replace(/\.(pdf|epub)$/i, "").replace(/[-_+\s]+/g, " ").trim();
  } catch {
    return "";
  }
}

export function mountLibraryEditor(): void {
  const form = find<HTMLFormElement>("#book-form");
  const status = find<HTMLElement>("#book-status");
  const title = find<HTMLInputElement>('[name="title"]', form);
  const link = find<HTMLInputElement>('[name="link"]', form);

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