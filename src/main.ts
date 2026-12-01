import './style.css';
import { defenseSize, predatorColor, predatorLimit, Tank, tribes } from './simulation';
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
tank.setTribe(0, true);
tank.setTribe(1, true);

const tribeList = element('tribe-list');
const tribeCount = element('tribe-count');
const fishCount = element('fish-count');
const predatorCount = element('predator-count');
const predatorSetting = element('predator-setting');
const lossCount = element('loss-count');
const clock = element('clock');
const status = element('status');
const pauseButton = element<HTMLButtonElement>('pause');
const pauseLabel = element('pause-label');
const addPredator = element<HTMLButtonElement>('add-predator');
const removePredator = element<HTMLButtonElement>('remove-predator');
const rivalry = element('rivalry');
let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let scale = 1;
let needsDraw = true;

element('defense-size').textContent = String(defenseSize);

const tribeButtons = tribes.map(({ name, color, shape }, tribe) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tribe-button';
  button.setAttribute('aria-label', name);
  button.style.setProperty('--fish-color', color);

  const icon = document.createElement('span');
  icon.className = `shape ${shape}`;
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = name;
  const population = document.createElement('span');
  population.className = 'tribe-population';
  button.append(icon, label, population);
  button.addEventListener('click', () => {
    tank.setTribe(tribe, !tank.enabled[tribe]);
    updateInterface();
  });
  tribeList.append(button);
  return { button, population };
});

function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

function updateCounts() {
  const counts = tank.tribeCounts();
  for (const [index, { button, population }] of tribeButtons.entries()) {
    const pressed = String(tank.enabled[index]);
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    setText(population, tank.enabled[index] ? String(counts[index]) : 'Off');
  }
  setText(tribeCount, `${tank.enabled.filter(Boolean).length} / ${tribes.length}`);
  setText(fishCount, String(tank.fish.length));
  setText(predatorCount, String(tank.predators.length));
  setText(predatorSetting, String(tank.predators.length));
  setText(lossCount, String(tank.losses));
  const minutes = Math.floor(tank.elapsed / 60);
  const seconds = Math.floor(tank.elapsed % 60);
  setText(clock, `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
  addPredator.disabled = tank.predators.length >= predatorLimit;
  removePredator.disabled = tank.predators.length === 0;
}

function updateInterface() {
  updateCounts();
  status.textContent = paused ? 'Paused' : 'Live';
  status.dataset.paused = String(paused);
  pauseButton.dataset.paused = String(paused);
  pauseLabel.textContent = paused ? 'Resume' : 'Pause';
  rivalry.setAttribute('aria-checked', String(tank.rivalry));
  needsDraw = true;
}

pauseButton.addEventListener('click', () => {
  paused = !paused;
  updateInterface();
});
element('reset').addEventListener('click', () => {
  tank.reset();
  updateInterface();
});
addPredator.addEventListener('click', () => {
  tank.addPredator();
  updateInterface();
});
removePredator.addEventListener('click', () => {
  tank.removePredator();
  updateInterface();
});
rivalry.addEventListener('click', () => {
  tank.rivalry = !tank.rivalry;
  updateInterface();
});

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
  const radius = Math.min(width, height) * 0.22;
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#80ddd326';
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#80ddd319';
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius * 1.54, 0, Math.PI * 2);
  ctx.moveTo(width / 2 - 8, height / 2);
  ctx.lineTo(width / 2 + 8, height / 2);
  ctx.moveTo(width / 2, height / 2 - 8);
  ctx.lineTo(width / 2, height / 2 + 8);
  ctx.stroke();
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

let previous = performance.now();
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
  if (!paused) {
    remainder += Math.min((now - previous) / 1000, 0.075);
    while (remainder >= step) {
      tank.step(step);
      remainder -= step;
    }
  }
  previous = now;
  if (!paused || needsDraw) {
    draw();
    needsDraw = false;
  }
  if (now - lastUpdate > 150 && !paused) {
    updateCounts();
    lastUpdate = now;
  }
  requestAnimationFrame(animate);
}
updateInterface();
requestAnimationFrame(animate);
