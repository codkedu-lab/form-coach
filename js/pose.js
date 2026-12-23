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
const MODEL = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

export class PoseEngine {
  constructor() {
    this.landmarker = null;
    this.stream = null;
    this.lastStamp = -1;
    this.delegate = null;
  }

  get ready() { return !!this.landmarker; }

  /* Loads the model. First run downloads ~20 MB; after that the phone has it. */
  async init(onStatus = () => {}) {
    if (this.landmarker) return this.landmarker;
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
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
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e;
      stream = await tryGet({ video: true, audio: false }); // fall back to any camera
    }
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
    if (!this.landmarker || !videoEl.videoWidth) return null;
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
