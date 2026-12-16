import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { SoundFX } from './game/audio';
import { createWorld, requestEarphoneJump, resetWorldForPlay } from './game/engine';
import { EarphoneInputController } from './game/input';
import type { GameStatus } from './game/types';

const BEST_SCORE_KEY = 'shadow_dash_best_score';
const MUTE_STORAGE_KEY = 'shadow_dash_muted';

function readStoredBest(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveStoredBest(score: number): void {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function formatScore(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(5, '0');
}

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [status, setStatus] = useState<GameStatus>(autostart ? 'playing' : 'title');
  const [bestScore, setBestScore] = useState<number>(() => readStoredBest());
  const [finalScore, setFinalScore] = useState<number>(0);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => readStoredMuted());
  const [mediaSessionSupported, setMediaSessionSupported] = useState<boolean>(true);

  const worldRef = useRef(createWorld(960, autostart ? 'playing' : 'title'));
  const soundRef = useRef(new SoundFX(readStoredMuted()));
  const earphoneRef = useRef<EarphoneInputController | null>(null);
  const scoreValueRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    document.body.dataset.state = status;
  }, [status]);

  useEffect(() => {
    const controller = new EarphoneInputController(() => {
      requestEarphoneJump(worldRef.current);
    });
    earphoneRef.current = controller;
    setMediaSessionSupported(controller.mediaSessionSupported);

    if (autostart) {
      controller.activate().catch(() => {});
    }

    return () => {
      controller.dispose();
      earphoneRef.current = null;
      soundRef.current.dispose();
    };
  }, [autostart]);

  const handleScoreChange = useCallback((score: number) => {
    if (scoreValueRef.current) {
      scoreValueRef.current.textContent = formatScore(score);
    }
  }, []);

  const handleGameOver = useCallback(
    (score: number) => {
      earphoneRef.current?.deactivate();
      setFinalScore(score);

      setBestScore((prevBest) => {
        if (score > prevBest) {
          saveStoredBest(score);
          setIsNewBest(true);
          return score;
        }
        setIsNewBest(false);
        return prevBest;
      });

      document.body.dataset.state = 'gameover';
      setStatus('gameover');
    },
    [],
  );

  const startGame = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    soundRef.current.unlock();
    resetWorldForPlay(worldRef.current, worldRef.current.logicalWidth);
    if (scoreValueRef.current) {
      scoreValueRef.current.textContent = formatScore(0);
    }
    setIsNewBest(false);
    document.body.dataset.state = 'playing';
    setStatus('playing');
    earphoneRef.current?.activate().catch(() => {});
  }, []);

  const toggleMute = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    soundRef.current.unlock();
    setMuted((prev) => {
      const next = !prev;
      soundRef.current.setMuted(next);
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0614] text-[#f3ecff]">
      <GameCanvas
        worldRef={worldRef}
        soundRef={soundRef}
        onScoreChange={handleScoreChange}
        onGameOver={handleGameOver}
      />

      {/* Minimal HUD Overlay (zero pointer interception except mute button) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <button
            type="button"
            tabIndex={-1}
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg border border-purple-400/25 bg-[#160a2b]/85 text-purple-200 transition-colors hover:border-purple-300/50 hover:text-white focus-visible:outline-2 focus-visible:outline-purple-400"
          >
            {muted ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          {status === 'playing' && (
            <div className="flex items-baseline gap-6 pr-1 text-right">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Best
                </span>
                <span
                  data-testid="best-score"
                  className="font-mono text-lg font-bold tabular-nums text-purple-200/85 sm:text-xl"
                >
                  {formatScore(bestScore)}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Score
                </span>
                <span
                  ref={scoreValueRef}
                  data-testid="live-score"
                  className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl"
                >
                  00000
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Title Screen */}
      {status === 'title' && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-10 sm:py-14 pointer-events-none">
          <div className="flex flex-col items-center gap-4 pt-2 sm:pt-6 text-center">
            <svg
              viewBox="0 0 540 110"
              className="w-[min(86vw,480px)] h-auto drop-shadow-[0_6px_18px_rgba(88,28,135,0.55)]"
              role="img"
              aria-label="Shadow Dash"
            >
              <defs>
                <linearGradient id="sdTitleGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#faf5ff" />
                  <stop offset="55%" stopColor="#d8b4fe" />
                  <stop offset="100%" stopColor="#9333ea" />
                </linearGradient>
              </defs>
              <path
                d="M270 6 L276 18 L288 22 L276 26 L270 38 L264 26 L252 22 L264 18 Z"
                fill="#e879f9"
                opacity="0.9"
              />
              <text
                x="270"
                y="84"
                textAnchor="middle"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="900"
                fontSize="54"
                letterSpacing="6"
                fill="url(#sdTitleGrad)"
                stroke="#140729"
                strokeWidth="7"
                paintOrder="stroke fill"
              >
                SHADOW DASH
              </text>
            </svg>

            {bestScore > 0 && (
              <p className="font-mono text-sm font-semibold tracking-wider text-purple-200/85 tabular-nums">
                BEST {formatScore(bestScore)}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-4 pb-2 sm:pb-6">
            <button
              type="button"
              data-start="true"
              onClick={startGame}
              className="pointer-events-auto min-h-[48px] min-w-[168px] cursor-pointer rounded-xl border border-purple-300/45 bg-[#7e22ce] px-10 py-3.5 text-lg font-bold tracking-wide text-white shadow-[0_6px_24px_rgba(126,34,206,0.45)] transition-transform duration-150 hover:bg-[#9333ea] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 whitespace-nowrap shrink-0"
            >
              Play
            </button>

            <p className="text-center text-xs font-medium tracking-wide text-purple-200/75 sm:text-sm">
              Wired earphone button to jump
              {!mediaSessionSupported && ' · Media button API unavailable in this browser'}
            </p>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {status === 'gameover' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#07030f]/55 px-4">
          <section
            aria-label="Game Over"
            className="flex w-full max-w-sm flex-col items-center gap-6 rounded-2xl border border-purple-400/30 bg-[#140926]/95 px-8 py-7 text-center shadow-[0_16px_48px_rgba(0,0,0,0.65)]"
          >
            <div className="flex flex-col items-center gap-1">
              <h2 className="text-2xl font-extrabold tracking-wide text-white sm:text-3xl">
                Game Over
              </h2>
              {isNewBest && (
                <span className="text-xs font-semibold tracking-widest text-fuchsia-300 uppercase">
                  New Best
                </span>
              )}
            </div>

            <div className="grid w-full grid-cols-2 gap-4 border-y border-purple-400/20 py-4">
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Score
                </span>
                <span
                  data-testid="gameover-score"
                  className="font-mono text-2xl font-bold tabular-nums text-white"
                >
                  {formatScore(finalScore)}
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Best
                </span>
                <span
                  data-testid="gameover-best"
                  className="font-mono text-2xl font-bold tabular-nums text-purple-200"
                >
                  {formatScore(bestScore)}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={startGame}
              className="min-h-[48px] w-full cursor-pointer rounded-xl border border-purple-300/45 bg-[#7e22ce] px-8 py-3 text-base font-bold tracking-wide text-white transition-transform duration-150 hover:bg-[#9333ea] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 whitespace-nowrap shrink-0"
            >
              Restart
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
