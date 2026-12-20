// Stratos Ridge Rescue — the alpine valley: terrain, course furniture and palettes.
// World axes: x = metres east, z = metres north, y = altitude in metres.
// Heading 0 faces north (+z) and grows clockwise, like a compass.

export const MISSIONS = [
  {
    id: 0, name: "Dawn Lift", sub: "First light over the Kestrel Valley",
    drops: 3, length: 8200, wind: 2.2, gust: 0.6, battery: 100, storm: 0,
    ring: 95, palette: "dawn",
    brief: "Three stranded hiker camps need supply crates. Ride the morning thermals, drop on the orange pads, then put her down on the frozen lake.",
  },
  {
    id: 1, name: "Crosswind Canyon", sub: "A front is pushing through the pass",
    drops: 4, length: 9800, wind: 6.5, gust: 3.4, battery: 82, storm: 1,
    ring: 80, palette: "storm",
    brief: "Four camps, a building crosswind and one storm cell parked over the canyon. Watch the drop sight drift and keep battery in reserve.",
  },
  {
    id: 2, name: "Aurora Night Rescue", sub: "Headlamps in the snow, aurora overhead",
    drops: 5, length: 11200, wind: 8.5, gust: 4.6, battery: 68, storm: 2,
    ring: 68, palette: "night",
    brief: "Five night drops by beacon light. Thermals are scarce, the wind is honest, and the lake runway is lit by flares. Fly the variometer.",
  },
];

export const PALETTES = {
  dawn: {
    skyTop: "#2b4a7a", skyMid: "#7fa8c9", skyLow: "#f6c48b", fog: "#e8c39a",
    sun: "#ffd9a0", farPeak: "#5d7ea6", nearPeak: "#44638c",
    snow: "#f4f7fb", rock: "#68727f", forest: "#1e4d43", meadow: "#7fa071",
    valley: "#b9cdb4", ice: "#bfe0ea", river: "#4d8fb5", cloud: "rgba(255,244,230,.85)",
    hud: "#ffb454", ink: "#0d1b2a",
  },
  storm: {
    skyTop: "#24384a", skyMid: "#54707f", skyLow: "#a8b8ae", fog: "#9db3a8",
    sun: "#e8e4cf", farPeak: "#42586b", nearPeak: "#31465a",
    snow: "#e9eef2", rock: "#4c5763", forest: "#173f38", meadow: "#66805c",
    valley: "#a9bfae", ice: "#a9cdd8", river: "#3f7d9e", cloud: "rgba(70,88,102,.9)",
    hud: "#ffc46b", ink: "#0a1826",
  },
  night: {
    skyTop: "#050b24", skyMid: "#12264d", skyLow: "#274b6e", fog: "#1d3a5c",
    sun: "#eef3ff", farPeak: "#1a2f52", nearPeak: "#122440",
    snow: "#c9d8ee", rock: "#33415c", forest: "#0f2f33", meadow: "#33523f",
    valley: "#7e97b4", ice: "#8fb8d4", river: "#2c5f8a", cloud: "rgba(30,48,80,.85)",
    hud: "#7ef0c9", ink: "#04101f",
  },
};

// Deterministic hash noise so every pilot flies the same valley.
export function hash2(a, b) {
  let n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function valleyCentre(z) {
  return 620 * Math.sin(z * 0.00032) + 260 * Math.sin(z * 0.00011 + 1.7);
}

function smoothstep(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// The frozen lake sits at the far end of every course; the snow strip at z=0.
export function lakeCentre(length) {
  return { x: valleyCentre(length), z: length, rx: 950, rz: 1500 };
}

export function terrainHeight(x, z, length = 9800) {
  const centre = valleyCentre(z);
  const d = Math.abs(x - centre);
  const floor = 430 + 26 * Math.sin(z * 0.0011) + 14 * Math.sin(z * 0.0037 + x * 0.001);
  const wall = smoothstep(520, 2900, d);
  const crags =
    620 * Math.pow(Math.abs(Math.sin(x * 0.00085 + z * 0.00042)), 1.6) +
    430 * Math.abs(Math.sin(z * 0.00135 - x * 0.00031 + 2.1)) +
    190 * Math.sin(x * 0.0041) * Math.sin(z * 0.0033);
  let h = floor + wall * (760 + crags) + smoothstep(2400, 5200, d) * 900;

  // Flatten the departure snow strip.
  const strip = smoothstep(1500, 500, Math.abs(z)) * smoothstep(620, 240, d);
  h = h * (1 - strip) + 432 * strip;

  // Flatten the frozen lake.
  const lake = lakeCentre(length);
  const e = Math.hypot((x - lake.x) / lake.rx, (z - lake.z) / lake.rz);
  const ice = smoothstep(1.25, 0.82, e);
  h = h * (1 - ice) + 428 * ice;
  return h;
}

export function isIce(x, z, length) {
  const lake = lakeCentre(length);
  return Math.hypot((x - lake.x) / lake.rx, (z - lake.z) / lake.rz) < 0.92;
}

// Build one mission's furniture: rescue pads, thermals, storm cells, spires, cabins.
export function buildCourse(mission) {
  const pads = [];
  for (let i = 0; i < mission.drops; i++) {
    const z = 1700 + (mission.length - 3400) * ((i + 0.55) / mission.drops);
    const side = i % 2 === 0 ? 1 : -1;
    const x = valleyCentre(z) + side * (300 + 240 * hash2(i * 7 + mission.id, 3));
    pads.push({
      id: i, x, z, y: terrainHeight(x, z, mission.length),
      radius: mission.ring, done: false, best: null,
      name: ["Hiker camp", "Weather hut", "Climber bivouac", "Ranger post", "Ski patrol"][i % 5],
    });
  }
  const thermals = [];
  const thermalCount = mission.id === 2 ? 4 : 6;
  for (let i = 0; i < thermalCount; i++) {
    const z = 900 + (mission.length - 1800) * ((i + 0.5) / thermalCount);
    const x = valleyCentre(z) + (hash2(i, mission.id * 13 + 5) - 0.5) * 900;
    thermals.push({ x, z, radius: 390, strength: 5.4 - mission.id * 0.7, phase: hash2(i, 9) * 6.28 });
  }
  const storms = [];
  for (let i = 0; i < mission.storm; i++) {
    const z = mission.length * (0.42 + 0.3 * i);
    storms.push({ x: valleyCentre(z) + (i ? -420 : 380), z, radius: 780, phase: i * 2.4 });
  }
  const spires = [];
  for (let i = 0; i < 14; i++) {
    const z = 1200 + hash2(i, 21) * (mission.length - 2200);
    const side = hash2(i, 22) > 0.5 ? 1 : -1;
    const x = valleyCentre(z) + side * (620 + hash2(i, 23) * 700);
    spires.push({ x, z, base: terrainHeight(x, z, mission.length), height: 260 + hash2(i, 24) * 320, lean: hash2(i, 25) - 0.5 });
  }
  const cabins = pads.map((p, i) => ({
    x: p.x + 90 + hash2(i, 31) * 60, z: p.z - 70, y: 0, rot: hash2(i, 32) * 0.8 - 0.4,
  }));
  for (const c of cabins) c.y = terrainHeight(c.x, c.z, mission.length);
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    const z = hash2(i, 41) * (mission.length + 3000) - 800;
    clouds.push({
      x: valleyCentre(z) + (hash2(i, 42) - 0.5) * 5200, z,
      y: 1750 + hash2(i, 43) * 750, scale: 260 + hash2(i, 44) * 420,
    });
  }
  return { pads, thermals, storms, spires, cabins, clouds, lake: lakeCentre(mission.length) };
}

// Pine trees live on a jittered world lattice; render asks for the ones nearby.
export function treesNear(px, pz, length) {
  const out = [];
  const cell = 170;
  const gx = Math.round(px / cell), gz = Math.round(pz / cell);
  for (let i = gx - 15; i <= gx + 15; i++) {
    for (let j = gz - 4; j <= gz + 26; j++) {
      const r = hash2(i, j);
      if (r > 0.42) continue;
      const x = i * cell + (hash2(j, i) - 0.5) * 110;
      const z = j * cell + (hash2(i * 3, j) - 0.5) * 110;
      const d = Math.abs(x - valleyCentre(z));
      if (d < 330 || d > 2100) continue;
      if (isIce(x, z, length)) continue;
      const y = terrainHeight(x, z, length);
      if (y > 1250) continue;
      out.push({ x, z, y, h: 26 + r * 46 });
    }
  }
  return out;
}
