import { getPost } from "../lib/api/posts.js";
import { find } from "../lib/dom.js";
import { mediaBlob } from "../lib/api/base.js";
import { bookAddress } from "../lib/books.js";
import { openPDF } from "../lib/pdf.js";
import { pageSignal } from "../lib/page-signal.js";

async function drawPage(pdf: any, number: number, canvas: HTMLCanvasElement): Promise<void> {
  const page = await pdf.getPage(number);
  const size = page.getViewport({ scale: 1 });
  const view = page.getViewport({ scale: 800 / size.width });
  canvas.width = view.width;
  canvas.height = view.height;
  await page.render({ canvas, viewport: view }).promise;
}

export async function mountReader(): Promise<void> {
  const signal = pageSignal();
  const id = Number(new URLSearchParams(location.search).get("id"));
  const post = await getPost(id);

  find<HTMLElement>("#reader-title").textContent = post.title;
  find<HTMLAnchorElement>("#reader-back").href = `/library/book.html?id=${id}`;


  const file = await mediaBlob(bookAddress(post));
  const pdf = await openPDF(file);
  find<HTMLElement>("#reader-count").textContent = `${pdf.numPages} pages`;


  const pages = find<HTMLElement>("#reader-pages");
  const phone = matchMedia("(max-width: 1200px)");
  let left = phone.matches ? 1 : 0;

  function numbers(): number[] {
    return phone.matches ? [left] : [left, left + 1];
  }

  async function show(): Promise<void> {
    const start = left;
    const sheets: HTMLCanvasElement[] = [];

    find<HTMLButtonElement>("#reader-previous").disabled = left < 2;
    find<HTMLButtonElement>("#reader-next").disabled = left + numbers().length > pdf.numPages;

    for (const number of numbers()) {
      if (number >= 1 && number <= pdf.numPages) {
        const canvas = document.createElement("canvas");
        await drawPage(pdf, number, canvas);
        sheets.push(canvas);
      }
    }
     if (start !== left) {
      return;
    }
    pages.replaceChildren(...sheets);
  }

  find<HTMLButtonElement>("#reader-next").addEventListener("click", () => {
    left = left + numbers().length;
    void show();
  });

  find<HTMLButtonElement>("#reader-previous").addEventListener("click", () => {
    left = left - numbers().length;
    void show();
  });

 phone.addEventListener("change", () => {
    left = phone.matches ? Math.max(left, 1) : left - (left % 2);
    void show();
    }, { signal });

 document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") {
      find<HTMLButtonElement>("#reader-next").click();
    }
    if (event.key === "ArrowLeft") {
      find<HTMLButtonElement>("#reader-previous").click();
    }
  }, { signal });

  await show();
}