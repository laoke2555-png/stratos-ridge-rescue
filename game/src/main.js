// Stratos Ridge Rescue — game flow, input and scoring.
// Take off from the snow strip, ride thermals down the Kestrel Valley,
// parachute supply crates onto stranded camps, land on the frozen lake.

import { MISSIONS, buildCourse, valleyCentre, terrainHeight } from "./world.js";
import { newAircraft, stepAircraft, dropCrate, stepCrate, predictDrop, windAt, clamp } from "./physics.js";
import { drawScene } from "./render.js";
import { drawHud } from "./hud.js";
import { drawTitle, drawPause, drawDebrief } from "./screens.js";
import { CockpitAudio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const audio = new CockpitAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

const best = [0, 1, 2].map((i) => Number(localStorage.getItem(`stratos-best-${i}`) || 0));

const G = {
  mission: MISSIONS[0], course: null, p: null, crates: [],
  phase: "title", paused: false, nextPad: null, predicted: null,
  message: "", subMessage: "", messageUntil: 0, flash: 0,
  best, stars: 0, breakdown: [], endedAt: 0, newBest: false,
  cards: [], dropCooldown: 0, endTimer: 0,
};
const keys = new Set();
const mouse = { x: W / 2, y: H / 2, active: false, downAt: 0 };
let clock = 0;

function setMission(id, phase = "title") {
  G.mission = MISSIONS[id];
  G.course = buildCourse(G.mission);
  G.p = newAircraft(G.mission);
  G.p.x = valleyCentre(0);
  G.crates = [];
  G.phase = phase;
  G.paused = false;
  G.nextPad = G.course.pads[0];
  G.predicted = null;
  G.flash = 0;
  G.newBest = false;
  if (phase === "title") {
    // Scenic backdrop flight behind the title cards.
    G.p.x = valleyCentre(2500) - 240;
    G.p.z = 2500; G.p.y = 1180; G.p.speed = 42; G.p.roll = 0.22;
    G.p.onGround = false; G.p.throttle = 0.25;
    G.p.wind = windAt(G.mission, 0);
  }
}

function startMission(id) {
  setMission(id, "takeoff");
  audio.start();
  say("Kestrel Strip — you are cleared for takeoff",
    "Hold SHIFT for motor, pull ↑ past 55 kt", 4.2);
}

function say(message, sub = "", seconds = 2.6) {
  G.message = message;
  G.subMessage = sub;
  G.messageUntil = clock + seconds;
}

function refreshNextPad() {
  G.nextPad = G.course.pads.find((pad) => !pad.done) || null;
}

function tryDrop() {
  const p = G.p;
  if (G.phase !== "flight" || p.onGround || p.crates <= 0 || G.dropCooldown > 0) return;
  p.crates -= 1;
  G.crates.push(dropCrate(p));
  G.dropCooldown = 0.8;
  audio.event("drop");
  say("Crate away!", p.crates > 0 ? `${p.crates} crates left in the pod` : "Pod empty — make it count", 1.6);
}

function scoreCrate(crate) {
  const p = G.p;
  let nearest = null, nearestD = Infinity;
  for (const pad of G.course.pads) {
    const d = Math.hypot(crate.x - pad.x, crate.z - pad.z);
    if (d < nearestD) { nearestD = d; nearest = pad; }
  }
  crate.scored = false;
  if (nearest && !nearest.done && nearestD <= nearest.radius) {
    nearest.done = true;
    nearest.best = nearestD;
    crate.scored = true;
    p.delivered += 1;
    const accuracy = 1 - nearestD / nearest.radius;
    const points = Math.round(650 + accuracy * 650);
    p.score += points;
    audio.event("delivered");
    refreshNextPad();
    if (G.nextPad) {
      say(`✓ ${nearest.name} supplied! +${points}`,
        nearestD < nearest.radius * 0.35 ? "Dead centre — the camp is cheering" : `${Math.round(nearestD)} m from the flag`, 3);
    } else {
      say("✓ All camps supplied!", "Now bring her home — land on the frozen lake", 3.6);
    }
  } else if (nearest && nearestD <= nearest.radius * 2.1) {
    p.score += 120;
    audio.event("missed");
    say("So close — crate in the snow nearby", "The camp can reach it, but the pad still needs a direct drop", 2.8);
  } else {
    audio.event("missed");
    say("Crate lost in the valley", p.crates > 0 ? "Lead the pad less — or ride lower" : "No crates left", 2.8);
  }
  if (p.crates === 0 && G.crates.every((c) => c.landed) && G.nextPad) {
    say("Pod empty, camps still waiting", "Land on the lake to end the sortie", 3.4);
  }
}

function finishSortie(won, reason) {
  const p = G.p;
  if (G.phase === "debrief" || G.phase === "crashed") return;
  const dropPoints = Math.round(p.score);
  const timeBonus = won ? Math.max(0, Math.round(900 - p.time * 2.2)) : 0;
  const batteryBonus = won ? Math.round(p.battery * 4) : 0;
  const hullBonus = won ? Math.round(p.hull * 3) : 0;
  const landingBonus = won && p.touchdown
    ? { Silk: 600, Firm: 380, Heavy: 180, "Rough field": 60 }[p.touchdown.grade] || 0 : 0;
  p.score = dropPoints + timeBonus + batteryBonus + hullBonus + landingBonus;
  G.breakdown = [
    [`Crates delivered (${p.delivered}/${G.mission.drops})`, String(dropPoints)],
    ["Time bonus", String(timeBonus)],
    ["Battery remaining", String(batteryBonus)],
    ["Hull intact", String(hullBonus)],
    [`Landing${p.touchdown ? ` — ${p.touchdown.grade}` : ""}`, String(landingBonus)],
  ];
  const frac = p.score / (G.mission.drops * 1300 + 2400);
  G.stars = won ? (frac > 0.62 ? 3 : frac > 0.42 ? 2 : 1) : 0;
  G.phase = won ? "debrief" : "crashed";
  G.endedAt = clock;
  G.endReason = reason;
  if (p.score > G.best[G.mission.id]) {
    G.best[G.mission.id] = Math.round(p.score);
    G.newBest = true;
    localStorage.setItem(`stratos-best-${G.mission.id}`, String(Math.round(p.score)));
  }
  audio.event(won ? "win" : "crash");
}

function handleEvents(events) {
  const p = G.p;
  for (const e of events) {
    if (e === "liftoff") {
      if (G.phase === "takeoff") G.phase = "flight";
      audio.event("liftoff");
      say("Airborne!", "Follow the orange beacon to the first camp", 2.6);
    } else if (e === "touchdown") {
      audio.event("touchdown");
      if (!G.nextPad && p.touchdown.onIce) {
        say(`${p.touchdown.grade} touchdown`, "Roll out and brake with B", 3);
      } else if (G.nextPad) {
        say("Down — but camps still wait", "Motor up with SHIFT and take off again", 3);
      }
    } else if (e === "rough") {
      audio.event("touchdown");
      say("Rough field landing", "Hull took a knock — take off again if you can", 3);
    } else if (e === "crash" || e === "spire") {
      audio.event(e);
      G.flash = 1;
      say(e === "spire" ? "Rock spire strike!" : "Hard impact!", `Hull ${Math.round(p.hull)}%`, 2.4);
    } else if (e === "hail") {
      audio.event("hail");
    } else if (e === "destroyed") {
      G.endTimer = 1.4;
    } else if (e === "stopped") {
      if (!G.nextPad && p.touchdown && p.touchdown.onIce) finishSortie(true, "landed");
      else if (p.battery <= 0) finishSortie(false, "stranded");
      else if (p.crates === 0 && G.nextPad) finishSortie(false, "out of crates");
    }
  }
}

function readInput() {
  let bank = 0, pitch = 0;
  if (keys.has("arrowleft") || keys.has("a")) bank -= 1;
  if (keys.has("arrowright") || keys.has("d")) bank += 1;
  if (keys.has("arrowup") || keys.has("w")) pitch += 1;
  if (keys.has("arrowdown") || keys.has("s")) pitch -= 1;
  if (mouse.active && bank === 0 && pitch === 0 && G.phase !== "title") {
    bank = clamp((mouse.x - W / 2) / (W * 0.3), -1, 1);
    pitch = clamp((H * 0.46 - mouse.y) / (H * 0.3), -1, 1);
    if (Math.abs(bank) < 0.07) bank = 0;
    if (Math.abs(pitch) < 0.07) pitch = 0;
  }
  return {
    bank, pitch,
    motor: keys.has("shift") || keys.has("e"),
    brakes: keys.has("b") || keys.has("control"),
  };
}

function update(dt) {
  const p = G.p;
  G.flash = Math.max(0, G.flash - dt * 1.8);
  G.dropCooldown = Math.max(0, G.dropCooldown - dt);
  if (G.phase === "title") {
    p.z += p.speed * dt * 0.55;
    p.x = valleyCentre(p.z) - 240 + Math.sin(clock * 0.24) * 130;
    p.y = 1180 + Math.sin(clock * 0.4) * 36;
    p.roll = 0.22 + Math.sin(clock * 0.3) * 0.13;
    if (p.z > G.mission.length - 1600) p.z = 1800;
    return;
  }
  if (G.phase === "debrief" || G.phase === "crashed") return;

  const input = readInput();
  const events = stepAircraft(p, input, G.course, G.mission, dt);
  handleEvents(events);
  const wind = p.wind || windAt(G.mission, p.time);
  for (const crate of G.crates) {
    const was = crate.landed;
    stepCrate(crate, G.mission, wind, dt);
    if (!was && crate.landed) scoreCrate(crate);
  }
  G.predicted = !p.onGround && p.crates > 0 ? predictDrop(p, G.mission, wind) : null;
  audio.update(p, clock);

  if (G.endTimer > 0) {
    G.endTimer -= dt;
    if (G.endTimer <= 0) finishSortie(false, "destroyed");
  }
  // Rolled to a stop on the lake after a full delivery ends the sortie
  // even if the pilot never quite stops (long ice, gentle brakes).
  if (!G.nextPad && p.onGround && p.touchdown && p.touchdown.onIce && p.speed < 6) {
    finishSortie(true, "landed");
  }
}

// Deterministic poses for the entry screenshots — real renders of the game.
function applyShot(name) {
  if (name === "title") { setMission(0, "title"); clock = 6.4; return; }
  if (name === "night") {
    setMission(2, "flight");
    const pad = G.course.pads[2];
    G.course.pads[0].done = true; G.course.pads[1].done = true;
    G.p.delivered = 2; G.p.crates = 4; G.p.score = 2480;
    refreshNextPad();
    G.p.x = pad.x - 260; G.p.z = pad.z - 1500;
    G.p.y = pad.y + 520; G.p.speed = 41; G.p.roll = -0.3; G.p.pitch = 0.05;
    G.p.onGround = false; G.p.battery = 46; G.p.hull = 88; G.p.time = 196;
    G.p.wind = windAt(G.mission, 40);
    G.predicted = predictDrop(G.p, G.mission, G.p.wind);
    clock = 11.2;
    return;
  }
  if (name === "landing") {
    setMission(0, "flight");
    for (const pad of G.course.pads) pad.done = true;
    G.p.delivered = 3; G.p.crates = 1; G.p.score = 3560;
    refreshNextPad();
    G.p.x = G.course.lake.x - 40; G.p.z = G.course.lake.z - 980;
    G.p.y = 428 + 118; G.p.speed = 31; G.p.roll = 0.06; G.p.pitch = -0.1;
    G.p.vy = -2.4; G.p.brakes = true; G.p.onGround = false;
    G.p.battery = 38; G.p.hull = 94; G.p.time = 254;
    G.p.wind = windAt(G.mission, 30);
    say("All camps supplied!", "Final approach — slow, flat, gentle", 99);
    clock = 8.8;
    return;
  }
  // Default flight shot: banking toward pad 1 with a crate under canopy.
  setMission(0, "flight");
  const pad = G.course.pads[0];
  G.p.x = pad.x - 380; G.p.z = pad.z - 1280;
  G.p.y = pad.y + 470; G.p.speed = 44; G.p.roll = 0.34; G.p.pitch = 0.03;
  G.p.heading = 0.14; G.p.onGround = false; G.p.throttle = 0.3;
  G.p.battery = 76; G.p.hull = 100; G.p.time = 74; G.p.score = 0;
  G.p.wind = windAt(G.mission, 20);
  const crate = dropCrate(G.p);
  crate.x = pad.x + 330; crate.z = pad.z - 680; crate.y = pad.y + 360; crate.age = 3;
  G.crates = [crate];
  G.p.crates = 4;
  G.predicted = predictDrop(G.p, G.mission, G.p.wind);
  say("Crate away!", "Lead the pad — watch the sight drift", 99);
  clock = 5.6;
}

setMission(0, "title");
if (shotMode) applyShot(shotMode);

window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) e.preventDefault();
  keys.add(key === " " ? "space" : key);
  if (e.repeat) return;
  if (G.phase === "title") {
    if (key === "1" || key === "2" || key === "3") setMission(Number(key) - 1, "title");
    else if (key === "enter") startMission(G.mission.id);
    return;
  }
  if (key === "p") G.paused = !G.paused;
  else if (key === "m") { audio.start(); say(audio.toggleMute() ? "Sound off" : "Sound on", "", 1.2); }
  else if (key === "r") startMission(G.mission.id);
  else if (key === "escape") setMission(G.mission.id, "title");
  else if (key === " " || key === "space") tryDrop();
  else if (key === "enter" && (G.phase === "debrief" || G.phase === "crashed")) {
    startMission(G.phase === "debrief" && G.mission.id < 2 ? G.mission.id + 1 : G.mission.id);
  }
});
window.addEventListener("keyup", (e) => {
  const key = e.key.toLowerCase();
  keys.delete(key === " " ? "space" : key);
});
canvas.addEventListener("mousemove", (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
  if (G.phase === "title") {
    const card = G.cards.find((c) => mouse.x > c.x && mouse.x < c.x + c.w && mouse.y > c.y && mouse.y < c.y + c.h);
    if (card && card.mission !== G.mission.id) setMission(card.mission, "title");
  }
});
canvas.addEventListener("mousedown", (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (G.phase === "title") {
    const card = G.cards.find((c) => mouse.x > c.x && mouse.x < c.x + c.w && mouse.y > c.y && mouse.y < c.y + c.h);
    if (card) startMission(card.mission);
    return;
  }
  if (G.phase === "debrief" || G.phase === "crashed") {
    startMission(G.phase === "debrief" && G.mission.id < 2 ? G.mission.id + 1 : G.mission.id);
    return;
  }
  if (!G.paused) tryDrop();
});
canvas.addEventListener("touchstart", (e) => {
  const t = e.touches[0];
  mouse.x = t.clientX; mouse.y = t.clientY; mouse.active = true;
}, { passive: true });
canvas.addEventListener("touchmove", (e) => {
  const t = e.touches[0];
  mouse.x = t.clientX; mouse.y = t.clientY;
}, { passive: true });

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shotMode) {
    clock += dt;
    if (!G.paused) update(dt);
  }
  drawScene(ctx, G, W, H, clock);
  if (G.phase === "title") {
    G.cards = drawTitle(ctx, G, W, H, clock, mouse);
  } else {
    drawHud(ctx, G, W, H, clock);
    if (G.paused) drawPause(ctx, W, H);
    if (G.phase === "debrief" || G.phase === "crashed") drawDebrief(ctx, G, W, H, clock);
  }
}
requestAnimationFrame(frame);
