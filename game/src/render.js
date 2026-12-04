// Starward Frontier — all drawing on one 2D canvas. The logical field is 1280x720;
// the renderer scales it to the window. The camera follows the ship across the
// 4800x3600 star system. Screens: title, play, victory, game over.
import { FIELD, FONT, FONT_MONO, PALETTE, SHIP, WORLD } from './config.js';
import { clamp, dist, fmt } from './random.js';
import { KIND_ANOMALY, KIND_PLANET, KIND_STATION } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.12)') {
  ctx.fillStyle = bg;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (frac > 0) {
    ctx.fillStyle = color;
    rr(ctx, x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
    ctx.fill();
  }
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600, font = FONT) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.starGlow = null;
  }

  resize(w, h) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;
  }

  /** Jump the camera straight to the ship (used for staged screenshots, which draw once). */
  snapToShip(world) {
    this.cam.x = clamp(world.ship.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
    this.cam.y = clamp(world.ship.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
  }

  draw(world, screen, best) {
    this.hideLabels = screen === SCREEN_TITLE;
    const ctx = this.ctx;
    const scale = Math.min(this.canvas.width / FIELD.width, this.canvas.height / FIELD.height);
    const ox = (this.canvas.width - FIELD.width * scale) / 2;
    const oy = (this.canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    // Camera follows the ship, with screen shake on impacts.
    const s = world.ship;
    const tx = clamp(s.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
    const ty = clamp(s.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
    this.cam.x += (tx - this.cam.x) * 0.12;
    this.cam.y += (ty - this.cam.y) * 0.12;
    let shx = 0;
    let shy = 0;
    if (world.shake > 0) {
      shx = (Math.random() - 0.5) * world.shake * 14;
      shy = (Math.random() - 0.5) * world.shake * 14;
    }
    const camX = this.cam.x + shx;
    const camY = this.cam.y + shy;

    this.drawSpace(ctx, world, camX, camY);
    ctx.save();
    ctx.translate(-camX, -camY);
    this.drawWorld(ctx, world);
    ctx.restore();
    this.drawHud(ctx, world, screen);
    if (screen === SCREEN_TITLE) this.drawTitle(ctx, world, best);
    if (screen === SCREEN_OVER) this.drawOver(ctx, world, best);
  }

  drawSpace(ctx, world, camX, camY) {
    // Nebulae: big soft radial blobs, drawn in screen space for parallax depth.
    for (const n of world.nebulae) {
      const px = ((n.x - camX * 0.25) % WORLD.width + WORLD.width) % WORLD.width - 200;
      const py = ((n.y - camY * 0.25) % WORLD.height + WORLD.height) % WORLD.height - 200;
      if (px < -n.r || px > FIELD.width + n.r || py < -n.r || py > FIELD.height + n.r) continue;
      const g = ctx.createRadialGradient(px, py, 0, px, py, n.r);
      g.addColorStop(0, `hsla(${n.hue}, 70%, 45%, 0.20)`);
      g.addColorStop(1, `hsla(${n.hue}, 70%, 45%, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(px - n.r, py - n.r, n.r * 2, n.r * 2);
    }
    // Stars, three parallax layers.
    for (const st of world.stars) {
      const depth = 0.15 + st.layer * 0.12;
      const px = (((st.x - camX * depth) % WORLD.width) + WORLD.width) % WORLD.width;
      const py = (((st.y - camY * depth) % WORLD.height) + WORLD.height) % WORLD.height;
      if (px > FIELD.width || py > FIELD.height) continue;
      const tw = 0.55 + 0.45 * Math.sin(world.time * 1.6 + st.tw);
      ctx.globalAlpha = tw;
      ctx.fillStyle = st.layer === 3 ? '#cfe6ff' : '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawWorld(ctx, world) {
    this.drawStar(ctx, world);
    for (const p of world.planets) this.drawPlanet(ctx, p, world.time);
    for (const st of world.stations) this.drawStation(ctx, st, world.time);
    for (const a of world.anomalies) this.drawAnomaly(ctx, a, world.time);
    for (const rock of world.rocks) this.drawRock(ctx, rock);
    this.drawParticles(ctx, world);
    this.drawShip(ctx, world);
    if (world.scan) this.drawScanRing(ctx, world);
    if (world.mine) this.drawMineBeam(ctx, world);
    this.drawAutoTarget(ctx, world);
  }

  drawStar(ctx, world) {
    const st = world.star;
    const pulse = 1 + 0.02 * Math.sin(world.time * 0.8);
    const g = ctx.createRadialGradient(st.x, st.y, st.r * 0.2, st.x, st.y, st.r * 2.6);
    g.addColorStop(0, 'rgba(255, 214, 120, 0.85)');
    g.addColorStop(0.25, 'rgba(255, 150, 60, 0.35)');
    g.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    const core = ctx.createRadialGradient(st.x - st.r * 0.2, st.y - st.r * 0.2, 0, st.x, st.y, st.r * pulse);
    core.addColorStop(0, '#fff6d8');
    core.addColorStop(0.6, '#ffb347');
    core.addColorStop(1, '#e85d04');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    if (!this.hideLabels) {
      text(ctx, 'EMBER', st.x, st.y + st.r + 26, 13, 'rgba(255, 200, 120, 0.85)', 'center', 700, FONT_MONO);
    }
  }

  drawPlanet(ctx, p, time) {
    // Orbit ring hint + glow.
    ctx.strokeStyle = 'rgba(140, 170, 255, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(2400, 1800, dist(p.x, p.y, 2400, 1800), 0, Math.PI * 2);
    ctx.stroke();
    if (p.rings) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.42);
      ctx.strokeStyle = 'rgba(255, 233, 184, 0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.65, p.r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 233, 184, 0.25)';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.85, p.r * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.1, p.x, p.y, p.r);
    g.addColorStop(0, p.light);
    g.addColorStop(0.45, p.base);
    g.addColorStop(1, p.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    // Surface spots (seeded craters / continents).
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.clip();
    for (const sp of p.spots) {
      const sx = p.x + Math.cos(sp.a) * sp.d * p.r;
      const sy = p.y + Math.sin(sp.a) * sp.d * p.r;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(sx, sy, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Terminator shadow on the far side from the star.
    const sa = Math.atan2(p.y - 1800, p.x - 2400);
    const sh = ctx.createLinearGradient(
      p.x - Math.cos(sa) * p.r, p.y - Math.sin(sa) * p.r,
      p.x + Math.cos(sa) * p.r, p.y + Math.sin(sa) * p.r,
    );
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,10,0.45)');
    ctx.fillStyle = sh;
    ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    ctx.restore();
    // Surveyed badge.
    if (p.surveyed) {
      ctx.strokeStyle = PALETTE.green;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.green;
      ctx.beginPath();
      ctx.arc(p.x + p.r * 0.72, p.y - p.r * 0.72, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#06210f';
      ctx.font = '700 13px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', p.x + p.r * 0.72, p.y - p.r * 0.72 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }
    // Label.
    if (!this.hideLabels) {
      text(ctx, p.name.toUpperCase(), p.x, p.y + p.r + 24, 12, '#dbe7ff', 'center', 700, FONT_MONO);
      text(ctx, p.surveyed ? 'SURVEYED' : p.kind, p.x, p.y + p.r + 40, 10, p.surveyed ? PALETTE.green : PALETTE.muted, 'center', 600, FONT_MONO);
    }
  }

  drawStation(ctx, st, time) {
    const bob = Math.sin(time * 0.9 + st.x) * 3;
    const y = st.y + bob;
    ctx.save();
    ctx.translate(st.x, y);
    ctx.rotate(Math.sin(time * 0.3) * 0.05);
    // Docking ring.
    ctx.strokeStyle = 'rgba(87, 200, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Spokes + hub.
    ctx.strokeStyle = '#8fb8d8';
    ctx.lineWidth = 5;
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI * 2) / 3 + time * 0.12;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 52, Math.sin(a) * 52);
      ctx.stroke();
    }
    ctx.fillStyle = '#d7ecff';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a4a6b';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    // Solar wings.
    ctx.fillStyle = '#274b73';
    ctx.fillRect(-64, -7, 34, 14);
    ctx.fillRect(30, -7, 34, 14);
    ctx.fillStyle = 'rgba(87,200,255,0.5)';
    ctx.fillRect(-64, -7, 34, 3);
    ctx.fillRect(30, -7, 34, 3);
    ctx.restore();
    if (!this.hideLabels) {
      text(ctx, st.name.toUpperCase(), st.x, y + 100, 12, '#dbe7ff', 'center', 700, FONT_MONO);
      text(ctx, 'DOCK · REFUEL · SELL ORE', st.x, y + 116, 10, PALETTE.muted, 'center', 600, FONT_MONO);
    }
  }

  drawAnomaly(ctx, a, time) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 2 + a.pulse);
    const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 90);
    g.addColorStop(0, `rgba(201, 162, 255, ${0.35 + 0.3 * pulse})`);
    g.addColorStop(1, 'rgba(201, 162, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(a.x, a.y);
    if (a.name === 'The Monolith') {
      ctx.rotate(0.35 + Math.sin(time * 0.4) * 0.08);
      ctx.fillStyle = '#14101f';
      ctx.strokeStyle = '#c9a2ff';
      ctx.lineWidth = 2;
      ctx.fillRect(-14, -34, 28, 68);
      ctx.strokeRect(-14, -34, 28, 68);
      ctx.fillStyle = '#c9a2ff';
      ctx.fillRect(-4, -20, 8, 40);
    } else if (a.name === 'Derelict Ark') {
      ctx.rotate(-0.5);
      ctx.fillStyle = '#5d6f8f';
      ctx.beginPath();
      ctx.moveTo(-42, -10); ctx.lineTo(30, -14); ctx.lineTo(48, 0); ctx.lineTo(30, 14); ctx.lineTo(-42, 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff9f43';
      ctx.fillRect(-30, -4, 10, 8);
    } else {
      // Wormhole: spinning ring.
      ctx.rotate(time * 0.8);
      ctx.strokeStyle = '#c9a2ff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 1.6);
      ctx.stroke();
      ctx.strokeStyle = '#57c8ff';
      ctx.beginPath();
      ctx.arc(0, 0, 22, Math.PI, Math.PI * 2.4);
      ctx.stroke();
      ctx.fillStyle = '#0a0618';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (a.charted) {
      ctx.fillStyle = PALETTE.green;
      ctx.beginPath();
      ctx.arc(a.x + 34, a.y - 34, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#06210f';
      ctx.font = '700 13px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', a.x + 34, a.y - 34 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }
    if (!this.hideLabels) {
      text(ctx, a.name.toUpperCase(), a.x, a.y + 62, 12, '#e6d9ff', 'center', 700, FONT_MONO);
      text(ctx, a.charted ? 'CHARTED' : 'ANOMALY — SCAN ME', a.x, a.y + 78, 10, a.charted ? PALETTE.green : '#c9a2ff', 'center', 600, FONT_MONO);
    }
  }

  drawRock(ctx, rock) {
    if (rock.ore <= 0) return;
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot);
    ctx.beginPath();
    for (let i = 0; i < rock.verts.length; i += 1) {
      const a = (i / rock.verts.length) * Math.PI * 2;
      const r = rock.r * rock.verts[i];
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-rock.r * 0.3, -rock.r * 0.3, rock.r * 0.1, 0, 0, rock.r);
    g.addColorStop(0, '#8a7a66');
    g.addColorStop(1, '#3a3128');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Ore glints.
    ctx.fillStyle = '#c9a2ff';
    for (let i = 0; i < 3; i += 1) {
      const a = ((rock.seed % 97) + i * 2.1) % (Math.PI * 2);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rock.r * 0.45, Math.sin(a) * rock.r * 0.45, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx, world) {
    for (const pt of world.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawShip(ctx, world) {
    const s = world.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    // Engine flame.
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > 40) {
      const fl = 16 + Math.random() * 14;
      const fg = ctx.createLinearGradient(0, 0, -Math.cos(s.angle) * fl, -Math.sin(s.angle) * fl);
      fg.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      fg.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(s.angle) * 12 - Math.sin(s.angle) * 5, -Math.sin(s.angle) * 12 + Math.cos(s.angle) * 5);
      ctx.lineTo(-Math.cos(s.angle) * (12 + fl), -Math.sin(s.angle) * (12 + fl));
      ctx.lineTo(-Math.cos(s.angle) * 12 + Math.sin(s.angle) * 5, -Math.sin(s.angle) * 12 - Math.cos(s.angle) * 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.rotate(s.angle);
    // Hull.
    const hg = ctx.createLinearGradient(0, -12, 0, 12);
    hg.addColorStop(0, '#e8f4ff');
    hg.addColorStop(0.5, '#7fb2d9');
    hg.addColorStop(1, '#3a6a94');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Cockpit + stripe.
    ctx.fillStyle = '#57c8ff';
    ctx.beginPath();
    ctx.arc(8, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9f43';
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
    // Shield ring while scanning.
    if (world.scan) {
      ctx.strokeStyle = 'rgba(123, 228, 149, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 26 + Math.sin(world.time * 6) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawScanRing(ctx, world) {
    const t = world.scan.target;
    const frac = world.scan.t / world.scan.total;
    ctx.strokeStyle = PALETTE.green;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(t.x, t.y, (t.r ?? 60) + 26, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(123, 228, 149, 0.25)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, (t.r ?? 60) + 26, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, `SCANNING ${t.name.toUpperCase()}… ${Math.round(frac * 100)}%`, t.x, t.y - (t.r ?? 60) - 40, 13, PALETTE.green, 'center', 700, FONT_MONO);
  }

  drawMineBeam(ctx, world) {
    const rock = world.mine.rock;
    const s = world.ship;
    ctx.strokeStyle = 'rgba(201, 162, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(rock.x, rock.y);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, `MINING ${rock.name.toUpperCase()} ORE… ${rock.ore} LEFT`, rock.x, rock.y - rock.r - 16, 12, '#c9a2ff', 'center', 700, FONT_MONO);
  }

  drawAutoTarget(ctx, world) {
    if (!world.autoTarget) return;
    const { x, y } = world.autoTarget;
    ctx.strokeStyle = 'rgba(87, 200, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12 + Math.sin(world.time * 4) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 18, y); ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y); ctx.lineTo(x + 18, y);
    ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 18);
    ctx.stroke();
  }

  drawHud(ctx, world, screen) {
    const s = world.ship;
    // Top resource bar.
    panel(ctx, 12, 10, 700, 54);
    text(ctx, 'SS WAYFARER', 28, 32, 15, PALETTE.text, 'left', 800);
    text(ctx, 'EMBER REACH', 28, 50, 10, PALETTE.muted, 'left', 600, FONT_MONO);
    const res = [
      { label: 'FUEL', val: Math.round(s.fuel), max: 100, color: PALETTE.fuel, suffix: '', w: 132 },
      { label: 'HULL', val: Math.round(s.hull), max: 100, color: PALETTE.hull, suffix: '', w: 132 },
      { label: 'ORE', val: s.ore, max: SHIP.oreCapacity, color: PALETTE.ore, suffix: '', w: 132 },
      { label: 'CREDITS', val: s.credits, max: null, color: PALETTE.credits, suffix: ' CR', w: 118 },
    ];
    let rx = 178;
    for (const r of res) {
      text(ctx, r.label, rx, 30, 10, PALETTE.muted, 'left', 700, FONT_MONO);
      if (r.max) bar(ctx, rx, 36, 86, 8, r.val / r.max, r.color);
      text(ctx, `${fmt(r.val)}${r.suffix}`, rx + (r.max ? 94 : 0), 45, 12, PALETTE.text, 'left', 700, FONT_MONO);
      rx += r.w;
    }

    // Objective tracker, top right.
    panel(ctx, 1010, 10, 258, 54);
    text(ctx, 'GRAND SURVEY', 1026, 30, 11, PALETTE.gold, 'left', 800, FONT_MONO);
    text(ctx, `${world.doneTargets} / ${world.totalTargets} TARGETS`, 1026, 50, 12, PALETTE.text, 'left', 700, FONT_MONO);
    bar(ctx, 1150, 38, 102, 8, world.doneTargets / world.totalTargets, PALETTE.gold);

    // Discovery log, right side.
    panel(ctx, 1010, 76, 258, 300);
    text(ctx, 'DISCOVERY LOG', 1026, 100, 12, PALETTE.accent, 'left', 800, FONT_MONO);
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.beginPath();
    ctx.moveTo(1026, 110);
    ctx.lineTo(1252, 110);
    ctx.stroke();
    const entries = world.log.slice(0, 7);
    let ly = 132;
    for (const e of entries) {
      const mins = Math.floor(e.t / 60);
      const secs = Math.floor(e.t % 60);
      const stamp = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      const lines = Math.ceil(e.text.length / 34);
      if (ly + 15 + 15 * lines > 368) break;
      text(ctx, stamp, 1026, ly, 10, PALETTE.dim, 'left', 600, FONT_MONO);
      this.wrapText(ctx, e.text, 1026, ly + 13, 226, 12, 15, PALETTE.text);
      ly += 15 + 15 * lines;
    }
    if (entries.length === 0) text(ctx, 'No discoveries yet.', 1026, 132, 12, PALETTE.muted);

    // Minimap, bottom left.
    const mw = 220;
    const mh = 165;
    panel(ctx, 12, FIELD.height - mh - 12, mw, mh);
    text(ctx, 'SYSTEM MAP', 24, FIELD.height - mh + 6, 10, PALETTE.accent, 'left', 800, FONT_MONO);
    const kx = (mw - 24) / WORLD.width;
    const ky = (mh - 30) / WORLD.height;
    const mx = 24;
    const my = FIELD.height - mh + 12;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(mx + world.star.x * kx, my + world.star.y * ky, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const p of world.planets) {
      ctx.fillStyle = p.surveyed ? PALETTE.green : p.base;
      ctx.beginPath();
      ctx.arc(mx + p.x * kx, my + p.y * ky, p.surveyed ? 4 : 3, 0, Math.PI * 2);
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
    // Ship blip + view rect.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx + s.x * kx, my + s.y * ky, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(mx + this.cam.x * kx, my + this.cam.y * ky, FIELD.width * kx, FIELD.height * ky);

    // Context prompt, bottom centre.
    const prompt = this.contextPrompt(world);
    if (prompt && screen === SCREEN_PLAY) {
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
    if (!prompt || screen !== SCREEN_PLAY) {
      text(ctx, 'WASD / ARROWS thrust · CLICK autopilot · E scan / mine · SPACE brake · M mute', FIELD.width / 2, FIELD.height - 8, 11, PALETTE.dim, 'center', 600, FONT_MONO);
    }
  }

  contextPrompt(world) {
    const s = world.ship;
    if (world.scan) return null;
    if (world.mine) return 'MINING… hold position — press E again to stop';
    for (const p of world.planets) {
      if (!p.surveyed && dist(s.x, s.y, p.x, p.y) < p.r + 150) return `Press E to scan ${p.name}`;
    }
    for (const a of world.anomalies) {
      if (!a.charted && dist(s.x, s.y, a.x, a.y) < 280) return `Press E to chart ${a.name}`;
    }
    for (const rock of world.rocks) {
      if (rock.ore > 0 && dist(s.x, s.y, rock.x, rock.y) < rock.r + 110) return `Press E to mine ${rock.name} ore`;
    }
    if (world.inDockRange()) return 'Docked at station — refuelling, repairing, selling ore';
    const next = world.nextTarget();
    if (next) return `Next target: ${next.name} — click the map to autopilot`;
    return null;
  }

  wrapText(ctx, str, x, y, maxW, size, lh, color) {
    ctx.fillStyle = color;
    ctx.font = `500 ${size}px ${FONT}`;
    ctx.textAlign = 'left';
    const words = str.split(' ');
    let line = '';
    let cy = y;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, cy);
        line = w;
        cy += lh;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }

  drawTitle(ctx, world, best) {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text(ctx, 'MAKE.FUN PRESENTS', FIELD.width / 2, 148, 14, PALETTE.accent, 'center', 700, FONT_MONO);
    text(ctx, 'STARWARD', FIELD.width / 2, 238, 84, '#ffffff', 'center', 900);
    text(ctx, 'F R O N T I E R', FIELD.width / 2, 292, 34, PALETTE.gold, 'center', 800, FONT_MONO);
    text(ctx, 'Chart the Ember Reach. Survey 7 worlds, chart 3 anomalies,', FIELD.width / 2, 340, 17, PALETTE.text, 'center', 500);
    text(ctx, 'mine the belts, and bring the Grand Survey home.', FIELD.width / 2, 364, 17, PALETTE.text, 'center', 500);
    // Feature chips.
    const chips = ['7 PLANETS TO SURVEY', '3 ANOMALIES TO CHART', 'ORE MINING & TRADE', 'FUEL & HULL MANAGEMENT'];
    ctx.font = `700 11px ${FONT_MONO}`;
    const chipWidths = chips.map((c) => ctx.measureText(c).width + 24);
    let cx = FIELD.width / 2 - (chipWidths.reduce((a, b) => a + b, 0) + 30) / 2;
    chips.forEach((c, i) => {
      const w = chipWidths[i];
      panel(ctx, cx, 396, w, 30);
      text(ctx, c, cx + 12, 416, 11, PALETTE.text, 'left', 700, FONT_MONO);
      cx += w + 10;
    });
    // Start button.
    const bw = 260;
    const bx = (FIELD.width - bw) / 2;
    ctx.fillStyle = PALETTE.gold;
    rr(ctx, bx, 458, bw, 52, 12);
    ctx.fill();
    text(ctx, '▶  LAUNCH MISSION', FIELD.width / 2, 491, 17, '#1a1206', 'center', 800);
    text(ctx, 'WASD / arrows to fly · click anywhere to autopilot · E to scan & mine', FIELD.width / 2, 540, 13, PALETTE.muted, 'center', 500);
    if (best > 0) text(ctx, `Best survey: ${best} / 10 targets`, FIELD.width / 2, 568, 13, PALETTE.green, 'center', 700, FONT_MONO);
    text(ctx, 'An original game — no network, no account, just you and the Reach.', FIELD.width / 2, 606, 12, PALETTE.dim, 'center', 500);
  }

  drawOver(ctx, world, best) {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const won = world.won;
    const title = won ? 'GRAND SURVEY COMPLETE' : world.overReason === 'fuel' ? 'ADRIFT IN THE DARK' : 'SHIP LOST';
    const color = won ? PALETTE.gold : PALETTE.red;
    text(ctx, title, FIELD.width / 2, 210, 52, color, 'center', 900);
    const sub = won
      ? 'Every world surveyed. Every anomaly charted. The Ember Reach is yours.'
      : world.overReason === 'fuel'
        ? 'Fuel exhausted — the Wayfarer drifts, waiting for rescue.'
        : 'Hull breached — the Wayfarer is gone, but the Reach remembers.';
    text(ctx, sub, FIELD.width / 2, 252, 17, PALETTE.text, 'center', 500);
    // Stats panel.
    panel(ctx, 440, 292, 400, 190);
    const rows = [
      ['Worlds surveyed', `${world.surveyed} / 7`],
      ['Anomalies charted', `${world.charted} / 3`],
      ['Ore mined', `${world.oreMined}`],
      ['Credits earned', `${fmt(world.creditsEarned)} CR`],
      ['Mission time', `${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, '0')}`],
    ];
    let ry = 326;
    for (const [k, v] of rows) {
      text(ctx, k, 464, ry, 14, PALETTE.muted, 'left', 600);
      text(ctx, v, 816, ry, 14, PALETTE.text, 'right', 800, FONT_MONO);
      ry += 30;
    }
    if (won && best > 0) text(ctx, `Best survey: ${best} / 10`, FIELD.width / 2, 516, 13, PALETTE.green, 'center', 700, FONT_MONO);
    const bw = 260;
    const bx = (FIELD.width - bw) / 2;
    ctx.fillStyle = PALETTE.gold;
    rr(ctx, bx, 540, bw, 52, 12);
    ctx.fill();
    text(ctx, won ? '↻  FLY AGAIN' : '↻  TRY AGAIN', FIELD.width / 2, 573, 17, '#1a1206', 'center', 800);
  }
}
