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

test('add tribe fills one free slot and respects the four-tribe cap', () => {
  const tank = tankWith([0, 2]);
  assert.equal(tank.addTribe(), true);
  assert.deepEqual(tank.tribeCounts(), [schoolSize, schoolSize, schoolSize, 0]);
  assert.equal(tank.addTribe(), true);
  assert.equal(tank.addTribe(), false);
  assert.equal(tank.fish.length, 4 * schoolSize);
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
  Object.assign(predator, { phase: 'lunge', phaseRemaining: 0.4 });
  tank.step(1 / 60);
  assert.ok(!tank.fish.includes(prey));
  assert.equal(tank.fish.length, 10);
  assert.ok(tank.pixels.length > 0);
});

test('a tightly gathered school can surround and defeat a predator', () => {
  const tank = tankWith();
  tank.fish.splice(18);
  const predator = tank.addPredator();
  position(predator, 425, 240);
  Object.assign(predator, { phase: 'recover', phaseRemaining: 0.95 });
  tank.fish.forEach((fish, index) => {
    const angle = index * Math.PI * 2 / tank.fish.length;
    position(fish, 425 + Math.cos(angle) * 16, 240 + Math.sin(angle) * 16);
  });
  let formedRing = false;
  let rushed = false;
  for (let frame = 0; frame < 300 && tank.predators.length; frame++) {
    tank.step(1 / 60);
    formedRing ||= !!predator.counter;
    rushed ||= predator.counter?.rushAt !== undefined;
  }
  assert.ok(formedRing);
  assert.ok(rushed);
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

test('a surviving predator exits after 12 seconds in the tank', () => {
  const tank = tankWith([]);
  const predator = tank.addPredator();
  for (let frame = 0; frame < 60 && predator.entering; frame++) tank.step(1 / 60);
  assert.equal(predator.entering, false);
  for (let frame = 0; frame < 719; frame++) tank.step(1 / 60);
  assert.equal(predator.exitSide, undefined);
  tank.step(1 / 60);
  tank.step(1 / 60);
  assert.ok(predator.exitSide);
  assert.ok(tank.predators.includes(predator));
  for (let frame = 0; frame < 300 && tank.predators.length; frame++) tank.step(1 / 60);
  assert.equal(tank.predators.length, 0);
  assert.ok(predator.x < -24 || predator.x > tank.width + 24);
  assert.equal(tank.losses, 0);
  assert.equal(tank.pixels.length, 0);
});

test('a close target does not interrupt normal swimming before a lunge is due', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  position(predator, 420, 240);
  predator.vx = 95;
  tank.fish.forEach((fish, index) => position(fish, 500 + index, 240));

  for (let frame = 0; frame < 20; frame++) {
    tank.step(1 / 60);
    assert.equal(predator.phase, 'hunt');
  }
  assert.ok(predator.x > 440);
});

test('a predator swims through the windup before making a short burst', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  position(predator, 420, 240);
  Object.assign(predator, { vx: 95, nextLungeAt: 0 });
  tank.fish.forEach((fish, index) => position(fish, 500 + index, 240));
  tank.step(1 / 60);
  assert.equal(predator.phase, 'windup');
  const x = predator.x;
  for (let frame = 0; frame < 7; frame++) tank.step(1 / 60);
  assert.ok(predator.x - x > 8);
  for (let frame = 0; frame < 8 && predator.phase !== 'lunge'; frame++) tank.step(1 / 60);
  assert.equal(predator.phase, 'lunge');
  assert.ok(predator.nextLungeAt - tank.elapsed > 4);
  let speed = 0;
  for (let frame = 0; frame < 12; frame++) {
    tank.step(1 / 60);
    speed = Math.max(speed, Math.hypot(predator.vx, predator.vy));
  }
  assert.ok(speed > 190);
});

test('a predator turns toward prey behind it before it can lunge', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  position(predator, 420, 240);
  Object.assign(predator, { vx: -95, nextLungeAt: 0 });
  tank.fish.forEach((fish, index) => position(fish, 500 + index, 240));
  tank.step(1 / 60);
  assert.equal(predator.phase, 'hunt');
  assert.ok(predator.vx > -95 && predator.vx < 0);
});

test('a counterattack breaks when its school falls below nine fighters', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  position(predator, 425, 240);
  Object.assign(predator, { phase: 'recover', phaseRemaining: 2 });
  tank.fish.forEach((fish, index) => {
    const angle = index * Math.PI * 2 / tank.fish.length;
    position(fish, 425 + Math.cos(angle) * 56, 240 + Math.sin(angle) * 56);
  });
  tank.step(1 / 60);
  assert.ok(predator.counter);
  assert.ok(tank.fish.filter(fish => fish.countering).length >= 9);
  for (const fish of predator.counter.fish.slice(0, -8)) {
    tank.fish.splice(tank.fish.indexOf(fish), 1);
  }
  tank.step(1 / 60);
  assert.equal(predator.counter, undefined);
  assert.equal(predator.surrounded, false);
});

test('tribes split, circle, group, or hold near a lunging predator', () => {
  function response(tribe, phase = 'lunge') {
    const tank = tankWith([tribe]);
    const fish = tank.fish[0];
    position(fish, 510, 224);
    if (phase) {
      const predator = tank.addPredator();
      position(predator, 420, 240);
      Object.assign(predator, { phase, phaseRemaining: 0.18 });
    }
    tank.step(1 / 60);
    return [fish.vx, fish.vy];
  }
  const [dartX, dartY] = response(0);
  const [, rhombY] = response(1);
  const [roundX, roundY] = response(2);
  assert.ok(dartY < -Math.abs(dartX) * 2);
  assert.ok(rhombY > 0);
  assert.ok(roundX > Math.abs(roundY));
  assert.deepEqual(response(3, 'windup'), response(3, null));
  assert.ok(response(3)[0] > response(3, null)[0]);
});

test('a predator slows a little but keeps swimming after a lunge', () => {
  const tank = tankWith();
  const predator = tank.addPredator();
  position(predator, 300, 240);
  Object.assign(predator, { vx: 95, nextLungeAt: 0 });
  tank.fish.forEach((fish, index) => position(fish, 380 + index, 240));
  for (let frame = 0; frame < 60 && predator.phase !== 'recover'; frame++) tank.step(1 / 60);
  assert.equal(predator.phase, 'recover');
  const speeds = [];
  for (let frame = 0; frame < 50 && predator.phase === 'recover'; frame++) {
    tank.step(1 / 60);
    speeds.push(Math.hypot(predator.vx, predator.vy));
  }
  const settled = speeds.slice(15);
  assert.ok(settled.length > 10);
  assert.ok(Math.min(...settled) > 60, `slowest recovery speed ${Math.min(...settled)}`);
  assert.ok(Math.max(...settled) < 105, `fastest recovery speed ${Math.max(...settled)}`);
});

test('a school can still counterattack a predator that keeps swimming', () => {
  const tank = tankWith();
  tank.fish.splice(18);
  const predator = tank.addPredator();
  position(predator, 300, 240);
  Object.assign(predator, { phase: 'recover', phaseRemaining: 0.95, vx: 85 });
  tank.fish.forEach((fish, index) => {
    const angle = index * Math.PI * 2 / tank.fish.length;
    position(fish, 300 + Math.cos(angle) * 16, 240 + Math.sin(angle) * 16);
  });
  let rushed = false;
  let travelled = 0;
  for (let frame = 0; frame < 360 && tank.predators.length; frame++) {
    const x = predator.x;
    tank.step(1 / 60);
    travelled += Math.abs(predator.x - x);
    rushed ||= predator.counter?.rushAt !== undefined;
  }
  assert.ok(rushed);
  assert.ok(travelled > 40, `travelled ${travelled}`);
  assert.equal(tank.predators.length, 0);
});
