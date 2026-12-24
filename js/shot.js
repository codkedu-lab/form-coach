/* shot.js — reads the words in a screenshot, on this phone.
 *
 * The reader is Tesseract (free, open source), kept in this app's own folder.
 * It is about 7 MB and is only fetched the first time you use it; after that it
 * works with no internet. The picture never leaves the phone. */

const at = (f) => new URL(`../vendor/ocr/${f}`, import.meta.url).href;

/* Sharp enough to read, small enough to be quick. A dark screen is turned into
 * dark words on white, which is what the reader knows best. */
async function prepare(file) {
  const img = await createImageBitmap(file);
  // Small letters read best a bit larger; a slightly resized picture reads worst.
  const k = img.width < 1000 ? 1.5 : img.width > 1600 ? Math.min(0.75, 1600 / img.width) : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close?.();
  const d = ctx.getImageData(0, 0, c.width, c.height), p = d.data;
  let light = 0, n = 0;
  for (let i = 0; i < p.length; i += 4 * 97) { light += p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; n++; }
  if (light / n < 110) { for (let i = 0; i < p.length; i += 4) { p[i] = 255 - p[i]; p[i + 1] = 255 - p[i + 1]; p[i + 2] = 255 - p[i + 2]; } ctx.putImageData(d, 0, 0); }
  return c;
}

/* files: pictures, in order. onProgress(0…1). Returns all the text. */
export async function readPictures(files, onProgress = () => {}) {
  const { default: T } = await import(at('tesseract.esm.min.js'));
  let done = 0;
  const worker = await T.createWorker('eng', 1, {
    workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''),
    workerBlobURL: false, cacheMethod: 'none', gzip: true,
    logger: (m) => { if (m.status === 'recognizing text') onProgress((done + m.progress) / files.length); },
  });
  try {
    const out = [];
    for (const f of files) { out.push((await worker.recognize(await prepare(f))).data.text); done++; }
    return out.join('\n');
  } finally { worker.terminate(); }
}
