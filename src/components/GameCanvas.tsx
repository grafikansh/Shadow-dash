import { useEffect, useRef } from 'react';
import { CACTUS_SPECS, stepWorld } from '../game/engine';
import type { SoundFX } from '../game/audio';
import { loadSpriteAssets, type SpriteAssets } from '../game/sprites';
import type { GameStatus, WorldState } from '../game/types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Star {
  xFrac: number;
  yFrac: number;
  size: number;
  alpha: number;
}

const PARTICLE_POOL_SIZE = 32;
const STAR_COUNT = 32;

function createStarField(): Star[] {
  const stars: Star[] = [];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    stars.push({
      xFrac: rand(),
      yFrac: 0.06 + rand() * 0.48,
      size: rand() > 0.72 ? 2 : 1.3,
      alpha: 0.25 + rand() * 0.55,
    });
  }
  return stars;
}

function createBackdropCache(width: number, height: number, groundY: number): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(width));
  off.height = Math.max(1, Math.round(height));
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  // Balanced dark purple fantasy twilight sky (rich indigo-violet to luminous misty amethyst)
  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#180b33');
  sky.addColorStop(0.52, '#2b1457');
  sky.addColorStop(1, '#4c2485');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, off.width, groundY);

  // Soft horizon twilight mist so dark cat & cacti silhouettes pop cleanly
  const horizonMist = ctx.createLinearGradient(0, groundY * 0.58, 0, groundY);
  horizonMist.addColorStop(0, 'rgba(192, 132, 252, 0)');
  horizonMist.addColorStop(1, 'rgba(192, 132, 252, 0.24)');
  ctx.fillStyle = horizonMist;
  ctx.fillRect(0, groundY * 0.58, off.width, groundY * 0.42);

  // Subtle moonlit radial glow
  const horizonGlow = ctx.createRadialGradient(
    off.width * 0.72,
    groundY * 0.72,
    12,
    off.width * 0.72,
    groundY * 0.72,
    off.width * 0.52,
  );
  horizonGlow.addColorStop(0, 'rgba(216, 180, 254, 0.28)');
  horizonGlow.addColorStop(0.55, 'rgba(147, 51, 234, 0.12)');
  horizonGlow.addColorStop(1, 'rgba(147, 51, 234, 0)');
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, 0, off.width, groundY);

  // Crescent / fantasy moon on upper-right calm sky
  const moonX = off.width * 0.78;
  const moonY = Math.max(76, groundY * 0.26);
  const moonR = Math.min(46, Math.max(28, off.height * 0.08));

  const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.6, moonX, moonY, moonR * 3.4);
  moonHalo.addColorStop(0, 'rgba(233, 213, 255, 0.30)');
  moonHalo.addColorStop(0.5, 'rgba(168, 85, 247, 0.12)');
  moonHalo.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 3.4, 0, Math.PI * 2);
  ctx.fill();

  // True transparent crescent moon via offscreen destination-out carve
  const moonSize = Math.ceil(moonR * 2.4);
  const moonCanvas = document.createElement('canvas');
  moonCanvas.width = moonSize;
  moonCanvas.height = moonSize;
  const mCtx = moonCanvas.getContext('2d');
  if (mCtx) {
    const cx = moonSize * 0.5;
    const cy = moonSize * 0.5;
    mCtx.fillStyle = '#f3e8ff';
    mCtx.beginPath();
    mCtx.arc(cx, cy, moonR, 0, Math.PI * 2);
    mCtx.fill();

    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.fillStyle = '#000';
    mCtx.beginPath();
    mCtx.arc(cx - moonR * 0.36, cy - moonR * 0.14, moonR * 0.86, 0, Math.PI * 2);
    mCtx.fill();

    ctx.drawImage(moonCanvas, moonX - cx, moonY - cy);
  }

  return off;
}

interface GameCanvasProps {
  worldRef: React.MutableRefObject<WorldState>;
  soundRef: React.MutableRefObject<SoundFX>;
  onScoreChange: (score: number) => void;
  onCoinChange: (coins: number) => void;
  onGameOver: (finalScore: number, finalCoins: number) => void;
}

export function GameCanvas({
  worldRef,
  soundRef,
  onScoreChange,
  onCoinChange,
  onGameOver,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const callbacksRef = useRef({ onScoreChange, onCoinChange, onGameOver });
  callbacksRef.current = { onScoreChange, onCoinChange, onGameOver };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;

    // Logical camera viewport state updated by ResizeObserver
    let viewW = 960;
    let viewH = 540;
    let logicalW = 960;
    let logicalH = 540;
    let renderScale = 1;
    let dpr = 1;
    let groundY = 415;
    let backdropCache: HTMLCanvasElement | null = null;

    let needsStaticRedraw = true;

    const updateBounds = () => {
      const rect = container.getBoundingClientRect();
      const nextW = Math.max(320, Math.round(rect.width));
      const nextH = Math.max(240, Math.round(rect.height));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextW === viewW && nextH === viewH && nextDpr === dpr && backdropCache) {
        return;
      }
      viewW = nextW;
      viewH = nextH;
      dpr = nextDpr;

      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);

      const aspect = viewW / viewH;
      if (aspect >= 1) {
        logicalH = 540;
        logicalW = Math.round(540 * aspect);
      } else {
        logicalW = 540;
        logicalH = Math.round(540 / aspect);
      }
      renderScale = viewW / logicalW;
      groundY = Math.round(logicalH * (aspect >= 1 ? 0.78 : 0.68));

      worldRef.current.logicalWidth = logicalW;
      backdropCache = createBackdropCache(logicalW, logicalH, groundY);
      needsStaticRedraw = true;
    };

    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(container);

    // Pre-allocate zero-GC particle pool
    const particles: Particle[] = [];
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.3,
        size: 3,
        color: '#c084fc',
      });
    }
    let particleCursor = 0;
    const spawnParticle = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      life: number,
      size: number,
      color: string,
    ) => {
      const pt = particles[particleCursor];
      particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
      pt.active = true;
      pt.x = x;
      pt.y = y;
      pt.vx = vx;
      pt.vy = vy;
      pt.life = life;
      pt.maxLife = life;
      pt.size = size;
      pt.color = color;
    };

    const stars = createStarField();
    let assets: SpriteAssets = {
      catCanvas: null,
      cactusCanvases: [],
      coinCanvas: null,
      auraCanvas: null,
    };
    loadSpriteAssets().then((loaded) => {
      if (!disposed) {
        assets = loaded;
        needsStaticRedraw = true;
      }
    });

    let lastTime = performance.now();
    let lastReportedScore = -1;
    let lastReportedCoins = -1;
    let lastStatus: GameStatus = worldRef.current.status;
    let runDustAccum = 0;
    let auraTrailAccum = 0;

    const frame = (now: number) => {
      if (disposed) return;
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const world = worldRef.current;

      // Skip redundant 60Hz canvas draws once Game Over shake/flash settles
      if (
        world.status === 'gameover' &&
        world.hitFlashTimer <= 0 &&
        world.shakeTrauma <= 0 &&
        !needsStaticRedraw
      ) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      needsStaticRedraw = false;

      const prevStatus = world.status;
      stepWorld(world, dt);

      // Audio & particle triggers
      if (world.player.justJumped) {
        soundRef.current.playJump();
        const footX = world.player.x + world.player.width * 0.48;
        for (let i = 0; i < 6; i++) {
          spawnParticle(
            footX + (Math.random() - 0.5) * 18,
            groundY - 2,
            -90 - Math.random() * 110,
            -40 - Math.random() * 120,
            0.28 + Math.random() * 0.14,
            3 + Math.random() * 2,
            i % 2 === 0 ? '#e879f9' : '#a855f7',
          );
        }
      }

      if (world.player.justLanded) {
        soundRef.current.playLand();
        const footX = world.player.x + world.player.width * 0.5;
        for (let i = 0; i < 6; i++) {
          const dir = i < 3 ? -1 : 1;
          spawnParticle(
            footX + dir * 10,
            groundY - 2,
            dir * (55 + Math.random() * 95) - world.speed * 0.25,
            -25 - Math.random() * 65,
            0.24 + Math.random() * 0.12,
            2.5 + Math.random() * 2,
            '#c084fc',
          );
        }
      }

      if (world.justCollectedCoin) {
        soundRef.current.playCoin();
        const cx = world.lastCoinX;
        const cy = groundY - world.lastCoinY;
        for (let i = 0; i < 7; i++) {
          const angle = (i / 7) * Math.PI * 2;
          const spd = 70 + Math.random() * 80;
          spawnParticle(
            cx,
            cy,
            Math.cos(angle) * spd - world.speed * 0.15,
            Math.sin(angle) * spd - 40,
            0.32 + Math.random() * 0.1,
            3 + Math.random() * 1.5,
            i % 2 === 0 ? '#fde047' : '#e879f9',
          );
        }
      }

      if (world.status === 'playing' && world.player.isGrounded) {
        runDustAccum += dt * world.speed;
        if (runDustAccum > 48) {
          runDustAccum = 0;
          spawnParticle(
            world.player.x + 26,
            groundY - 2,
            -world.speed * 0.45 - Math.random() * 40,
            -20 - Math.random() * 35,
            0.24,
            2.4,
            '#9333ea',
          );
        }
      } else if (world.status === 'playing' && !world.player.isGrounded && world.jumpStyle === 'aura') {
        auraTrailAccum += dt;
        if (auraTrailAccum > 0.03) {
          auraTrailAccum = 0;
          spawnParticle(
            world.player.x + world.player.width * 0.35 + (Math.random() - 0.5) * 26,
            groundY - world.player.y - world.player.height * 0.4 + (Math.random() - 0.5) * 24,
            -world.speed * 0.35 - Math.random() * 50,
            (Math.random() - 0.5) * 55,
            0.3 + Math.random() * 0.12,
            3.2,
            Math.random() > 0.4 ? '#e879f9' : '#c084fc',
          );
        }
      }

      // Update particles in-place
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = particles[i];
        if (!pt.active) continue;
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.active = false;
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 380 * dt;
      }

      // Push discrete integer score & coin updates to DOM without React re-render
      if (world.status === 'playing' && world.score !== lastReportedScore) {
        lastReportedScore = world.score;
        callbacksRef.current.onScoreChange(world.score);
      } else if (world.status === 'title' && lastReportedScore !== 0) {
        lastReportedScore = 0;
      }

      if (world.status === 'playing' && world.coinsCollected !== lastReportedCoins) {
        lastReportedCoins = world.coinsCollected;
        callbacksRef.current.onCoinChange(world.coinsCollected);
      } else if (world.status === 'title' && lastReportedCoins !== 0) {
        lastReportedCoins = 0;
      }

      if (prevStatus === 'playing' && world.status === 'gameover') {
        soundRef.current.playGameOver();
        lastStatus = 'gameover';
        callbacksRef.current.onGameOver(world.score, world.coinsCollected);
      } else if (world.status !== lastStatus) {
        lastStatus = world.status;
        if (world.status === 'playing') {
          lastReportedScore = 0;
          lastReportedCoins = 0;
          callbacksRef.current.onScoreChange(0);
          callbacksRef.current.onCoinChange(0);
        }
      }

      // --- RENDER ---
      ctx.setTransform(dpr * renderScale, 0, 0, dpr * renderScale, 0, 0);

      // Trauma-based camera shake on collision
      if (world.shakeTrauma > 0) {
        const mag = world.shakeTrauma * world.shakeTrauma * 9;
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // 1. Cached Sky & Moon Backdrop
      if (backdropCache) {
        ctx.drawImage(backdropCache, 0, 0);
      } else {
        ctx.fillStyle = '#0b0614';
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      // 2. Slow Parallax Stars
      const starScroll = world.distance * 0.03;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const sx = ((s.xFrac * logicalW - starScroll) % logicalW + logicalW) % logicalW;
        const sy = s.yFrac * groundY;
        ctx.fillStyle = `rgba(233, 213, 255, ${s.alpha})`;
        ctx.fillRect(sx, sy, s.size, s.size);
      }

      // 3. Far Parallax Fantasy Mountain Ridge
      const farOffset = (world.distance * 0.14) % 320;
      ctx.fillStyle = '#31185e';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = -farOffset - 320; x <= logicalW + 320; x += 160) {
        ctx.lineTo(x + 55, groundY - 84);
        ctx.lineTo(x + 115, groundY - 46);
        ctx.lineTo(x + 160, groundY - 98);
      }
      ctx.lineTo(logicalW + 320, groundY);
      ctx.closePath();
      ctx.fill();

      // 4. Mid Parallax Gothic Spires & Mesas
      const midOffset = (world.distance * 0.34) % 240;
      ctx.fillStyle = '#241047';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = -midOffset - 240; x <= logicalW + 240; x += 240) {
        ctx.lineTo(x + 40, groundY - 36);
        ctx.lineTo(x + 70, groundY - 56);
        ctx.lineTo(x + 110, groundY - 22);
        ctx.lineTo(x + 165, groundY - 44);
        ctx.lineTo(x + 210, groundY - 18);
        ctx.lineTo(x + 240, groundY - 28);
      }
      ctx.lineTo(logicalW + 240, groundY);
      ctx.closePath();
      ctx.fill();

      // 5. Ground Surface & Scrolling Texture Pebbles
      ctx.fillStyle = '#190c33';
      ctx.fillRect(0, groundY, logicalW, logicalH - groundY);

      ctx.fillStyle = '#c084fc';
      ctx.fillRect(0, groundY, logicalW, 2.5);
      ctx.fillStyle = 'rgba(216, 180, 254, 0.32)';
      ctx.fillRect(0, groundY + 2.5, logicalW, 5);

      const pebbleSpacing = 64;
      const pebbleOffset = world.distance % pebbleSpacing;
      ctx.fillStyle = '#53288f';
      for (let x = -pebbleOffset; x < logicalW + pebbleSpacing; x += pebbleSpacing) {
        ctx.fillRect(x + 8, groundY + 14, 14, 2.5);
        ctx.fillRect(x + 36, groundY + 26, 8, 2);
        ctx.fillRect(x + 52, groundY + 19, 5, 2);
      }

      // 6. Active Cactus Obstacles
      for (let i = 0; i < world.obstacles.length; i++) {
        const obs = world.obstacles[i];
        if (!obs.active) continue;
        const sprite = assets.cactusCanvases[obs.variant];
        const pad = 6;
        if (sprite) {
          // Ground shadow under cactus
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.beginPath();
          ctx.ellipse(obs.x + obs.width * 0.5, groundY + 3, obs.width * 0.45, 4, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.drawImage(
            sprite,
            obs.x - pad,
            groundY - obs.height - pad + 2,
            obs.width + pad * 2,
            obs.height + pad * 2,
          );
        } else {
          const spec = CACTUS_SPECS[obs.variant];
          ctx.fillStyle = '#2e1065';
          ctx.fillRect(obs.x, groundY - spec.height, spec.width, spec.height);
        }
      }

      // 6b. Active Collectible Shadow Coins
      for (let i = 0; i < world.coins.length; i++) {
        const c = world.coins[i];
        if (!c.active) continue;
        const bobY = Math.sin(c.phase) * 4;
        const cy = groundY - c.y + bobY;
        if (assets.coinCanvas) {
          const drawSize = c.radius * 3.1;
          ctx.drawImage(assets.coinCanvas, c.x - drawSize * 0.5, cy - drawSize * 0.5, drawSize, drawSize);
        } else {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(c.x, cy, c.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 7. Ground & Air Dust/Ember Particles
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = particles[i];
        if (!pt.active) continue;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 8. Main Character: Provided Black-Purple Cat (Right-Facing, Grounded, 3 Jump Styles)
      const p = world.player;
      const anchorX = p.x + p.width * 0.5;
      const anchorY = groundY - p.y + 1;

      // Ground shadow shrinks as cat jumps higher
      const shadowScale = Math.max(0.35, 1 - p.y / 170);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.46 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(anchorX - 2, groundY + 3, 28 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aura jump style: luminous pulsing violet-magenta energy halo around cat while airborne
      if (!p.isGrounded && world.jumpStyle === 'aura' && assets.auraCanvas) {
        const pulse = 1 + Math.sin(world.elapsed * 18) * 0.07;
        const auraW = p.width * 1.48 * pulse;
        const auraH = p.height * 1.48 * pulse;
        ctx.drawImage(
          assets.auraCanvas,
          anchorX - auraW * 0.5,
          anchorY - p.height * 0.52 - auraH * 0.5,
          auraW,
          auraH,
        );
      }

      // Subtle running stride squash + tilt anchored firmly at paws on ground
      const runBobScaleY = p.isGrounded && world.status === 'playing' ? 1 + Math.sin(p.gaitPhase * 2) * 0.035 : 1;
      const runBobScaleX = p.isGrounded && world.status === 'playing' ? 1 - Math.sin(p.gaitPhase * 2) * 0.025 : 1;

      ctx.save();
      if (!p.isGrounded && world.jumpStyle === 'flip') {
        // Backflip around the cat's center of mass
        ctx.translate(anchorX, anchorY - p.height * 0.5);
        ctx.rotate(p.flipAngle);
        ctx.scale(p.scaleX, p.scaleY);
        if (assets.catCanvas) {
          ctx.drawImage(assets.catCanvas, -p.width * 0.5, -p.height * 0.5, p.width, p.height);
        } else {
          ctx.fillStyle = '#140824';
          ctx.fillRect(-p.width * 0.35, -p.height * 0.42, p.width * 0.7, p.height * 0.85);
        }
      } else {
        ctx.translate(anchorX, anchorY);
        ctx.rotate(p.tilt);
        ctx.scale(p.scaleX * runBobScaleX, p.scaleY * runBobScaleY);
        if (assets.catCanvas) {
          ctx.drawImage(assets.catCanvas, -p.width * 0.5, -p.height, p.width, p.height);
        } else {
          ctx.fillStyle = '#140824';
          ctx.fillRect(-p.width * 0.35, -p.height * 0.85, p.width * 0.7, p.height * 0.85);
        }
      }
      ctx.restore();

      // Brief impact flash on collision
      if (world.hitFlashTimer > 0) {
        ctx.fillStyle = `rgba(240, 171, 252, ${Math.min(0.45, world.hitFlashTimer * 5)})`;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [worldRef, soundRef]);

  return (
    <div ref={containerRef} className="fixed inset-0 overflow-hidden bg-[#180b33]">
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        aria-label="Shadow Dash game world"
        className="block w-full h-full"
      />
    </div>
  );
}
