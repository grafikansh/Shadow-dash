import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { SoundFX } from './game/audio';
import { createWorld, requestJump, resetWorldForPlay, setJumpStyle } from './game/engine';
import { EarphoneInputController } from './game/input';
import type { GameStatus, JumpStyle } from './game/types';

const BEST_SCORE_KEY = 'shadow_dash_best_score';
const MUTE_STORAGE_KEY = 'shadow_dash_muted';
const JUMP_STYLE_KEY = 'shadow_dash_jump_style';

const JUMP_STYLES: ReadonlyArray<{ id: JumpStyle; label: string }> = [
  { id: 'simple', label: 'Simple' },
  { id: 'aura', label: 'Aura' },
  { id: 'flip', label: 'Back Flip' },
];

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
    // Ignore storage errors
  }
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readStoredJumpStyle(): JumpStyle {
  try {
    const raw = localStorage.getItem(JUMP_STYLE_KEY);
    if (raw === 'simple' || raw === 'aura' || raw === 'flip') return raw;
  } catch {
    // Ignore
  }
  return 'simple';
}

function formatScore(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(5, '0');
}

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const initialStyle = readStoredJumpStyle();
  const [status, setStatus] = useState<GameStatus>(autostart ? 'playing' : 'title');
  const [jumpStyle, setJumpStyleState] = useState<JumpStyle>(initialStyle);
  const [bestScore, setBestScore] = useState<number>(() => readStoredBest());
  const [finalScore, setFinalScore] = useState<number>(0);
  const [finalCoins, setFinalCoins] = useState<number>(0);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => readStoredMuted());

  const worldRef = useRef(createWorld(960, autostart ? 'playing' : 'title', initialStyle));
  const soundRef = useRef(new SoundFX(readStoredMuted()));
  const earphoneRef = useRef<EarphoneInputController | null>(null);
  const scoreValueRef = useRef<HTMLSpanElement | null>(null);
  const coinValueRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    document.body.dataset.state = status;
  }, [status]);

  useEffect(() => {
    const controller = new EarphoneInputController(() => {
      requestJump(worldRef.current);
    });
    earphoneRef.current = controller;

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

  const handleCoinChange = useCallback((coins: number) => {
    if (coinValueRef.current) {
      coinValueRef.current.textContent = String(coins);
    }
  }, []);

  const handleGameOver = useCallback((score: number, coins: number) => {
    earphoneRef.current?.deactivate();
    setFinalScore(score);
    setFinalCoins(coins);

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
  }, []);

  const startGame = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    soundRef.current.unlock();
    resetWorldForPlay(worldRef.current, worldRef.current.logicalWidth);
    if (scoreValueRef.current) {
      scoreValueRef.current.textContent = formatScore(0);
    }
    if (coinValueRef.current) {
      coinValueRef.current.textContent = '0';
    }
    setIsNewBest(false);
    document.body.dataset.state = 'playing';
    setStatus('playing');
    earphoneRef.current?.activate().catch(() => {});
  }, []);

  const selectJumpStyle = useCallback((style: JumpStyle, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setJumpStyleState(style);
    setJumpStyle(worldRef.current, style);
    try {
      localStorage.setItem(JUMP_STYLE_KEY, style);
    } catch {
      // Ignore
    }
  }, []);

  const handleHudJump = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.blur();
    soundRef.current.unlock();
    requestJump(worldRef.current);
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
    <main className="relative w-full h-full overflow-hidden bg-[#180b33] text-[#f3ecff]">
      <GameCanvas
        worldRef={worldRef}
        soundRef={soundRef}
        onScoreChange={handleScoreChange}
        onCoinChange={handleCoinChange}
        onGameOver={handleGameOver}
      />

      {/* Minimal HUD Overlay */}
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          {/* Top-Left: Mute */}
          <button
            type="button"
            tabIndex={-1}
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-purple-400/25 bg-[#1b0d38]/85 text-purple-200 transition-colors hover:border-purple-300/50 hover:text-white focus-visible:outline-2 focus-visible:outline-purple-400"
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

          {/* Top-Right: Coins, Best, Score */}
          {status === 'playing' && (
            <div className="flex items-baseline gap-4 sm:gap-6 pr-1 text-right">
              <div className="flex items-center gap-1.5">
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-amber-300 shrink-0" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7l1.6 3.4L17 12l-3.4 1.6L12 17l-1.6-3.4L7 12l3.4-1.6z" fill="#4c1d95" />
                </svg>
                <span
                  ref={coinValueRef}
                  data-testid="live-coins"
                  className="font-mono text-lg font-bold tabular-nums text-amber-200 sm:text-xl"
                >
                  0
                </span>
              </div>
              <div className="hidden sm:flex items-baseline gap-2">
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

        {/* Bottom HUD: Jump Style Switcher (left) + Tactile Mobile Jump Button (right) */}
        {status === 'playing' && (
          <div className="flex items-end justify-between gap-3 pb-2 sm:pb-3">
            <div
              role="group"
              aria-label="Jump style"
              className="pointer-events-auto flex items-center gap-1 rounded-xl border border-purple-400/25 bg-[#1b0d38]/85 p-1"
            >
              {JUMP_STYLES.map((item) => {
                const active = jumpStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => selectJumpStyle(item.id, e)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#7e22ce] text-white'
                        : 'text-purple-200/75 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              tabIndex={-1}
              data-testid="jump-button"
              aria-label="Jump"
              onPointerDown={handleHudJump}
              className="pointer-events-auto flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-purple-300/65 bg-[#6b21a8]/90 text-white shadow-[0_8px_28px_rgba(126,34,206,0.55)] transition-transform duration-100 hover:bg-[#7e22ce] active:scale-92 focus-visible:outline-2 focus-visible:outline-purple-200 select-none touch-none"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-7 w-7 sm:h-8 sm:w-8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 19V5" />
                <path d="M5 12l7-7 7 7" />
              </svg>
              <span className="text-xs font-extrabold tracking-wider uppercase">Jump</span>
            </button>
          </div>
        )}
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
            <div
              role="group"
              aria-label="Jump style"
              className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-purple-300/30 bg-[#1b0d38]/90 p-1.5"
            >
              {JUMP_STYLES.map((item) => {
                const active = jumpStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => selectJumpStyle(item.id, e)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#7e22ce] text-white shadow-sm'
                        : 'text-purple-200/80 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-start="true"
              onClick={startGame}
              className="pointer-events-auto min-h-[48px] min-w-[168px] cursor-pointer rounded-xl border border-purple-300/45 bg-[#7e22ce] px-10 py-3.5 text-lg font-bold tracking-wide text-white shadow-[0_6px_24px_rgba(126,34,206,0.45)] transition-transform duration-150 hover:bg-[#9333ea] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 whitespace-nowrap shrink-0"
            >
              Play
            </button>

            <p className="text-center text-xs font-medium tracking-wide text-purple-200/75 sm:text-sm">
              Tap Jump button or earphone button · Collect coins
            </p>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {status === 'gameover' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#0f0620]/45 px-4">
          <section
            aria-label="Game Over"
            className="flex w-full max-w-sm flex-col items-center gap-6 rounded-2xl border border-purple-300/35 bg-[#1d0e38]/95 px-8 py-7 text-center shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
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

            <div className="grid w-full grid-cols-3 gap-3 border-y border-purple-400/20 py-4">
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Score
                </span>
                <span
                  data-testid="gameover-score"
                  className="font-mono text-xl font-bold tabular-nums text-white"
                >
                  {formatScore(finalScore)}
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold tracking-widest text-amber-300/80 uppercase">
                  Coins
                </span>
                <span
                  data-testid="gameover-coins"
                  className="font-mono text-xl font-bold tabular-nums text-amber-200"
                >
                  {finalCoins}
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-semibold tracking-widest text-purple-300/75 uppercase">
                  Best
                </span>
                <span
                  data-testid="gameover-best"
                  className="font-mono text-xl font-bold tabular-nums text-purple-200"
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
