import assert from 'node:assert/strict';
import test from 'node:test';
import { IdleArrivals } from '../src/idle-arrivals.ts';
import { Tank, predatorLimit } from '../src/simulation.ts';

test('idle sequence cues at 12 seconds and alternates arrivals from 24 seconds', () => {
  const tank = new Tank(850, 480);
  tank.setTribe(0, true);
  tank.setTribe(1, true);
  const idle = new IdleArrivals(tank);
  assert.equal(idle.advance(11.9), undefined);
  assert.equal(idle.advance(12), 'cue');
  assert.equal(idle.advance(23.9), undefined);
  assert.equal(tank.predators.length, 0);
  assert.equal(idle.advance(24), 'arrival');
  assert.equal(tank.predators.length, 1);
  assert.equal(idle.advance(36), 'arrival');
  assert.deepEqual(tank.enabled, [true, true, true, false]);
  assert.equal(idle.advance(48), 'arrival');
  assert.equal(tank.predators.length, 2);
  assert.equal(idle.advance(60), 'arrival');
  assert.deepEqual(tank.enabled, [true, true, true, true]);
  assert.equal(idle.advance(72), 'arrival');
  assert.equal(idle.advance(84), 'arrival');
  assert.equal(tank.predators.length, 4);
});

test('manual input stops future cues and arrivals', () => {
  const tank = new Tank(850, 480);
  const idle = new IdleArrivals(tank);
  assert.equal(idle.advance(12), 'cue');
  idle.stop();
  assert.equal(idle.advance(24), undefined);
  assert.equal(idle.advance(96), undefined);
  assert.equal(tank.predators.length, 0);
});

test('automatic arrivals respect both caps and fill the available slot', () => {
  const tank = new Tank(850, 480);
  for (let tribe = 0; tribe < tank.enabled.length; tribe++) tank.setTribe(tribe, true);
  for (let i = 0; i < predatorLimit; i++) tank.addPredator();
  const idle = new IdleArrivals(tank);
  idle.advance(12);
  assert.equal(idle.advance(24), undefined);
  assert.equal(tank.predators.length, predatorLimit);
  tank.setTribe(2, false);
  assert.equal(idle.advance(36), 'arrival');
  assert.equal(tank.enabled[2], true);
  tank.removePredator();
  assert.equal(idle.advance(48), 'arrival');
  assert.equal(tank.predators.length, predatorLimit);
});

test('a paused tank can cue the controls without automatic arrivals', () => {
  const tank = new Tank(850, 480);
  const idle = new IdleArrivals(tank);
  assert.equal(idle.advance(12, false), 'cue');
  assert.equal(idle.advance(24, false), undefined);
  assert.equal(tank.predators.length, 0);
});
