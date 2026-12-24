/* album.js — a photo album of its own for the videos (Android).
 *
 * A web app cannot write to the camera album by itself. But newer Chrome lets
 * you pick one folder for it, once. Every video then goes straight there, and
 * Gallery and Photos show that folder as an album. The choice is remembered in
 * this phone's own storage. */

const DB = 'formcoach-album';

function box(mode, work) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('v');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('v', mode), req = work(tx.objectStore('v'));
      tx.oncomplete = () => { open.result.close(); resolve(req?.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}

let folder = null;

export const supported = () => typeof window.showDirectoryPicker === 'function';
export const name = () => folder?.name || '';

/* Remembered from last time. */
export async function load() {
  if (!supported()) return;
  try { folder = await box('readonly', (s) => s.get('folder')) || null; } catch { folder = null; }
}

/* Opens the phone's folder page. Straight from a tap. False if you went back. */
export async function choose() {
  let f;
  try { f = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'pictures' }); }
  catch (e) { if (e.name === 'AbortError') return false; throw e; }
  if (await f.requestPermission({ mode: 'readwrite' }) !== 'granted') return false;
  folder = f;
  await box('readwrite', (s) => s.put(f, 'folder')).catch(() => {});
  return true;
}

export async function forget() { folder = null; await box('readwrite', (s) => s.delete('folder')).catch(() => {}); }

/* The phone may want to ask again after a restart. Only works from a tap. */
export async function allow() {
  if (!folder) return false;
  try {
    return await folder.queryPermission({ mode: 'readwrite' }) === 'granted'
      || await folder.requestPermission({ mode: 'readwrite' }) === 'granted';
  } catch { return false; }
}

async function write(file) {
  const h = await folder.getFileHandle(file.name, { create: true });
  const w = await h.createWritable();
  await w.write(file); await w.close();
  // Look before saying it is saved.
  if ((await h.getFile()).size !== file.size) throw new Error('INCOMPLETE');
}

/* True only when the whole video is really in the folder. */
export async function save(file) {
  if (!folder) return false;
  try {
    if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') return false;
    await Promise.race([write(file), new Promise((_, no) => setTimeout(() => no(new Error('SLOW')), 45000))]);
    return true;
  } catch { return false; }
}
