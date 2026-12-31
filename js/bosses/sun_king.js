/* ==========================================================================
   Soul Rush 3D — Boss #4 ("The Sun King") — Fast, Aggressive Fire Monarch AI
   - Single Source of Truth HP: 1280 HP (NO HP refill, strict non-increasing HP!)
   - Seamless "Solar Frenzy" <= 50% HP (640 HP): NO cutscene, tempo 1.12x -> 1.20x
   - STRICTLY NO TELEPORTING: closes distance via brisk 5.2-6.0 m/s stride,
     physical Gwyn-style sprint slash, and parabolic Sunfall Leap Slam!
   - Special-Heavy (~60%) AI weighting with anti-repeat guard:
       1. solar_flare      — 6.2 m x 6.0 m roll-only fiery dome (36 dmg)
       2. blade_of_dawn    — 5 (7 Frenzy) physical conjured fire swords, RMB-deflectable (+14 Boss Posture!)
       3. sunfall_leap     — Parabolic leap slam (32 dmg) -> 30 m x 1.10 m x 0.78 m jumpable Fire Line (34 dmg)
       4. pillars_of_cinder — Sword plunge -> 6 (9 Frenzy) 8.5 m fire columns (>= 3.8 m spacing, 40 dmg)
       5. sun_combo        — Brisk 3-hit sweeping fire-sword combo (20 / 22 / 26 dmg)
       6. sprint_slash     — Physical Gwyn-style running lunge cleave (24 dmg)
   ========================================================================== */
import { CONFIG } from '../config.js';
import { Audio } from '../audio.js';
import { registerBoss } from './kuroda.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function normalizeAngle(a) {
  if (!Number.isFinite(a)) return 0;
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}
function turnToward(curr, target, maxStep) {
  const d = normalizeAngle(target - curr);
  if (Math.abs(d) <= maxStep) return target;
  return normalizeAngle(curr + Math.sign(d) * maxStep);
}
function clampToArena(ent) {
  const r = Math.hypot(ent.x, ent.z);
  const limit = (CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA_THEMES.sun_realm.walkRadius) - 0.35;
  if (r > limit) {
    const s = limit / r;
    ent.x *= s;
    ent.z *= s;
  }
}

const SK = CONFIG.SUN_KING;
const FLARE = SK.solarFlare;
const DAWN = SK.bladeOfDawn;
const LEAP = SK.sunfallLeap;
const CINDER = SK.pillarsOfCinder;
const SPECIAL_MOVES = new Set(['solar_flare', 'blade_of_dawn', 'sunfall_leap', 'pillars_of_cinder']);

const SunKingBoss = {
  meta: {
    id: 'sun_king',
    number: 4,
    name: 'The Sun King',
    shortName: 'IV · The Sun King',
    arenaTheme: 'sun_realm',
    eyebrow: "THE SUN'S REALM · BOSS IV",
    singlePhase: false,
    victoryTitle: 'SUN EXTINGUISHED',
    victorySub: 'The Golden Sky Falls Silent',
    phase2Subtitle: 'SOLAR FRENZY',
    phase3Subtitle: '',
    maxHp: SK.maxHp,
    maxPosture: SK.maxPosture,
    radius: SK.radius
  },

  createState() {
    return {
      id: 'sun_king',
      x: CONFIG.ARENA.bossSpawn.x,
      y: 0,
      z: CONFIG.ARENA.bossSpawn.z - 1.4,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      yaw: 0,

      hp: SK.maxHp,
      maxHp: SK.maxHp,
      posture: 0,
      maxPosture: SK.maxPosture,
      postureIdleTimer: 0,
      phase: 1,
      frenzy: false,
      frenzyTriggered: false,

      visualScale: 1.0,
      scaleFactor: 1.0,
      radius: SK.radius,

      state: 'intro',
      guardStance: 'flame',
      stateTimer: 0,
      idleDuration: 0.45,
      strafeDir: 1,

      moveId: null,
      moveTimings: {},
      moveOpts: {},
      fired: {},
      swingSeq: 14000,
      activeAttack: null,
      swordSheathed: false,
      isDashing: false,
      hitFlash: 0,
      inRecovery: false,

      telegraphType: null,
      telegraphIntensity: 0,
      perilousFlashTimer: 0,
      aoeFlashTimer: 0,
      hiltFlashTimer: 0,
      feintGlintTimer: 0,
      aoeTelegraph: null,
      sweepPreview: null,
      wantsCameraPullback: false,
      wantsJumpCue: false,

      // Dedicated zero-allocation state payloads synced by VFX pools
      solarFlareState: null,  // { x, z, radius, height, phase: 'windup'|'erupt', progress, flashActive }
      sunSwords: [],          // [{ id, x, y, z, vx, vy, vz, yaw, pitch, phase: 'conjure'|'aim'|'fly', aimTimer, tx, tz, life, deflected }]
      sunFireLine: null,      // { ox, oz, dirX, dirZ, yaw, length, width, visualHeight, phase: 'preview'|'active', progress, frontDist, hitApplied }
      cinderWave: null,       // { pillars: [{x,z,radius}], phase: 'preview'|'erupt', progress, flashActive, visualHeight, hitApplied }

      hazards: [],
      lastMoves: [],
      lastSpecial: null,
      flareCooldown: 2.2,
      dawnCooldown: 1.6,
      leapCooldown: 2.0,
      cinderCooldown: 2.6,
      specialCount: 0,

      playerProfile: {
        clock: 0,
        hugTimer: 0,
        parryTimestamps: [],
        parrySpamRate: 0,
        preferredSide: 0,
        gourdHabit: 0,
        adaptReason: 'solar monarch aggression'
      }
    };
  },

  nextSwingId(boss) {
    boss.swingSeq += 1;
    return boss.swingSeq;
  },

  getTempo(boss) {
    return (boss && boss.frenzy) ? SK.frenzyTempo : SK.tempo;
  },

  getFrenzyThreshold(boss) {
    return Math.floor((boss ? boss.maxHp : SK.maxHp) * SK.frenzyRatio); // 640 HP
  },

  // Seamless Solar Frenzy activation (NO cutscene pause, NO HP refill!)
  activateFrenzy(boss, api, silent = false) {
    if (boss.frenzyTriggered) return;
    boss.frenzy = true;
    boss.frenzyTriggered = true;
    boss.phase = 2;
    if (!silent) {
      Audio.playSolarFrenzy();
      if (api) {
        api.triggerShake(0.32, 0.28);
        api.spawnSparks(boss.x, 1.8, boss.z, 26, 0xffc84a, 5, 14, 2.8);
        api.spawnRing(boss.x, 0.22, boss.z, 0.6, 5.8, 0xffae34, 0.36, true);
        if (api.onSunFrenzy) api.onSunFrenzy();
      }
    } else if (api && api.onSunFrenzy) {
      api.onSunFrenzy(true);
    }
  },

  // URL shortcut `&frenzy=1` or `&phase=2`: spawns at 49% HP in Solar Frenzy with zero refill
  setPhaseImmediate(boss, targetPhase, api) {
    if (targetPhase >= 2) {
      const targetHp = Math.min(boss.hp, Math.floor(boss.maxHp * 0.49)); // 627 HP
      boss.hp = Math.max(1, targetHp);
      this.activateFrenzy(boss, api, true);
    }
  },

  hasHyperArmor(boss) {
    return boss.state === 'attack' && !boss.inRecovery && boss.state !== 'dead';
  },

  isMajorWindup(boss) {
    if (boss.state !== 'attack' || boss.inRecovery) return false;
    return SPECIAL_MOVES.has(boss.moveId);
  },

  // Deterministic >= 3.8 m center-to-center spacing generator for Pillars of Cinder!
  buildCinderPillars(boss, player, count) {
    const pillars = [];
    const minSpacing = CINDER.minCenterSpacing; // 3.8 m strictly enforced!
    const minSq = minSpacing * minSpacing;
    const maxR = (CONFIG.ARENA.activeWalkRadius || 13.7) - CINDER.radius - 0.35; // ~11.9 m

    // Pillar 0 targets near the player's current position (forces movement without being unavoidable)
    const pR = Math.hypot(player.x, player.z);
    let px = player.x, pz = player.z;
    if (pR > maxR) {
      px = (px / pR) * maxR;
      pz = (pz / pR) * maxR;
    }
    pillars.push({ x: px, z: pz, radius: CINDER.radius });

    // Fill remaining pillars across staggered golden-angle rings with strict >= 3.8 m spacing check!
    const baseAngle = Math.atan2(player.x - boss.x, player.z - boss.z) + 0.55;
    const golden = 2.39996323;
    let attempt = 0;
    while (pillars.length < count && attempt < 340) {
      const ringFrac = 0.22 + ((attempt * 0.37) % 0.78);
      const rad = clamp(ringFrac * maxR, 2.2, maxR);
      const ang = baseAngle + attempt * golden + (Math.sin(attempt * 1.7) * 0.14);
      const cx = Math.sin(ang) * rad;
      const cz = Math.cos(ang) * rad;
      let ok = true;
      for (let j = 0; j < pillars.length; j++) {
        const dx = cx - pillars[j].x;
        const dz = cz - pillars[j].z;
        if (dx * dx + dz * dz < minSq) { ok = false; break; }
      }
      if (ok) {
        pillars.push({ x: cx, z: cz, radius: CINDER.radius });
      }
      attempt++;
    }
    return pillars;
  },

  recordParryTap(boss) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    prof.parryTimestamps.push(prof.clock);
    const cutoff = prof.clock - 4.0;
    while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < cutoff) prof.parryTimestamps.shift();
    prof.parrySpamRate = prof.parryTimestamps.length;
  },

  recordPlayerDodge(boss, dirX, dirZ) {
    if (!boss || !boss.playerProfile) return;
    const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
    const lat = dirX * rightX + dirZ * rightZ;
    boss.playerProfile.preferredSide = clamp(boss.playerProfile.preferredSide * 0.7 + lat * 0.55, -1, 1);
  },

  recordGourdUse(boss) {
    if (!boss || !boss.playerProfile) return;
    boss.playerProfile.gourdHabit += 1;
    if (boss.state === 'idle') {
      boss.idleDuration = Math.min(boss.idleDuration, boss.stateTimer + 0.18);
    }
  },

  applyDamage(boss, rawDamage, postureGain, dist, api) {
    if (boss.state === 'dead') {
      return { actualDamage: 0, invulnerable: true, armorResisted: false };
    }
    const prevHp = boss.hp;
    const majorWind = this.isMajorWindup(boss);
    const mult = majorWind ? SK.windupDmgMult : 1.0;
    const actualDamage = Math.max(1, Math.round(Math.max(0, rawDamage) * mult));

    // Hard non-increasing HP invariant: HP can ONLY decrease!
    boss.hp = Math.min(prevHp, Math.max(0, prevHp - actualDamage));
    boss.hitFlash = majorWind ? 0.06 : 0.12;
    boss.postureIdleTimer = 0;

    if (!boss.frenzyTriggered && boss.hp > 0 && boss.hp <= this.getFrenzyThreshold(boss)) {
      this.activateFrenzy(boss, api, false);
    }

    if (boss.hp <= 0) {
      return { actualDamage, invulnerable: false, armorResisted: majorWind };
    }

    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
      boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
      if (boss.posture >= boss.maxPosture && boss.hp > 0) {
        this.enterStagger(boss, api);
      }
    }
    return { actualDamage, invulnerable: false, armorResisted: majorWind };
  },

  onDeflected(boss, postureGain, api) {
    boss.postureIdleTimer = 0;
    boss.hitFlash = 0.08;
    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim' && boss.state !== 'dead') {
      boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
      if (boss.posture >= boss.maxPosture && boss.hp > 0) {
        this.enterStagger(boss, api);
      }
    }
  },

  clearAttackFlags(boss) {
    boss.moveId = null;
    boss.moveOpts = {};
    boss.activeAttack = null;
    boss.inRecovery = false;
    boss.telegraphType = null;
    boss.telegraphIntensity = 0;
    boss.perilousFlashTimer = 0;
    boss.aoeFlashTimer = 0;
    boss.hiltFlashTimer = 0;
    boss.feintGlintTimer = 0;
    boss.aoeTelegraph = null;
    boss.sweepPreview = null;
    boss.solarFlareState = null;
    boss.sunFireLine = null;
    boss.cinderWave = null;
    boss.isDashing = false;
    boss.wantsCameraPullback = false;
    boss.wantsJumpCue = false;
    boss.y = 0;
    boss.vy = 0;
    boss.grounded = true;
  },

  enterStagger(boss, api) {
    this.clearAttackFlags(boss);
    boss.state = 'stagger';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.vx = -Math.sin(boss.yaw) * 2.4;
    boss.vz = -Math.cos(boss.yaw) * 2.4;
    if (api) api.onBossStagger();
  },

  enterDeathblowVictim(boss) {
    this.clearAttackFlags(boss);
    boss.sunSwords.length = 0;
    boss.state = 'deathblow_victim';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.vx = 0; boss.vz = 0;
  },

  exitDeathblowVictim(boss, api) {
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    if (boss.hp <= 0) {
      this.enterDead(boss);
      return;
    }
    if (!boss.frenzyTriggered && boss.hp <= this.getFrenzyThreshold(boss)) {
      this.activateFrenzy(boss, api, false);
    }
    this.finishAttack(boss);
    boss.idleDuration = boss.frenzy ? 0.30 : 0.44;
  },

  enterDead(boss) {
    this.clearAttackFlags(boss);
    boss.sunSwords.length = 0;
    boss.state = 'dead';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.hazards = [];
  },

  finishAttack(boss) {
    const prevMove = boss.moveId;
    this.clearAttackFlags(boss);
    if (prevMove && SPECIAL_MOVES.has(prevMove)) {
      boss.lastSpecial = prevMove;
    }
    boss.state = 'idle';
    boss.stateTimer = 0;
    const rng = boss.frenzy ? SK.frenzyIdleRange : SK.idleRange;
    boss.idleDuration = rng[0] + Math.random() * (rng[1] - rng[0]);
    boss.strafeDir = Math.random() < 0.5 ? 1 : -1;
  },

  startMove(boss, moveId, player, opts = {}) {
    this.clearAttackFlags(boss);
    boss.state = 'attack';
    boss.moveId = moveId;
    boss.moveOpts = Object.assign({}, opts);
    boss.stateTimer = 0;
    boss.fired = {};
    boss.vx = 0; boss.vz = 0;

    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const toPlayerYaw = Math.atan2(dx, dz);
    boss.yaw = turnToward(boss.yaw, toPlayerYaw, 1.35);

    const tempo = this.getTempo(boss);
    const inv = 1 / tempo;
    const isFrenzy = !!boss.frenzy;

    boss.lastMoves.push(moveId);
    if (boss.lastMoves.length > 4) boss.lastMoves.shift();

    if (moveId === 'sun_combo') {
      const w1 = 0.44 * inv, a1 = 0.14;
      const w2 = 0.36 * inv, a2 = 0.14;
      const w3 = 0.48 * inv, a3 = 0.16;
      const rec = (isFrenzy ? 0.78 : 0.90);
      const t1 = w1 + a1;
      const t2 = t1 + w2 + a2;
      const t3 = t2 + w3 + a3;
      boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, w3End: t2 + w3, a3End: t3, end: t3 + rec };
      return;
    }

    if (moveId === 'sprint_slash') {
      const runDur = 0.42 * inv;
      const wind = 0.24 * inv;
      const act = 0.15;
      const rec = isFrenzy ? 0.72 : 0.85;
      boss.moveTimings = { runDur, windEnd: runDur + wind, actEnd: runDur + wind + act, end: runDur + wind + act + rec };
      boss.isDashing = true;
      Audio.playSunSwing(false);
      return;
    }

    if (moveId === 'solar_flare') {
      const windup = isFrenzy ? FLARE.frenzyWindup : FLARE.windup;
      const flash = Math.max(0.18, windup - FLARE.flashLead);
      const actEnd = windup + FLARE.activeDuration;
      boss.moveTimings = { windup, flash, actEnd, end: actEnd + FLARE.recovery * 0.82 };
      boss.flareCooldown = isFrenzy ? 3.0 : 3.8;
      boss.wantsCameraPullback = true;
      Audio.playSolarFlareCharge();
      return;
    }

    if (moveId === 'blade_of_dawn') {
      const windup = isFrenzy ? DAWN.frenzyWindup : DAWN.windup;
      const count = opts.count || (isFrenzy ? DAWN.frenzyCount : DAWN.count);
      const interval = isFrenzy ? 0.18 : DAWN.staggerInterval;
      const launchTimes = [];
      for (let i = 0; i < count; i++) launchTimes.push(windup + i * interval);
      const lastLaunch = launchTimes[launchTimes.length - 1];
      boss.moveTimings = { windup, launchTimes, end: lastLaunch + DAWN.recovery * 0.82 };
      boss.moveOpts.count = count;
      boss.dawnCooldown = isFrenzy ? 2.8 : 3.6;
      boss.wantsCameraPullback = true;
      Audio.playBladeOfDawnChime();

      // Spawn the conjured phantom fire swords in a majestic arched halo above his shoulders!
      boss.sunSwords.length = 0;
      for (let i = 0; i < count; i++) {
        const frac = count > 1 ? (i / (count - 1)) * 2 - 1 : 0; // -1 .. +1
        const fanAngle = frac * 1.12;
        boss.sunSwords.push({
          id: this.nextSwingId(boss),
          slot: i,
          fanAngle,
          x: boss.x, y: 2.8, z: boss.z,
          vx: 0, vy: 0, vz: 0,
          yaw: boss.yaw, pitch: 0.15,
          phase: 'conjure',
          aimLead: DAWN.aimLineLead,
          launchAt: launchTimes[i],
          tx: player.x, tz: player.z,
          life: 0, maxLife: 2.2,
          deflected: false,
          hitPlayer: false
        });
      }
      return;
    }

    if (moveId === 'sunfall_leap') {
      const crouch = 0.26 * inv;
      const leapDur = LEAP.leapDuration;
      const landAt = crouch + leapDur;
      const lineFireAt = landAt + LEAP.linePreview;
      const lineEnd = lineFireAt + LEAP.lineActiveDuration;
      boss.moveTimings = { crouch, leapDur, landAt, lineFireAt, lineEnd, end: lineEnd + LEAP.recovery * 0.82 };
      boss.moveOpts.startX = boss.x;
      boss.moveOpts.startZ = boss.z;
      boss.moveOpts.targetX = player.x;
      boss.moveOpts.targetZ = player.z;
      boss.leapCooldown = isFrenzy ? 3.2 : 4.0;
      boss.wantsCameraPullback = true;
      boss.wantsJumpCue = true;
      return;
    }

    if (moveId === 'pillars_of_cinder') {
      const windup = isFrenzy ? CINDER.frenzyWindup : CINDER.windup;
      const flash = Math.max(0.20, windup - CINDER.flashLead);
      const eruptEnd = windup + CINDER.activeDuration;
      boss.moveTimings = { windup, flash, eruptEnd, end: eruptEnd + CINDER.recovery * 0.82 };
      const count = opts.count || (isFrenzy ? CINDER.frenzyCount : CINDER.count);
      boss.moveOpts.pillars = this.buildCinderPillars(boss, player, count);
      boss.cinderCooldown = isFrenzy ? 2.0 : 2.6;
      boss.wantsCameraPullback = true;
      Audio.playAoeCharge(windup);
    }
  },

  chooseNextMove(boss, player, dist) {
    const isFrenzy = !!boss.frenzy;
    // Maximum relentless special weaving (~68-74% specials!) with 1-move anti-repeat guard!
    const specialPool = [];
    if (boss.flareCooldown <= 0 && boss.lastSpecial !== 'solar_flare' && dist < 8.0) {
      specialPool.push({ id: 'solar_flare', w: dist < 4.5 ? 2.8 : 1.8 });
    }
    if (boss.dawnCooldown <= 0 && boss.lastSpecial !== 'blade_of_dawn') {
      specialPool.push({ id: 'blade_of_dawn', w: dist > 4.6 ? 3.0 : 1.8 });
    }
    if (boss.leapCooldown <= 0 && boss.lastSpecial !== 'sunfall_leap') {
      specialPool.push({ id: 'sunfall_leap', w: dist > 3.8 ? 2.8 : 1.6 });
    }
    if (boss.cinderCooldown <= 0 && boss.lastSpecial !== 'pillars_of_cinder') {
      specialPool.push({ id: 'pillars_of_cinder', w: 3.8 });
    }

    const wantSpecialChance = isFrenzy ? 0.74 : 0.68;
    if (specialPool.length > 0 && Math.random() < wantSpecialChance) {
      let total = 0;
      for (const s of specialPool) total += s.w;
      let r = Math.random() * total;
      for (const s of specialPool) {
        r -= s.w;
        if (r <= 0) return s.id;
      }
      return specialPool[0].id;
    }

    // Physical non-teleporting melee pressure!
    if (dist > 5.2) return 'sprint_slash';
    return Math.random() < 0.72 ? 'sun_combo' : 'sprint_slash';
  },

  updateSunSwords(boss, player, dt, api) {
    if (!boss.sunSwords || boss.sunSwords.length === 0) return;
    const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
    const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
    const t = boss.stateTimer;

    for (let i = boss.sunSwords.length - 1; i >= 0; i--) {
      const sw = boss.sunSwords[i];
      if (sw.phase === 'conjure' || sw.phase === 'aim') {
        if (boss.state !== 'attack' || boss.moveId !== 'blade_of_dawn') {
          // If Sun King gets staggered mid-conjure, dissipate unlaunched swords cleanly!
          boss.sunSwords.splice(i, 1);
          continue;
        }
        // Hover in a regal golden fan arc above The Sun King's shoulders
        const span = 2.05;
        const ox = Math.sin(sw.fanAngle) * span;
        const oy = 3.15 + Math.cos(sw.fanAngle) * 0.78;
        const oz = -0.35;
        sw.x = boss.x + rightX * ox + fwdX * oz;
        sw.y = oy;
        sw.z = boss.z + rightZ * ox + fwdZ * oz;

        if (t >= sw.launchAt - sw.aimLead && sw.phase === 'conjure') {
          sw.phase = 'aim';
          // Lock onto player's current position cleanly at aim start!
          sw.tx = player.x;
          sw.tz = player.z;
          const dx = sw.tx - sw.x;
          const dz = sw.tz - sw.z;
          const dy = 1.05 - sw.y;
          const hDist = Math.max(0.5, Math.hypot(dx, dz));
          sw.yaw = Math.atan2(dx, dz);
          sw.pitch = Math.atan2(-dy, hDist);
        } else if (sw.phase === 'conjure') {
          const dx = player.x - sw.x;
          const dz = player.z - sw.z;
          sw.yaw = Math.atan2(dx, dz);
          sw.pitch = 0.22;
        }

        if (t >= sw.launchAt) {
          sw.phase = 'fly';
          sw.life = 0;
          const dx = sw.tx - sw.x;
          const dy = 1.02 - sw.y;
          const dz = sw.tz - sw.z;
          const len = Math.max(0.5, Math.hypot(dx, dy, dz));
          sw.vx = (dx / len) * DAWN.speed;
          sw.vy = (dy / len) * DAWN.speed;
          sw.vz = (dz / len) * DAWN.speed;
          Audio.playSunSwordLaunch();
          if (api) api.spawnSparks(sw.x, sw.y, sw.z, 8, 0xffd26a, 3, 8, 2.3);
        }
      } else if (sw.phase === 'fly') {
        sw.life += dt;
        sw.x += sw.vx * dt;
        sw.y += sw.vy * dt;
        sw.z += sw.vz * dt;
        // Clamp above floor slightly so swords glide smoothly past the player before expiring
        if (sw.y < 0.92 && !sw.deflected) {
          sw.y = 0.92;
          sw.vy = 0;
          sw.pitch = 0;
        }
        const r = Math.hypot(sw.x, sw.z);
        if (sw.life >= sw.maxLife || r > 22.0 || sw.y > 12.0 || sw.hitPlayer) {
          boss.sunSwords.splice(i, 1);
        }
      }
    }
  },

  update(boss, player, dt, api) {
    boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    boss.perilousFlashTimer = Math.max(0, boss.perilousFlashTimer - dt);
    boss.aoeFlashTimer = Math.max(0, boss.aoeFlashTimer - dt);
    boss.hiltFlashTimer = Math.max(0, boss.hiltFlashTimer - dt);
    boss.feintGlintTimer = Math.max(0, boss.feintGlintTimer - dt);
    boss.flareCooldown = Math.max(0, boss.flareCooldown - dt);
    boss.dawnCooldown = Math.max(0, boss.dawnCooldown - dt);
    boss.leapCooldown = Math.max(0, boss.leapCooldown - dt);
    boss.cinderCooldown = Math.max(0, boss.cinderCooldown - dt);

    if (boss.playerProfile) {
      boss.playerProfile.clock += dt;
    }

    // Update flying conjured Blade of Dawn swords even after boss finishes flourish!
    this.updateSunSwords(boss, player, dt, api);

    if (boss.state === 'dead') {
      boss.stateTimer += dt;
      return;
    }

    // Posture decay after 3.0s idle
    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
      boss.postureIdleTimer += dt;
      if (boss.postureIdleTimer >= SK.postureDecayDelay && boss.posture > 0) {
        boss.posture = Math.max(0, boss.posture - SK.postureDecayRate * dt);
      }
    }

    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const dist = Math.hypot(dx, dz);
    const toPlayerYaw = Math.atan2(dx, dz);

    if (boss.state === 'intro') {
      boss.stateTimer += dt;
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.0);
      if (boss.stateTimer >= 0.45) {
        boss.state = 'idle';
        boss.stateTimer = 0;
        boss.idleDuration = 0.42;
      }
      return;
    }

    if (boss.state === 'stagger') {
      boss.stateTimer += dt;
      boss.vx *= Math.pow(0.05, dt);
      boss.vz *= Math.pow(0.05, dt);
      boss.x += boss.vx * dt;
      boss.z += boss.vz * dt;
      clampToArena(boss);
      if (boss.stateTimer >= SK.staggerDuration) {
        boss.posture = Math.round(boss.maxPosture * 0.25);
        this.finishAttack(boss);
      }
      return;
    }

    if (boss.state === 'deathblow_victim') {
      boss.stateTimer += dt;
      return;
    }

    if (boss.state === 'idle') {
      boss.stateTimer += dt;
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.8);

      // Fast aggressive physical stride (NO teleporting!)
      const walkSpd = boss.frenzy ? SK.frenzyWalkSpeed : SK.walkSpeed;
      const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
      const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
      let mvX = 0, mvZ = 0;
      if (dist > 3.6) {
        mvX = fwdX * walkSpd + rightX * boss.strafeDir * 1.1;
        mvZ = fwdZ * walkSpd + rightZ * boss.strafeDir * 1.1;
      } else {
        mvX = rightX * boss.strafeDir * SK.strafeSpeed + fwdX * (dist > 2.6 ? 1.5 : -0.6);
        mvZ = rightZ * boss.strafeDir * SK.strafeSpeed + fwdZ * (dist > 2.6 ? 1.5 : -0.6);
      }
      boss.vx = lerp(boss.vx, mvX, Math.min(1, dt * 10));
      boss.vz = lerp(boss.vz, mvZ, Math.min(1, dt * 10));
      boss.x += boss.vx * dt;
      boss.z += boss.vz * dt;
      clampToArena(boss);

      if (boss.stateTimer >= boss.idleDuration) {
        const nextMove = this.chooseNextMove(boss, player, dist);
        this.startMove(boss, nextMove, player);
      }
      return;
    }

    if (boss.state !== 'attack') return;

    boss.stateTimer += dt;
    const t = boss.stateTimer;
    const tm = boss.moveTimings;
    const m = boss.moveId;
    boss.activeAttack = null;
    boss.sweepPreview = null;

    /* --- Move 1: 3-Hit Sweeping Fire-Sword Combo --- */
    if (m === 'sun_combo') {
      const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
      if (t < tm.w1) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.5);
        if (t > tm.w1 * 0.55) {
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.5, halfAngle: 1.48, kind: 'sweep', dir: 1, progress: (t - tm.w1 * 0.55) / (tm.w1 * 0.45) };
        }
      } else if (t < tm.a1End) {
        if (!boss.fired.h1) {
          boss.fired.h1 = true;
          boss.fired.h1Id = this.nextSwingId(boss);
          Audio.playSunSwing(false);
        }
        boss.x += fwdX * 4.5 * dt; boss.z += fwdZ * 4.5 * dt; clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.h1Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.5, halfAngle: 1.48,
          damage: SK.damage.sweep1, postureOnDeflect: SK.postureOnDeflect.light, weight: 'light'
        };
      } else if (t < tm.w2End) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.5);
        const f = (t - tm.a1End) / Math.max(0.05, tm.w2End - tm.a1End);
        if (f > 0.45) {
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.6, halfAngle: 1.48, kind: 'sweep', dir: -1, progress: (f - 0.45) / 0.55 };
        }
      } else if (t < tm.a2End) {
        if (!boss.fired.h2) {
          boss.fired.h2 = true;
          boss.fired.h2Id = this.nextSwingId(boss);
          Audio.playSunSwing(false);
        }
        boss.x += fwdX * 5.2 * dt; boss.z += fwdZ * 5.2 * dt; clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.h2Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.6, halfAngle: 1.48,
          damage: SK.damage.sweep2, postureOnDeflect: SK.postureOnDeflect.medium, weight: 'medium'
        };
      } else if (t < tm.w3End) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
        const f = (t - tm.a2End) / Math.max(0.05, tm.w3End - tm.a2End);
        if (f > 0.42) {
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.8, halfAngle: 1.25, kind: 'cleave', width: 1.35, progress: (f - 0.42) / 0.58 };
        }
      } else if (t < tm.a3End) {
        if (!boss.fired.h3) {
          boss.fired.h3 = true;
          boss.fired.h3Id = this.nextSwingId(boss);
          Audio.playSunSwing(true);
          if (api) {
            api.triggerShake(0.24, 0.18);
            api.spawnSparks(boss.x + fwdX * 2.4, 0.35, boss.z + fwdZ * 2.4, 16, 0xffaa38, 4, 12, 2.5);
            api.spawnCrackDecal(boss.x + fwdX * 2.6, boss.z + fwdZ * 2.6, 2.2, true);
          }
        }
        boss.x += fwdX * 5.8 * dt; boss.z += fwdZ * 5.8 * dt; clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.h3Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.8, halfAngle: 1.15,
          damage: SK.damage.sweep3, postureOnDeflect: SK.postureOnDeflect.heavy, weight: 'heavy'
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    /* --- Move 2: Gwyn-Style Physical Sprint Slash (ZERO teleporting!) --- */
    if (m === 'sprint_slash') {
      if (t < tm.runDur) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
        const spd = dist > 2.4 ? (boss.frenzy ? 14.5 : 13.0) : 4.0;
        boss.vx = fwdX * spd;
        boss.vz = fwdZ * spd;
        boss.x += boss.vx * dt;
        boss.z += boss.vz * dt;
        clampToArena(boss);
        if (Math.random() < 0.45 && api) {
          api.spawnSparks(boss.x, 0.35, boss.z, 2, 0xffb848, 2, 6, 2.2);
        }
      } else if (t < tm.windEnd) {
        boss.isDashing = false;
        boss.vx *= Math.pow(0.08, dt); boss.vz *= Math.pow(0.08, dt);
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.0);
        const p = (t - tm.runDur) / Math.max(0.05, tm.windEnd - tm.runDur);
        boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.7, halfAngle: 1.45, kind: 'sweep', dir: 1, progress: p };
      } else if (t < tm.actEnd) {
        if (!boss.fired.slash) {
          boss.fired.slash = true;
          boss.fired.slashId = this.nextSwingId(boss);
          Audio.playSunSwing(true);
        }
        const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
        boss.x += fwdX * 6.2 * dt; boss.z += fwdZ * 6.2 * dt; clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.slashId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.7, halfAngle: 1.45,
          damage: SK.damage.sprintSlash, postureOnDeflect: SK.postureOnDeflect.heavy, weight: 'heavy'
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    /* --- Special #1: Solar Flare AOE (Roll-Only 6.2 m x 6.0 m Blazing Dome!) --- */
    if (m === 'solar_flare') {
      if (t < tm.windup) {
        boss.telegraphType = 'aoe';
        boss.telegraphIntensity = clamp(t / tm.windup, 0, 1);
        const flash = t >= tm.flash;
        if (!boss.fired.flash && flash) {
          boss.fired.flash = true;
          boss.aoeFlashTimer = FLARE.flashLead;
          Audio.playAoeFlash();
        }
        if (Math.random() < 0.5 && api) {
          api.spawnInwardSparks(boss.x, 1.6, boss.z, FLARE.radius, 2, 0xffaa38);
        }
        boss.solarFlareState = {
          x: boss.x, z: boss.z, radius: FLARE.radius, height: FLARE.height,
          phase: 'windup', progress: clamp(t / tm.windup, 0, 1), flashActive: flash
        };
      } else if (t < tm.actEnd) {
        if (!boss.fired.erupt) {
          boss.fired.erupt = true;
          boss.fired.flareId = this.nextSwingId(boss);
          Audio.playSolarFlareErupt();
          if (api) {
            api.triggerShake(0.40, 0.30);
            api.spawnSparks(boss.x, 1.8, boss.z, 32, 0xffae34, 6, 16, 2.8);
            api.spawnRing(boss.x, 0.18, boss.z, 0.8, FLARE.radius, 0xff9224, 0.38, true);
            api.spawnCrackDecal(boss.x, boss.z, 3.6, true);
          }
          boss.fired.flareHitApplied = false;
        }
        boss.solarFlareState = {
          swingId: boss.fired.flareId,
          x: boss.x, z: boss.z, radius: FLARE.radius, height: FLARE.height,
          phase: 'erupt', progress: clamp((t - tm.windup) / FLARE.activeDuration, 0, 1),
          damage: FLARE.damage,
          hitApplied: boss.fired.flareHitApplied,
          unparryable: true, unblockable: true, unjumpable: true
        };
      } else {
        boss.solarFlareState = null;
        boss.wantsCameraPullback = false;
        boss.telegraphType = null;
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    /* --- Special #2: Blade of Dawn (5 / 7 Conjured Deflectable Fire Swords!) --- */
    if (m === 'blade_of_dawn') {
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 5.0);
      if (t >= tm.launchTimes[tm.launchTimes.length - 1]) {
        boss.wantsCameraPullback = false;
        boss.inRecovery = true;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    /* --- Special #3: Sunfall Leap Slam -> 30 m x 1.10 m x 0.78 m Jumpable Fire Line! --- */
    if (m === 'sunfall_leap') {
      if (t < tm.crouch) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.0);
        boss.moveOpts.startX = boss.x;
        boss.moveOpts.startZ = boss.z;
        boss.moveOpts.targetX = player.x;
        boss.moveOpts.targetZ = player.z;
      } else if (t < tm.landAt) {
        // Physical parabolic leap arc toward locked target (ZERO teleporting!)
        if (!boss.fired.jumped) {
          boss.fired.jumped = true;
          Audio.playJumpTakeoff();
          if (api) api.spawnSmoke(boss.x, boss.z, 6, 0.8, 1.3, 0xd8be8e);
        }
        const p = clamp((t - tm.crouch) / tm.leapDur, 0, 1);
        // Track slightly for first 35% of flight, then commit cleanly
        if (p < 0.35) {
          boss.moveOpts.targetX = lerp(boss.moveOpts.targetX, player.x, Math.min(1, dt * 4.5));
          boss.moveOpts.targetZ = lerp(boss.moveOpts.targetZ, player.z, Math.min(1, dt * 4.5));
        }
        const tx = boss.moveOpts.targetX, tz = boss.moveOpts.targetZ;
        // Land slightly short of player's exact toes so leap doesn't overlap player body
        const ldx = tx - boss.moveOpts.startX;
        const ldz = tz - boss.moveOpts.startZ;
        const lDist = Math.hypot(ldx, ldz);
        const stopFrac = lDist > 2.2 ? (lDist - 1.65) / lDist : 0.4;
        const destX = boss.moveOpts.startX + ldx * stopFrac;
        const destZ = boss.moveOpts.startZ + ldz * stopFrac;

        boss.x = lerp(boss.moveOpts.startX, destX, p);
        boss.z = lerp(boss.moveOpts.startZ, destZ, p);
        boss.y = 4 * LEAP.apexHeight * p * (1 - p);
        boss.grounded = false;
        boss.yaw = turnToward(boss.yaw, Math.atan2(player.x - boss.x, player.z - boss.z), dt * 6.0);
        clampToArena(boss);
      } else if (t < tm.lineEnd) {
        boss.y = 0;
        boss.grounded = true;
        if (!boss.fired.landed) {
          boss.fired.landed = true;
          boss.fired.slamId = this.nextSwingId(boss);
          boss.fired.lineId = this.nextSwingId(boss);
          boss.fired.lineHitApplied = false;
          // Lock the arena-wide Fire Line direction directly through the player on impact!
          const lYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
          boss.yaw = lYaw;
          boss.moveOpts.lineYaw = lYaw;
          boss.moveOpts.lineDirX = Math.sin(lYaw);
          boss.moveOpts.lineDirZ = Math.cos(lYaw);
          boss.moveOpts.lineOX = boss.x;
          boss.moveOpts.lineOZ = boss.z;
          Audio.playJumpLand(true);
          Audio.playSunSwing(true);
          if (api) {
            api.triggerShake(0.36, 0.26);
            api.spawnSparks(boss.x, 0.3, boss.z, 24, 0xffaa38, 5, 14, 2.7);
            api.spawnCrackDecal(boss.x, boss.z, 3.4, true);
            api.spawnRing(boss.x, 0.16, boss.z, 0.5, LEAP.slamRadius, 0xff9a28, 0.30, true);
          }
        }

        // Brief close impact slam window right on touchdown (0.14s)
        if (t < tm.landAt + 0.14) {
          boss.activeAttack = {
            swingId: boss.fired.slamId, type: 'arc', originX: boss.x, originZ: boss.z,
            yaw: boss.yaw, radius: LEAP.slamRadius, halfAngle: Math.PI,
            damage: LEAP.slamDamage, postureOnDeflect: SK.postureOnDeflect.heavy, weight: 'heavy'
          };
        }

        if (t < tm.lineFireAt) {
          const p = clamp((t - tm.landAt) / LEAP.linePreview, 0, 1);
          boss.sunFireLine = {
            swingId: boss.fired.lineId,
            ox: boss.moveOpts.lineOX, oz: boss.moveOpts.lineOZ,
            dirX: boss.moveOpts.lineDirX, dirZ: boss.moveOpts.lineDirZ,
            yaw: boss.moveOpts.lineYaw,
            length: LEAP.lineLength, width: LEAP.lineWidth, halfWidth: LEAP.lineHalfWidth,
            visualHeight: LEAP.lineVisualHeight, hitMaxY: LEAP.lineHitMaxY,
            phase: 'preview', progress: p, frontDist: 0,
            damage: LEAP.lineDamage, hitApplied: false,
            unparryable: true, unblockable: true, jumpable: true
          };
        } else {
          if (!boss.fired.lineBoom) {
            boss.fired.lineBoom = true;
            Audio.playSunFireLine();
            if (api) api.triggerShake(0.28, 0.24);
          }
          const actT = Math.max(0, t - tm.lineFireAt);
          const actP = clamp(actT / LEAP.lineActiveDuration, 0, 1);
          boss.sunFireLine = {
            swingId: boss.fired.lineId,
            ox: boss.moveOpts.lineOX, oz: boss.moveOpts.lineOZ,
            dirX: boss.moveOpts.lineDirX, dirZ: boss.moveOpts.lineDirZ,
            yaw: boss.moveOpts.lineYaw,
            length: LEAP.lineLength, width: LEAP.lineWidth, halfWidth: LEAP.lineHalfWidth,
            visualHeight: LEAP.lineVisualHeight, hitMaxY: LEAP.lineHitMaxY,
            phase: 'active', progress: actP,
            frontDist: actT * LEAP.lineSpeed,
            damage: LEAP.lineDamage,
            hitApplied: boss.fired.lineHitApplied,
            unparryable: true, unblockable: true, jumpable: true
          };
        }
      } else {
        boss.sunFireLine = null;
        boss.wantsCameraPullback = false;
        boss.wantsJumpCue = false;
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    /* --- Special #4: Pillars of Cinder (Sword Plunge -> 6 / 9 Spaced 8.5 m Fire Columns!) --- */
    if (m === 'pillars_of_cinder') {
      const pillars = boss.moveOpts.pillars || [];
      if (t < tm.windup) {
        boss.telegraphType = 'aoe';
        boss.telegraphIntensity = clamp(t / tm.windup, 0, 1);
        const flash = t >= tm.flash;
        if (!boss.fired.plungeHit && t >= 0.28) {
          boss.fired.plungeHit = true;
          Audio.playJumpLand(true);
          if (api) {
            api.triggerShake(0.24, 0.18);
            api.spawnCrackDecal(boss.x + Math.sin(boss.yaw) * 0.9, boss.z + Math.cos(boss.yaw) * 0.9, 2.4, true);
          }
        }
        if (!boss.fired.flash && flash) {
          boss.fired.flash = true;
          boss.aoeFlashTimer = CINDER.flashLead;
          Audio.playAoeFlash();
        }
        boss.cinderWave = {
          pillars,
          phase: 'preview',
          progress: clamp(t / tm.windup, 0, 1),
          flashActive: flash,
          visualHeight: CINDER.visualHeight,
          hitMaxY: CINDER.hitMaxY,
          hitForgiveness: CINDER.hitForgiveness,
          damage: CINDER.damage,
          hitApplied: false
        };
      } else if (t < tm.eruptEnd) {
        if (!boss.fired.erupt) {
          boss.fired.erupt = true;
          boss.fired.cinderId = this.nextSwingId(boss);
          boss.fired.cinderHitApplied = false;
          Audio.playCinderErupt();
          if (api) {
            api.triggerShake(0.36, 0.28);
            for (let i = 0; i < pillars.length; i++) {
              api.spawnSparks(pillars[i].x, 0.8, pillars[i].z, 6, 0xffaa34, 4, 12, 2.6);
            }
          }
        }
        boss.cinderWave = {
          swingId: boss.fired.cinderId,
          pillars,
          phase: 'erupt',
          progress: clamp((t - tm.windup) / CINDER.activeDuration, 0, 1),
          flashActive: false,
          visualHeight: CINDER.visualHeight,
          hitMaxY: CINDER.hitMaxY,
          hitForgiveness: CINDER.hitForgiveness,
          damage: CINDER.damage,
          hitApplied: boss.fired.cinderHitApplied,
          unparryable: true, unblockable: true, unjumpable: true
        };
      } else {
        boss.cinderWave = null;
        boss.wantsCameraPullback = false;
        boss.telegraphType = null;
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
    }
  }
};

registerBoss('sun_king', SunKingBoss);
export { SunKingBoss };
