// The screenshot scenes behind ?shot=start|play|survey|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (fly to the nearest unscanned target, scan it; then mine the
// nearest rock until the hold is full; then dock), so the frame is what a real
// game looks like and the same seed always gives the same frame.
// Re-staged 4 Dec 2026 (v1.1.0) in the post-opening session, with the same
// scenes and seed so the dossier stays comparable to the 3 Dec build.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = 1 / 30;

/** Drive the world for `seconds` of simulated play with the autopilot. */
function simulate(world, seconds, auto = true) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (auto) autopilot(world);
    const ev = world.step(STEP, { thrust: false, left: false, right: false, brake: false, interact: false });
    if (ev & EVENT_OVER) break;
  }
}

/**
 * The autopilot's job each step: keep a goal (scan the nearest target, mine ore,
 * dock to sell) and point the ship's autoTarget at it. Scanning and mining are
 * triggered by the world's own arrive-and-act logic. Routes that would cross
 * Ember's heat zone detour around the star first.
 */
function autopilot(world) {
  const ship = world.ship;
  if (world.over) return;
  // If busy scanning or mining, hold still.
  if (world.scan || world.mine) {
    world.autoTarget = null;
    world.autoAction = null;
    return;
  }
  let goal = null;
  let action = null;
  let arrive = 90;
  // Low fuel: head to the nearest station.
  if (ship.fuel < 28) {
    const st = world.nearestStation();
    goal = { x: st.x, y: st.y };
    action = 'dock';
  } else if (ship.ore >= 34) {
    // Hold full of ore: go sell it.
    const st = world.nearestStation();
    goal = { x: st.x, y: st.y };
    action = 'dock';
  } else {
    // Unfinished business: nearest unscanned planet or anomaly — but hold off at
    // a standoff point outside the atmosphere, never fly into the planet.
    const target = world.nextTarget();
    if (target) {
      const r = target.r ?? 60;
      const dx = ship.x - target.x;
      const dy = ship.y - target.y;
      const d = Math.hypot(dx, dy) || 1;
      const stand = r + 130;
      goal = { x: target.x + (dx / d) * stand, y: target.y + (dy / d) * stand };
      action = 'scan';
      arrive = 50;
    } else {
      // Everything surveyed: mine a little more for the end screen, then dock.
      const rock = world.nearestRock();
      if (rock && ship.ore < 20) {
        goal = { x: rock.x, y: rock.y };
        action = 'mine';
        arrive = 70;
      } else {
        const st = world.nearestStation();
        goal = { x: st.x, y: st.y };
        action = 'dock';
      }
    }
  }
  // Star detour: if the straight leg passes within 380 of Ember, aim first at a
  // waypoint pushed out to 640 from the star on the far side of the leg.
  const star = world.star;
  const ax = ship.x;
  const ay = ship.y;
  const bx = goal.x;
  const by = goal.y;
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby || 1;
  let t = ((star.x - ax) * abx + (star.y - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cd = Math.hypot(star.x - cx, star.y - cy);
  if (cd < 380) {
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    let dx = mx - star.x;
    let dy = my - star.y;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    world.autoTarget = { x: star.x + dx * 640, y: star.y + dy * 640 };
    world.autoArrive = 90;
    world.autoAction = null;
    return;
  }
  world.autoTarget = goal;
  world.autoArrive = arrive;
  world.autoAction = action;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best survey to show. Any unknown name is the title scene.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    simulate(world, 34);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'survey') {
    simulate(world, 60);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    simulate(world, 300);
    if (!world.won) world.completeSurvey();
    return { screen: SCREEN_OVER, best: world.doneTargets };
  }
  // start: park the ship where the view is scenic — Verdania and Haven Station
  // in frame — and let the starfield breathe for a few seconds behind the title.
  world.ship.x = 3120;
  world.ship.y = 1480;
  world.ship.vx = 0;
  world.ship.vy = 0;
  simulate(world, 5, false);
  return { screen: SCREEN_TITLE, best: 0 };
}
