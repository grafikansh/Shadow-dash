export type GameStatus = 'title' | 'playing' | 'gameover';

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
  gaitPhase: number;
  /** Short pre-land buffer (seconds) so slightly early earphone clicks land cleanly into a jump. */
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

export interface WorldState {
  status: GameStatus;
  elapsed: number;
  distance: number;
  score: number;
  speed: number;
  logicalWidth: number;
  nextSpawnGap: number;
  hitFlashTimer: number;
  shakeTrauma: number;
  player: PlayerState;
  obstacles: Obstacle[];
}

export interface Hitbox {
  left: number;
  right: number;
  bottom: number;
  top: number;
}
