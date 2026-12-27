const folder = "/vendor/pdfjs/";

export async function openPDF(file: Blob) {
  const reader = await import(folder + "pdf.js");
  reader.GlobalWorkerOptions.workerSrc = folder + "pdf.worker.js";
  return reader.getDocument({
    data: await file.arrayBuffer(),
    wasmUrl: folder + "wasm/",
    cMapUrl: folder + "cmaps/",
    standardFontDataUrl: folder + "standard_fonts/",
  }).promise;
}

export async function firstPage(file: Blob): Promise<Blob | null> {
  const pdf = await openPDF(file);
  const page = await pdf.getPage(1);
  const size = page.getViewport({ scale: 1 });
  const view = page.getViewport({ scale: 800 / size.width });

  const canvas = document.createElement("canvas");
  canvas.width = view.width;
  canvas.height = view.height;
  await page.render({ canvas, viewport: view }).promise;

  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
}