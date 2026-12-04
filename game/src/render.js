// Starward Frontier — the renderer: one canvas, one camera, everything the
// player sees. Written from scratch in the post-opening rebuild session
// (4 Dec 2026, v1.1.0), to the same interface the entry point expects:
// new Renderer(canvas), resize(w, h), snapToShip(world) and
// draw(world, screen, best). The playfield is a fixed 1280x720 logical area
// scaled to the window; the camera pans across the 4800x3600 system.
import { FIELD, FONT, FONT_MONO, PALETTE, WORLD } from './config.js';
import { KIND_ANOMALY, KIND_PLANET, KIND_STATION } from './world.js';
import { clamp, createRandom, dist, fmt } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

/** A translucent panel with a thin blue border. */
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600, font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

/** A labelled horizontal bar (fuel, hull) inside the HUD. */
function bar(ctx, x, y, w, h, frac, color, label, value) {
  text(ctx, label, x, y + h / 2, 11, PALETTE.muted, 'left', 700, FONT_MONO);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.roundRect(x + 52, y, w - 52, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 52, y, Math.max(0, (w - 52) * clamp(frac, 0, 1)), h, 4);
  ctx.fill();
  text(ctx, value, x + w - 6, y + h / 2, 11, PALETTE.text, 'right', 700, FONT_MONO);
}

/** Word-wrap a string to lines that fit `maxWidth` at this font. */
function wrap(ctx, str, maxWidth) {
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** A tiny deterministic hash, so one planet always draws the same way. */
function hash(n) {
  let h = (n * 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    // A tiled starfield in three parallax layers, plus soft nebula blobs.
    const rand = createRandom(99);
    this.stars = [];
    for (let i = 0; i < 240; i += 1) {
      this.stars.push({
        x: rand() * 1640, y: rand() * 1080,
        r: 0.6 + rand() * 1.5, a: 0.35 + rand() * 0.65,
        par: 0.25 + rand() * 0.45,
      });
    }
    this.nebulae = [];
    const nebColors = ['rgba(80,60,160,0.20)', 'rgba(40,110,140,0.16)', 'rgba(150,60,90,0.14)'];
    for (let i = 0; i < 12; i += 1) {
      this.nebulae.push({
        x: rand() * 1500, y: rand() * 950, r: 120 + rand() * 190,
        color: nebColors[i % nebColors.length], par: 0.12 + rand() * 0.1,
      });
    }
  }

  /** Fit the 1280x720 field into the window, letterboxed. */
  resize(w, h) {
    this.canvas.width = Math.max(1, Math.floor(w));
    this.canvas.height = Math.max(1, Math.floor(h));
    this.scale = Math.min(w / FIELD.width, h / FIELD.height);
    this.ox = (w - FIELD.width * this.scale) / 2;
    this.oy = (h - FIELD.height * this.scale) / 2;
  }

  /** Put the camera exactly on the ship (screenshot scenes use this). */
  snapToShip(world) {
    this.cam.x = clamp(world.ship.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
    this.cam.y = clamp(world.ship.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
  }

  draw(world, screen, best) {
    const ctx = this.ctx;
    const s = world.ship;
    // Ease the camera after the ship while playing; screenshots snap it first.
    if (screen === SCREEN_PLAY) {
      const tx = clamp(s.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
      const ty = clamp(s.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
      this.cam.x += (tx - this.cam.x) * 0.08;
      this.cam.y += (ty - this.cam.y) * 0.08;
    }
    const shx = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 14 : 0;
    const shy = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 14 : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.ox, this.oy);
    this.drawSky(ctx);
    ctx.save();
    ctx.translate(-this.cam.x + shx, -this.cam.y + shy);
    this.drawStar(ctx, world);
    for (const rock of world.rocks) this.drawRock(ctx, rock);
    for (const p of world.planets) this.drawPlanet(ctx, p, world.time);
    for (const a of world.anomalies) this.drawAnomaly(ctx, a, world.time);
    for (const st of world.stations) this.drawStation(ctx, st, world.time);
    this.drawShip(ctx, world);
    this.drawAction(ctx, world);
    for (const sp of world.sparks) {
      ctx.globalAlpha = clamp(sp.life / sp.max, 0, 1);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (screen === SCREEN_TITLE) this.drawTitle(ctx, world, best);
    else if (screen === SCREEN_OVER) this.drawOver(ctx, world, best);
    else this.drawHud(ctx, world);
  }

  /** Parallax starfield + nebulae, drawn in field space behind the world. */
  drawSky(ctx) {
    for (const n of this.nebulae) {
      const nx = (((n.x - this.cam.x * n.par) % 1640) + 1640) % 1640 - 180;
      const ny = (((n.y - this.cam.y * n.par) % 1080) + 1080) % 1080 - 180;
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, n.r);
      g.addColorStop(0, n.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(nx - n.r, ny - n.r, n.r * 2, n.r * 2);
    }
    for (const st of this.stars) {
      const sx = (((st.x - this.cam.x * st.par) % 1640) + 1640) % 1640 - 180;
      const sy = (((st.y - this.cam.y * st.par) % 1080) + 1080) % 1080 - 180;
      ctx.globalAlpha = st.a;
      ctx.fillStyle = '#dfeaff';
      ctx.fillRect(sx, sy, st.r, st.r);
    }
    ctx.globalAlpha = 1;
  }

  /** Ember, the system's burning star, with its glow and flare ring. */
  drawStar(ctx, world) {
    const star = world.star;
    const g = ctx.createRadialGradient(star.x, star.y, star.r * 0.2, star.x, star.y, star.r * 2.6);
    g.addColorStop(0, 'rgba(255,190,90,0.55)');
    g.addColorStop(0.45, 'rgba(255,120,50,0.18)');
    g.addColorStop(1, 'rgba(255,120,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    const core = ctx.createRadialGradient(star.x - 20, star.y - 20, 10, star.x, star.y, star.r);
    core.addColorStop(0, '#fff3c4');
    core.addColorStop(0.6, '#ffb347');
    core.addColorStop(1, '#ff7a2f');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,70,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r + 130, 0, Math.PI * 2);
    ctx.setLineDash([10, 14]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'EMBER', star.x, star.y - star.r - 146, 12, PALETTE.gold, 'center', 700, FONT_MONO);
  }

  /** One asteroid: a lumpy grey rock, dimmer once its ore is gone. */
  drawRock(ctx, rock) {
    const wobble = 0.82 + hash(Math.floor(rock.seed * 1000)) * 0.36;
    ctx.fillStyle = rock.ore > 0 ? '#8a7f74' : '#4c4a48';
    ctx.beginPath();
    ctx.arc(rock.x, rock.y, rock.r * wobble, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.2, rock.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    if (rock.ore > 0) {
      ctx.fillStyle = PALETTE.ore;
      ctx.beginPath();
      ctx.arc(rock.x + rock.r * 0.3, rock.y + rock.r * 0.25, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** One planet: gradient globe, look-specific surface, name label. */
  drawPlanet(ctx, p, time) {
    const g = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.1, p.x, p.y, p.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, p.color);
    g.addColorStop(1, '#0a0d18');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.clip();
    if (p.look === 'gas') {
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
        ctx.fillRect(p.x - p.r, p.y - p.r + (i * 2 * p.r) / 5, p.r * 2, p.r * 0.22);
      }
      ctx.fillStyle = 'rgba(200,80,60,0.55)';
      ctx.beginPath();
      ctx.ellipse(p.x + p.r * 0.3, p.y + p.r * 0.25, p.r * 0.34, p.r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.look === 'ocean') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(p.x, p.y - p.r * 0.3 + i * p.r * 0.3, p.r * (0.5 + i * 0.12), Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - p.r * 0.92, p.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.look === 'volcanic') {
      ctx.strokeStyle = 'rgba(255,120,40,0.8)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i += 1) {
        const a = hash(i * 7 + p.r) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * p.r * 0.9, p.y + Math.sin(a) * p.r * 0.9);
        ctx.stroke();
      }
    } else if (p.look === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        const y = p.y - p.r * 0.6 + i * p.r * 0.4;
        ctx.beginPath();
        ctx.moveTo(p.x - p.r * 0.7, y);
        ctx.lineTo(p.x + p.r * 0.7, y + p.r * 0.15);
        ctx.stroke();
      }
    } else {
      // Rocky, verdant and dark worlds: darker patches for terrain.
      for (let i = 0; i < 6; i += 1) {
        const a = hash(i * 13 + p.r) * Math.PI * 2;
        const rr = hash(i * 29 + p.r) * p.r * 0.55;
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * p.r * 0.45, p.y + Math.sin(a) * p.r * 0.45, rr * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // Gas giants wear a ring.
    if (p.look === 'gas') {
      ctx.strokeStyle = 'rgba(220,190,130,0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r * 1.55, p.r * 0.34, -0.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    // A surveyed world gets a gold ring: the survey, made visible.
    ctx.strokeStyle = p.surveyed ? PALETTE.gold : 'rgba(140,170,220,0.35)';
    ctx.lineWidth = p.surveyed ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 6, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, p.surveyed ? `✓ ${p.name}` : p.name, p.x, p.y + p.r + 20, 12, p.surveyed ? PALETTE.gold : PALETTE.text, 'center', 700);
  }

  /** One anomaly, drawn by its kind: a wreck, a slab, or a flickering gate. */
  drawAnomaly(ctx, a, time) {
    const charted = a.charted;
    const glow = charted ? PALETTE.green : '#c9a2ff';
    if (a.look === 'ark') {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(-0.5);
      ctx.fillStyle = '#7a7468';
      ctx.beginPath();
      ctx.roundRect(-52, -14, 104, 28, 10);
      ctx.fill();
      ctx.fillStyle = '#4a463e';
      ctx.beginPath();
      ctx.roundRect(28, -8, 30, 16, 6);
      ctx.fill();
      ctx.fillStyle = (Math.floor(time * 1.5) % 2 === 0) ? '#ff6b6b' : '#571111';
      ctx.beginPath();
      ctx.arc(-46, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (a.look === 'slab') {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(0.12);
      ctx.fillStyle = '#0c0c12';
      ctx.strokeStyle = glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-16, -58, 32, 116, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,220,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(0, -58);
      ctx.lineTo(0, 58);
      ctx.stroke();
      ctx.restore();
    } else {
      // Wormhole remnant: rings that spin slowly, never quite closing.
      for (let i = 0; i < 3; i += 1) {
        ctx.strokeStyle = i === 1 ? 'rgba(201,162,255,0.9)' : 'rgba(120,90,200,0.45)';
        ctx.lineWidth = i === 1 ? 3 : 1.5;
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, 46 + i * 16, 26 + i * 10, 0.4, time * (0.25 + i * 0.12), time * (0.25 + i * 0.12) + Math.PI * 1.4);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(220,190,255,0.8)';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = glow;
    ctx.lineWidth = charted ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 72, 0, Math.PI * 2);
    ctx.setLineDash(charted ? [] : [6, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, charted ? `✓ ${a.name}` : a.name, a.x, a.y + 92, 12, charted ? PALETTE.green : '#c9a2ff', 'center', 700);
  }

  /** One station: hub, docking arms, blinking lights — gold when docked. */
  drawStation(ctx, st, time) {
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.strokeStyle = st.docked ? PALETTE.gold : '#8fb8d8';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
      ctx.lineTo(Math.cos(a) * 44, Math.sin(a) * 44);
      ctx.stroke();
      ctx.fillStyle = '#a8c4d8';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 44, Math.sin(a) * 44, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2a3a52';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = st.docked ? PALETTE.gold : '#8fb8d8';
    ctx.stroke();
    const blink = Math.floor(time * 2) % 2 === 0;
    ctx.fillStyle = blink ? '#7be495' : '#1d4d2a';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (st.docked) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(st.x, st.y, 58, 0, Math.PI * 2);
      ctx.stroke();
      text(ctx, 'DOCKED', st.x, st.y - 68, 11, PALETTE.gold, 'center', 800, FONT_MONO);
    }
    text(ctx, st.name, st.x, st.y + 62, 12, PALETTE.text, 'center', 700);
  }

  /** The survey ship SS Wayfarer: a dart of a hull, flame when thrusting. */
  drawShip(ctx, world) {
    const s = world.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (world.invuln > 0 && Math.floor(world.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    if (s.thrust) {
      const flick = 14 + Math.random() * 12;
      ctx.fillStyle = 'rgba(255,170,60,0.85)';
      ctx.beginPath();
      ctx.moveTo(-12, 7);
      ctx.lineTo(-12 - flick, 0);
      ctx.lineTo(-12, -7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.rotate(s.angle);
    ctx.fillStyle = '#dfe9f5';
    ctx.strokeStyle = '#57c8ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-12, 10);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#57c8ff';
    ctx.beginPath();
    ctx.arc(6, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Scan and mining progress: rings that close around the target. */
  drawAction(ctx, world) {
    if (world.scan) {
      const t = world.scan.target;
      const r = (t.r ?? 130) + 26;
      const frac = clamp(world.scan.t / world.scan.total, 0, 1);
      ctx.strokeStyle = 'rgba(87,200,255,0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      text(ctx, `SCANNING ${t.name.toUpperCase()} ${Math.round(frac * 100)}%`, t.x, t.y - r - 14, 12, PALETTE.accent, 'center', 800, FONT_MONO);
    }
    if (world.mine) {
      const rock = world.mine.rock;
      const frac = clamp(world.mine.t / 0.45, 0, 1);
      ctx.strokeStyle = PALETTE.ore;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rock.x, rock.y, rock.r + 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      text(ctx, 'MINING…', rock.x, rock.y - rock.r - 18, 12, PALETTE.ore, 'center', 800, FONT_MONO);
    }
  }

  /** The one-line hint for what E does right here, right now. */
  contextPrompt(world) {
    const s = world.ship;
    if (world.scan) return null;
    if (world.mine) return 'MINING… hold position — press E again to stop';
    for (const p of world.planets) {
      if (!p.surveyed && dist(s.x, s.y, p.x, p.y) < p.r + 150) return `Press E to scan ${p.name}`;
    }
    for (const a of world.anomalies) {
      if (!a.charted && dist(s.x, s.y, a.x, a.y) < 130 + 150) return `Press E to chart ${a.name}`;
    }
    for (const rock of world.rocks) {
      if (rock.ore > 0 && dist(s.x, s.y, rock.x, rock.y) < 110) return 'Press E to mine this asteroid';
    }
    if (world.inDockRange()) return 'Docked at station — refuelling, repairing, selling ore';
    return null;
  }

  /** In-play HUD: resources, objectives, log, minimap, prompts. */
  drawHud(ctx, world) {
    const s = world.ship;
    // Top bar: fuel, hull, ore, credits, survey count.
    panel(ctx, 12, 10, FIELD.width - 24, 44);
    bar(ctx, 26, 22, 240, 18, s.fuel / 100, PALETTE.fuel, 'FUEL', `${Math.floor(s.fuel)}`);
    bar(ctx, 290, 22, 240, 18, s.hull / 100, PALETTE.hull, 'HULL', `${Math.floor(s.hull)}`);
    text(ctx, `ORE ${s.ore}/40`, 560, 32, 13, PALETTE.ore, 'left', 700, FONT_MONO);
    text(ctx, `${fmt(s.credits)} CR`, 680, 32, 13, PALETTE.credits, 'left', 700, FONT_MONO);
    text(ctx, `GRAND SURVEY ${world.doneTargets}/10`, FIELD.width - 28, 32, 13, PALETTE.gold, 'right', 800, FONT_MONO);

    // Discovery log, top right: the newest entries first.
    const logLines = world.log.slice(0, 5);
    if (logLines.length > 0) {
      panel(ctx, FIELD.width - 316, 64, 304, 30 + logLines.length * 18);
      text(ctx, 'DISCOVERY LOG', FIELD.width - 302, 78, 11, PALETTE.muted, 'left', 800, FONT_MONO);
      ctx.font = `600 12px ${FONT}`;
      logLines.forEach((entry, i) => {
        const lines = wrap(ctx, entry.text, 276);
        text(ctx, lines[0] ?? '', FIELD.width - 302, 96 + i * 18, 12, i === 0 ? PALETTE.text : PALETTE.muted, 'left', 600);
      });
    }

    // Minimap, bottom left: the whole Reach at a glance.
    const mx = 16;
    const my = FIELD.height - 128;
    const mw = 150;
    const mh = 112;
    const kx = mw / WORLD.width;
    const ky = mh / WORLD.height;
    panel(ctx, mx - 6, my - 6, mw + 12, mh + 12);
    ctx.fillStyle = '#ff9f43';
    ctx.beginPath();
    ctx.arc(mx + world.star.x * kx, my + world.star.y * ky, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const p of world.planets) {
      ctx.fillStyle = p.surveyed ? PALETTE.green : p.color;
      ctx.beginPath();
      ctx.arc(mx + p.x * kx, my + p.y * ky, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const a of world.anomalies) {
      ctx.fillStyle = a.charted ? PALETTE.green : '#c9a2ff';
      ctx.fillRect(mx + a.x * kx - 3, my + a.y * ky - 3, 6, 6);
    }
    for (const st of world.stations) {
      // A docked station fills gold on the minimap so the player can see at a
      // glance where refuelling, repairs and ore sales are happening.
      if (st.docked) {
        ctx.fillStyle = PALETTE.gold;
        ctx.fillRect(mx + st.x * kx - 4, my + st.y * ky - 4, 8, 8);
      }
      ctx.strokeStyle = '#8fb8d8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mx + st.x * kx - 4, my + st.y * ky - 4, 8, 8);
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx + s.x * kx, my + s.y * ky, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(mx + this.cam.x * kx, my + this.cam.y * ky, FIELD.width * kx, FIELD.height * ky);

    // Context prompt, bottom centre.
    const prompt = this.contextPrompt(world);
    if (prompt) {
      ctx.font = `700 13px ${FONT}`;
      const w = ctx.measureText(prompt).width + 28;
      panel(ctx, (FIELD.width - w) / 2, FIELD.height - 46, w, 32);
      text(ctx, prompt, FIELD.width / 2, FIELD.height - 24, 13, PALETTE.text, 'center', 700);
    }

    // Flash message.
    if (world.messageT > 0) {
      ctx.globalAlpha = clamp(world.messageT, 0, 1);
      text(ctx, world.message, FIELD.width / 2, 92, 15, PALETTE.gold, 'center', 800);
      ctx.globalAlpha = 1;
    }

    // Controls hint (hidden while a context prompt is showing).
    if (!prompt) {
      text(ctx, 'WASD / ARROWS thrust · CLICK autopilot · E scan / mine · SPACE brake · M mute', FIELD.width / 2, FIELD.height - 8, 11, PALETTE.dim, 'center', 600, FONT_MONO);
    }
  }

  /** The title screen: the mission, the stakes, the launch. */
  drawTitle(ctx, world, best) {
    ctx.fillStyle = 'rgba(5,7,15,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text(ctx, 'STARWARD FRONTIER', FIELD.width / 2, 210, 58, PALETTE.text, 'center', 800);
    text(ctx, 'Seven worlds. Three anomalies. One Grand Survey.', FIELD.width / 2, 262, 19, PALETTE.accent, 'center', 600);
    text(ctx, 'Pilot the SS Wayfarer across the Ember Reach — survey every world,', FIELD.width / 2, 320, 15, PALETTE.muted, 'center', 600);
    text(ctx, 'chart every anomaly, mine the belts, and bring the findings home.', FIELD.width / 2, 344, 15, PALETTE.muted, 'center', 600);
    if (best > 0) text(ctx, `Best survey so far: ${best}/10`, FIELD.width / 2, 392, 15, PALETTE.gold, 'center', 700);
    const pulse = 0.65 + Math.sin(world.time * 3) * 0.35;
    ctx.globalAlpha = pulse;
    text(ctx, 'PRESS ENTER OR CLICK TO LAUNCH', FIELD.width / 2, 448, 17, PALETTE.text, 'center', 800, FONT_MONO);
    ctx.globalAlpha = 1;
    text(ctx, 'WASD / ARROWS thrust · CLICK autopilot · E scan / mine · SPACE brake · M mute', FIELD.width / 2, 500, 12, PALETTE.dim, 'center', 600, FONT_MONO);
  }

  /** The end screen: victory stats, or the reason the Reach won. */
  drawOver(ctx, world, best) {
    ctx.fillStyle = 'rgba(5,7,15,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    if (world.won) {
      text(ctx, 'GRAND SURVEY COMPLETE', FIELD.width / 2, 190, 44, PALETTE.gold, 'center', 800);
      text(ctx, 'Every world surveyed. Every anomaly charted. The Reach is mapped.', FIELD.width / 2, 238, 16, PALETTE.text, 'center', 600);
    } else {
      text(ctx, 'MISSION LOST', FIELD.width / 2, 190, 44, PALETTE.red, 'center', 800);
      const reason = world.log[0]?.text ?? 'The Reach keeps its secrets.';
      text(ctx, reason, FIELD.width / 2, 238, 16, PALETTE.text, 'center', 600);
    }
    const mins = Math.floor(world.time / 60);
    const secs = Math.floor(world.time % 60).toString().padStart(2, '0');
    const rows = [
      ['Worlds surveyed', `${world.surveyed} / 7`],
      ['Anomalies charted', `${world.charted} / 3`],
      ['Credits earned', `${fmt(world.creditsEarned)} CR`],
      ['Ore mined', `${world.oreMined}`],
      ['Mission time', `${mins}:${secs}`],
      ['Best survey', `${Math.max(best, world.doneTargets)} / 10`],
    ];
    rows.forEach((row, i) => {
      const y = 292 + i * 30;
      text(ctx, row[0], FIELD.width / 2 - 130, y, 14, PALETTE.muted, 'left', 600);
      text(ctx, row[1], FIELD.width / 2 + 130, y, 14, PALETTE.text, 'right', 700, FONT_MONO);
    });
    // The restart button: the entry point watches exactly this rectangle.
    const bx = (FIELD.width - 260) / 2;
    const by = 540;
    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath();
    ctx.roundRect(bx, by, 260, 52, 8);
    ctx.fill();
    text(ctx, 'FLY AGAIN', FIELD.width / 2, by + 27, 17, '#06121f', 'center', 800, FONT_MONO);
    text(ctx, 'or press Enter', FIELD.width / 2, by + 74, 12, PALETTE.dim, 'center', 600, FONT_MONO);
  }
}
