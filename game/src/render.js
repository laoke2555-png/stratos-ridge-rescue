// Scene rendering: a low-poly alpine valley projected by hand on canvas.
// Chase camera behind the glider; terrain is a world-anchored facet grid,
// everything else is billboards and ground polygons sorted far-to-near.

import { PALETTES, terrainHeight, valleyCentre, treesNear, hash2, isIce } from "./world.js";
import { clamp, lerp } from "./physics.js";

const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, [n >> 16 & 255, n >> 8 & 255, n & 255]);
  }
  return rgbCache.get(hex);
}
function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`;
}
function shade(hex, f) {
  const A = rgb(hex);
  return `rgb(${clamp(Math.round(A[0] * f), 0, 255)},${clamp(Math.round(A[1] * f), 0, 255)},${clamp(Math.round(A[2] * f), 0, 255)})`;
}

export function makeCamera(p, W, H) {
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  return {
    x: p.x - fx * 46, z: p.z - fz * 46, y: p.y + 13,
    fx, fz, rx: fz, rz: -fx,
    cx: W / 2, cy: H * 0.46, focal: H * 1.12,
    roll: p.roll * 0.52, pitch: p.pitch,
  };
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dz = z - cam.z;
  const fwd = dx * cam.fx + dz * cam.fz;
  if (fwd < 24) return null;
  const right = dx * cam.rx + dz * cam.rz;
  const up = y - cam.y;
  let sx = cam.cx + (right / fwd) * cam.focal;
  let sy = cam.cy - (up / fwd) * cam.focal + cam.pitch * cam.focal * 0.34;
  // Roll the whole world a little against the bank so turns read in the horizon.
  const ox = sx - cam.cx, oy = sy - cam.cy;
  const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
  sx = cam.cx + ox * c - oy * s;
  sy = cam.cy + ox * s + oy * c;
  return { x: sx, y: sy, f: fwd, s: cam.focal / fwd };
}

function poly(ctx, pts, fill, stroke = null) {
  if (pts.some((q) => !q)) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

function drawSky(ctx, G, W, H, cam, time) {
  const pal = PALETTES[G.mission.palette];
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.55, pal.skyMid);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const night = G.mission.palette === "night";
  if (night) {
    for (let i = 0; i < 150; i++) {
      const sx = hash2(i, 77) * W, sy = hash2(i, 78) * H * 0.5;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.8 + i));
      ctx.fillStyle = `rgba(230,240,255,${0.75 * tw})`;
      ctx.fillRect(sx, sy, hash2(i, 79) > 0.85 ? 2.4 : 1.4, 1.4);
    }
    // Aurora curtains drifting over the ridge.
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = -40; x <= W + 40; x += 36) {
        const y = H * (0.1 + band * 0.055) + Math.sin(x * 0.004 + time * 0.24 + band * 1.8) * 34
          + Math.sin(x * 0.011 - time * 0.13) * 13;
        if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = W + 40; x >= -40; x -= 36) {
        const y = H * (0.24 + band * 0.055) + Math.sin(x * 0.004 + time * 0.24 + band * 1.8) * 40;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, H * 0.06, 0, H * 0.34);
      g.addColorStop(0, "rgba(80,255,190,0)");
      g.addColorStop(0.45, `rgba(80,255,190,${0.2 - band * 0.05})`);
      g.addColorStop(1, "rgba(120,90,255,0)");
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  // Sun (or moon) placed by heading so it swings across the sky in turns.
  const sunAz = night ? 2.5 : 0.85;
  let rel = sunAz - G.p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.25) {
    const sx = cam.cx + Math.tan(rel) * cam.focal;
    const sy = H * (night ? 0.16 : 0.3) + cam.pitch * 160;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, night ? 90 : 230);
    glow.addColorStop(0, night ? "rgba(235,242,255,.9)" : "rgba(255,214,150,.95)");
    glow.addColorStop(0.25, night ? "rgba(190,210,255,.28)" : "rgba(255,180,105,.42)");
    glow.addColorStop(1, "rgba(255,180,105,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 240, sy - 240, 480, 480);
    ctx.beginPath();
    ctx.arc(sx, sy, night ? 25 : 34, 0, 6.29);
    ctx.fillStyle = pal.sun;
    ctx.fill();
    if (night) {
      ctx.beginPath(); ctx.arc(sx - 9, sy - 5, 5, 0, 6.29); ctx.fillStyle = "rgba(170,185,215,.55)"; ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 8, sy + 9, 3.6, 0, 6.29); ctx.fill();
    }
  }

  // Two silhouette ridge lines parallaxing with heading.
  for (const [base, amp, col, par] of [
    [0.52, 0.17, pal.farPeak, 130], [0.585, 0.13, pal.nearPeak, 260],
  ]) {
    ctx.beginPath();
    ctx.moveTo(-30, H);
    for (let x = -30; x <= W + 30; x += 42) {
      const u = (x + G.p.heading * par) * 0.0042;
      const y = H * base - (Math.abs(Math.sin(u)) * 0.72 + Math.abs(Math.sin(u * 2.7 + 1.3)) * 0.28) * H * amp
        + cam.pitch * 120;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 30, H);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function terrainColour(pal, x, z, h, length, slope) {
  let base;
  if (isIce(x, z, length)) base = pal.ice;
  else if (h > 1320) base = pal.snow;
  else if (h > 980) base = mix(pal.rock, pal.snow, (h - 980) / 340);
  else if (h > 760) base = pal.rock;
  else if (h > 560) base = pal.forest;
  else base = hash2(Math.round(x / 260), Math.round(z / 260)) > 0.78 ? pal.snow : (hash2(Math.round(x / 260), Math.round(z / 260)) > 0.34 ? pal.meadow : pal.valley);
  if (h > 560 && h <= 760 && hash2(Math.round(x / 170), Math.round(z / 170)) > 0.6) base = pal.valley;
  return shade(base.startsWith("#") ? base : "#8899aa", 0.82 + slope * 0.5);
}

function drawTerrain(ctx, G, cam) {
  const pal = PALETTES[G.mission.palette];
  const p = G.p, step = 250, R = 17;
  const gx = Math.round(p.x / step), gz = Math.round(p.z / step);
  const quads = [];
  for (let i = gx - R; i < gx + R; i++) {
    for (let j = gz - 4; j < gz + R + 9; j++) {
      const x0 = i * step, z0 = j * step;
      const cxw = x0 + step / 2, czw = z0 + step / 2;
      const dx = cxw - cam.x, dz = czw - cam.z;
      const fwd = dx * cam.fx + dz * cam.fz;
      const right = dx * cam.rx + dz * cam.rz;
      if (fwd < 60 || fwd > 6800 || Math.abs(right) > fwd * 1.5 + 700) continue;
      const h00 = terrainHeight(x0, z0, G.mission.length);
      const h10 = terrainHeight(x0 + step, z0, G.mission.length);
      const h11 = terrainHeight(x0 + step, z0 + step, G.mission.length);
      const h01 = terrainHeight(x0, z0 + step, G.mission.length);
      const pts = [
        project(cam, x0, h00, z0), project(cam, x0 + step, h10, z0),
        project(cam, x0 + step, h11, z0 + step), project(cam, x0, h01, z0 + step),
      ];
      if (pts.some((q) => !q)) continue;
      const hMid = (h00 + h10 + h11 + h01) / 4;
      const slope = clamp(((h10 + h11) - (h00 + h01)) / 900 + 0.5, 0, 1);
      let col = terrainColour(pal, cxw, czw, hMid, G.mission.length, slope);
      const fogT = clamp((fwd - 2600) / 4200, 0, 0.88);
      if (fogT > 0.02) {
        // Blend the shaded rgb() toward fog by re-mixing through hex anchors.
        const m = col.match(/\d+/g).map(Number);
        const F = rgb(pal.fog);
        col = `rgb(${Math.round(lerp(m[0], F[0], fogT))},${Math.round(lerp(m[1], F[1], fogT))},${Math.round(lerp(m[2], F[2], fogT))})`;
      }
      quads.push({ fwd, pts, col });
    }
  }
  quads.sort((a, b) => b.fwd - a.fwd);
  ctx.lineWidth = 1;
  for (const q of quads) poly(ctx, q.pts, q.col, "rgba(20,40,60,.05)");

  // The river threads the valley floor.
  ctx.lineCap = "round";
  for (let z = Math.floor((p.z - 300) / 220) * 220; z < p.z + 6200; z += 220) {
    const a = project(cam, valleyCentre(z) + 130, terrainHeight(valleyCentre(z) + 130, z, G.mission.length) + 3, z);
    const b = project(cam, valleyCentre(z + 220) + 130, terrainHeight(valleyCentre(z + 220) + 130, z + 220, G.mission.length) + 3, z + 220);
    if (!a || !b || isIce(valleyCentre(z), z, G.mission.length)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = pal.river;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = clamp(46 * a.s, 1.5, 30);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function groundCircle(ctx, cam, x, y, z, radius, fill, stroke, width = 3) {
  const pts = [];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    pts.push(project(cam, x + Math.sin(a) * radius, y, z + Math.cos(a) * radius));
  }
  if (pts.some((q) => !q)) return;
  ctx.beginPath();
  pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function drawRunway(ctx, G, cam, cx, cz, length, label) {
  const pal = PALETTES[G.mission.palette];
  const y = terrainHeight(cx, cz, G.mission.length) + 2;
  const hw = 42;
  const corners = [
    project(cam, cx - hw, y, cz - length / 2), project(cam, cx + hw, y, cz - length / 2),
    project(cam, cx + hw, y, cz + length / 2), project(cam, cx - hw, y, cz + length / 2),
  ];
  poly(ctx, corners, G.mission.palette === "night" ? "#5d7d9e" : "#8fa9ba");
  // Centreline dashes and threshold bars.
  for (let d = -length / 2 + 60; d < length / 2 - 40; d += 110) {
    const a = project(cam, cx, y + 1, cz + d), b = project(cam, cx, y + 1, cz + d + 52);
    if (!a || !b) continue;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.lineWidth = clamp(5 * a.s, 1, 7);
    ctx.stroke();
  }
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const a = project(cam, cx + i * 15, y + 1, cz + end * (length / 2 - 46));
      const b = project(cam, cx + i * 15, y + 1, cz + end * (length / 2 - 118));
      if (!a || !b) continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = clamp(6 * a.s, 1, 8); ctx.stroke();
    }
  }
  // Edge lights — amber flares at night, marker cones by day.
  for (let d = -length / 2; d <= length / 2; d += 150) {
    for (const side of [-1, 1]) {
      const q = project(cam, cx + side * (hw + 14), y + 4, cz + d);
      if (!q) continue;
      const r = clamp(4.5 * q.s, 1.4, 6);
      if (G.mission.palette === "night") {
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 4);
        g.addColorStop(0, "rgba(255,190,90,.95)"); g.addColorStop(1, "rgba(255,190,90,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q.x, q.y, r * 4, 0, 6.29); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.29);
      ctx.fillStyle = pal.hud; ctx.fill();
    }
  }
  const mid = project(cam, cx, y, cz);
  if (mid && mid.f < 2600) {
    ctx.font = `700 ${clamp(17 * mid.s, 10, 20)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.fillText(label, mid.x, mid.y + 26 * mid.s);
  }
}

export function drawGlider(ctx, cx, cy, scale, roll, pitch, throttle, time, night) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  ctx.scale(scale, scale * (1 - Math.abs(pitch) * 0.24));
  const ink = "#17324a", white = "#f7fafc", orange = "#ff7a29", teal = "#12808a";

  // Long tapered wings with orange tips and aileron shading.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 14, -4);
    ctx.lineTo(side * 238, 26);
    ctx.lineTo(side * 252, 40);
    ctx.lineTo(side * 30, 30);
    ctx.closePath();
    ctx.fillStyle = white; ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 196, 18); ctx.lineTo(side * 238, 26); ctx.lineTo(side * 252, 40); ctx.lineTo(side * 204, 34);
    ctx.closePath(); ctx.fillStyle = orange; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(side * 40, 12); ctx.lineTo(side * 190, 30);
    ctx.strokeStyle = "rgba(23,50,74,.35)"; ctx.lineWidth = 2; ctx.stroke();
    // Wingtip light.
    ctx.beginPath(); ctx.arc(side * 248, 36, 4.5, 0, 6.29);
    ctx.fillStyle = side < 0 ? "#ff4444" : "#2ee66b"; ctx.fill();
    if (night) {
      const g = ctx.createRadialGradient(side * 248, 36, 0, side * 248, 36, 30);
      g.addColorStop(0, side < 0 ? "rgba(255,70,70,.5)" : "rgba(60,255,130,.5)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(side * 248, 36, 30, 0, 6.29); ctx.fill();
    }
  }
  // Tailplane and fin.
  ctx.beginPath();
  ctx.moveTo(-72, 58); ctx.lineTo(72, 58); ctx.lineTo(58, 74); ctx.lineTo(-58, 74); ctx.closePath();
  ctx.fillStyle = white; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 34); ctx.lineTo(0, -34); ctx.lineTo(9, 34); ctx.closePath();
  ctx.fillStyle = orange; ctx.fill(); ctx.stroke();

  // Fuselage: teardrop body, rescue cheatline, cargo pod beneath.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, "#cfdde8"); body.addColorStop(0.5, white); body.addColorStop(1, "#b9cddc");
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.bezierCurveTo(30, -48, 36, 6, 24, 52);
  ctx.bezierCurveTo(16, 78, -16, 78, -24, 52);
  ctx.bezierCurveTo(-36, 6, -30, -48, 0, -64);
  ctx.closePath();
  ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-31, 16); ctx.quadraticCurveTo(0, 28, 31, 16); ctx.lineTo(27, 34);
  ctx.quadraticCurveTo(0, 46, -27, 34); ctx.closePath();
  ctx.fillStyle = orange; ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 66, 17, 13, 0, 0, 6.29);
  ctx.fillStyle = teal; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "900 13px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("+", 0, 71);

  // Canopy with a pilot silhouette and sun glint.
  const glass = ctx.createLinearGradient(-20, -58, 20, -6);
  glass.addColorStop(0, "#bfe6f2"); glass.addColorStop(0.55, "#3d7ea6"); glass.addColorStop(1, "#173f5e");
  ctx.beginPath();
  ctx.moveTo(0, -60);
  ctx.bezierCurveTo(21, -48, 24, -18, 15, 2);
  ctx.quadraticCurveTo(0, 10, -15, 2);
  ctx.bezierCurveTo(-24, -18, -21, -48, 0, -60);
  ctx.closePath();
  ctx.fillStyle = glass; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -26, 8.5, 0, 6.29); ctx.fillStyle = "#10283d"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -8, 11, 8, 0, 0, 6.29); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-13, -50); ctx.quadraticCurveTo(-4, -30, -9, -12);
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 3.4; ctx.stroke();

  // Skis and struts.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 16, 40); ctx.lineTo(side * 30, 84);
    ctx.strokeStyle = ink; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 30, 62); ctx.lineTo(side * 30, 96);
    ctx.quadraticCurveTo(side * 30, 104, side * 22, 102);
    ctx.strokeStyle = orange; ctx.lineWidth = 5; ctx.stroke();
  }
  // Folding prop blur when the motor runs.
  if (throttle > 0.04) {
    ctx.save();
    ctx.translate(0, -66);
    ctx.rotate(time * 42);
    ctx.globalAlpha = 0.16 + throttle * 0.3;
    ctx.beginPath(); ctx.ellipse(0, 0, 54, 7, 0, 0, 6.29);
    ctx.fillStyle = "#dfeaf2"; ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export function drawScene(ctx, G, W, H, time) {
  const pal = PALETTES[G.mission.palette];
  const p = G.p;
  const cam = makeCamera(p, W, H);
  drawSky(ctx, G, W, H, cam, time);
  drawTerrain(ctx, G, cam);
  drawRunway(ctx, G, cam, valleyCentre(0), 60, 1050, "KESTREL STRIP");
  drawRunway(ctx, G, cam, G.course.lake.x, G.course.lake.z, 1250, "FROZEN LAKE · LAND HERE");

  // Collect billboards, paint far-to-near.
  const items = [];
  const add = (x, z, draw) => {
    const dx = x - cam.x, dz = z - cam.z;
    const fwd = dx * cam.fx + dz * cam.fz;
    if (fwd > 30 && fwd < 7200) items.push({ fwd, draw });
  };

  for (const t of treesNear(p.x, p.z, G.mission.length)) {
    add(t.x, t.z, () => {
      const base = project(cam, t.x, t.y, t.z);
      const top = project(cam, t.x, t.y + t.h, t.z);
      if (!base || !top) return;
      const wdt = clamp(t.h * 0.34 * base.s, 1.5, 46);
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x + wdt, base.y);
      ctx.lineTo(base.x - wdt, base.y);
      ctx.closePath();
      ctx.fillStyle = pal.forest;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x + wdt * 0.45, lerp(top.y, base.y, 0.55));
      ctx.lineTo(base.x - wdt * 0.45, lerp(top.y, base.y, 0.55));
      ctx.closePath();
      ctx.fillStyle = shade(pal.forest.startsWith("#") ? pal.forest : "#1e4d43", 1.35);
      ctx.fill();
      // Snow cap.
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(lerp(top.x, base.x + wdt, 0.22), lerp(top.y, base.y, 0.22));
      ctx.lineTo(lerp(top.x, base.x - wdt, 0.22), lerp(top.y, base.y, 0.22));
      ctx.closePath();
      ctx.fillStyle = "rgba(244,248,252,.9)";
      ctx.fill();
    });
  }

  for (const s of G.course.spires) {
    add(s.x, s.z, () => {
      const b = 90;
      const pts = [
        project(cam, s.x - b, s.base, s.z), project(cam, s.x + b, s.base, s.z + 30),
        project(cam, s.x + s.lean * 120, s.base + s.height, s.z),
      ];
      poly(ctx, pts, shade(pal.rock, 0.92), "rgba(10,25,40,.35)");
      const cap = [
        project(cam, s.x + s.lean * 120, s.base + s.height, s.z),
        project(cam, s.x + s.lean * 70 - 34, s.base + s.height * 0.74, s.z),
        project(cam, s.x + s.lean * 70 + 34, s.base + s.height * 0.74, s.z),
      ];
      poly(ctx, cap, pal.snow);
    });
  }

  for (const c of G.course.cabins) {
    add(c.x, c.z, () => {
      const q = project(cam, c.x, c.y, c.z);
      if (!q) return;
      const w = clamp(54 * q.s, 3, 90), h = w * 0.62;
      ctx.fillStyle = "#6b4a33";
      ctx.fillRect(q.x - w / 2, q.y - h, w, h);
      ctx.beginPath();
      ctx.moveTo(q.x - w * 0.62, q.y - h);
      ctx.lineTo(q.x, q.y - h * 1.65);
      ctx.lineTo(q.x + w * 0.62, q.y - h);
      ctx.closePath();
      ctx.fillStyle = "#3d2c22"; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(q.x - w * 0.62, q.y - h);
      ctx.lineTo(q.x, q.y - h * 1.65);
      ctx.lineTo(q.x + w * 0.2, q.y - h);
      ctx.closePath();
      ctx.fillStyle = "rgba(244,248,252,.92)"; ctx.fill();
      ctx.fillStyle = "#ffd98a";
      ctx.fillRect(q.x - w * 0.16, q.y - h * 0.68, w * 0.3, h * 0.34);
      // Chimney smoke curling up.
      for (let i = 0; i < 4; i++) {
        const t = (time * 0.24 + i * 0.25) % 1;
        ctx.beginPath();
        ctx.arc(q.x + w * 0.3 + t * w * 0.5, q.y - h * 1.55 - t * h * 1.5, w * (0.08 + t * 0.16), 0, 6.29);
        ctx.fillStyle = `rgba(240,245,250,${0.4 * (1 - t)})`;
        ctx.fill();
      }
    });
  }

  // Rescue pads: orange target, beacon beam, pulsing ring, camp flag.
  G.course.pads.forEach((pad, idx) => {
    add(pad.x, pad.z, () => {
      const isNext = G.nextPad === pad;
      const col = pad.done ? "#2ee66b" : isNext ? "#ff7a29" : "#ffb454";
      groundCircle(ctx, cam, pad.x, pad.y + 3, pad.z, pad.radius, pad.done ? "rgba(46,230,107,.20)" : "rgba(255,122,41,.20)", col, 4);
      groundCircle(ctx, cam, pad.x, pad.y + 3, pad.z, pad.radius * 0.55, null, "rgba(255,255,255,.85)", 3);
      groundCircle(ctx, cam, pad.x, pad.y + 3, pad.z, pad.radius * 0.16, col, null);
      const base = project(cam, pad.x, pad.y, pad.z);
      const top = project(cam, pad.x, pad.y + 620, pad.z);
      if (base && top && !pad.done) {
        const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
        grad.addColorStop(0, "rgba(255,150,60,0)");
        grad.addColorStop(1, isNext ? "rgba(255,150,60,.5)" : "rgba(255,180,90,.26)");
        ctx.beginPath();
        ctx.moveTo(top.x - 3, top.y); ctx.lineTo(top.x + 3, top.y);
        ctx.lineTo(base.x + clamp(26 * base.s, 2, 30), base.y);
        ctx.lineTo(base.x - clamp(26 * base.s, 2, 30), base.y);
        ctx.closePath();
        ctx.fillStyle = grad; ctx.fill();
        const pulse = (time * 0.55 + idx * 0.2) % 1;
        groundCircle(ctx, cam, pad.x, pad.y + 4, pad.z, pad.radius * (0.3 + pulse * 0.85), null,
          `rgba(255,190,110,${0.75 * (1 - pulse)})`, 3);
      }
      if (base && base.f < 3400) {
        const fh = clamp(64 * base.s, 8, 74);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - fh);
        ctx.strokeStyle = "#20384e"; ctx.lineWidth = clamp(3 * base.s, 1, 4); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - fh);
        ctx.lineTo(base.x + fh * 0.72, base.y - fh * 0.86 + Math.sin(time * 6 + idx) * 2);
        ctx.lineTo(base.x, base.y - fh * 0.68);
        ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        ctx.font = `800 ${clamp(30 * base.s, 11, 30)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "rgba(10,25,40,.65)"; ctx.lineWidth = 4;
        const label = pad.done ? "✓" : String(idx + 1);
        ctx.strokeText(label, base.x, base.y - fh - 8);
        ctx.fillText(label, base.x, base.y - fh - 8);
      }
    });
  });

  // Thermals: rising rings, circling birds, shimmering column.
  for (const th of G.course.thermals) {
    add(th.x, th.z, () => {
      const baseY = terrainHeight(th.x, th.z, G.mission.length);
      for (let i = 0; i < 5; i++) {
        const t = (time * 0.14 + i / 5 + th.phase) % 1;
        const y = baseY + 60 + t * 980;
        const r = th.radius * (0.42 + t * 0.4);
        groundCircle(ctx, cam, th.x, y, th.z, r, null,
          `rgba(110,235,255,${0.5 * (1 - t) + 0.08})`, 3);
      }
      for (let b = 0; b < 3; b++) {
        const a = time * 0.55 + th.phase + b * 2.1;
        const q = project(cam, th.x + Math.sin(a) * 190, baseY + 640 + Math.sin(time + b) * 40, th.z + Math.cos(a) * 190);
        if (!q) continue;
        const w = clamp(15 * q.s, 2, 20);
        const flap = Math.sin(time * 7 + b * 2) * w * 0.35;
        ctx.beginPath();
        ctx.moveTo(q.x - w, q.y + flap);
        ctx.quadraticCurveTo(q.x, q.y - w * 0.4, q.x + w, q.y + flap);
        ctx.strokeStyle = "rgba(16,38,58,.85)";
        ctx.lineWidth = clamp(2.4 * q.s, 1, 3.4);
        ctx.stroke();
      }
    });
  }

  // Storm cells: bruised cloud, rain shaft, occasional lightning.
  for (const s of G.course.storms) {
    add(s.x, s.z, () => {
      const baseY = terrainHeight(s.x, s.z, G.mission.length);
      const top = project(cam, s.x, baseY + 1180, s.z);
      const bot = project(cam, s.x, baseY + 40, s.z);
      if (!top || !bot) return;
      const w = clamp(760 * top.s, 30, 620);
      ctx.beginPath();
      ctx.moveTo(top.x - w * 0.55, top.y);
      ctx.lineTo(top.x + w * 0.55, top.y);
      ctx.lineTo(bot.x + w * 0.34, bot.y);
      ctx.lineTo(bot.x - w * 0.34, bot.y);
      ctx.closePath();
      ctx.fillStyle = "rgba(90,120,150,.34)";
      ctx.fill();
      ctx.strokeStyle = "rgba(200,225,245,.4)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 26; i++) {
        const u = hash2(i, Math.floor(time * 3));
        const x = lerp(top.x - w * 0.5, top.x + w * 0.5, u);
        const y = lerp(top.y, bot.y, hash2(i, 55));
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 26); ctx.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const cxp = top.x + (hash2(i, 61) - 0.5) * w * 1.25;
        const cyp = top.y - hash2(i, 62) * w * 0.16;
        ctx.beginPath();
        ctx.ellipse(cxp, cyp, w * (0.2 + hash2(i, 63) * 0.16), w * 0.11, 0, 0, 6.29);
        ctx.fillStyle = "rgba(52,68,86,.92)";
        ctx.fill();
      }
      if (Math.sin(time * 0.9 + s.phase) > 0.965) {
        ctx.beginPath();
        let lx = top.x, ly = top.y;
        ctx.moveTo(lx, ly);
        for (let i = 0; i < 5; i++) { lx += (hash2(i, Math.floor(time * 9)) - 0.5) * 60; ly += (bot.y - top.y) / 5; ctx.lineTo(lx, ly); }
        ctx.strokeStyle = "rgba(255,246,180,.95)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    });
  }

  for (const c of G.course.clouds) {
    add(c.x, c.z, () => {
      const q = project(cam, c.x, c.y, c.z);
      if (!q) return;
      const w = clamp(c.scale * q.s, 12, 560);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(q.x + (i - 2) * w * 0.3, q.y + Math.sin(i * 2.2) * w * 0.05,
          w * (0.34 - Math.abs(i - 2) * 0.05), w * 0.13, 0, 0, 6.29);
        ctx.fillStyle = pal.cloud;
        ctx.fill();
      }
    });
  }

  // Supply crates under parachutes (or landed, flag up).
  for (const c of G.crates) {
    add(c.x, c.z, () => {
      const q = project(cam, c.x, c.y, c.z);
      if (!q) return;
      const s = clamp(17 * q.s, 3, 44);
      if (!c.landed) {
        const sway = Math.sin(time * 2.1 + c.age) * s * 0.22;
        ctx.beginPath();
        ctx.arc(q.x + sway, q.y - s * 2.1, s * 1.55, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = "#ff7a29"; ctx.fill();
        ctx.strokeStyle = "rgba(20,40,60,.7)"; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(q.x + sway - s * 1.5, q.y - s * 2.1); ctx.lineTo(q.x - s * 0.5, q.y - s * 0.5);
        ctx.moveTo(q.x + sway + s * 1.5, q.y - s * 2.1); ctx.lineTo(q.x + s * 0.5, q.y - s * 0.5);
        ctx.moveTo(q.x + sway, q.y - s * 3.4); ctx.lineTo(q.x, q.y - s * 0.5);
        ctx.strokeStyle = "rgba(240,246,250,.85)"; ctx.stroke();
      }
      ctx.fillStyle = "#8a5a34";
      ctx.fillRect(q.x - s * 0.62, q.y - s * 0.62, s * 1.24, s * 1.1);
      ctx.strokeStyle = "#4c3018"; ctx.lineWidth = 2;
      ctx.strokeRect(q.x - s * 0.62, q.y - s * 0.62, s * 1.24, s * 1.1);
      ctx.fillStyle = "#fff";
      ctx.font = `900 ${s * 0.95}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("+", q.x, q.y + s * 0.34);
      if (c.landed) {
        ctx.beginPath(); ctx.moveTo(q.x + s * 0.6, q.y - s * 0.6); ctx.lineTo(q.x + s * 0.6, q.y - s * 2);
        ctx.strokeStyle = "#20384e"; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(q.x + s * 0.6, q.y - s * 2);
        ctx.lineTo(q.x + s * 1.7, q.y - s * 1.75);
        ctx.lineTo(q.x + s * 0.6, q.y - s * 1.45);
        ctx.closePath();
        ctx.fillStyle = c.scored ? "#2ee66b" : "#e8eef4";
        ctx.fill();
      }
    });
  }

  items.sort((a, b) => b.fwd - a.fwd);
  for (const it of items) it.draw();

  // Drop sight: where a crate released now would touch down.
  if (G.predicted && !p.onGround && G.phase === "flight") {
    const q = G.predicted;
    const onTarget = G.nextPad && Math.hypot(q.x - G.nextPad.x, q.z - G.nextPad.z) < G.nextPad.radius;
    const col = onTarget ? "#2ee66b" : "#ffd166";
    groundCircle(ctx, cam, q.x, q.y + 4, q.z, 42, null, col, 3.5);
    const c = project(cam, q.x, q.y + 4, q.z);
    if (c) {
      const r = clamp(30 * c.s, 7, 34);
      ctx.beginPath();
      ctx.moveTo(c.x - r, c.y - r * 0.5); ctx.lineTo(c.x + r, c.y + r * 0.5);
      ctx.moveTo(c.x + r, c.y - r * 0.5); ctx.lineTo(c.x - r, c.y + r * 0.5);
      ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.font = "800 13px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillStyle = col;
      ctx.fillText(onTarget ? "DROP!" : "drop sight", c.x, c.y - r - 8);
    }
  }

  // Wingtip vortices in hard banks and speed streaks in a dive.
  const planeX = W / 2, planeY = H * 0.66 - p.pitch * H * 0.1;
  if (!p.onGround && Math.abs(p.roll) > 0.42) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const x = planeX + side * (250 - t * 60) * Math.cos(p.roll) + Math.sin(time * 9 + t * 7 + side) * 7 * t;
        const y = planeY + 34 + side * 250 * Math.sin(p.roll) * 0.55 + t * 130;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(255,255,255,.4)";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
  if (p.speed > 56 && !p.onGround) {
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const a = hash2(i, Math.floor(time * 14)) * Math.PI * 2;
      const r0 = 210 + hash2(i, 91) * 330;
      const x = W / 2 + Math.cos(a) * r0, y = H / 2 + Math.sin(a) * r0 * 0.62;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * (p.speed - 48) * 1.7, y + Math.sin(a) * (p.speed - 48));
      ctx.stroke();
    }
  }

  // Ground shadow helps judge height on approach.
  if (!p.onGround) {
    const gy = terrainHeight(p.x, p.z, G.mission.length);
    const hgt = p.y - gy;
    if (hgt < 700) {
      groundCircle(ctx, cam, p.x, gy + 3, p.z, 46 + hgt * 0.05,
        `rgba(8,24,40,${clamp(0.4 - hgt / 1900, 0.05, 0.4)})`, null);
    }
  }

  drawGlider(ctx, planeX, planeY + Math.sin(time * 2.2) * (p.onGround ? 0 : 3),
    clamp(W / 1280, 0.72, 1.25), p.roll, p.pitch, p.throttle, time,
    G.mission.palette === "night");

  // Storm vignette and damage flash.
  if (p.turbulence > 0.05) {
    ctx.fillStyle = `rgba(30,44,60,${p.turbulence * 0.22})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(255,70,50,${G.flash * 0.32})`;
    ctx.fillRect(0, 0, W, H);
  }
}
