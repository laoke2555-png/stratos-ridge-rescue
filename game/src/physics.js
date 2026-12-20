// Flight model: an electric rescue glider that trades altitude for speed.
// Pitch sets the energy exchange, thermals give altitude back, the motor is
// a limited battery reserve — so every sortie is a budgeting decision.

import { terrainHeight, isIce } from "./world.js";

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function newAircraft(mission) {
  return {
    x: 0, z: -420, y: 436, heading: 0, pitch: 0, roll: 0,
    speed: 0, vy: 0, throttle: 0, battery: mission.battery,
    hull: 100, onGround: true, gearDown: true, brakes: false,
    crates: mission.drops + 2, delivered: 0, score: 0,
    time: 0, lift: 0, turbulence: 0, stalled: false, touchdown: null,
  };
}

// Wind blows across the valley with gusts; direction fixed per mission.
export function windAt(mission, t) {
  const gust = Math.sin(t * 0.55) * mission.gust + Math.sin(t * 1.7 + 2) * mission.gust * 0.4;
  const speed = Math.max(0, mission.wind + gust);
  const dir = 1.15 + mission.id * 0.35; // roughly from the south-west, across course
  return { x: Math.sin(dir) * speed, z: Math.cos(dir) * speed, speed, dir };
}

// Advance the aircraft one step. Returns event strings for sound and messages.
export function stepAircraft(p, input, course, mission, dt) {
  const events = [];
  p.time += dt;
  const wind = windAt(mission, p.time);
  p.wind = wind;

  // Controls ease toward their targets so the glider feels heavy, not twitchy.
  const targetRoll = clamp(input.bank, -1, 1) * 0.92;
  p.roll = lerp(p.roll, targetRoll, 1 - Math.exp(-dt * 3.2));
  const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
  p.pitch = lerp(p.pitch, targetPitch, 1 - Math.exp(-dt * 2.4));
  p.brakes = !!input.brakes;

  if (input.motor && p.battery > 0) {
    p.throttle = clamp(p.throttle + dt * 0.85, 0, 1);
    p.battery = Math.max(0, p.battery - dt * (p.onGround ? 0.35 : 0.46));
  } else {
    p.throttle = clamp(p.throttle - dt * 1.4, 0, 1);
  }

  const ground = terrainHeight(p.x, p.z, mission.length);

  if (p.onGround) {
    // Ground roll: motor pushes, brakes bite, rotation needs flying speed.
    const accel = p.throttle * 7.5 - p.speed * 0.028 - (p.brakes ? 6.5 : 0);
    p.speed = Math.max(0, p.speed + accel * dt);
    p.heading += p.roll * dt * clamp(p.speed / 30, 0, 1) * 0.35;
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    p.y = terrainHeight(p.x, p.z, mission.length) + 4;
    p.vy = 0;
    if (p.speed > 27 && p.pitch > 0.1) {
      p.onGround = false;
      p.vy = 2.2;
      events.push("liftoff");
    }
    if (p.touchdown && p.speed < 2.5) events.push("stopped");
    return events;
  }

  // Airborne energy model.
  const stallSpeed = 19;
  p.stalled = p.speed < stallSpeed;
  const diveGain = -Math.sin(p.pitch) * 17;      // nose down buys speed
  const drag = (p.speed - 36) * 0.12 + Math.max(0, p.speed - 48) * 0.38 + (p.brakes ? 7.5 : 0) + Math.abs(p.roll) * 2.6;
  const thrust = p.throttle * 11;
  p.speed = clamp(p.speed + (diveGain - drag + thrust) * dt, 8, 86);

  // Sink grows when slow, banked hard, or braking; thermals cancel it.
  let sink = 0.72 + Math.pow(Math.max(0, 30 - p.speed) / 12, 2) * 2.4
    + Math.abs(p.roll) * 1.5 + (p.brakes ? 2.6 : 0);
  if (p.stalled) sink += 4.2;
  p.lift = 0;
  for (const th of course.thermals) {
    const d = Math.hypot(p.x - th.x, p.z - th.z);
    if (d < th.radius) {
      const core = 1 - d / th.radius;
      p.lift = Math.max(p.lift, th.strength * core * core + th.strength * 0.35 * core);
    }
  }
  p.turbulence = 0;
  for (const s of course.storms) {
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (d < s.radius) p.turbulence = Math.max(p.turbulence, 1 - d / s.radius);
  }
  const bump = p.turbulence > 0
    ? Math.sin(p.time * 9.1) * 3.4 * p.turbulence + Math.sin(p.time * 23.7) * 1.6 * p.turbulence
    : Math.sin(p.time * 2.3) * 0.22;
  p.vy = Math.sin(p.pitch) * Math.min(p.speed, 46) * 0.52 - sink + p.lift + bump
    + p.throttle * 2.6;
  if (p.stalled) p.pitch = lerp(p.pitch, -0.34, dt * 1.6);

  const turnRate = (9.81 * Math.tan(clamp(p.roll, -1.05, 1.05))) / Math.max(16, p.speed);
  p.heading += turnRate * dt;
  const drift = 0.55; // a glider weathervanes: wind pushes, but not fully
  p.x += (Math.sin(p.heading) * p.speed + wind.x * drift) * dt;
  p.z += (Math.cos(p.heading) * p.speed + wind.z * drift) * dt;
  p.y += p.vy * dt;
  if (p.turbulence > 0.25 && Math.random() < dt * 0.7) {
    p.hull = Math.max(0, p.hull - 1.5);
    events.push("hail");
  }

  // Rock spires are solid.
  for (const s of course.spires) {
    if (Math.hypot(p.x - s.x, p.z - s.z) < 46 && p.y < s.base + s.height) {
      p.hull = Math.max(0, p.hull - 34);
      p.x += (p.x - s.x) * 1.4; p.z += (p.z - s.z) * 1.4;
      p.speed *= 0.62;
      events.push("spire");
    }
  }

  // Touchdown judgement: gentle + flat + slow on ice or strip is a landing.
  if (p.y <= ground + 4) {
    const onIce = isIce(p.x, p.z, mission.length);
    const gentle = p.vy > -4.6 && Math.abs(p.roll) < 0.3 && p.speed < 52;
    if (gentle && (onIce || Math.abs(p.z) < 1300)) {
      p.onGround = true;
      p.y = ground + 4;
      p.touchdown = {
        sink: p.vy, speed: p.speed, onIce,
        grade: p.vy > -1.6 && p.speed < 38 ? "Silk" : p.vy > -3 ? "Firm" : "Heavy",
      };
      events.push("touchdown");
    } else if (gentle && p.speed < 34) {
      p.onGround = true;
      p.y = ground + 4;
      p.hull = Math.max(0, p.hull - 12);
      p.touchdown = { sink: p.vy, speed: p.speed, onIce: false, grade: "Rough field" };
      events.push("rough");
    } else {
      p.hull = Math.max(0, p.hull - (p.vy < -11 ? 100 : 30));
      p.y = ground + 5;
      p.vy = Math.abs(p.vy) * 0.22;
      p.speed *= 0.55;
      events.push("crash");
      if (p.hull <= 0) events.push("destroyed");
    }
  }
  if (p.y > 3200) { p.y = 3200; p.vy = Math.min(p.vy, 0); }
  return events;
}

// A dropped crate: inherits the glider's motion, parachute slows the fall,
// wind takes over as it descends — lead the pad, don't aim at it.
export function dropCrate(p) {
  return {
    x: p.x, z: p.z, y: p.y - 6,
    vx: Math.sin(p.heading) * p.speed, vz: Math.cos(p.heading) * p.speed,
    vy: p.vy - 2, age: 0, landed: false, scored: null,
  };
}

export function stepCrate(c, mission, wind, dt) {
  if (c.landed) return;
  c.age += dt;
  const chute = clamp(c.age / 1.1, 0, 1);
  c.vy = lerp(c.vy, -6.2, dt * (0.6 + chute * 2.2));
  c.vx = lerp(c.vx, wind.x * 0.92, dt * (0.25 + chute * 0.85));
  c.vz = lerp(c.vz, wind.z * 0.92, dt * (0.25 + chute * 0.85));
  c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
  const ground = terrainHeight(c.x, c.z, mission.length);
  if (c.y <= ground + 2) { c.y = ground + 2; c.landed = true; }
}

// Where a crate released now would land — drives the drop sight on the ground.
export function predictDrop(p, mission, wind) {
  const c = dropCrate(p);
  for (let i = 0; i < 900 && !c.landed; i++) stepCrate(c, mission, wind, 0.12);
  return c;
}
