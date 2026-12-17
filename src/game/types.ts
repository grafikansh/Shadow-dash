export type GameStatus = 'title' | 'playing' | 'gameover';

export type JumpStyle = 'simple' | 'aura' | 'flip';

export type CactusVariant = 0 | 1 | 2 | 3;

export interface PlayerState {
  x: number;
  /** Height above ground in logical units (0 = grounded, >0 = airborne). */
  y: number;
  /** Upward velocity in logical units/sec (>0 = moving up). */
  vy: number;
  width: number;
  height: number;
  isGrounded: boolean;
  scaleX: number;
  scaleY: number;
  tilt: number;
  /** Backflip angle in radians (negative = counter-clockwise backflip when facing right). */
  flipAngle: number;
  gaitPhase: number;
  /** Short pre-land buffer (seconds) so slightly early clicks land cleanly into a jump. */
  jumpBufferTimer: number;
  /** Triggers particle burst & landing squash on frame of touchdown. */
  justLanded: boolean;
  /** Triggers takeoff squash & particle burst on frame of jump. */
  justJumped: boolean;
}

export interface Obstacle {
  active: boolean;
  x: number;
  width: number;
  height: number;
  variant: CactusVariant;
}

export interface Coin {
  active: boolean;
  x: number;
  /** Height above ground in logical units. */
  y: number;
  radius: number;
  phase: number;
}

export interface WorldState {
  status: GameStatus;
  jumpStyle: JumpStyle;
  elapsed: number;
  distance: number;
  bonusScore: number;
  score: number;
  coinsCollected: number;
  justCollectedCoin: boolean;
  lastCoinX: number;
  lastCoinY: number;
  speed: number;
  logicalWidth: number;
  nextSpawnGap: number;
  nextCoinGap: number;
  hitFlashTimer: number;
  shakeTrauma: number;
  player: PlayerState;
  obstacles: Obstacle[];
  coins: Coin[];
}

export interface Hitbox {
  left: number;
  right: number;
  bottom: number;
  top: number;
}
