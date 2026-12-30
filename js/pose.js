/* pose.js — the camera and the body-tracking model.
 *
 * The model is Google's MediaPipe Pose Landmarker. Both the model file and the
 * engine that runs it are served from this app's own folder, so once the app is
 * installed it works with no internet at all. Frames never leave the phone.
 */

import { PoseLandmarker } from '../vendor/vision_bundle.mjs';
import { Follow } from './follow.js';

const WASM = {
  wasmLoaderPath: new URL('../vendor/wasm/vision_wasm_internal.js', import.meta.url).href,
  wasmBinaryPath: new URL('../vendor/wasm/vision_wasm_internal.wasm', import.meta.url).href,
};
/* Two models. "accurate" finds your joints more precisely, which matters when
 * you are judging a few degrees of back angle. "fast" is lighter if an older
 * phone struggles. Both run entirely on the device. */
export const MODELS = {
  accurate: { file: 'pose_landmarker_full.task', label: 'Accurate', mb: 9 },
  fast: { file: 'pose_landmarker_lite.task', label: 'Fast', mb: 6 },
};
const modelURL = (k) => new URL(`../models/${(MODELS[k] || MODELS.accurate).file}`, import.meta.url).href;

/* Some cameras can zoom out further than where they start. In a gym there is
 * rarely room to step back, so take the widest picture there is. */
async function zoomOut(stream) {
  const track = stream.getVideoTracks()[0], zoom = track?.getCapabilities?.().zoom;
  if (!zoom || !(zoom.min < (track.getSettings?.().zoom ?? 1))) return;
  try { await track.applyConstraints({ advanced: [{ zoom: zoom.min }] }); } catch { /* it stays as it was */ }
}

export class PoseEngine {
  constructor() {
    this.landmarker = null;
    this.stream = null;
    this.lastStamp = -1;
    this.delegate = null;
    this.modelKey = null;
    this.scoutModel = null;      // finds everyone in the picture, see follow.js
    this.view = null;
  }

  get ready() { return !!this.landmarker; }

  /* Loads the model. First run downloads ~20 MB; after that the phone has it. */
  async init(onStatus = () => {}, modelKey = 'accurate') {
    if (this.landmarker && this.modelKey === modelKey) return this.landmarker;
    if (this.landmarker) { try { this.landmarker.close(); } catch { /* ignore */ } this.landmarker = null; }
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: modelURL(modelKey), delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      // Lower than usual, because it only looks at the part of the picture where you are.
      minPoseDetectionConfidence: 0.3,
      minPosePresenceConfidence: 0.3,
      minTrackingConfidence: 0.3,
      outputSegmentationMasks: false,
    });
    try {
      onStatus('Starting the movement model (graphics mode)…');
      this.landmarker = await PoseLandmarker.createFromOptions(WASM, opts('GPU'));
      this.delegate = 'GPU';
    } catch (e1) {
      // Some phones and some browser settings have no usable WebGL. CPU still works.
      onStatus('Graphics mode unavailable, using standard mode…');
      this.landmarker = await PoseLandmarker.createFromOptions(WASM, opts('CPU'));
      this.delegate = 'CPU';
    }
    this.modelKey = modelKey;
    this.follow = new Follow({
      look: (src, region, t, only) => this.look(src, region, t, only),
      scout: (src) => this.everyone(src),
      forget: () => this.forget(),
    });
    onStatus('');
    return this.landmarker;
  }

  /* Asks for the camera. Must be called straight from a tap, or phones refuse. */
  async startCamera(videoEl, facingMode = 'user') {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('NO_CAMERA_API');
    }
    this.stopCamera();
    const tryGet = (constraints) => navigator.mediaDevices.getUserMedia(constraints);
    let stream;
    try {
      stream = await tryGet({
        // 4:3 is the whole camera chip. The usual 16:9 is a slice of it: on an upright
        // phone that cuts off your sides, so hands and hips drop out of the picture.
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e;
      stream = await tryGet({ video: true, audio: false }); // fall back to any camera
    }
    await zoomOut(stream);
    this.stream = stream;
    videoEl.srcObject = stream;
    videoEl.setAttribute('playsinline', '');   // iPhone: do not take over the screen
    videoEl.muted = true;
    await videoEl.play();
    // Wait until the first frame has real dimensions, else analysis divides by zero.
    if (!videoEl.videoWidth) {
      await new Promise((res) => {
        const done = () => { videoEl.removeEventListener('loadeddata', done); res(); };
        videoEl.addEventListener('loadeddata', done);
        setTimeout(done, 3000);
      });
    }
    return stream;
  }

  stopCamera() {
    if (this.stream) {
      for (const t of this.stream.getTracks()) { try { t.stop(); } catch { /* ignore */ } }
      this.stream = null;
    }
  }

  /* The second, light tracker that looks who is there. Only used before a set.
   * Loaded in the background; without it the app works as it did. */
  async initScout() {
    if (this.scoutModel || this.scoutFailed) return;
    try {
      this.scoutModel = await PoseLandmarker.createFromOptions(WASM, {
        baseOptions: { modelAssetPath: modelURL('fast'), delegate: this.delegate || 'CPU' },
        runningMode: 'IMAGE', numPoses: 3, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4,
      });
    } catch { this.scoutFailed = true; }
  }

  everyone(source) {
    try { return (this.scoutModel?.detect(source).landmarks || []).filter((l) => l.length >= 33); }
    catch { return []; }
  }

  run(source, tMs) {
    // MediaPipe rejects a timestamp that does not move forward.
    let stamp = Math.round(tMs);
    if (stamp <= this.lastStamp) stamp = this.lastStamp + 1;
    this.lastStamp = stamp;
    try {
      const l = this.landmarker.detectForVideo(source, stamp)?.landmarks?.[0];
      return l && l.length >= 33 ? l : null;
    } catch { return null; }
  }

  /* Look at one part of the picture. The points come back for the whole picture.
   * only: black out everything outside this box. */
  look(source, region, tMs, only) {
    if (!region) return this.run(source, tMs);
    const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
    const w = (region.x1 - region.x0) * sw, h = (region.y1 - region.y0) * sh, k = Math.min(1, 640 / Math.max(w, h));
    const cv = this.view ||= document.createElement('canvas');
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const ctx = cv.getContext('2d');
    ctx.save();
    if (only) {
      ctx.fillRect(0, 0, cw, ch); ctx.beginPath();
      ctx.rect((only.x0 - region.x0) * sw * k, (only.y0 - region.y0) * sh * k, (only.x1 - only.x0) * sw * k, (only.y1 - only.y0) * sh * k); ctx.clip();
    }
    ctx.drawImage(source, region.x0 * sw, region.y0 * sh, w, h, 0, 0, cw, ch);
    ctx.restore();
    const l = this.run(cv, tMs);
    return l && l.map((p) => ({ ...p, x: region.x0 + p.x * (region.x1 - region.x0), y: region.y0 + p.y * (region.y1 - region.y0), z: p.z * (region.x1 - region.x0) }));
  }

  /* An empty picture makes the tracker let go of whoever it was following. */
  forget() {
    if (!this.blank) { this.blank = document.createElement('canvas'); this.blank.width = this.blank.height = 64; this.blank.getContext('2d').fillRect(0, 0, 64, 64); }
    this.run(this.blank, this.lastStamp + 1);
  }

  /* A new set: anybody may be the one training. */
  newSet() { this.follow?.reset(); if (this.landmarker) this.forget(); this.initScout(); }

  /* Counts up each time it moves on to somebody else. */
  get who() { return this.follow?.who ?? 0; }

  /* Returns the 33 body points for this video frame, or null if nobody is seen.
   * busy: a set is going on, so stay with this person. ready: in position, about to begin. */
  detect(source, tMs, busy = false, ready = false) {
    const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
    if (!this.landmarker || !w) return null;
    return this.follow.step(source, w / h, tMs, busy, ready);
  }

  close() {
    this.stopCamera();
    for (const k of ['landmarker', 'scoutModel']) if (this[k]) { try { this[k].close(); } catch { /* ignore */ } this[k] = null; }
  }
}

export { PoseLandmarker };
