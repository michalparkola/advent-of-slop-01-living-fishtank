import './style.css';
import { IdleArrivals } from './idle-arrivals';
import { drawScenery } from './scenery';
import { counterRadius, predatorColor, predatorLimit, Tank, tribes, windupDuration } from './simulation';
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
const rivalry = element<HTMLButtonElement>('rivalry');
let running = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let scale = 1;
let needsDraw = true;

function updateAvailability() {
  addTribe.disabled = tank.enabled.every(Boolean);
  addPredator.disabled = tank.predators.length >= predatorLimit;
}

function showRivalry() {
  rivalry.setAttribute('aria-checked', String(tank.rivalry));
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
rivalry.addEventListener('click', () => applyControl(() => {
  tank.rivalry = !tank.rivalry;
  showRivalry();
  const url = new URL(location.href);
  if (tank.rivalry) url.searchParams.set('rivalry', '1');
  else url.searchParams.delete('rivalry');
  history.replaceState(null, '', url);
}));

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
  const tail = Math.sin(tank.elapsed * 16 + fish.speed * 0.73) * 1.6;
  ctx.save();
  ctx.translate(fish.x, fish.y);
  ctx.rotate(fish.angle);
  ctx.fillStyle = tribe.color;
  ctx.shadowColor = tribe.color;
  ctx.shadowBlur = fish.countering ? 10 : 4;
  polygon(ctx, [[-3, 0], [-11, -3.1 + tail], [-9.6, tail], [-11, 3.1 + tail]]);
  switch (tribe.shape) {
    case 'dart':
      polygon(ctx, [[8.9, 0], [1, -3.9], [-5.7, -1.7], [-5.7, 1.7], [1, 3.9]]);
      break;
    case 'rhomb':
      polygon(ctx, [[8.2, 0], [0.2, -5.3], [-6.5, 0], [0.2, 5.3]]);
      break;
    case 'round':
      ctx.beginPath();
      ctx.ellipse(0.7, 0, 7.2, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'block':
      polygon(ctx, [[7.5, -2.6], [4.5, -4.4], [-4.7, -4.4], [-6.5, -1.8], [-6.5, 1.8], [-4.7, 4.4], [4.5, 4.4], [7.5, 2.6]]);
      break;
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#10282d';
  ctx.beginPath();
  ctx.arc(4.4, -0.75, 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCounter(ctx: CanvasRenderingContext2D, predator: Predator) {
  const counter = predator.counter;
  if (!counter) return;
  const frontFish = counter.fish[0];
  if (!frontFish) return;
  const color = tribes[frontFish.tribe]!.color;
  const rushProgress = counter.rushAt === undefined ? 0 : Math.min(1, (tank.elapsed - counter.rushAt) / 0.36);
  ctx.save();
  ctx.translate(predator.x, predator.y);
  ctx.rotate((tank.elapsed - counter.startedAt) * 0.62);
  ctx.lineWidth = rushProgress ? 1.7 : 1;
  ctx.strokeStyle = color + (rushProgress ? 'ba' : '67');
  ctx.setLineDash(rushProgress ? [] : [8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, counterRadius - rushProgress * 27, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPredator(ctx: CanvasRenderingContext2D, predator: Predator) {
  ctx.save();
  ctx.translate(predator.x, predator.y);
  ctx.rotate(predator.angle);
  if (!predator.exitSide && predator.phase === 'windup') {
    const charge = 1 - predator.phaseRemaining / windupDuration;
    ctx.scale(1 - charge * 0.09, 1 + charge * 0.06);
  } else if (!predator.exitSide && predator.phase === 'lunge') {
    const wake = ctx.createLinearGradient(-66, 0, -19, 0);
    wake.addColorStop(0, '#ff746e00');
    wake.addColorStop(1, '#ff796d67');
    ctx.fillStyle = wake;
    polygon(ctx, [[-66, 0], [-17, -4], [-9, 0], [-17, 4]]);
  }

  ctx.fillStyle = predatorColor;
  ctx.shadowColor = predatorColor;
  ctx.shadowBlur = predator.phase === 'lunge' && !predator.exitSide ? 14 : 10;
  polygon(ctx, [[-7, 0], [-22, -8], [-19, 0], [-22, 8]]);
  polygon(ctx, [[19, -1], [12, 1], [18, 5], [7, 6.3], [-13, 2.2], [-13, -2.2], [-5, -5], [0, -10], [4, -6], [13, -4.8]]);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#442329';
  ctx.beginPath();
  ctx.arc(12, -2.4, 1.1, 0, Math.PI * 2);
  ctx.fill();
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
  drawScenery(context, tank.width, tank.height);
  drawWater(context);
  for (const predator of tank.predators) drawCounter(context, predator);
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
showRivalry();
requestAnimationFrame(animate);
