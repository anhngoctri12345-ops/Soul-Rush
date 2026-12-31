/* ==========================================================================
   Soul Rush 3D — Boss #2 ("White Snake") — Two-Phase Scythe & Pale Serpent Duel
   - Single Source of Truth HP: 940 HP (P1: 940->470, P2: 470->0; ZERO HP refill!)
   - Phase I  (940->470): 2.95 m towering veiled silhouette, ~3.9 m scythe,
     0.82x grand tempo, 130 Posture, 5-line 1:1 Rift (5.2 m pitch / 0.84 m width)
   - Phase II (<= 470): "THE PALE SERPENT" — grows 12-segment undulating serpent
     tail (~5.5 m), enlarges smoothly to 3.65 m (~4.8 m scythe, radius 1.10 m),
     165 Posture, fast 1.18x tempo + erratic fast-wind-up multi-AOEs
     (Rotating Triple-Rift, Cross-Hatch Lattice, Radial Starburst)
   - New Long-Distance Single-Hitbox Slash: "Abyssal Line Cleave" (1 line,
     1.04 m wide, tracks -> hard locks t - 0.24 s -> strictly 1 hit via hitApplied!)
   - Recovery-Frame Rule: 0.35x armored outside recovery vs 1.10x recovery punish
   ========================================================================== */
import { CONFIG } from '../config.js';
import { Audio } from '../audio.js';
import { registerBoss } from './kuroda.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
const MAX_HAZARDS = 24;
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
  const limit = (CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA.walkRadius) - 0.25;
  if (r > limit) {
    const s = limit / r;
    ent.x *= s;
    ent.z *= s;
  }
}

const WS = CONFIG.WHITE_SNAKE;
const RIFT = WS.rift;
const CLEAVE = WS.cleave;

const WhiteSnakeBoss = {
  meta: {
    id: 'white_snake',
    number: 2,
    name: 'White Snake',
    shortName: 'White Snake',
    arenaTheme: 'sanctuary',
    eyebrow: 'GOTHIC CATHEDRAL FORECOURT · BOSS II',
    singlePhase: false,
    victoryTitle: 'SERPENT SLAIN',
    victorySub: 'The Pale Serpent Falls Silent',
    phase2Subtitle: 'PHASE II · THE PALE SERPENT',
    phase3Subtitle: '',
    maxHp: WS.maxHp,
    maxPosture: WS.postureByPhase[1],
    radius: WS.radius
  },

  createState() {
    return {
      id: 'white_snake',
      x: CONFIG.ARENA.bossSpawn.x,
      y: 0,
      z: CONFIG.ARENA.bossSpawn.z - 1.4,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      yaw: 0,

      hp: WS.maxHp,
      maxHp: WS.maxHp,
      posture: 0,
      maxPosture: WS.postureByPhase[1],
      postureIdleTimer: 0,
      phase: 1,
      phase2Triggered: false,
      pendingPhase2: false,

      // Dynamic Phase I (2.95 m) -> Phase II (3.65 m) scale, radius & serpent tail growth!
      visualScale: WS.modelScale,
      scaleFactor: 1.0,
      radius: WS.radius,
      tailGrowProgress: 0.0,

      state: 'intro',
      guardStance: 'scythe',
      stateTimer: 0,
      idleDuration: 0.80,
      strafeDir: 1,

      moveId: null,
      moveTimings: {},
      moveOpts: {},
      fired: {},
      swingSeq: 5000,
      activeAttack: null,
      swordSheathed: false,
      isDashing: false,
      hitFlash: 0,
      rollAngle: 0,
      riftSweepActive: false,

      inRecovery: false,
      exhaleTimer: 0,
      ashWispTimer: 0,
      armorHitStreak: 0,
      armorStreakDecay: 0,

      telegraphType: null,
      telegraphIntensity: 0,
      perilousFlashTimer: 0,
      aoeFlashTimer: 0,
      hiltFlashTimer: 0,
      feintGlintTimer: 0,
      aoeTelegraph: null,
      wantsCameraPullback: false,
      wantsEclipseVignette: false,

      hazards: [],
      lastMoves: [],
      lastAoeKind: null,
      riftCooldown: 3.6,
      cleaveCooldown: 3.2,
      healPunishPending: false,
      healPunishTimer: 0,
      inputReadPending: null, // { kind, timer, moveId }
      posturePunishActive: false,

      playerProfile: {
        clock: 0,
        hugTimer: 0,
        parryTimestamps: [],
        parrySpamRate: 0,
        preferredSide: 0,
        gourdHabit: 0,
        retreatCount: 0,
        healReads: 0,
        attackReads: 0,
        lastBranch: 'none',
        adaptReason: 'input-reading aggressive'
      }
    };
  },

  nextSwingId(boss) {
    boss.swingSeq += 1;
    return boss.swingSeq;
  },

  getTempo(boss) {
    return (boss && boss.phase >= 2) ? WS.p2Tempo : WS.p1Tempo;
  },

  getPhase2Threshold(boss) {
    return Math.floor((boss ? boss.maxHp : WS.maxHp) * WS.phase2Ratio); // 470 HP
  },

  // Dev/URL shortcut (?boss=white_snake&phase=2): enters Phase II cleanly at 469 HP (ZERO upward HP gain!)
  setPhaseImmediate(boss, targetPhase, api) {
    if (targetPhase >= 2) {
      const targetHp = Math.min(boss.hp, this.getPhase2Threshold(boss) - 1); // 469 HP
      boss.hp = Math.max(1, targetHp);
      boss.phase = 2;
      boss.phase2Triggered = true;
      boss.pendingPhase2 = false;
      boss.maxPosture = WS.postureByPhase[2];
      boss.posture = 0;
      boss.postureIdleTimer = 0;
      boss.visualScale = WS.p2ModelScale;
      boss.scaleFactor = WS.p2Height / WS.height;
      boss.radius = WS.p2Radius;
      boss.tailGrowProgress = 1.0;
      boss.riftCooldown = 1.6;
      boss.cleaveCooldown = 2.0;
      if (api) api.onPhase2Start(true, 'PHASE II — THE PALE SERPENT', true);
    }
  },

  isInRecovery(boss) {
    return !!boss.inRecovery || boss.state === 'stagger' || boss.state === 'deathblow_victim';
  },

  hasHyperArmor(boss) {
    return !this.isInRecovery(boss) && boss.state !== 'dead';
  },

  isMajorWindup(boss) {
    if (boss.state !== 'attack') return false;
    return (
      boss.moveId === 'rift_of_serpent' ||
      boss.moveId === 'rift_triple_erratic' ||
      boss.moveId === 'rift_crosshatch' ||
      boss.moveId === 'rift_starburst' ||
      boss.moveId === 'abyssal_cleave'
    ) && !boss.inRecovery;
  },

  recordParryTap(boss) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    prof.parryTimestamps.push(prof.clock);
    const cutoff = prof.clock - 3.5;
    while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < cutoff) prof.parryTimestamps.shift();
    prof.parrySpamRate = prof.parryTimestamps.length;
    if (prof.parrySpamRate >= 2) {
      prof.adaptReason = `parry-read (${prof.parrySpamRate}) -> black AOEs`;
    }
  },

  recordPlayerDodge(boss, dirX, dirZ) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
    const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
    const lat = dirX * rightX + dirZ * rightZ;
    const away = dirX * fwdX + dirZ * fwdZ; // rolling away along boss forward!
    prof.preferredSide = clamp(prof.preferredSide * 0.65 + lat * 0.65, -1, 1);

    // Input-read panic back-roll: cut idle immediately and pursue relentlessly!
    if (away > 0.35 && boss.state === 'idle') {
      prof.retreatCount += 1;
      boss.idleDuration = Math.min(boss.idleDuration, boss.stateTimer + (boss.phase >= 2 ? 0.10 : 0.18));
      if (!boss.inputReadPending) {
        boss.inputReadPending = {
          kind: 'retreat_punish',
          timer: boss.phase >= 2 ? 0.10 : 0.16,
          moveId: boss.cleaveCooldown <= 0.6 ? 'abyssal_cleave' : 'coiled_glide'
        };
        prof.adaptReason = 'roll-away read -> pursuit';
      }
    }
  },

  recordGourdUse(boss, player) {
    if (!boss) return;
    const prof = boss.playerProfile;
    prof.gourdHabit += 1;
    // Input-read Healing Gourd in idle OR late tail of recovery!
    const lateRec = boss.state === 'attack' && boss.inRecovery && boss.moveTimings.end && (boss.stateTimer >= boss.moveTimings.end - 0.45);
    if (boss.state === 'idle' || lateRec) {
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 6.0;
      const counter = dist > 4.2 ? 'abyssal_cleave' : 'coiled_glide';
      boss.healPunishPending = true;
      boss.healPunishTimer = boss.phase >= 2 ? 0.18 : 0.24;
      boss.inputReadPending = { kind: 'heal_punish', timer: boss.healPunishTimer, moveId: counter };
      prof.healReads += 1;
      prof.adaptReason = `heal-read -> ${counter}`;
    }
  },

  // Real-time Attack Wind-Up Input Read (NEVER interrupts White Snake's fair recovery punish openings!)
  recordPlayerAttack(boss, moveId, player) {
    if (!boss || !player || boss.state !== 'idle' || boss.inRecovery) return;
    const prof = boss.playerProfile;
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const isBigCommit = moveId === 'heavy' || moveId === 'plunge_heavy' || moveId === 'flurry';

    if (isBigCommit) {
      prof.attackReads += 1;
      const reactDelay = boss.phase >= 2 ? 0.11 : 0.17;
      let counter;
      if (dist < 4.6) {
        counter = Math.random() < 0.55 ? 'ash_backstep_cleave' : 'serpentine_slash';
      } else {
        counter = 'abyssal_cleave';
      }
      boss.inputReadPending = { kind: 'attack_read', timer: reactDelay, moveId: counter };
      boss.idleDuration = Math.min(boss.idleDuration, boss.stateTimer + reactDelay + 0.05);
      prof.adaptReason = `${moveId}-read -> ${counter}`;
    } else if (moveId === 'slash1' && dist > 3.6) {
      // Player whiffed/slashed early at mid-range -> close in fast!
      boss.idleDuration = Math.min(boss.idleDuration, boss.stateTimer + 0.16);
    }
  },

  // Strict non-increasing HP damage handler (NEVER adds/restores HP!)
  applyDamage(boss, rawDamage, postureGain, dist, api) {
    if (boss.state === 'dead' || boss.state === 'phase2_transition') {
      return { actualDamage: 0, invulnerable: true, armorResisted: false, recoveryPunish: false };
    }

    const prevHp = boss.hp;
    const inRec = this.isInRecovery(boss);
    const mult = inRec ? WS.recoveryDmgMult : WS.armorDmgMult;
    const actualDamage = Math.max(1, Math.round(Math.max(0, rawDamage) * mult));

    // Hard non-increasing invariant: HP can ONLY go down!
    boss.hp = Math.min(prevHp, Math.max(0, prevHp - actualDamage));
    boss.hitFlash = inRec ? 0.14 : 0.05;
    boss.postureIdleTimer = 0;

    // Trigger Phase II cleanly the FIRST time HP crosses <= 50% (470 HP) while still alive — ZERO HP refill!
    const p2Threshold = this.getPhase2Threshold(boss);
    if (!boss.phase2Triggered && boss.hp > 0 && boss.hp <= p2Threshold) {
      boss.phase2Triggered = true;
      if (boss.state === 'stagger' || boss.state === 'deathblow_victim') {
        boss.pendingPhase2 = true;
      } else {
        this.enterPhase2Transition(boss, api);
        return { actualDamage, invulnerable: false, armorResisted: !inRec, recoveryPunish: inRec };
      }
    }

    if (boss.hp <= 0) {
      boss.pendingPhase2 = false;
      return { actualDamage, invulnerable: false, armorResisted: !inRec, recoveryPunish: inRec };
    }

    if (!inRec) {
      boss.posture = Math.min(boss.maxPosture - 1, boss.posture + Math.round(postureGain * 0.35));
      boss.armorHitStreak += 1;
      boss.armorStreakDecay = 2.0;

      const isAoeMove = this.isMajorWindup(boss);
      const canSmokeStep = boss.state === 'idle' ||
        (boss.state === 'attack' && !isAoeMove && boss.moveId !== 'ash_backstep' && boss.stateTimer < 0.28);
      const hitLimit = boss.phase >= 2 ? 1 : 2;
      if (boss.armorHitStreak >= hitLimit && canSmokeStep && boss.hp > 0) {
        boss.armorHitStreak = 0;
        if (api) api.spawnSmoke(boss.x, boss.z, 8, 0.85, 1.25, 0x262932);
        this.startMove(boss, 'ash_backstep', null, { forceChainCleave: Math.random() < (boss.phase >= 2 ? 0.78 : 0.52) });
      }
      return { actualDamage, invulnerable: false, armorResisted: true, recoveryPunish: false };
    }

    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
      boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
      if (boss.posture >= boss.maxPosture && boss.hp > 0) {
        this.enterStagger(boss, api);
      }
    }
    return { actualDamage, invulnerable: false, armorResisted: false, recoveryPunish: true };
  },

  onDeflected(boss, postureGain, api) {
    boss.postureIdleTimer = 0;
    boss.hitFlash = 0.08;
    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim' && boss.state !== 'phase2_transition' && boss.state !== 'dead') {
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
    boss.riftSweepActive = false;
    boss.telegraphType = null;
    boss.telegraphIntensity = 0;
    boss.perilousFlashTimer = 0;
    boss.aoeFlashTimer = 0;
    boss.hiltFlashTimer = 0;
    boss.feintGlintTimer = 0;
    boss.aoeTelegraph = null;
    boss.isDashing = false;
    boss.wantsCameraPullback = false;
    boss.rollAngle = 0;
    boss.y = 0;
    boss.vy = 0;
    boss.grounded = true;
  },

  enterPhase2Transition(boss, api) {
    // NEVER restore, refill, or clamp boss.hp upward! Continues strictly from exact remaining HP (> 0).
    if (boss.hp <= 0) { this.enterDead(boss); return; }
    this.clearAttackFlags(boss);
    boss.phase = 2;
    boss.phase2Triggered = true;
    boss.pendingPhase2 = false;
    boss.maxPosture = WS.postureByPhase[2]; // 165 Posture
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    boss.state = 'phase2_transition';
    boss.stateTimer = 0;
    boss.fired = {};
    boss.hazards = [];
    boss.vx = 0; boss.vz = 0;
    boss.riftCooldown = 1.6;
    boss.cleaveCooldown = 2.0;
    boss.telegraphType = 'magic';
    boss.telegraphIntensity = 1.0;
    boss.wantsCameraPullback = true;

    Audio.playSerpentHiss(true);
    Audio.playRiftBell();
    if (api) {
      api.spawnSmoke(boss.x, boss.z, 18, 1.8, 1.75, 0x3b2654);
      api.spawnSmoke(boss.x, boss.z, 12, 1.3, 1.45, 0xd8d4cc);
      api.onPhase2Start(false, 'PHASE II — THE PALE SERPENT', true);
    }
  },

  enterStagger(boss, api) {
    this.clearAttackFlags(boss);
    boss.state = 'stagger';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.vx = -Math.sin(boss.yaw) * 2.1;
    boss.vz = -Math.cos(boss.yaw) * 2.1;
    if (api) api.onBossStagger();
  },

  enterDeathblowVictim(boss) {
    this.clearAttackFlags(boss);
    boss.state = 'deathblow_victim';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.vx = 0; boss.vz = 0;
  },

  exitDeathblowVictim(boss, api) {
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    // Lethal check FIRST: never re-enter Phase II or idle if dead!
    if (boss.hp <= 0) {
      boss.pendingPhase2 = false;
      this.enterDead(boss);
      return;
    }
    // Non-lethal Deathblow crossed Phase II threshold -> transform now at exact remaining HP!
    const p2Threshold = this.getPhase2Threshold(boss);
    if ((boss.pendingPhase2 || (!boss.phase2Triggered && boss.hp <= p2Threshold)) && boss.phase < 2) {
      this.enterPhase2Transition(boss, api);
      return;
    }
    this.finishAttack(boss);
    boss.idleDuration = boss.phase >= 2 ? 0.36 : 0.72;
  },

  enterDead(boss) {
    this.clearAttackFlags(boss);
    boss.pendingPhase2 = false;
    boss.state = 'dead';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.hazards = [];
  },

  finishAttack(boss) {
    this.clearAttackFlags(boss);
    boss.state = 'idle';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.strafeDir = Math.random() > 0.5 ? 1 : -1;
    const rng = boss.phase >= 2 ? WS.p2IdleRange : WS.idleRange;
    boss.idleDuration = rng[0] + Math.random() * (rng[1] - rng[0]);
  },

  // Pick next Phase II erratic AOE unpredictably without repeating back-to-back!
  pickPhase2AoeMove(boss) {
    const options = ['rift_triple_erratic', 'rift_crosshatch', 'rift_starburst'];
    const filtered = options.filter(id => id !== boss.lastAoeKind);
    const chosen = filtered[Math.floor(Math.random() * filtered.length)] || options[0];
    boss.lastAoeKind = chosen;
    return chosen;
  },

  selectNextMove(boss, player) {
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const last0 = boss.lastMoves[boss.lastMoves.length - 1] || null;
    const isP2 = boss.phase >= 2;
    const prof = boss.playerProfile;
    const parrySpam = (prof && prof.parrySpamRate >= 2);
    const aoeBoost = parrySpam ? 2.6 : 1.0;
    const cleaveBoost = parrySpam ? 2.2 : 1.0;

    if (isP2) {
      if (dist > 8.2 && boss.cleaveCooldown <= 0 && last0 !== 'abyssal_cleave') {
        boss.cleaveCooldown = 1.6;
        return 'abyssal_cleave';
      }

      const pool = [];
      const add = (id, w) => { if (w > 0 && id !== last0) pool.push({ id, w }); };

      add('rolling_tempest', dist < 8.5 ? 20 : 12);
      add('serpentine_slash', dist < 7.6 ? 18 : 10);
      if (boss.cleaveCooldown <= 0) add('abyssal_cleave', 48 * cleaveBoost);
      if (boss.riftCooldown <= 0) add('p2_erratic_aoe', 64 * aoeBoost);
      if (dist > 4.6) add('coiled_glide', 18);

      if (pool.length === 0) pool.push({ id: 'rolling_tempest', w: 1 });
      let total = 0;
      for (const item of pool) total += item.w;
      let roll = Math.random() * total;
      let chosen = pool[0].id;
      for (const item of pool) {
        roll -= item.w;
        if (roll <= 0) { chosen = item.id; break; }
      }
      if (chosen === 'p2_erratic_aoe') {
        boss.riftCooldown = 2.2;
        return this.pickPhase2AoeMove(boss);
      }
      if (chosen === 'abyssal_cleave') boss.cleaveCooldown = 1.6;
      return chosen;
    }

    // --- Phase I Relentless AI Mix (~65% Specials: Rift + Abyssal Cleave even at close range!) ---
    if (dist > 7.4 && last0 !== 'coiled_glide') {
      if (boss.cleaveCooldown <= 0 && last0 !== 'abyssal_cleave' && Math.random() < 0.65) {
        boss.cleaveCooldown = 2.5;
        return 'abyssal_cleave';
      }
      return 'coiled_glide';
    }

    const pool = [];
    const add = (id, w) => { if (w > 0 && id !== last0) pool.push({ id, w }); };

    add('rolling_tempest', dist < 7.8 ? 22 : 14);
    add('serpentine_slash', dist < 6.6 ? 20 : 12);
    if (boss.riftCooldown <= 0) add('rift_of_serpent', 56 * aoeBoost);
    if (boss.cleaveCooldown <= 0) add('abyssal_cleave', 44 * cleaveBoost);
    if (dist > 4.4) add('coiled_glide', 16);

    if (pool.length === 0) pool.push({ id: 'rolling_tempest', w: 1 });
    let total = 0;
    for (const item of pool) total += item.w;
    let roll = Math.random() * total;
    let chosen = pool[0].id;
    for (const item of pool) {
      roll -= item.w;
      if (roll <= 0) { chosen = item.id; break; }
    }
    if (chosen === 'rift_of_serpent') boss.riftCooldown = 3.4;
    if (chosen === 'abyssal_cleave') boss.cleaveCooldown = 2.5;
    return chosen;
  },

  startMove(boss, moveId, player, opts = {}) {
    this.clearAttackFlags(boss);
    boss.state = 'attack';
    boss.stateTimer = 0;
    boss.moveId = moveId;
    boss.moveOpts = { ...opts };
    boss.fired = {};
    boss.vx = 0; boss.vz = 0;
    boss.healPunishPending = false;
    boss.healPunishTimer = 0;
    boss.inputReadPending = null;

    const isP2 = boss.phase >= 2;
    const T = 1 / this.getTempo(boss); // P1: 1/0.82 = 1.22x | P2: 1/1.18 = 0.847x!

    if (moveId === 'rolling_tempest') {
      const wind = 0.72 * T;
      const spinEnd = wind + 0.78 * T;
      const hangEnd = spinEnd + (isP2 ? 0.34 : 0.40) * T;
      const slamEnd = hangEnd + 0.16 * T;
      const rec = isP2 ? 1.12 : 1.45;
      boss.moveTimings = { wind, spinEnd, hangEnd, slamEnd, end: slamEnd + rec };
    } else if (moveId === 'serpentine_slash') {
      const doBackhand = opts.forceBackhand !== undefined ? !!opts.forceBackhand : (Math.random() < (isP2 ? 0.65 : 0.50));
      const chainCleave = isP2 && opts.allowChain !== false && (opts.forceChainCleave || (boss.cleaveCooldown <= 0.5 && Math.random() < 0.42));
      boss.moveOpts.doBackhand = doBackhand;
      boss.moveOpts.chainCleave = chainCleave;
      const w1 = 0.58 * T;
      const h1End = w1 + 0.16 * T;
      if (doBackhand) {
        const w2 = h1End + 0.46 * T;
        const h2End = w2 + 0.16 * T;
        boss.moveTimings = { w1, h1End, w2, h2End, chainAt: h2End + 0.16, end: h2End + (isP2 ? 1.05 : 1.35) };
      } else {
        boss.moveTimings = { w1, h1End, chainAt: h1End + 0.16, end: h1End + (isP2 ? 0.92 : 1.15) };
      }
    } else if (moveId === 'rift_of_serpent') {
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 7.0;
      const stepEnd = (opts.skipBackstep || dist >= 3.6) ? 0.0 : 0.42;
      const erupt1 = stepEnd + RIFT.previewDuration; // 1.45 s P1 telegraph
      const isDouble = opts.forceDoubleShift !== undefined
        ? !!opts.forceDoubleShift
        : (boss.hp <= boss.maxHp * RIFT.doubleShiftHpRatio && Math.random() < RIFT.doubleShiftChance);
      boss.moveOpts.isDouble = isDouble;
      boss.wantsCameraPullback = true;
      if (isDouble) {
        const prev2 = erupt1 + RIFT.activeDuration + 0.25;
        const erupt2 = prev2 + RIFT.doubleShiftPreview;
        boss.moveTimings = {
          stepEnd,
          flash1: erupt1 - RIFT.flashLead, erupt1,
          prev2, flash2: erupt2 - RIFT.flashLead, erupt2,
          recStart: erupt2 + RIFT.activeDuration,
          end: erupt2 + RIFT.activeDuration + 1.85
        };
      } else {
        boss.moveTimings = {
          stepEnd,
          flash1: erupt1 - RIFT.flashLead, erupt1,
          recStart: erupt1 + RIFT.activeDuration,
          end: erupt1 + RIFT.activeDuration + 1.55
        };
      }
    } else if (moveId === 'rift_triple_erratic') {
      // Phase II Rotating Erratic Triple-Rift: 3 rapid chained volleys (0.42s stagger, 0.86s fast telegraph)!
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 7.0;
      const stepEnd = (opts.skipBackstep || dist >= 3.4) ? 0.0 : 0.28;
      const pDur = opts.previewDuration || 0.86; // within 0.82-0.95s!
      const stag = RIFT.tripleStagger;           // 0.42 s stagger!
      const act = RIFT.p2ActiveDuration;         // 0.36 s active wall!
      const waves = [0, 1, 2].map(i => {
        const pStart = stepEnd + i * stag;
        const erupt = pStart + pDur;
        return { pStart, flash: erupt - RIFT.p2FlashLead, erupt };
      });
      boss.wantsCameraPullback = true;
      const recStart = waves[2].erupt + act;
      boss.moveTimings = { stepEnd, pDur, act, waves, recStart, end: recStart + 1.35 };
      // Pre-pick 3 distinct unpredictable rotation angles (0, +-38, +-72, 90 deg) + lateral jitter!
      const angleChoices = [0, 0.663, -0.663, 1.257, -1.257, Math.PI * 0.5];
      const baseYaw = player ? Math.atan2(player.x - boss.x, player.z - boss.z) : boss.yaw;
      const picked = [];
      let prevIdx = -1;
      for (let i = 0; i < 3; i++) {
        let idx = Math.floor(Math.random() * angleChoices.length);
        if (idx === prevIdx) idx = (idx + 1 + Math.floor(Math.random() * (angleChoices.length - 1))) % angleChoices.length;
        prevIdx = idx;
        picked.push({
          yaw: baseYaw + angleChoices[idx],
          jitter: (Math.random() * 2 - 1) * 0.40 * RIFT.triplePitch
        });
      }
      boss.moveOpts.waveSpecs = picked;
    } else if (moveId === 'rift_crosshatch') {
      // Phase II Cross-Hatch Lattice Rift: 3 parallel + 3 perpendicular simultaneously -> crisp 4.56m square safe pockets!
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 7.0;
      const stepEnd = (opts.skipBackstep || dist >= 3.4) ? 0.0 : 0.28;
      const pDur = opts.previewDuration || 0.90;
      const act = RIFT.p2ActiveDuration;
      const erupt = stepEnd + pDur;
      boss.wantsCameraPullback = true;
      boss.moveTimings = {
        stepEnd, pDur, act,
        flash: erupt - RIFT.p2FlashLead, erupt,
        recStart: erupt + act,
        end: erupt + act + 1.35
      };
    } else if (moveId === 'rift_starburst') {
      // Phase II Erratic Radial Starburst Rift: 6 uneven rays (min safe sector >= 42 deg) + 50% 5-ray counter-burst!
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 7.0;
      const stepEnd = (opts.skipBackstep || dist >= 3.4) ? 0.0 : 0.28;
      const pDur1 = opts.previewDuration || 0.88;
      const pDur2 = 0.84;
      const act = RIFT.p2ActiveDuration;
      const erupt1 = stepEnd + pDur1;
      const hasFollowup = opts.forceFollowup !== undefined ? !!opts.forceFollowup : (Math.random() < 0.50);
      boss.moveOpts.hasFollowup = hasFollowup;
      boss.wantsCameraPullback = true;
      if (hasFollowup) {
        const prev2 = erupt1 + 0.22; // erupts 0.55 s+ after wave 1 finishes cleanly!
        const erupt2 = prev2 + pDur2;
        boss.moveTimings = {
          stepEnd, pDur1, pDur2, act,
          flash1: erupt1 - RIFT.p2FlashLead, erupt1,
          prev2, flash2: erupt2 - RIFT.p2FlashLead, erupt2,
          recStart: erupt2 + act,
          end: erupt2 + act + 1.45
        };
      } else {
        boss.moveTimings = {
          stepEnd, pDur1, act,
          flash1: erupt1 - RIFT.p2FlashLead, erupt1,
          recStart: erupt1 + act,
          end: erupt1 + act + 1.25
        };
      }
    } else if (moveId === 'abyssal_cleave') {
      // Long-Distance Single-Hitbox Line Slash: tracks player -> hard locks at t - 0.24s -> 1 void cleave wall!
      const wind = isP2 ? CLEAVE.p2Windup : CLEAVE.p1Windup; // 0.58s P2 / 0.85s P1
      const lock = Math.max(0.18, wind - CLEAVE.lockLead);   // locks rigidly 0.24s before eruption!
      const erupt = wind;
      const recStart = erupt + CLEAVE.activeDuration;
      const recDur = isP2 ? CLEAVE.p2Recovery : CLEAVE.p1Recovery;
      boss.moveTimings = { wind, lock, erupt, recStart, end: recStart + recDur };
      boss.moveOpts.lockedYaw = player ? Math.atan2(player.x - boss.x, player.z - boss.z) : boss.yaw;
    } else if (moveId === 'coiled_glide') {
      const wind = 0.54 * T;
      const actStart = wind + 0.14 * T;
      const actEnd = wind + 0.32 * T;
      const chainFollowup = opts.allowChain !== false && (Math.random() < (isP2 ? 0.65 : 0.42));
      boss.moveOpts.chainFollowup = chainFollowup;
      boss.moveTimings = { wind, actStart, actEnd, chainAt: actEnd + 0.12, end: actEnd + (isP2 ? 0.82 : 1.04) };
      if (isP2) Audio.playSerpentHiss(false);
    } else if (moveId === 'ash_backstep') {
      const dur = isP2 ? 0.30 : 0.42;
      const chainCleave = opts.allowChain !== false && (opts.forceChainCleave || (isP2 && boss.cleaveCooldown <= 0.6 && Math.random() < 0.62));
      boss.moveOpts.chainCleave = chainCleave;
      boss.moveTimings = { end: dur };
      if (player) boss.yaw = Math.atan2(player.x - boss.x, player.z - boss.z);
      if (isP2) Audio.playSerpentHiss(false);
    }

    if (player && moveId !== 'ash_backstep') {
      boss.yaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    }
    if (moveId !== 'ash_backstep') {
      boss.lastMoves.push(moveId);
      if (boss.lastMoves.length > 4) boss.lastMoves.shift();
    }
  },

  /* ------------------------------------------------------------------------
     Single Mathematical Source of Truth — Oriented Line Array Builders
     Every line descriptor { cx, cz, dirX, dirZ, length, halfWidth, height }
     drives floor preview rails, active obsidian walls, AND collision 1:1!
     ------------------------------------------------------------------------ */
  buildParallelLines(aimYaw, count, pitch, halfWidth, length, height, shiftOffset = 0) {
    const dirX = Math.sin(aimYaw);
    const dirZ = Math.cos(aimYaw);
    const perpX = -dirZ;
    const perpZ = dirX;
    const halfCount = Math.floor(count / 2);
    const offsets = [];
    const lines = [];
    for (let k = -halfCount; k <= halfCount; k++) {
      const off = k * pitch + shiftOffset;
      offsets.push(off);
      lines.push({
        cx: perpX * off,
        cz: perpZ * off,
        dirX, dirZ,
        length,
        halfWidth,
        height,
        visualHeight: RIFT.lineVisualHeight
      });
    }
    return {
      cx: 0, cz: 0, dirX, dirZ, perpX, perpZ,
      offsets, lines,
      linePitch: pitch,
      halfWidth,
      thickness: halfWidth * 2,
      length,
      height,
      visualHeight: RIFT.lineVisualHeight
    };
  },

  buildRiftGeometry(boss, player, shiftOffset = 0) {
    const aimYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    return this.buildParallelLines(
      aimYaw, RIFT.lineCount, RIFT.linePitch, RIFT.lineHalfWidth, RIFT.lineLength, RIFT.lineHeight, shiftOffset
    );
  },

  buildCrosshatchGeometry(boss, player, baseYaw) {
    const yawA = baseYaw !== undefined ? baseYaw : (Math.atan2(player.x - boss.x, player.z - boss.z) + (Math.random() - 0.5) * 0.6);
    const yawB = yawA + Math.PI * 0.5;
    const gridA = this.buildParallelLines(yawA, 3, RIFT.crosshatchPitch, RIFT.lineHalfWidth, RIFT.lineLength, RIFT.lineHeight, 0);
    const gridB = this.buildParallelLines(yawB, 3, RIFT.crosshatchPitch, RIFT.lineHalfWidth, RIFT.lineLength, RIFT.lineHeight, 0);
    return {
      lines: [...gridA.lines, ...gridB.lines],
      halfWidth: RIFT.lineHalfWidth,
      thickness: RIFT.lineWidth,
      length: RIFT.lineLength,
      height: RIFT.lineHeight
    };
  },

  // 6 (or 5) uneven radial rays from White Snake enforcing min safe sector arc >= 42 deg!
  buildStarburstGeometry(boss, rayCount, seedAngle) {
    const minRad = (rayCount <= 5 ? 52 : RIFT.starburstMinArcDeg) * (Math.PI / 180);
    const slack = Math.max(0.05, Math.PI * 2 - rayCount * minRad);
    const weights = [];
    let wSum = 0;
    for (let i = 0; i < rayCount; i++) {
      const w = 0.25 + Math.random();
      weights.push(w);
      wSum += w;
    }
    const angles = [];
    let cur = seedAngle;
    for (let i = 0; i < rayCount; i++) {
      angles.push(cur);
      cur += minRad + (weights[i] / wSum) * slack;
    }
    const rayLen = 28.0;
    const lines = angles.map(ang => {
      const dirX = Math.sin(ang);
      const dirZ = Math.cos(ang);
      return {
        cx: boss.x + dirX * (rayLen * 0.5),
        cz: boss.z + dirZ * (rayLen * 0.5),
        dirX, dirZ,
        length: rayLen,
        halfWidth: RIFT.lineHalfWidth,
        height: RIFT.lineHeight,
        visualHeight: RIFT.lineVisualHeight
      };
    });
    return {
      angles,
      lines,
      halfWidth: RIFT.lineHalfWidth,
      thickness: RIFT.lineWidth,
      length: rayLen,
      height: RIFT.lineHeight,
      visualHeight: RIFT.lineVisualHeight
    };
  },

  buildCleaveLine(boss, aimYaw) {
    const dirX = Math.sin(aimYaw);
    const dirZ = Math.cos(aimYaw);
    return {
      cx: boss.x + dirX * (CLEAVE.length * 0.5 - 0.6),
      cz: boss.z + dirZ * (CLEAVE.length * 0.5 - 0.6),
      dirX, dirZ,
      length: CLEAVE.length,       // 32.0 m arena-spanning corridor
      halfWidth: CLEAVE.halfWidth, // exact 0.52 m (1.04 m total width!)
      height: CLEAVE.height,       // 4.2 m unjumpable collision ceiling!
      visualHeight: CLEAVE.visualHeight // sleek 1.65 m black slash wall!
    };
  },

  updateHazards(boss, dt, api) {
    while (boss.hazards.length > MAX_HAZARDS) boss.hazards.shift();
    const keep = [];
    for (const h of boss.hazards) {
      h.timer += dt;
      if (h.type === 'low_ripple') {
        h.currentRadius += h.speed * dt;
        if (h.currentRadius < h.maxRadius) keep.push(h);
      } else if (h.type === 'rift_preview') {
        if (h.timer < h.duration) keep.push(h);
      } else if (h.type === 'rift_wall' || h.type === 'rift_cleave') {
        if (h.timer < h.activeDuration) {
          keep.push(h);
        } else if (api && h.lines) {
          // Wall vanishes crisply at exact activeDuration = 0 -> harmless dissipating smoke wisps!
          for (let i = 0; i < h.lines.length; i++) {
            const L = h.lines[i];
            for (const al of [-6, 0, 6]) {
              api.spawnSmoke(
                L.cx + L.dirX * al,
                L.cz + L.dirZ * al,
                1, 0.35, 0.9, 0x8d8aa8
              );
            }
          }
        }
      } else if (h.timer < (h.duration || 0.5)) {
        keep.push(h);
      }
    }
    boss.hazards = keep;
  },

  update(boss, player, dt, api) {
    boss.stateTimer += dt;
    if (boss.playerProfile) {
      boss.playerProfile.clock += dt;
      const cutoff = boss.playerProfile.clock - 3.5;
      while (boss.playerProfile.parryTimestamps.length > 0 && boss.playerProfile.parryTimestamps[0] < cutoff) {
        boss.playerProfile.parryTimestamps.shift();
      }
      boss.playerProfile.parrySpamRate = boss.playerProfile.parryTimestamps.length;
    }
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.perilousFlashTimer > 0) boss.perilousFlashTimer = Math.max(0, boss.perilousFlashTimer - dt);
    if (boss.aoeFlashTimer > 0) boss.aoeFlashTimer = Math.max(0, boss.aoeFlashTimer - dt);
    if (boss.riftCooldown > 0) boss.riftCooldown = Math.max(0, boss.riftCooldown - dt);
    if (boss.cleaveCooldown > 0) boss.cleaveCooldown = Math.max(0, boss.cleaveCooldown - dt);
    if (boss.armorStreakDecay > 0) {
      boss.armorStreakDecay -= dt;
      if (boss.armorStreakDecay <= 0) boss.armorHitStreak = 0;
    }

    this.updateHazards(boss, dt, api);
    if (boss.state === 'dead' || boss.state === 'deathblow_victim') return;

    // --- Phase II Transformation State (2.0 s, invulnerable, ZERO HP refill, smooth 1.1 s scale + tail growth!) ---
    if (boss.state === 'phase2_transition') {
      const t = boss.stateTimer;
      const g = clamp(t / WS.phase2ScaleLerpDuration, 0, 1);
      const ge = 1 - Math.pow(1 - g, 3);
      boss.tailGrowProgress = g;
      boss.visualScale = lerp(WS.modelScale, WS.p2ModelScale, ge);
      boss.radius = lerp(WS.radius, WS.p2Radius, ge);
      boss.scaleFactor = lerp(1.0, WS.p2Height / WS.height, ge);
      boss.activeAttack = null;

      if (Math.random() < dt * 24 && api) {
        api.spawnSmoke(boss.x, boss.z, 1, 1.8, 1.45, Math.random() > 0.4 ? 0x3b2654 : 0xd4d0c8);
        api.spawnInwardSparks(boss.x, 1.8, boss.z, 3.2, 1, 0x9b66ff);
      }

      // Safe knockback ring at t = 0.65 s (0 damage, pushes player gently back to mid-range!)
      if (!boss.fired.p2Push && t >= 0.65) {
        boss.fired.p2Push = true;
        boss.fired.p2PushId = this.nextSwingId(boss);
        Audio.playShockwave(false);
        if (api) {
          api.triggerShake(0.36, 0.34);
          api.spawnRingBurst(boss.x, boss.z, 7.2, 0x9b66ff);
          api.spawnSmoke(boss.x, boss.z, 16, 2.2, 1.65, 0x2d1d42);
        }
      }
      if (boss.fired.p2Push && t >= 0.65 && t <= 0.85) {
        boss.activeAttack = {
          swingId: boss.fired.p2PushId,
          type: 'radial',
          x: boss.x, z: boss.z,
          radius: 6.8,
          damage: 0,
          knockbackOnly: true,
          unparryable: false,
          unblockable: false,
          weight: 'light'
        };
      }

      if (t >= WS.phase2TransitionDuration) {
        boss.tailGrowProgress = 1.0;
        boss.visualScale = WS.p2ModelScale;
        boss.radius = WS.p2Radius;
        boss.scaleFactor = WS.p2Height / WS.height;
        this.finishAttack(boss);
      }
      return;
    }

    // Subtle pale exhale mist cue strictly during Recovery Frames
    if (this.isInRecovery(boss) && boss.state !== 'stagger') {
      boss.exhaleTimer -= dt;
      if (boss.exhaleTimer <= 0) {
        boss.exhaleTimer = 0.36;
        if (api && api.spawnExhaleMist) api.spawnExhaleMist(boss.x, 2.52 * boss.scaleFactor, boss.z);
      }
    }

    // Phase II ambient dark ash shedding off serpent coils & scythe!
    if (boss.phase >= 2) {
      boss.ashWispTimer -= dt;
      if (boss.ashWispTimer <= 0) {
        boss.ashWispTimer = 0.22;
        if (api && api.spawnSerpentAsh) api.spawnSerpentAsh();
      }
    }

    if (boss.state !== 'stagger' && boss.posture > 0) {
      boss.postureIdleTimer += dt;
      if (boss.postureIdleTimer >= WS.postureDecayDelay) {
        boss.posture = Math.max(0, boss.posture - WS.postureDecayRate * dt);
      }
    }

    const toPlayerYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const moveMult = boss.phase >= 2 ? WS.p2MoveSpeedMult : 1.0;
    const reachScale = boss.scaleFactor || 1.0;

    if (boss.state === 'intro') {
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 4.5);
      if (boss.stateTimer >= 0.78) {
        boss.state = 'idle';
        boss.stateTimer = 0;
        boss.idleDuration = 0.75;
      }
      return;
    }

    if (boss.state === 'stagger') {
      const damp = Math.pow(0.01, dt);
      boss.vx *= damp; boss.vz *= damp;
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToArena(boss);
      if (boss.stateTimer >= WS.staggerDuration) {
        boss.posture = 0; boss.postureIdleTimer = 0;
        if (boss.pendingPhase2 && boss.hp > 0 && boss.phase < 2) {
          this.enterPhase2Transition(boss, api);
        } else {
          this.finishAttack(boss);
        }
      }
      return;
    }

    if (boss.state === 'idle') {
      boss.inRecovery = false;
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * (boss.phase >= 2 ? 8.2 : 5.8));

      // Execute pending real-time input-read punish (Heal / Heavy / Retreat)!
      if (boss.inputReadPending) {
        boss.inputReadPending.timer -= dt;
        if (boss.inputReadPending.timer <= 0) {
          const ir = boss.inputReadPending;
          boss.inputReadPending = null;
          if (ir.moveId === 'ash_backstep_cleave') {
            this.startMove(boss, 'ash_backstep', player, { forceChainCleave: true });
          } else {
            if (ir.moveId === 'abyssal_cleave') boss.cleaveCooldown = boss.phase >= 2 ? 2.6 : 4.2;
            this.startMove(boss, ir.moveId, player);
          }
          return;
        }
      }

      if (boss.healPunishPending) {
        boss.healPunishTimer -= dt;
        if (boss.healPunishTimer <= 0) {
          const punishMove = (dist > 4.2) ? 'abyssal_cleave' : 'coiled_glide';
          if (punishMove === 'abyssal_cleave') boss.cleaveCooldown = boss.phase >= 2 ? 2.6 : 4.2;
          this.startMove(boss, punishMove, player);
          return;
        }
      }

      const idealFar = 5.4 * reachScale;
      const idealNear = 2.6 * reachScale;
      if (dist > idealFar) {
        boss.vx = Math.sin(boss.yaw) * WS.walkSpeed * moveMult;
        boss.vz = Math.cos(boss.yaw) * WS.walkSpeed * moveMult;
      } else if (dist < idealNear) {
        boss.vx = -Math.sin(boss.yaw) * 1.35 * moveMult;
        boss.vz = -Math.cos(boss.yaw) * 1.35 * moveMult;
      } else {
        const rightX = Math.cos(boss.yaw) * boss.strafeDir;
        const rightZ = -Math.sin(boss.yaw) * boss.strafeDir;
        boss.vx = rightX * WS.strafeSpeed * moveMult;
        boss.vz = rightZ * WS.strafeSpeed * moveMult;
      }
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToArena(boss);

      if (boss.stateTimer >= boss.idleDuration) {
        const nextMove = this.selectNextMove(boss, player);
        this.startMove(boss, nextMove, player);
      }
      return;
    }

    // --- Attack State Machine ---
    const t = boss.stateTimer;
    const tm = boss.moveTimings;
    const m = boss.moveId;
    boss.activeAttack = null;
    boss.inRecovery = false;
    boss.aoeTelegraph = null;
    boss.riftSweepActive = false;

    if (m === 'ash_backstep') {
      boss.isDashing = true;
      const spd = (boss.phase >= 2 ? 10.2 : 7.4) * (1 - clamp(t / tm.end, 0, 1) * 0.45);
      boss.vx = -Math.sin(boss.yaw) * spd;
      boss.vz = -Math.cos(boss.yaw) * spd;
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToArena(boss);
      if (Math.random() < dt * 20 && api) api.spawnSmoke(boss.x, boss.z, 1, 0.5, 1.0, 0xa8b2c4);
      if (t >= tm.end) {
        if (boss.moveOpts.chainCleave && player) {
          boss.cleaveCooldown = 4.5;
          this.startMove(boss, 'abyssal_cleave', player);
        } else {
          this.finishAttack(boss);
        }
      }
      return;
    }

    if (m === 'rolling_tempest') {
      if (t < tm.wind) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.0);
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        if (Math.random() < dt * 12 && api) api.spawnLightningSparks(boss.x, 1.3 * reachScale, boss.z, 1);
      } else if (t < tm.spinEnd) {
        const spinDur = tm.spinEnd - tm.wind;
        const f = clamp((t - tm.wind) / spinDur, 0, 1);
        boss.rollAngle = f * Math.PI * 4;
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = 0.85;
        const adv = (dist > 2.2 * reachScale ? 4.8 : 1.6) * moveMult;
        boss.vx = Math.sin(boss.yaw) * adv;
        boss.vz = Math.cos(boss.yaw) * adv;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);

        if (f >= 0.28 && f <= 0.46) {
          if (!boss.fired.h1) { boss.fired.h1 = true; boss.fired.h1Id = this.nextSwingId(boss); Audio.playScytheSwing(false); }
          boss.activeAttack = {
            swingId: boss.fired.h1Id, type: 'radial', x: boss.x, z: boss.z, radius: 4.2 * reachScale,
            damage: WS.damage.rollingHit, postureOnDeflect: WS.postureOnDeflect.light, weight: 'light', isPerilous: false
          };
        }
        if (f >= 0.74 && f <= 0.92) {
          if (!boss.fired.h2) { boss.fired.h2 = true; boss.fired.h2Id = this.nextSwingId(boss); Audio.playScytheSwing(false); }
          boss.activeAttack = {
            swingId: boss.fired.h2Id, type: 'radial', x: boss.x, z: boss.z, radius: 4.3 * reachScale,
            damage: WS.damage.rollingHit, postureOnDeflect: WS.postureOnDeflect.light, weight: 'light', isPerilous: false
          };
        }
      } else if (t < tm.hangEnd) {
        boss.rollAngle = 0;
        const hf = (t - tm.spinEnd) / (tm.hangEnd - tm.spinEnd);
        boss.y = Math.sin(hf * Math.PI) * 1.25 * reachScale;
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 4.5);
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 1.0;
        boss.aoeTelegraph = { kind: 'skyfall_target', x: boss.x, z: boss.z, radius: 6.4 * reachScale, progress: hf, flashActive: hf > 0.72 };
        boss.vx = 0; boss.vz = 0;
      } else if (t < tm.slamEnd) {
        boss.y = 0;
        boss.telegraphType = null;
        if (!boss.fired.slam) {
          boss.fired.slam = true;
          boss.fired.slamId = this.nextSwingId(boss);
          Audio.playScytheSwing(true);
          Audio.playShockwave(false);
          if (api) {
            api.triggerShake(0.32, 0.25);
            api.spawnCrackDecal(boss.x + Math.sin(boss.yaw) * 2.4 * reachScale, boss.z + Math.cos(boss.yaw) * 2.4 * reachScale, 2.9 * reachScale, false);
            api.spawnSmoke(boss.x, boss.z, 10, 1.1 * reachScale, 1.45, 0xa8b2c4);
          }
          boss.hazards.push({
            type: 'low_ripple',
            swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z,
            currentRadius: 1.0 * reachScale, maxRadius: 6.4 * reachScale,
            bandThickness: 1.0, speed: 9.0 * (boss.phase >= 2 ? 1.15 : 1.0),
            hitMinY: 0, hitMaxY: 0.80,
            damage: WS.damage.rollingRipple,
            postureOnDeflect: WS.postureOnDeflect.light
          });
        }
        boss.activeAttack = {
          swingId: boss.fired.slamId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.1 * reachScale, halfAngle: 1.28,
          damage: WS.damage.rollingSlam, postureOnDeflect: WS.postureOnDeflect.heavy, weight: 'heavy', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        boss.y = 0; boss.rollAngle = 0; boss.telegraphType = null;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'serpentine_slash') {
      const doBack = !!boss.moveOpts.doBackhand;
      if (t < tm.w1) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.0);
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = clamp(t / tm.w1, 0, 1);
      } else if (t < tm.h1End) {
        if (!boss.fired.h1) {
          boss.fired.h1 = true;
          boss.fired.h1Id = this.nextSwingId(boss);
          Audio.playScytheSwing(false);
        }
        boss.telegraphType = null;
        boss.activeAttack = {
          swingId: boss.fired.h1Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.6 * reachScale, halfAngle: 1.66,
          damage: WS.damage.horizSlash, postureOnDeflect: WS.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else if (doBack && t < tm.w2) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 5.0);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp((t - tm.h1End) / (tm.w2 - tm.h1End), 0, 1);
      } else if (doBack && t < tm.h2End) {
        if (!boss.fired.h2) {
          boss.fired.h2 = true;
          boss.fired.h2Id = this.nextSwingId(boss);
          Audio.playScytheSwing(true);
        }
        boss.telegraphType = null;
        boss.activeAttack = {
          swingId: boss.fired.h2Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.6 * reachScale, halfAngle: 1.66,
          damage: WS.damage.horizBackhand, postureOnDeflect: WS.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        if (boss.moveOpts.chainCleave && t >= tm.chainAt && player) {
          boss.cleaveCooldown = 4.5;
          this.startMove(boss, 'abyssal_cleave', player);
          return;
        }
        boss.inRecovery = true;
        boss.telegraphType = null;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    // --- Phase I Classic 5-Line Rift of the Pale Serpent (5.2 m pitch, 0.84 m width, 4.36 m clear gap) ---
    if (m === 'rift_of_serpent') {
      const isDouble = !!boss.moveOpts.isDouble;
      if (t < tm.stepEnd) {
        boss.isDashing = true;
        boss.vx = -Math.sin(boss.yaw) * 7.2;
        boss.vz = -Math.cos(boss.yaw) * 7.2;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        if (Math.random() < dt * 18 && api) api.spawnSmoke(boss.x, boss.z, 1, 0.45, 1.0, 0xb8c2d2);
        return;
      }

      boss.isDashing = false;
      boss.vx = 0; boss.vz = 0;

      if (!boss.fired.preview1 && t >= tm.stepEnd) {
        boss.fired.preview1 = true;
        const geom1 = this.buildRiftGeometry(boss, player, 0);
        boss.moveOpts.geom1 = geom1;
        boss.fired.prev1Id = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'rift_preview',
          swingId: boss.fired.prev1Id,
          ...geom1,
          timer: 0,
          duration: tm.erupt1 - tm.stepEnd,
          flash: false
        });
        Audio.playRiftBell();
      }

      if (t < tm.erupt1) {
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 1.0;
        if (t >= tm.flash1 && !boss.fired.flash1) {
          boss.fired.flash1 = true;
          boss.aoeFlashTimer = RIFT.flashLead;
          Audio.playAoeFlash();
          const pv = boss.hazards.find(h => h.swingId === boss.fired.prev1Id);
          if (pv) pv.flash = true;
        }
        if (Math.random() < dt * 14 && api) api.spawnInwardSparks(boss.x, 1.95, boss.z, 2.5, 1, 0x9b66ff);
        return;
      }

      if (!boss.fired.erupt1) {
        boss.fired.erupt1 = true;
        Audio.playRiftErupt();
        if (api) api.triggerShake(0.32, 0.28);
        const geom1 = boss.moveOpts.geom1;
        boss.hazards.push({
          type: 'rift_wall',
          swingId: this.nextSwingId(boss),
          ...geom1,
          timer: 0,
          activeDuration: RIFT.activeDuration,
          damage: WS.damage.riftWall,
          unparryable: true,
          unblockable: true,
          unjumpable: true
        });
      }
      if (t < tm.erupt1 + 0.25) boss.riftSweepActive = true;

      if (isDouble && t < tm.erupt2) {
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 0.95;
        if (t >= tm.prev2 && !boss.fired.preview2) {
          boss.fired.preview2 = true;
          const g1 = boss.moveOpts.geom1;
          const yaw1 = Math.atan2(g1.dirX, g1.dirZ);
          const geom2 = this.buildParallelLines(
            yaw1, RIFT.lineCount, RIFT.linePitch, RIFT.lineHalfWidth, RIFT.lineLength, RIFT.lineHeight, RIFT.doubleShiftOffset
          );
          boss.moveOpts.geom2 = geom2;
          boss.fired.prev2Id = this.nextSwingId(boss);
          boss.hazards.push({
            type: 'rift_preview',
            swingId: boss.fired.prev2Id,
            ...geom2,
            timer: 0,
            duration: tm.erupt2 - tm.prev2,
            flash: false
          });
          Audio.playRiftBell();
        }
        if (t >= tm.flash2 && !boss.fired.flash2) {
          boss.fired.flash2 = true;
          boss.aoeFlashTimer = RIFT.flashLead;
          Audio.playAoeFlash();
          const pv2 = boss.hazards.find(h => h.swingId === boss.fired.prev2Id);
          if (pv2) pv2.flash = true;
        }
        return;
      }

      if (isDouble && !boss.fired.erupt2) {
        boss.fired.erupt2 = true;
        Audio.playRiftErupt();
        if (api) api.triggerShake(0.36, 0.30);
        const geom2 = boss.moveOpts.geom2;
        boss.hazards.push({
          type: 'rift_wall',
          swingId: this.nextSwingId(boss),
          ...geom2,
          timer: 0,
          activeDuration: RIFT.activeDuration,
          damage: WS.damage.riftWall,
          unparryable: true,
          unblockable: true,
          unjumpable: true
        });
      }
      if (isDouble && t >= tm.erupt2 && t < tm.erupt2 + 0.25) boss.riftSweepActive = true;

      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
        boss.wantsCameraPullback = false;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    // --- Phase II Erratic AOE #1: Rotating Erratic Triple-Rift (3 Rapid Chained Rotated Volleys!) ---
    if (m === 'rift_triple_erratic') {
      if (t < tm.stepEnd) {
        boss.isDashing = true;
        boss.vx = -Math.sin(boss.yaw) * 10.5;
        boss.vz = -Math.cos(boss.yaw) * 10.5;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        if (Math.random() < dt * 20 && api) api.spawnSmoke(boss.x, boss.z, 1, 0.55, 1.1, 0x3b2654);
        return;
      }
      boss.isDashing = false; boss.vx = 0; boss.vz = 0;
      boss.telegraphType = t < tm.recStart ? 'magic' : null;
      boss.telegraphIntensity = 1.0;

      for (let i = 0; i < tm.waves.length; i++) {
        const w = tm.waves[i];
        const pk = `p${i}`, fk = `f${i}`, ek = `e${i}`;
        if (!boss.fired[pk] && t >= w.pStart) {
          boss.fired[pk] = true;
          const spec = boss.moveOpts.waveSpecs[i];
          const geom = this.buildParallelLines(
            spec.yaw, 5, RIFT.triplePitch, RIFT.lineHalfWidth, RIFT.lineLength, RIFT.lineHeight, spec.jitter
          );
          boss.moveOpts[`g${i}`] = geom;
          const pid = this.nextSwingId(boss);
          boss.fired[`pid${i}`] = pid;
          boss.hazards.push({
            type: 'rift_preview',
            swingId: pid,
            ...geom,
            timer: 0,
            duration: tm.pDur,
            flash: false
          });
          Audio.playErraticChime();
        }
        if (!boss.fired[fk] && t >= w.flash) {
          boss.fired[fk] = true;
          boss.aoeFlashTimer = RIFT.p2FlashLead;
          Audio.playAoeFlash();
          const pv = boss.hazards.find(h => h.swingId === boss.fired[`pid${i}`]);
          if (pv) pv.flash = true;
        }
        if (!boss.fired[ek] && t >= w.erupt) {
          boss.fired[ek] = true;
          Audio.playRiftErupt();
          if (api) api.triggerShake(0.30, 0.24);
          const geom = boss.moveOpts[`g${i}`];
          boss.hazards.push({
            type: 'rift_wall',
            swingId: this.nextSwingId(boss),
            ...geom,
            timer: 0,
            activeDuration: tm.act,
            damage: WS.damage.riftWall,
            unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t >= w.erupt && t < w.erupt + 0.20) boss.riftSweepActive = true;
      }

      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
        boss.wantsCameraPullback = false;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    // --- Phase II Erratic AOE #2: Cross-Hatch Lattice Rift (3 Parallel + 3 Perpendicular!) ---
    if (m === 'rift_crosshatch') {
      if (t < tm.stepEnd) {
        boss.isDashing = true;
        boss.vx = -Math.sin(boss.yaw) * 10.5;
        boss.vz = -Math.cos(boss.yaw) * 10.5;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        return;
      }
      boss.isDashing = false; boss.vx = 0; boss.vz = 0;

      if (!boss.fired.prev && t >= tm.stepEnd) {
        boss.fired.prev = true;
        const geom = this.buildCrosshatchGeometry(boss, player, boss.moveOpts.baseYaw);
        boss.moveOpts.geom = geom;
        boss.fired.prevId = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'rift_preview',
          swingId: boss.fired.prevId,
          ...geom,
          timer: 0,
          duration: tm.pDur,
          flash: false
        });
        Audio.playErraticChime();
      }
      if (t < tm.erupt) {
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 1.0;
        if (!boss.fired.flash && t >= tm.flash) {
          boss.fired.flash = true;
          boss.aoeFlashTimer = RIFT.p2FlashLead;
          Audio.playAoeFlash();
          const pv = boss.hazards.find(h => h.swingId === boss.fired.prevId);
          if (pv) pv.flash = true;
        }
        return;
      }
      if (!boss.fired.erupt) {
        boss.fired.erupt = true;
        Audio.playRiftErupt();
        if (api) api.triggerShake(0.36, 0.28);
        boss.hazards.push({
          type: 'rift_wall',
          swingId: this.nextSwingId(boss),
          ...boss.moveOpts.geom,
          timer: 0,
          activeDuration: tm.act,
          damage: WS.damage.riftWall,
          unparryable: true, unblockable: true, unjumpable: true
        });
      }
      if (t < tm.erupt + 0.24) boss.riftSweepActive = true;
      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
        boss.wantsCameraPullback = false;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    // --- Phase II Erratic AOE #3: Radial Starburst Rift (6 Uneven Rays + 50% 5-Ray Counter-Burst!) ---
    if (m === 'rift_starburst') {
      if (t < tm.stepEnd) {
        boss.isDashing = true;
        boss.vx = -Math.sin(boss.yaw) * 10.5;
        boss.vz = -Math.cos(boss.yaw) * 10.5;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        return;
      }
      boss.isDashing = false; boss.vx = 0; boss.vz = 0;

      if (!boss.fired.prev1 && t >= tm.stepEnd) {
        boss.fired.prev1 = true;
        const seed1 = boss.moveOpts.seedAngle !== undefined ? boss.moveOpts.seedAngle : toPlayerYaw;
        const geom1 = this.buildStarburstGeometry(boss, RIFT.starburstRays, seed1);
        boss.moveOpts.geom1 = geom1;
        boss.moveOpts.seed1 = seed1;
        boss.fired.prev1Id = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'rift_preview',
          swingId: boss.fired.prev1Id,
          ...geom1,
          timer: 0,
          duration: tm.pDur1,
          flash: false
        });
        Audio.playErraticChime();
      }
      if (t < tm.erupt1) {
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 1.0;
        if (!boss.fired.flash1 && t >= tm.flash1) {
          boss.fired.flash1 = true;
          boss.aoeFlashTimer = RIFT.p2FlashLead;
          Audio.playAoeFlash();
          const pv = boss.hazards.find(h => h.swingId === boss.fired.prev1Id);
          if (pv) pv.flash = true;
        }
        return;
      }
      if (!boss.fired.erupt1) {
        boss.fired.erupt1 = true;
        Audio.playRiftErupt();
        if (api) api.triggerShake(0.34, 0.26);
        boss.hazards.push({
          type: 'rift_wall',
          swingId: this.nextSwingId(boss),
          ...boss.moveOpts.geom1,
          timer: 0,
          activeDuration: tm.act,
          damage: WS.damage.riftWall,
          unparryable: true, unblockable: true, unjumpable: true
        });
      }
      if (t < tm.erupt1 + 0.22) boss.riftSweepActive = true;

      if (boss.moveOpts.hasFollowup) {
        if (!boss.fired.prev2 && t >= tm.prev2) {
          boss.fired.prev2 = true;
          const seed2 = boss.moveOpts.seed1 + 0.54; // counter-rotated into Wave 1 gaps!
          const geom2 = this.buildStarburstGeometry(boss, RIFT.starburstFollowupRays, seed2);
          boss.moveOpts.geom2 = geom2;
          boss.fired.prev2Id = this.nextSwingId(boss);
          boss.hazards.push({
            type: 'rift_preview',
            swingId: boss.fired.prev2Id,
            ...geom2,
            timer: 0,
            duration: tm.pDur2,
            flash: false
          });
          Audio.playErraticChime();
        }
        if (t < tm.erupt2) {
          boss.telegraphType = 'magic';
          boss.telegraphIntensity = 0.95;
          if (!boss.fired.flash2 && t >= tm.flash2) {
            boss.fired.flash2 = true;
            boss.aoeFlashTimer = RIFT.p2FlashLead;
            Audio.playAoeFlash();
            const pv2 = boss.hazards.find(h => h.swingId === boss.fired.prev2Id);
            if (pv2) pv2.flash = true;
          }
          return;
        }
        if (!boss.fired.erupt2) {
          boss.fired.erupt2 = true;
          Audio.playRiftErupt();
          if (api) api.triggerShake(0.36, 0.28);
          boss.hazards.push({
            type: 'rift_wall',
            swingId: this.nextSwingId(boss),
            ...boss.moveOpts.geom2,
            timer: 0,
            activeDuration: tm.act,
            damage: WS.damage.riftWall,
            unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t < tm.erupt2 + 0.22) boss.riftSweepActive = true;
      }

      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
        boss.wantsCameraPullback = false;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    // --- New Long-Distance Single-Hitbox Line Slash: "Abyssal Line Cleave" ---
    if (m === 'abyssal_cleave') {
      boss.vx = 0; boss.vz = 0;

      if (!boss.fired.preview) {
        boss.fired.preview = true;
        const initYaw = toPlayerYaw;
        boss.moveOpts.lockedYaw = initYaw;
        const line = this.buildCleaveLine(boss, initYaw);
        boss.fired.prevId = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'rift_preview',
          swingId: boss.fired.prevId,
          lines: [line],
          halfWidth: CLEAVE.halfWidth,
          thickness: CLEAVE.lineWidth,
          length: CLEAVE.length,
          height: CLEAVE.height,
          timer: 0,
          duration: tm.erupt,
          flash: false,
          isCleave: true
        });
      }

      if (t < tm.erupt) {
        boss.telegraphType = 'magic';
        boss.telegraphIntensity = 1.0;
        const pv = boss.hazards.find(h => h.swingId === boss.fired.prevId);

        if (t < tm.lock) {
          // Smart input-reading lead-aim during tracking phase (leads player strafe slightly before hard lock!)
          const leadT = boss.phase >= 2 ? 0.14 : 0.08;
          const predX = player.x + clamp((player.vx || 0) * leadT, -1.1, 1.1);
          const predZ = player.z + clamp((player.vz || 0) * leadT, -1.1, 1.1);
          const aimLeadYaw = Math.atan2(predX - boss.x, predZ - boss.z);
          boss.yaw = turnToward(boss.yaw, aimLeadYaw, dt * (boss.phase >= 2 ? 8.5 : 6.2));
          boss.moveOpts.lockedYaw = boss.yaw;
          if (pv) pv.lines[0] = this.buildCleaveLine(boss, boss.moveOpts.lockedYaw);
        } else if (!boss.fired.locked) {
          // Hard lock rigidly at t - 0.24s with stark bone-white flash + razor ping!
          boss.fired.locked = true;
          boss.aoeFlashTimer = CLEAVE.lockLead;
          Audio.playCleaveLock();
          if (pv) {
            pv.lines[0] = this.buildCleaveLine(boss, boss.moveOpts.lockedYaw);
            pv.flash = true;
          }
        }
        return;
      }

      if (!boss.fired.erupt) {
        boss.fired.erupt = true;
        const lockedLine = this.buildCleaveLine(boss, boss.moveOpts.lockedYaw);
        Audio.playVoidCleave();
        if (api) api.triggerShake(0.32, 0.22);
        // Strictly ONE line & ONE hitbox guarded by explicit per-cast hitApplied = false!
        boss.hazards.push({
          type: 'rift_cleave',
          swingId: this.nextSwingId(boss),
          lines: [lockedLine],
          originX: boss.x,
          originZ: boss.z,
          dirX: lockedLine.dirX,
          dirZ: lockedLine.dirZ,
          length: CLEAVE.length,
          halfWidth: CLEAVE.halfWidth,
          thickness: CLEAVE.lineWidth,
          height: CLEAVE.height,
          visualHeight: CLEAVE.visualHeight,
          timer: 0,
          activeDuration: CLEAVE.activeDuration,
          damage: boss.phase >= 2 ? WS.damage.abyssalCleaveP2 : WS.damage.abyssalCleaveP1,
          hitApplied: false, // STRICT single-hit guarantee!
          unparryable: true,
          unblockable: true,
          unjumpable: true
        });
      }

      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    if (m === 'coiled_glide') {
      if (t < tm.wind) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.4);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        const spd = (dist > 2.6 * reachScale ? 12.2 : 2.4) * moveMult;
        boss.vx = Math.sin(boss.yaw) * spd;
        boss.vz = Math.cos(boss.yaw) * spd;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        if (t >= tm.actStart) {
          if (!boss.fired.glide) {
            boss.fired.glide = true;
            boss.fired.glideId = this.nextSwingId(boss);
            Audio.playScytheSwing(false);
          }
          boss.activeAttack = {
            swingId: boss.fired.glideId, type: 'arc', originX: boss.x, originZ: boss.z,
            yaw: boss.yaw, radius: 4.5 * reachScale, halfAngle: 1.48,
            damage: WS.damage.coiledGlide, postureOnDeflect: WS.postureOnDeflect.glide, weight: 'medium', isPerilous: false
          };
        }
      } else {
        // Aggressive pursuit follow-up chain into Serpentine Slash or Rolling Tempest before recovery!
        if (boss.moveOpts.chainFollowup && t >= tm.chainAt && dist < 6.8 * reachScale) {
          const next = (boss.phase >= 2 && Math.random() < 0.45) ? 'rolling_tempest' : 'serpentine_slash';
          this.startMove(boss, next, player);
          return;
        }
        boss.inRecovery = true;
        boss.vx = 0; boss.vz = 0;
        if (t >= tm.end) this.finishAttack(boss);
      }
    }
  }
};

registerBoss('white_snake', WhiteSnakeBoss);
export { WhiteSnakeBoss };
