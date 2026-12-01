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

type Body = { x: number; y: number; vx: number; vy: number; angle: number };

export type Fish = Body & {
  tribe: number; speed: number; cooldown: number; countering: boolean; scoutPhase?: number;
};
export type Predator = Body & { health: number; cooldown: number; surrounded: boolean };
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
  private predatorsSelected = 0;
  private nextClash = 0;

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
      body.x *= width / this.width;
      body.y *= height / this.height;
    }
    this.width = width;
    this.height = height;
  }

  setTribe(tribe: number, enabled: boolean) {
    if (this.enabled[tribe] === undefined || this.enabled[tribe] === enabled) return;
    this.enabled[tribe] = enabled;
    if (enabled) this.spawnSchool(tribe);
    else this.fish = this.fish.filter(fish => fish.tribe !== tribe);
  }

  addPredator() {
    if (this.predators.length === predatorLimit) return;
    this.predatorsSelected = this.predators.length + 1;
    return this.spawnPredator();
  }

  removePredator() {
    if (this.predators.length === 0) return;
    this.predators.pop();
    this.predatorsSelected = this.predators.length;
  }

  reset() {
    this.fish = [];
    this.predators = [];
    this.pixels = [];
    this.elapsed = 0;
    this.losses = 0;
    this.nextClash = 0;
    this.enabled.forEach((enabled, tribe) => {
      if (enabled) this.spawnSchool(tribe);
    });
    for (let i = 0; i < this.predatorsSelected; i++) this.spawnPredator();
  }

  private spawnSchool(tribe: number) {
    const orbit = this.orbit(tribe);
    const spread = Math.min(this.width, this.height) * 0.12;
    const heading = Math.atan2(-Math.sin(orbit.phase), Math.cos(orbit.phase));
    for (let i = 0; i < schoolSize; i++) {
      const angle = this.random() * Math.PI * 2;
      const radius = Math.sqrt(this.random()) * spread;
      const speed = 42 + this.random() * 18;
      const scout = i >= schoolSize - 5;
      this.fish.push({
        x: orbit.x + Math.cos(angle) * (scout ? radius + spread : radius),
        y: orbit.y + Math.sin(angle) * (scout ? radius + spread : radius),
        vx: Math.cos(heading) * speed,
        vy: Math.sin(heading) * speed,
        angle: heading,
        speed,
        tribe,
        cooldown: 0,
        countering: false,
        scoutPhase: scout ? i * 1.26 : undefined,
      });
    }
  }

  private spawnPredator() {
    const side = this.predators.length % 2;
    const predator = {
      x: this.width * (side ? 0.87 : 0.13),
      y: this.height * (0.25 + 0.5 * this.random()),
      vx: side ? -55 : 55,
      vy: 0,
      angle: side ? Math.PI : 0,
      cooldown: 0,
      health: 2.8,
      surrounded: false,
    };
    this.predators.push(predator);
    return predator;
  }

  private orbit(tribe: number) {
    const phase = this.elapsed * (tribe % 2 ? -0.23 : 0.21) + 2.45 + tribe * Math.PI / 2;
    return {
      phase,
      x: this.width * (0.5 + 0.25 * Math.cos(phase)),
      y: this.height * (0.5 + 0.25 * Math.sin(phase)),
    };
  }

  step(dt: number) {
    this.elapsed += dt;
    const orbits = tribes.map((_, tribe) => this.orbit(tribe));
    const crowd = new Map<Fish, number>();
    const counterTargets = new Map<Fish, Predator>();
    const defeated = new Set<Fish>();
    for (const fish of this.fish) {
      if (defeated.has(fish)) continue;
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
        if (other === fish || defeated.has(other)) continue;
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
    for (const predator of this.predators) {
      let target: Fish | undefined;
      let bestScore = Infinity;
      let countering = 0;
      let caught: Fish | undefined;
      let closestCatch = 12 ** 2;
      predator.cooldown = Math.max(0, predator.cooldown - dt);
      for (const fish of this.fish) {
        if (defeated.has(fish)) continue;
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
    if (defeated.size) this.fish = this.fish.filter(fish => !defeated.has(fish));
    if (defeatedPredators.size) this.predators = this.predators.filter(predator => !defeatedPredators.has(predator));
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
