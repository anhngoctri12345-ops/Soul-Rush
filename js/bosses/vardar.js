/* ==========================================================================
   Soul Rush 3D — Boss #3 ("Vardar") — Fast, Aggressive & Deeply Reactive AI
   - Single Source of Truth HP: 1350 HP (P1: 1350->675, P2: 675->0; ZERO HP refill!)
   - Faster Tempo: Phase I 1.24x (5.4 m/s) -> Phase II 1.36x (6.6 m/s)
   - Tight Neutral Pressure: P1 idle 0.18-0.38s | P2 idle 0.10-0.24s
   - Real-Time Character Reactions (NEVER interrupts fair punish openings!):
     * Shurikens -> Reactive Hex Aura Barrier Pop (deflects!) + Blink Assault
     * Back-Dash / Retreat -> Instant Blink-Step Pursuit or Crimson Force Pull
     * Gratuitous Jump -> Anti-Air Rising Plasma Slash (never during shockwaves!)
     * Heavy / Flurry Wind-Up -> P1 Force-Sidestep Riposte / P2 Sentinel Guard Counter
     * Parry Spam -> Feint-Cancel Mix-Up, Unparryable Aura Burst & Shield Bash
     * Nano-Stim Heal -> Instant Blink Assault / Advance Thrust punish
   - Complex Moveset & Live Mid-Combo Branching:
     crimson_sweep (live 4-way branch), feint_combo, blink_assault, force_pull,
     anti_air_slash, force_sidestep, sentinel_counter (P2), overhead_cleave,
     advance_thrust, shield_bash (P2), aura_burst, aura_shockwave, hyperion_laser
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
  const limit = (CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA.walkRadius) - 0.30;
  if (r > limit) {
    const s = limit / r;
    ent.x *= s;
    ent.z *= s;
  }
}

const VD = CONFIG.VARDAR;
const AEGIS = VD.auraAegis;
const BURST = VD.auraBurst;
const LASER = VD.laser;
const DASH = VD.dashThrust;
const ORB = VD.orbitalSlam;
const SPECIAL_MOVES = new Set(['advance_thrust', 'blink_assault', 'aura_burst', 'aura_shockwave', 'hyperion_laser', 'orbital_laser_slam', 'force_pull']);

const VardarBoss = {
  meta: {
    id: 'vardar',
    number: 3,
    name: 'Vardar',
    shortName: 'III · Vardar',
    arenaTheme: 'rooftop',
    eyebrow: 'NEON SKYLINE ROOFTOP · BOSS III',
    singlePhase: false,
    victoryTitle: 'SENTINEL TERMINATED',
    victorySub: 'The Rooftop Silence Returns',
    phase2Subtitle: 'PHASE II · SENTINEL OVERRIDE',
    phase3Subtitle: '',
    maxHp: VD.maxHp,
    maxPosture: VD.postureByPhase[1],
    radius: VD.radius
  },

  createState() {
    return {
      id: 'vardar',
      x: CONFIG.ARENA.bossSpawn.x,
      y: 0,
      z: CONFIG.ARENA.bossSpawn.z - 1.2,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      yaw: 0,

      hp: VD.maxHp,
      maxHp: VD.maxHp,
      posture: 0,
      maxPosture: VD.postureByPhase[1],
      postureIdleTimer: 0,
      phase: 1,
      phase2Triggered: false,
      pendingPhase2: false,

      visualScale: VD.modelScale,
      scaleFactor: 1.0,
      radius: VD.radius,
      morphProgress: 0.0,

      state: 'intro',
      guardStance: 'plasma',
      stateTimer: 0,
      idleDuration: 0.42,
      strafeDir: 1,

      moveId: null,
      moveTimings: {},
      moveOpts: {},
      fired: {},
      swingSeq: 9000,
      activeAttack: null,
      swordSheathed: false,
      isDashing: false,
      hitFlash: 0,

      // Vardar mechanic & reaction flags
      auraShieldsActive: false,
      reactiveShieldTimer: 0,
      sentinelShieldBlocking: false,
      sentinelCounterArmed: false,
      sentinelCounterTriggered: false,
      shieldFlashTimer: 0,
      shockwaveSlamming: false,
      wantsJumpCue: false,
      laserCharging: false,
      laserChargeProgress: 0,
      laserActive: false,
      laserYaw: 0,
      laserSweepDir: 1,
      overheatSteam: false,
      steamTimer: 0,
      inRecovery: false,

      telegraphType: null,
      telegraphIntensity: 0,
      perilousFlashTimer: 0,
      aoeFlashTimer: 0,
      hiltFlashTimer: 0,
      dashStarFlash: 0,
      feintGlintTimer: 0,
      aoeTelegraph: null,
      dashCorridor: null,
      sweepPreview: null,
      orbitalWave: null,
      wantsCameraPullback: false,
      wantsOverheadCamera: false,
      wantsEclipseVignette: false,

      hazards: [],
      lastMoves: [],
      lastMoveWasSpecial: false,
      shockwaveCooldown: 4.4,
      burstCooldown: 3.8,
      laserCooldown: 3.2,
      orbitalCooldown: 3.6,
      blinkCooldown: 2.8,
      pullCooldown: 3.8,
      counterCooldown: 2.4,
      healPunishPending: false,
      healPunishTimer: 0,
      reactionPending: null, // { kind, timer, moveId, opts }

      playerProfile: {
        clock: 0,
        hugTimer: 0,
        parryTimestamps: [],
        parrySpamRate: 0,
        preferredSide: 0,
        gourdHabit: 0,
        shurikenReads: 0,
        jumpReads: 0,
        dashReads: 0,
        attackReads: 0,
        healReads: 0,
        lastBranch: 'none',
        adaptReason: 'aggressive cyber-stalker'
      }
    };
  },

  nextSwingId(boss) {
    boss.swingSeq += 1;
    return boss.swingSeq;
  },

  getTempo(boss) {
    return (boss && boss.phase >= 2) ? VD.p2Tempo : VD.p1Tempo;
  },

  getPhase2Threshold(boss) {
    return Math.floor((boss ? boss.maxHp : VD.maxHp) * VD.phase2Ratio); // 675 HP
  },

  setPhaseImmediate(boss, targetPhase, api) {
    if (targetPhase >= 2) {
      const targetHp = Math.min(boss.hp, this.getPhase2Threshold(boss) - 1); // 674 HP
      boss.hp = Math.max(1, targetHp);
      boss.phase = 2;
      boss.phase2Triggered = true;
      boss.pendingPhase2 = false;
      boss.maxPosture = VD.postureByPhase[2]; // 185
      boss.posture = 0;
      boss.postureIdleTimer = 0;
      boss.visualScale = VD.p2ModelScale;
      boss.scaleFactor = VD.p2Height / VD.height;
      boss.radius = VD.p2Radius;
      boss.morphProgress = 1.0;
      boss.laserCooldown = 1.0;
      boss.orbitalCooldown = 2.0;
      boss.shockwaveCooldown = 2.6;
      if (api) api.onPhase2Start(true, 'PHASE II — SENTINEL OVERRIDE', true);
    }
  },

  buildOrbitalWave(waveNum = 1) {
    const r = ORB.circleRadius;
    const rIn = ORB.innerOrbitR;   // 6.2 m -> 3.10 m radial gap from center, 4.19 m chord gap!
    const rOut = ORB.outerOrbitR;  // 10.8 m -> 3.74 m diagonal gap, outer edge 12.35 m inside 13.5 m rail!
    const rot36 = (36 * Math.PI) / 180;
    const step72 = (72 * Math.PI) / 180;
    const circles = [];
    if (waveNum === 1) {
      circles.push({ x: 0, z: 0, radius: r });
      for (let i = 0; i < 5; i++) {
        const a = i * step72;
        circles.push({ x: Math.sin(a) * rIn, z: Math.cos(a) * rIn, radius: r });
      }
      for (let i = 0; i < 5; i++) {
        const a = i * step72 + rot36;
        circles.push({ x: Math.sin(a) * rOut, z: Math.cos(a) * rOut, radius: r });
      }
    } else {
      // Wave 2 staggered +36 deg rotation (10 circles: covers Wave 1 gaps while opening center & W1 spots!)
      for (let i = 0; i < 5; i++) {
        const a = i * step72 + rot36;
        circles.push({ x: Math.sin(a) * rIn, z: Math.cos(a) * rIn, radius: r });
      }
      for (let i = 0; i < 5; i++) {
        const a = i * step72;
        circles.push({ x: Math.sin(a) * rOut, z: Math.cos(a) * rOut, radius: r });
      }
    }
    return circles;
  },

  hasHyperArmor(boss) {
    return boss.state === 'attack' && !boss.inRecovery && boss.state !== 'dead';
  },

  isMajorWindup(boss) {
    if (boss.state !== 'attack' || boss.inRecovery) return false;
    return boss.moveId === 'aura_burst' || boss.moveId === 'aura_shockwave' || boss.moveId === 'hyperion_laser' || boss.moveId === 'orbital_laser_slam';
  },

  // Deflects Cyber Shurikens cleanly when Aura Shields or Sentinel Shield are active!
  deflectShuriken(boss, x, y, z, api) {
    if (boss.state === 'dead') return false;
    if (boss.auraShieldsActive || boss.sentinelShieldBlocking) {
      boss.shieldFlashTimer = 0.24;
      Audio.playShieldDeflect();
      if (boss.sentinelCounterArmed) {
        boss.sentinelCounterTriggered = true;
      }
      if (api) {
        api.spawnSparks(x, y, z, 14, 0xff3b7a, 4.5, 11.5, 2.5);
        api.spawnRing(x, y, z, 0.14, 1.35, 0xff4080, 0.22);
      }
      return true;
    }
    return false;
  },

  /* ========================================================================
     Real-Time Character Reaction Sensors (Fast, Readable, Fair!)
     Never breaks Vardar's own Overheat or Post-Shatter recovery openings.
     ======================================================================== */
  queueReaction(boss, kind, delay, moveId, opts = {}) {
    if (boss.reactionPending && boss.reactionPending.timer <= delay) return;
    boss.reactionPending = { kind, timer: delay, moveId, opts };
    if (boss.state === 'idle') {
      boss.idleDuration = Math.min(boss.idleDuration, boss.stateTimer + delay + 0.04);
    }
  },

  recordParryTap(boss) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    prof.parryTimestamps.push(prof.clock);
    const cutoff = prof.clock - 3.6;
    while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < cutoff) prof.parryTimestamps.shift();
    prof.parrySpamRate = prof.parryTimestamps.length;
    if (prof.parrySpamRate >= 2) {
      prof.adaptReason = `parry-read (${prof.parrySpamRate}) -> Feint / Aura Burst / Shield Bash`;
    }
  },

  recordPlayerDodge(boss, dirX, dirZ) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
    const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
    const lat = dirX * rightX + dirZ * rightZ;
    const away = dirX * fwdX + dirZ * fwdZ; // player dashing straight away!
    prof.preferredSide = clamp(prof.preferredSide * 0.65 + lat * 0.65, -1, 1);

    // Punish panic back-dashes in neutral ONLY when not on special cooldown lock!
    if (away > 0.32 && boss.state === 'idle' && !boss.lastMoveWasSpecial) {
      prof.dashReads += 1;
      const moveId = boss.blinkCooldown <= 0.2 ? 'blink_assault' : (boss.pullCooldown <= 0.2 ? 'force_pull' : 'advance_thrust');
      this.queueReaction(boss, 'dash_pursuit', boss.phase >= 2 ? 0.22 : 0.28, moveId);
      prof.adaptReason = `back-dash read -> ${moveId}`;
    }
  },

  recordPlayerShuriken(boss, player) {
    if (!boss || !player || boss.state !== 'idle') return;
    const prof = boss.playerProfile;
    prof.shurikenReads += 1;
    // Snap up a 0.44s Reactive Hex Aura Barrier right in time to PING-deflect the incoming shuriken!
    boss.reactiveShieldTimer = 0.44;
    boss.auraShieldsActive = true;
    boss.shieldFlashTimer = 0.18;
    Audio.playShieldDeflect();
    // Follow up cleanly (never chaining back-to-back specials!)
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const counter = boss.lastMoveWasSpecial
      ? 'crimson_sweep'
      : (dist > 5.5 ? 'blink_assault' : 'advance_thrust');
    this.queueReaction(boss, 'shuriken_counter', boss.phase >= 2 ? 0.22 : 0.28, counter);
    prof.adaptReason = `shuriken-read -> Hex Deflect + ${counter}`;
  },

  recordPlayerJump(boss, player) {
    if (!boss || !player || boss.state !== 'idle') return;
    // NEVER punish jumping over his ground shockwaves (jumping IS the fair counter to aura_shockwave)!
    if (boss.wantsJumpCue || boss.hazards.some(h => h.type === 'rooftop_shockwave' || h.type === 'low_ripple')) return;
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    if (dist > 7.2) return;
    const prof = boss.playerProfile;
    prof.jumpReads += 1;
    this.queueReaction(boss, 'anti_air', boss.phase >= 2 ? 0.14 : 0.18, 'anti_air_slash');
    prof.adaptReason = 'jump-read -> Anti-Air Plasma Slash';
  },

  recordPlayerAttack(boss, moveId, player) {
    if (!boss || !player || boss.state !== 'idle') return;
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const isHeavyCommit = moveId === 'heavy' || moveId === 'plunge_heavy' || moveId === 'flurry' || moveId === 'thrust';
    if (isHeavyCommit && dist < 5.4 && boss.counterCooldown <= 0) {
      const prof = boss.playerProfile;
      prof.attackReads += 1;
      boss.counterCooldown = boss.phase >= 2 ? 3.8 : 4.2;
      if (boss.phase >= 2) {
        this.queueReaction(boss, 'heavy_read', 0.10, 'sentinel_counter');
        prof.adaptReason = `${moveId}-read -> Sentinel Guard Counter`;
      } else {
        this.queueReaction(boss, 'heavy_read', 0.12, 'force_sidestep');
        prof.adaptReason = `${moveId}-read -> Force-Sidestep Riposte`;
      }
    }
  },

  recordGourdUse(boss, player) {
    if (!boss) return;
    const prof = boss.playerProfile;
    prof.gourdHabit += 1;
    if (boss.state === 'idle' && !boss.lastMoveWasSpecial) {
      const dist = player ? Math.hypot(player.x - boss.x, player.z - boss.z) : 6.0;
      const counter = dist > 5.8 ? 'advance_thrust' : 'crimson_sweep';
      prof.healReads += 1;
      this.queueReaction(boss, 'heal_punish', boss.phase >= 2 ? 0.24 : 0.30, counter);
      prof.adaptReason = `stim-read -> ${counter}`;
    }
  },

  // Strict non-increasing HP damage handler (0.10x dmg during Aura Aegis; 0.15x + Counter trigger during Sentinel Guard!)
  applyDamage(boss, rawDamage, postureGain, dist, api) {
    if (boss.state === 'dead' || boss.state === 'phase2_transition') {
      return { actualDamage: 0, invulnerable: true, armorResisted: false, shieldBlocked: false };
    }

    const prevHp = boss.hp;
    const shieldUp = !!boss.auraShieldsActive;
    const counterGuard = !!boss.sentinelCounterArmed;
    let mult = 1.0;
    if (shieldUp) mult = AEGIS.meleeDmgMult; // 0.10x damage when 5 orbiting Aura Shields are up!
    else if (counterGuard) mult = 0.15;      // Sentinel metallic shield absorbs + triggers Counter-Crush!
    else if (this.isMajorWindup(boss)) mult = 0.55;
    else if (boss.overheatSteam) mult = 1.15;

    const actualDamage = Math.max(1, Math.round(Math.max(0, rawDamage) * mult));
    // Hard non-increasing invariant: HP can ONLY decrease!
    boss.hp = Math.min(prevHp, Math.max(0, prevHp - actualDamage));
    boss.hitFlash = (shieldUp || counterGuard) ? 0.04 : 0.12;
    boss.postureIdleTimer = 0;

    if (shieldUp || counterGuard) {
      boss.shieldFlashTimer = 0.24;
      Audio.playShieldDeflect();
      if (counterGuard) boss.sentinelCounterTriggered = true;
    }

    const p2Threshold = this.getPhase2Threshold(boss);
    if (!boss.phase2Triggered && boss.hp > 0 && boss.hp <= p2Threshold) {
      boss.phase2Triggered = true;
      if (boss.state === 'stagger' || boss.state === 'deathblow_victim') {
        boss.pendingPhase2 = true;
      } else {
        this.enterPhase2Transition(boss, api);
        return { actualDamage, invulnerable: false, armorResisted: shieldUp || counterGuard, shieldBlocked: shieldUp || counterGuard };
      }
    }

    if (boss.hp <= 0) {
      boss.pendingPhase2 = false;
      return { actualDamage, invulnerable: false, armorResisted: shieldUp || counterGuard, shieldBlocked: shieldUp || counterGuard };
    }

    if (shieldUp || counterGuard) {
      boss.posture = Math.min(boss.maxPosture - 1, boss.posture + Math.round(postureGain * 0.15));
      return { actualDamage, invulnerable: false, armorResisted: true, shieldBlocked: true };
    }

    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
      boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
      if (boss.posture >= boss.maxPosture && boss.hp > 0) {
        this.enterStagger(boss, api);
      }
    }
    return { actualDamage, invulnerable: false, armorResisted: false, shieldBlocked: false };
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
    boss.auraShieldsActive = false;
    boss.reactiveShieldTimer = 0;
    boss.sentinelShieldBlocking = false;
    boss.sentinelCounterArmed = false;
    boss.sentinelCounterTriggered = false;
    boss.shockwaveSlamming = false;
    boss.wantsJumpCue = false;
    boss.laserCharging = false;
    boss.laserChargeProgress = 0;
    boss.laserActive = false;
    boss.overheatSteam = false;
    boss.telegraphType = null;
    boss.telegraphIntensity = 0;
    boss.perilousFlashTimer = 0;
    boss.aoeFlashTimer = 0;
    boss.hiltFlashTimer = 0;
    boss.dashStarFlash = 0;
    boss.feintGlintTimer = 0;
    boss.aoeTelegraph = null;
    boss.dashCorridor = null;
    boss.sweepPreview = null;
    boss.orbitalWave = null;
    boss.isDashing = false;
    boss.wantsCameraPullback = false;
    boss.wantsOverheadCamera = false;
  },

  enterPhase2Transition(boss, api) {
    if (boss.hp <= 0) { this.enterDead(boss); return; }
    this.clearAttackFlags(boss);
    boss.phase = 2;
    boss.phase2Triggered = true;
    boss.pendingPhase2 = false;
    boss.maxPosture = VD.postureByPhase[2]; // 160 Posture
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    boss.state = 'phase2_transition';
    boss.stateTimer = 0;
    boss.fired = {};
    boss.hazards = [];
    boss.vx = 0; boss.vz = 0;
    boss.reactionPending = null;
    boss.laserCooldown = 1.6;
    boss.orbitalCooldown = 2.4;
    boss.shockwaveCooldown = 3.2;
    boss.burstCooldown = 2.2;
    boss.blinkCooldown = 0.8;
    boss.telegraphType = 'aoe';
    boss.telegraphIntensity = 1.0;
    boss.wantsCameraPullback = true;

    Audio.playSentinelTransform();
    if (api) {
      api.spawnSmoke(boss.x, boss.z, 16, 1.8, 1.7, 0x2a1428);
      api.spawnSparks(boss.x, 1.5, boss.z, 26, 0xff2a55, 5, 14, 2.8);
      api.onPhase2Start(false, 'PHASE II — SENTINEL OVERRIDE', true);
    }
  },

  enterStagger(boss, api) {
    this.clearAttackFlags(boss);
    boss.state = 'stagger';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.reactionPending = null;
    boss.vx = -Math.sin(boss.yaw) * 2.2;
    boss.vz = -Math.cos(boss.yaw) * 2.2;
    if (api) api.onBossStagger();
  },

  enterDeathblowVictim(boss) {
    this.clearAttackFlags(boss);
    boss.state = 'deathblow_victim';
    boss.stateTimer = 0;
    boss.inRecovery = true;
    boss.reactionPending = null;
    boss.vx = 0; boss.vz = 0;
  },

  exitDeathblowVictim(boss, api) {
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    if (boss.hp <= 0) {
      boss.pendingPhase2 = false;
      this.enterDead(boss);
      return;
    }
    const p2Threshold = this.getPhase2Threshold(boss);
    if ((boss.pendingPhase2 || (!boss.phase2Triggered && boss.hp <= p2Threshold)) && boss.phase < 2) {
      this.enterPhase2Transition(boss, api);
      return;
    }
    this.finishAttack(boss);
    boss.idleDuration = boss.phase >= 2 ? 0.24 : 0.36;
  },

  enterDead(boss) {
    this.clearAttackFlags(boss);
    boss.pendingPhase2 = false;
    boss.reactionPending = null;
    boss.state = 'dead';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.hazards = [];
  },

  finishAttack(boss) {
    const prevMove = boss.moveId;
    this.clearAttackFlags(boss);
    if (prevMove) {
      boss.lastMoveWasSpecial = SPECIAL_MOVES.has(prevMove);
    }
    boss.state = 'idle';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.strafeDir = Math.random() > 0.5 ? 1 : -1;
    const rng = boss.phase >= 2 ? VD.p2IdleRange : VD.idleRange;
    boss.idleDuration = rng[0] + Math.random() * (rng[1] - rng[0]);
  },

  selectNextMove(boss, player) {
    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const dist = Math.hypot(dx, dz);
    const toPlayerYaw = Math.atan2(dx, dz);
    const angleOff = Math.abs(normalizeAngle(toPlayerYaw - boss.yaw));
    const last0 = boss.lastMoves[boss.lastMoves.length - 1] || null;
    const isP2 = boss.phase >= 2;
    const prof = boss.playerProfile;
    const parrySpam = prof && prof.parrySpamRate >= 2;
    // 1-move anti-repeat guard: allows relentless cycling between DISTINCT specials (~65% special bias)!
    if (dist < 5.0 && angleOff > (100 * Math.PI) / 180 && last0 !== 'turn_sweep') {
      return 'turn_sweep';
    }

    // Mid-air catch if player is currently airborne (and not jumping a shockwave)
    if (!player.grounded && player.y > 0.35 && dist < 6.8 && !boss.wantsJumpCue && last0 !== 'anti_air_slash') {
      return 'anti_air_slash';
    }

    if (isP2) {
      if (boss.laserCooldown <= 0 && dist > 3.2 && last0 !== 'hyperion_laser' && Math.random() < 0.55) {
        boss.laserCooldown = 6.0;
        return 'hyperion_laser';
      }
      if (dist > 7.6) {
        if (last0 !== 'advance_thrust') return 'advance_thrust';
        if (boss.blinkCooldown <= 0 && last0 !== 'blink_assault') { boss.blinkCooldown = 3.2; return 'blink_assault'; }
        if (boss.pullCooldown <= 0 && last0 !== 'force_pull') { boss.pullCooldown = 4.0; return 'force_pull'; }
      }

      const pool = [];
      const add = (id, w) => { if (w > 0 && id !== last0) pool.push({ id, w }); };

      add('crimson_sweep', dist < 7.2 ? 22 : 12);
      add('feint_combo', (dist < 6.8 ? 14 : 6) * (parrySpam ? 1.5 : 1.0));
      add('overhead_cleave', dist < 6.8 ? 16 : 8);
      add('shield_bash', (dist < 5.0 ? 16 : 0) * (parrySpam ? 1.6 : 1.0));
      if (boss.counterCooldown <= 0 && dist < 5.2) add('sentinel_counter', 10);
      add('advance_thrust', dist > 3.2 ? 32 : 18);
      if (boss.blinkCooldown <= 0) add('blink_assault', 26);
      if (boss.pullCooldown <= 0 && dist > 4.6) add('force_pull', 24);
      if (boss.burstCooldown <= 0) add('aura_burst', (dist < 7.2 ? 36 : 16) * (parrySpam ? 1.5 : 1.0));
      if (boss.shockwaveCooldown <= 0) add('aura_shockwave', 40);
      if (boss.orbitalCooldown <= 0) add('orbital_laser_slam', 46);
      if (boss.laserCooldown <= 0) add('hyperion_laser', 42);

      if (pool.length === 0) pool.push({ id: 'crimson_sweep', w: 1 });
      let total = 0;
      for (const item of pool) total += item.w;
      let roll = Math.random() * total;
      let chosen = pool[0].id;
      for (const item of pool) {
        roll -= item.w;
        if (roll <= 0) { chosen = item.id; break; }
      }
      if (chosen === 'aura_shockwave') boss.shockwaveCooldown = 5.0;
      if (chosen === 'aura_burst') boss.burstCooldown = 4.0;
      if (chosen === 'hyperion_laser') boss.laserCooldown = 6.0;
      if (chosen === 'orbital_laser_slam') boss.orbitalCooldown = 5.5;
      if (chosen === 'blink_assault') boss.blinkCooldown = 3.2;
      if (chosen === 'force_pull') boss.pullCooldown = 4.0;
      if (chosen === 'sentinel_counter') boss.counterCooldown = 2.8;
      return chosen;
    }

    // --- Phase I Aggressive Dark Plasma Lord Mix (~65% Special Spam w/ 1-Move Anti-Repeat!) ---
    if (dist > 7.2) {
      if (last0 !== 'advance_thrust') return 'advance_thrust';
      if (boss.blinkCooldown <= 0 && last0 !== 'blink_assault') { boss.blinkCooldown = 3.4; return 'blink_assault'; }
      if (boss.pullCooldown <= 0 && last0 !== 'force_pull') { boss.pullCooldown = 4.2; return 'force_pull'; }
    }

    const pool = [];
    const add = (id, w) => { if (w > 0 && id !== last0) pool.push({ id, w }); };

    add('crimson_sweep', dist < 6.2 ? 22 : 12);
    add('feint_combo', (dist < 5.8 ? 14 : 6) * (parrySpam ? 1.5 : 1.0));
    add('overhead_cleave', dist < 6.0 ? 16 : 8);
    add('advance_thrust', dist > 2.8 ? 34 : 18);
    if (boss.blinkCooldown <= 0) add('blink_assault', 26);
    if (boss.pullCooldown <= 0 && dist > 4.4) add('force_pull', 24);
    if (boss.burstCooldown <= 0) add('aura_burst', (dist < 6.6 ? 38 : 16) * (parrySpam ? 1.5 : 1.0));
    if (boss.shockwaveCooldown <= 0) add('aura_shockwave', 44);

    if (pool.length === 0) pool.push({ id: 'crimson_sweep', w: 1 });
    let total = 0;
    for (const item of pool) total += item.w;
    let roll = Math.random() * total;
    let chosen = pool[0].id;
    for (const item of pool) {
      roll -= item.w;
      if (roll <= 0) { chosen = item.id; break; }
    }
    if (chosen === 'aura_shockwave') boss.shockwaveCooldown = 5.2;
    if (chosen === 'aura_burst') boss.burstCooldown = 4.2;
    if (chosen === 'blink_assault') boss.blinkCooldown = 3.4;
    if (chosen === 'force_pull') boss.pullCooldown = 4.2;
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
    boss.reactionPending = null;

    const isP2 = boss.phase >= 2;
    const T = 1 / this.getTempo(boss); // P1: 1.053 (0.95x) | P2: 0.962 (1.04x) — brisk yet readable!

    if (moveId === 'crimson_sweep') {
      // Expanded 3-Hit & 4-Hit Consecutive Slash Combos (Phase I & Phase II)!
      // 1: R->L Sweep -> 2: L->R Return Sweep -> 3: Diagonal Rising Cross-Cut (or 180° Turning Cut / P2 Shield Bash!) -> 4 (60%): Delayed Overhead Cleave OR Low-Crouch Advancing Spin Sweep!
      const do4th = opts.force4th !== undefined ? !!opts.force4th : (Math.random() < 0.60);
      const finisher4 = opts.finisher4 || (Math.random() < 0.50 ? 'overhead' : 'spin');
      boss.moveOpts.do4th = do4th;
      boss.moveOpts.finisher4 = finisher4;

      const w1 = 0.46 * T, hold1 = w1 - 0.18, h1End = w1 + 0.17;
      const w2 = h1End + 0.30 * T, hold2 = w2 - 0.16, h2End = w2 + 0.17;
      const branch2At = h2End + 0.05;
      const w3 = h2End + 0.32 * T, hold3 = w3 - 0.16, h3End = w3 + 0.17;
      if (isP2) boss.wantsOverheadCamera = true;
      if (do4th) {
        const w4 = h3End + (finisher4 === 'overhead' ? 0.48 : 0.34) * T;
        const hold4 = w4 - (finisher4 === 'overhead' ? 0.22 : 0.16);
        const h4End = w4 + (finisher4 === 'overhead' ? 0.19 : 0.20);
        boss.moveTimings = { w1, hold1, h1End, w2, hold2, h2End, branch2At, w3, hold3, h3End, w4, hold4, h4End, recStart: h4End, end: h4End + (isP2 ? 1.00 : 1.05) };
      } else {
        boss.moveTimings = { w1, hold1, h1End, w2, hold2, h2End, branch2At, w3, hold3, h3End, recStart: h3End, end: h3End + (isP2 ? 0.88 : 0.94) };
      }
    } else if (moveId === 'turn_sweep') {
      const w1 = 0.44 * T, hold1 = w1 - 0.18, h1End = w1 + 0.18;
      boss.moveTimings = { w1, hold1, h1End, recStart: h1End, end: h1End + 0.86 };
    } else if (moveId === 'feint_combo') {
      // High overhead fakeout -> feint glint -> clear coil hold -> visible low sweep + plasma wave!
      const feintAt = 0.44 * T;
      const sweepStart = feintAt + 0.36 * T;
      const holdStart = sweepStart - 0.18;
      const sweepEnd = sweepStart + 0.18;
      boss.wantsOverheadCamera = true;
      boss.moveTimings = { feintAt, holdStart, sweepStart, sweepEnd, recStart: sweepEnd, end: sweepEnd + (isP2 ? 0.90 : 1.04) };
    } else if (moveId === 'blink_assault') {
      // Readable non-teleporting Cyber-Dash Flank Assault: 0.60 s coil w/ locked corridor -> 0.24 s visible glide -> coiled slash!
      const chargeEnd = isP2 ? 0.56 : 0.62;
      const lockAt = chargeEnd - 0.24;
      const glideEnd = chargeEnd + 0.24;
      const slashStart = glideEnd + 0.34;
      const slashEnd = slashStart + 0.19;
      boss.moveOpts.flankSign = opts.flankSign || (boss.playerProfile && boss.playerProfile.preferredSide < -0.15 ? -1 : (boss.playerProfile && boss.playerProfile.preferredSide > 0.15 ? 1 : (Math.random() < 0.5 ? 1 : -1)));
      boss.moveOpts.lockedYaw = player ? Math.atan2(player.x - boss.x, player.z - boss.z) : boss.yaw;
      boss.moveTimings = { chargeEnd, lockAt, glideEnd, slashStart, slashEnd, recStart: slashEnd, end: slashEnd + (isP2 ? 0.92 : 1.05) };
      Audio.playDashCharge(chargeEnd);
    } else if (moveId === 'force_pull') {
      // Crimson gravity tractor beam -> yanks target straight into point-blank melee unless Cyber Dashed!
      const pullAt = 0.68;
      const flashAt = pullAt - 0.24;
      boss.moveTimings = { flashAt, pullAt, recStart: pullAt + 0.20, end: pullAt + 0.96 };
      Audio.playForcePull();
    } else if (moveId === 'anti_air_slash') {
      const wind = 0.36 * T, holdStart = wind - 0.16;
      const actEnd = wind + 0.18;
      boss.wantsOverheadCamera = true;
      boss.moveTimings = { wind, holdStart, actEnd, recStart: actEnd, end: actEnd + 0.88 };
    } else if (moveId === 'force_sidestep') {
      const stepEnd = 0.24;
      const actStart = stepEnd + 0.34 * T;
      const holdStart = actStart - 0.18;
      const actEnd = actStart + 0.18;
      boss.moveOpts.side = Math.random() < 0.5 ? 1 : -1;
      boss.moveTimings = { stepEnd, holdStart, actStart, actEnd, recStart: actEnd, end: actEnd + 0.88 };
      Audio.playBlinkStep();
    } else if (moveId === 'sentinel_counter') {
      const guardDur = 0.58;
      const crushWind = 0.38 * T;
      const crushEnd = crushWind + 0.20;
      boss.sentinelShieldBlocking = true;
      boss.sentinelCounterArmed = true;
      boss.sentinelCounterTriggered = false;
      boss.wantsOverheadCamera = true;
      boss.moveTimings = { guardDur, crushWind, crushEnd, counterStart: -1, end: guardDur + 0.45 };
      Audio.playShieldDeflect();
    } else if (moveId === 'overhead_cleave') {
      const wind = 0.78 * T, holdStart = wind - 0.24, actEnd = wind + 0.20;
      boss.wantsOverheadCamera = true;
      boss.moveTimings = { wind, holdStart, actEnd, recStart: actEnd, end: actEnd + (isP2 ? 1.05 : 1.18) };
    } else if (moveId === 'advance_thrust') {
      // Snappier Deep-Crouch Dash Telegraph: 0.52s P1 (lock t-0.22s) / 0.48s P2 (lock t-0.20s) + visible 0.25-0.27s travel + optional P2 Reverse Cleave + 0.82s skid!
      const wind = isP2 ? DASH.p2Windup : DASH.p1Windup;
      const lockLead = isP2 ? DASH.p2LockLead : DASH.p1LockLead;
      const lockAt = Math.max(0.14, wind - lockLead);
      const trackEnd = lockAt * 0.82;
      const travel = isP2 ? DASH.p2Travel : DASH.p1Travel;
      const actEnd = wind + travel;
      const doReverse = opts.forceReverseCleave !== undefined ? !!opts.forceReverseCleave : (isP2 && Math.random() < 0.55);
      const reach = isP2 ? DASH.p2Reach : DASH.p1Reach;
      boss.moveOpts.dashReach = reach;
      boss.moveOpts.halfWidth = DASH.halfWidth;
      boss.moveOpts.lockLead = lockLead;
      boss.moveOpts.doReverse = doReverse;
      boss.moveOpts.lockedYaw = player ? Math.atan2(player.x - boss.x, player.z - boss.z) : boss.yaw;
      if (doReverse) {
        const revCoilEnd = actEnd + 0.36;
        const revHold = revCoilEnd - 0.18;
        const revHitEnd = revCoilEnd + 0.18;
        const brakeEnd = revHitEnd + 0.22;
        boss.moveTimings = { wind, trackEnd, lockAt, travel, actEnd, revCoilEnd, revHold, revHitEnd, brakeEnd, recStart: revHitEnd, end: revHitEnd + DASH.brakeRecovery };
      } else {
        const brakeEnd = actEnd + 0.22;
        boss.moveTimings = { wind, trackEnd, lockAt, travel, actEnd, brakeEnd, recStart: actEnd, end: actEnd + DASH.brakeRecovery };
      }
      Audio.playDashCharge(wind);
    } else if (moveId === 'orbital_laser_slam') {
      // Phase II Signature: Overhead Deck Slam -> Wave 1 (11 circles) -> 65% Wave 2 (+36 deg, 10 circles) -> 1.35s steam punish!
      const slamWind = ORB.slamWindup;
      const w1PrevEnd = slamWind + ORB.wave1Preview;
      const w1Flash = w1PrevEnd - ORB.flashLead;
      const w1EruptEnd = w1PrevEnd + ORB.eruptDuration;
      const doWave2 = opts.forceWave2 !== undefined ? !!opts.forceWave2 : (Math.random() < ORB.wave2Chance);
      boss.moveOpts.doWave2 = doWave2;
      boss.moveOpts.w1Circles = this.buildOrbitalWave(1);
      boss.moveOpts.w2Circles = doWave2 ? this.buildOrbitalWave(2) : null;
      boss.wantsOverheadCamera = true;
      boss.wantsCameraPullback = true;
      if (doWave2) {
        const w2Start = w1EruptEnd + 0.14;
        const w2PrevEnd = w2Start + ORB.wave2Preview;
        const w2Flash = w2PrevEnd - ORB.flashLead;
        const w2EruptEnd = w2PrevEnd + ORB.eruptDuration;
        boss.moveTimings = { slamWind, w1Flash, w1PrevEnd, w1EruptEnd, w2Start, w2Flash, w2PrevEnd, w2EruptEnd, recStart: w2EruptEnd, end: w2EruptEnd + ORB.steamRecovery };
      } else {
        boss.moveTimings = { slamWind, w1Flash, w1PrevEnd, w1EruptEnd, recStart: w1EruptEnd, end: w1EruptEnd + ORB.steamRecovery };
      }
      Audio.playAuraCharge();
    } else if (moveId === 'shield_bash') {
      const wind = 0.54 * T, holdStart = wind - 0.20, actEnd = wind + 0.19;
      boss.sentinelShieldBlocking = true;
      boss.moveTimings = { wind, holdStart, actEnd, recStart: actEnd, end: actEnd + 0.95 };
    } else if (moveId === 'aura_burst') {
      const erupt = BURST.windup; // 0.86 s
      const flash = erupt - BURST.flashLead;
      const recStart = erupt + 0.30;
      boss.moveTimings = { flash, erupt, recStart, end: recStart + 1.20 };
    } else if (moveId === 'aura_shockwave') {
      const waveCount = opts.waveCount || (isP2 ? 3 : 2);
      const interval = isP2 ? AEGIS.p2WaveInterval : AEGIS.p1WaveInterval;
      const deployTime = 0.72;
      const beats = [];
      for (let i = 0; i < waveCount; i++) beats.push(deployTime + i * interval);
      const shatterAt = beats[beats.length - 1] + 0.46;
      boss.auraShieldsActive = true;
      if (isP2) boss.sentinelShieldBlocking = true;
      boss.wantsJumpCue = true;
      boss.wantsCameraPullback = true;
      boss.wantsOverheadCamera = true;
      boss.moveOpts.waveCount = waveCount;
      boss.moveTimings = { deployTime, beats, shatterAt, recStart: shatterAt, end: shatterAt + 1.56 };
      Audio.playAuraCharge();
    } else if (moveId === 'hyperion_laser') {
      const windup = opts.windup || LASER.windup;             // 1.36 s
      const lockAt = Math.max(0.24, windup - LASER.lockLead); // locks at t - 0.26 s
      const sweepEnd = windup + LASER.sweepDuration;          // +1.62 s sweep
      const recEnd = sweepEnd + LASER.overheatRecovery;       // +2.05 s overheat punish
      const baseYaw = player ? Math.atan2(player.x - boss.x, player.z - boss.z) : boss.yaw;
      const pref = boss.playerProfile ? boss.playerProfile.preferredSide : 0;
      const dir = opts.sweepDir !== undefined ? opts.sweepDir : (Math.abs(pref) > 0.20 ? Math.sign(pref) : (Math.random() < 0.5 ? 1 : -1));
      boss.sentinelShieldBlocking = true;
      boss.laserCharging = true;
      boss.laserChargeProgress = 0;
      boss.laserSweepDir = dir;
      boss.laserYaw = normalizeAngle(baseYaw - dir * (LASER.sweepArc * 0.42));
      boss.wantsCameraPullback = true;
      boss.moveOpts.startYaw = boss.laserYaw;
      boss.moveOpts.sweepDir = dir;
      boss.moveTimings = { windup, lockAt, sweepEnd, recStart: sweepEnd, end: recEnd };
      Audio.playLaserCharge();
    }

    if (player && moveId !== 'turn_sweep') {
      boss.yaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    }
    boss.lastMoves.push(moveId);
    if (boss.lastMoves.length > 5) boss.lastMoves.shift();
  },

  updateHazards(boss, dt) {
    while (boss.hazards.length > MAX_HAZARDS) boss.hazards.shift();
    for (let i = boss.hazards.length - 1; i >= 0; i--) {
      const h = boss.hazards[i];
      h.timer = (h.timer || 0) + dt;
      if (h.type === 'shockwave_line') {
        const step = h.speed * dt;
        h.x += Math.sin(h.yaw) * step;
        h.z += Math.cos(h.yaw) * step;
        h.traveled += step;
        if (h.traveled >= h.maxDist) boss.hazards.splice(i, 1);
      } else if (h.type === 'rooftop_shockwave' || h.type === 'low_ripple') {
        h.currentRadius += h.speed * dt;
        if (h.currentRadius > h.maxRadius + 1.0) boss.hazards.splice(i, 1);
      } else if (h.type === 'aura_burst_wave' || h.type === 'laser_preview' || h.type === 'laser_beam' || h.type === 'force_tether' || h.type === 'orbital_circles') {
        if (h.timer >= h.duration) boss.hazards.splice(i, 1);
      }
    }
  },

  update(boss, player, dt, api) {
    boss.stateTimer += dt;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.shieldFlashTimer > 0) boss.shieldFlashTimer = Math.max(0, boss.shieldFlashTimer - dt);
    if (boss.perilousFlashTimer > 0) boss.perilousFlashTimer = Math.max(0, boss.perilousFlashTimer - dt);
    if (boss.aoeFlashTimer > 0) boss.aoeFlashTimer = Math.max(0, boss.aoeFlashTimer - dt);
    if (boss.hiltFlashTimer > 0) boss.hiltFlashTimer = Math.max(0, boss.hiltFlashTimer - dt);
    if (boss.dashStarFlash > 0) boss.dashStarFlash = Math.max(0, boss.dashStarFlash - dt);
    if (boss.feintGlintTimer > 0) boss.feintGlintTimer = Math.max(0, boss.feintGlintTimer - dt);
    if (boss.shockwaveCooldown > 0) boss.shockwaveCooldown = Math.max(0, boss.shockwaveCooldown - dt);
    if (boss.burstCooldown > 0) boss.burstCooldown = Math.max(0, boss.burstCooldown - dt);
    if (boss.laserCooldown > 0) boss.laserCooldown = Math.max(0, boss.laserCooldown - dt);
    if (boss.orbitalCooldown > 0) boss.orbitalCooldown = Math.max(0, boss.orbitalCooldown - dt);
    if (boss.blinkCooldown > 0) boss.blinkCooldown = Math.max(0, boss.blinkCooldown - dt);
    if (boss.pullCooldown > 0) boss.pullCooldown = Math.max(0, boss.pullCooldown - dt);
    if (boss.counterCooldown > 0) boss.counterCooldown = Math.max(0, boss.counterCooldown - dt);

    // Decay reactive hex barrier cleanly after shuriken parry!
    if (boss.reactiveShieldTimer > 0) {
      boss.reactiveShieldTimer = Math.max(0, boss.reactiveShieldTimer - dt);
      if (boss.reactiveShieldTimer === 0 && !(boss.state === 'attack' && boss.moveId === 'aura_shockwave' && !boss.inRecovery)) {
        boss.auraShieldsActive = false;
      }
    }

    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const dist = Math.hypot(dx, dz);
    const toPlayerYaw = Math.atan2(dx, dz);

    if (boss.playerProfile) {
      boss.playerProfile.clock += dt;
      if (dist < 3.2) boss.playerProfile.hugTimer = Math.min(5, boss.playerProfile.hugTimer + dt);
      else boss.playerProfile.hugTimer = Math.max(0, boss.playerProfile.hugTimer - dt * 0.7);
      const cutoff = boss.playerProfile.clock - 3.6;
      while (boss.playerProfile.parryTimestamps.length > 0 && boss.playerProfile.parryTimestamps[0] < cutoff) {
        boss.playerProfile.parryTimestamps.shift();
      }
      boss.playerProfile.parrySpamRate = boss.playerProfile.parryTimestamps.length;
    }

    // Active Posture Decay
    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim' && boss.state !== 'dead' && boss.posture > 0) {
      boss.postureIdleTimer += dt;
      if (boss.postureIdleTimer >= VD.postureDecayDelay) {
        boss.posture = Math.max(0, boss.posture - VD.postureDecayRate * dt);
      }
    }

    this.updateHazards(boss, dt);

    const hasLiveShockwave = boss.hazards.some(h => h.type === 'rooftop_shockwave' || h.type === 'orbital_circles');
    boss.wantsJumpCue = hasLiveShockwave ||
      (boss.state === 'attack' && boss.moveId === 'aura_shockwave' && !boss.inRecovery) ||
      (boss.orbitalWave && boss.orbitalWave.flashActive);

    if (boss.state === 'dead') {
      boss.vx = 0; boss.vz = 0;
      boss.activeAttack = null;
      return;
    }

    if (boss.state === 'intro') {
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
      if (boss.stateTimer >= 0.60) {
        boss.state = 'idle';
        boss.stateTimer = 0;
        boss.idleDuration = 0.28;
      }
      return;
    }

    if (boss.state === 'phase2_transition') {
      boss.vx = 0; boss.vz = 0;
      const dur = VD.phase2TransitionDuration; // 2.2 s
      const p = clamp(boss.stateTimer / dur, 0, 1);
      boss.morphProgress = p;
      const scaleT = clamp((boss.stateTimer - 0.50) / 1.05, 0, 1);
      boss.visualScale = lerp(VD.modelScale, VD.p2ModelScale, scaleT);
      boss.scaleFactor = lerp(1.0, VD.p2Height / VD.height, scaleT);
      boss.radius = lerp(VD.radius, VD.p2Radius, scaleT);
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 4.0);

      if (!boss.fired.morphBurst && boss.stateTimer >= 0.95) {
        boss.fired.morphBurst = true;
        if (api) {
          api.triggerShake(0.42, 0.35);
          api.spawnSparks(boss.x, 1.8, boss.z, 36, 0xff2e58, 6, 16, 2.8);
          api.spawnRing(boss.x, 0.14, boss.z, 0.5, 7.8, 0xff2855, 0.42, true);
        }
        if (dist < 4.8) {
          const nx = dist > 0.01 ? dx / dist : 0;
          const nz = dist > 0.01 ? dz / dist : 1;
          player.x += nx * (5.2 - dist);
          player.z += nz * (5.2 - dist);
          clampToArena(player);
        }
      }
      if (boss.stateTimer >= dur) {
        boss.morphProgress = 1.0;
        boss.visualScale = VD.p2ModelScale;
        boss.scaleFactor = VD.p2Height / VD.height;
        boss.radius = VD.p2Radius;
        this.finishAttack(boss);
        boss.idleDuration = 0.18;
      }
      return;
    }

    if (boss.state === 'stagger') {
      boss.vx *= Math.pow(0.04, dt);
      boss.vz *= Math.pow(0.04, dt);
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToArena(boss);
      if (boss.stateTimer >= VD.staggerDuration) {
        boss.posture = Math.floor(boss.maxPosture * 0.35);
        this.finishAttack(boss);
      }
      return;
    }

    if (boss.state === 'deathblow_victim') {
      boss.vx = 0; boss.vz = 0;
      return;
    }

    if (boss.state === 'idle') {
      boss.activeAttack = null;
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * (boss.phase >= 2 ? 9.5 : 8.0));

      // Execute pending real-time character reaction (shuriken, jump, back-dash, heavy, heal!)
      if (boss.reactionPending) {
        boss.reactionPending.timer -= dt;
        if (boss.reactionPending.timer <= 0) {
          const rp = boss.reactionPending;
          boss.reactionPending = null;
          this.startMove(boss, rp.moveId, player, rp.opts || {});
          return;
        }
      }

      // Aggressive relentless stalking & tight flanking!
      const idealDist = boss.phase >= 2 ? 4.2 : 3.6;
      const moveSpd = boss.phase >= 2 ? VD.p2WalkSpeed : VD.walkSpeed;
      const strafeSpd = VD.strafeSpeed * (boss.phase >= 2 ? 1.15 : 1.0);
      const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
      const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);

      let mvFwd = 0;
      if (dist > idealDist + 0.45) mvFwd = moveSpd;
      else if (dist < idealDist - 1.4) mvFwd = -moveSpd * 0.35;
      boss.vx = fwdX * mvFwd + rightX * strafeSpd * boss.strafeDir;
      boss.vz = fwdZ * mvFwd + rightZ * strafeSpd * boss.strafeDir;
      boss.x += boss.vx * dt;
      boss.z += boss.vz * dt;
      clampToArena(boss);

      if (boss.stateTimer >= boss.idleDuration) {
        const next = this.selectNextMove(boss, player);
        this.startMove(boss, next, player);
      }
      return;
    }

    // --- ATTACK EXECUTION ---
    if (boss.state !== 'attack') return;
    const m = boss.moveId;
    const t = boss.stateTimer;
    const tm = boss.moveTimings;
    const isP2 = boss.phase >= 2;
    const reachScale = isP2 ? (6.3 / 4.9) : 1.0;
    boss.activeAttack = null;
    boss.shockwaveSlamming = false;
    boss.dashCorridor = null;
    boss.sweepPreview = null;
    boss.orbitalWave = null;

    if (m === 'crimson_sweep' || m === 'turn_sweep') {
      if (t < tm.w1) {
        if (t < (tm.hold1 || tm.w1 * 0.65)) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * (m === 'turn_sweep' ? 14.0 : 8.2));
        } else {
          const hp = clamp((t - tm.hold1) / Math.max(0.04, tm.w1 - tm.hold1), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.56, kind: 'sweep', dir: 1, progress: hp };
        }
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / Math.max(0.05, tm.w1), 0, 1);
      } else if (t < tm.h1End) {
        boss.telegraphType = null;
        if (!boss.fired.h1) {
          boss.fired.h1 = true;
          boss.fired.h1Id = this.nextSwingId(boss);
          Audio.playPlasmaSwing(isP2, true);
        }
        const fwdSpd = dist > 2.2 * reachScale ? 5.6 : 1.2;
        boss.x += Math.sin(boss.yaw) * fwdSpd * dt;
        boss.z += Math.cos(boss.yaw) * fwdSpd * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.h1Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.64,
          damage: isP2 ? VD.damage.sweepP2 : VD.damage.sweepP1,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else if (tm.w2 && t < tm.w2) {
        if (t < (tm.hold2 || tm.w2)) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        } else {
          const hp = clamp((t - tm.hold2) / Math.max(0.04, tm.w2 - tm.hold2), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.56, kind: 'sweep', dir: -1, progress: hp };
        }
        boss.telegraphType = 'normal';
      } else if (tm.h2End && t < tm.h2End) {
        boss.telegraphType = null;
        if (!boss.fired.h2) {
          boss.fired.h2 = true;
          boss.fired.h2Id = this.nextSwingId(boss);
          Audio.playPlasmaSwing(isP2, true);
        }
        const fwdSpd = dist > 2.2 * reachScale ? 5.0 : 1.0;
        boss.x += Math.sin(boss.yaw) * fwdSpd * dt;
        boss.z += Math.cos(boss.yaw) * fwdSpd * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.h2Id, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.64,
          damage: isP2 ? VD.damage.sweepP2 : VD.damage.sweepP1,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        // Live mid-combo branch after Hit 2 (180° flank check OR P2 left-arm Shield Bash check!)
        if (m === 'crimson_sweep' && !boss.fired.branched && tm.branch2At && t >= tm.branch2At) {
          boss.fired.branched = true;
          const angOff = Math.abs(normalizeAngle(toPlayerYaw - boss.yaw));
          const parrySpam = boss.playerProfile && boss.playerProfile.parrySpamRate >= 2;
          if (angOff > (105 * Math.PI) / 180 && dist < 5.2) {
            boss.playerProfile.lastBranch = 'turn_sweep (flanked)';
            this.startMove(boss, 'turn_sweep', player);
            return;
          }
          if (isP2 && dist < 4.5 && (parrySpam || player.state === 'guard')) {
            boss.playerProfile.lastBranch = 'shield_bash (guard-crush)';
            this.startMove(boss, 'shield_bash', player);
            return;
          }
        }

        if (tm.w3 && t < tm.w3) {
          // Hit 3: Diagonal Rising Cross-Cut coil -> peak hold + sweep preview!
          if (t < (tm.hold3 || tm.w3)) {
            boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.2);
          } else {
            const hp = clamp((t - tm.hold3) / Math.max(0.04, tm.w3 - tm.hold3), 0, 1);
            boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.48, kind: 'sweep', dir: 1, progress: hp };
          }
          boss.telegraphType = 'normal';
        } else if (tm.h3End && t < tm.h3End) {
          boss.telegraphType = null;
          if (!boss.fired.h3) {
            boss.fired.h3 = true;
            boss.fired.h3Id = this.nextSwingId(boss);
            Audio.playPlasmaSwing(true, true);
          }
          const fwdSpd = dist > 2.2 * reachScale ? 5.2 : 1.0;
          boss.x += Math.sin(boss.yaw) * fwdSpd * dt;
          boss.z += Math.cos(boss.yaw) * fwdSpd * dt;
          clampToArena(boss);
          boss.activeAttack = {
            swingId: boss.fired.h3Id, type: 'arc', originX: boss.x, originZ: boss.z,
            yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.50,
            damage: isP2 ? VD.damage.risingCutP2 : VD.damage.risingCutP1,
            postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
          };
        } else if (tm.w4 && t < tm.w4) {
          // Hit 4 (60% branch!): Delayed Heavy Overhead Cleave OR Low-Crouch Advancing Spin Sweep!
          const isOv4 = boss.moveOpts.finisher4 === 'overhead';
          if (isOv4) boss.wantsOverheadCamera = true;
          if (t < (tm.hold4 || tm.w4)) {
            boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * (isOv4 ? 6.4 : 8.5));
          } else {
            const hp = clamp((t - tm.hold4) / Math.max(0.04, tm.w4 - tm.hold4), 0, 1);
            boss.sweepPreview = isOv4
              ? { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.3 * reachScale, width: 1.38, kind: 'cleave', progress: hp }
              : { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.1 * reachScale, halfAngle: Math.PI, kind: 'sweep', dir: 1, progress: hp };
          }
          boss.telegraphType = 'normal';
          boss.hiltFlashTimer = 0.14;
        } else if (tm.h4End && t < tm.h4End) {
          const isOv4 = boss.moveOpts.finisher4 === 'overhead';
          boss.telegraphType = null;
          if (!boss.fired.h4) {
            boss.fired.h4 = true;
            boss.fired.h4Id = this.nextSwingId(boss);
            Audio.playPlasmaSwing(true, true);
            if (isOv4) {
              Audio.playRooftopShockwave();
              if (api) {
                api.triggerShake(0.28, 0.20);
                const sx = boss.x + Math.sin(boss.yaw) * (2.4 * reachScale);
                const sz = boss.z + Math.cos(boss.yaw) * (2.4 * reachScale);
                api.spawnCrackDecal(sx, sz, 2.2 * reachScale, true);
                api.spawnSparks(sx, 0.14, sz, 16, 0xff2c48, 4, 10, 2.4);
              }
              // Short jumpable scorch ripple on 4th-hit Overhead Cleave!
              boss.hazards.push({
                type: 'low_ripple',
                swingId: this.nextSwingId(boss),
                x: boss.x + Math.sin(boss.yaw) * (2.0 * reachScale),
                z: boss.z + Math.cos(boss.yaw) * (2.0 * reachScale),
                currentRadius: 0.65,
                maxRadius: 5.4 * reachScale,
                bandThickness: 0.85,
                speed: 10.6,
                hitMaxY: 0.78,
                damage: VD.damage.overheadRipple,
                isCrimson: true,
                unparryable: false, unblockable: false, jumpable: true
              });
            } else if (api) {
              api.triggerShake(0.20, 0.16);
            }
          }
          if (!isOv4) {
            // Advancing Low-Crouch 360° Spin Sweep forward drive!
            const advSpd = dist > 2.0 * reachScale ? 7.4 : 2.2;
            boss.x += Math.sin(boss.yaw) * advSpd * dt;
            boss.z += Math.cos(boss.yaw) * advSpd * dt;
            clampToArena(boss);
          }
          boss.activeAttack = {
            swingId: boss.fired.h4Id, type: 'arc', originX: boss.x, originZ: boss.z,
            yaw: boss.yaw,
            radius: (isOv4 ? 5.3 : 5.1) * reachScale,
            halfAngle: isOv4 ? 1.25 : Math.PI,
            damage: isOv4
              ? (isP2 ? VD.damage.overheadP2 : VD.damage.overheadP1)
              : (isP2 ? VD.damage.spinSweepP2 : VD.damage.spinSweepP1),
            postureOnDeflect: isOv4 ? VD.postureOnDeflect.heavy : VD.postureOnDeflect.medium,
            weight: isOv4 ? 'heavy' : 'medium',
            isPerilous: false
          };
        } else {
          boss.inRecovery = true;
          if (t >= tm.end) this.finishAttack(boss);
        }
      }
      return;
    }

    if (m === 'feint_combo') {
      // Deceptive Overhead Fakeout -> Red-Gold Feint Spark -> Clear Peak Hold -> Low Sweep + Plasma Wave!
      if (t < tm.feintAt) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.2);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.feintAt, 0, 1);
      } else if (!boss.fired.feintResolved) {
        boss.fired.feintResolved = true;
        boss.feintGlintTimer = 0.22;
        Audio.playHeavyGlint();
        if (api) api.spawnSparks(boss.x + Math.sin(boss.yaw) * 0.8, 2.2, boss.z + Math.cos(boss.yaw) * 0.8, 12, 0xffa648, 3, 9, 2.4);
        if (isP2 && (player.state === 'guard' || Math.random() < 0.35)) {
          boss.playerProfile.lastBranch = 'feint -> shield_bash';
          this.startMove(boss, 'shield_bash', player);
          return;
        }
        boss.playerProfile.lastBranch = 'feint -> low_sweep_wave';
      } else if (t < tm.sweepStart) {
        if (t < tm.holdStart) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
        } else {
          const hp = clamp((t - tm.holdStart) / Math.max(0.04, tm.sweepStart - tm.holdStart), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.56, kind: 'sweep', dir: 1, progress: hp };
        }
      } else if (t < tm.sweepEnd) {
        if (!boss.fired.lowSweep) {
          boss.fired.lowSweep = true;
          boss.fired.lowSweepId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
          boss.hazards.push({
            type: 'shockwave_line',
            swingId: this.nextSwingId(boss),
            x: boss.x + Math.sin(boss.yaw) * 1.4,
            z: boss.z + Math.cos(boss.yaw) * 1.4,
            yaw: boss.yaw,
            speed: 13.5,
            traveled: 0,
            maxDist: 10.5,
            width: 1.45,
            hitMinY: 0,
            hitMaxY: 0.78, // jumpable OR parryable!
            damage: VD.damage.plasmaWave,
            postureOnDeflect: 14,
            weight: 'light',
            isCrimson: true
          });
        }
        boss.x += Math.sin(boss.yaw) * 5.8 * dt;
        boss.z += Math.cos(boss.yaw) * 5.8 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.lowSweepId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.65,
          damage: isP2 ? VD.damage.feintLowSweepP2 : VD.damage.feintLowSweep,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'blink_assault') {
      // Visible Non-Teleporting Dash-Flank Assault: full wind-up w/ locked corridor -> visible 0.24s glide -> coiled slash -> fair recovery!
      if (t < tm.chargeEnd) {
        boss.vx = 0; boss.vz = 0;
        boss.telegraphType = 'normal';
        const locked = t >= tm.lockAt;
        if (!locked) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
          boss.moveOpts.lockedYaw = boss.yaw;
        } else if (!boss.fired.blinkLock) {
          boss.fired.blinkLock = true;
          boss.dashStarFlash = 0.24;
          boss.perilousFlashTimer = 0.24;
          Audio.playDashLockPing();
          // Compute visible flank destination cleanly at lock moment!
          const flankAng = normalizeAngle(toPlayerYaw + Math.PI + boss.moveOpts.flankSign * 0.72);
          let destX = player.x + Math.sin(flankAng) * (isP2 ? 3.2 : 2.6);
          let destZ = player.z + Math.cos(flankAng) * (isP2 ? 3.2 : 2.6);
          const destR = Math.hypot(destX, destZ);
          const limit = (CONFIG.ARENA.activeWalkRadius || 12.8) - 0.6;
          if (destR > limit) { destX *= limit / destR; destZ *= limit / destR; }
          boss.moveOpts.startX = boss.x; boss.moveOpts.startZ = boss.z;
          boss.moveOpts.destX = destX; boss.moveOpts.destZ = destZ;
          boss.moveOpts.lockedYaw = Math.atan2(destX - boss.x, destZ - boss.z);
          boss.yaw = boss.moveOpts.lockedYaw;
        }
        const corridorLen = boss.fired.blinkLock
          ? Math.max(2.0, Math.hypot(boss.moveOpts.destX - boss.x, boss.moveOpts.destZ - boss.z))
          : Math.min(9.5, Math.max(3.5, dist));
        boss.dashCorridor = {
          x: boss.x, z: boss.z, yaw: boss.moveOpts.lockedYaw,
          length: corridorLen, halfWidth: 0.95,
          progress: clamp(t / tm.chargeEnd, 0, 1), locked
        };
      } else if (t < tm.glideEnd) {
        boss.isDashing = true;
        if (!boss.fired.glideStart) {
          boss.fired.glideStart = true;
          boss.fired.aftStep = 0;
          Audio.playBlinkStep();
        }
        const f = clamp((t - tm.chargeEnd) / Math.max(0.05, tm.glideEnd - tm.chargeEnd), 0, 1);
        const ef = f * f * (3 - 2 * f); // smoothstep glide!
        boss.x = lerp(boss.moveOpts.startX ?? boss.x, boss.moveOpts.destX ?? boss.x, ef);
        boss.z = lerp(boss.moveOpts.startZ ?? boss.z, boss.moveOpts.destZ ?? boss.z, ef);
        clampToArena(boss);
        if (api && api.spawnDashAfterimage && f >= boss.fired.aftStep * 0.30 && boss.fired.aftStep < 3) {
          boss.fired.aftStep++;
          api.spawnDashAfterimage(boss.x, 0, boss.z, boss.yaw, 0xff1e42, isP2 ? 1.50 : 1.22);
        }
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 12.0);
      } else if (t < tm.slashStart) {
        boss.isDashing = false;
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 10.0);
        const hp = clamp((t - tm.glideEnd) / Math.max(0.05, tm.slashStart - tm.glideEnd), 0, 1);
        boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.52, kind: 'sweep', dir: 1, progress: hp };
      } else if (t < tm.slashEnd) {
        if (!boss.fired.slash) {
          boss.fired.slash = true;
          boss.fired.slashId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
        }
        boss.x += Math.sin(boss.yaw) * 5.6 * dt;
        boss.z += Math.cos(boss.yaw) * 5.6 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.slashId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.9 * reachScale, halfAngle: 1.56,
          damage: isP2 ? VD.damage.blinkSlashP2 : VD.damage.blinkSlash,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'force_pull') {
      // Dark Force Tractor Pull -> yanks target straight into blade range unless Cyber Dashed!
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
      if (!boss.fired.tether) {
        boss.fired.tether = true;
        boss.fired.tetherId = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'force_tether',
          swingId: boss.fired.tetherId,
          ox: boss.x, oz: boss.z,
          tx: player.x, tz: player.z,
          timer: 0, duration: tm.pullAt, flash: false
        });
      }
      const teth = boss.hazards.find(h => h.swingId === boss.fired.tetherId);
      if (teth) {
        teth.ox = boss.x; teth.oz = boss.z;
        teth.tx = player.x; teth.tz = player.z;
        if (t >= tm.flashAt) teth.flash = true;
      }

      if (t < tm.pullAt) {
        boss.telegraphType = 'aoe';
        if (!boss.fired.flash && t >= tm.flashAt) {
          boss.fired.flash = true;
          boss.aoeFlashTimer = 0.20;
          Audio.playAoeFlash();
        }
      } else if (!boss.fired.pulled) {
        boss.fired.pulled = true;
        boss.telegraphType = null;
        Audio.playAuraBurst();
        const pulled = api && api.tryForcePull ? api.tryForcePull(4.8) : false;
        if (pulled) {
          // Follow pulled target with a fair readable Crimson Sweep (never instant Aura Burst!)
          this.startMove(boss, 'crimson_sweep', player, { force3rd: false });
          return;
        }
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'anti_air_slash') {
      // Fast Rising Plasma Arc catching airborne jumpers + launching vertical red crescent wave!
      if (t < tm.wind) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 12.0);
        boss.telegraphType = 'normal';
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!boss.fired.aa) {
          boss.fired.aa = true;
          boss.fired.aaId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
          boss.hazards.push({
            type: 'shockwave_line',
            swingId: this.nextSwingId(boss),
            x: boss.x + Math.sin(boss.yaw) * 1.4,
            z: boss.z + Math.cos(boss.yaw) * 1.4,
            yaw: boss.yaw,
            speed: 16.5,
            traveled: 0,
            maxDist: 11.5,
            width: 1.15,
            hitMinY: 0,
            hitMaxY: 2.8, // catches jumpers mid-air!
            damage: VD.damage.plasmaWave,
            postureOnDeflect: 16,
            weight: 'medium',
            isCrimson: true,
            isVertical: true
          });
        }
        boss.x += Math.sin(boss.yaw) * 6.0 * dt;
        boss.z += Math.cos(boss.yaw) * 6.0 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.aaId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.35,
          hitMinY: 0.0, hitMaxY: 3.6,
          damage: isP2 ? VD.damage.antiAirSlashP2 : VD.damage.antiAirSlash,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'force_sidestep') {
      // Phase I Reactive Sidestep Counter against player heavy/committed attacks!
      if (t < tm.stepEnd) {
        boss.isDashing = true;
        const rightX = Math.cos(boss.yaw), rightZ = -Math.sin(boss.yaw);
        boss.vx = rightX * boss.moveOpts.side * 12.8;
        boss.vz = rightZ * boss.moveOpts.side * 12.8;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);
        if (!boss.fired.aft && t >= 0.04 && api && api.spawnDashAfterimage) {
          boss.fired.aft = true;
          api.spawnDashAfterimage(boss.x, 0, boss.z, boss.yaw, 0xff1e42, 1.25);
        }
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 14.0);
      } else if (t < tm.actStart) {
        boss.isDashing = false; boss.vx = 0; boss.vz = 0;
        if (t < (tm.holdStart || tm.actStart)) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 12.0);
        } else {
          const hp = clamp((t - tm.holdStart) / Math.max(0.04, tm.actStart - tm.holdStart), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.0, halfAngle: 1.48, kind: 'sweep', dir: 1, progress: hp };
        }
      } else if (t < tm.actEnd) {
        if (!boss.fired.riposte) {
          boss.fired.riposte = true;
          boss.fired.riposteId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
        }
        boss.x += Math.sin(boss.yaw) * 8.5 * dt;
        boss.z += Math.cos(boss.yaw) * 8.5 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.riposteId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.0, halfAngle: 1.48,
          damage: VD.damage.sidestepRiposte,
          postureOnDeflect: VD.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'sentinel_counter') {
      // Phase II Sentinel Metallic Shield Guard -> If struck, explodes immediately into unparryable Counter-Crush!
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 10.0);
      if (tm.counterStart < 0) {
        if (boss.sentinelCounterTriggered) {
          tm.counterStart = t;
          boss.sentinelCounterArmed = false;
          boss.perilousFlashTimer = 0.24;
          Audio.playAoeFlash();
          if (api) {
            api.spawnSparks(boss.x + Math.sin(boss.yaw) * 1.1, 1.7, boss.z + Math.cos(boss.yaw) * 1.1, 22, 0xff3b52, 5, 14, 2.7);
            api.spawnRing(boss.x, 1.6, boss.z, 0.3, 2.4, 0xff2855, 0.24, false);
          }
          return;
        }
        if (t >= tm.guardDur) {
          boss.sentinelCounterArmed = false;
          boss.sentinelShieldBlocking = false;
          boss.inRecovery = true;
          if (t >= tm.end) this.finishAttack(boss);
        }
        return;
      }

      // Counter-Crush Triggered!
      const ct = t - tm.counterStart;
      if (ct < tm.crushWind) {
        boss.telegraphType = 'perilous';
      } else if (ct < tm.crushEnd) {
        boss.telegraphType = null;
        if (!boss.fired.crush) {
          boss.fired.crush = true;
          boss.fired.crushId = this.nextSwingId(boss);
          Audio.playRooftopShockwave();
          Audio.playPlasmaSwing(true, true);
          if (api) api.triggerShake(0.36, 0.26);
        }
        boss.x += Math.sin(boss.yaw) * 10.5 * dt;
        boss.z += Math.cos(boss.yaw) * 10.5 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.crushId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.8, halfAngle: 1.48,
          damage: VD.damage.counterCrush, postureOnDeflect: 0, weight: 'heavy',
          isPerilous: true, unparryable: true, unblockable: true
        };
      } else {
        boss.sentinelShieldBlocking = false;
        boss.inRecovery = true;
        if (ct >= tm.crushEnd + 1.02) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'overhead_cleave') {
      boss.wantsOverheadCamera = true;
      if (t < tm.wind) {
        if (t < (tm.holdStart || tm.wind * 0.65)) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
        } else {
          // Stage 2 Peak Overhead Hold: project narrow vertical cleave ground line!
          const hp = clamp((t - tm.holdStart) / Math.max(0.04, tm.wind - tm.holdStart), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.0 * reachScale, width: 1.35, kind: 'cleave', progress: hp };
        }
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!boss.fired.slam) {
          boss.fired.slam = true;
          boss.fired.slamId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
          Audio.playRooftopShockwave();
          if (api) {
            api.triggerShake(0.28, 0.22);
            const sx = boss.x + Math.sin(boss.yaw) * (2.6 * reachScale);
            const sz = boss.z + Math.cos(boss.yaw) * (2.6 * reachScale);
            api.spawnCrackDecal(sx, sz, 2.4 * reachScale, true);
            api.spawnSparks(sx, 0.14, sz, 18, 0xff2c48, 4, 11, 2.5);
          }
          boss.hazards.push({
            type: 'low_ripple',
            swingId: this.nextSwingId(boss),
            x: boss.x + Math.sin(boss.yaw) * (2.2 * reachScale),
            z: boss.z + Math.cos(boss.yaw) * (2.2 * reachScale),
            currentRadius: 0.7,
            maxRadius: 6.2 * reachScale,
            bandThickness: 0.9,
            speed: 10.8,
            hitMaxY: 0.78,
            damage: VD.damage.overheadRipple,
            isCrimson: true,
            unparryable: false, unblockable: false, jumpable: true
          });
          if (isP2) {
            boss.hazards.push({
              type: 'shockwave_line',
              swingId: this.nextSwingId(boss),
              x: boss.x + Math.sin(boss.yaw) * 1.8,
              z: boss.z + Math.cos(boss.yaw) * 1.8,
              yaw: boss.yaw,
              speed: 14.5,
              traveled: 0,
              maxDist: 12.5,
              width: 1.25,
              hitMinY: 0,
              hitMaxY: 2.6,
              damage: VD.damage.plasmaWave,
              postureOnDeflect: 16,
              weight: 'medium',
              isCrimson: true,
              isVertical: true
            });
          }
        }
        boss.activeAttack = {
          swingId: boss.fired.slamId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.0 * reachScale, halfAngle: 1.12,
          damage: isP2 ? VD.damage.overheadP2 : VD.damage.overheadP1,
          postureOnDeflect: VD.postureOnDeflect.heavy, weight: 'heavy', isPerilous: false
        };
      } else {
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'advance_thrust') {
      // Deep-Crouch Dash: 0.52s P1 (lock t-0.22s) / 0.48s P2 (lock t-0.20s) -> 0.25-0.27s visible dash -> optional P2 Reverse Cleave -> 0.82s skid!
      const reach = boss.moveOpts.dashReach || (isP2 ? DASH.p2Reach : DASH.p1Reach);
      const hw = boss.moveOpts.halfWidth || DASH.halfWidth;
      const lockLead = boss.moveOpts.lockLead || (isP2 ? DASH.p2LockLead : DASH.p1LockLead);
      if (t < tm.wind) {
        boss.vx = 0; boss.vz = 0;
        const locked = t >= tm.lockAt;
        if (t < tm.trackEnd) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 9.5);
          boss.moveOpts.lockedYaw = boss.yaw;
        } else if (!locked) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 2.5);
          boss.moveOpts.lockedYaw = boss.yaw;
        } else {
          boss.yaw = boss.moveOpts.lockedYaw;
          if (!boss.fired.dashLocked) {
            boss.fired.dashLocked = true;
            boss.dashStarFlash = lockLead;
            boss.perilousFlashTimer = lockLead;
            Audio.playDashLockPing();
            if (api) api.spawnSparks(boss.x, 0.82, boss.z, 10, 0xffe4e8, 3.5, 8.5, 2.3);
          }
        }
        boss.telegraphType = locked ? 'perilous' : 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.dashCorridor = {
          x: boss.x, z: boss.z,
          yaw: boss.moveOpts.lockedYaw,
          length: reach,
          halfWidth: hw,
          progress: clamp(t / tm.wind, 0, 1),
          locked
        };
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        boss.isDashing = true;
        const lYaw = boss.moveOpts.lockedYaw;
        boss.yaw = lYaw;
        if (!boss.fired.thrust) {
          boss.fired.thrust = true;
          boss.fired.thrustId = this.nextSwingId(boss);
          boss.fired.dashAftStep = 0;
          Audio.playPlasmaSwing(true, true, true);
        }
        const f = clamp((t - tm.wind) / Math.max(0.05, tm.travel), 0, 1);
        const speedProfile = 0.85 + Math.sin(f * Math.PI) * 0.45;
        const dashSpd = ((reach * 0.78) / Math.max(0.1, tm.travel)) * speedProfile;
        boss.vx = Math.sin(lYaw) * dashSpd;
        boss.vz = Math.cos(lYaw) * dashSpd;
        boss.x += boss.vx * dt; boss.z += boss.vz * dt;
        clampToArena(boss);

        if (api && api.spawnDashAfterimage && f >= boss.fired.dashAftStep * 0.28 && boss.fired.dashAftStep < 3) {
          boss.fired.dashAftStep++;
          api.spawnDashAfterimage(boss.x, 0, boss.z, lYaw, 0xff2442, isP2 ? 1.50 : 1.22);
        }

        boss.activeAttack = {
          swingId: boss.fired.thrustId, type: 'line', originX: boss.x, originZ: boss.z,
          yaw: lYaw, length: 3.8 * reachScale, halfWidth: hw,
          damage: isP2 ? VD.damage.thrustP2 : VD.damage.thrustP1,
          postureOnDeflect: VD.postureOnDeflect.thrust, weight: 'heavy', isPerilous: false
        };
      } else if (tm.revCoilEnd && t < tm.revCoilEnd) {
        // Phase II Sentinel Dash -> Immediate Reverse Cleave Coil!
        boss.isDashing = false;
        boss.vx *= Math.pow(0.005, dt); boss.vz *= Math.pow(0.005, dt);
        if (t < tm.revHold) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 11.0);
        } else {
          const hp = clamp((t - tm.revHold) / Math.max(0.04, tm.revCoilEnd - tm.revHold), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 5.5 * reachScale, halfAngle: 1.62, kind: 'sweep', dir: -1, progress: hp };
        }
        boss.telegraphType = 'normal';
      } else if (tm.revHitEnd && t < tm.revHitEnd) {
        boss.telegraphType = null;
        if (!boss.fired.revCleave) {
          boss.fired.revCleave = true;
          boss.fired.revCleaveId = this.nextSwingId(boss);
          Audio.playPlasmaSwing(true, true);
          if (api) api.triggerShake(0.24, 0.16);
        }
        boss.activeAttack = {
          swingId: boss.fired.revCleaveId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 5.5 * reachScale, halfAngle: 1.64,
          damage: VD.damage.dashReverseP2,
          postureOnDeflect: VD.postureOnDeflect.heavy, weight: 'heavy', isPerilous: false
        };
      } else {
        // 0.82 s Grounded Braking Slide/Skid Recovery (sparks off boots + extended punish opening!)
        boss.isDashing = false;
        boss.inRecovery = true;
        const recOrigin = tm.recStart || tm.actEnd;
        if (!boss.fired.brake) {
          boss.fired.brake = true;
          Audio.playDashBrake();
          if (api) {
            api.spawnSmoke(boss.x, boss.z, 6, 0.55, 1.05, 0x8e96a6);
            api.spawnSparks(boss.x, 0.14, boss.z, 12, 0xffa858, 3.0, 8.5, 2.2);
          }
        }
        if (t < tm.brakeEnd) {
          const bf = clamp(1 - (t - recOrigin) / Math.max(0.05, tm.brakeEnd - recOrigin), 0, 1);
          const skidSpd = 6.2 * bf * bf;
          boss.vx = Math.sin(boss.yaw) * skidSpd;
          boss.vz = Math.cos(boss.yaw) * skidSpd;
          boss.x += boss.vx * dt; boss.z += boss.vz * dt;
          clampToArena(boss);
          if (api && Math.random() < 0.35) api.spawnSparks(boss.x, 0.10, boss.z, 2, 0xffb868, 2.0, 5.5, 2.0);
        } else {
          boss.vx = 0; boss.vz = 0;
        }
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'orbital_laser_slam') {
      // Phase II Signature: Overhead Colossal Sword Slam -> Wave 1 (11 equally-spaced circles) -> 65% Wave 2 (+36 deg, 10 circles) -> 1.35s steam punish!
      if (t < tm.slamWind) {
        boss.wantsOverheadCamera = true;
        if (t < tm.slamWind * 0.65) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 5.2);
        boss.telegraphType = 'aoe';
        boss.telegraphIntensity = clamp(t / tm.slamWind, 0, 1);
        if (api && Math.random() < 0.45) {
          api.spawnInwardSparks(boss.x, 2.4, boss.z, 3.6, 2, 0xff345c);
        }
        return;
      }

      if (!boss.fired.deckSlam) {
        boss.fired.deckSlam = true;
        Audio.playPlasmaSwing(true, true);
        Audio.playRooftopShockwave();
        if (api) {
          api.triggerShake(0.36, 0.28);
          const sx = boss.x + Math.sin(boss.yaw) * 2.2;
          const sz = boss.z + Math.cos(boss.yaw) * 2.2;
          api.spawnCrackDecal(sx, sz, 3.0, true);
          api.spawnSparks(sx, 0.18, sz, 24, 0xff3254, 5, 14, 2.6);
          api.spawnRing(sx, 0.12, sz, 0.5, 6.2, 0xff3058, 0.34, true);
        }
      }

      if (t < tm.w1PrevEnd) {
        const flash = t >= tm.w1Flash;
        if (flash && !boss.fired.w1Chime) {
          boss.fired.w1Chime = true;
          Audio.playOrbitalChime();
        }
        boss.orbitalWave = {
          waveNum: 1,
          circles: boss.moveOpts.w1Circles,
          phase: 'preview',
          progress: clamp((t - tm.slamWind) / ORB.wave1Preview, 0, 1),
          flashActive: flash,
          visualHeight: ORB.visualHeight
        };
        return;
      }

      if (t < tm.w1EruptEnd) {
        if (!boss.fired.w1Erupt) {
          boss.fired.w1Erupt = true;
          Audio.playOrbitalErupt();
          if (api) api.triggerShake(0.28, 0.22);
          boss.hazards.push({
            type: 'orbital_circles',
            swingId: this.nextSwingId(boss),
            waveNum: 1,
            circles: boss.moveOpts.w1Circles,
            hitForgiveness: ORB.hitForgiveness,
            hitMaxY: ORB.hitMaxY,
            damage: ORB.damage,
            hitApplied: false,
            timer: 0,
            duration: ORB.eruptDuration,
            unparryable: true,
            unblockable: true,
            jumpable: true
          });
        }
        boss.orbitalWave = {
          waveNum: 1,
          circles: boss.moveOpts.w1Circles,
          phase: 'erupt',
          progress: clamp((t - tm.w1PrevEnd) / ORB.eruptDuration, 0, 1),
          flashActive: false,
          visualHeight: ORB.visualHeight
        };
        return;
      }

      if (boss.moveOpts.doWave2 && t < tm.w2EruptEnd) {
        if (t < tm.w2Start) {
          boss.orbitalWave = null;
          return;
        }
        if (t < tm.w2PrevEnd) {
          const flash = t >= tm.w2Flash;
          if (flash && !boss.fired.w2Chime) {
            boss.fired.w2Chime = true;
            Audio.playOrbitalChime();
          }
          boss.orbitalWave = {
            waveNum: 2,
            circles: boss.moveOpts.w2Circles,
            phase: 'preview',
            progress: clamp((t - tm.w2Start) / ORB.wave2Preview, 0, 1),
            flashActive: flash,
            visualHeight: ORB.visualHeight
          };
          return;
        }
        if (!boss.fired.w2Erupt) {
          boss.fired.w2Erupt = true;
          Audio.playOrbitalErupt();
          if (api) api.triggerShake(0.28, 0.22);
          boss.hazards.push({
            type: 'orbital_circles',
            swingId: this.nextSwingId(boss),
            waveNum: 2,
            circles: boss.moveOpts.w2Circles,
            hitForgiveness: ORB.hitForgiveness,
            hitMaxY: ORB.hitMaxY,
            damage: ORB.damage,
            hitApplied: false,
            timer: 0,
            duration: ORB.eruptDuration,
            unparryable: true,
            unblockable: true,
            jumpable: true
          });
        }
        boss.orbitalWave = {
          waveNum: 2,
          circles: boss.moveOpts.w2Circles,
          phase: 'erupt',
          progress: clamp((t - tm.w2PrevEnd) / ORB.eruptDuration, 0, 1),
          flashActive: false,
          visualHeight: ORB.visualHeight
        };
        return;
      }

      // 1.35 s Chest-Vent Steam Punish Recovery!
      boss.orbitalWave = null;
      boss.wantsCameraPullback = false;
      boss.wantsOverheadCamera = false;
      boss.telegraphType = null;
      boss.overheatSteam = true;
      boss.inRecovery = true;
      boss.steamTimer += dt;
      if (boss.steamTimer >= 0.15 && api) {
        boss.steamTimer = 0;
        api.spawnExhaleMist(boss.x + Math.sin(boss.yaw) * 0.45, 2.25, boss.z + Math.cos(boss.yaw) * 0.45);
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    if (m === 'shield_bash') {
      if (t < tm.wind) {
        if (t < (tm.holdStart || tm.wind * 0.65)) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.2);
        } else {
          const hp = clamp((t - tm.holdStart) / Math.max(0.04, tm.wind - tm.holdStart), 0, 1);
          boss.sweepPreview = { x: boss.x, z: boss.z, yaw: boss.yaw, radius: 4.5, halfAngle: 1.38, kind: 'sweep', dir: -1, progress: hp, isPerilous: true };
        }
        boss.telegraphType = 'perilous';
        boss.perilousFlashTimer = 0.18;
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!boss.fired.bash) {
          boss.fired.bash = true;
          boss.fired.bashId = this.nextSwingId(boss);
          Audio.playRooftopShockwave();
          Audio.playShieldDeflect();
          if (api) {
            api.triggerShake(0.32, 0.22);
            api.spawnSparks(boss.x + Math.sin(boss.yaw) * 1.4, 1.4, boss.z + Math.cos(boss.yaw) * 1.4, 18, 0xff3b52, 5, 13, 2.5);
          }
        }
        boss.x += Math.sin(boss.yaw) * 8.4 * dt;
        boss.z += Math.cos(boss.yaw) * 8.4 * dt;
        clampToArena(boss);
        boss.activeAttack = {
          swingId: boss.fired.bashId, type: 'arc', originX: boss.x, originZ: boss.z,
          yaw: boss.yaw, radius: 4.5, halfAngle: 1.38,
          damage: VD.damage.shieldBash, postureOnDeflect: 0, weight: 'heavy',
          isPerilous: true, unparryable: true, unblockable: true
        };
      } else {
        boss.sentinelShieldBlocking = false;
        boss.inRecovery = true;
        if (t >= tm.end) this.finishAttack(boss);
      }
      return;
    }

    if (m === 'aura_burst') {
      const rad = isP2 ? BURST.p2Radius : BURST.p1Radius;
      if (t < tm.erupt) {
        boss.telegraphType = 'aoe';
        boss.telegraphIntensity = clamp(t / tm.erupt, 0, 1);
        const flash = t >= tm.flash;
        boss.aoeTelegraph = { x: boss.x, z: boss.z, radius: rad, progress: t / tm.erupt, kind: 'aura_burst', flashActive: flash };
        if (Math.random() < 0.45 && api) {
          api.spawnInwardSparks(boss.x, 1.4, boss.z, rad, 2, 0xff3078);
        }
        if (!boss.fired.flash && flash) {
          boss.fired.flash = true;
          boss.aoeFlashTimer = BURST.flashLead;
          Audio.playAoeFlash();
        }
      } else if (!boss.fired.erupt) {
        boss.fired.erupt = true;
        boss.aoeTelegraph = null;
        Audio.playAuraBurst();
        if (api) {
          api.triggerShake(0.38, 0.28);
          api.spawnSparks(boss.x, 1.5, boss.z, 30, 0xff2e78, 6, 16, 2.8);
          api.spawnRing(boss.x, 0.14, boss.z, 0.6, rad, 0xff2e78, 0.36, true);
        }
        boss.hazards.push({
          type: 'aura_burst_wave',
          swingId: this.nextSwingId(boss),
          x: boss.x, z: boss.z,
          radius: rad,
          hitMaxY: BURST.height,
          timer: 0, duration: 0.30,
          damage: isP2 ? VD.damage.auraBurstP2 : VD.damage.auraBurstP1,
          unparryable: true, unblockable: true, unjumpable: true
        });
      }
      if (t >= tm.recStart) {
        boss.inRecovery = true;
        boss.telegraphType = null;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    if (m === 'aura_shockwave') {
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 4.5);
      for (let i = 0; i < tm.beats.length; i++) {
        const bt = tm.beats[i];
        const bk = `beat_${i}`;
        if (t >= bt - 0.12 && t <= bt + 0.20) boss.shockwaveSlamming = true;
        if (!boss.fired[bk] && t >= bt) {
          boss.fired[bk] = true;
          Audio.playRooftopShockwave();
          if (api) {
            api.triggerShake(0.32, 0.24);
            api.spawnSparks(boss.x, 0.20, boss.z, 22, 0xff2850, 5, 14, 2.7);
            api.spawnCrackDecal(boss.x, boss.z, 2.8, true);
          }
          boss.hazards.push({
            type: 'rooftop_shockwave',
            swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z,
            currentRadius: 0.85,
            maxRadius: AEGIS.shockwaveMaxRadius,
            visualHeight: AEGIS.shockwaveVisualHeight,
            hitMaxY: AEGIS.shockwaveHitMaxY,
            bandThickness: AEGIS.shockwaveBandThickness,
            speed: AEGIS.shockwaveSpeed,
            damage: isP2 ? VD.damage.shockwaveP2 : VD.damage.shockwaveP1,
            unparryable: true, unblockable: true, jumpable: true
          });
        }
      }

      if (t >= tm.shatterAt) {
        if (!boss.fired.shattered) {
          boss.fired.shattered = true;
          boss.auraShieldsActive = false;
          boss.sentinelShieldBlocking = false;
          boss.wantsCameraPullback = false;
          Audio.playShieldDeflect();
          if (api) {
            api.spawnSparks(boss.x, 1.6, boss.z, 26, 0xff4888, 5, 14, 2.6);
            api.spawnRing(boss.x, 1.5, boss.z, 1.8, 3.6, 0xff3b78, 0.30, true);
          }
        }
        boss.inRecovery = true;
        boss.telegraphType = null;
      }
      if (t >= tm.end) this.finishAttack(boss);
      return;
    }

    if (m === 'hyperion_laser') {
      const laserY = 1.68;
      if (!boss.fired.preview) {
        boss.fired.preview = true;
        boss.fired.prevId = this.nextSwingId(boss);
        boss.hazards.push({
          type: 'laser_preview',
          swingId: boss.fired.prevId,
          originX: boss.x, originY: laserY, originZ: boss.z,
          yaw: boss.laserYaw,
          sweepDir: boss.moveOpts.sweepDir,
          sweepArc: LASER.sweepArc,
          length: LASER.length,
          radius: LASER.radius,
          timer: 0, duration: tm.windup, flash: false
        });
      }

      if (t < tm.windup) {
        boss.laserCharging = true;
        boss.laserChargeProgress = clamp(t / tm.windup, 0, 1);
        boss.telegraphType = 'aoe';
        const pv = boss.hazards.find(h => h.swingId === boss.fired.prevId);
        if (t < tm.lockAt) {
          const desiredStart = normalizeAngle(toPlayerYaw - boss.moveOpts.sweepDir * (LASER.sweepArc * 0.42));
          boss.laserYaw = turnToward(boss.laserYaw, desiredStart, dt * 4.6);
          boss.moveOpts.startYaw = boss.laserYaw;
          if (pv) { pv.originX = boss.x; pv.originZ = boss.z; pv.yaw = boss.laserYaw; }
        } else if (!boss.fired.locked) {
          boss.fired.locked = true;
          boss.aoeFlashTimer = LASER.lockLead;
          Audio.playAoeFlash();
          if (pv) { pv.yaw = boss.moveOpts.startYaw; pv.flash = true; }
        }
        return;
      }

      if (t < tm.sweepEnd) {
        boss.laserCharging = false;
        boss.laserActive = true;
        const frac = clamp((t - tm.windup) / LASER.sweepDuration, 0, 1);
        const curYaw = normalizeAngle(boss.moveOpts.startYaw + boss.moveOpts.sweepDir * LASER.sweepArc * frac);
        boss.laserYaw = curYaw;
        boss.yaw = turnToward(boss.yaw, curYaw, dt * 3.0);

        if (!boss.fired.beam) {
          boss.fired.beam = true;
          boss.fired.beamId = this.nextSwingId(boss);
          Audio.playLaserSweep();
          if (api) api.triggerShake(0.38, 0.35);
          boss.hazards.push({
            type: 'laser_beam',
            swingId: boss.fired.beamId,
            originX: boss.x, originY: laserY, originZ: boss.z,
            yaw: curYaw,
            dirX: Math.sin(curYaw), dirZ: Math.cos(curYaw),
            length: LASER.length,
            radius: LASER.radius,
            hitMaxY: LASER.hitMaxY,
            hitImmunity: LASER.hitImmunity,
            damage: LASER.damage,
            timer: 0, duration: LASER.sweepDuration,
            unparryable: true, unblockable: true, unjumpable: true
          });
        } else {
          const bm = boss.hazards.find(h => h.swingId === boss.fired.beamId);
          if (bm) {
            bm.originX = boss.x; bm.originZ = boss.z;
            bm.yaw = curYaw; bm.dirX = Math.sin(curYaw); bm.dirZ = Math.cos(curYaw);
          }
        }
        return;
      }

      // 1.65 s Overheat Punish Window (venting white steam!)
      boss.laserCharging = false;
      boss.laserActive = false;
      boss.sentinelShieldBlocking = false;
      boss.wantsCameraPullback = false;
      boss.telegraphType = null;
      boss.overheatSteam = true;
      boss.inRecovery = true;
      boss.steamTimer += dt;
      if (boss.steamTimer >= 0.14 && api) {
        boss.steamTimer = 0;
        api.spawnExhaleMist(boss.x + Math.sin(boss.yaw) * 0.45, 2.25, boss.z + Math.cos(boss.yaw) * 0.45);
      }
      if (t >= tm.end) this.finishAttack(boss);
    }
  }
};

registerBoss('vardar', VardarBoss);
export { VardarBoss };
