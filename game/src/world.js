// Starward Frontier — the star system and its rules. A fresh world is built from a
// seed: seven planets, two stations, three anomalies, two asteroid belts and a
// star. The ship flies with inertia, scans planets and anomalies, mines
// asteroids, sells ore at stations, and wins by completing the Grand Survey:
// every planet surveyed and every anomaly charted.
import { ASTEROID, MINE, ORE_PRICE, SCAN, SHIP, WORLD, ANOMALY_REWARD } from './config.js';
import { angleDiff, angleTo, clamp, createRandom, dist, pick } from './random.js';

export const EVENT_OVER = 1;
export const EVENT_WIN = 2;
export const EVENT_LOG = 4;

export const KIND_PLANET = 'planet';
export const KIND_STATION = 'station';
export const KIND_ANOMALY = 'anomaly';
export const KIND_ROCK = 'rock';

const PLANET_DEFS = [
  { name: 'Cindral', kind: 'Rocky forge-world', x: 2400, y: 620, r: 64, base: '#b5542c', dark: '#5e2413', light: '#ff9a5c', blurb: 'basalt plains, rivers of cooling lava' },
  { name: 'Verdania', kind: 'Lush garden world', x: 3450, y: 1750, r: 88, base: '#2f9e5f', dark: '#144d2c', light: '#8fe6a8', blurb: 'teal oceans, emerald continents' },
  { name: 'Thalassa', kind: 'Ocean world', x: 1350, y: 1750, r: 78, base: '#2568c9', dark: '#0f2f66', light: '#7fc4ff', blurb: 'one endless sea, storm-wracked skies' },
  { name: 'Kargath', kind: 'Desert world', x: 2400, y: 2980, r: 72, base: '#c99a4b', dark: '#6b4a1d', light: '#ffe1a1', blurb: 'dune seas and buried ruins' },
  { name: 'Nimbus', kind: 'Ringed gas giant', x: 3950, y: 820, r: 118, base: '#c9a86a', dark: '#6e5326', light: '#ffe9b8', blurb: 'banded clouds, a ring of bright ice', rings: true },
  { name: 'Frostmere', kind: 'Ice world', x: 950, y: 950, r: 60, base: '#9fc8e8', dark: '#3d6a8f', light: '#eaf7ff', blurb: 'glaciers over a hidden ocean' },
  { name: 'Vesper', kind: 'Twilight world', x: 3950, y: 2850, r: 70, base: '#7a5fc9', dark: '#33245e', light: '#c4aaff', blurb: 'permanent dusk, violet auroras' },
];

const STATION_DEFS = [
  { name: 'Haven Station', x: 3150, y: 1400, blurb: 'trade hub of the Reach' },
  { name: 'Prospect Station', x: 1750, y: 2450, blurb: 'miners\' refuge by the belt' },
];

const ANOMALY_DEFS = [
  { name: 'Derelict Ark', kind: 'Derelict colony ship', x: 700, y: 2300, blurb: 'a silent ark, adrift for a century' },
  { name: 'The Monolith', kind: 'Alien artefact', x: 4200, y: 1900, blurb: 'a black slab that hums in prime numbers' },
  { name: 'Wormhole Remnant', kind: 'Collapsed wormhole', x: 2400, y: 1500, blurb: 'a scar in space, still sparking' },
];

const STAR = { name: 'Ember', x: 2400, y: 1800, r: 190 };

const ROCK_NAMES = ['ferrous', 'nickel', 'cobalt', 'platinum', 'iridium'];

export class World {
  constructor(seed) {
    this.seed = seed;
    this.rand = createRandom(seed);
    this.reset();
  }

  reset() {
    const rand = createRandom(this.seed);
    this.time = 0;
    this.over = false;
    this.won = false;
    this.overReason = '';
    this.log = [];
    this.surveyed = 0;
    this.charted = 0;
    this.oreMined = 0;
    this.creditsEarned = 0;
    this.scansDone = 0;
    this.message = '';
    this.messageT = 0;
    this.shake = 0;
    this.scan = null; // {target, t, total}
    this.mine = null; // {rock, t}
    this.invuln = 0; // seconds of post-impact protection
    this.autoTarget = null; // {x, y} autopilot destination
    this.autoArrive = 90; // how close to autoTarget counts as arrived
    this.autoAction = null; // 'scan' | 'mine' | 'dock' | null

    this.ship = {
      x: 3150, y: 1180, vx: 0, vy: 0, angle: -Math.PI / 2,
      hull: SHIP.hull, fuel: SHIP.fuel, ore: 0, credits: 40,
    };

    this.planets = PLANET_DEFS.map((d) => ({
      ...d, kind: KIND_PLANET, surveyed: false, seed: Math.floor(rand() * 1e9),
      spots: Array.from({ length: 9 }, () => ({ a: rand() * Math.PI * 2, d: rand() * 0.7, r: 4 + rand() * 12 })),
    }));
    this.stations = STATION_DEFS.map((d) => ({ ...d, kind: KIND_STATION, docked: false }));
    this.anomalies = ANOMALY_DEFS.map((d) => ({ ...d, kind: KIND_ANOMALY, charted: false, pulse: rand() * Math.PI * 2 }));
    this.star = { ...STAR };

    // Two asteroid belts: a ring around the star and a dense field by Kargath.
    this.rocks = [];
    for (let i = 0; i < ASTEROID.count; i += 1) {
      const inRing = i < 55;
      let x, y;
      if (inRing) {
        const a = rand() * Math.PI * 2;
        const r = 1150 + rand() * 260;
        x = this.star.x + Math.cos(a) * r;
        y = this.star.y + Math.sin(a) * r;
      } else {
        x = 1750 + rand() * 1300;
        y = 2350 + rand() * 800;
      }
      // Keep rocks clear of planets, stations and the ship's start.
      const clear = [...this.planets, ...this.stations, { x: 3150, y: 1180, r: 160 }]
        .every((b) => dist(x, y, b.x, b.y) > (b.r ?? 60) + 90);
      if (!clear) continue;
      const r = ASTEROID.minR + rand() * (ASTEROID.maxR - ASTEROID.minR);
      const verts = [];
      const n = 7 + Math.floor(rand() * 4);
      for (let v = 0; v < n; v += 1) verts.push(0.7 + rand() * 0.5);
      this.rocks.push({
        kind: KIND_ROCK, x, y, r, ore: MINE.orePerRock, verts, rot: rand() * Math.PI * 2,
        spin: (rand() - 0.5) * 0.25, name: pick(rand, ROCK_NAMES), seed: Math.floor(rand() * 1e9),
      });
    }

    // Nebula blobs and background stars, fixed per seed.
    this.nebulae = Array.from({ length: 9 }, () => ({
      x: rand() * WORLD.width, y: rand() * WORLD.height, r: 320 + rand() * 420,
      hue: pick(rand, [265, 210, 320, 190, 20]),
    }));
    this.stars = Array.from({ length: 420 }, () => ({
      x: rand() * WORLD.width, y: rand() * WORLD.height,
      r: 0.6 + rand() * 1.7, tw: rand() * Math.PI * 2, layer: 1 + Math.floor(rand() * 3),
    }));
    this.particles = [];
    this.addLog('Survey ship SS Wayfarer launched from Haven Station.');
    this.addLog('Mission: the Grand Survey — chart all 7 worlds and 3 anomalies.');
  }

  addLog(text) {
    this.log.unshift({ t: this.time, text });
    if (this.log.length > 40) this.log.length = 40;
    return EVENT_LOG;
  }

  flash(text) {
    this.message = text;
    this.messageT = 2.6;
  }

  get totalTargets() {
    return this.planets.length + this.anomalies.length;
  }

  get doneTargets() {
    return this.surveyed + this.charted;
  }

  /** Nearest unscanned planet or uncharted anomaly, or null when all are done. */
  nextTarget() {
    let best = null;
    let bestD = Infinity;
    for (const p of this.planets) {
      if (p.surveyed) continue;
      const d = dist(this.ship.x, this.ship.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    for (const a of this.anomalies) {
      if (a.charted) continue;
      const d = dist(this.ship.x, this.ship.y, a.x, a.y);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }

  nearestRock() {
    let best = null;
    let bestD = Infinity;
    for (const rock of this.rocks) {
      if (rock.ore <= 0) continue;
      const d = dist(this.ship.x, this.ship.y, rock.x, rock.y);
      if (d < bestD) { bestD = d; best = rock; }
    }
    return best;
  }

  nearestStation() {
    let best = null;
    let bestD = Infinity;
    for (const s of this.stations) {
      const d = dist(this.ship.x, this.ship.y, s.x, s.y);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  inDockRange() {
    return this.stations.some((s) => dist(this.ship.x, this.ship.y, s.x, s.y) < 170);
  }

  dockTick(dt) {
    const s = this.ship;
    // Refuel + repair at stations, sell ore automatically.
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

  tryInteract() {
    const s = this.ship;
    if (this.over) return;
    // Scan a planet or anomaly in range.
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
    // Mine a rock in range.
    for (const rock of this.rocks) {
      if (rock.ore > 0 && dist(s.x, s.y, rock.x, rock.y) < rock.r + MINE.range) {
        this.mine = { rock, t: 0 };
        return;
      }
    }
    if (this.inDockRange()) {
      this.flash('Docked — refuelling, repairing, selling ore.');
    }
  }

  finishScan() {
    const t = this.scan.target;
    const s = this.ship;
    if (t.kind === KIND_PLANET) {
      t.surveyed = true;
      this.surveyed += 1;
      s.credits += SCAN.reward;
      this.creditsEarned += SCAN.reward;
      this.scansDone += 1;
      this.addLog(`Surveyed ${t.name} — ${t.blurb}. +${SCAN.reward} CR.`);
      this.flash(`${t.name} surveyed! +${SCAN.reward} CR`);
    } else {
      t.charted = true;
      this.charted += 1;
      s.credits += ANOMALY_REWARD;
      this.creditsEarned += ANOMALY_REWARD;
      this.scansDone += 1;
      this.addLog(`Charted ${t.name} — ${t.blurb}. +${ANOMALY_REWARD} CR.`);
      this.flash(`${t.name} charted! +${ANOMALY_REWARD} CR`);
    }
    this.scan = null;
    if (this.doneTargets >= this.totalTargets) this.win();
  }

  win() {
    if (this.won || this.over) return;
    this.won = true;
    this.over = true;
    this.overReason = 'win';
    this.addLog(`GRAND SURVEY COMPLETE — ${this.surveyed} worlds, ${this.charted} anomalies, ${this.creditsEarned} CR earned.`);
  }

  lose(reason) {
    if (this.over) return;
    this.over = true;
    this.overReason = reason;
    if (reason === 'hull') this.addLog('Hull breached — SS Wayfarer lost with all hands. The Reach keeps its secrets.');
    else this.addLog('Fuel exhausted, adrift in the dark. A rescue beacon is all that is left.');
  }

  /** One fixed step. `input` is {thrust, left, right, brake, interact} plus autopilot state. */
  step(dt, input) {
    if (this.over) return 0;
    this.time += dt;
    const s = this.ship;
    let events = 0;

    // --- autopilot: steer toward autoTarget, brake on arrival, act on arrival ---
    if (this.autoTarget) {
      const d = dist(s.x, s.y, this.autoTarget.x, this.autoTarget.y);
      const arriveR = this.autoArrive;
      if (d < arriveR + 40) {
        if (this.autoAction === 'scan' && !this.scan) this.tryInteract();
        else if (this.autoAction === 'mine' && !this.mine && s.ore < SHIP.oreCapacity) this.tryInteract();
        if (this.autoAction === 'dock' || this.autoAction === null) {
          // Arrived and nothing to do: hold position, then release the target.
          input = { ...input, thrust: false };
          if (d < arriveR) { this.autoTarget = null; this.autoAction = null; }
        } else if (this.scan === null && this.mine === null) {
          // Arrived at a scan/mine point but nothing started (already done or
          // out of range): release so the pilot can pick a fresh goal.
          input = { ...input, thrust: false };
          this.autoTarget = null;
          this.autoAction = null;
        }
      } else {
        const want = angleTo(s.x, s.y, this.autoTarget.x, this.autoTarget.y);
        const diff = angleDiff(s.angle, want);
        const turn = clamp(diff, -SHIP.turnRate * dt, SHIP.turnRate * dt);
        s.angle += turn;
        // Ease off as the destination nears: thrust only while closing slower
        // than the distance allows, brake when coming in too hot.
        const closing = s.vx * Math.cos(want) + s.vy * Math.sin(want);
        const desired = clamp(d * 0.6, 70, SHIP.maxSpeed);
        input = {
          ...input,
          thrust: Math.abs(diff) < 0.9 && closing < desired,
          brake: closing > desired + 40,
          left: false,
          right: false,
        };
      }
    }

    // --- steering ---
    if (input.left) s.angle -= SHIP.turnRate * dt;
    if (input.right) s.angle += SHIP.turnRate * dt;

    // --- thrust ---
    const thrusting = input.thrust && s.fuel > 0;
    if (thrusting) {
      s.vx += Math.cos(s.angle) * SHIP.accel * dt;
      s.vy += Math.sin(s.angle) * SHIP.accel * dt;
      s.fuel = Math.max(0, s.fuel - SHIP.fuelBurnThrust * dt);
      this.spawnTrail();
    } else {
      s.fuel = Math.max(0, s.fuel - SHIP.fuelBurnIdle * dt);
    }
    if (input.brake) {
      s.vx *= Math.max(0, 1 - 2.4 * dt);
      s.vy *= Math.max(0, 1 - 2.4 * dt);
    }
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    s.vx *= drag;
    s.vy *= drag;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > SHIP.maxSpeed) {
      s.vx = (s.vx / speed) * SHIP.maxSpeed;
      s.vy = (s.vy / speed) * SHIP.maxSpeed;
    }
    s.x = clamp(s.x + s.vx * dt, 40, WORLD.width - 40);
    s.y = clamp(s.y + s.vy * dt, 40, WORLD.height - 40);
    if (s.x === 40 || s.x === WORLD.width - 40) s.vx *= -0.4;
    if (s.y === 40 || s.y === WORLD.height - 40) s.vy *= -0.4;

    // --- scan progress ---
    if (this.scan) {
      const t = this.scan.target;
      const range = t.kind === KIND_PLANET ? t.r + SCAN.range : 130 + SCAN.range;
      if (dist(s.x, s.y, t.x, t.y) > range + 30) {
        this.scan = null;
      } else {
        this.scan.t += dt;
        if (this.scan.t >= this.scan.total) this.finishScan();
      }
    }

    // --- mining progress ---
    if (this.mine) {
      const rock = this.mine.rock;
      if (rock.ore <= 0 || dist(s.x, s.y, rock.x, rock.y) > rock.r + MINE.range + 30 || s.ore >= SHIP.oreCapacity) {
        this.mine = null;
      } else {
        this.mine.t += dt;
        if (this.mine.t >= MINE.secondsPerOre) {
          this.mine.t = 0;
          rock.ore -= 1;
          s.ore += 1;
          this.oreMined += 1;
          this.spawnSparks(rock.x, rock.y);
          if (rock.ore === 0) {
            this.addLog(`Asteroid depleted — ${this.oreMined} ore mined in total.`);
            this.mine = null;
          }
        }
      }
    }

    // --- docking ---
    // Keep each station's docked flag true while the ship is actually docked,
    // so the renderer can highlight it (it was initialised false and never set).
    for (const st of this.stations) {
      st.docked = dist(s.x, s.y, st.x, st.y) < 170 && Math.hypot(s.vx, s.vy) < 120;
    }
    if (this.inDockRange() && Math.hypot(s.vx, s.vy) < 120) this.dockTick(dt);

    // --- star heat: flying too close to Ember burns the hull ---
    const dStar = dist(s.x, s.y, this.star.x, this.star.y);
    if (dStar < this.star.r + 130) {
      s.hull -= 4 * dt;
      this.shake = Math.max(this.shake, 0.35);
      if (Math.random() < dt * 2) this.flash('WARNING: solar flare — hull burning!');
    }

    if (this.invuln > 0) this.invuln -= dt;

    // --- asteroid collisions (one hit per invulnerability window) ---
    for (const rock of this.rocks) {
      if (rock.ore <= 0) continue;
      const d = dist(s.x, s.y, rock.x, rock.y);
      if (d < rock.r * 0.72 + SHIP.radius) {
        const a = angleTo(rock.x, rock.y, s.x, s.y);
        s.x = rock.x + Math.cos(a) * (rock.r * 0.72 + SHIP.radius + 2);
        s.y = rock.y + Math.sin(a) * (rock.r * 0.72 + SHIP.radius + 2);
        const impact = Math.hypot(s.vx, s.vy);
        s.vx = Math.cos(a) * Math.max(120, impact * 0.6);
        s.vy = Math.sin(a) * Math.max(120, impact * 0.6);
        if (impact > 90 && this.invuln <= 0) {
          s.hull -= 3 + impact * 0.012;
          this.invuln = 1.5;
          this.shake = Math.max(this.shake, 0.6);
          this.flash('Hull impact! Asteroid collision.');
          this.spawnSparks(s.x, s.y);
        }
      }
      rock.rot += rock.spin * dt;
    }

    // --- planet gravity nudge (gentle) and collision ---
    for (const p of this.planets) {
      const d = dist(s.x, s.y, p.x, p.y);
      if (d < p.r + 260 && d > p.r + 10) {
        const pull = 26 * (1 - (d - p.r) / 270);
        s.vx += ((p.x - s.x) / d) * pull * dt;
        s.vy += ((p.y - s.y) / d) * pull * dt;
      }
      if (d < p.r + SHIP.radius) {
        const a = angleTo(p.x, p.y, s.x, s.y);
        s.x = p.x + Math.cos(a) * (p.r + SHIP.radius + 2);
        s.y = p.y + Math.sin(a) * (p.r + SHIP.radius + 2);
        s.vx = Math.cos(a) * 140;
        s.vy = Math.sin(a) * 140;
        if (this.invuln <= 0) {
          s.hull -= 3;
          this.invuln = 1.2;
          this.shake = Math.max(this.shake, 0.5);
          this.flash('Atmospheric graze — hull damaged.');
        }
      }
    }

    // --- particles ---
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    if (this.messageT > 0) this.messageT -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.4);

    if (s.hull <= 0) { s.hull = 0; this.lose('hull'); events |= EVENT_OVER; }
    else if (s.fuel <= 0 && !this.inDockRange()) {
      // Stranded only once truly out of fuel and adrift far from help.
      if (Math.hypot(s.vx, s.vy) < 12) { this.lose('fuel'); events |= EVENT_OVER; }
    }
    if (this.won) events |= EVENT_WIN | EVENT_OVER;
    return events;
  }

  spawnTrail() {
    const s = this.ship;
    const bx = s.x - Math.cos(s.angle) * 18;
    const by = s.y - Math.sin(s.angle) * 18;
    this.particles.push({
      x: bx + (Math.random() - 0.5) * 6, y: by + (Math.random() - 0.5) * 6,
      vx: -Math.cos(s.angle) * 90 + (Math.random() - 0.5) * 30,
      vy: -Math.sin(s.angle) * 90 + (Math.random() - 0.5) * 30,
      life: 0.5 + Math.random() * 0.3, max: 0.8,
      color: Math.random() < 0.5 ? '#57c8ff' : '#ffb347', size: 2 + Math.random() * 2.5,
    });
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
  }

  spawnSparks(x, y) {
    for (let i = 0; i < 10; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 90;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.4, max: 0.8,
        color: '#ffc857', size: 1.5 + Math.random() * 2,
      });
    }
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
