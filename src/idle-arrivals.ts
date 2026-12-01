import type { Tank } from './simulation';

const interval = 12;

export class IdleArrivals {
  private nextAt = interval;
  private nextKind: 'predator' | 'school' = 'predator';
  private readonly tank: Tank;

  constructor(tank: Tank) {
    this.tank = tank;
  }

  stop() {
    this.nextAt = Infinity;
  }

  advance(elapsed: number, running = true) {
    if (elapsed < this.nextAt) return;
    if (this.nextAt === interval) {
      this.nextAt = elapsed + interval;
      return 'cue';
    }
    if (!running) return;

    this.nextAt = elapsed + interval;
    const arrived = this.nextKind === 'predator'
      ? this.addPredator() || this.addSchool()
      : this.addSchool() || this.addPredator();
    if (arrived) return 'arrival';
  }

  private addPredator() {
    if (!this.tank.addPredator()) return false;
    this.nextKind = 'school';
    return true;
  }

  private addSchool() {
    const tribe = this.tank.enabled.indexOf(false);
    if (tribe === -1) return false;
    this.tank.setTribe(tribe, true);
    this.nextKind = 'predator';
    return true;
  }
}
