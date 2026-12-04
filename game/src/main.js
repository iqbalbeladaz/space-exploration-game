// Starward Frontier — the entry point. A fixed-step loop (60 Hz) drives the world
// and renders every animation frame. ?shot=start|play|survey|end stages a
// screenshot scene instead of live play: the same world, the same rules, the
// same renderer, driven by the autopilot for a fixed number of steps.
import { FIELD, STEP, BEST_KEY, VERSION } from './config.js';
import { World, EVENT_OVER } from './world.js';
import { Input } from './input.js';
import { Renderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { Sfx } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sfx = new Sfx();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') ?? 1) || 1;
const shot = params.get('shot');
const world = new World(seed);

let screen = SCREEN_TITLE;
let best = 0;
try {
  best = Number(window.localStorage.getItem(BEST_KEY) ?? 0) || 0;
} catch {
  best = 0;
}

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

if (shot) {
  const staged = stageShot(shot, world);
  screen = staged.screen;
  best = staged.best;
  renderer.snapToShip(world);
  renderer.draw(world, screen, best);
  document.title = `Starward Frontier v${VERSION} — ${shot}`;
} else {
  let last = performance.now();
  let acc = 0;
  let lastLogCount = world.log.length;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    const control = input.control();
    while (acc >= STEP) {
      acc -= STEP;
      if (screen === SCREEN_PLAY) {
        // Mouse click: autopilot to that point in the world (click is already in
        // logical field coords; the camera offset turns it into world coords).
        if (input.click) {
          world.autoTarget = { x: renderer.cam.x + input.click.x, y: renderer.cam.y + input.click.y };
          world.autoAction = null;
          input.click = null;
          sfx.ensure();
          sfx.click();
        }
        // Capture scan state before this step so a just-finished scan can chime.
        const wasScanning = world.scan !== null;
        if (control.interact) {
          const wasMining = world.mine !== null;
          if (wasMining) world.mine = null;
          else world.tryInteract();
          if (world.scan && !wasScanning) sfx.scan();
          if (world.mine && !wasMining) sfx.mine();
        }
        const prevOre = world.ship.ore;
        const prevCredits = world.ship.credits;
        const events = world.step(STEP, control);
        if (world.ship.ore > prevOre) sfx.mine();
        // Credits rising means ore was just sold at a station — ring the till.
        if (world.ship.credits > prevCredits && world.ship.ore < prevOre) sfx.coin();
        // A scan that just finished deserves a chime of its own.
        if (wasScanning && !world.scan) sfx.complete();
        if (events & EVENT_OVER) {
          screen = SCREEN_OVER;
          best = Math.max(best, world.doneTargets);
          try {
            window.localStorage.setItem(BEST_KEY, String(best));
          } catch {
            // Private mode: best score is session-only.
          }
          if (world.won) sfx.win();
          else sfx.thud();
        }
        if (world.log.length !== lastLogCount) {
          lastLogCount = world.log.length;
          statusEl.textContent = world.log[0]?.text ?? '';
        }
      }
    }
    if (input.wasPressed('KeyM')) {
      const muted = sfx.toggleMute();
      world.flash(muted ? 'Sound muted (M to unmute).' : 'Sound on.');
    }
    if (input.wasPressed('Enter') || input.wasPressed('Space')) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
        world.reset();
        screen = SCREEN_PLAY;
        lastLogCount = world.log.length;
        sfx.ensure();
      }
    }
    if (screen === SCREEN_TITLE && input.click) {
      // Clicking the launch button (or anywhere) starts the mission.
      world.reset();
      screen = SCREEN_PLAY;
      lastLogCount = world.log.length;
      sfx.ensure();
      input.click = null;
    }
    if (screen === SCREEN_OVER && input.click) {
      const bx = (FIELD.width - 260) / 2;
      const by = 540;
      if (input.click.x >= bx && input.click.x <= bx + 260 && input.click.y >= by && input.click.y <= by + 52) {
        world.reset();
        screen = SCREEN_PLAY;
        lastLogCount = world.log.length;
        sfx.ensure();
      }
      input.click = null;
    }
    input.endFrame();
    renderer.draw(world, screen, best);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
