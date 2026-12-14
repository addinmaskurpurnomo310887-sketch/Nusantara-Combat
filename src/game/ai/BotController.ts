import {
  AiDifficulty,
  ArenaSpec,
  CombatInput,
  CombatantSnapshot,
  PickupState,
  ProjectileSnapshot,
} from '../../types/game';
import { getArenaTerrainHeight } from '../../data/mountainTerrain';
import { hasCoverBetween } from '../combat/CoverOcclusion';

export interface BotMemory {
  phaseTimer: number;
  strafeSign: number;
  stuckTimer: number;
  lastX: number;
  lastZ: number;
  reverseTimer: number;
  evadeTimer: number;
  evadeDir: number;
  roamX: number;
  roamZ: number;
  roamTimer: number;
  pauseTimer: number;
  pauseCooldown: number;
  mistakeTimer: number;
  mistakeCooldown: number;
  mistakeSteer: number;
  reactionTimer: number;
  spottedTargetId: string | null;
  aimOffset: number;
  aimOffsetTimer: number;
}

export function createBotMemory(x: number, z: number, index: number): BotMemory {
  const ang = (index * 1.45) % (Math.PI * 2);
  return {
    phaseTimer: index * 0.7,
    strafeSign: index % 2 === 0 ? 1 : -1,
    stuckTimer: 0,
    lastX: x,
    lastZ: z,
    reverseTimer: 0,
    evadeTimer: 0,
    evadeDir: index % 2 === 0 ? 1 : -1,
    roamX: Math.cos(ang) * 55,
    roamZ: Math.sin(ang) * 55,
    roamTimer: 2 + (index % 3) * 1.5,
    pauseTimer: 0,
    pauseCooldown: 8 + index * 2.5,
    mistakeTimer: 0,
    mistakeCooldown: 6 + index * 2,
    mistakeSteer: index % 2 === 0 ? 0.55 : -0.55,
    reactionTimer: 0.4 + index * 0.15,
    spottedTargetId: null,
    aimOffset: ((index % 2 === 0 ? 1 : -1) * 0.18),
    aimOffsetTimer: 1.5,
  };
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function computeSmartBotInput(
  bot: CombatantSnapshot,
  mem: BotMemory,
  allCombatants: CombatantSnapshot[],
  arena: ArenaSpec,
  pickups: PickupState[],
  projectiles: ProjectileSnapshot[],
  dt: number,
  destroyedIds?: Set<string>,
  difficulty: AiDifficulty = 'easy'
): CombatInput {
  mem.phaseTimer += dt;
  mem.evadeTimer = Math.max(0, mem.evadeTimer - dt);
  mem.roamTimer -= dt;
  mem.pauseCooldown -= dt;
  mem.mistakeCooldown -= dt;
  mem.reactionTimer -= dt;
  mem.aimOffsetTimer -= dt;

  // Refresh drifting human-like aim inaccuracy
  if (mem.aimOffsetTimer <= 0) {
    mem.aimOffsetTimer = difficulty === 'easy' ? 1.4 : difficulty === 'normal' ? 1.0 : 0.75;
    const maxErr = difficulty === 'easy' ? 0.34 : difficulty === 'normal' ? 0.14 : 0.05;
    mem.aimOffset = (Math.random() * 2 - 1) * maxErr;
  }

  // Refresh exploratory roam waypoint across arena
  if (mem.roamTimer <= 0) {
    mem.roamTimer = difficulty === 'easy' ? 5.5 + Math.random() * 3.5 : 3.5 + Math.random() * 2.5;
    const r = arena.radius * (0.25 + Math.random() * 0.52);
    const a = Math.random() * Math.PI * 2;
    mem.roamX = Math.cos(a) * r;
    mem.roamZ = Math.sin(a) * r;
  }

  // Occasional pause / circling behavior on EASY (looks like player looking around for pickups)
  if (difficulty === 'easy') {
    if (mem.pauseTimer > 0) {
      mem.pauseTimer -= dt;
    } else if (mem.pauseCooldown <= 0) {
      mem.pauseTimer = 1.1 + Math.random() * 1.1;
      mem.pauseCooldown = 11 + Math.random() * 7;
    }

    if (mem.mistakeTimer > 0) {
      mem.mistakeTimer -= dt;
    } else if (mem.mistakeCooldown <= 0) {
      mem.mistakeTimer = 0.55 + Math.random() * 0.45;
      mem.mistakeCooldown = 7 + Math.random() * 6;
      mem.mistakeSteer = (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.35);
    }
  } else {
    mem.pauseTimer = 0;
    mem.mistakeTimer = 0;
  }

  // Stuck detection
  const moved = Math.hypot(bot.x - mem.lastX, bot.z - mem.lastZ);
  if (moved < 0.05 && mem.pauseTimer <= 0) {
    mem.stuckTimer += dt;
  } else {
    mem.stuckTimer = 0;
  }
  mem.lastX = bot.x;
  mem.lastZ = bot.z;

  if (mem.stuckTimer > 0.75) {
    mem.reverseTimer = 0.65;
    mem.stuckTimer = 0;
  }
  if (mem.reverseTimer > 0) {
    mem.reverseTimer -= dt;
    return {
      throttle: -0.85,
      steer: mem.strafeSign,
      firePrimary: false,
      fireMissile: false,
      fireSpecial: false,
      nitro: false,
      handbrake: false,
    };
  }

  // Incoming projectile evasion (EASY rarely reacts; NORMAL moderate; HARD sharp)
  const evadeChance = difficulty === 'easy' ? 0.22 : difficulty === 'normal' ? 0.58 : 0.92;
  let evadeAngle: number | null = null;
  for (const p of projectiles) {
    if (p.ownerId === bot.id) continue;
    const dx = bot.x - p.x;
    const dz = bot.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 25 || dist < 0.5) continue;
    const pSpeed = Math.hypot(p.vx, p.vz);
    if (pSpeed < 5) continue;
    const dot = (dx * p.vx + dz * p.vz) / (dist * pSpeed);
    if (dot > 0.8) {
      if (mem.evadeTimer <= 0 && Math.random() < evadeChance) {
        mem.evadeTimer = difficulty === 'easy' ? 0.4 : 0.55;
        mem.evadeDir *= -1;
      }
      if (mem.evadeTimer > 0) {
        const projHeading = Math.atan2(p.vx, p.vz);
        evadeAngle = projHeading + mem.evadeDir * (Math.PI / 2);
      }
      break;
    }
  }

  if (bot.hitFlash > 0.7 && mem.evadeTimer <= 0 && Math.random() < evadeChance) {
    mem.evadeTimer = 0.45;
    mem.evadeDir *= -1;
  }

  const hasPrimaryWeapon = Boolean(bot.equippedWeapon && bot.weaponAmmo > 0);
  const hasMissileWeapon = Boolean(bot.missileWeapon && (bot.missileAmmo ?? 0) > 0);
  const hasWeapon = hasPrimaryWeapon || hasMissileWeapon;
  const hasSpecial = bot.specialCharges > 0;

  // Target detection radius & periodic reaction update (EASY does not omnisciently know player position)
  const sightRadius = difficulty === 'easy' ? 60 : difficulty === 'normal' ? 96 : 155;
  if (mem.reactionTimer <= 0) {
    mem.reactionTimer = difficulty === 'easy' ? 0.95 : difficulty === 'normal' ? 0.38 : 0.14;

    if (difficulty === 'easy' && Math.random() < 0.32) {
      // Sometimes EASY AI loses focus and just explores the arena
      mem.spottedTargetId = null;
    } else {
      let bestId: string | null = null;
      let bestScore = Infinity;
      for (const other of allCombatants) {
        if (other.id === bot.id || !other.alive) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d > sightRadius) continue;
        const score = d * (0.68 + 0.32 * (other.hp / Math.max(1, other.maxHp)));
        if (score < bestScore) {
          bestScore = score;
          bestId = other.id;
        }
      }
      mem.spottedTargetId = bestId;
    }
  }

  let targetEnemy =
    mem.spottedTargetId
      ? allCombatants.find((o) => o.id === mem.spottedTargetId && o.alive) || null
      : null;

  // Allow player to escape if they get far outside EASY/NORMAL pursuit range
  let nearestEnemyDist = 999;
  if (targetEnemy) {
    nearestEnemyDist = Math.hypot(targetEnemy.x - bot.x, targetEnemy.z - bot.z);
    if (difficulty === 'easy' && nearestEnemyDist > 68) {
      targetEnemy = null;
      mem.spottedTargetId = null;
    }
  }

  let targetX = mem.roamX;
  let targetY = 0;
  let targetZ = mem.roamZ;
  let seekingPickup = false;

  // Priority 1: Seek weapon crate if unarmed (EASY checks closer pickups lazily)
  if (!hasWeapon) {
    let bestWeaponDist = difficulty === 'easy' ? 70 : Infinity;
    for (const pk of pickups) {
      if (!pk.active || pk.kind !== 'weapon') continue;
      const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
      if (d < bestWeaponDist) {
        bestWeaponDist = d;
        targetX = pk.x;
        targetY = pk.y ?? 0;
        targetZ = pk.z;
        seekingPickup = true;
      }
    }
  }

  // Priority 2: Seek repair pickup proactively when damaged so battles sustain 8-15 min tactical pacing
  const repairHpRatio = difficulty === 'easy' ? 0.52 : difficulty === 'normal' ? 0.48 : 0.36;
  if (!seekingPickup && bot.hp < bot.maxHp * repairHpRatio) {
    let bestPkDist = difficulty === 'easy' ? 85 : difficulty === 'normal' ? 110 : 135;
    for (const pk of pickups) {
      if (!pk.active || pk.kind !== 'repair') continue;
      const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
      if (d < bestPkDist) {
        bestPkDist = d;
        targetX = pk.x;
        targetY = pk.y ?? 0;
        targetZ = pk.z;
        seekingPickup = true;
      }
    }
  }

  // Priority 3: Seek special weapon crate (EASY occasionally picks up nearby crate; NORMAL/HARD actively seek)
  if (!seekingPickup && !hasSpecial) {
    let bestSpecialDist = difficulty === 'easy' ? 42 : difficulty === 'normal' ? 68 : 95;
    for (const pk of pickups) {
      if (!pk.active || pk.kind !== 'special') continue;
      const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
      if (d < bestSpecialDist) {
        bestSpecialDist = d;
        targetX = pk.x;
        targetY = pk.y ?? 0;
        targetZ = pk.z;
        seekingPickup = true;
      }
    }
  }

  // Route via nearest ramp when pickup is on an overpass
  if (seekingPickup && targetY > 3 && bot.y < 2.2 && arena.ramps.length > 0) {
    let bestRampDist = Infinity;
    let rampEntryX = targetX;
    let rampEntryZ = targetZ;
    for (const r of arena.ramps) {
      if (r.height < 3) continue;
      const entX = r.x - Math.sin(r.rotationY) * (r.length * 0.58);
      const entZ = r.z - Math.cos(r.rotationY) * (r.length * 0.58);
      const d = Math.hypot(entX - bot.x, entZ - bot.z);
      if (d < bestRampDist) {
        bestRampDist = d;
        rampEntryX = entX;
        rampEntryZ = entZ;
      }
    }
    if (bestRampDist > 9) {
      targetX = rampEntryX;
      targetZ = rampEntryZ;
    }
  }

  const enemyBlockedByCover = targetEnemy
    ? hasCoverBetween(
        bot.x,
        bot.y + 1.35,
        bot.z,
        targetEnemy.x,
        targetEnemy.y + 1.25,
        targetEnemy.z,
        arena,
        destroyedIds
      )
    : false;

  // Priority 4: Chase spotted enemy OR roam the arena calmly (retreat/flank when low HP or blocked)
  if (!seekingPickup) {
    const chaseProbability = difficulty === 'easy' ? 0.42 : difficulty === 'normal' ? 0.78 : 0.96;
    if (bot.hp < bot.maxHp * 0.38 && targetEnemy && nearestEnemyDist < 55) {
      // Tactical disengage away from nearest threat
      targetX = bot.x - (targetEnemy.x - bot.x) * 0.8 + Math.cos(mem.phaseTimer * 0.5) * 24;
      targetZ = bot.z - (targetEnemy.z - bot.z) * 0.8 + Math.sin(mem.phaseTimer * 0.5) * 24;
    } else if (targetEnemy && (nearestEnemyDist < 32 || mem.phaseTimer % 6 < 6 * chaseProbability)) {
      const leadScale = difficulty === 'hard' ? 0.42 : difficulty === 'normal' ? 0.22 : 0.08;
      targetX = targetEnemy.x + targetEnemy.vx * leadScale;
      targetZ = targetEnemy.z + targetEnemy.vz * leadScale;
    } else {
      targetX = mem.roamX;
      targetZ = mem.roamZ;
    }
  }

  // Pegunungan Lawu gorge routing
  if (arena.id === 'pegunungan_lawu') {
    const botNorth = bot.z < 10;
    const botSouth = bot.z > 26;
    const tgtNorth = targetZ < 10;
    const tgtSouth = targetZ > 26;
    if ((botNorth && tgtSouth) || (botSouth && tgtNorth)) {
      const bridgeDist = Math.hypot(12 - bot.x, 18 - bot.z);
      const fordDist = Math.hypot(-54 - bot.x, 18 - bot.z);
      const eastBypassDist = Math.hypot(74 - bot.x, 18 - bot.z);
      if (eastBypassDist < bridgeDist && eastBypassDist < fordDist) {
        targetX = 74;
        targetZ = 18;
      } else if (fordDist < bridgeDist) {
        targetX = -54;
        targetZ = 18;
      } else {
        targetX = 12;
        targetZ = 18;
      }
    }
  }

  // Boundary avoidance
  const distCenter = Math.hypot(bot.x, bot.z);
  if (distCenter > arena.radius * 0.82) {
    targetX = -bot.x * 0.35;
    targetZ = -bot.z * 0.35;
  }

  let desiredAngle = Math.atan2(targetX - bot.x, targetZ - bot.z);

  if (evadeAngle !== null) {
    desiredAngle = evadeAngle;
  } else if ((mem.evadeTimer > 0 || enemyBlockedByCover) && !seekingPickup && targetEnemy) {
    desiredAngle += mem.strafeSign * (enemyBlockedByCover ? 0.65 : 0.75);
  }

  // Obstacle avoidance
  const lookAheadDist = difficulty === 'easy' ? 7.0 : 9.0;
  const lookAheadX = bot.x + Math.sin(bot.rotY) * lookAheadDist;
  const lookAheadZ = bot.z + Math.cos(bot.rotY) * lookAheadDist;
  for (const obs of arena.obstacles) {
    if (obs.destructible && destroyedIds?.has(obs.id)) continue;
    const obsBaseY = getArenaTerrainHeight(arena.id, obs.x, obs.z);
    if (bot.y >= obsBaseY + obs.height - 0.3 || bot.y + 2.2 < obsBaseY) continue;
    const obsRad = Math.max(obs.width, obs.depth) * 0.55 + 3.2;
    const dObs = Math.hypot(lookAheadX - obs.x, lookAheadZ - obs.z);
    if (dObs < obsRad) {
      desiredAngle = Math.atan2(bot.x - obs.x, bot.z - obs.z);
      break;
    }
  }

  const angleDiff = normalizeAngle(desiredAngle - bot.rotY);
  const steerGain = difficulty === 'easy' ? 1.35 : difficulty === 'normal' ? 1.75 : 2.05;
  let steer = Math.max(-1, Math.min(1, angleDiff * steerGain));

  if (mem.mistakeTimer > 0) {
    steer = Math.max(-1, Math.min(1, steer + mem.mistakeSteer));
  }

  const enemyDist = targetEnemy ? nearestEnemyDist : 999;
  const enemyAngleWithError = targetEnemy
    ? normalizeAngle(
        Math.atan2(targetEnemy.x - bot.x, targetEnemy.z - bot.z) + mem.aimOffset - bot.rotY
      )
    : Math.PI;
  const enemyAngleDiff = Math.abs(enemyAngleWithError);

  const cruiseThrottle = difficulty === 'easy' ? 0.68 : difficulty === 'normal' ? 0.85 : 0.96;
  const closeRange = enemyDist < 14 && !seekingPickup && evadeAngle === null;
  let throttle = closeRange
    ? Math.sin(mem.phaseTimer * 1.8) > 0
      ? cruiseThrottle * 0.65
      : -0.3
    : cruiseThrottle;

  if (mem.pauseTimer > 0 && !seekingPickup) {
    throttle = 0.08;
  }

  const nitroThreshold = difficulty === 'easy' ? 78 : difficulty === 'normal' ? 52 : 28;
  const shouldNitro =
    difficulty !== 'easy' &&
    ((evadeAngle !== null && bot.nitro > nitroThreshold) ||
      (seekingPickup && !hasWeapon && Math.abs(angleDiff) < 0.3 && bot.nitro > nitroThreshold) ||
      (enemyDist > 38 && Math.abs(angleDiff) < 0.22 && bot.nitro > nitroThreshold));

  const maxEngageDist = difficulty === 'easy' ? 48 : difficulty === 'normal' ? 62 : 74;
  const fireAngleTol = difficulty === 'easy' ? 0.45 : difficulty === 'normal' ? 0.36 : 0.28;
  const easyFireGate = difficulty === 'easy' ? mem.reactionTimer < 0.28 : true;

  const canFirePrimary =
    hasPrimaryWeapon &&
    easyFireGate &&
    (bot.equippedWeapon === 'land_mine'
      ? enemyDist < 22
      : !enemyBlockedByCover && enemyAngleDiff < fireAngleTol && enemyDist < maxEngageDist);

  const canFireMissile =
    hasMissileWeapon &&
    easyFireGate &&
    !enemyBlockedByCover &&
    enemyAngleDiff < fireAngleTol + 0.06 &&
    enemyDist < maxEngageDist + 6;

  return {
    throttle,
    steer,
    firePrimary: Boolean(targetEnemy) && canFirePrimary,
    fireMissile: Boolean(targetEnemy) && canFireMissile,
    fireSpecial:
      Boolean(targetEnemy) &&
      hasSpecial &&
      easyFireGate &&
      !enemyBlockedByCover &&
      enemyAngleDiff < 0.42 &&
      enemyDist < (difficulty === 'easy' ? 28 : 36),
    nitro: shouldNitro,
    handbrake: difficulty !== 'easy' && Math.abs(angleDiff) > 1.35,
  };
}

/**
 * Peaceful driving controller for Exploration Mode ("AI Pasif").
 * Cruises around roads/waypoints, occasionally visits nearby pickups,
 * avoids obstacles and boundaries, and NEVER targets or attacks players.
 */
export function computePassiveRoamInput(
  bot: CombatantSnapshot,
  mem: BotMemory,
  arena: ArenaSpec,
  pickups: PickupState[],
  dt: number,
  destroyedIds?: Set<string>
): CombatInput {
  mem.phaseTimer += dt;
  mem.roamTimer -= dt;
  mem.pauseCooldown -= dt;

  // Refresh scenic roam waypoint across the arena
  if (mem.roamTimer <= 0 || Math.hypot(mem.roamX - bot.x, mem.roamZ - bot.z) < 12) {
    mem.roamTimer = 6.5 + Math.random() * 4.5;
    const r = arena.radius * (0.22 + Math.random() * 0.56);
    const a = Math.random() * Math.PI * 2;
    mem.roamX = Math.cos(a) * r;
    mem.roamZ = Math.sin(a) * r;
  }

  // Occasional brief sightseeing slowdown
  if (mem.pauseTimer > 0) {
    mem.pauseTimer -= dt;
  } else if (mem.pauseCooldown <= 0) {
    mem.pauseTimer = 1.2 + Math.random() * 1.2;
    mem.pauseCooldown = 14 + Math.random() * 8;
  }

  // Gentle stuck recovery
  const moved = Math.hypot(bot.x - mem.lastX, bot.z - mem.lastZ);
  if (moved < 0.04 && mem.pauseTimer <= 0) {
    mem.stuckTimer += dt;
  } else {
    mem.stuckTimer = 0;
  }
  mem.lastX = bot.x;
  mem.lastZ = bot.z;

  if (mem.stuckTimer > 0.85) {
    mem.reverseTimer = 0.7;
    mem.stuckTimer = 0;
  }
  if (mem.reverseTimer > 0) {
    mem.reverseTimer -= dt;
    return {
      throttle: -0.75,
      steer: mem.strafeSign,
      firePrimary: false,
      fireMissile: false,
      fireSpecial: false,
      nitro: false,
      handbrake: false,
    };
  }

  let targetX = mem.roamX;
  let targetY = 0;
  let targetZ = mem.roamZ;
  let visitingPickup = false;

  // Occasionally cruise past an active pickup along the route
  if (mem.phaseTimer % 18 > 11 && pickups.length > 0) {
    let bestPkDist = 52;
    for (const pk of pickups) {
      if (!pk.active) continue;
      const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
      if (d > 7 && d < bestPkDist) {
        bestPkDist = d;
        targetX = pk.x;
        targetY = pk.y ?? 0;
        targetZ = pk.z;
        visitingPickup = true;
      }
    }
  }

  // Use overpass ramp if pickup is elevated
  if (visitingPickup && targetY > 3 && bot.y < 2.2 && arena.ramps.length > 0) {
    let bestRampDist = Infinity;
    let rx = targetX;
    let rz = targetZ;
    for (const r of arena.ramps) {
      if (r.height < 3) continue;
      const ex = r.x - Math.sin(r.rotationY) * (r.length * 0.58);
      const ez = r.z - Math.cos(r.rotationY) * (r.length * 0.58);
      const d = Math.hypot(ex - bot.x, ez - bot.z);
      if (d < bestRampDist) {
        bestRampDist = d;
        rx = ex;
        rz = ez;
      }
    }
    if (bestRampDist > 9) {
      targetX = rx;
      targetZ = rz;
    }
  }

  // Pegunungan Lawu gorge routing
  if (arena.id === 'pegunungan_lawu') {
    const botNorth = bot.z < 10;
    const botSouth = bot.z > 26;
    const tgtNorth = targetZ < 10;
    const tgtSouth = targetZ > 26;
    if ((botNorth && tgtSouth) || (botSouth && tgtNorth)) {
      const bridgeDist = Math.hypot(12 - bot.x, 18 - bot.z);
      const fordDist = Math.hypot(-54 - bot.x, 18 - bot.z);
      const eastBypassDist = Math.hypot(74 - bot.x, 18 - bot.z);
      if (eastBypassDist < bridgeDist && eastBypassDist < fordDist) {
        targetX = 74;
        targetZ = 18;
      } else if (fordDist < bridgeDist) {
        targetX = -54;
        targetZ = 18;
      } else {
        targetX = 12;
        targetZ = 18;
      }
    }
  }

  if (Math.hypot(bot.x, bot.z) > arena.radius * 0.8) {
    targetX = -bot.x * 0.35;
    targetZ = -bot.z * 0.35;
  }

  let desiredAngle = Math.atan2(targetX - bot.x, targetZ - bot.z);

  const lookAheadX = bot.x + Math.sin(bot.rotY) * 8.5;
  const lookAheadZ = bot.z + Math.cos(bot.rotY) * 8.5;
  for (const obs of arena.obstacles) {
    if (obs.destructible && destroyedIds?.has(obs.id)) continue;
    const obsBaseY = getArenaTerrainHeight(arena.id, obs.x, obs.z);
    if (bot.y >= obsBaseY + obs.height - 0.3 || bot.y + 2.2 < obsBaseY) continue;
    const obsRad = Math.max(obs.width, obs.depth) * 0.55 + 3.2;
    if (Math.hypot(lookAheadX - obs.x, lookAheadZ - obs.z) < obsRad) {
      desiredAngle = Math.atan2(bot.x - obs.x, bot.z - obs.z);
      break;
    }
  }

  const angleDiff = normalizeAngle(desiredAngle - bot.rotY);
  const steer = Math.max(-1, Math.min(1, angleDiff * 1.45));
  const throttle = mem.pauseTimer > 0 ? 0.12 : 0.64;

  return {
    throttle,
    steer,
    firePrimary: false,
    fireMissile: false,
    fireSpecial: false,
    nitro: false,
    handbrake: false,
  };
}

