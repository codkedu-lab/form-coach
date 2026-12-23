/* coach.js — the spoken trainer.
 *
 * Uses the voice already built into your phone. No account, no internet, no
 * cost. iPhones refuse to speak until the first tap, so `unlock()` is called
 * from the Start button.
 */

export class Coach {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.lastSpokeAt = 0;
    this.lastFixAt = 0;
    this.lastCueAt = {};
    this.unlocked = false;
    this.available = typeof speechSynthesis !== 'undefined';
    this.voice = null;
  }

  pickVoice() {
    if (!this.available || this.voice) return;
    const vs = speechSynthesis.getVoices() || [];
    if (!vs.length) return;
    this.voice = vs.find((v) => /en[-_](GB|US|AU)/i.test(v.lang) && !/novelty/i.test(v.name))
      || vs.find((v) => /^en/i.test(v.lang)) || vs[0];
  }

  /* Must be triggered by a real tap, or iOS stays silent all session. */
  unlock() {
    if (!this.available || this.unlocked) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      this.unlocked = true;
      this.pickVoice();
      if (speechSynthesis.onvoiceschanged !== undefined) {
        speechSynthesis.onvoiceschanged = () => this.pickVoice();
      }
    } catch { /* some browsers simply do not allow it */ }
  }

  enabled() { return this.available && this.getSettings().voice !== false; }

  say(text, { interrupt = false, rate = 1.05 } = {}) {
    if (text) this.onSay?.(text);          // captions in a recording, even with the voice off
    if (!this.enabled() || !text) return;
    try {
      if (interrupt) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate;
      u.pitch = 1;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
      this.lastSpokeAt = Date.now();
    } catch { /* ignore */ }
  }

  /* A form correction. Held back so you are not nagged every frame, and the
   * same cue is not repeated for several seconds. */
  cue(id, text, { interrupt = false, urgent = false } = {}) {
    const now = Date.now();
    const gap = urgent ? 1400 : (this.getSettings().cueGapMs ?? 3200);
    const repeatGap = urgent ? 4000 : Math.max(7000, gap * 2.2);
    // Only an earlier CORRECTION can hold this one back. Counting never may.
    if (now - this.lastFixAt < gap) return false;
    if (now - (this.lastCueAt[id] || 0) < repeatGap) return false;
    this.lastCueAt[id] = now;
    this.lastFixAt = now;
    this.say(text, { interrupt: true, rate: urgent ? 1.15 : 1.05 });
    return true;
  }

  /* Rep numbers are spoken only when no correction is competing for the moment. */
  count(n) {
    if (!this.enabled()) return;
    const now = Date.now();
    if (now - this.lastSpokeAt < 900) return;
    this.say(String(n), { rate: 1.2 });
  }

  praise(n) {
    const lines = ['Nice.', 'Good rep.', 'That is the one.', 'Clean.', 'Strong.'];
    this.say(`${n}. ${lines[n % lines.length]}`);
  }

  stop() { try { speechSynthesis.cancel(); } catch { /* ignore */ } }

  reset() { this.lastCueAt = {}; this.lastFixAt = 0; this.lastSpokeAt = 0; }
}
