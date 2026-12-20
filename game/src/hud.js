// Cockpit HUD: compass tape, speed and altitude tapes, variometer,
// battery and hull gauges, objective card, route minimap and warnings.

import { PALETTES, valleyCentre, terrainHeight } from "./world.js";
import { clamp, lerp } from "./physics.js";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(7,22,38,.62)";
  ctx.fill();
  ctx.strokeStyle = "rgba(160,210,240,.4)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour, align = "center", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export function headingDeg(p) {
  return ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawCompass(ctx, G, W) {
  const pal = PALETTES[G.mission.palette];
  const w = Math.min(460, W * 0.42), x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, 46);
  const hdg = headingDeg(G.p);
  const points = ["N", "03", "06", "E", "12", "15", "S", "21", "24", "W", "30", "33"];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, 38, 9); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const sx = W / 2 + (deg - hdg > 180 ? deg - hdg - 360 : deg - hdg < -180 ? deg - hdg + 360 : deg - hdg) * (w / 150);
    const major = deg % 30 === 0;
    ctx.beginPath();
    ctx.moveTo(sx, y + 34);
    ctx.lineTo(sx, y + (major ? 22 : 28));
    ctx.strokeStyle = "rgba(220,238,250,.85)";
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.stroke();
    if (major) label(ctx, points[deg / 30], sx, y + 19, 14, deg === 0 ? pal.hud : "#eaf4fc", "center", 800);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 2); ctx.lineTo(W / 2 + 8, y + 2); ctx.lineTo(W / 2, y + 13);
  ctx.closePath(); ctx.fillStyle = pal.hud; ctx.fill();
  label(ctx, `${String(Math.round(hdg)).padStart(3, "0")}°`, W / 2, y + 62, 15, "#fff", "center", 800);
}

function drawTape(ctx, x, y, h, value, step, fmt, title, accent) {
  panel(ctx, x, y, 86, h);
  label(ctx, title, x + 43, y + 20, 11, "rgba(190,220,242,.9)", "center", 800);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 26, 78, h - 56, 8); ctx.clip();
  const midY = y + h / 2 + 8;
  const base = Math.round(value / step) * step;
  for (let v = base - step * 6; v <= base + step * 6; v += step) {
    const sy = midY - (v - value) * (h / (step * 9));
    if (sy < y + 30 || sy > y + h - 34) continue;
    ctx.beginPath(); ctx.moveTo(x + 58, sy); ctx.lineTo(x + 76, sy);
    ctx.strokeStyle = "rgba(220,238,250,.7)"; ctx.lineWidth = 1.6; ctx.stroke();
    label(ctx, fmt(v), x + 52, sy + 5, 13, "#eaf4fc", "right", 700);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x + 8, midY - 17, 70, 34, 8);
  ctx.fillStyle = "rgba(4,16,28,.92)"; ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  label(ctx, fmt(Math.round(value)), x + 43, midY + 7, 19, "#fff", "center", 900);
}

function drawGauge(ctx, x, y, w, title, frac, colour, text) {
  label(ctx, title, x, y, 11, "rgba(190,220,242,.92)", "left", 800);
  label(ctx, text, x + w, y, 12, "#fff", "right", 800);
  ctx.beginPath(); ctx.roundRect(x, y + 6, w, 11, 6);
  ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + 6, Math.max(8, w * clamp(frac, 0, 1)), 11, 6);
  ctx.fillStyle = colour; ctx.fill();
}

function drawMinimap(ctx, G, W, H) {
  const pal = PALETTES[G.mission.palette];
  const w = 168, h = 238, x = W - w - 16, y = H - h - 16;
  panel(ctx, x, y, w, h, 14);
  label(ctx, "KESTREL VALLEY", x + w / 2, y + 20, 11, "rgba(190,220,242,.95)", "center", 800);
  const mapX = (wx, wz) => x + w / 2 + (wx - valleyCentre(wz)) * 0.038;
  const mapY = (wz) => y + h - 26 - (wz + 700) / (G.mission.length + 1900) * (h - 58);
  // Valley walls and river.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let z = -700; z <= G.mission.length + 1200; z += 420) {
      const sx = mapX(valleyCentre(z) + side * 1500, z), sy = mapY(z);
      if (z === -700) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = "rgba(170,205,235,.5)"; ctx.lineWidth = 7; ctx.stroke();
  }
  ctx.beginPath();
  for (let z = -700; z <= G.mission.length + 400; z += 420) {
    const sx = mapX(valleyCentre(z) + 130, z), sy = mapY(z);
    if (z === -700) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.strokeStyle = pal.river; ctx.lineWidth = 2.4; ctx.stroke();
  // Frozen lake and departure strip.
  ctx.beginPath();
  ctx.ellipse(mapX(G.course.lake.x, G.course.lake.z), mapY(G.course.lake.z), 34, 24, 0, 0, 6.29);
  ctx.fillStyle = "rgba(150,210,235,.75)"; ctx.fill();
  label(ctx, "LAKE", mapX(G.course.lake.x, G.course.lake.z), mapY(G.course.lake.z) + 4, 9, "#0d2c42", "center", 900);
  ctx.fillStyle = "#fff";
  ctx.fillRect(mapX(valleyCentre(0), 0) - 2, mapY(0) - 12, 4, 24);
  // Thermals as cyan spirals.
  for (const th of G.course.thermals) {
    const sx = mapX(th.x, th.z), sy = mapY(th.z);
    ctx.beginPath(); ctx.arc(sx, sy, 6, 0.4, 5.4);
    ctx.strokeStyle = "rgba(110,235,255,.9)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy, 2.6, 2.4, 8.2); ctx.stroke();
  }
  for (const s of G.course.storms) {
    const sx = mapX(s.x, s.z), sy = mapY(s.z);
    ctx.beginPath(); ctx.arc(sx, sy, 13, 0, 6.29);
    ctx.fillStyle = "rgba(70,92,115,.85)"; ctx.fill();
    label(ctx, "⚡", sx, sy + 5, 13, "#ffe98a");
  }
  G.course.pads.forEach((pad, i) => {
    const sx = mapX(pad.x, pad.z), sy = mapY(pad.z);
    ctx.beginPath(); ctx.arc(sx, sy, G.nextPad === pad ? 10 : 8, 0, 6.29);
    ctx.fillStyle = pad.done ? "#2ee66b" : G.nextPad === pad ? "#ff7a29" : "#ffb454";
    ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.stroke();
    label(ctx, pad.done ? "✓" : String(i + 1), sx, sy + 4, 10, "#10283d", "center", 900);
  });
  // Aircraft arrow.
  const ax = mapX(G.p.x, G.p.z), ay = mapY(G.p.z);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(G.p.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = "#fff"; ctx.fill();
  ctx.strokeStyle = pal.hud; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  // Route progress.
  const prog = clamp((G.p.z + 700) / (G.mission.length + 900), 0, 1);
  ctx.beginPath(); ctx.roundRect(x + 14, y + h - 14, w - 28, 5, 3);
  ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 14, y + h - 14, (w - 28) * prog, 5, 3);
  ctx.fillStyle = pal.hud; ctx.fill();
}

export function drawHud(ctx, G, W, H, time) {
  const pal = PALETTES[G.mission.palette];
  const p = G.p;
  drawCompass(ctx, G, W);

  const knots = p.speed * 1.944;
  const feet = p.y * 3.281;
  drawTape(ctx, 16, H * 0.3, 250, knots, 10, (v) => String(Math.max(0, v)), "KNOTS", knots < 40 && !p.onGround ? "#ff5a4e" : pal.hud);
  drawTape(ctx, W - 102, H * 0.3, 250, feet, 200, (v) => String(Math.max(0, v)), "ALT FT", pal.hud);

  // Variometer beside the altitude tape.
  const vx = W - 140, vy = H * 0.3, vh = 250;
  panel(ctx, vx, vy, 30, vh);
  label(ctx, "VAR", vx + 15, vy + 20, 9, "rgba(190,220,242,.9)", "center", 800);
  const midY = vy + vh / 2 + 8;
  ctx.beginPath(); ctx.moveTo(vx + 5, midY); ctx.lineTo(vx + 25, midY);
  ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1.4; ctx.stroke();
  const vario = clamp(p.vy, -8, 8);
  ctx.beginPath();
  ctx.roundRect(vx + 8, vario > 0 ? midY - vario * 11 : midY, 14, Math.abs(vario) * 11, 5);
  ctx.fillStyle = vario >= 0 ? "#2ee66b" : "#ff8a5c";
  ctx.fill();
  label(ctx, `${p.vy >= 0 ? "+" : ""}${p.vy.toFixed(1)}`, vx + 15, vy + vh - 12, 11, "#fff", "center", 800);
  if (p.lift > 0.7 && !p.onGround) label(ctx, "LIFT", vx + 15, vy + 40, 10, "#6eebff", "center", 900);

  // Objective card, top left.
  const ow = 326;
  panel(ctx, 16, 14, ow, 104, 14);
  label(ctx, G.mission.name.toUpperCase(), 32, 40, 15, pal.hud, "left", 900);
  let objective, detail;
  if (G.phase === "takeoff") {
    objective = "Take off from Kestrel Strip";
    detail = "Hold SHIFT for motor · pull ↑ past 55 kt";
  } else if (G.nextPad) {
    const d = Math.hypot(p.x - G.nextPad.x, p.z - G.nextPad.z);
    objective = `Drop ${G.p.delivered + 1} of ${G.mission.drops} — ${G.nextPad.name}`;
    detail = `${(d / 1000).toFixed(1)} km · lead the pad, watch the sight`;
  } else {
    objective = "All supplied — land on the lake";
    detail = "Slow, flat, gentle: under 100 kt, sink above −15 ft/s";
  }
  label(ctx, objective, 32, 64, 14.5, "#fff", "left", 800);
  label(ctx, detail, 32, 86, 12, "rgba(205,228,246,.92)", "left", 600);
  label(ctx, `SCORE ${Math.round(p.score)}`, 32, 106, 12, pal.hud, "left", 900);
  label(ctx, `⏱ ${Math.floor(p.time / 60)}:${String(Math.floor(p.time % 60)).padStart(2, "0")}`, ow - 2, 106, 12, "#fff", "right", 800);

  // Gauges, bottom left.
  panel(ctx, 16, H - 132, 252, 116, 14);
  drawGauge(ctx, 32, H - 104, 220, "⚡ BATTERY", p.battery / 100,
    p.battery < 18 ? "#ff5a4e" : "#ffd166", `${Math.round(p.battery)}%`);
  drawGauge(ctx, 32, H - 70, 220, "🛡 HULL", p.hull / 100,
    p.hull < 35 ? "#ff5a4e" : "#2ee66b", `${Math.round(p.hull)}%`);
  // Crate pips and motor state.
  label(ctx, "CRATES", 32, H - 28, 11, "rgba(190,220,242,.92)", "left", 800);
  for (let i = 0; i < G.mission.drops + 2; i++) {
    ctx.beginPath();
    ctx.roundRect(92 + i * 22, H - 40, 17, 15, 3);
    ctx.fillStyle = i < p.crates ? "#ff7a29" : "rgba(255,255,255,.16)";
    ctx.fill();
    if (i < p.crates) label(ctx, "+", 100 + i * 22, H - 28, 12, "#fff", "center", 900);
  }
  label(ctx, p.throttle > 0.05 ? `MOTOR ${Math.round(p.throttle * 100)}%` : "MOTOR OFF",
    252, H - 28, 11, p.throttle > 0.05 ? pal.hud : "rgba(190,220,242,.7)", "right", 800);

  drawMinimap(ctx, G, W, H);

  // Wind readout under the compass.
  if (p.wind) {
    const from = ((p.wind.dir * 180 / Math.PI) + 180) % 360;
    panel(ctx, W / 2 - 92, 86, 184, 30, 9);
    label(ctx, `WIND ${String(Math.round(from)).padStart(3, "0")}° / ${Math.round(p.wind.speed * 1.944)} kt`,
      W / 2, 106, 13, "#eaf4fc", "center", 800);
  }

  // Centre warnings and the artificial horizon ladder.
  const agl = p.y - terrainHeight(p.x, p.z, G.mission.length);
  if (!p.onGround) {
    ctx.save();
    ctx.translate(W / 2, H * 0.46);
    ctx.rotate(-p.roll * 0.52);
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 54, 0); ctx.lineTo(side * 118, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * 54, 26); ctx.lineTo(side * 92, 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * 54, -26); ctx.lineTo(side * 92, -26); ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, H * 0.46, 4, 0, 6.29);
    ctx.fillStyle = pal.hud; ctx.fill();
  }
  let warning = null;
  if (p.stalled && !p.onGround) warning = "STALL — nose down, gain speed";
  else if (!p.onGround && agl < 95 && p.vy < -3) warning = "TERRAIN — pull up";
  else if (p.turbulence > 0.3) warning = "STORM CELL — hail and turbulence";
  else if (p.battery < 14 && !p.onGround) warning = "BATTERY LOW — thermals are free";
  if (warning && Math.sin(time * 6) > -0.35) {
    panel(ctx, W / 2 - 190, 128, 380, 38, 10);
    label(ctx, `⚠ ${warning}`, W / 2, 153, 16, "#ffb0a0", "center", 900);
  }

  // Transient centre message (deliveries, liftoff, touchdown grades).
  if (G.message && time < G.messageUntil) {
    const a = clamp((G.messageUntil - time) / 0.6, 0, 1);
    ctx.globalAlpha = a;
    label(ctx, G.message, W / 2, H * 0.24, 34, "#fff", "center", 900);
    if (G.subMessage) label(ctx, G.subMessage, W / 2, H * 0.24 + 32, 16, pal.hud, "center", 700);
    ctx.globalAlpha = 1;
  }

  // Controls reminder, bottom centre.
  label(ctx, "Mouse / ←→ bank · ↑↓ pitch · SHIFT motor · SPACE drop · B brakes · P pause · M mute",
    W / 2, H - 14, 12.5, "rgba(235,245,252,.88)", "center", 600);
}
