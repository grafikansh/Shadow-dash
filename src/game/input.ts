import { EarphoneInputDeduper, isSupportedMediaKey } from './inputFilter';

export interface EarphoneSupportStatus {
  mediaSessionSupported: boolean;
  sessionActive: boolean;
}

/**
 * Builds a 10-second ultra-quiet (-65 dBFS) 38 Hz PCM WAV stream.
 * Chromium Android requires >= 5s audio duration and non-zero sample energy
 * at volume=1.0 to grant MediaSession audio focus for wired headset buttons.
 */
function createSubAudibleWavUrl(): string {
  const sampleRate = 8000;
  const durationSec = 10;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    // +/- 18 out of 32767 (~ -65 dBFS at 38 Hz) — virtually silent, passes Android silence & duration gates
    const sample = Math.round(Math.sin((2 * Math.PI * 38 * i) / sampleRate) * 18);
    view.setInt16(44 + i * 2, sample, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

const MEDIA_SESSION_ACTIONS: MediaSessionAction[] = [
  'play',
  'pause',
  'stop',
  'nexttrack',
  'previoustrack',
  'seekbackward',
  'seekforward',
];

export class EarphoneInputController {
  private readonly onJump: () => void;
  private readonly deduper = new EarphoneInputDeduper(55);
  private audioEl: HTMLAudioElement | null = null;
  private wavUrl: string | null = null;
  private active = false;
  private disposed = false;
  private lastKeyDownAt = -Infinity;

  readonly mediaSessionSupported: boolean =
    typeof navigator !== 'undefined' && 'mediaSession' in navigator;

  constructor(onJump: () => void) {
    this.onJump = onJump;
    window.addEventListener('keydown', this.handleKeyDown, { capture: true, passive: false });
    window.addEventListener('keyup', this.handleKeyUp, { capture: true, passive: false });
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    if (!isSupportedMediaKey(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    this.lastKeyDownAt = now;
    if (this.deduper.shouldAccept('keydown', now)) {
      this.onJump();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    if (!isSupportedMediaKey(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    if (now - this.lastKeyDownAt < 800) return;
    if (this.deduper.shouldAccept('keydown', now)) {
      this.onJump();
    }
  };

  private handleMediaSessionAction = (): void => {
    if (this.disposed || !this.active) return;
    if (this.deduper.shouldAccept('mediaSession', performance.now())) {
      this.onJump();
    }
    this.keepSessionAlive();
  };

  private keepSessionAlive(): void {
    if (!this.active || !this.audioEl) return;
    if (this.audioEl.paused) {
      this.audioEl.play().catch(() => {});
    }
    if (this.mediaSessionSupported) {
      try {
        navigator.mediaSession.playbackState = 'playing';
      } catch {
        // Ignore browsers that disallow setting playbackState
      }
    }
  }

  async activate(): Promise<EarphoneSupportStatus> {
    this.active = true;
    this.deduper.reset();

    if (typeof document === 'undefined') {
      return { mediaSessionSupported: false, sessionActive: false };
    }

    if (!this.audioEl) {
      this.wavUrl = createSubAudibleWavUrl();
      const audio = document.createElement('audio');
      audio.src = this.wavUrl;
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 1.0;
      audio.setAttribute('playsinline', '');
      audio.setAttribute('aria-hidden', 'true');
      audio.style.position = 'fixed';
      audio.style.width = '0';
      audio.style.height = '0';
      audio.style.opacity = '0';
      audio.style.pointerEvents = 'none';
      document.body?.appendChild(audio);
      this.audioEl = audio;
    }

    let sessionActive = false;
    try {
      await this.audioEl.play();
      sessionActive = true;
    } catch {
      sessionActive = false;
    }

    if (this.mediaSessionSupported) {
      try {
        if (typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: 'Shadow Dash',
            artist: 'Earphone Jump Control',
          });
        }
        navigator.mediaSession.playbackState = sessionActive ? 'playing' : 'none';
        if (typeof navigator.mediaSession.setPositionState === 'function') {
          try {
            navigator.mediaSession.setPositionState({
              duration: 10,
              playbackRate: 1,
              position: 0,
            });
          } catch {
            // Ignore if unsupported
          }
        }
        for (const action of MEDIA_SESSION_ACTIONS) {
          try {
            navigator.mediaSession.setActionHandler(action, this.handleMediaSessionAction);
          } catch {
            // Individual action may be unsupported on some platforms
          }
        }
      } catch {
        sessionActive = false;
      }
    }

    return {
      mediaSessionSupported: this.mediaSessionSupported,
      sessionActive,
    };
  }

  deactivate(): void {
    this.active = false;
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    if (this.mediaSessionSupported) {
      try {
        navigator.mediaSession.playbackState = 'paused';
      } catch {
        // Ignore
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.active = false;
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp, { capture: true });
    if (this.mediaSessionSupported) {
      for (const action of MEDIA_SESSION_ACTIONS) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    }
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl.remove();
      this.audioEl = null;
    }
    if (this.wavUrl) {
      URL.revokeObjectURL(this.wavUrl);
      this.wavUrl = null;
    }
  }
}
