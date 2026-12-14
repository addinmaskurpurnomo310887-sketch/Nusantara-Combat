import { ArenaObstacle, ArenaSpec } from '../../types/game';
import { arenaHasTerrain, getArenaTerrainHeight } from '../../data/mountainTerrain';

/**
 * Exact 3D slab test between segment P0 -> P1 and an obstacle's rotated bounding box
 * spanning [obsBaseY, obsBaseY + obs.height]. Zero heap allocations.
 */
function segmentIntersectsObstacleOBB(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  obs: ArenaObstacle,
  obsBaseY: number
): boolean {
  const rot = obs.rotationY || 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);

  const dax = ax - obs.x;
  const daz = az - obs.z;
  const dbx = bx - obs.x;
  const dbz = bz - obs.z;

  // Transform segment endpoints into obstacle-local space
  const lx0 = dax * cos - daz * sin;
  const lz0 = dax * sin + daz * cos;
  const ly0 = ay;

  const lx1 = dbx * cos - dbz * sin;
  const lz1 = dbx * sin + dbz * cos;
  const ly1 = by;

  const hw = obs.width * 0.48;
  const hd = obs.depth * 0.48;
  const minY = obsBaseY - 0.35;
  const maxY = obsBaseY + obs.height;

  let tMin = 0;
  let tMax = 1;

  // X slab
  const dx = lx1 - lx0;
  if (Math.abs(dx) < 1e-6) {
    if (lx0 < -hw || lx0 > hw) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (-hw - lx0) * inv;
    let t2 = (hw - lx0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Y slab
  const dy = ly1 - ly0;
  if (Math.abs(dy) < 1e-6) {
    if (ly0 < minY || ly0 > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - ly0) * inv;
    let t2 = (maxY - ly0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Z slab
  const dz = lz1 - lz0;
  if (Math.abs(dz) < 1e-6) {
    if (lz0 < -hd || lz0 > hd) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (-hd - lz0) * inv;
    let t2 = (hd - lz0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  return tMin <= tMax && tMax > 0.02 && tMin < 0.98;
}

/**
 * Returns true if any intact building, container, tree, hill, wall, rock,
 * or mountain terrain blocks the 3D segment from A to B.
 */
export function hasCoverBetween(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  arena: ArenaSpec,
  destroyedIds?: Set<string>
): boolean {
  // Check mountain ridge / terrain occlusion first
  if (arenaHasTerrain(arena.id)) {
    for (let i = 1; i <= 4; i++) {
      const f = i * 0.2;
      const sx = ax + (bx - ax) * f;
      const sy = ay + (by - ay) * f;
      const sz = az + (bz - az) * f;
      if (getArenaTerrainHeight(arena.id, sx, sz) > sy + 0.85) {
        return true;
      }
    }
  }

  // Check rotated 3D obstacle OBBs
  for (let i = 0; i < arena.obstacles.length; i++) {
    const obs = arena.obstacles[i];
    if (obs.destructible && destroyedIds?.has(obs.id)) continue;
    // Skip very low ground curbs under 1.5m so elevated gunfire clears small steps
    if (obs.height < 1.5) continue;
    const obsBaseY = getArenaTerrainHeight(arena.id, obs.x, obs.z);
    if (segmentIntersectsObstacleOBB(ax, ay, az, bx, by, bz, obs, obsBaseY)) {
      return true;
    }
  }

  return false;
}
