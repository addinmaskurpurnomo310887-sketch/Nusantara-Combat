import { ArenaId } from '../types/game';

export type TerrainSurfaceType = 'asphalt' | 'dirt' | 'rocky' | 'mud_stream' | 'grass_slope';

export interface TerrainSegment {
  ax: number;
  az: number;
  ay: number;
  bx: number;
  bz: number;
  by: number;
  halfWidth: number;
  blendWidth: number;
  surface: 'asphalt' | 'dirt' | 'rocky';
}

export interface SurfaceProfile {
  surface: TerrainSurfaceType;
  speedMult: number;
  accelMult: number;
  gripMult: number;
  bumpAmplitude: number;
}

export const LAWU_PARKING_CENTER = { x: -50, z: -56, y: 10.2, radius: 18, blend: 12 };
export const LAWU_BRIDGE_SPAN = { x: 12, z: 18, deckWidth: 14, spanLength: 32, deckHeight: 6.2 };

// Main winding asphalt mountain road (Jalan Pegunungan Berkelok)
// Skips the bridge gap (12, 34) -> (12, 2) so the gorge drops cleanly underneath the bridge deck.
export const LAWU_MAIN_ROAD_WAYPOINTS: Array<{ x: number; z: number; y: number }> = [
  { x: -72, z: 92, y: 1.2 },
  { x: -94, z: 52, y: 3.8 }, // Tikungan Tajam 1 (SW)
  { x: -34, z: 48, y: 5.4 },
  { x: 12, z: 34, y: 6.2 },  // South bridge approach
];

export const LAWU_MAIN_ROAD_NORTH_WAYPOINTS: Array<{ x: number; z: number; y: number }> = [
  { x: 12, z: 2, y: 6.2 },   // North bridge exit
  { x: 68, z: -6, y: 9.2 },  // Tikungan Tajam 2 (East Switchback)
  { x: 84, z: -46, y: 12.2 }, // Jalur Sempit Tebing Timur
  { x: 20, z: -86, y: 14.8 }, // Puncak Utara Lawu
  { x: -50, z: -56, y: 10.2 }, // Area Parkir Wisata Cemoro
  { x: -86, z: -10, y: 6.6 }, // Turunan Hutan Pinus Barat
  { x: -94, z: 52, y: 3.8 }, // Rejoins Tikungan Tajam 1
];

// Alternative dirt & rocky off-road mountain shortcuts
export const LAWU_ROCKY_SHORTCUT_WAYPOINTS: Array<{ x: number; z: number; y: number }> = [
  { x: -86, z: -10, y: 6.6 },
  { x: -64, z: 6, y: 2.8 },
  { x: -54, z: 18, y: -0.4 }, // Rocky river ford crossing
  { x: -44, z: 34, y: 3.4 },
  { x: -34, z: 48, y: 5.4 },
];

export const LAWU_PLANTATION_TRAIL_WAYPOINTS: Array<{ x: number; z: number; y: number }> = [
  { x: 12, z: 2, y: 6.2 },
  { x: 28, z: -38, y: 10.6 },
  { x: 20, z: -86, y: 14.8 },
];

export const LAWU_VALLEY_BYPASS_WAYPOINTS: Array<{ x: number; z: number; y: number }> = [
  { x: -72, z: 92, y: 1.2 },
  { x: 18, z: 86, y: 1.6 },
  { x: 78, z: 52, y: 4.6 },
  { x: 68, z: -6, y: 9.2 },
];

function buildSegmentsFromChain(
  pts: Array<{ x: number; z: number; y: number }>,
  halfWidth: number,
  blendWidth: number,
  surface: 'asphalt' | 'dirt' | 'rocky'
): TerrainSegment[] {
  const out: TerrainSegment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    out.push({
      ax: pts[i].x,
      az: pts[i].z,
      ay: pts[i].y,
      bx: pts[i + 1].x,
      bz: pts[i + 1].z,
      by: pts[i + 1].y,
      halfWidth,
      blendWidth,
      surface,
    });
  }
  return out;
}

export const LAWU_ALL_SEGMENTS: TerrainSegment[] = [
  ...buildSegmentsFromChain(LAWU_MAIN_ROAD_WAYPOINTS, 6.4, 10.5, 'asphalt'),
  ...buildSegmentsFromChain(LAWU_MAIN_ROAD_NORTH_WAYPOINTS, 6.4, 10.5, 'asphalt'),
  ...buildSegmentsFromChain(LAWU_ROCKY_SHORTCUT_WAYPOINTS, 4.6, 8.5, 'rocky'),
  ...buildSegmentsFromChain(LAWU_PLANTATION_TRAIL_WAYPOINTS, 4.6, 8.5, 'dirt'),
  ...buildSegmentsFromChain(LAWU_VALLEY_BYPASS_WAYPOINTS, 5.0, 9.0, 'dirt'),
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function distToSegmentWithHeight(
  px: number,
  pz: number,
  seg: TerrainSegment
): { dist: number; height: number } {
  const vx = seg.bx - seg.ax;
  const vz = seg.bz - seg.az;
  const lenSq = vx * vx + vz * vz;
  const t =
    lenSq > 0.0001
      ? clamp(((px - seg.ax) * vx + (pz - seg.az) * vz) / lenSq, 0, 1)
      : 0;
  const projX = seg.ax + vx * t;
  const projZ = seg.az + vz * t;
  return {
    dist: Math.hypot(px - projX, pz - projZ),
    height: seg.ay + (seg.by - seg.ay) * t,
  };
}

function baseLawuMountainHeight(x: number, z: number): number {
  // General highland rise from South foothill (+z) toward North summit (-z)
  const northProgress = clamp((-z + 100) / 200, 0, 1);
  const baseSlope = northProgress * 12.8;

  // Natural mountain ridges & undulations
  const ridgeWave =
    Math.sin(x * 0.036) * Math.cos(z * 0.034) * 1.85 +
    Math.cos((x - z) * 0.022) * 1.15;

  // East-West mountain gorge stream cut around z = 18
  const gorgeWidth = 105;
  const gorgeMask = Math.exp(-((z - 18) * (z - 18)) / gorgeWidth);
  const gorgeDip = -7.4 * gorgeMask;

  // Outer perimeter mountain steepening past arena radius (~124m)
  const r = Math.hypot(x, z);
  const rimRise = r > 124 ? Math.min(26, (r - 124) * 0.36) : 0;

  // Narrow cliff ridges flanking the NE narrow pass around (84, -46)
  const cliffOut = Math.exp(-((x - 103) ** 2 + (z + 46) ** 2) / 210) * 6.5;
  const cliffIn = Math.exp(-((x - 66) ** 2 + (z + 44) ** 2) / 140) * 4.5;

  return 0.6 + baseSlope + ridgeWave + gorgeDip + rimRise + cliffOut + cliffIn;
}

export function getLawuTerrainHeight(x: number, z: number): number {
  const base = baseLawuMountainHeight(x, z);

  let maxWeight = 0;
  let weightSum = 0;
  let weightedHeight = 0;

  // Tourist Parking Overlook Plateau
  const dPark = Math.hypot(x - LAWU_PARKING_CENTER.x, z - LAWU_PARKING_CENTER.z);
  if (dPark < LAWU_PARKING_CENTER.radius + LAWU_PARKING_CENTER.blend) {
    const t =
      (dPark - LAWU_PARKING_CENTER.radius) / Math.max(0.01, LAWU_PARKING_CENTER.blend);
    const w = 1 - smoothstep01(t);
    if (w > 0.001) {
      maxWeight = Math.max(maxWeight, w);
      weightSum += w;
      weightedHeight += w * LAWU_PARKING_CENTER.y;
    }
  }

  // Winding asphalt roads + off-road dirt/rocky shortcuts
  for (let i = 0; i < LAWU_ALL_SEGMENTS.length; i++) {
    const seg = LAWU_ALL_SEGMENTS[i];
    const { dist, height } = distToSegmentWithHeight(x, z, seg);
    const totalW = seg.halfWidth + seg.blendWidth;
    if (dist >= totalW) continue;
    const t = (dist - seg.halfWidth) / Math.max(0.01, seg.blendWidth);
    const w = 1 - smoothstep01(t);
    if (w > 0.001) {
      // Slightly prioritize paved asphalt over adjoining dirt/rock blends
      const prio = seg.surface === 'asphalt' ? w * 1.45 : w;
      maxWeight = Math.max(maxWeight, w);
      weightSum += prio;
      weightedHeight += prio * height;
    }
  }

  if (weightSum <= 0.0001) return base;
  const targetPathH = weightedHeight / weightSum;
  return base + (targetPathH - base) * maxWeight;
}

export function getLawuSurfaceType(x: number, z: number, y: number): TerrainSurfaceType {
  // On the steel mountain bridge deck
  if (
    y >= LAWU_BRIDGE_SPAN.deckHeight - 1.4 &&
    Math.abs(x - LAWU_BRIDGE_SPAN.x) < LAWU_BRIDGE_SPAN.deckWidth * 0.54 &&
    Math.abs(z - LAWU_BRIDGE_SPAN.z) < LAWU_BRIDGE_SPAN.spanLength * 0.52
  ) {
    return 'asphalt';
  }

  // Inside Tourist Parking Plateau
  if (
    Math.hypot(x - LAWU_PARKING_CENTER.x, z - LAWU_PARKING_CENTER.z) <=
    LAWU_PARKING_CENTER.radius + 1.0
  ) {
    return 'asphalt';
  }

  // Shallow rocky stream bed in gorge
  if (y < 0.2 && Math.abs(z - 18) < 11) {
    return 'mud_stream';
  }

  let bestSurface: TerrainSurfaceType = 'grass_slope';
  let bestPriority = 0;

  for (let i = 0; i < LAWU_ALL_SEGMENTS.length; i++) {
    const seg = LAWU_ALL_SEGMENTS[i];
    const { dist } = distToSegmentWithHeight(x, z, seg);
    if (dist <= seg.halfWidth + 0.6) {
      const prio = seg.surface === 'asphalt' ? 3 : seg.surface === 'rocky' ? 2 : 1;
      if (prio > bestPriority) {
        bestPriority = prio;
        bestSurface = seg.surface;
      }
    }
  }

  // Rocky boulder patch on SE valley turn
  if (bestSurface === 'dirt' && Math.hypot(x - 62, z - 60) < 14) {
    return 'rocky';
  }

  return bestSurface;
}

const SURFACE_PROFILES: Record<TerrainSurfaceType, SurfaceProfile> = {
  asphalt: {
    surface: 'asphalt',
    speedMult: 1.0,
    accelMult: 1.0,
    gripMult: 1.0,
    bumpAmplitude: 0,
  },
  dirt: {
    surface: 'dirt',
    speedMult: 0.9,
    accelMult: 0.9,
    gripMult: 0.96,
    bumpAmplitude: 0.04,
  },
  rocky: {
    surface: 'rocky',
    speedMult: 0.77,
    accelMult: 0.8,
    gripMult: 0.93,
    bumpAmplitude: 0.11,
  },
  mud_stream: {
    surface: 'mud_stream',
    speedMult: 0.66,
    accelMult: 0.72,
    gripMult: 0.9,
    bumpAmplitude: 0.08,
  },
  grass_slope: {
    surface: 'grass_slope',
    speedMult: 0.84,
    accelMult: 0.85,
    gripMult: 0.95,
    bumpAmplitude: 0.05,
  },
};

export function arenaHasTerrain(arenaId: ArenaId): boolean {
  return arenaId === 'pegunungan_lawu';
}

export function getArenaTerrainHeight(arenaId: ArenaId, x: number, z: number): number {
  if (arenaId === 'pegunungan_lawu') {
    return getLawuTerrainHeight(x, z);
  }
  return 0;
}

export function getArenaSurfaceProfile(
  arenaId: ArenaId,
  x: number,
  z: number,
  y: number
): SurfaceProfile {
  if (arenaId === 'pegunungan_lawu') {
    return SURFACE_PROFILES[getLawuSurfaceType(x, z, y)];
  }
  return SURFACE_PROFILES.asphalt;
}

/**
 * Forward terrain grade along heading (positive = uphill climb, negative = downhill descent).
 */
export function getArenaForwardSlope(
  arenaId: ArenaId,
  x: number,
  z: number,
  rotY: number
): number {
  if (arenaId !== 'pegunungan_lawu') return 0;
  const step = 1.8;
  const fx = Math.sin(rotY) * step;
  const fz = Math.cos(rotY) * step;
  const hAhead = getLawuTerrainHeight(x + fx, z + fz);
  const hBehind = getLawuTerrainHeight(x - fx, z - fz);
  return (hAhead - hBehind) / (step * 2);
}
