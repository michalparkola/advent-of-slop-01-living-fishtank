const rock = new Path2D('M-51 0 -43-24 -21-42 12-51 34-32 48-5 25 4 -25 6Z');
const rockTop = new Path2D('M-43-24 -21-42 12-51 34-32 0-28 -20-17Z');
const rockShade = new Path2D('M0-28 34-32 48-5 25 4 2-1Z');

const frond = new Path2D('M0 0 -3 0 -6-26 -21-51 -17-51 0-29Z');
const branchingFrond = new Path2D('M1 0 -3 0 1-41 15-75 18-75 5-39Z M4-27 21-45 33-49 27-41 4-24Z');
const reed = new Path2D('M0 0 -3 0 -2-40 -9-66 -5-67 3-41Z');

function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, mirror = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size * mirror, size);
  ctx.fillStyle = '#22434c';
  ctx.fill(rock);
  ctx.fillStyle = '#2c535b';
  ctx.fill(rockTop);
  ctx.fillStyle = '#193943';
  ctx.fill(rockShade);
  ctx.restore();
}

function drawPlants(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, mirror = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size * mirror, size);
  ctx.fillStyle = '#376c66';
  ctx.fill(branchingFrond);
  ctx.fillStyle = '#305956';
  ctx.fill(frond);
  ctx.fillStyle = '#244d4e';
  ctx.translate(-12, 0);
  ctx.fill(reed);
  ctx.restore();
}

export function drawScenery(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const size = Math.min(1.45, Math.max(0.52, Math.min(width / 1000, height / 520)));
  const floor = height - 19 * size;

  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.translate(width * 0.095, floor);
  ctx.scale(size, size);
  drawPlants(ctx, -7, -13, 1.18, -1);
  drawRock(ctx, -40, 4, 0.8, -1);
  drawRock(ctx, 10, 0, 1.05);
  drawRock(ctx, 63, 9, 0.42, -1);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.53;
  ctx.translate(width * 0.88, floor + 5 * size);
  ctx.scale(size, size);
  drawPlants(ctx, 38, -7, 0.95);
  drawPlants(ctx, -4, -10, 0.69, -1);
  drawRock(ctx, 30, 0, 0.72, -1);
  drawRock(ctx, -12, 4, 0.48);
  drawRock(ctx, -62, 9, 0.32, -1);
  ctx.restore();
}
