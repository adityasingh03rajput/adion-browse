/**
 * Adion Browse — Optional Text-to-Speech (TTS) Controller
 *
 * Uses native Web Speech API (`window.speechSynthesis`) with deduplication,
 * technical-output truncation, missing-voice safety, and VAD barge-in support.
 */
(function (root) {
  function sanitizeForSpeech(rawText, maxChars = 220) {
    let text = String(rawText || '')
      .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_#>~]/g, '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text) return '';
    if (text.length > maxChars) {
      text = text.slice(0, maxChars - 3).trim() + '...';
    }
    return text;
  }

  function createTTSController(deps = {}) {
    const storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const synth = deps.speechSynthesis || (typeof window !== 'undefined' ? window.speechSynthesis : null);
    const UtteranceCtor = deps.SpeechSynthesisUtterance || (typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null);
    const STORAGE_KEY = 'adion_tts_enabled';

    let lastSpokenText = '';
    let lastSpokenAt = 0;
    let pausedByUser = false;
    let resumeSentence = 0;
    let resumeOffset = 0;

    function isEnabled() {
      try {
        return storage ? storage.getItem(STORAGE_KEY) === 'true' : false;
      } catch (_) {
        return false;
      }
    }

    function setEnabled(flag) {
      const enabled = Boolean(flag);
      try {
        if (storage) storage.setItem(STORAGE_KEY, String(enabled));
      } catch (_) {}
      if (!enabled) stop();
      return enabled;
    }

    function stop() {
      resumeSentence = 0;
      resumeOffset = 0;
      try {
        pausedByUser = false;
        if (synth && typeof synth.cancel === 'function') {
          synth.cancel();
        }
      } catch (_) {}
    }

    /** Pause the current reply so the user can speak (barge-in). */
    function pause() {
      try {
        if (synth && typeof synth.pause === 'function' && isSpeaking()) {
          synth.pause();
          pausedByUser = true;
          return true;
        }
      } catch (_) {}
      return false;
    }

    /** Resume a paused reply. Re-speaks the text if the engine dropped it. */
    function resume() {
      if (!pausedByUser) return false;
      pausedByUser = false;
      try {
        if (synth && typeof synth.resume === 'function') synth.resume();
      } catch (_) {}
      try {
        if (!isSpeaking() && lastSpokenText) {
          return speak(lastSpokenText, { force: true, interrupt: false });
        }
      } catch (_) {}
      return true;
    }

    function isSpeaking() {
      try {
        return Boolean(synth && (synth.speaking || synth.pending));
      } catch (_) {
        return false;
      }
    }

    function speak(rawText, options = {}) {
      if (!isEnabled() && !options.force) return false;
      if (!synth || typeof synth.speak !== 'function' || !UtteranceCtor) return false;

      const clean = sanitizeForSpeech(rawText, options.maxChars || 220);
      if (!clean) return false;

      const now = Date.now();
      if (clean === lastSpokenText && now - lastSpokenAt < 2500) {
        return false; // Prevent duplicate speech
      }

      try {
        if (options.interrupt !== false) stop();
        pausedByUser = false;
        const utter = new UtteranceCtor(clean.slice(resumeOffset));
        const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
        if (Array.isArray(voices) && voices.length > 0) {
          const en = voices.find((v) => /^en/i.test(v.lang || '')) || voices[0];
          if (en) utter.voice = en;
        }
        utter.rate = options.rate || 1.05;
        utter.addEventListener?.('boundary', (event) => {
          if (Number.isFinite(event.charIndex)) resumeOffset = resumeOffset + event.charIndex;
        });
        synth.speak(utter);
        lastSpokenText = clean;
        lastSpokenAt = now;
        return true;
      } catch (_) {
        return false;
      }
    }

    function bargeIn() {
      stop();
    }

    return {
      isEnabled,
      setEnabled,
      isSpeaking,
      speak,
      stop,
      pause,
      resume,
      bargeIn,
      sanitizeForSpeech
    };
  }

  const exported = { createTTSController, sanitizeForSpeech };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.AdionTTS = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
