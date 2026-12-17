import { CACTUS_SPECS } from './engine';
import type { CactusVariant } from './types';

export const CAT_IMAGE_PATH = '/assets/aistudio/IMG-20261216-WA0012_3f53cc4a.jpg';

export interface SpriteAssets {
  catCanvas: HTMLCanvasElement | null;
  cactusCanvases: HTMLCanvasElement[];
  coinCanvas: HTMLCanvasElement | null;
  auraCanvas: HTMLCanvasElement | null;
}

function isCheckerboardOrOuterGlow(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;

  // Neutral gray/white checkerboard tiles (including dark-ish gray tiles ~140)
  if (lum > 130 && chroma < 42) return true;
  // Soft outer lilac/white aura over bright checkerboard (high green channel vs interior vibrant magenta)
  if (g > 116 && r - g < 60 && b - g < 68) return true;
  return false;
}

/**
 * Strips the baked gray/white checkerboard background from the provided JPG cat image,
 * crops tightly around the cat, and flips horizontally so the cat faces right.
 */
export function processCatSprite(img: HTMLImageElement): HTMLCanvasElement {
  const maxDim = 360;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim));
  const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return work;

  wCtx.drawImage(img, 0, 0, w, h);
  const imgData = wCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // BFS flood-fill from image edges to remove connected checkerboard background
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isCheckerboardOrOuterGlow(data[p], data[p + 1], data[p + 2])) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryEnqueue(x - 1, y);
    if (x < w - 1) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y < h - 1) tryEnqueue(x, y + 1);
  }

  // Clear background & decontaminate/feather 1-pixel edge fringe so no white/gray halo remains
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (visited[idx]) {
        data[p + 3] = 0;
        continue;
      }

      const touchesBg =
        (x > 0 && visited[idx - 1]) ||
        (x < w - 1 && visited[idx + 1]) ||
        (y > 0 && visited[idx - w]) ||
        (y < h - 1 && visited[idx + w]);

      if (touchesBg) {
        const g = data[p + 1];
        if (g > 72) {
          const fade = Math.max(0, Math.min(1, (124 - g) / 52));
          data[p + 3] = Math.round(255 * fade);
          // Shift pale fringe RGB toward deep shadow-violet so dark sky edges stay crisp
          data[p] = Math.round(data[p] * 0.55);
          data[p + 1] = Math.round(g * 0.25);
          data[p + 2] = Math.round(data[p + 2] * 0.65);
        }
      }

      if (data[p + 3] > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  wCtx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    return work;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  // Render final flipped right-facing sprite at 2x resolution for crisp canvas blitting
  const out = document.createElement('canvas');
  out.width = 188;
  out.height = 164;
  const oCtx = out.getContext('2d');
  if (!oCtx) return work;

  oCtx.save();
  oCtx.translate(out.width, 0);
  oCtx.scale(-1, 1);
  oCtx.drawImage(work, minX, minY, cropW, cropH, 0, 0, out.width, out.height);
  oCtx.restore();

  return out;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCactusPart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  hasFlower = false,
) {
  const sx = x * scale;
  const sy = y * scale;
  const sw = w * scale;
  const sh = h * scale;
  const r = sw * 0.48;

  // Dark obsidian outline
  drawRoundedRectPath(ctx, sx - 1.5 * scale, sy - 1.5 * scale, sw + 3 * scale, sh + 3 * scale, r + 1.5 * scale);
  ctx.fillStyle = '#090412';
  ctx.fill();

  // Deep twilight cactus body gradient (deep teal-obsidian to rich violet shadow)
  const grad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  grad.addColorStop(0, '#342654');
  grad.addColorStop(0.45, '#1e3545');
  grad.addColorStop(1, '#12192b');
  drawRoundedRectPath(ctx, sx, sy, sw, sh, r);
  ctx.fillStyle = grad;
  ctx.fill();

  // Moonlit amethyst rim highlight along left/top edge
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(192, 132, 252, 0.34)';
  ctx.fillRect(sx, sy, Math.max(2, sw * 0.22), sh);

  // Subtle vertical cactus ribs
  ctx.strokeStyle = 'rgba(10, 5, 22, 0.45)';
  ctx.lineWidth = Math.max(1, 1.3 * scale);
  ctx.beginPath();
  ctx.moveTo(sx + sw * 0.5, sy + 4 * scale);
  ctx.lineTo(sx + sw * 0.5, sy + sh - 2 * scale);
  ctx.stroke();
  ctx.restore();

  // Crisp glowing amethyst spines
  ctx.strokeStyle = '#d8b4fe';
  ctx.lineWidth = Math.max(1, 1.1 * scale);
  const stepY = 11 * scale;
  for (let py = sy + 8 * scale; py < sy + sh - 6 * scale; py += stepY) {
    // Left spine
    ctx.beginPath();
    ctx.moveTo(sx, py);
    ctx.lineTo(sx - 3.2 * scale, py - 2.2 * scale);
    ctx.stroke();
    // Right spine
    ctx.beginPath();
    ctx.moveTo(sx + sw, py + 4 * scale);
    ctx.lineTo(sx + sw + 3.2 * scale, py + 1.8 * scale);
    ctx.stroke();
  }

  // Optional glowing fantasy blossom on cactus crown
  if (hasFlower) {
    const fx = sx + sw * 0.5;
    const fy = sy - 1.5 * scale;
    ctx.fillStyle = '#d946ef';
    ctx.beginPath();
    ctx.arc(fx - 2.6 * scale, fy, 2.5 * scale, 0, Math.PI * 2);
    ctx.arc(fx + 2.6 * scale, fy, 2.5 * scale, 0, Math.PI * 2);
    ctx.arc(fx, fy - 2.4 * scale, 2.6 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fae8ff';
    ctx.beginPath();
    ctx.arc(fx, fy - 0.5 * scale, 1.6 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function buildCactusSprite(variant: CactusVariant): HTMLCanvasElement {
  const spec = CACTUS_SPECS[variant];
  const scale = 2; // 2x offscreen resolution for crisp rendering
  const pad = 6;
  const canvas = document.createElement('canvas');
  canvas.width = (spec.width + pad * 2) * scale;
  canvas.height = (spec.height + pad * 2) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.translate(pad * scale, pad * scale);

  if (variant === 0) {
    // Tall classic twilight saguaro
    const trunkW = 14;
    const trunkX = (spec.width - trunkW) / 2;
    drawCactusPart(ctx, 2, 22, 9, 24, scale, false);
    drawCactusPart(ctx, 2, 38, 13, 8, scale, false);
    drawCactusPart(ctx, spec.width - 11, 14, 9, 28, scale, false);
    drawCactusPart(ctx, spec.width - 15, 34, 13, 8, scale, false);
    drawCactusPart(ctx, trunkX, 0, trunkW, spec.height, scale, true);
  } else if (variant === 1) {
    // Twin-branch obsidian cactus
    drawCactusPart(ctx, 4, 14, 14, spec.height - 14, scale, true);
    drawCactusPart(ctx, 28, 0, 15, spec.height, scale, false);
    drawCactusPart(ctx, 16, 36, 15, 9, scale, false);
    drawCactusPart(ctx, 40, 20, 8, 22, scale, false);
  } else if (variant === 2) {
    // Low thorny cluster
    drawCactusPart(ctx, 4, 12, 14, spec.height - 12, scale, false);
    drawCactusPart(ctx, 24, 0, 16, spec.height, scale, true);
    drawCactusPart(ctx, 46, 16, 14, spec.height - 16, scale, false);
  } else {
    // High amethyst spire cactus
    const trunkW = 15;
    const trunkX = (spec.width - trunkW) / 2;
    drawCactusPart(ctx, 2, 24, 10, 26, scale, false);
    drawCactusPart(ctx, 2, 42, 14, 8, scale, false);
    drawCactusPart(ctx, spec.width - 12, 16, 10, 30, scale, true);
    drawCactusPart(ctx, spec.width - 16, 38, 14, 8, scale, false);
    drawCactusPart(ctx, trunkX, 0, trunkW, spec.height, scale, true);
  }

  return canvas;
}

function buildCoinSprite(): HTMLCanvasElement {
  const size = 64;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = 18;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Soft outer golden-violet halo
  const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, size * 0.48);
  halo.addColorStop(0, 'rgba(251, 191, 36, 0.36)');
  halo.addColorStop(0.65, 'rgba(217, 70, 239, 0.14)');
  halo.addColorStop(1, 'rgba(217, 70, 239, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Dark outline ring
  ctx.fillStyle = '#1b0933';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
  ctx.fill();

  // Rich gold coin body gradient
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.45, '#fbbf24');
  grad.addColorStop(1, '#d97706');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner embossed rim
  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.stroke();

  // Fantasy star crest inside coin
  ctx.fillStyle = '#4c1d95';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx + 2.6, cy - 2.6);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx + 2.6, cy + 2.6);
  ctx.lineTo(cx, cy + 8);
  ctx.lineTo(cx - 2.6, cy + 2.6);
  ctx.lineTo(cx - 8, cy);
  ctx.lineTo(cx - 2.6, cy - 2.6);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

function buildAuraSprite(): HTMLCanvasElement {
  const w = 220;
  const h = 196;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, w * 0.46);
  glow.addColorStop(0, 'rgba(232, 121, 249, 0.52)');
  glow.addColorStop(0.48, 'rgba(168, 85, 247, 0.34)');
  glow.addColorStop(0.8, 'rgba(126, 34, 206, 0.14)');
  glow.addColorStop(1, 'rgba(126, 34, 206, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.46, h * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp inner energy ring
  ctx.strokeStyle = 'rgba(240, 171, 252, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.34, h * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.40, h * 0.38, 0, 0, Math.PI * 2);
  ctx.stroke();

  return canvas;
}

export async function loadSpriteAssets(): Promise<SpriteAssets> {
  const cactusCanvases = CACTUS_SPECS.map((s) => buildCactusSprite(s.variant));
  const coinCanvas = buildCoinSprite();
  const auraCanvas = buildAuraSprite();

  const catCanvas = await new Promise<HTMLCanvasElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(processCatSprite(img));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = CAT_IMAGE_PATH;
  });

  return { catCanvas, cactusCanvases, coinCanvas, auraCanvas };
}
