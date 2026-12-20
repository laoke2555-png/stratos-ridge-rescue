// Title, pause and debrief screens, drawn over the live valley so the
// first thing a pilot sees is the place they are about to fly.

import { MISSIONS, PALETTES } from "./world.js";
import { clamp } from "./physics.js";

function panel(ctx, x, y, w, h, r = 16, alpha = 0.66) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = `rgba(6,20,36,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = "rgba(160,210,240,.42)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, s, x, y, size, colour, align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(s, x, y);
}

function wrap(ctx, s, x, y, maxW, lineH, size, colour, weight = 500) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  const words = s.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, colour, "left", weight);
      line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, colour, "left", weight);
  return yy;
}

// Returns the clickable mission-card rectangles for the title screen.
export function drawTitle(ctx, G, W, H, time, mouse) {
  const pal = PALETTES[G.mission.palette];
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "rgba(5,16,30,.42)");
  grad.addColorStop(0.55, "rgba(5,16,30,.08)");
  grad.addColorStop(1, "rgba(5,16,30,.62)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  text(ctx, "✚  KESTREL VALLEY SEARCH & RESCUE", 54, 64, 15, pal.hud, "left", 900);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  text(ctx, "STRATOS RIDGE", 50, 132, 76, "#ffffff", "left", 900);
  text(ctx, "RESCUE", 50, 202, 76, pal.hud, "left", 900);
  ctx.restore();
  text(ctx, "An electric glider, three stranded camps, and only the thermals", 54, 238, 19, "#eaf4fc", "left", 600);
  text(ctx, "to keep you up. Drop the crates. Land on the ice. Come home.", 54, 264, 19, "#eaf4fc", "left", 600);

  // How-to panel, top right.
  const hx = W - 386, hy = 44, hw = 342;
  panel(ctx, hx, hy, hw, 252);
  text(ctx, "HOW TO FLY", hx + 22, hy + 36, 15, pal.hud, "left", 900);
  const rows = [
    ["Mouse / ← →", "bank and turn"],
    ["↑ / ↓", "pitch — dive fast, climb to trade"],
    ["Hold SHIFT", "motor — battery is finite"],
    ["SPACE / click", "drop crate — lead the pad"],
    ["B", "air brakes for the landing"],
    ["Cyan spirals", "thermals: circle to climb free"],
    ["Orange pads", "targets; sight shows drift"],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, hx + 22, hy + 68 + i * 27, 13.5, "#fff", "left", 800);
    text(ctx, v, hx + 132, hy + 68 + i * 27, 13, "rgba(210,230,246,.92)", "left", 500);
  });
  text(ctx, "P pause · M mute · R restart · Enter flies the selected mission",
    hx + 22, hy + 68 + rows.length * 27 + 4, 11.5, "rgba(190,220,242,.85)", "left", 600);

  // Mission cards along the bottom.
  const cards = [];
  const cw = Math.min(372, (W - 140) / 3), ch = 214;
  const y0 = H - ch - 42;
  MISSIONS.forEach((m, i) => {
    const x = 54 + i * (cw + 18);
    const selected = G.mission.id === m.id;
    const hover = mouse.x > x && mouse.x < x + cw && mouse.y > y0 && mouse.y < y0 + ch;
    panel(ctx, x, y0, cw, ch, 18, selected ? 0.82 : 0.62);
    if (selected || hover) {
      ctx.beginPath(); ctx.roundRect(x, y0, cw, ch, 18);
      ctx.strokeStyle = PALETTES[m.palette].hud;
      ctx.lineWidth = selected ? 3.4 : 2;
      ctx.stroke();
    }
    const mp = PALETTES[m.palette];
    // Mini sky strip in the mission's own palette.
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x + 14, y0 + 14, cw - 28, 52, 10); ctx.clip();
    const g = ctx.createLinearGradient(0, y0 + 14, 0, y0 + 66);
    g.addColorStop(0, mp.skyTop); g.addColorStop(1, mp.skyLow);
    ctx.fillStyle = g; ctx.fillRect(x + 14, y0 + 14, cw - 28, 52);
    ctx.beginPath();
    ctx.moveTo(x + 14, y0 + 66);
    for (let px = 0; px <= cw - 28; px += 26) {
      ctx.lineTo(x + 14 + px, y0 + 66 - (Math.abs(Math.sin(px * 0.045 + i * 2)) * 30 + 6));
    }
    ctx.lineTo(x + cw - 14, y0 + 66); ctx.closePath();
    ctx.fillStyle = mp.nearPeak; ctx.fill();
    ctx.beginPath(); ctx.arc(x + cw - 52, y0 + 34, 11, 0, 6.29);
    ctx.fillStyle = mp.sun; ctx.fill();
    ctx.restore();

    text(ctx, `MISSION ${i + 1}`, x + 18, y0 + 92, 11, mp.hud, "left", 900);
    const best = G.best[m.id];
    if (best) text(ctx, `BEST ${best}`, x + cw - 18, y0 + 92, 11, "#ffe9b0", "right", 900);
    text(ctx, m.name, x + 18, y0 + 118, 22, "#fff", "left", 900);
    text(ctx, `${m.drops} drops · wind ${Math.round(m.wind * 1.944)} kt · battery ${m.battery}%`,
      x + 18, y0 + 140, 13, "rgba(210,230,246,.92)", "left", 600);
    wrap(ctx, m.brief, x + 18, y0 + 162, cw - 36, 17, 12.5, "rgba(225,238,250,.88)", 500);
    cards.push({ x, y: y0, w: cw, h: ch, mission: i });
  });

  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, `▶  CLICK A MISSION — OR PRESS ENTER FOR ${G.mission.name.toUpperCase()}`,
    W / 2, y0 - 26, 17, "#ffffff", "center", 900);
  ctx.globalAlpha = 1;
  return cards;
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = "rgba(4,14,26,.62)";
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 240, H / 2 - 170, 480, 340, 20, 0.85);
  text(ctx, "PAUSED", W / 2, H / 2 - 104, 44, "#fff", "center", 900);
  const rows = [
    "Mouse / ← →  bank        ↑ / ↓  pitch",
    "Hold SHIFT  motor        SPACE / click  drop crate",
    "B  air brakes        P  resume        R  restart",
    "M  mute        Esc  back to mission select",
    "",
    "Cyan spirals are thermals — circle to climb.",
    "The amber sight shows where a crate would land;",
    "it turns green over the pad. Lead it for wind.",
  ];
  rows.forEach((r, i) => text(ctx, r, W / 2, H / 2 - 52 + i * 30, 16, "rgba(225,238,250,.94)", "center", 600));
}

export function drawDebrief(ctx, G, W, H, time) {
  const p = G.p;
  const pal = PALETTES[G.mission.palette];
  ctx.fillStyle = "rgba(4,14,26,.55)";
  ctx.fillRect(0, 0, W, H);
  const w = 560, h = 470, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 22, 0.88);
  const won = G.phase === "debrief";
  text(ctx, won ? "RESCUE COMPLETE" : "GLIDER DOWN", W / 2, y + 64, 40, won ? "#fff" : "#ffb0a0", "center", 900);
  text(ctx, won
    ? `${G.mission.name} — every camp supplied, home on the ice.`
    : `${G.mission.name} — the valley keeps this one. The camps wait for the next pilot.`,
    W / 2, y + 94, 15, "rgba(215,233,248,.94)", "center", 600);

  // Stars.
  const stars = G.stars || 0;
  for (let i = 0; i < 3; i++) {
    const sx = W / 2 + (i - 1) * 74, sy = y + 148;
    const pop = clamp((time - G.endedAt - i * 0.28) * 3.2, 0, 1);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(0.4 + pop * 0.6, 0.4 + pop * 0.6);
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5;
      const r = k % 2 ? 15 : 34;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = i < stars ? "#ffd166" : "rgba(255,255,255,.18)";
    ctx.fill();
    ctx.strokeStyle = i < stars ? "#ff9d2e" : "rgba(255,255,255,.35)";
    ctx.lineWidth = 2.4; ctx.stroke();
    ctx.restore();
  }

  const lines = G.breakdown || [];
  lines.forEach(([k, v], i) => {
    text(ctx, k, x + 64, y + 216 + i * 32, 16, "rgba(215,233,248,.94)", "left", 600);
    text(ctx, v, x + w - 64, y + 216 + i * 32, 16, "#fff", "right", 800);
  });
  const totalY = y + 216 + lines.length * 32 + 12;
  ctx.beginPath(); ctx.moveTo(x + 56, totalY - 24); ctx.lineTo(x + w - 56, totalY - 24);
  ctx.strokeStyle = "rgba(160,210,240,.45)"; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, "SCORE", x + 64, totalY + 8, 19, pal.hud, "left", 900);
  text(ctx, String(Math.round(p.score)), x + w - 64, totalY + 8, 26, "#fff", "right", 900);
  if (G.newBest) text(ctx, "★ NEW LOCAL BEST ★", W / 2, totalY + 40, 15, "#ffe9b0", "center", 900);

  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, won && G.mission.id < 2
    ? "ENTER — next mission      R — fly it again      Esc — mission select"
    : "ENTER / R — fly again      Esc — mission select",
    W / 2, y + h - 30, 15, "#fff", "center", 800);
  ctx.globalAlpha = 1;
}
