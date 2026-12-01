export const tribes = [
  { name: 'Darts', shape: 'dart', color: '#67edbb' },
  { name: 'Rhombs', shape: 'rhomb', color: '#b8a2ff' },
  { name: 'Rounds', shape: 'round', color: '#ffcb75' },
  { name: 'Blocks', shape: 'block', color: '#72cfff' },
] as const;

export const predatorColor = '#ff746e';
export const schoolSize = 32;
export const defenseSize = 9;
export const predatorLimit = 5;
const predatorStay = 12;

type Body = { x: number; y: number; vx: number; vy: number; angle: number };
type Swimmer = Body & { entering: boolean };
type Side = 'left' | 'right';

export type Fish = Swimmer & {
  tribe: number; speed: number; cooldown: number; countering: boolean; scoutPhase?: number;
};
export type Predator = Swimmer & {
  health: number; cooldown: number; surrounded: boolean; timeRemaining: number; exitSide?: Side;
};
export type Pixel = Body & { life: number; size: number; color: string };

type Point = Pick<Body, 'x' | 'y'>;

function distanceSquared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export class Tank {
  fish: Fish[] = [];
  predators: Predator[] = [];
  pixels: Pixel[] = [];
  readonly enabled = tribes.map(() => false);
  rivalry = false;
  losses = 0;
  elapsed = 0;
  width: number;
  height: number;
  private readonly random: () => number;
  private nextClash = 0;
  private readonly retreatSides = tribes.map<Side | undefined>(() => undefined);

  constructor(width: number, height: number, random = Math.random) {
    this.width = width;
    this.height = height;
    this.random = random;
  }

  tribeCounts() {
    const counts = tribes.map(() => 0);
    for (const fish of this.fish) counts[fish.tribe]!++;
    return counts;
  }

  resize(width: number, height: number) {
    for (const body of [...this.fish, ...this.predators, ...this.pixels]) {
      if (body.x > this.width) body.x += width - this.width;
      else if (body.x >= 0) body.x *= width / this.width;
      body.y *= height / this.height;
    }
    this.width = width;
    this.height = height;
  }

  setTribe(tribe: number, enabled: boolean) {
    if (this.enabled[tribe] === undefined || this.enabled[tribe] === enabled) return;
    this.enabled[tribe] = enabled;
    this.retreatSides[tribe] = undefined;
    if (enabled) this.spawnSchool(tribe);
    else this.fish = this.fish.filter(fish => fish.tribe !== tribe);
  }

  addTribe() {
    const tribe = this.enabled.indexOf(false);
    if (tribe === -1) return false;
    this.setTribe(tribe, true);
    return true;
  }

  addPredator() {
    if (this.predators.length === predatorLimit) return;
    return this.spawnPredator();
  }

  private spawnSchool(tribe: number) {
    const orbit = this.orbit(tribe);
    const spread = Math.min(this.height * 0.12, 55);
    const fromLeft = tribe % 2 === 0;
    const heading = fromLeft ? 0 : Math.PI;
    for (let i = 0; i < schoolSize; i++) {
      const gap = 22 + i * 2.7 + this.random() * 18;
      const offset = (this.random() * 2 - 1) * spread;
      const speed = 42 + this.random() * 18;
      const scout = i >= schoolSize - 5;
      this.fish.push({
        x: fromLeft ? -gap : this.width + gap,
        y: orbit.y + offset,
        vx: fromLeft ? speed : -speed,
        vy: 0,
        angle: heading,
        entering: true,
        speed,
        tribe,
        cooldown: 0,
        countering: false,
        scoutPhase: scout ? i * 1.26 : undefined,
      });
    }
  }

  private spawnPredator() {
    const fromLeft = this.predators.length % 2 === 0;
    const predator = {
      x: fromLeft ? -36 : this.width + 36,
      y: this.height * (0.25 + 0.5 * this.random()),
      vx: fromLeft ? 110 : -110,
      vy: 0,
      angle: fromLeft ? 0 : Math.PI,
      entering: true,
      cooldown: 0,
      health: 2.8,
      surrounded: false,
      timeRemaining: predatorStay,
    };
    this.predators.push(predator);
    return predator;
  }

  private orbit(tribe: number) {
    const phase = this.elapsed * (tribe % 2 ? -0.23 : 0.21) + 2.45 + tribe * Math.PI / 2;
    return {
      x: this.width * (0.5 + 0.25 * Math.cos(phase)),
      y: this.height * (0.5 + 0.25 * Math.sin(phase)),
    };
  }

  step(dt: number) {
    this.elapsed += dt;
    for (const predator of this.predators) {
      if (predator.entering || predator.exitSide) continue;
      predator.timeRemaining -= dt;
      if (predator.timeRemaining <= 0) {
        predator.exitSide = this.nearestSide(predator.x);
        predator.surrounded = false;
      }
    }
    const orbits = tribes.map((_, tribe) => this.orbit(tribe));
    const crowd = new Map<Fish, number>();
    const counterTargets = new Map<Fish, Predator>();
    const defeated = new Set<Fish>();
    const departed = new Set<Fish>();
    for (const fish of this.fish) {
      if (defeated.has(fish)) continue;
      const retreatSide = this.retreatSides[fish.tribe];
      if (retreatSide) {
        this.moveOffscreen(fish, retreatSide, fish.speed * 2.35, dt);
        fish.countering = false;
        if (fish.x < -24 || fish.x > this.width + 24) departed.add(fish);
        continue;
      }
      if (fish.entering) {
        this.enter(fish, dt);
        continue;
      }
      const orbit = orbits[fish.tribe]!;
      let ax = (orbit.x - fish.x) * 0.59;
      let ay = (orbit.y - fish.y) * 0.59;
      if (fish.scoutPhase !== undefined) {
        const phase = fish.scoutPhase + this.elapsed * 0.73;
        const excursion = Math.min(this.width, this.height) * 0.25;
        ax += Math.cos(phase) * excursion;
        ay += Math.sin(phase) * excursion;
      }
      let nearby = 1;
      let swarm = 1;
      let centerX = 0;
      let centerY = 0;
      let velocityX = 0;
      let velocityY = 0;
      let rival: Fish | undefined;
      let rivalDistance = Infinity;
      for (const other of this.fish) {
        if (other === fish || other.entering || this.retreatSides[other.tribe] || defeated.has(other)) continue;
        const square = distanceSquared(fish, other);
        if (other.tribe === fish.tribe && square < 84 ** 2) {
          nearby++;
          if (square < 36 ** 2) swarm++;
          centerX += other.x;
          centerY += other.y;
          velocityX += other.vx;
          velocityY += other.vy;
        }
        if (this.rivalry && other.tribe !== fish.tribe && square < rivalDistance) {
          rival = other;
          rivalDistance = square;
        }
        if (square > 0 && square < 21 ** 2) {
          const distance = Math.sqrt(square);
          const force = (21 - distance) * 7 / distance;
          ax += (fish.x - other.x) * force;
          ay += (fish.y - other.y) * force;
        }
      }
      if (nearby > 1) {
        const cohesion = fish.scoutPhase === undefined ? 0.65 : 0.15;
        ax += (centerX / (nearby - 1) - fish.x) * cohesion + (velocityX / (nearby - 1) - fish.vx) * 0.88;
        ay += (centerY / (nearby - 1) - fish.y) * cohesion + (velocityY / (nearby - 1) - fish.vy) * 0.88;
      }
      crowd.set(fish, swarm);
      fish.cooldown = Math.max(0, fish.cooldown - dt);

      let threat: Predator | undefined;
      let threatDistance = 136 ** 2;
      for (const predator of this.predators) {
        if (predator.entering || predator.exitSide) continue;
        const square = distanceSquared(fish, predator);
        if (square >= threatDistance) continue;
        threat = predator;
        threatDistance = square;
      }
      fish.countering = !!threat && swarm >= defenseSize;
      if (threat) {
        if (fish.countering) {
          counterTargets.set(fish, threat);
          ax = ax * 0.25 + (threat.x - fish.x) * 3.8 - fish.vx * 1.25;
          ay = ay * 0.25 + (threat.y - fish.y) * 3.8 - fish.vy * 1.25;
        } else {
          const distance = Math.max(1, Math.sqrt(threatDistance));
          const force = (136 - distance) * 3.5 / distance;
          ax = ax * 0.35 + (fish.x - threat.x) * force;
          ay = ay * 0.35 + (fish.y - threat.y) * force;
        }
      } else if (rival) {
        const pursuit = Math.min(1.65, 150 / Math.sqrt(rivalDistance));
        ax = ax * 0.6 + (rival.x - fish.x) * pursuit;
        ay = ay * 0.6 + (rival.y - fish.y) * pursuit;
      }
      this.move(fish, ax, ay, fish.speed * (threat ? 1.7 : 1), dt, 3);

      if (rival && this.elapsed >= this.nextClash && fish.cooldown === 0 && rivalDistance < 11 ** 2) {
        const rivalCrowd = crowd.get(rival) ?? this.fish.filter(other =>
          other.tribe === rival.tribe && distanceSquared(other, rival) < 36 ** 2).length;
        const advantage = Math.max(-0.25, Math.min(0.25, (swarm - rivalCrowd) * 0.035));
        const fishWins = this.random() < 0.5 + advantage;
        (fishWins ? fish : rival).cooldown = 0.55;
        defeated.add(fishWins ? rival : fish);
        this.nextClash = this.elapsed + 0.21;
      }
    }

    const defeatedPredators = new Set<Predator>();
    const departedPredators = new Set<Predator>();
    for (const predator of this.predators) {
      if (predator.exitSide) {
        this.moveOffscreen(predator, predator.exitSide, 145, dt);
        if (predator.x < -32 || predator.x > this.width + 32) departedPredators.add(predator);
        continue;
      }
      if (predator.entering) {
        this.enter(predator, dt);
        continue;
      }
      let target: Fish | undefined;
      let bestScore = Infinity;
      let countering = 0;
      let caught: Fish | undefined;
      let closestCatch = 12 ** 2;
      predator.cooldown = Math.max(0, predator.cooldown - dt);
      for (const fish of this.fish) {
        if (fish.entering || this.retreatSides[fish.tribe] || defeated.has(fish)) continue;
        const square = distanceSquared(predator, fish);
        if (counterTargets.get(fish) === predator && square < 37 ** 2) countering++;
        if (!fish.countering && square < closestCatch) {
          caught = fish;
          closestCatch = square;
        }
        const score = Math.sqrt(square) + Math.min(crowd.get(fish) ?? 1, defenseSize) * 5;
        if (score >= bestScore) continue;
        target = fish;
        bestScore = score;
      }
      predator.surrounded = countering >= 4;
      if (predator.surrounded) {
        predator.health -= countering * 0.25 * dt;
        if (predator.health <= 0) {
          defeatedPredators.add(predator);
          this.burst(predator, 25);
          continue;
        }
      } else if (caught && predator.cooldown === 0) {
        defeated.add(caught);
        predator.cooldown = 0.48;
      }
      const aim = target ?? {
        x: this.width * (0.5 + Math.sin(this.elapsed * 0.8) * 0.32),
        y: this.height * (0.5 + Math.cos(this.elapsed * 0.7) * 0.32),
      };
      this.move(predator,
        (aim.x - predator.x) * 2.3 - predator.vx * 0.72,
        (aim.y - predator.y) * 2.3 - predator.vy * 0.72,
        predator.surrounded ? 31 : 106, dt, 5);
    }

    for (const fish of defeated) this.burst(fish, 12);
    if (defeated.size || departed.size) {
      this.fish = this.fish.filter(fish => !defeated.has(fish) && !departed.has(fish));
    }
    this.updateRetreats();
    if (defeatedPredators.size || departedPredators.size) {
      this.predators = this.predators.filter(predator =>
        !defeatedPredators.has(predator) && !departedPredators.has(predator));
    }
    this.losses += defeated.size + defeatedPredators.size;
    for (const pixel of this.pixels) {
      pixel.x += pixel.vx * dt;
      pixel.y += pixel.vy * dt;
      pixel.vx *= 0.97;
      pixel.vy *= 0.97;
      pixel.life -= dt;
    }
    this.pixels = this.pixels.filter(pixel => pixel.life > 0);
  }

  private enter(body: Swimmer, dt: number) {
    body.x += body.vx * dt;
    const inset = Math.min(20, this.width / 3);
    body.entering = body.vx > 0 ? body.x < inset : body.x > this.width - inset;
  }

  private nearestSide(x: number): Side {
    return x < this.width / 2 ? 'left' : 'right';
  }

  private moveOffscreen(body: Body, side: Side, speed: number, dt: number) {
    const targetVx = side === 'left' ? -speed : speed;
    body.vx += (targetVx - body.vx) * Math.min(1, dt * 7);
    body.vy *= Math.max(0, 1 - dt * 4);
    body.x += body.vx * dt;
    body.y = Math.max(3, Math.min(this.height - 3, body.y + body.vy * dt));
    body.angle = Math.atan2(body.vy, body.vx);
  }

  private updateRetreats() {
    this.tribeCounts().forEach((count, tribe) => {
      if (!this.enabled[tribe] || count >= schoolSize * 0.33) return;
      if (count === 0) {
        this.setTribe(tribe, false);
      } else if (!this.retreatSides[tribe]) {
        const totalX = this.fish.reduce((total, fish) => fish.tribe === tribe ? total + fish.x : total, 0);
        this.retreatSides[tribe] = this.nearestSide(totalX / count);
      }
    });
  }

  private move(body: Body, ax: number, ay: number, limit: number, dt: number, inset: number) {
    const margin = 30;
    ax += Math.max(0, margin - body.x) * 12 - Math.max(0, body.x - this.width + margin) * 12;
    ay += Math.max(0, margin - body.y) * 12 - Math.max(0, body.y - this.height + margin) * 12;
    body.vx += ax * dt;
    body.vy += ay * dt;
    const speed = Math.hypot(body.vx, body.vy);
    if (speed > limit) {
      body.vx *= limit / speed;
      body.vy *= limit / speed;
    }
    const nextX = body.x + body.vx * dt;
    const nextY = body.y + body.vy * dt;
    body.x = Math.min(this.width - inset, Math.max(inset, nextX));
    body.y = Math.min(this.height - inset, Math.max(inset, nextY));
    if (body.x !== nextX) body.vx *= -0.55;
    if (body.y !== nextY) body.vy *= -0.55;
    if (speed > 5) body.angle = Math.atan2(body.vy, body.vx);
  }

  private burst(body: Body, count: number) {
    const colors = ['#ff4f60', '#ff746e', '#f32c4d'];
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const speed = 20 + this.random() * 100;
      this.pixels.push({
        x: body.x, y: body.y,
        vx: body.vx * 0.2 + Math.cos(angle) * speed,
        vy: body.vy * 0.2 + Math.sin(angle) * speed,
        angle,
        size: 2 + Math.floor(this.random() * 4),
        color: colors[i % colors.length]!,
        life: 0.36 + this.random() * 0.46,
      });
    }
  }
}
