export interface MediaKeyLike {
  key?: string;
  code?: string;
  keyCode?: number;
  which?: number;
  repeat?: boolean;
}

const SUPPORTED_MEDIA_KEYS = new Set([
  'MediaPlayPause',
  'MediaPlay',
  'MediaPause',
  'MediaStop',
  'MediaTrackNext',
  'MediaTrackPrevious',
  'HeadsetHook',
  'Play',
  'Pause',
  'PlayPause',
  'AudioVolumeUp',
  'AudioVolumeDown',
  'VolumeUp',
  'VolumeDown',
]);

// Android KeyEvents & hardware media/headset keyCodes (only matched when key/code are Unidentified/empty
// so standard ASCII keyboard keys like KeyW/KeyO are never mistaken for Android media keyCodes):
// 24 = KEYCODE_VOLUME_UP (some wired earphones map button presses to volume up on Android)
// 25 = KEYCODE_VOLUME_DOWN
// 79 = KEYCODE_HEADSETHOOK (3.5mm wired earphone button on Android)
// 85 = KEYCODE_MEDIA_PLAY_PAUSE
// 86 = KEYCODE_MEDIA_STOP
// 87 = KEYCODE_MEDIA_NEXT
// 88 = KEYCODE_MEDIA_PREVIOUS
// 126 = KEYCODE_MEDIA_PLAY
// 127 = KEYCODE_MEDIA_PAUSE
// 174 = VK_VOLUME_DOWN
// 175 = VK_VOLUME_UP
// 179 = VK_MEDIA_PLAY_PAUSE
const SUPPORTED_MEDIA_KEYCODES = new Set([24, 25, 79, 85, 86, 87, 88, 126, 127, 174, 175, 179]);

/**
 * Strictly accepts only physical wired earphone / hardware media & headset volume button events.
 * Explicitly rejects all normal keyboard keys (Space, Enter, ArrowUp, W, O, etc.).
 */
export function isSupportedMediaKey(evt: MediaKeyLike): boolean {
  if (evt.repeat) return false;
  if (evt.key && SUPPORTED_MEDIA_KEYS.has(evt.key)) return true;
  if (evt.code && SUPPORTED_MEDIA_KEYS.has(evt.code)) return true;

  // Reject named standard keyboard keys (e.g. 'w', 'o', ' ', 'Enter', 'KeyW', 'KeyO')
  const hasNamedNonMediaKey =
    (evt.key && evt.key !== 'Unidentified' && evt.key !== '') ||
    (evt.code && evt.code !== 'Unidentified' && evt.code !== '');
  if (hasNamedNonMediaKey) {
    return false;
  }

  const code = evt.keyCode ?? evt.which;
  if (typeof code === 'number' && SUPPORTED_MEDIA_KEYCODES.has(code)) return true;
  return false;
}

/**
 * Deduplicates simultaneous events fired by both MediaSession and keydown
 * for the same physical wired earphone press, without dropping distinct presses.
 */
export class EarphoneInputDeduper {
  private lastAcceptedAt = -Infinity;
  private lastSource: 'keydown' | 'mediaSession' | null = null;
  private readonly crossChannelWindowMs: number;

  constructor(crossChannelWindowMs = 55) {
    this.crossChannelWindowMs = crossChannelWindowMs;
  }

  shouldAccept(source: 'keydown' | 'mediaSession', nowMs: number): boolean {
    const dt = nowMs - this.lastAcceptedAt;
    if (this.lastSource !== null && this.lastSource !== source && dt < this.crossChannelWindowMs) {
      return false;
    }
    this.lastAcceptedAt = nowMs;
    this.lastSource = source;
    return true;
  }

  reset(): void {
    this.lastAcceptedAt = -Infinity;
    this.lastSource = null;
  }
}
