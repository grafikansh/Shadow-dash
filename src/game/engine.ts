import type { CactusVariant, Coin, Hitbox, JumpStyle, Obstacle, WorldState } from './types';

export const BASE_SPEED = 370;
export const MAX_SPEED = 790;
export const SPEED_ACCEL = 11.5;

export const JUMP_VELOCITY = 760;
export const GRAVITY = 2250;
export const JUMP_BUFFER_WINDOW = 0.085;
export const COIN_BONUS_POINTS = 10;

export const PLAYER_X = 96;
export const PLAYER_WIDTH = 94;
export const PLAYER_HEIGHT = 82;

export const OBSTACLE_POOL_SIZE = 12;
export const COIN_POOL_SIZE = 12;
export const COIN_RADIUS = 14;

export const CACTUS_SPECS: ReadonlyArray<{ variant: CactusVariant; width: number; height: number }> = [
  { variant: 0, width: 34, height: 76 },
  { variant: 1, width: 50, height: 66 },
  { variant: 2, width: 64, height: 52 },
  { variant: 3, width: 40, height: 84 },
];

function createEmptyObstacle(): Obstacle {
  return {
    active: false,
    x: 0,
    width: 34,
    height: 76,
    variant: 0,
  };
}

function createEmptyCoin(): Coin {
  return {
    active: false,
    x: 0,
    y: 36,
    radius: COIN_RADIUS,
    phase: 0,
  };
}

export function createWorld(
  logicalWidth = 960,
  status: WorldState['status'] = 'title',
  jumpStyle: JumpStyle = 'simple',
): WorldState {
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < OBSTACLE_POOL_SIZE; i++) {
    obstacles.push(createEmptyObstacle());
  }
  const coins: Coin[] = [];
  for (let i = 0; i < COIN_POOL_SIZE; i++) {
    coins.push(createEmptyCoin());
  }

  return {
    status,
    jumpStyle,
    elapsed: 0,
    distance: 0,
    bonusScore: 0,
    score: 0,
    coinsCollected: 0,
    justCollectedCoin: false,
    lastCoinX: 0,
    lastCoinY: 0,
    speed: BASE_SPEED,
    logicalWidth,
    nextSpawnGap: 380,
    nextCoinGap: 240,
    hitFlashTimer: 0,
    shakeTrauma: 0,
    player: {
      x: PLAYER_X,
      y: 0,
      vy: 0,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      isGrounded: true,
      scaleX: 1,
      scaleY: 1,
      tilt: 0,
      flipAngle: 0,
      gaitPhase: 0,
      jumpBufferTimer: 0,
      justLanded: false,
      justJumped: false,
    },
    obstacles,
    coins,
  };
}

export function resetWorldForPlay(world: WorldState, logicalWidth: number): void {
  world.status = 'playing';
  world.elapsed = 0;
  world.distance = 0;
  world.bonusScore = 0;
  world.score = 0;
  world.coinsCollected = 0;
  world.justCollectedCoin = false;
  world.speed = BASE_SPEED;
  world.logicalWidth = logicalWidth;
  world.nextSpawnGap = 420;
  world.nextCoinGap = 210;
  world.hitFlashTimer = 0;
  world.shakeTrauma = 0;

  const p = world.player;
  p.x = PLAYER_X;
  p.y = 0;
  p.vy = 0;
  p.isGrounded = true;
  p.scaleX = 1;
  p.scaleY = 1;
  p.tilt = 0;
  p.flipAngle = 0;
  p.gaitPhase = 0;
  p.jumpBufferTimer = 0;
  p.justLanded = false;
  p.justJumped = false;

  for (let i = 0; i < world.obstacles.length; i++) {
    world.obstacles[i].active = false;
  }
  for (let i = 0; i < world.coins.length; i++) {
    world.coins[i].active = false;
  }
}

export function setJumpStyle(world: WorldState, style: JumpStyle): void {
  world.jumpStyle = style;
  if (world.player.isGrounded) {
    world.player.flipAngle = 0;
  }
}

function executeJump(world: WorldState): boolean {
  const p = world.player;
  if (!p.isGrounded) return false;
  p.isGrounded = false;
  p.vy = JUMP_VELOCITY;
  p.jumpBufferTimer = 0;
  p.flipAngle = 0;
  p.scaleX = 0.86;
  p.scaleY = 1.16;
  p.justJumped = true;
  return true;
}

/**
 * Triggers a single jump from either the mobile HUD Jump button or wired earphone button.
 * Double-jump is strictly disallowed; brief pre-land buffer improves responsiveness.
 */
export function requestJump(world: WorldState): boolean {
  if (world.status !== 'playing') return false;
  if (world.player.isGrounded) {
    return executeJump(world);
  }
  if (world.player.vy < 0 && world.player.y < 65) {
    world.player.jumpBufferTimer = JUMP_BUFFER_WINDOW;
  }
  return false;
}

export const requestEarphoneJump = requestJump;

export function getPlayerHitbox(world: WorldState): Hitbox {
  const p = world.player;
  return {
    left: p.x + 20,
    right: p.x + p.width - 18,
    bottom: p.y + 4,
    top: p.y + p.height - 14,
  };
}

export function getPlayerCoinPickupHitbox(world: WorldState): Hitbox {
  const p = world.player;
  return {
    left: p.x + 12,
    right: p.x + p.width - 10,
    bottom: p.y,
    top: p.y + p.height - 4,
  };
}

export function getObstacleHitbox(obs: Obstacle): Hitbox {
  return {
    left: obs.x + 6,
    right: obs.x + obs.width - 6,
    bottom: 0,
    top: obs.height - 6,
  };
}

export function getCoinHitbox(coin: Coin): Hitbox {
  return {
    left: coin.x - coin.radius,
    right: coin.x + coin.radius,
    bottom: coin.y - coin.radius,
    top: coin.y + coin.radius,
  };
}

export function hitboxesOverlap(a: Hitbox, b: Hitbox): boolean {
  return a.left < b.right && a.right > b.left && a.bottom < b.top && a.top > b.bottom;
}

function spawnCoinAt(world: WorldState, x: number, y: number, phaseOffset: number): void {
  for (let i = 0; i < world.coins.length; i++) {
    const c = world.coins[i];
    if (!c.active) {
      c.active = true;
      c.x = x;
      c.y = y;
      c.radius = COIN_RADIUS;
      c.phase = phaseOffset;
      return;
    }
  }
}

function spawnObstacle(world: WorldState, rng: () => number): void {
  let slot: Obstacle | null = null;
  for (let i = 0; i < world.obstacles.length; i++) {
    if (!world.obstacles[i].active) {
      slot = world.obstacles[i];
      break;
    }
  }
  if (!slot) return;

  const maxIdx = world.elapsed < 6 ? 2 : CACTUS_SPECS.length;
  const spec = CACTUS_SPECS[Math.floor(rng() * maxIdx) % CACTUS_SPECS.length];

  const spawnX = world.logicalWidth + 40;
  slot.active = true;
  slot.x = spawnX;
  slot.width = spec.width;
  slot.height = spec.height;
  slot.variant = spec.variant;

  // Occasionally arc a bonus coin above the cactus or place a ground coin between cacti
  const roll = rng();
  if (roll < 0.45) {
    spawnCoinAt(world, spawnX + spec.width * 0.5, spec.height + 44, rng() * Math.PI * 2);
  } else if (roll < 0.78) {
    spawnCoinAt(world, spawnX + spec.width + 135, 36, rng() * Math.PI * 2);
  }

  const minGap = Math.max(270, world.speed * 0.68);
  const gapSpread = 220;
  world.nextSpawnGap = minGap + rng() * gapSpread;
}

export function stepWorld(world: WorldState, rawDt: number, rng: () => number = Math.random): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const p = world.player;
  p.justLanded = false;
  p.justJumped = false;
  world.justCollectedCoin = false;

  if (world.hitFlashTimer > 0) {
    world.hitFlashTimer = Math.max(0, world.hitFlashTimer - dt);
  }
  if (world.shakeTrauma > 0) {
    world.shakeTrauma = Math.max(0, world.shakeTrauma - dt * 2.4);
  }

  if (world.status === 'title') {
    world.elapsed += dt;
    world.distance += 90 * dt;
    p.gaitPhase = world.elapsed * 3.4;
    p.scaleX = 1 + Math.sin(world.elapsed * 3.2) * 0.015;
    p.scaleY = 1 - Math.sin(world.elapsed * 3.2) * 0.018;
    p.tilt = 0;
    p.flipAngle = 0;
    return;
  }

  if (world.status !== 'playing') {
    return;
  }

  world.elapsed += dt;
  world.speed = Math.min(MAX_SPEED, BASE_SPEED + world.elapsed * SPEED_ACCEL);
  const dx = world.speed * dt;
  world.distance += dx;

  if (p.jumpBufferTimer > 0) {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  // Vertical jump & gravity integration
  if (!p.isGrounded) {
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;

    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.isGrounded = true;
      p.flipAngle = 0;
      p.scaleX = 1.18;
      p.scaleY = 0.82;
      p.justLanded = true;

      if (p.jumpBufferTimer > 0) {
        executeJump(world);
      }
    }
  }

  const damp = 1 - Math.exp(-15 * dt);
  p.scaleX += (1 - p.scaleX) * damp;
  p.scaleY += (1 - p.scaleY) * damp;

  if (p.isGrounded) {
    p.gaitPhase = world.distance * 0.044;
    p.tilt = Math.sin(p.gaitPhase) * 0.045;
    p.flipAngle = 0;
  } else {
    if (world.jumpStyle === 'flip') {
      // Smooth 360-degree counter-clockwise backflip timed to complete right before landing
      const airProgress = Math.max(0, Math.min(1, (JUMP_VELOCITY - p.vy) / (2 * JUMP_VELOCITY)));
      const eased = Math.min(1, airProgress / 0.92);
      const smooth = eased * eased * (3 - 2 * eased);
      p.flipAngle = -Math.PI * 2 * smooth;
      p.tilt = 0;
    } else {
      p.flipAngle = 0;
      const targetTilt = Math.max(-0.24, Math.min(0.22, -p.vy * 0.00032));
      p.tilt += (targetTilt - p.tilt) * Math.min(1, dt * 14);
    }
  }

  // Move & recycle obstacles
  let rightmostEdge = -Infinity;
  for (let i = 0; i < world.obstacles.length; i++) {
    const obs = world.obstacles[i];
    if (!obs.active) continue;
    obs.x -= dx;
    if (obs.x + obs.width < -60) {
      obs.active = false;
      continue;
    }
    const rightEdge = obs.x + obs.width;
    if (rightEdge > rightmostEdge) {
      rightmostEdge = rightEdge;
    }
  }

  const spawnTriggerX = world.logicalWidth - world.nextSpawnGap;
  if (rightmostEdge === -Infinity || rightmostEdge <= spawnTriggerX) {
    spawnObstacle(world, rng);
  }

  // Move, animate, and collect coins
  const pickupBox = getPlayerCoinPickupHitbox(world);
  for (let i = 0; i < world.coins.length; i++) {
    const c = world.coins[i];
    if (!c.active) continue;
    c.x -= dx;
    c.phase += dt * 5.2;
    if (c.x + c.radius < -40) {
      c.active = false;
      continue;
    }
    if (hitboxesOverlap(pickupBox, getCoinHitbox(c))) {
      c.active = false;
      world.coinsCollected += 1;
      world.bonusScore += COIN_BONUS_POINTS;
      world.justCollectedCoin = true;
      world.lastCoinX = c.x;
      world.lastCoinY = c.y;
    }
  }

  world.score = Math.floor(world.distance / 18) + world.bonusScore;

  // Obstacle collision detection
  const playerBox = getPlayerHitbox(world);
  for (let i = 0; i < world.obstacles.length; i++) {
    const obs = world.obstacles[i];
    if (!obs.active) continue;
    if (hitboxesOverlap(playerBox, getObstacleHitbox(obs))) {
      world.status = 'gameover';
      world.hitFlashTimer = 0.08;
      world.shakeTrauma = 0.75;
      return;
    }
  }
}
