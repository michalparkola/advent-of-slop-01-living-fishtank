import './style.css';
import { IdleArrivals } from './idle-arrivals';
import { predatorColor, predatorLimit, Tank, tribes } from './simulation';
import type { Fish, Predator } from './simulation';

function element<T extends HTMLElement>(id: string) {
  const match = document.getElementById(id);
  if (!match) throw new Error(`Missing #${id}`);
  return match as T;
}

const canvas = element<HTMLCanvasElement>('tank');
const canvasContext = canvas.getContext('2d');
if (!canvasContext) throw new Error('Canvas 2D is unavailable');
const context = canvasContext;

const tank = new Tank(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
tank.addTribe();
tank.addTribe();
tank.rivalry = new URLSearchParams(location.search).get('rivalry') === '1';
const idle = new IdleArrivals(tank);

const controls = element('controls');
const addTribe = element<HTMLButtonElement>('add-tribe');
const addPredator = element<HTMLButtonElement>('add-predator');
let running = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let scale = 1;
let needsDraw = true;

function updateAvailability() {
  addTribe.disabled = tank.enabled.every(Boolean);
  addPredator.disabled = tank.predators.length >= predatorLimit;
}

function applyControl(add: () => void) {
  idle.stop();
  controls.classList.remove('idle-cue');
  running = true;
  add();
  updateAvailability();
}

addTribe.addEventListener('click', () => applyControl(() => tank.addTribe()));
addPredator.addEventListener('click', () => applyControl(() => tank.addPredator()));

function resize() {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  tank.resize(width, height);
  needsDraw = true;
}
new ResizeObserver(resize).observe(canvas);
resize();

const points = Array.from({ length: 60 }, (_, index) => [
  ((index * 833) % 593) / 593,
  ((index * 487) % 517) / 517,
] as const);

function drawWater(ctx: CanvasRenderingContext2D) {
  const { width, height, elapsed } = tank;
  points.forEach(([u, v], index) => {
    ctx.fillStyle = index % 5 === 0 ? '#99f3de40' : '#9ce7de24';
    const y = (v * height + elapsed * (1 + index % 3)) % height;
    const size = index % 5 === 0 ? 2 : 1;
    ctx.fillRect(Math.floor(u * width), Math.floor(y), size, size);
  });
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

function drawFish(ctx: CanvasRenderingContext2D, fish: Fish) {
  const tribe = tribes[fish.tribe]!;
  ctx.save();
  ctx.translate(fish.x, fish.y);
  ctx.rotate(fish.angle);
  ctx.fillStyle = tribe.color;
  ctx.shadowColor = tribe.color;
  ctx.shadowBlur = fish.countering ? 13 : 7;
  switch (tribe.shape) {
    case 'dart':
      polygon(ctx, [[7, 0], [-5, -4.5], [-2, 0], [-5, 4.5]]);
      break;
    case 'rhomb':
      polygon(ctx, [[6, 0], [-1, -4.1], [-5, 0], [-1, 4.1]]);
      break;
    case 'round':
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'block':
      ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
      break;
  }
  ctx.restore();
}

function drawPredator(ctx: CanvasRenderingContext2D, predator: Predator) {
  if (predator.surrounded) {
    ctx.beginPath();
    ctx.strokeStyle = '#ff746e85';
    ctx.setLineDash([2, 4]);
    ctx.arc(predator.x, predator.y, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(predator.x, predator.y);
  ctx.rotate(predator.angle);
  ctx.fillStyle = predatorColor;
  ctx.shadowColor = predatorColor;
  ctx.shadowBlur = 16;
  polygon(ctx, [[13, -8], [7, 0], [13, 8], [-8, 4.5], [-13, 0], [-8, -4.5]]);
  ctx.restore();
}

const startedAt = performance.now();
let previous = startedAt;
let lastUpdate = 0;
let remainder = 0;
const step = 1 / 60;

function draw() {
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, tank.width, tank.height);
  drawWater(context);
  for (const fish of tank.fish) drawFish(context, fish);
  for (const predator of tank.predators) drawPredator(context, predator);
  for (const pixel of tank.pixels) {
    context.fillStyle = pixel.color;
    context.globalAlpha = Math.min(1, pixel.life * 3);
    context.fillRect(Math.round(pixel.x), Math.round(pixel.y), pixel.size, pixel.size);
  }
  context.globalAlpha = 1;
}

function animate(now: number) {
  if (running) {
    remainder += Math.min((now - previous) / 1000, 0.075);
    while (remainder >= step) {
      tank.step(step);
      remainder -= step;
    }
  }
  previous = now;
  const idleEvent = idle.advance((now - startedAt) / 1000, running);
  if (idleEvent === 'cue') controls.classList.add('idle-cue');
  if (idleEvent === 'arrival') updateAvailability();
  if (running || needsDraw) {
    draw();
    needsDraw = false;
  }
  if (now - lastUpdate > 150 && running) {
    updateAvailability();
    lastUpdate = now;
  }
  requestAnimationFrame(animate);
}
updateAvailability();
requestAnimationFrame(animate);
