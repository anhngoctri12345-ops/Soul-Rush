/* ==========================================================================
   Soul Rush 3D — Bosses V–VIII: Rebalanced 1-Phase Rival Hero Bosses
   All 4 rival bosses use tight live swept weapon-segment hitboxes (via engine)
   and fair, readable recovery openings:
     V.   Shadow Shinobi  (800 HP, 1.00x) — 2-3 hit readable combos, NO auto
          post-combo shockwave, NEW Wide Horizon Sweep (jumpable/rollable)!
     VI.  Scarred Vanguard (1180 HP, 0.85x) — 1H oversized sword, Big Slam
          Shockwaves, Jump Slam -> Line Shockwave, 7-Consecutive Parryable Flurry!
     VII. The Nobody      (980 HP, 0.95x) — Dual cyan blades, slower 2-3 hit
          combos + long recovery, Shockwave Slam, NEW Multi-Dash Arena Slashes!
     VIII. The Crow       (1060 HP, 0.92x) — Lengthened 2H halberd, streamlined
          4-behavior kit: Chain-Tracking Jump Slam, Ground Shockwaves,
          3 Homing Feather Tornadoes & Aerial Arena Sweep!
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
  const limit = (CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA.walkRadius) - 0.35;
  if (r > limit) {
    const s = limit / r;
    ent.x *= s;
    ent.z *= s;
  }
}

const RIVAL_DEFS = {
  boss_shinobi: {
    id: 'boss_shinobi', fighterType: 'shinobi', number: 5,
    name: 'Shadow Shinobi', shortName: 'V · Shadow Shinobi', arenaTheme: 'temple',
    eyebrow: 'RIVAL DUEL · BOSS V', titleSub: 'MASTER OF THE ASH BLADE · ONE PHASE',
    flavor: 'Parry the steel. Leap the Wide Horizon Sweep.',
    victoryTitle: 'SHADOW SEVERED', victorySub: 'The Ash Blade Falls Silent',
    cfg: CONFIG.RIVALS.boss_shinobi
  },
  boss_vanguard: {
    id: 'boss_vanguard', fighterType: 'vanguard', number: 6,
    name: 'Scarred Vanguard', shortName: 'VI · Scarred Vanguard', arenaTheme: 'sanctuary',
    eyebrow: 'RIVAL DUEL · BOSS VI', titleSub: 'COLOSSAL SLAB EXECUTIONER · ONE PHASE',
    flavor: 'Parry the 7-Hit Flurry. Leap the Shatter Waves.',
    victoryTitle: 'VANGUARD BROKEN', victorySub: 'The Colossal Slab Rests in Ash',
    cfg: CONFIG.RIVALS.boss_vanguard
  },
  boss_nobody: {
    id: 'boss_nobody', fighterType: 'nobody', number: 7,
    name: 'The Nobody', shortName: 'VII · The Nobody', arenaTheme: 'rooftop',
    eyebrow: 'RIVAL DUEL · BOSS VII', titleSub: 'GLITCH PHANTOM Ø · ONE PHASE',
    flavor: 'Deflect the shurikens. Slip the Multi-Dash Rails.',
    victoryTitle: 'SIGNAL TERMINATED', victorySub: 'Glitch Phantom Erased',
    cfg: CONFIG.RIVALS.boss_nobody
  },
  boss_crow: {
    id: 'boss_crow', fighterType: 'crow', number: 8,
    name: 'The Crow', shortName: 'VIII · The Crow', arenaTheme: 'sun_realm',
    eyebrow: 'RIVAL DUEL · BOSS VIII', titleSub: 'REAPER OF THE PALE SKY · ONE PHASE',
    flavor: 'Roll the Homing Tornadoes. Slip the Aerial Sweep.',
    victoryTitle: 'FEATHERS SCATTERED', victorySub: 'The Pale Reaper Grounded',
    cfg: CONFIG.RIVALS.boss_crow
  }
};

function createRivalBossModule(def) {
  const RC = def.cfg;
  const fType = def.fighterType;

  return {
    meta: {
      id: def.id, isRivalBoss: true, fighterType: fType, number: def.number,
      name: def.name, shortName: def.shortName, arenaTheme: def.arenaTheme,
      eyebrow: def.eyebrow, titleSub: def.titleSub, flavor: def.flavor,
      singlePhase: true,
      victoryTitle: def.victoryTitle, victorySub: def.victorySub,
      phase2Subtitle: '', phase3Subtitle: '',
      maxHp: RC.maxHp, maxPosture: RC.maxPosture, radius: RC.radius
    },

    createState() {
      return {
        id: def.id, isRivalBoss: true, fighterType: fType,
        x: CONFIG.ARENA.bossSpawn.x, y: 0, z: CONFIG.ARENA.bossSpawn.z - 0.6,
        vx: 0, vy: 0, vz: 0, grounded: true, yaw: 0,

        hp: RC.maxHp, maxHp: RC.maxHp,
        posture: 0, maxPosture: RC.maxPosture, postureIdleTimer: 0, phase: 1,
        visualScale: RC.scale, scaleFactor: RC.scale, radius: RC.radius,

        state: 'intro', guardStance: fType, stateTimer: 0, idleDuration: 0.45, strafeDir: 1,

        moveId: null, moveTimings: {}, moveOpts: {}, fired: {},
        swingSeq: 22000 + def.number * 1000,
        activeAttack: null, swordSheathed: false, isDashing: false,
        hitFlash: 0, inRecovery: false,

        guardCounterArmed: false, guardCounterTriggered: false,
        rivalChainState: null,
        bossShurikens: [],
        featherTornadoes: [],
        sunFireLine: null,
        spinAngle: 0,

        telegraphType: null, telegraphIntensity: 0,
        perilousFlashTimer: 0, aoeFlashTimer: 0, hiltFlashTimer: 0, feintGlintTimer: 0,
        aoeTelegraph: null, dashCorridor: null, sweepPreview: null,
        wantsCameraPullback: false, wantsJumpCue: false,

        hazards: [], lastMoves: [],
        specialCooldown: 2.8, leapCooldown: 3.0, counterCooldown: 3.0,

        playerProfile: {
          clock: 0, hugTimer: 0, parryTimestamps: [], parrySpamRate: 0,
          preferredSide: 0, gourdHabit: 0, lastBranch: 'none', adaptReason: 'rebalanced 1-phase rival'
        }
      };
    },

    nextSwingId(boss) { boss.swingSeq += 1; return boss.swingSeq; },
    getTempo() { return RC.tempo; },
    setPhaseImmediate() {},

    hasHyperArmor(boss) {
      if (boss.state !== 'attack' || boss.inRecovery || boss.state === 'dead') return false;
      if (fType === 'vanguard') return true;
      return boss.moveId === 'shinobi_wide_sweep' || boss.moveId === 'nobody_multi_dash' ||
             boss.moveId === 'crow_chain_slam' || boss.moveId === 'crow_tornado_spin' || boss.moveId === 'crow_aerial_sweep';
    },

    isMajorWindup(boss) { return false; },

    recordParryTap(boss) {
      if (!boss || !boss.playerProfile) return;
      const prof = boss.playerProfile;
      prof.parryTimestamps.push(prof.clock);
      while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < prof.clock - 3.6) prof.parryTimestamps.shift();
      prof.parrySpamRate = prof.parryTimestamps.length;
    },

    recordPlayerDodge(boss, dirX, dirZ) {
      if (!boss || !boss.playerProfile) return;
      const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
      boss.playerProfile.preferredSide = clamp(boss.playerProfile.preferredSide * 0.65 + (dirX * rightX + dirZ * rightZ) * 0.65, -1, 1);
    },

    recordGourdUse(boss) {
      if (!boss || !boss.playerProfile) return;
      boss.playerProfile.gourdHabit += 1;
    },

    applyDamage(boss, rawDamage, postureGain, dist, api) {
      if (boss.state === 'dead') return { actualDamage: 0, invulnerable: true, armorResisted: false };
      const prevHp = boss.hp;
      const actualDamage = Math.max(1, Math.round(Math.max(0, rawDamage)));
      boss.hp = Math.min(prevHp, Math.max(0, prevHp - actualDamage));
      boss.hitFlash = 0.12;
      boss.postureIdleTimer = 0;
      if (boss.hp <= 0) return { actualDamage, invulnerable: false, armorResisted: false };
      if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
        boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
        if (boss.posture >= boss.maxPosture && boss.hp > 0) this.enterStagger(boss, api);
      }
      return { actualDamage, invulnerable: false, armorResisted: false };
    },

    onDeflected(boss, postureGain, api) {
      boss.postureIdleTimer = 0;
      boss.hitFlash = 0.08;
      if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim' && boss.state !== 'dead') {
        boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
        if (boss.posture >= boss.maxPosture && boss.hp > 0) this.enterStagger(boss, api);
      }
    },

    clearAttackFlags(boss) {
      boss.moveId = null; boss.moveOpts = {}; boss.activeAttack = null;
      boss.inRecovery = false; boss.guardCounterArmed = false; boss.guardCounterTriggered = false;
      boss.rivalChainState = null; boss.sunFireLine = null;
      boss.telegraphType = null; boss.telegraphIntensity = 0;
      boss.perilousFlashTimer = 0; boss.aoeFlashTimer = 0; boss.hiltFlashTimer = 0; boss.feintGlintTimer = 0;
      boss.aoeTelegraph = null; boss.dashCorridor = null; boss.sweepPreview = null;
      boss.isDashing = false; boss.wantsCameraPullback = false; boss.wantsJumpCue = false;
      boss.spinAngle = 0; boss.y = 0; boss.vy = 0; boss.grounded = true;
    },

    enterStagger(boss, api) {
      this.clearAttackFlags(boss);
      boss.state = 'stagger'; boss.stateTimer = 0; boss.inRecovery = true;
      boss.vx = -Math.sin(boss.yaw) * 2.0; boss.vz = -Math.cos(boss.yaw) * 2.0;
      if (api) api.onBossStagger();
    },

    enterDeathblowVictim(boss) {
      this.clearAttackFlags(boss);
      boss.bossShurikens.length = 0; boss.featherTornadoes.length = 0;
      boss.state = 'deathblow_victim'; boss.stateTimer = 0; boss.inRecovery = true;
      boss.vx = 0; boss.vz = 0;
    },

    exitDeathblowVictim(boss) {
      boss.posture = 0; boss.postureIdleTimer = 0;
      if (boss.hp <= 0) { this.enterDead(boss); return; }
      this.finishAttack(boss);
    },

    enterDead(boss) {
      this.clearAttackFlags(boss);
      boss.bossShurikens.length = 0; boss.featherTornadoes.length = 0;
      boss.state = 'dead'; boss.stateTimer = 0;
      boss.vx = 0; boss.vz = 0; boss.hazards = [];
    },

    finishAttack(boss) {
      this.clearAttackFlags(boss);
      boss.state = 'idle'; boss.stateTimer = 0;
      boss.idleDuration = RC.idleRange[0] + Math.random() * (RC.idleRange[1] - RC.idleRange[0]);
      boss.strafeDir = Math.random() < 0.5 ? 1 : -1;
    },

    startMove(boss, moveId, player, opts = {}) {
      this.clearAttackFlags(boss);
      boss.state = 'attack'; boss.moveId = moveId; boss.moveOpts = Object.assign({}, opts);
      boss.stateTimer = 0; boss.fired = {}; boss.vx = 0; boss.vz = 0;

      const dx = player.x - boss.x, dz = player.z - boss.z;
      const toPlayerYaw = Math.atan2(dx, dz);
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, 1.8);
      const inv = 1 / RC.tempo;
      boss.lastMoves.push(moveId);
      if (boss.lastMoves.length > 4) boss.lastMoves.shift();

      /* --- V. SHADOW SHINOBI (Readable 2-3 hit combos, NO auto post-combo shockwave, Wide Horizon Sweep!) --- */
      if (moveId === 'shadow_flurry') {
        const do3rd = opts.force3rd !== undefined ? opts.force3rd : (Math.random() < 0.65);
        boss.moveOpts.do3rd = do3rd;
        const w1 = 0.42 * inv, a1 = 0.13;
        const w2 = 0.40 * inv, a2 = 0.13;
        const t1 = w1 + a1, t2 = t1 + w2 + a2;
        if (do3rd) {
          const w3 = 0.46 * inv, a3 = 0.14;
          const t3 = t2 + w3 + a3;
          boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, w3End: t2 + w3, a3End: t3, end: t3 + 1.15 };
        } else {
          boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, end: t2 + 1.00 };
        }
        return;
      }
      if (moveId === 'shinobi_ichimonji') {
        const w1 = 0.56 * inv, a1 = 0.14;
        const w2 = 0.44 * inv, a2 = 0.14;
        const t1 = w1 + a1, t2 = t1 + w2 + a2;
        boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, end: t2 + 1.18 };
        return;
      }
      if (moveId === 'shinobi_thrust') {
        const hop = 0.20, wind = 0.42, act = 0.15;
        boss.moveTimings = { hop, windEnd: hop + wind, actEnd: hop + wind + act, end: hop + wind + act + 1.05 };
        boss.perilousFlashTimer = 0.48;
        Audio.playPerilousChime();
        return;
      }
      if (moveId === 'shinobi_wide_sweep') {
        // 0.86s coiled crouch wind-up + ground sweep preview -> 1 arena-wide jumpable/rollable horizontal wave!
        const wind = 0.86, act = 0.18;
        boss.moveTimings = { wind, actEnd: wind + act, end: wind + act + 0.96 };
        boss.specialCooldown = 3.0;
        boss.wantsJumpCue = true;
        Audio.playAoeCharge(wind);
        return;
      }

      /* --- VI. SCARRED VANGUARD (0.98x, 1H Big Sword, Big Slam Shockwaves, Jump Slam -> Line, 7-Hit Parryable Flurry!) --- */
      if (moveId === 'vanguard_chain') {
        const w1 = 0.46 * inv, a1 = 0.15;
        const w2 = 0.44 * inv, a2 = 0.15;
        const w3 = 0.58 * inv, a3 = 0.17; // Big overhead slam w/ radial ground shockwave!
        const t1 = w1 + a1, t2 = t1 + w2 + a2, t3 = t2 + w3 + a3;
        boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, w3End: t2 + w3, a3End: t3, end: t3 + 1.02 };
        return;
      }
      if (moveId === 'vanguard_jump_line') {
        // Parabolic Jump Slam -> Straight-Line Ground Shockwave (hitMaxY <= 0.80 m!)
        const leap = 0.58, landEnd = leap + 0.16, lineFire = landEnd + 0.22, lineEnd = lineFire + 0.72;
        boss.moveTimings = { leap, landEnd, lineFire, lineEnd, end: lineEnd + 0.94 };
        boss.moveOpts.startX = boss.x; boss.moveOpts.startZ = boss.z;
        boss.moveOpts.targetX = player.x; boss.moveOpts.targetZ = player.z;
        boss.leapCooldown = 2.9;
        boss.wantsJumpCue = true;
        return;
      }
      if (moveId === 'vanguard_flurry_7') {
        // Rhythmic 7-Consecutive Parryable Flurry (~0.36s readable steel beats between all 7 hits + 1.10s recovery!)
        const beats = [];
        let cursor = 0.38;
        for (let i = 0; i < 7; i++) {
          const gap = i === 6 ? 0.38 : 0.26;
          const act = i === 6 ? 0.16 : 0.12;
          beats.push({ start: cursor, end: cursor + act });
          cursor += act + gap;
        }
        boss.moveTimings = { beats, end: cursor + 1.10 };
        boss.moveOpts.hitIdx = 0;
        boss.specialCooldown = 3.6;
        Audio.playFlurryBurst();
        return;
      }
      if (moveId === 'vanguard_bullrush') {
        const runDur = 0.52 * inv, wind = 0.30 * inv, act = 0.16;
        boss.moveTimings = { runDur, windEnd: runDur + wind, actEnd: runDur + wind + act, end: runDur + wind + act + 0.86 };
        boss.isDashing = true;
        Audio.playGreatswordSwing(false);
        return;
      }

      /* --- VII. THE NOBODY (1.12x, Dual Cyan Blades, 2-3 hit combos, Shockwave Slam, Multi-Dash Slashes!) --- */
      if (moveId === 'nobody_neon_chain') {
        const do3rd = opts.force3rd !== undefined ? opts.force3rd : (Math.random() < 0.72);
        boss.moveOpts.do3rd = do3rd;
        const w1 = 0.34 * inv, a1 = 0.12;
        const w2 = 0.32 * inv, a2 = 0.12;
        const t1 = w1 + a1, t2 = t1 + w2 + a2;
        if (do3rd) {
          const w3 = 0.38 * inv, a3 = 0.14;
          const t3 = t2 + w3 + a3;
          boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, w3End: t2 + w3, a3End: t3, end: t3 + 0.90 };
        } else {
          boss.moveTimings = { w1, a1End: t1, w2End: t1 + w2, a2End: t2, end: t2 + 0.80 };
        }
        return;
      }
      if (moveId === 'nobody_shuriken_rush') {
        const throwAt = 0.22, dashEnd = 0.50, windEnd = 0.78, actEnd = 0.92;
        boss.moveTimings = { throwAt, dashEnd, windEnd, actEnd, end: actEnd + 0.86 };
        boss.specialCooldown = 3.0;
        return;
      }
      if (moveId === 'nobody_glitch_dive') {
        // Shockwave Slam (hitMaxY <= 0.80 m, jumpable/rollable!)
        const leap = 0.52, landEnd = leap + 0.16;
        boss.moveTimings = { leap, landEnd, end: landEnd + 0.90 };
        boss.moveOpts.startX = boss.x; boss.moveOpts.startZ = boss.z;
        boss.moveOpts.targetX = player.x; boss.moveOpts.targetZ = player.z;
        boss.leapCooldown = 2.8;
        boss.wantsJumpCue = true;
        return;
      }
      if (moveId === 'nobody_multi_dash') {
        // 3-4 Brisk Dash Slashes across the arena: each locks thin cyan rail + hilt flash -> dash -> finite brake -> 0.92s settle!
        const dashCount = opts.dashCount || (Math.random() < 0.5 ? 3 : 4);
        boss.moveOpts.dashCount = dashCount;
        boss.moveOpts.curDash = 0;
        boss.moveOpts.subTimer = 0;
        boss.moveOpts.lockedYaw = toPlayerYaw;
        boss.moveTimings = { lockAt: 0.22, launchAt: 0.40, travelEnd: 0.62, brakeEnd: 0.80, settleDur: 0.92 };
        boss.specialCooldown = 3.4;
        return;
      }

      /* --- VIII. THE CROW (1.08x, Streamlined 4-Behavior Kit ONLY!) --- */
      if (moveId === 'crow_chain_slam') {
        // 1. Chain-Tracking Jump Slam (throws/locks tracking chain -> airborne leap slam + crisp shadow disc!)
        const wind = 0.56, lockAt = 0.34, castEnd = wind + 0.15, zipEnd = castEnd + 0.34, slamEnd = zipEnd + 0.16;
        boss.moveTimings = { wind, lockAt, castEnd, zipEnd, slamEnd, end: slamEnd + 0.94 };
        boss.moveOpts.lockedYaw = toPlayerYaw;
        boss.perilousFlashTimer = 0.46;
        Audio.playPerilousChime();
        return;
      }
      if (moveId === 'crow_shockwave') {
        // 2. Ground Shockwave Attacks (hitMaxY <= 0.80 m, jumpable F / rollable Space!)
        const wind = 0.58, actEnd = wind + 0.16;
        boss.moveTimings = { wind, actEnd, end: actEnd + 0.86 };
        boss.wantsJumpCue = true;
        return;
      }
      if (moveId === 'crow_tornado_spin') {
        // 3. Homing Tornado Spin: flies up & spins violently spawning 3 pooled dark-feather homing tornadoes!
        const riseEnd = 0.42, spinEnd = riseEnd + 0.58;
        boss.moveTimings = { riseEnd, spinEnd, end: spinEnd + 0.94 };
        boss.specialCooldown = 3.2;
        Audio.playCrowDodge();
        return;
      }
      if (moveId === 'crow_aerial_sweep') {
        // 4. Aerial Arena Sweep: flies up, projects straight-lane warning corridor, sweeps horizontally across arena!
        const riseEnd = 0.38, lockAt = 0.62, sweepStart = 0.84, sweepEnd = 1.18;
        boss.moveTimings = { riseEnd, lockAt, sweepStart, sweepEnd, end: sweepEnd + 0.96 };
        boss.moveOpts.lockedYaw = toPlayerYaw;
        boss.leapCooldown = 3.0;
        Audio.playCrowDodge();
      }
    },

    chooseNextMove(boss, player, dist) {
      const last = boss.lastMoves[boss.lastMoves.length - 1];
      if (fType === 'shinobi') {
        if (boss.specialCooldown <= 0 && last !== 'shinobi_wide_sweep' && Math.random() < 0.65) return 'shinobi_wide_sweep';
        if (dist > 5.0 && last !== 'shinobi_thrust') return 'shinobi_thrust';
        const r = Math.random();
        if (r < 0.48) return 'shadow_flurry';
        if (r < 0.78) return 'shinobi_ichimonji';
        return 'shinobi_thrust';
      }
      if (fType === 'vanguard') {
        if (boss.leapCooldown <= 0 && last !== 'vanguard_jump_line' && Math.random() < 0.62) return 'vanguard_jump_line';
        if (boss.specialCooldown <= 0 && last !== 'vanguard_flurry_7' && Math.random() < 0.68) return 'vanguard_flurry_7';
        return dist > 4.6 ? 'vanguard_bullrush' : 'vanguard_chain';
      }
      if (fType === 'nobody') {
        if (boss.specialCooldown <= 0 && last !== 'nobody_multi_dash' && Math.random() < 0.65) return 'nobody_multi_dash';
        if (boss.leapCooldown <= 0 && last !== 'nobody_glitch_dive' && Math.random() < 0.62) return 'nobody_glitch_dive';
        return (dist > 4.0 && Math.random() < 0.50) ? 'nobody_shuriken_rush' : 'nobody_neon_chain';
      }
      // The Crow: STRICTLY ONLY these 4 behaviors, cycling specials rapidly!
      const pool = ['crow_chain_slam', 'crow_shockwave'];
      if (boss.specialCooldown <= 0) pool.push('crow_tornado_spin', 'crow_tornado_spin');
      if (boss.leapCooldown <= 0) pool.push('crow_aerial_sweep', 'crow_aerial_sweep');
      const filtered = pool.filter(m => m !== last);
      const list = filtered.length > 0 ? filtered : pool;
      return list[Math.floor(Math.random() * list.length)];
    },

    updateBossShurikens(boss, dt) {
      if (!boss.bossShurikens || boss.bossShurikens.length === 0) return;
      for (let i = boss.bossShurikens.length - 1; i >= 0; i--) {
        const sh = boss.bossShurikens[i];
        sh.life += dt; sh.x += sh.vx * dt; sh.y += (sh.vy || 0) * dt; sh.z += sh.vz * dt;
        if (sh.deflected) sh.vy -= 14 * dt;
        if (sh.life >= sh.maxLife || sh.hitPlayer || Math.hypot(sh.x, sh.z) > 22.0) boss.bossShurikens.splice(i, 1);
      }
    },

    updateFeatherTornadoes(boss, player, dt) {
      if (!boss.featherTornadoes || boss.featherTornadoes.length === 0) return;
      for (let i = boss.featherTornadoes.length - 1; i >= 0; i--) {
        const tn = boss.featherTornadoes[i];
        tn.life += dt;
        // Smooth capped turn-rate homing toward player!
        const toP = Math.atan2(player.x - tn.x, player.z - tn.z);
        tn.yaw = turnToward(tn.yaw, toP, dt * 1.45);
        tn.x += Math.sin(tn.yaw) * tn.speed * dt;
        tn.z += Math.cos(tn.yaw) * tn.speed * dt;
        if (tn.life >= tn.maxLife || Math.hypot(tn.x, tn.z) > (CONFIG.ARENA.activeRadius || 14.5)) {
          boss.featherTornadoes.splice(i, 1);
        }
      }
    },

    updateHazards(boss, dt) {
      for (let i = boss.hazards.length - 1; i >= 0; i--) {
        const h = boss.hazards[i];
        h.timer = (h.timer || 0) + dt;
        if (h.type === 'low_ripple' || h.type === 'rooftop_shockwave') {
          h.currentRadius += h.speed * dt;
          if (h.currentRadius >= h.maxRadius) boss.hazards.splice(i, 1);
        } else if (h.timer >= (h.duration || 0.4)) {
          boss.hazards.splice(i, 1);
        }
      }
    },

    update(boss, player, dt, api) {
      boss.hitFlash = Math.max(0, boss.hitFlash - dt);
      boss.perilousFlashTimer = Math.max(0, boss.perilousFlashTimer - dt);
      boss.aoeFlashTimer = Math.max(0, boss.aoeFlashTimer - dt);
      boss.hiltFlashTimer = Math.max(0, boss.hiltFlashTimer - dt);
      boss.feintGlintTimer = Math.max(0, boss.feintGlintTimer - dt);
      boss.specialCooldown = Math.max(0, boss.specialCooldown - dt);
      boss.leapCooldown = Math.max(0, boss.leapCooldown - dt);
      boss.counterCooldown = Math.max(0, boss.counterCooldown - dt);
      if (boss.playerProfile) boss.playerProfile.clock += dt;

      this.updateBossShurikens(boss, dt);
      this.updateFeatherTornadoes(boss, player, dt);
      this.updateHazards(boss, dt);

      if (boss.state === 'dead') { boss.stateTimer += dt; return; }

      if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
        boss.postureIdleTimer += dt;
        if (boss.postureIdleTimer >= RC.postureDecayDelay && boss.posture > 0) {
          boss.posture = Math.max(0, boss.posture - RC.postureDecayRate * dt);
        }
      }

      const dx = player.x - boss.x, dz = player.z - boss.z;
      const dist = Math.hypot(dx, dz);
      const toPlayerYaw = Math.atan2(dx, dz);

      if (boss.state === 'intro') {
        boss.stateTimer += dt;
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        if (boss.stateTimer >= 0.40) { boss.state = 'idle'; boss.stateTimer = 0; boss.idleDuration = RC.idleRange[0]; }
        return;
      }
      if (boss.state === 'stagger') {
        boss.stateTimer += dt;
        boss.vx *= Math.pow(0.05, dt); boss.vz *= Math.pow(0.05, dt);
        boss.x += boss.vx * dt; boss.z += boss.vz * dt; clampToArena(boss);
        if (boss.stateTimer >= RC.staggerDuration) {
          boss.posture = Math.round(boss.maxPosture * 0.25);
          this.finishAttack(boss);
        }
        return;
      }
      if (boss.state === 'deathblow_victim') { boss.stateTimer += dt; return; }

      if (boss.state === 'idle') {
        boss.stateTimer += dt;
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
        const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
        const mvX = dist > 3.2 ? (fwdX * RC.walkSpeed + rightX * boss.strafeDir * 1.2) : (rightX * boss.strafeDir * RC.strafeSpeed + fwdX * 0.8);
        const mvZ = dist > 3.2 ? (fwdZ * RC.walkSpeed + rightZ * boss.strafeDir * 1.2) : (rightZ * boss.strafeDir * RC.strafeSpeed + fwdZ * 0.8);
        boss.vx = lerp(boss.vx, mvX, Math.min(1, dt * 10));
        boss.vz = lerp(boss.vz, mvZ, Math.min(1, dt * 10));
        boss.x += boss.vx * dt; boss.z += boss.vz * dt; clampToArena(boss);
        if (boss.stateTimer >= boss.idleDuration) {
          this.startMove(boss, this.chooseNextMove(boss, player, dist), player);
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
      boss.dashCorridor = null;
      boss.rivalChainState = null;

      const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
      const fireHit = (key, range, halfA, dmg, posDef, weight, audioStyle, stepSpd = 4.8, extra = {}) => {
        if (!boss.fired[key]) {
          boss.fired[key] = true;
          boss.fired[`${key}_id`] = this.nextSwingId(boss);
          Audio.playSlash(audioStyle);
        }
        if (stepSpd !== 0) { boss.x += fwdX * stepSpd * dt; boss.z += fwdZ * stepSpd * dt; clampToArena(boss); }
        boss.activeAttack = Object.assign({
          swingId: boss.fired[`${key}_id`], type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: range, halfAngle: halfA,
          damage: dmg, postureOnDeflect: posDef, weight
        }, extra);
      };
      const spawnGroundWave = (dmg, maxR = 11.5, col = 0xffb86c, unparryable = true) => {
        boss.hazards.push({
          type: unparryable ? 'rooftop_shockwave' : 'low_ripple',
          swingId: this.nextSwingId(boss),
          x: boss.x, z: boss.z, currentRadius: 0.9, maxRadius: maxR,
          bandThickness: 0.85, speed: 10.8, hitMaxY: 0.80,
          damage: dmg, postureOnDeflect: 12, color: col
        });
      };

      /* ================= V. SHADOW SHINOBI ================= */
      if (m === 'shadow_flurry') {
        if (t < tm.w1) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        else if (t < tm.a1End) fireHit('h1', 2.8, 1.18, RC.damage.slash, RC.postureOnDeflect.light, 'light', 'slash1', 5.4);
        else if (t < tm.w2End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        else if (t < tm.a2End) fireHit('h2', 2.8, 1.18, RC.damage.backhand, RC.postureOnDeflect.light, 'light', 'slash2', 5.6);
        else if (boss.moveOpts.do3rd && t < tm.w3End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.0);
        else if (boss.moveOpts.do3rd && t < tm.a3End) fireHit('h3', 2.9, 1.12, RC.damage.rising, RC.postureOnDeflect.medium, 'medium', 'slash3', 6.0);
        else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'shinobi_ichimonji') {
        if (t < tm.w1) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
          if (t > tm.w1 * 0.55 && !boss.fired.gl1) { boss.fired.gl1 = true; Audio.playHeavyGlint(); }
        } else if (t < tm.a1End) {
          fireHit('h1', 3.0, 0.86, RC.damage.ichimonji, RC.postureOnDeflect.heavy, 'heavy', 'heavy', 6.0);
          if (!boss.fired.c1 && api) { boss.fired.c1 = true; api.spawnCrackDecal(boss.x + fwdX * 1.6, boss.z + fwdZ * 1.6, 2.0, false); }
        } else if (t < tm.w2End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5);
        else if (t < tm.a2End) fireHit('h2', 3.0, 0.90, RC.damage.thrust, RC.postureOnDeflect.heavy, 'heavy', 'heavy', 6.2);
        else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'shinobi_thrust') {
        if (t < tm.hop) { boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 10); boss.x -= fwdX * 6.5 * dt; boss.z -= fwdZ * 6.5 * dt; clampToArena(boss); }
        else if (t < tm.windEnd) { boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5); boss.telegraphType = 'perilous'; }
        else if (t < tm.actEnd) { boss.telegraphType = null; fireHit('th', 3.4, 0.58, RC.damage.thrust, RC.postureOnDeflect.thrust, 'heavy', 'thrust', 13.5, { isPerilous: true }); }
        else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'shinobi_wide_sweep') {
        if (t < tm.wind) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 11.0, halfAngle: Math.PI, progress: clamp(t / tm.wind, 0, 1) };
        } else if (t < tm.actEnd) {
          if (!boss.fired.ws) {
            boss.fired.ws = true;
            Audio.playRooftopShockwave();
            spawnGroundWave(RC.damage.wideSweep, 12.0, 0xff5a68, true);
            if (api) api.triggerShake(0.26, 0.20);
          }
          fireHit('wsm', 3.1, Math.PI, RC.damage.wideSweep, 0, 'heavy', 'heavy', 2.0, { unparryable: true, unblockable: true, jumpable: true, hitMaxY: 0.80 });
        } else { boss.wantsJumpCue = false; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }

      /* ================= VI. SCARRED VANGUARD ================= */
      if (m === 'vanguard_chain') {
        if (t < tm.w1) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.0);
        else if (t < tm.a1End) fireHit('v1', 4.0, 1.28, RC.damage.slab1, RC.postureOnDeflect.medium, 'medium', 'greatsword_slash', 4.6);
        else if (t < tm.w2End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.0);
        else if (t < tm.a2End) fireHit('v2', 4.0, 1.28, RC.damage.slab2, RC.postureOnDeflect.medium, 'medium', 'greatsword_slash', 4.8);
        else if (t < tm.w3End) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
          if (t > tm.a2End + 0.20 && !boss.fired.vg) { boss.fired.vg = true; Audio.playHeavyGlint(); boss.wantsJumpCue = true; }
        } else if (t < tm.a3End) {
          fireHit('v3', 4.1, 1.05, RC.damage.slam, RC.postureOnDeflect.heavy, 'heavy', 'greatsword_slam', 5.0);
          if (!boss.fired.vd && api) {
            boss.fired.vd = true;
            Audio.playGreatswordSlam();
            api.spawnCrackDecal(boss.x + fwdX * 1.9, boss.z + fwdZ * 1.9, 2.8, false);
            api.triggerShake(0.32, 0.24);
            spawnGroundWave(RC.damage.slamShockwave, 11.5, 0xffb86c, true);
          }
        } else { boss.wantsJumpCue = false; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'vanguard_jump_line') {
        if (t < tm.leap) {
          if (!boss.fired.jl) { boss.fired.jl = true; Audio.playJumpTakeoff(); }
          const p = clamp(t / tm.leap, 0, 1);
          boss.x = lerp(boss.moveOpts.startX, lerp(boss.moveOpts.startX, boss.moveOpts.targetX, 0.72), p);
          boss.z = lerp(boss.moveOpts.startZ, lerp(boss.moveOpts.startZ, boss.moveOpts.targetZ, 0.72), p);
          boss.y = 4 * 4.2 * p * (1 - p); boss.grounded = false;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.0); clampToArena(boss);
        } else if (t < tm.landEnd) {
          boss.y = 0; boss.grounded = true;
          if (!boss.fired.jland) {
            boss.fired.jland = true; Audio.playGreatswordSlam();
            boss.moveOpts.lineOX = boss.x; boss.moveOpts.lineOZ = boss.z;
            boss.moveOpts.lineYaw = boss.yaw;
            boss.moveOpts.lineDirX = Math.sin(boss.yaw); boss.moveOpts.lineDirZ = Math.cos(boss.yaw);
            if (api) { api.spawnCrackDecal(boss.x, boss.z, 2.8, false); api.triggerShake(0.34, 0.24); }
          }
          fireHit('jsl', 3.4, Math.PI, RC.damage.jumpSlam, RC.postureOnDeflect.heavy, 'heavy', 'greatsword_slam', 0, { useArcOnly: true });
        } else if (t < tm.lineFire) {
          const p = clamp((t - tm.landEnd) / Math.max(0.05, tm.lineFire - tm.landEnd), 0, 1);
          boss.sunFireLine = {
            swingId: boss.swingSeq + 1, phase: 'preview',
            ox: boss.moveOpts.lineOX, oz: boss.moveOpts.lineOZ, yaw: boss.moveOpts.lineYaw,
            dirX: boss.moveOpts.lineDirX, dirZ: boss.moveOpts.lineDirZ,
            length: 26.0, width: 1.25, halfWidth: 0.625, visualHeight: 0.76, hitMaxY: 0.80, progress: p
          };
        } else if (t < tm.lineEnd) {
          if (!boss.fired.jline) { boss.fired.jline = true; boss.fired.jlineId = this.nextSwingId(boss); Audio.playShockwave(); }
          const actT = t - tm.lineFire;
          const p = clamp(actT / Math.max(0.05, tm.lineEnd - tm.lineFire), 0, 1);
          boss.sunFireLine = {
            swingId: boss.fired.jlineId, phase: 'active',
            ox: boss.moveOpts.lineOX, oz: boss.moveOpts.lineOZ, yaw: boss.moveOpts.lineYaw,
            dirX: boss.moveOpts.lineDirX, dirZ: boss.moveOpts.lineDirZ,
            length: 26.0, width: 1.25, halfWidth: 0.625, visualHeight: 0.76, hitMaxY: 0.80,
            frontDist: actT * 36.0, damage: RC.damage.lineShockwave, progress: p
          };
        } else { boss.sunFireLine = null; boss.wantsJumpCue = false; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'vanguard_flurry_7') {
        const beats = tm.beats;
        let matched = -1;
        let curIdx = 6;
        for (let i = 0; i < beats.length; i++) {
          if (t < beats[i].end) { curIdx = i; if (t >= beats[i].start) matched = i; break; }
        }
        boss.moveOpts.hitIdx = curIdx;
        if (matched >= 0) {
          const isLast = matched === 6;
          fireHit(`f7_${matched}`, 4.1, 1.32, isLast ? RC.damage.flurry7Finisher : RC.damage.flurry7Hit,
            isLast ? RC.postureOnDeflect.heavy : RC.postureOnDeflect.light,
            isLast ? 'heavy' : 'medium', isLast ? 'greatsword_slam' : 'greatsword_slash', isLast ? 6.0 : 4.2);
          if (isLast && !boss.fired.f7d && api) {
            boss.fired.f7d = true; api.spawnCrackDecal(boss.x + fwdX * 1.9, boss.z + fwdZ * 1.9, 2.6, false); api.triggerShake(0.28, 0.22);
          }
        } else if (t < beats[6].end) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        } else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'vanguard_bullrush') {
        if (t < tm.runDur) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
          const spd = dist > 2.4 ? 10.2 : 3.0;
          boss.x += fwdX * spd * dt; boss.z += fwdZ * spd * dt; clampToArena(boss);
        } else if (t < tm.windEnd) { boss.isDashing = false; boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.0); }
        else if (t < tm.actEnd) fireHit('vbr', 4.0, 1.30, RC.damage.bullrush, RC.postureOnDeflect.heavy, 'heavy', 'greatsword_slash', 5.4);
        else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }

      /* ================= VII. THE NOBODY ================= */
      if (m === 'nobody_neon_chain') {
        if (t < tm.w1) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        else if (t < tm.a1End) fireHit('n1', 3.0, 1.22, RC.damage.neon1, RC.postureOnDeflect.light, 'light', 'plasma_slash', 5.8);
        else if (t < tm.w2End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        else if (t < tm.a2End) fireHit('n2', 3.0, 1.22, RC.damage.neon2, RC.postureOnDeflect.light, 'light', 'plasma_slash', 6.0);
        else if (boss.moveOpts.do3rd && t < tm.w3End) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.0);
        else if (boss.moveOpts.do3rd && t < tm.a3End) fireHit('n3', 3.1, 1.28, RC.damage.neon3, RC.postureOnDeflect.medium, 'medium', 'plasma_heavy', 6.4);
        else { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'nobody_shuriken_rush') {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 10);
        if (!boss.fired.shuriken && t >= tm.throwAt) {
          boss.fired.shuriken = true; Audio.playShurikenThrow();
          for (const spread of [-0.20, 0.0, 0.20]) {
            const ang = toPlayerYaw + spread;
            boss.bossShurikens.push({
              id: this.nextSwingId(boss),
              x: boss.x + Math.sin(ang) * 0.8, y: 1.32, z: boss.z + Math.cos(ang) * 0.8,
              vx: Math.sin(ang) * 23.0, vy: 0, vz: Math.cos(ang) * 23.0,
              yaw: ang, damage: RC.damage.shuriken, deflectPosture: RC.postureOnDeflect.shuriken,
              life: 0, maxLife: 1.4, deflected: false, hitPlayer: false
            });
          }
        }
        if (t >= tm.throwAt + 0.08 && t < tm.dashEnd) {
          if (!boss.fired.sd && api) { boss.fired.sd = true; Audio.playCyberDash(); api.spawnDashAfterimage(boss.x, 0, boss.z, boss.yaw, 0x2beaff, RC.scale); }
          const spd = dist > 2.4 ? 12.5 : 2.2;
          boss.x += fwdX * spd * dt; boss.z += fwdZ * spd * dt; clampToArena(boss);
        } else if (t >= tm.windEnd && t < tm.actEnd) {
          fireHit('nv', 3.2, 1.15, RC.damage.voltCleave, RC.postureOnDeflect.heavy, 'heavy', 'plasma_heavy', 6.4);
        } else if (t >= tm.actEnd) { boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'nobody_glitch_dive') {
        if (t < tm.leap) {
          if (!boss.fired.leap) { boss.fired.leap = true; Audio.playJumpTakeoff(); }
          const p = clamp(t / tm.leap, 0, 1);
          boss.x = lerp(boss.moveOpts.startX, lerp(boss.moveOpts.startX, boss.moveOpts.targetX, 0.82), p);
          boss.z = lerp(boss.moveOpts.startZ, lerp(boss.moveOpts.startZ, boss.moveOpts.targetZ, 0.82), p);
          boss.y = 4 * 3.8 * p * (1 - p); boss.grounded = false;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8); clampToArena(boss);
        } else if (t < tm.landEnd) {
          boss.y = 0; boss.grounded = true;
          if (!boss.fired.land) {
            boss.fired.land = true; Audio.playJumpLand(true);
            spawnGroundWave(RC.damage.ripple, 10.5, 0x2beaff, true);
            if (api) { api.triggerShake(0.28, 0.20); api.spawnCrackDecal(boss.x, boss.z, 2.4, true); api.spawnSparks(boss.x, 0.3, boss.z, 18, 0x2beaff, 4.5, 11, 2.4); }
          }
          fireHit('nsl', 3.2, Math.PI, RC.damage.diveSlam, RC.postureOnDeflect.heavy, 'heavy', 'plasma_heavy', 0, { useArcOnly: true });
        } else { boss.wantsJumpCue = false; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'nobody_multi_dash') {
        // 3-4 chained arena dash slashes: thin cyan rail lock -> hilt flash -> brisk dash -> finite brake -> 1.15s settle!
        const mo = boss.moveOpts;
        mo.subTimer += dt;
        if (mo.curDash < mo.dashCount) {
          const stT = mo.subTimer;
          if (stT < tm.launchAt) {
            boss.isDashing = false;
            const locked = stT >= tm.lockAt;
            if (!locked) { boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 12); mo.lockedYaw = boss.yaw; }
            if (locked && !boss.fired[`ml_${mo.curDash}`]) { boss.fired[`ml_${mo.curDash}`] = true; Audio.playDashLockPing(); boss.hiltFlashTimer = 0.20; }
            boss.dashCorridor = { x: boss.x, z: boss.z, yaw: mo.lockedYaw, length: 9.5, halfWidth: 0.72, progress: clamp(stT / tm.launchAt, 0, 1), locked };
          } else if (stT < tm.travelEnd) {
            boss.isDashing = true;
            const ly = mo.lockedYaw;
            boss.yaw = ly;
            if (!boss.fired[`md_${mo.curDash}`]) {
              boss.fired[`md_${mo.curDash}`] = true; Audio.playCyberDash();
              if (api) api.spawnDashAfterimage(boss.x, 0, boss.z, ly, 0x2beaff, RC.scale);
            }
            boss.x += Math.sin(ly) * 34.0 * dt; boss.z += Math.cos(ly) * 34.0 * dt; clampToArena(boss);
            fireHit(`mh_${mo.curDash}`, 3.1, 1.35, RC.damage.multiDash, RC.postureOnDeflect.medium, 'medium', 'plasma_slash', 0);
          } else if (stT < tm.brakeEnd) {
            boss.isDashing = false;
          } else {
            mo.curDash += 1; mo.subTimer = 0;
          }
        } else {
          boss.isDashing = false; boss.inRecovery = true;
          if (mo.subTimer >= tm.settleDur) this.finishAttack(boss);
        }
        return;
      }

      /* ================= VIII. THE CROW (Streamlined 4-Behavior Kit ONLY!) ================= */
      if (m === 'crow_chain_slam') {
        if (t < tm.wind) {
          if (t < tm.lockAt) { boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5); boss.moveOpts.lockedYaw = boss.yaw; }
          const locked = t >= tm.lockAt;
          if (locked && !boss.fired.cl) { boss.fired.cl = true; Audio.playDashLockPing(); }
          boss.dashCorridor = { x: boss.x, z: boss.z, yaw: boss.moveOpts.lockedYaw, length: 11.0, halfWidth: 0.90, progress: clamp(t / tm.wind, 0, 1), locked };
        } else if (t < tm.castEnd) {
          if (!boss.fired.ct) { boss.fired.ct = true; Audio.playChainThrow(); boss.moveOpts.startX = boss.x; boss.moveOpts.startZ = boss.z; }
          const tf = clamp((t - tm.wind) / Math.max(0.04, tm.castEnd - tm.wind), 0.1, 1);
          const ly = boss.moveOpts.lockedYaw;
          boss.rivalChainState = { active: true, phase: 'throw', ox: boss.x, oy: 1.35, oz: boss.z, tx: boss.x + Math.sin(ly) * 11.0 * tf, ty: 1.15, tz: boss.z + Math.cos(ly) * 11.0 * tf, bossRadius: 0.55 };
        } else if (t < tm.zipEnd) {
          if (!boss.fired.cz) {
            boss.fired.cz = true; Audio.playChainZip();
            const ly = boss.moveOpts.lockedYaw;
            const dDist = Math.min(10.0, Math.max(2.6, dist - 1.2));
            boss.moveOpts.destX = boss.moveOpts.startX + Math.sin(ly) * dDist;
            boss.moveOpts.destZ = boss.moveOpts.startZ + Math.cos(ly) * dDist;
            if (api && api.spawnFeathers) api.spawnFeathers(boss.x, 1.2, boss.z, 10, 0.8);
          }
          const zu = clamp((t - tm.castEnd) / Math.max(0.04, tm.zipEnd - tm.castEnd), 0, 1);
          boss.x = lerp(boss.moveOpts.startX, boss.moveOpts.destX, zu);
          boss.z = lerp(boss.moveOpts.startZ, boss.moveOpts.destZ, zu);
          boss.y = Math.sin(zu * Math.PI) * 3.2; boss.grounded = false; clampToArena(boss);
          boss.rivalChainState = { active: true, phase: 'zip', ox: boss.x, oy: boss.y + 1.25, oz: boss.z, tx: boss.moveOpts.destX, ty: 1.05, tz: boss.moveOpts.destZ, bossRadius: 0.55 };
        } else if (t < tm.slamEnd) {
          boss.y = 0; boss.grounded = true;
          fireHit('cch', 3.6, 1.25, RC.damage.chainSlam, RC.postureOnDeflect.heavy, 'heavy', 'halberd_slam', 2.0);
          if (!boss.fired.chd && api) { boss.fired.chd = true; api.spawnCrackDecal(boss.x + fwdX * 1.6, boss.z + fwdZ * 1.6, 2.5, false); api.triggerShake(0.32, 0.24); }
        } else { boss.y = 0; boss.grounded = true; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'crow_shockwave') {
        if (t < tm.wind) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5);
        } else if (t < tm.actEnd) {
          if (!boss.fired.csw) {
            boss.fired.csw = true; Audio.playRooftopShockwave();
            spawnGroundWave(RC.damage.shockwaveWave, 11.5, 0xdbe6f2, true);
            if (api) { api.spawnCrackDecal(boss.x + fwdX * 1.6, boss.z + fwdZ * 1.6, 2.4, false); api.triggerShake(0.28, 0.22); }
          }
          fireHit('cswm', 3.6, 1.15, RC.damage.shockwaveSlam, RC.postureOnDeflect.heavy, 'heavy', 'halberd_slam', 3.0);
        } else { boss.wantsJumpCue = false; boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss); }
        return;
      }
      if (m === 'crow_tornado_spin') {
        if (t < tm.riseEnd) {
          const u = clamp(t / tm.riseEnd, 0, 1);
          boss.y = Math.sin(u * Math.PI * 0.5) * 3.4; boss.grounded = false;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        } else if (t < tm.spinEnd) {
          boss.y = 3.4; boss.spinAngle += dt * 30.0;
          if (!boss.fired.torn) {
            boss.fired.torn = true; Audio.playShockwave();
            if (api && api.spawnFeathers) api.spawnFeathers(boss.x, 3.0, boss.z, 18, 1.2);
            boss.featherTornadoes.length = 0;
            for (const off of [-0.55, 0, 0.55]) {
              const ang = toPlayerYaw + off;
              boss.featherTornadoes.push({
                swingId: this.nextSwingId(boss),
                x: boss.x + Math.sin(ang) * 1.6, z: boss.z + Math.cos(ang) * 1.6,
                yaw: ang, speed: 6.2, radius: 0.78, damage: RC.damage.tornado,
                life: 0, maxLife: 3.4
              });
            }
          }
        } else {
          boss.y = Math.max(0, boss.y - dt * 14.0); boss.grounded = boss.y <= 0.01;
          boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss);
        }
        return;
      }
      if (m === 'crow_aerial_sweep') {
        if (t < tm.riseEnd) {
          const u = clamp(t / tm.riseEnd, 0, 1);
          boss.y = u * 2.4; boss.grounded = false;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 10); boss.moveOpts.lockedYaw = boss.yaw;
        } else if (t < tm.sweepStart) {
          boss.y = 2.4;
          const locked = t >= tm.lockAt;
          if (!locked) { boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5); boss.moveOpts.lockedYaw = boss.yaw; }
          if (locked && !boss.fired.asl) { boss.fired.asl = true; Audio.playDashLockPing(); }
          boss.dashCorridor = { x: boss.x, z: boss.z, yaw: boss.moveOpts.lockedYaw, length: 16.0, halfWidth: 1.05, progress: clamp((t - tm.riseEnd) / (tm.sweepStart - tm.riseEnd), 0, 1), locked };
        } else if (t < tm.sweepEnd) {
          const ly = boss.moveOpts.lockedYaw; boss.yaw = ly; boss.y = 1.05;
          if (!boss.fired.asgo) { boss.fired.asgo = true; Audio.playCrowDodge(); if (api && api.spawnFeathers) api.spawnFeathers(boss.x, 1.4, boss.z, 14, 1.0); }
          boss.x += Math.sin(ly) * 32.0 * dt; boss.z += Math.cos(ly) * 32.0 * dt; clampToArena(boss);
          fireHit('asw', 3.4, Math.PI, RC.damage.aerialSweep, 0, 'heavy', 'halberd_heavy', 0, { unparryable: true, unblockable: true, isPerilous: true, useArcOnly: true });
        } else {
          boss.y = Math.max(0, boss.y - dt * 12.0); boss.grounded = boss.y <= 0.01;
          boss.inRecovery = true; if (t >= tm.end) this.finishAttack(boss);
        }
      }
    }
  };
}

for (const key in RIVAL_DEFS) {
  registerBoss(key, createRivalBossModule(RIVAL_DEFS[key]));
}

export { RIVAL_DEFS };
