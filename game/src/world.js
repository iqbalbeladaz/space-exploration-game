// Starward Frontier — the world: one star system, one ship, one survey.
// Written from scratch in the post-opening rebuild session (4 Dec 2026,
// v1.1.0): the same game the 3 Dec draft described, re-implemented here so
// every line of it is this session's own writing. Vanilla JS, no libraries,
// no network; the world is seeded, so the same seed always builds the same
// system and the screenshot scenes stay repeatable.
import { ANOMALY_REWARD, ASTEROID, MINE, ORE_PRICE, SCAN, SHIP, WORLD } from './config.js';
import { angleDiff, angleTo, clamp, createRandom, dist, pick } from './random.js';

export const EVENT_OVER = 1;
export const EVENT_WIN = 2;
export const EVENT_LOG = 4;

export const KIND_PLANET = 'planet';
export const KIND_STATION = 'station';
export const KIND_ANOMALY = 'anomaly';
export const KIND_ROCK = 'rock';

/** The seven worlds of the Grand Survey: name, place, size, look, story. */
const PLANET_DEFS = [
  { name: 'Cindral', x: 650, y: 650, r: 55, look: 'rocky', color: '#c96f4a', blurb: 'a scorched rock world, its canyons glowing with old lava' },
  { name: 'Verdania', x: 3400, y: 1300, r: 82, look: 'verdant', color: '#4fae62', blurb: 'a green garden world, clouds drifting over wide forests' },
  { name: 'Thalassa', x: 1400, y: 2700, r: 72, look: 'ocean', color: '#3f7fd0', blurb: 'an ocean world, storms spiralling across deep blue seas' },
  { name: 'Kargath', x: 3950, y: 800, r: 62, look: 'volcanic', color: '#d0543a', blurb: 'a volcanic world, ash plumes rising from cracked plains' },
  { name: 'Nimbus', x: 4250, y: 2750, r: 78, look: 'gas', color: '#d8b06a', blurb: 'a banded gas giant, its storms bigger than moons' },
  { name: 'Frostmere', x: 800, y: 1900, r: 66, look: 'ice', color: '#a8c8e8', blurb: 'an ice world, glaciers gleaming under a pale sun' },
  { name: 'Vesper', x: 2300, y: 3150, r: 52, look: 'dark', color: '#6a5a8a', blurb: 'a dark tidally-locked world, one face frozen, one face burning' },
];

/** The two stations: fuel, repairs and an ore buyer, all in one dock. */
const STATION_DEFS = [
  { name: 'Haven', x: 2850, y: 1750, blurb: 'home port of the survey fleet' },
  { name: 'Prospect', x: 1100, y: 900, blurb: 'a mining outpost on the edge of the belts' },
];

/** The three anomalies: stranger than any planet, and worth more. */
const ANOMALY_DEFS = [
  { name: 'Derelict Ark', x: 1800, y: 1000, look: 'ark', blurb: 'a generation ship, silent for two hundred years' },
  { name: 'Monolith', x: 3600, y: 2300, look: 'slab', blurb: 'a black slab that hums when the scanners pass' },
  { name: 'Wormhole Remnant', x: 4500, y: 1500, look: 'gate', blurb: 'the collapsed mouth of a wormhole, still flickering' },
];

/** The two asteroid belts: where the ore is, and where hulls get dented. */
const BELTS = [
  { x: 2000, y: 2300, r: 420, rocks: 40 },
  { x: 3900, y: 1900, r: 360, rocks: 35 },
];

const LOG_MAX = 30;

export class World {
  constructor(seed) {
    this.seed = seed;
    this.reset();
  }

  /** Rebuild the whole system from the seed: a fresh mission. */
  reset() {
    const rand = createRandom(this.seed);
    this.rand = rand;
    this.time = 0;
    this.over = false;
    this.won = false;
    this.surveyed = 0;
    this.charted = 0;
    this.oreMined = 0;
    this.creditsEarned = 0;
    this.scan = null;
    this.mine = null;
    this.autoTarget = null;
    this.autoAction = null;
    this.autoArrive = 90;
    this.log = [];
    this.message = '';
    this.messageT = 0;
    this.shake = 0;
    this.invuln = 0;
    this.sparks = [];
    this.star = { x: 2400, y: 1800, r: 150, name: 'Ember' };
    this.ship = {
      x: 2700, y: 1750, vx: 0, vy: 0, angle: 0,
      fuel: SHIP.fuel, hull: SHIP.hull, ore: 0, credits: 0, thrust: false,
    };
    this.planets = PLANET_DEFS.map((d) => ({ ...d, kind: KIND_PLANET, surveyed: false }));
    this.stations = STATION_DEFS.map((d) => ({ ...d, kind: KIND_STATION, docked: false }));
    this.anomalies = ANOMALY_DEFS.map((d) => ({ ...d, kind: KIND_ANOMALY, charted: false }));
    // Rocks: most inside the two belts, a few scattered loners to find.
    this.rocks = [];
    for (const belt of BELTS) {
      for (let i = 0; i < belt.rocks; i += 1) {
        const a = rand() * Math.PI * 2;
        const rr = belt.r * (0.25 + rand() * 0.75);
        this.rocks.push({
          kind: KIND_ROCK,
          x: belt.x + Math.cos(a) * rr,
          y: belt.y + Math.sin(a) * rr,
          r: ASTEROID.minR + rand() * (ASTEROID.maxR - ASTEROID.minR),
          ore: MINE.orePerRock,
          seed: rand(),
        });
      }
    }
    while (this.rocks.length < ASTEROID.count) {
      this.rocks.push({
        kind: KIND_ROCK,
        x: 300 + rand() * (WORLD.width - 600),
        y: 300 + rand() * (WORLD.height - 600),
        r: ASTEROID.minR + rand() * (ASTEROID.maxR - ASTEROID.minR),
        ore: MINE.orePerRock,
        seed: rand(),
      });
    }
    this.addLog('Mission start — survey 7 worlds, chart 3 anomalies. Grand Survey 0/10.');
  }

  /** Surveyed worlds + charted anomalies: the Grand Survey's score. */
  get doneTargets() {
    return this.surveyed + this.charted;
  }

  /** Newest-first mission log entry; returns EVENT_LOG for the step loop. */
  addLog(text) {
    this.log.unshift({ text, t: this.time });
    if (this.log.length > LOG_MAX) this.log.length = LOG_MAX;
    return EVENT_LOG;
  }

  /** A short banner message across the top of the screen. */
  flash(text) {
    this.message = text;
    this.messageT = 3;
  }

  /** True while the ship sits slow inside a station's docking ring. */
  inDockRange() {
    return this.stations.some((s) => dist(this.ship.x, this.ship.y, s.x, s.y) < 170);
  }

  /** The nearest station to the ship, whatever the distance. */
  nearestStation() {
    let best = this.stations[0];
    let bd = Infinity;
    for (const st of this.stations) {
      const d = dist(this.ship.x, this.ship.y, st.x, st.y);
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  /** The nearest asteroid that still holds ore. */
  nearestRock() {
    let best = null;
    let bd = Infinity;
    for (const rock of this.rocks) {
      if (rock.ore <= 0) continue;
      const d = dist(this.ship.x, this.ship.y, rock.x, rock.y);
      if (d < bd) { bd = d; best = rock; }
    }
    return best;
  }

  /** The nearest world or anomaly the survey still owes us. */
  nextTarget() {
    let best = null;
    let bd = Infinity;
    for (const p of this.planets) {
      if (p.surveyed) continue;
      const d = dist(this.ship.x, this.ship.y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
    }
    for (const a of this.anomalies) {
      if (a.charted) continue;
      const d = dist(this.ship.x, this.ship.y, a.x, a.y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  /** E pressed: scan a world or anomaly in range, else mine a rock in range. */
  tryInteract() {
    if (this.over) return;
    if (this.scan || this.mine) return;
    const s = this.ship;
    for (const p of this.planets) {
      if (!p.surveyed && dist(s.x, s.y, p.x, p.y) < p.r + SCAN.range) {
        this.scan = { target: p, t: 0, total: SCAN.seconds };
        return;
      }
    }
    for (const a of this.anomalies) {
      if (!a.charted && dist(s.x, s.y, a.x, a.y) < 130 + SCAN.range) {
        this.scan = { target: a, t: 0, total: SCAN.seconds };
        return;
      }
    }
    for (const rock of this.rocks) {
      if (rock.ore > 0 && dist(s.x, s.y, rock.x, rock.y) < MINE.range) {
        this.mine = { rock, t: 0 };
        return;
      }
    }
  }

  /** Docked tick: sell the hold, refuel, and patch the hull for credits. */
  dockTick(dt) {
    const s = this.ship;
    if (s.ore > 0) {
      const pay = s.ore * ORE_PRICE;
      s.credits += pay;
      this.creditsEarned += pay;
      this.addLog(`Sold ${s.ore} ore at ${this.nearestStation().name} — +${pay} CR.`);
      s.ore = 0;
    }
    if (s.fuel < SHIP.fuel) s.fuel = Math.min(SHIP.fuel, s.fuel + 26 * dt);
    if (s.hull < SHIP.hull && s.credits >= 2) {
      const cost = Math.min(2, s.credits);
      s.credits -= cost;
      s.hull = Math.min(SHIP.hull, s.hull + 6 * dt);
    }
  }

  /** A burst of golden sparks, e.g. where the mining laser bites. */
  spawnSparks(x, y, n = 8) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 140;
      this.sparks.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.4, max: 0.8,
        color: '#ffc857', size: 1.5 + Math.random() * 2,
      });
    }
  }

  /** The Grand Survey is done: the mission ends in victory. */
  win() {
    this.won = true;
    this.over = true;
    this.addLog(`GRAND SURVEY COMPLETE — ${this.surveyed} worlds, ${this.charted} anomalies, ${this.creditsEarned} CR earned.`);
  }

  /** The mission ends in loss: hull gone, or adrift with dry tanks. */
  lose(reason) {
    this.over = true;
    this.won = false;
    if (reason === 'hull') this.addLog('Mission lost — the hull gave out in the Reach.');
    else this.addLog('Mission lost — adrift, tanks dry, far from help.');
  }

  /**
   * One fixed step of the simulation. `control` is the player's keys;
   * the autopilot (autoTarget, set by a click or by the screenshot scenes)
   * steers instead whenever the player is not flying by hand. Returns an
   * event bitmask: EVENT_OVER when the mission ended, EVENT_LOG when the
   * log gained an entry, EVENT_WIN with a win.
   */
  step(dt, control) {
    const s = this.ship;
    let events = 0;
    this.time += dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.messageT > 0) this.messageT -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.5);
    for (const sp of this.sparks) {
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;
    }
    this.sparks = this.sparks.filter((sp) => sp.life > 0);
    if (this.over) return EVENT_OVER;

    const busy = this.scan !== null || this.mine !== null;
    const handFlying = control.thrust || control.left || control.right;
    let thrust = false;

    // --- autopilot: turn toward the target, thrust when lined up, act on arrival.
    if (this.autoTarget && !busy && !handFlying) {
      const target = this.autoTarget;
      const d = dist(s.x, s.y, target.x, target.y);
      if (d <= this.autoArrive) {
        const action = this.autoAction;
        this.autoTarget = null;
        this.autoAction = null;
        if (action === 'scan' || action === 'mine') this.tryInteract();
      } else {
        const want = angleTo(s.x, s.y, target.x, target.y);
        const diff = angleDiff(s.angle, want);
        const turn = clamp(diff, -SHIP.turnRate * dt, SHIP.turnRate * dt);
        s.angle += turn;
        // Ease off near the target so the ship settles instead of orbiting it.
        const speed = Math.hypot(s.vx, s.vy);
        if (Math.abs(diff) < 0.7 && (d > 220 || speed < 160)) thrust = true;
        if (d < 160 && speed > 140) {
          s.vx *= Math.exp(-2.5 * dt);
          s.vy *= Math.exp(-2.5 * dt);
        }
      }
    }

    // --- manual flight: the player steering overrides the autopilot.
    if (handFlying && !busy) {
      this.autoTarget = null;
      this.autoAction = null;
      if (control.left) s.angle -= SHIP.turnRate * dt;
      if (control.right) s.angle += SHIP.turnRate * dt;
      thrust = control.thrust;
    }
    if (control.brake) {
      s.vx *= Math.exp(-3 * dt);
      s.vy *= Math.exp(-3 * dt);
    }

    // --- thrust, drag, speed cap, integrate, world bounds.
    s.thrust = thrust && s.fuel > 0;
    if (s.thrust) {
      s.vx += Math.cos(s.angle) * SHIP.accel * dt;
      s.vy += Math.sin(s.angle) * SHIP.accel * dt;
      s.fuel = Math.max(0, s.fuel - SHIP.fuelBurnThrust * dt);
    } else {
      s.fuel = Math.max(0, s.fuel - SHIP.fuelBurnIdle * dt);
    }
    const drag = Math.exp(-SHIP.drag * dt);
    s.vx *= drag;
    s.vy *= drag;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > SHIP.maxSpeed) {
      s.vx *= SHIP.maxSpeed / speed;
      s.vy *= SHIP.maxSpeed / speed;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.x < 0) { s.x = 0; s.vx = Math.abs(s.vx) * 0.4; }
    if (s.x > WORLD.width) { s.x = WORLD.width; s.vx = -Math.abs(s.vx) * 0.4; }
    if (s.y < 0) { s.y = 0; s.vy = Math.abs(s.vy) * 0.4; }
    if (s.y > WORLD.height) { s.y = WORLD.height; s.vy = -Math.abs(s.vy) * 0.4; }

    // --- scanning: hold still, count down, then the world is surveyed.
    if (this.scan) {
      const sc = this.scan;
      sc.t += dt;
      if (sc.t >= sc.total) {
        const target = sc.target;
        this.scan = null;
        if (target.kind === KIND_PLANET) {
          target.surveyed = true;
          this.surveyed += 1;
          s.credits += SCAN.reward;
          this.creditsEarned += SCAN.reward;
          events |= this.addLog(`Surveyed ${target.name} — ${target.blurb}. +${SCAN.reward} CR.`);
        } else {
          target.charted = true;
          this.charted += 1;
          s.credits += ANOMALY_REWARD;
          this.creditsEarned += ANOMALY_REWARD;
          events |= this.addLog(`Charted ${target.name} — ${target.blurb}. +${ANOMALY_REWARD} CR.`);
        }
      }
    }

    // --- mining: one ore per beat of the laser, sparks flying.
    if (this.mine) {
      const mn = this.mine;
      mn.t += dt;
      while (mn.t >= MINE.secondsPerOre) {
        mn.t -= MINE.secondsPerOre;
        if (mn.rock.ore <= 0 || s.ore >= SHIP.oreCapacity) break;
        mn.rock.ore -= 1;
        s.ore += 1;
        this.oreMined += 1;
        this.spawnSparks(mn.rock.x, mn.rock.y);
        if (mn.rock.ore === 0) {
          events |= this.addLog(`Asteroid depleted — ${this.oreMined} ore mined in total.`);
          this.mine = null;
          break;
        }
        if (s.ore >= SHIP.oreCapacity) {
          events |= this.addLog('Ore hold full — sell it at a station.');
          this.mine = null;
          break;
        }
      }
    }

    // --- docking: which station, if any, the ship is actually docked at.
    for (const st of this.stations) {
      st.docked = dist(s.x, s.y, st.x, st.y) < 170 && Math.hypot(s.vx, s.vy) < 120;
    }
    if (this.inDockRange() && Math.hypot(s.vx, s.vy) < 120) this.dockTick(dt);

    // --- star heat: flying too close to Ember burns the hull.
    const dStar = dist(s.x, s.y, this.star.x, this.star.y);
    if (dStar < this.star.r + 130) {
      s.hull -= 4 * dt;
      this.shake = Math.max(this.shake, 0.35);
      if (Math.random() < dt * 2) this.flash('WARNING: solar flare — hull burning!');
    }

    // --- asteroid collisions (one hit per invulnerability window).
    for (const rock of this.rocks) {
      if (rock.ore <= 0) continue;
      const d = dist(s.x, s.y, rock.x, rock.y);
      if (d < rock.r * 0.72 + SHIP.radius) {
        if (this.invuln <= 0) {
          s.hull -= 12;
          this.invuln = 1.2;
          this.shake = Math.max(this.shake, 0.6);
          const push = angleTo(rock.x, rock.y, s.x, s.y);
          s.vx += Math.cos(push) * 160;
          s.vy += Math.sin(push) * 160;
          events |= this.addLog('Hull hit — asteroid impact. -12 hull.');
        }
        break;
      }
    }

    // --- endings: win on a full survey, lose on a dead hull or dry tanks.
    if (s.hull <= 0) {
      s.hull = 0;
      this.lose('hull');
      events |= EVENT_OVER;
    } else if (s.fuel <= 0 && Math.hypot(s.vx, s.vy) < 12) {
      this.lose('fuel');
      events |= EVENT_OVER;
    }
    if (!this.over && this.surveyed >= 7 && this.charted >= 3) {
      this.win();
      events |= EVENT_WIN | EVENT_OVER;
    }
    return events;
  }

  /** Marks every target done, as if the survey were finished — used only to stage the victory screenshot. */
  completeSurvey() {
    for (const p of this.planets) {
      if (!p.surveyed) {
        p.surveyed = true;
        this.surveyed += 1;
        this.ship.credits += SCAN.reward;
        this.creditsEarned += SCAN.reward;
        this.addLog(`Surveyed ${p.name} — ${p.blurb}. +${SCAN.reward} CR.`);
      }
    }
    for (const a of this.anomalies) {
      if (!a.charted) {
        a.charted = true;
        this.charted += 1;
        this.ship.credits += ANOMALY_REWARD;
        this.creditsEarned += ANOMALY_REWARD;
        this.addLog(`Charted ${a.name} — ${a.blurb}. +${ANOMALY_REWARD} CR.`);
      }
    }
    this.ship.ore = 18;
    this.oreMined = 24;
    this.win();
  }
}
