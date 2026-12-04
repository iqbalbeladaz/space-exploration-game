// Starward Frontier — every tuning number and colour in one place.
// Rebuilt 4 Dec 2026 after the bounty opened (v1.1.0): same tuning as the
// 3 Dec build, plus a version stamp so the post-opening session is distinct.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size. The world itself is a
// 4800x3600 star system the camera pans across.
export const VERSION = '1.1.0';
export const BUILD = '2026-12-04-post-open';
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** World size in world units. */
export const WORLD = { width: 4800, height: 3600 };

export const SHIP = {
  radius: 14,
  accel: 300,
  maxSpeed: 430,
  drag: 0.55,
  turnRate: 5.2,
  fuelBurnThrust: 1.1,
  fuelBurnIdle: 0.05,
  hull: 100,
  fuel: 100,
  oreCapacity: 40,
};

export const SCAN = { range: 150, seconds: 1.6, reward: 120 };
export const MINE = { range: 110, secondsPerOre: 0.45, orePerRock: 6 };
export const ORE_PRICE = 14;
export const ANOMALY_REWARD = 220;

export const ASTEROID = { count: 90, minR: 12, maxR: 42 };

export const PALETTE = {
  backdrop: '#05070f',
  panel: 'rgba(10, 16, 32, 0.82)',
  panelBorder: 'rgba(120, 180, 255, 0.28)',
  text: '#e8f0ff',
  muted: '#93a5c4',
  dim: '#5d6f8f',
  accent: '#57c8ff',
  gold: '#ffc857',
  green: '#7be495',
  red: '#ff6b6b',
  orange: '#ff9f43',
  fuel: '#ffb347',
  ore: '#c9a2ff',
  credits: '#7be495',
  hull: '#57c8ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Code", Consolas, monospace';

/** Where the best survey is kept between visits (this browser only). */
export const BEST_KEY = 'starward-frontier.best';
