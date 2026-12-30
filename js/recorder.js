/* recorder.js — films your set with everything the app shows on top: skeleton,
 * reps, score, and the coach's words as captions.
 *
 * The picture is drawn again on a hidden canvas and that canvas is recorded, so
 * the comments are part of the video. It stays in this phone's memory until you
 * save it. Web apps are not allowed to write into the photo album by
 * themselves; the phone always asks you to confirm. */

const WIDTH = 720;
const MAX_MS = 10 * 60 * 1000;      // longer than this could fill the phone's memory
const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

export class Recorder {
  constructor() { this.active = false; this.startedAt = 0; this.caption = null; }

  static supported() {
    return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
  }

  /* aspect = height / width of what you see on screen. */
  async start(aspect, withSound, onLimit) {
    this.canvas = document.createElement('canvas');
    const width = aspect < 0.8 ? 1280 : WIDTH;   // a wide picture needs more pixels across
    this.canvas.width = width;
    this.canvas.height = Math.round(width * Math.min(2.2, Math.max(0.5, aspect)) / 2) * 2;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const stream = this.canvas.captureStream(30);
    this.mic = null;
    if (withSound) {
      try {
        // Switch off the phone's voice filters: they would remove the coach.
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
        for (const t of this.mic.getAudioTracks()) stream.addTrack(t);
      } catch { this.mic = null; }      // no permission: film without sound
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    try { this.rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : undefined); }
    catch { this.rec = new MediaRecorder(stream); }
    const chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    this.finished = new Promise((resolve) => {
      const end = () => {
        for (const t of [...stream.getTracks(), ...(this.mic?.getTracks() || [])]) t.stop();
        const type = (this.rec.mimeType || chunks[0]?.type || 'video/mp4').split(';')[0];
        resolve(chunks.length ? new Blob(chunks, { type }) : null);
      };
      this.rec.onstop = end; this.rec.onerror = end;
    });
    this.rec.start();
    this.active = true; this.startedAt = performance.now();
    this.limit = setTimeout(() => { if (this.active) onLimit?.(); }, MAX_MS);
  }

  /* A still copy of the camera picture. */
  grab(video) {
    if (!video.videoWidth) return null;
    const c = (this.still ||= document.createElement('canvas'));
    if (c.width !== video.videoWidth || c.height !== video.videoHeight) { c.width = video.videoWidth; c.height = video.videoHeight; }
    c.getContext('2d', { alpha: false }).drawImage(video, 0, 0);
    return c;
  }

  say(text) { if (text.trim()) this.caption = { text, until: performance.now() + Math.max(2600, text.length * 75) }; }

  seconds() { return this.active ? Math.floor((performance.now() - this.startedAt) / 1000) : 0; }

  /* Draw one frame. `paint(ctx, w, h)` draws the camera picture and skeleton. */
  frame(paint, hud) {
    if (!this.active) return;
    const { ctx, canvas: { width: w, height: h } } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    paint(ctx, w, h);

    const font = (size, weight = 700) => { ctx.font = `${weight} ${size}px -apple-system, "Segoe UI", Roboto, sans-serif`; };
    const pill = (x, y, bw, bh, fill, r = 20) => { ctx.fillStyle = fill; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, r); else ctx.rect(x, y, bw, bh); ctx.fill(); };
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';

    font(30); let tw = Math.min(w - 230, ctx.measureText(hud.name).width);
    pill(24, 24, tw + 44, 60, 'rgba(0,0,0,.6)', 30); ctx.fillStyle = '#fff'; ctx.fillText(hud.name, 46, 55, tw);
    font(24, 600); ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.fillText(hud.date, w - 28, 55); ctx.shadowBlur = 0;

    const box = (x, label, value, big) => {
      pill(x, h - 190, 170, 150, 'rgba(0,0,0,.6)', 26); ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
      font(big, 800); ctx.fillText(value, x + 85, h - 128); font(22, 600); ctx.fillStyle = '#b6c2d1'; ctx.fillText(label, x + 85, h - 66, 154);
    };
    box(24, hud.countLabel, hud.count, 76); box(w - 194, 'form', hud.score, 58);

    if (hud.cue) this.banner(hud.cue.text, 108, hud.cue.severity === 'danger' ? '#ff453a' : '#ff9f0a', '#1c1200', font, pill);
    if (hud.cue?.severity === 'danger') { ctx.strokeStyle = '#ff453a'; ctx.lineWidth = 16; ctx.strokeRect(8, 8, w - 16, h - 16); }
    if (this.caption && performance.now() < this.caption.until) this.banner(`Coach: ${this.caption.text}`, null, 'rgba(0,0,0,.72)', '#fff', font, pill, h - 214);
  }

  banner(text, top, back, ink, font, pill, bottom) {
    const { ctx, canvas: { width: w } } = this;
    font(32); ctx.textAlign = 'center';
    const lines = ['']; for (const word of text.split(' ')) {
      const t = `${lines[lines.length - 1]} ${word}`.trim();
      if (ctx.measureText(t).width > w - 110 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
    }
    const bh = lines.length * 42 + 28, y = top ?? bottom - bh;
    pill(24, y, w - 48, bh, back, 22); ctx.fillStyle = ink;
    lines.forEach((l, i) => ctx.fillText(l, w / 2, y + 14 + 21 + i * 42));
  }

  async stop() {
    if (!this.active) return null;
    this.active = false; clearTimeout(this.limit);
    if (this.rec.state !== 'inactive') this.rec.stop();
    return this.finished;
  }
}

/* Hand the video to the phone. iPhone: the share sheet has "Save Video", which
 * goes to Photos. Android and computers: a download into the Download
 * folder, which Gallery and Photos show as an album of that name.
 * Sharing must be called straight from a tap. */
export async function saveVideo(file, preferShare) {
  if (preferShare && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'downloaded';
}
