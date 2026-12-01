import assert from 'node:assert/strict';
import test from 'node:test';
import { Tank, schoolSize } from '../src/simulation.ts';

function tankWith(tribes = [0]) {
  const tank = new Tank(850, 480, () => 0.6);
  for (const tribe of tribes) tank.setTribe(tribe, true);
  return tank;
}

function position(fish, x, y) {
  Object.assign(fish, { x, y, vx: 0, vy: 0, entering: false });
}

test('tribes toggle independently and reset preserves the selected rules', () => {
  const tank = tankWith([0, 1]);
  assert.equal(tank.fish.length, 2 * schoolSize);
  tank.setTribe(1, false);
  tank.setTribe(2, true);
  assert.deepEqual(tank.tribeCounts(), [schoolSize, 0, schoolSize, 0]);
  tank.addPredator();
  tank.rivalry = true;
  tank.reset();
  assert.equal(tank.predators.length, 1);
  assert.equal(tank.rivalry, true);
  assert.deepEqual(tank.tribeCounts(), [schoolSize, 0, schoolSize, 0]);
  tank.removePredator();
  assert.equal(tank.predators.length, 0);
});

test('isolated prey flee, then burst into pixels on contact', () => {
  const tank = tankWith();
  tank.fish.splice(11);
  const prey = tank.fish[0];
  const predator = tank.addPredator();
  tank.fish.slice(1).forEach((fish, index) => position(fish, 680 + index * 6, 350));
  position(prey, 350, 240);
  position(predator, 410, 240);
  tank.step(1 / 60);
  assert.ok(prey.vx < 0);
  position(predator, prey.x, prey.y);
  tank.step(1 / 60);
  assert.ok(!tank.fish.includes(prey));
  assert.equal(tank.fish.length, 10);
  assert.ok(tank.pixels.length > 0);
});

test('a tightly gathered school can surround and defeat a predator', () => {
  const tank = tankWith();
  tank.fish.splice(11);
  const predator = tank.addPredator();
  position(predator, 425, 240);
  tank.fish.forEach((fish, index) => {
    const angle = index * Math.PI * 2 / tank.fish.length;
    position(fish, 425 + Math.cos(angle) * 16, 240 + Math.sin(angle) * 16);
  });
  for (let frame = 0; frame < 300 && tank.predators.length; frame++) tank.step(1 / 60);
  assert.equal(tank.predators.length, 0);
  assert.ok(tank.fish.length > 0);
});

test('rival schools fight on contact when rivalry is enabled', () => {
  const tank = tankWith([0, 1]);
  tank.fish = [...tank.fish.slice(0, 11), ...tank.fish.slice(schoolSize, schoolSize + 11)];
  position(tank.fish[0], 425, 240);
  position(tank.fish[11], 426, 241);
  tank.step(1 / 60);
  assert.equal(tank.fish.length, 22);
  tank.rivalry = true;
  tank.step(1 / 60);
  assert.equal(tank.fish.length, 21);
  assert.ok(tank.pixels.length > 0);
});

test('rival schools seek each other across the tank', () => {
  const tank = tankWith([0, 2]);
  tank.rivalry = true;
  for (let frame = 0; frame < 600 && tank.losses === 0; frame++) tank.step(1 / 60);
  assert.ok(tank.losses > 0);
});

test('new fish and predators swim in from beyond the tank edges', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  const offscreen = body => body.x < 0 || body.x > tank.width;
  assert.ok(tank.fish.every(offscreen));
  assert.ok(offscreen(predator));
  tank.step(1 / 60);
  assert.ok(tank.fish.every(offscreen));
  assert.ok(offscreen(predator));
  for (let frame = 0; frame < 60; frame++) tank.step(1 / 60);
  assert.ok(tank.fish.some(fish => !offscreen(fish)));
  assert.ok(tank.predators.some(predator => !offscreen(predator)));
});

test('a school retreats below 33% and switches off when the last fish leaves', () => {
  const tank = tankWith();
  tank.fish.splice(11);
  tank.fish.forEach((fish, index) => position(fish, 120 + index * 6, 240));
  tank.step(1 / 60);
  for (let frame = 0; frame < 150; frame++) tank.step(1 / 60);
  assert.equal(tank.fish.length, 11);
  tank.fish.pop();
  tank.fish.forEach((fish, index) => position(fish, 80 + index * 5, 240));
  tank.step(1 / 60);
  assert.equal(tank.enabled[0], true);
  assert.equal(tank.fish.length, 10);
  for (let frame = 0; frame < 180 && tank.fish.length; frame++) tank.step(1 / 60);
  assert.equal(tank.enabled[0], false);
  assert.equal(tank.fish.length, 0);
  assert.equal(tank.losses, 0);
  assert.equal(tank.pixels.length, 0);
  tank.setTribe(0, true);
  assert.equal(tank.fish.length, schoolSize);
});
