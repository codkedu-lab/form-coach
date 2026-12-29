/* pose.js — the camera and the body-tracking model.
 *
 * The model is Google's MediaPipe Pose Landmarker. Both the model file and the
 * engine that runs it are served from this app's own folder, so once the app is
 * installed it works with no internet at all. Frames never leave the phone.
 */

import { PoseLandmarker } from '../vendor/vision_bundle.mjs';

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
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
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

  /* Returns the 33 body points for this video frame, or null if nobody is seen. */
  detect(videoEl, tMs) {
    if (!this.landmarker || !(videoEl.videoWidth || videoEl.width)) return null;
    // MediaPipe rejects a timestamp that does not move forward.
    let stamp = Math.round(tMs);
    if (stamp <= this.lastStamp) stamp = this.lastStamp + 1;
    this.lastStamp = stamp;
    let res;
    try { res = this.landmarker.detectForVideo(videoEl, stamp); }
    catch { return null; }
    const lms = res?.landmarks?.[0];
    return lms && lms.length >= 33 ? lms : null;
  }

  close() {
    this.stopCamera();
    if (this.landmarker) { try { this.landmarker.close(); } catch { /* ignore */ } this.landmarker = null; }
  }
}

export { PoseLandmarker };
