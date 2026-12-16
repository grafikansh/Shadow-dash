import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_SPEED,
  MAX_SPEED,
  createWorld,
  getObstacleHitbox,
  getPlayerHitbox,
  hitboxesOverlap,
  requestEarphoneJump,
  resetWorldForPlay,
  stepWorld,
} from './engine';
import { EarphoneInputDeduper, isSupportedMediaKey } from './inputFilter';

test('auto-runner advances distance, score, and speed while playing', () => {
  const world = createWorld(960, 'playing');
  for (let i = 0; i < 60; i++) {
    stepWorld(world, 1 / 60, () => 0.5);
  }
  assert.equal(world.status, 'playing');
  assert.ok(world.distance > BASE_SPEED * 0.9);
  assert.ok(world.score > 10);
  assert.ok(world.speed > BASE_SPEED);
  assert.ok(world.speed <= MAX_SPEED);
});

test('earphone button triggers single jump and blocks double-jump mid-air', () => {
  const world = createWorld(960, 'playing');
  assert.equal(world.player.isGrounded, true);

  // First click launches jump
  const jumped = requestEarphoneJump(world);
  assert.equal(jumped, true);
  assert.equal(world.player.isGrounded, false);
  assert.ok(world.player.vy > 0);

  stepWorld(world, 0.05, () => 0.5);
  const vyBeforeSecondClick = world.player.vy;

  // Second click while rising in mid-air MUST NOT double-jump
  const doubleJump = requestEarphoneJump(world);
  assert.equal(doubleJump, false);
  assert.equal(world.player.vy, vyBeforeSecondClick);

  // Advance until cat lands back on ground
  for (let i = 0; i < 60; i++) {
    stepWorld(world, 0.02, () => 0.5);
  }
  assert.equal(world.player.isGrounded, true);
  assert.equal(world.player.y, 0);
});

test('collision with cactus ends game and jumping cleanly clears cactus', () => {
  const world = createWorld(960, 'playing');

  // Place cactus right ahead of cat on ground
  world.obstacles[0].active = true;
  world.obstacles[0].x = world.player.x + 55;
  world.obstacles[0].width = 34;
  world.obstacles[0].height = 76;

  stepWorld(world, 1 / 60, () => 0.5);
  assert.equal(world.status, 'gameover');

  // Now reset and test jumping over a cactus
  resetWorldForPlay(world, 960);
  world.obstacles[0].active = true;
  world.obstacles[0].x = world.player.x + 120;
  world.obstacles[0].width = 34;
  world.obstacles[0].height = 76;

  requestEarphoneJump(world);
  for (let i = 0; i < 40; i++) {
    stepWorld(world, 1 / 60, () => 0.9);
  }
  assert.equal(world.status, 'playing');

  // Direct hitbox check while high in air
  world.obstacles[0].x = world.player.x + 25;
  world.player.y = 95;
  assert.equal(hitboxesOverlap(getPlayerHitbox(world), getObstacleHitbox(world.obstacles[0])), false);
});

test('input filter accepts only wired earphone media keys and rejects regular keyboard keys', () => {
  assert.equal(isSupportedMediaKey({ key: 'MediaPlayPause' }), true);
  assert.equal(isSupportedMediaKey({ key: 'HeadsetHook' }), true);
  assert.equal(isSupportedMediaKey({ key: 'Unidentified', keyCode: 79 }), true);
  assert.equal(isSupportedMediaKey({ key: 'Unidentified', keyCode: 85 }), true);

  // Regular keyboard gameplay keys MUST be rejected
  assert.equal(isSupportedMediaKey({ key: ' ', code: 'Space', keyCode: 32 }), false);
  assert.equal(isSupportedMediaKey({ key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 }), false);
  assert.equal(isSupportedMediaKey({ key: 'Enter', code: 'Enter', keyCode: 13 }), false);
  assert.equal(isSupportedMediaKey({ key: 'w', code: 'KeyW', keyCode: 87 }), false);
  assert.equal(isSupportedMediaKey({ key: 'MediaPlayPause', repeat: true }), false);
});

test('deduper prevents double-jump trigger from simultaneous keydown + mediaSession', () => {
  const deduper = new EarphoneInputDeduper(55);
  assert.equal(deduper.shouldAccept('keydown', 1000), true);
  assert.equal(deduper.shouldAccept('mediaSession', 1015), false);
  assert.equal(deduper.shouldAccept('mediaSession', 1250), true);
  assert.equal(deduper.shouldAccept('mediaSession', 1500), true);
});
