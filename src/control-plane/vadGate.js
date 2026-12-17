/**
 * Adion Browse — Acoustic-Feature Voice Activity Detection (VAD) Gate
 *
 * Does not rely on loudness alone. Each frame is checked on real acoustic
 * features:
 *   - RMS energy against an adaptive room noise floor
 *   - speech-band energy ratio (200–3800 Hz) from a Hann-windowed FFT
 *   - spectral flatness (low for voiced speech, near 1 for broadband noise)
 *   - zero-crossing rate and spectral centroid (reject clicks, hum, hiss)
 *
 * A frame only counts as speech when energy AND acoustic shape both match.
 * The state machine then requires:
 *   - ATTACK: several continuous speech-like frames before speech starts
 *     (momentary spikes never open the session)
 *   - SPEECH: speech is active
 *   - HANGOVER: a continuous silence window before the utterance can end
 *     (brief pauses inside natural speech keep the session open)
 */

const FFT_SIZE = 1024;
const TWO_PI = Math.PI * 2;

/** In-place radix-2 FFT. re/im length must be a power of two. */
function fft(re, im) {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -TWO_PI / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curR = 1;
      let curI = 0;
      for (let k = 0; k < len / 2; k++) {
        const uR = re[i + k];
        const uI = im[i + k];
        const vR = re[i + k + len / 2] * curR - im[i + k + len / 2] * curI;
        const vI = re[i + k + len / 2] * curI + im[i + k + len / 2] * curR;
        re[i + k] = uR + vR;
        im[i + k] = uI + vI;
        re[i + k + len / 2] = uR - vR;
        im[i + k + len / 2] = uI - vI;
        const nextR = curR * wr - curI * wi;
        curI = curR * wi + curI * wr;
        curR = nextR;
      }
    }
  }
}

class VadGate {
  constructor(options = {}) {
    this.sampleRate = options.sampleRate || 16000;
    this.minSpeechFrames = options.minSpeechFrames || 2; // consecutive frames to open
    this.minSpeechMs = options.minSpeechMs || 160;       // minimum real speech time
    this.pauseMs = options.pauseMs || 650;               // continuous silence to end
    this.thresholdMin = options.thresholdMin || 0.0045;  // lower gate: soft and short words count
    this.thresholdMax = options.thresholdMax || 0.05;
    this.noiseFloor = 0.002;
    this.resetSegment();
  }

  /** Reset only the utterance state. The learned noise floor is kept. */
  resetSegment() {
    this.state = 'silence';
    this.attackFrames = 0;
    this.attackMs = 0;
    this.speechMs = 0;
    this.silenceMs = 0;
    this.chunkCount = 0;
  }

  /** Full reset, including the learned room noise floor. */
  reset() {
    this.noiseFloor = 0.002;
    this.resetSegment();
  }

  _features(buffer) {
    const samples = Math.floor(buffer.length / 2);
    if (samples < 16) {
      return { rms: 0, zcr: 0, bandRatio: 0, flatness: 1, centroid: 0 };
    }
    let sumSquares = 0;
    let crossings = 0;
    let prev = 0;
    for (let i = 0; i < samples; i++) {
      const s = buffer.readInt16LE(i * 2) / 32768;
      sumSquares += s * s;
      if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) crossings++;
      prev = s;
    }
    const rms = Math.sqrt(sumSquares / samples);
    const zcr = crossings / samples;

    if (rms < 0.0005) {
      return { rms, zcr, bandRatio: 0, flatness: 1, centroid: 0 };
    }

    const n = Math.min(FFT_SIZE, samples);
    const re = new Float64Array(FFT_SIZE);
    const im = new Float64Array(FFT_SIZE);
    for (let i = 0; i < n; i++) {
      const s = buffer.readInt16LE(i * 2) / 32768;
      // Hann window
      const w = 0.5 * (1 - Math.cos((TWO_PI * i) / (n - 1)));
      re[i] = s * w;
    }
    fft(re, im);

    const half = FFT_SIZE / 2;
    const hzPerBin = this.sampleRate / FFT_SIZE;
    let totalPower = 0;
    let bandPower = 0;
    let magSum = 0;
    let centroidMoment = 0;
    let logSum = 0;
    let binCount = 0;
    for (let k = 1; k < half; k++) {
      const power = re[k] * re[k] + im[k] * im[k];
      const freq = k * hzPerBin;
      totalPower += power;
      if (freq >= 200 && freq <= 3800) bandPower += power;
      const mag = Math.sqrt(power);
      magSum += mag;
      centroidMoment += freq * mag;
      logSum += Math.log(power + 1e-12);
      binCount++;
    }
    const bandRatio = totalPower > 0 ? bandPower / totalPower : 0;
    const arithmetic = totalPower / Math.max(1, binCount);
    const geometric = Math.exp(logSum / Math.max(1, binCount));
    const flatness = arithmetic > 0 ? geometric / arithmetic : 1;
    const centroid = magSum > 0 ? centroidMoment / magSum : 0;
    return { rms, zcr, bandRatio, flatness, centroid };
  }

  /**
   * Process one PCM frame (16 kHz, 16-bit signed mono).
   * Returns feature and state data for the caller's endpoint logic.
   */
  process(buffer) {
    const ms = Math.max(20, buffer.length / 32); // 16kHz*16-bit = 32 bytes per ms
    this.chunkCount++;
    const f = this._features(buffer);
    const rms = f.rms;

    const threshold = Math.max(
      this.thresholdMin,
      Math.min(this.thresholdMax, this.noiseFloor * 3.0)
    );
    const energyOk = rms > threshold;

    // Acoustic shape check: speech is concentrated in the voice band, not
    // flat like hiss, and its centroid/ZCR are in the human voice range.
    const voiceLike = energyOk &&
      f.bandRatio >= 0.22 &&
      f.flatness <= 0.88 &&
      f.zcr >= 0.002 && f.zcr <= 0.50 &&
      f.centroid >= 120 && f.centroid <= 4500;

    // Learn the room noise floor only outside speech.
    if (this.state === 'silence' || this.state === 'attack') {
      if (!voiceLike) {
        this.noiseFloor = Math.max(0.0005, Math.min(0.02, this.noiseFloor * 0.95 + rms * 0.05));
      }
    }

    let justStarted = false;
    if (this.state === 'silence') {
      if (voiceLike) {
        this.attackFrames++;
        this.attackMs += ms;
        if (this.attackFrames >= this.minSpeechFrames) {
          this.state = 'speech';
          this.speechMs = this.attackMs;
          this.silenceMs = 0;
          this.attackFrames = 0;
          this.attackMs = 0;
          justStarted = true;
        }
      } else {
        this.attackFrames = 0;
        this.attackMs = 0;
      }
    } else if (this.state === 'speech') {
      if (voiceLike) {
        this.speechMs += ms;
        this.silenceMs = 0;
      } else {
        this.state = 'hangover';
        this.silenceMs = ms;
      }
    } else if (this.state === 'hangover') {
      if (voiceLike) {
        this.state = 'speech';
        this.silenceMs = 0;
        this.speechMs += ms;
      } else {
        this.silenceMs += ms;
      }
    }

    return {
      rms,
      rmsNormalized: Math.min(100, (rms / 0.3) * 100),
      threshold,
      voiceLike,
      justStarted,
      speechDetected: this.state === 'speech' || this.state === 'hangover',
      state: this.state,
      speechMs: this.speechMs,
      silenceMs: this.silenceMs
    };
  }
}

module.exports = VadGate;
