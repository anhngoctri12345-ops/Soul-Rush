/* ==========================================================================
   Soul Rush 3D — Boss #1 ("The Horned Gale, Kuroda") — Deceptive 1.00x Overhaul
   - 1100 HP (P1 >65%, P2 65%-30%, P3 <=30%), Phase Posture 140 / 170 / 200
   - Strictly 1.00x Readable Tempo across ALL 3 Phases (complexity, NOT speed!)
   - 3 Visible Neutral Guard Stances: Hassō (High), Gedan (Low), Iai (Sheathed)
   - High-Guard Feint -> Fork (Delayed Slam / Jumpable Low Ankle Sweep / Retreat)
   - Crescent Fork Chain -> Cross-Cut Echo Wind Seam / 180° Sweep / Back-Hop AOE
   - Mini-Iai Bluff (punishes early rush-in OR transitions to Split-Arc Gale Thrust)
   - Leaping Cleave Fork (360° Jumpable Dust Ripple OR Close Crimson Horizon Nova)
   - Phase III Tempest Four-Hit + Judgment Iai Cross (Triple-Dash Crossing Fissures)
   - True Hyper-Armor + 0.55x AOE/Iai Wind-Up Armor + Habit-Guided Branch Selection
   ========================================================================== */
import { CONFIG } from '../config.js';
import { Audio } from '../audio.js';

const bossRegistry = new Map();

export function registerBoss(id, mod) { bossRegistry.set(id, mod); }
export function getBoss(id) { return bossRegistry.get(id) || bossRegistry.values().next().value; }
export function listBosses() { return Array.from(bossRegistry.values()); }

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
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
function clampToCourtyard(ent) {
  const r = Math.hypot(ent.x, ent.z);
  const limit = (CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA.walkRadius) - 0.15;
  if (r > limit) {
    const s = limit / r;
    ent.x *= s;
    ent.z *= s;
  }
}

const K = CONFIG.KURODA;
const AI = CONFIG.BALANCE.aiAggression;
const BACK_ANGLE_RAD = (AI.backAngleDeg * Math.PI) / 180; // 105 deg

const KurodaBoss = {
  meta: {
    id: 'kuroda',
    number: 1,
    name: 'The Horned Gale, Kuroda',
    shortName: 'Kuroda',
    arenaTheme: 'temple',
    eyebrow: 'BUDDHIST TEMPLE COURTYARD · BOSS I',
    victoryTitle: 'SHINOBI EXECUTION',
    victorySub: 'The Horned Gale Silenced',
    phase2Subtitle: 'Storm Unsheathed',
    phase3Subtitle: 'Eclipse of the Horned Gale',
    maxHp: K.maxHp,
    maxPosture: K.postureByPhase[1],
    radius: K.radius
  },

  createState() {
    return {
      id: 'kuroda',
      x: CONFIG.ARENA.bossSpawn.x,
      y: 0,
      z: CONFIG.ARENA.bossSpawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      yaw: 0,

      hp: K.maxHp,
      maxHp: K.maxHp,
      posture: 0,
      maxPosture: K.postureByPhase[1],
      postureIdleTimer: 0,
      phase: 1,
      phase2Triggered: false,
      phase3Triggered: false,

      state: 'intro', // intro | idle | attack | stagger | deathblow_victim | phase2_transition | phase3_transition | dead
      guardStance: 'hasso', // 'hasso' (High) | 'gedan' (Low) | 'iai' (Sheathed)
      stateTimer: 0,
      idleDuration: 0.65,
      strafeDir: 1,

      moveId: null,
      moveTimings: {},
      moveOpts: {},
      queuedFollowup: null,
      fired: {},
      swingSeq: 100,
      activeAttack: null,
      swordSheathed: false,
      isDashing: false,
      hitFlash: 0,
      landTimer: 0,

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
      iaiCooldown: 5.5,
      aoeCooldown: 5.0,
      eclipseCooldown: 9.0,
      leapCooldown: 4.5,
      closeHitStreak: 0,
      closeStreakDecay: 0,
      healPunishPending: false,
      healPunishTimer: 0,
      posturePunishActive: false,

      // Live Adaptive Habit Memory (guides stance/branch/feint choice — NEVER accelerates speed!)
      playerProfile: {
        clock: 0,
        hugSamples: [],
        hugTimer: 0,
        parryTimestamps: [],
        parrySpamRate: 0,
        preferredSide: 0,
        gourdCount: 0,
        gourdHabit: 0,
        lastBranch: 'none',
        adaptReason: 'neutral'
      }
    };
  },

  nextSwingId(boss) {
    boss.swingSeq += 1;
    return boss.swingSeq;
  },

  // Locked strictly to 1.00x across Phases I, II & III!
  getTempo(boss) {
    return K.tempoByPhase[boss.phase] || K.tempoMultiplier || 1.00;
  },

  getIdleDuration(boss) {
    const rng = K.idleRangeByPhase[boss.phase] || [0.55, 0.90];
    return rng[0] + Math.random() * (rng[1] - rng[0]);
  },

  pickNextStance(boss) {
    const stances = ['hasso', 'gedan', 'iai'];
    const prof = boss.playerProfile;
    if (prof.parrySpamRate >= AI.parrySpamThreshold && Math.random() < 0.55) return 'hasso';
    if (boss.iaiCooldown <= 1.0 && Math.random() < 0.45) return 'iai';
    const others = stances.filter(s => s !== boss.guardStance);
    return others[Math.floor(Math.random() * others.length)];
  },

  isMajorWindup(boss) {
    if (boss.state !== 'attack') return false;
    const m = boss.moveId;
    const t = boss.stateTimer;
    const tm = boss.moveTimings;
    if ((m === 'stormbreaker' || m === 'crimson_nova' || m === 'eclipse_cataclysm') && t < tm.wind) return true;
    if (m === 'lightning_iai' && t < tm.launch1) return true;
    if (m === 'double_iai' && (t < tm.launch1 || (t >= tm.dash1End && t < tm.launch2))) return true;
    if (m === 'judgment_iai_cross' && (t < tm.launch1 || (t >= tm.dash1End && t < tm.launch2) || (t >= tm.dash2End && t < tm.launch3))) return true;
    return false;
  },

  hasHyperArmor(boss) {
    if (boss.state === 'phase2_transition' || boss.state === 'phase3_transition') return true;
    if (boss.state !== 'attack') return false;
    const m = boss.moveId;
    const t = boss.stateTimer;
    const tm = boss.moveTimings;
    if (m === 'stormbreaker' || m === 'crimson_nova' || m === 'eclipse_cataclysm') return t < (tm.beat2 || tm.wind) + 0.20;
    if (m === 'lightning_iai') return t < tm.dash1End;
    if (m === 'double_iai') return t < tm.dash2End;
    if (m === 'judgment_iai_cross') return t < tm.dash3End;
    if (m === 'leaping_cleave' || m === 'skyfall_slam') return !boss.grounded || t < tm.launch + 0.20;
    if (m === 'high_guard_feint' || m === 'mini_iai_bluff') return t < (tm.end || 0.9);
    if (m === 'tempest_four') return t < tm.h4End;
    if (m === 'crescent_two') return t < tm.h2End;
    if (m === 'crescent_three') return t < tm.h3End;
    if (tm.actEnd) return t < tm.actEnd;
    return false;
  },

  recordParryTap(boss) {
    if (!boss || !boss.playerProfile) return;
    const prof = boss.playerProfile;
    prof.parryTimestamps.push(prof.clock);
    const cutoff = prof.clock - AI.parrySpamWindow;
    while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < cutoff) prof.parryTimestamps.shift();
    prof.parrySpamRate = prof.parryTimestamps.length;
  },

  recordPlayerDodge(boss, dirX, dirZ) {
    if (!boss || !boss.playerProfile) return;
    const rightX = Math.cos(boss.yaw);
    const rightZ = -Math.sin(boss.yaw);
    const sideDot = dirX * rightX + dirZ * rightZ;
    if (Math.abs(sideDot) > 0.22) {
      const p = boss.playerProfile;
      p.preferredSide = clamp(p.preferredSide * 0.65 + Math.sign(sideDot) * 0.45, -1, 1);
    }
  },

  recordGourdUse(boss) {
    if (!boss || !boss.playerProfile) return;
    boss.playerProfile.gourdCount += 1;
    boss.playerProfile.gourdHabit = Math.min(3, boss.playerProfile.gourdHabit + 1);
  },

  updatePlayerProfile(boss, player, dt) {
    const prof = boss.playerProfile;
    prof.clock += dt;

    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    prof.hugSamples.push({ t: prof.clock, dt, close: dist < AI.hugDist });
    const hugCutoff = prof.clock - AI.hugWindow;
    while (prof.hugSamples.length > 0 && prof.hugSamples[0].t < hugCutoff) prof.hugSamples.shift();
    let hugSum = 0;
    for (let i = 0; i < prof.hugSamples.length; i++) if (prof.hugSamples[i].close) hugSum += prof.hugSamples[i].dt;
    prof.hugTimer = hugSum;

    const parryCutoff = prof.clock - AI.parrySpamWindow;
    while (prof.parryTimestamps.length > 0 && prof.parryTimestamps[0] < parryCutoff) prof.parryTimestamps.shift();
    prof.parrySpamRate = prof.parryTimestamps.length;

    const spd = Math.hypot(player.vx, player.vz);
    if (spd > 1.2) {
      const rightX = Math.cos(boss.yaw);
      const rightZ = -Math.sin(boss.yaw);
      const lat = (player.vx * rightX + player.vz * rightZ) / spd;
      if (Math.abs(lat) > 0.42) prof.preferredSide = clamp(prof.preferredSide + lat * dt * 0.42, -1, 1);
    } else {
      prof.preferredSide *= Math.pow(0.92, dt);
    }

    if (prof.gourdHabit > 0) prof.gourdHabit = Math.max(0, prof.gourdHabit - dt * 0.08);
  },

  setPhaseImmediate(boss, targetPhase, api) {
    if (targetPhase >= 2) {
      boss.phase = 2;
      boss.phase2Triggered = true;
      boss.maxPosture = K.postureByPhase[2];
      boss.posture = 0;
      boss.hp = Math.round(boss.maxHp * 0.60);
      boss.aoeCooldown = 1.8;
      boss.leapCooldown = 2.0;
      if (api) api.onPhase2Start(true);
    }
    if (targetPhase >= 3) {
      boss.phase = 3;
      boss.phase3Triggered = true;
      boss.maxPosture = K.postureByPhase[3];
      boss.posture = 0;
      boss.hp = Math.round(boss.maxHp * 0.28);
      boss.aoeCooldown = 1.6;
      boss.eclipseCooldown = 2.5;
      boss.leapCooldown = 1.6;
      if (api) api.onPhase3Start(true);
    }
  },

  applyDamage(boss, rawDamage, postureGain, dist, api) {
    if (boss.state === 'dead' || boss.state === 'phase2_transition' || boss.state === 'phase3_transition') {
      return { actualDamage: 0, invulnerable: true, armorResisted: false };
    }

    const armorResisted = this.isMajorWindup(boss);
    const actualDamage = armorResisted ? Math.max(1, Math.round(rawDamage * K.windupDmgMult)) : rawDamage;

    const p2Hp = Math.ceil(boss.maxHp * K.phase2Ratio); // 715
    const p3Hp = Math.ceil(boss.maxHp * K.phase3Ratio); // 330

    const prevHp = boss.hp;
    let nextHp = Math.max(0, prevHp - actualDamage);
    if (!boss.phase2Triggered && nextHp <= p2Hp) nextHp = Math.min(prevHp, Math.max(p3Hp + 1, nextHp));
    else if (!boss.phase3Triggered && boss.phase2Triggered && nextHp <= 0) nextHp = Math.min(prevHp, 1);

    boss.hp = Math.min(prevHp, nextHp);
    boss.hitFlash = armorResisted ? 0.06 : 0.11;
    boss.postureIdleTimer = 0;

    if (dist < 3.0) {
      boss.closeHitStreak = Math.min(5, boss.closeHitStreak + 1);
      boss.closeStreakDecay = 1.85;
    }

    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') {
      const hyperArmored = this.hasHyperArmor(boss);
      const effPosture = armorResisted ? Math.round(postureGain * 0.55) : postureGain;
      if (hyperArmored) {
        boss.posture = Math.min(boss.maxPosture - 1, boss.posture + effPosture);
      } else {
        boss.posture = Math.min(boss.maxPosture, boss.posture + effPosture);
        if (boss.posture >= boss.maxPosture && boss.hp > 0) this.enterStagger(boss, api);
      }
    }

    if (!boss.phase2Triggered && boss.hp > 0 && boss.hp <= p2Hp) {
      boss.phase2Triggered = true;
      if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') this.enterPhase2Transition(boss, api);
    } else if (!boss.phase3Triggered && boss.phase2Triggered && boss.hp > 0 && boss.hp <= p3Hp) {
      boss.phase3Triggered = true;
      if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim') this.enterPhase3Transition(boss, api);
    }

    return { actualDamage, invulnerable: false, armorResisted };
  },

  onDeflected(boss, postureGain, api) {
    boss.postureIdleTimer = 0;
    boss.hitFlash = 0.08;
    const inTransition = boss.state === 'phase2_transition' || boss.state === 'phase3_transition';
    if (boss.state !== 'stagger' && boss.state !== 'deathblow_victim' && !inTransition && boss.state !== 'dead') {
      boss.posture = Math.min(boss.maxPosture, boss.posture + postureGain);
      if (boss.posture >= boss.maxPosture && boss.hp > 0 && !this.isMajorWindup(boss)) {
        this.enterStagger(boss, api);
      }
    }
  },

  clearAttackFlags(boss) {
    boss.moveId = null;
    boss.moveOpts = {};
    boss.activeAttack = null;
    boss.telegraphType = null;
    boss.telegraphIntensity = 0;
    boss.perilousFlashTimer = 0;
    boss.aoeFlashTimer = 0;
    boss.hiltFlashTimer = 0;
    boss.feintGlintTimer = 0;
    boss.aoeTelegraph = null;
    boss.swordSheathed = false;
    boss.isDashing = false;
    boss.wantsCameraPullback = false;
    boss.wantsEclipseVignette = false;
    boss.posturePunishActive = false;
    boss.y = 0;
    boss.vy = 0;
    boss.grounded = true;
  },

  enterStagger(boss, api) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.state = 'stagger';
    boss.stateTimer = 0;
    boss.vx = -Math.sin(boss.yaw) * 2.4;
    boss.vz = -Math.cos(boss.yaw) * 2.4;
    if (api) api.onBossStagger();
  },

  enterDeathblowVictim(boss) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.state = 'deathblow_victim';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
  },

  exitDeathblowVictim(boss, api) {
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    if (boss.hp <= 0) { this.enterDead(boss); return; }
    if (boss.phase3Triggered && boss.phase < 3) this.enterPhase3Transition(boss, api);
    else if (boss.phase2Triggered && boss.phase < 2) this.enterPhase2Transition(boss, api);
    else { this.finishAttack(boss); boss.idleDuration = 0.50; }
  },

  enterPhase2Transition(boss, api) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.phase = 2;
    boss.maxPosture = K.postureByPhase[2]; // 170 Posture
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    boss.state = 'phase2_transition';
    boss.stateTimer = 0;
    boss.fired = {};
    boss.telegraphType = 'lightning';
    boss.telegraphIntensity = 1;
    boss.vx = 0; boss.vz = 0;
    boss.iaiCooldown = 4.5;
    boss.aoeCooldown = 3.5;
    if (api) api.onPhase2Start(false);
  },

  enterPhase3Transition(boss, api) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.phase = 3;
    boss.maxPosture = K.postureByPhase[3]; // 200 Posture
    boss.posture = 0;
    boss.postureIdleTimer = 0;
    boss.state = 'phase3_transition';
    boss.stateTimer = 0;
    boss.fired = {};
    boss.telegraphType = 'aoe';
    boss.telegraphIntensity = 1;
    boss.wantsEclipseVignette = true;
    boss.vx = 0; boss.vz = 0;
    boss.aoeCooldown = 3.0;
    boss.eclipseCooldown = 4.0;
    boss.leapCooldown = 2.5;
    if (api) api.onPhase3Start(false);
  },

  enterDead(boss) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.state = 'dead';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.hazards = [];
  },

  selectNextMove(boss, player) {
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const toPlayerYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    const relAngle = Math.abs(normalizeAngle(toPlayerYaw - boss.yaw));
    const p = boss.phase;
    const gs = boss.guardStance;
    const prof = boss.playerProfile;
    const last0 = boss.lastMoves[boss.lastMoves.length - 1] || null;
    const last1 = boss.lastMoves[boss.lastMoves.length - 2] || null;

    const hugging = prof.hugTimer >= AI.hugThreshold;
    const parrySpamming = prof.parrySpamRate >= AI.parrySpamThreshold;
    const isAoe = (id) => id === 'stormbreaker' || id === 'crimson_nova' || id === 'eclipse_cataclysm';

    prof.adaptReason = `stance:${gs}`;

    // 1. Immediate Punish on Player Posture Break (1.35x damage!)
    if (player.state === 'posture_break') {
      prof.adaptReason = 'POSTURE BREAK PUNISH';
      boss.posturePunishActive = true;
      return dist > 3.8 ? (p >= 2 ? 'vacuum_gale_thrust' : 'gale_thrust') : 'overhead_cleave';
    }

    // 2. Behind-The-Back Check (> 105° -> 180° Turning Sweep!)
    if (dist < 4.0 && relAngle > BACK_ANGLE_RAD && last0 !== 'turning_sweep') {
      prof.adaptReason = 'BACK-HUG -> 180° SWEEP';
      return 'turning_sweep';
    }

    // 3. Close-Range Anti-Mash Punish / Point-Blank AOE
    if (dist < 3.0 && boss.closeHitStreak >= 3) {
      boss.closeHitStreak = 0;
      if (boss.aoeCooldown <= 0 && !isAoe(last0)) {
        prof.adaptReason = 'MASH -> POINT-BLANK AOE';
        boss.aoeCooldown = p === 3 ? 4.0 : 5.0;
        return (p >= 2 && Math.random() < 0.50) ? 'crimson_nova' : 'stormbreaker';
      }
      if (last0 !== 'feint_cut') {
        prof.adaptReason = 'MASH -> RETREAT CUT';
        return 'feint_cut';
      }
    }

    // 4. Phase III Ultimate: Eclipse Cataclysm (eligible at ANY range)
    if (p === 3 && boss.eclipseCooldown <= 0 && boss.aoeCooldown <= 0 && last0 !== 'eclipse_cataclysm') {
      boss.eclipseCooldown = 12.0;
      boss.aoeCooldown = 4.6;
      prof.adaptReason = parrySpamming ? 'SPAM -> ECLIPSE' : 'PHASE III ULTIMATE';
      return 'eclipse_cataclysm';
    }

    // 5. Stance-Shaped & Habit-Weighted Adaptive Pool (Heavy Special Bias ~65% w/ 1-Move Anti-Repeat!)
    const pool = [];
    const add = (id, w) => { if (w > 0 && id !== last0) pool.push({ id, w }); };

    // Roll-Only AOEs (eligible even at < 2.5m point-blank!)
    if (boss.aoeCooldown <= 0) {
      let aoeMult = 1.65;
      if (hugging) { aoeMult *= AI.hugWeightMult; prof.adaptReason = 'HUG -> CLOSE AOE'; }
      if (parrySpamming) { aoeMult *= AI.parryAdaptMult; prof.adaptReason = 'SPAM -> ROLL AOE'; }
      add('stormbreaker', (gs === 'hasso' ? 38 : 30) * aoeMult);
      if (p >= 2) add('crimson_nova', 36 * aoeMult);
    }

    const thrustId = p >= 2 ? 'vacuum_gale_thrust' : 'gale_thrust';
    const crescentId = p === 3 ? 'tempest_four' : (p === 2 ? 'crescent_three' : 'crescent_two');

    // Always allow Iai & Leaps across stances when off cooldown to keep special spam fierce!
    if (boss.iaiCooldown <= 0) {
      const iaiMove = p === 3 ? 'judgment_iai_cross' : (p === 2 ? 'double_iai' : 'lightning_iai');
      add(iaiMove, gs === 'iai' ? 62 : 42);
    }
    if (p >= 2 && boss.leapCooldown <= 0) {
      add('leaping_cleave', 40);
      if (p === 3) add('skyfall_slam', 42);
    }

    // Stance-Biased Openers
    if (gs === 'hasso') {
      add('high_guard_feint', parrySpamming ? 32 * 1.4 : 26);
      add('overhead_cleave', 14);
      add(crescentId, 20);
    } else if (gs === 'gedan') {
      add('low_ankle_sweep', dist < 4.2 ? 26 : 10);
      add(crescentId, 22);
      add('feint_cut', dist < 3.4 ? 16 : 6);
      add(thrustId, dist > 3.2 ? 32 : 16);
    } else {
      add('mini_iai_bluff', 34);
      add(thrustId, 20);
      add('high_guard_feint', 12);
    }

    if (hugging) add('backhop_disengage', 18 * AI.hugWeightMult);

    if (pool.length === 0) pool.push({ id: crescentId, w: 1 });
    let total = 0;
    for (const item of pool) total += item.w;

    let roll = Math.random() * total;
    let chosen = pool[0].id;
    for (const item of pool) {
      roll -= item.w;
      if (roll <= 0) { chosen = item.id; break; }
    }

    if (chosen === 'stormbreaker' || chosen === 'crimson_nova') boss.aoeCooldown = p === 3 ? 4.2 : 5.2;
    if (chosen === 'leaping_cleave' || chosen === 'skyfall_slam') boss.leapCooldown = 3.4;
    if (chosen === 'lightning_iai' || chosen === 'double_iai' || chosen === 'judgment_iai_cross') {
      boss.iaiCooldown = p === 3 ? 5.8 : 5.4;
    }

    // Close-Range Auto Back-Hop Disengage before Iai / Thrust when hugging (< 3.0 m)
    if (dist < AI.hugDist && (chosen === 'lightning_iai' || chosen === 'double_iai' || chosen === 'judgment_iai_cross' || chosen === 'gale_thrust' || chosen === 'vacuum_gale_thrust')) {
      boss.queuedFollowup = { moveId: chosen, opts: { quickDraw: true } };
      prof.lastBranch = `BackHop -> ${chosen}`;
      return 'backhop_disengage';
    }
    if (chosen === 'backhop_disengage') {
      const follow = (boss.aoeCooldown <= 0) ? 'stormbreaker' : 'mini_iai_bluff';
      if (follow === 'stormbreaker') boss.aoeCooldown = p === 3 ? 4.2 : 5.2;
      boss.queuedFollowup = { moveId: follow, opts: {} };
      prof.lastBranch = `BackHop -> ${follow}`;
    }

    return chosen;
  },

  startMove(boss, moveId, player, opts = {}) {
    const keepPunish = boss.posturePunishActive;
    const keepFollowup = moveId === 'backhop_disengage' ? boss.queuedFollowup : null;
    this.clearAttackFlags(boss);
    boss.posturePunishActive = keepPunish || !!opts.posturePunish;
    boss.queuedFollowup = keepFollowup;

    boss.state = 'attack';
    boss.stateTimer = 0;
    boss.moveId = moveId;
    boss.moveOpts = opts;
    boss.fired = {};
    boss.landTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.healPunishPending = false;
    boss.healPunishTimer = 0;

    // Strictly 1.00x tempo across all phases!
    const T = 1 / this.getTempo(boss);

    boss.wantsCameraPullback = (moveId === 'lightning_iai' || moveId === 'double_iai' || moveId === 'judgment_iai_cross' || moveId === 'eclipse_cataclysm');
    boss.wantsEclipseVignette = (moveId === 'eclipse_cataclysm');

    if (moveId === 'crescent_two') {
      // Hit 1 (0.62s wind-up) -> Hit 2 (0.42s beat) -> branches cleanly!
      boss.moveTimings = { w1: 0.62 * T, h1End: 0.77 * T, p2End: 1.19 * T, h2End: 1.34 * T, end: 2.15 * T };
    } else if (moveId === 'crescent_three') {
      boss.moveTimings = { w1: 0.62 * T, h1End: 0.77 * T, p2End: 1.19 * T, h2End: 1.34 * T, p3End: 1.78 * T, h3End: 1.94 * T, end: 2.86 * T };
    } else if (moveId === 'tempest_four') {
      // Phase III 4-Hit Relentless Branch (1.00x speed: Crescent 1 -> Crescent 2 -> Low Spin Sweep -> Wide Lightning Wave)
      boss.moveTimings = {
        w1: 0.60 * T, h1End: 0.75 * T,
        p2End: 1.17 * T, h2End: 1.32 * T,
        p3End: 1.76 * T, h3End: 1.92 * T,
        p4End: 2.46 * T, h4End: 2.62 * T,
        end: 3.68 * T
      };
    } else if (moveId === 'high_guard_feint') {
      // 0.40s high Hassō hold + secondary shiver glint before dynamic 3-way fork!
      boss.moveTimings = { glintAt: 0.22 * T, forkAt: 0.40 * T, end: 0.44 * T };
    } else if (moveId === 'overhead_cleave') {
      boss.moveTimings = { wind: 0.88 * T, actEnd: 1.04 * T, end: 2.08 * T };
    } else if (moveId === 'delayed_overhead') {
      // Forked from High-Guard Feint: +0.55s extra hold -> crushing slam + jumpable ripple
      const wind = (opts.fromFeint ? 0.55 : 1.18) * T;
      boss.moveTimings = { wind, feintAt: Math.max(0.18, wind - 0.24), actEnd: wind + 0.16 * T, end: wind + 1.18 * T };
    } else if (moveId === 'low_ankle_sweep') {
      // 0.58s drop-cut targeting legs (hitMaxY = 0.82m — blockable/parryable OR jumpable!)
      boss.moveTimings = { wind: 0.58 * T, actEnd: 0.74 * T, end: 1.54 * T };
    } else if (moveId === 'cross_cut_echo') {
      // Reverse diagonal sweep leaving a stationary glowing wind seam pulsing 0.45s later!
      boss.moveTimings = { wind: 0.38 * T, actEnd: 0.53 * T, end: 1.36 * T };
    } else if (moveId === 'mini_iai_bluff') {
      // Half-sheathed mind-game: 0.18s backstep + 0.70s crouch bluff!
      boss.moveTimings = { stepEnd: 0.18 * T, bluffEnd: 0.88 * T, checkWind: 0.16 * T, checkActEnd: 0.30 * T, checkEnd: 0.96 * T };
    } else if (moveId === 'gale_thrust' || moveId === 'vacuum_gale_thrust') {
      const wind = (opts.fromBluff ? 0.50 : 0.66) * T;
      boss.moveTimings = { wind, actEnd: wind + 0.26 * T, end: wind + 1.22 * T };
    } else if (moveId === 'feint_cut') {
      boss.moveTimings = { wind: 0.40 * T, actEnd: 0.54 * T, end: 1.08 * T };
    } else if (moveId === 'backhop_disengage') {
      boss.moveTimings = { wind: 0.10, actEnd: 0.24, end: 0.35 };
    } else if (moveId === 'turning_sweep') {
      // 180° Turning Sweep (0.52s wind-up -> spark wave)
      boss.moveTimings = { wind: 0.52 * T, actEnd: 0.68 * T, end: 1.48 * T };
    } else if (moveId === 'lightning_iai') {
      const backStep = opts.quickDraw ? 0.04 : 0.24;
      const launch1 = backStep + 0.98 * T;
      boss.moveTimings = { backStep, launch1, flash1: launch1 - 0.24, dash1End: launch1 + 0.22, end: launch1 + 1.56 };
    } else if (moveId === 'double_iai') {
      const backStep = opts.quickDraw ? 0.04 : 0.22;
      const launch1 = backStep + 0.90 * T;
      const dash1End = launch1 + 0.21;
      const launch2 = dash1End + 0.55 * T;
      const dash2End = launch2 + 0.21;
      boss.moveTimings = { backStep, launch1, flash1: launch1 - 0.24, dash1End, launch2, flash2: launch2 - 0.24, dash2End, end: dash2End + 1.48 };
    } else if (moveId === 'judgment_iai_cross') {
      // Phase III Triple-Dash Geometry: crisp 0.55s re-sheathe beats -> 3 crossing fissures -> 1.55s recovery!
      const backStep = opts.quickDraw ? 0.04 : 0.22;
      const launch1 = backStep + 0.88 * T;
      const dash1End = launch1 + 0.20;
      const launch2 = dash1End + 0.55 * T;
      const dash2End = launch2 + 0.20;
      const launch3 = dash2End + 0.55 * T;
      const dash3End = launch3 + 0.20;
      boss.moveTimings = {
        backStep,
        launch1, flash1: launch1 - 0.24, dash1End,
        launch2, flash2: launch2 - 0.24, dash2End,
        launch3, flash3: launch3 - 0.24, dash3End,
        end: dash3End + 1.55
      };
    } else if (moveId === 'stormbreaker') {
      const wind = boss.phase >= 3 ? 1.25 : 1.38;
      boss.moveTimings = { wind, flash: wind - 0.22, maxR: boss.phase >= 3 ? 8.8 : 6.8, end: wind + 1.70 };
    } else if (moveId === 'crimson_nova') {
      boss.moveTimings = { wind: 1.50, flash: 1.25, beat2: 1.92, end: 1.92 + 1.80 };
    } else if (moveId === 'eclipse_cataclysm') {
      boss.moveTimings = { wind: 1.90, flash: 1.66, maxR: 10.5, end: 1.90 + 2.20 };
    } else if (moveId === 'leaping_cleave') {
      boss.moveTimings = { launch: 0.44 * T, recover: 1.02 * T };
    } else if (moveId === 'skyfall_slam') {
      boss.moveTimings = { launch: 0.52 * T, recover: 1.38 * T };
    }

    if (player && moveId !== 'turning_sweep') {
      boss.yaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    }
    boss.lastMoves.push(moveId);
    if (boss.lastMoves.length > 4) boss.lastMoves.shift();
  },

  finishAttack(boss) {
    boss.queuedFollowup = null;
    this.clearAttackFlags(boss);
    boss.state = 'idle';
    boss.stateTimer = 0;
    boss.vx = 0; boss.vz = 0;
    boss.strafeDir = Math.random() > 0.5 ? 1 : -1;
    boss.guardStance = this.pickNextStance(boss);
    boss.swordSheathed = (boss.guardStance === 'iai');
    boss.idleDuration = this.getIdleDuration(boss);
  },

  // Dynamic Mid-Combo Fork after Strike 2 of Crescent chains!
  tryBranchAfterSecondHit(boss, player) {
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const toPlayerYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    const relAngle = Math.abs(normalizeAngle(toPlayerYaw - boss.yaw));
    const prof = boss.playerProfile;
    const hugging = prof.hugTimer >= AI.hugThreshold;
    const parrySpamming = prof.parrySpamRate >= AI.parrySpamThreshold;

    // 1. Circled behind (> 105°) -> 180° Turning Sweep!
    if (dist < 4.2 && relAngle > BACK_ANGLE_RAD) {
      prof.lastBranch = 'Crescent -> 180° Turning Sweep';
      this.startMove(boss, 'turning_sweep', player);
      return true;
    }

    // 2. Hugging heavily -> Back-Hop -> Point-Blank Stormbreaker Judgment!
    if (dist < 3.4 && boss.aoeCooldown <= 0 && (hugging || Math.random() < 0.34)) {
      boss.aoeCooldown = boss.phase === 3 ? 7.5 : 9.0;
      boss.queuedFollowup = { moveId: 'stormbreaker', opts: {} };
      prof.lastBranch = 'Crescent -> BackHop -> Stormbreaker';
      this.startMove(boss, 'backhop_disengage', player);
      return true;
    }

    // 3. Retreated > 4.2 m -> Gale Thrust or Leaping Cleave
    if (dist > 4.2) {
      const gapMove = (boss.phase >= 2 && boss.leapCooldown <= 0 && Math.random() < 0.45)
        ? 'leaping_cleave'
        : (boss.phase >= 2 ? 'vacuum_gale_thrust' : 'gale_thrust');
      if (gapMove === 'leaping_cleave') boss.leapCooldown = 5.5;
      prof.lastBranch = `Crescent -> ${gapMove}`;
      this.startMove(boss, gapMove, player);
      return true;
    }

    // 4. Close/Mid -> Cross-Cut Echo wind seam OR High-Guard Feint!
    const forkChance = (hugging || parrySpamming) ? 0.80 : 0.65;
    if (Math.random() < forkChance) {
      if (parrySpamming && Math.random() < 0.50) {
        prof.lastBranch = 'Crescent -> High-Guard Feint';
        this.startMove(boss, 'high_guard_feint', player);
      } else {
        prof.lastBranch = 'Crescent -> Cross-Cut Echo';
        this.startMove(boss, 'cross_cut_echo', player);
      }
      return true;
    }

    return false;
  },

  update(boss, player, dt, api) {
    boss.stateTimer += dt;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.hiltFlashTimer > 0) boss.hiltFlashTimer = Math.max(0, boss.hiltFlashTimer - dt);
    if (boss.perilousFlashTimer > 0) boss.perilousFlashTimer = Math.max(0, boss.perilousFlashTimer - dt);
    if (boss.aoeFlashTimer > 0) boss.aoeFlashTimer = Math.max(0, boss.aoeFlashTimer - dt);
    if (boss.feintGlintTimer > 0) boss.feintGlintTimer = Math.max(0, boss.feintGlintTimer - dt);
    if (boss.iaiCooldown > 0) boss.iaiCooldown = Math.max(0, boss.iaiCooldown - dt);
    if (boss.aoeCooldown > 0) boss.aoeCooldown = Math.max(0, boss.aoeCooldown - dt);
    if (boss.eclipseCooldown > 0) boss.eclipseCooldown = Math.max(0, boss.eclipseCooldown - dt);
    if (boss.leapCooldown > 0) boss.leapCooldown = Math.max(0, boss.leapCooldown - dt);
    if (boss.closeStreakDecay > 0) {
      boss.closeStreakDecay -= dt;
      if (boss.closeStreakDecay <= 0) boss.closeHitStreak = 0;
    }

    this.updatePlayerProfile(boss, player, dt);
    this.updateHazards(boss, dt, api);
    if (boss.state === 'dead' || boss.state === 'deathblow_victim') return;

    if (boss.state !== 'stagger' && boss.posture > 0) {
      boss.postureIdleTimer += dt;
      if (boss.postureIdleTimer >= K.postureDecayDelay) {
        boss.posture = Math.max(0, boss.posture - K.postureDecayRate * dt);
      }
    }

    const toPlayerYaw = Math.atan2(player.x - boss.x, player.z - boss.z);
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);

    if (boss.state === 'intro') {
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 5.5);
      boss.swordSheathed = (boss.guardStance === 'iai');
      if (boss.stateTimer >= 0.65) {
        boss.state = 'idle';
        boss.stateTimer = 0;
        boss.idleDuration = 0.55;
      }
      return;
    }

    if (boss.state === 'stagger') {
      const damp = Math.pow(0.01, dt);
      boss.vx *= damp; boss.vz *= damp;
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToCourtyard(boss);
      if (boss.stateTimer >= K.staggerDuration) {
        boss.posture = 0; boss.postureIdleTimer = 0;
        if (boss.phase3Triggered && boss.phase < 3) this.enterPhase3Transition(boss, api);
        else if (boss.phase2Triggered && boss.phase < 2) this.enterPhase2Transition(boss, api);
        else { this.finishAttack(boss); }
      }
      return;
    }

    if (boss.state === 'phase2_transition' || boss.state === 'phase3_transition') {
      const isP3 = boss.state === 'phase3_transition';
      const dur = isP3 ? 1.50 : 1.80;
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 3.8);
      boss.activeAttack = null;

      if (!boss.fired.burst && boss.stateTimer >= 0.64) {
        boss.fired.burst = true;
        boss.fired.burstId = this.nextSwingId(boss);
        Audio.playAoeDetonate(isP3);
        api.triggerShake(isP3 ? 0.38 : 0.32, 0.38);
        api.triggerWindGust(Math.sin(boss.yaw), Math.cos(boss.yaw), 10.0);
        api.spawnRingBurst(boss.x, boss.z, 4.6, isP3 ? 0xff4c3c : 0xffe088);
        api.spawnSmoke(boss.x, boss.z, 10, 1.2, 1.35);
        api.spawnCrackDecal(boss.x, boss.z, 2.9, true);
      }
      if (boss.fired.burst && boss.stateTimer >= 0.64 && boss.stateTimer < 0.80) {
        boss.activeAttack = {
          swingId: boss.fired.burstId, type: 'radial', x: boss.x, z: boss.z,
          radius: 4.35, hitMinY: 0, hitMaxY: 3.5,
          damage: isP3 ? K.damage.phase3Burst : K.damage.phase2Burst,
          postureOnDeflect: 14, weight: 'medium', isPerilous: false, knockbackOnly: true
        };
      }
      if (Math.random() < dt * 18) {
        api.spawnLightningSparks(boss.x + (Math.random() - 0.5) * 1.4, 0.9 + Math.random() * 1.5, boss.z + (Math.random() - 0.5) * 1.4, 2);
      }
      if (boss.stateTimer >= dur) { this.finishAttack(boss); }
      return;
    }

    // Readable Stalking Strafe in Visible Guard Stance (Hassō / Gedan / Iai)
    if (boss.state === 'idle') {
      boss.swordSheathed = (boss.guardStance === 'iai');

      if (player.state === 'posture_break') {
        const next = this.selectNextMove(boss, player);
        this.startMove(boss, next, player, { posturePunish: true });
        return;
      }

      const relAngle = Math.abs(normalizeAngle(toPlayerYaw - boss.yaw));
      if (dist < 3.6 && relAngle > BACK_ANGLE_RAD && boss.stateTimer > 0.12) {
        boss.playerProfile.lastBranch = 'idle -> 180° Turning Sweep';
        this.startMove(boss, 'turning_sweep', player);
        return;
      }

      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.2);
      const fwdX = Math.sin(boss.yaw), fwdZ = Math.cos(boss.yaw);
      const rightX = fwdZ, rightZ = -fwdX;
      const strafeSpd = boss.phase >= 2 ? K.p2StrafeSpeed : K.strafeSpeed;
      let moveFwd = 0, moveLat = boss.strafeDir * strafeSpd;

      if (dist > 4.4) { moveFwd = K.walkSpeed; moveLat *= 0.42; }
      else if (dist < 2.1) { moveFwd = -K.walkSpeed * 0.40; }
      else { moveFwd = K.walkSpeed * 0.28; }

      const tx = fwdX * moveFwd + rightX * moveLat;
      const tz = fwdZ * moveFwd + rightZ * moveLat;
      boss.vx += (tx - boss.vx) * Math.min(1, dt * 9);
      boss.vz += (tz - boss.vz) * Math.min(1, dt * 9);
      boss.x += boss.vx * dt; boss.z += boss.vz * dt;
      clampToCourtyard(boss);

      if (player.state === 'heal' && dist > 2.4 && dist < 9.0 && !boss.healPunishPending) {
        boss.healPunishPending = true;
        boss.healPunishTimer = AI.gourdReactionDelay;
      }
      if (boss.healPunishPending) {
        boss.healPunishTimer -= dt;
        if (boss.healPunishTimer <= 0) {
          boss.healPunishPending = false;
          const move = (boss.phase >= 2 && dist > 3.8 && Math.random() < 0.45)
            ? 'leaping_cleave'
            : (boss.phase >= 2 ? 'vacuum_gale_thrust' : 'gale_thrust');
          boss.playerProfile.lastBranch = `Gourd Punish -> ${move}`;
          this.startMove(boss, move, player);
          return;
        }
      }

      if (boss.stateTimer >= boss.idleDuration) {
        this.startMove(boss, this.selectNextMove(boss, player), player);
      }
      return;
    }

    if (boss.state === 'attack') {
      this.updateAttack(boss, player, dt, api, toPlayerYaw);
    }
  },

  updateAttack(boss, player, dt, api, toPlayerYaw) {
    const t = boss.stateTimer;
    const m = boss.moveId;
    const tm = boss.moveTimings;
    const fired = boss.fired;
    const punishTag = boss.posturePunishActive;
    boss.activeAttack = null;
    boss.aoeTelegraph = null;

    const fwdX = Math.sin(boss.yaw);
    const fwdZ = Math.cos(boss.yaw);
    const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
    const sideBias = clamp(boss.playerProfile.preferredSide, -1, 1) * AI.preferredSideBias;

    // 1. High-Guard Feint -> Dynamic 3-Way Fork (Delayed Slam / Low Ankle Sweep / Retreating Cut)
    if (m === 'high_guard_feint') {
      boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.5);
      boss.telegraphType = 'normal';
      boss.telegraphIntensity = clamp(t / tm.forkAt, 0, 1);

      if (!fired.glint && t >= tm.glintAt) {
        fired.glint = true;
        boss.feintGlintTimer = 0.16;
        Audio.playFeintGlint();
      }
      if (t >= tm.forkAt) {
        const prof = boss.playerProfile;
        if (dist < 2.2 && Math.random() < 0.30) {
          prof.lastBranch = 'HighFeint -> Retreat Cut';
          this.startMove(boss, 'feint_cut', player);
        } else if (dist < 4.0 && (prof.parrySpamRate >= AI.parrySpamThreshold || Math.random() < 0.48)) {
          prof.lastBranch = 'HighFeint -> Low Ankle Sweep';
          this.startMove(boss, 'low_ankle_sweep', player);
        } else {
          prof.lastBranch = 'HighFeint -> Delayed Slam';
          this.startMove(boss, 'delayed_overhead', player, { fromFeint: true });
        }
        return;
      }
    }

    // 2. Low Ankle Sweep (0.58s drop-cut targeting legs — hitMaxY = 0.82m, JUMPABLE with F or 0-HP block/parry!)
    else if (m === 'low_ankle_sweep') {
      if (t < tm.wind) {
        if (t < tm.wind * 0.72) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.2);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!fired.sweep) {
          fired.sweep = this.nextSwingId(boss);
          Audio.playBossSwing(false);
          api.triggerWindGust(fwdX, fwdZ, 6.2);
          api.spawnSmoke(boss.x, boss.z, 6, 0.8, 1.0);
        }
        boss.vx = fwdX * 5.2; boss.vz = fwdZ * 5.2;
        boss.activeAttack = {
          swingId: fired.sweep, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.65, halfAngle: 1.65, hitMinY: 0, hitMaxY: 0.82, // JUMPABLE low ankle cut!
          damage: K.damage.lowAnkleSweep, postureOnDeflect: K.postureOnDeflect.medium,
          weight: 'medium', isPerilous: false
        };
      } else if (t < tm.end) {
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
      } else { this.finishAttack(boss); return; }
    }

    // 3. Cross-Cut Echo (Reverse diagonal sweep leaving a glowing stationary wind seam pulsing 0.45s later!)
    else if (m === 'cross_cut_echo') {
      if (t < tm.wind) {
        if (t < tm.wind * 0.72) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.5);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!fired.cut) {
          fired.cut = this.nextSwingId(boss);
          Audio.playBossSwing(false);
          api.triggerWindGust(fwdX, fwdZ, 7.0);
          // Plant stationary glowing wind seam pulsing 0.45s later!
          const sx1 = boss.x + fwdX * 1.0, sz1 = boss.z + fwdZ * 1.0;
          const sx2 = boss.x + fwdX * 5.6, sz2 = boss.z + fwdZ * 5.6;
          boss.hazards.push({
            type: 'lightning_scar', isWind: true, swingId: this.nextSwingId(boss),
            x1: sx1, z1: sz1, x2: sx2, z2: sz2,
            width: 1.35, hitMinY: 0, hitMaxY: 2.8, timer: 0, delay: 0.45, activeDuration: 0.18,
            damage: K.damage.crossCutEcho, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'light', detonated: false
          });
        }
        boss.vx = fwdX * 4.8; boss.vz = fwdZ * 4.8;
        boss.activeAttack = {
          swingId: fired.cut, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.25, hitMinY: 0, hitMaxY: 2.6,
          damage: K.damage.crossCutHit, postureOnDeflect: K.postureOnDeflect.medium,
          weight: 'medium', isPerilous: false
        };
      } else if (t < tm.end) {
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
      } else { this.finishAttack(boss); return; }
    }

    // 4. Mini-Iai Bluff (0.70s half-sheathed crouch -> quick rush check if <3.2m OR patient Gale Thrust!)
    else if (m === 'mini_iai_bluff') {
      if (fired.rushTriggered) {
        const ct = t - fired.rushStart;
        if (ct < tm.checkWind) {
          boss.swordSheathed = true;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 11.0);
          boss.vx = 0; boss.vz = 0;
        } else if (ct < tm.checkActEnd) {
          boss.swordSheathed = false;
          if (!fired.checkSwing) {
            fired.checkSwing = this.nextSwingId(boss);
            Audio.playBossSwing(false);
            api.triggerWindGust(fwdX, fwdZ, 7.2);
          }
          boss.vx = fwdX * 14.0; boss.vz = fwdZ * 14.0;
          boss.activeAttack = {
            swingId: fired.checkSwing, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
            radius: 3.35, halfAngle: 1.45, hitMinY: 0, hitMaxY: 2.3,
            damage: K.damage.miniIaiCheck, postureOnDeflect: K.postureOnDeflect.light,
            weight: 'light', isPerilous: false
          };
        } else if (ct < tm.checkEnd) {
          boss.vx *= Math.pow(0.005, dt); boss.vz *= Math.pow(0.005, dt);
        } else { this.finishAttack(boss); return; }
      } else {
        if (t < tm.stepEnd) {
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
          boss.vx = -fwdX * 6.5; boss.vz = -fwdZ * 6.5;
        } else if (t < tm.bluffEnd) {
          boss.vx *= Math.pow(0.003, dt); boss.vz *= Math.pow(0.003, dt);
          boss.swordSheathed = true;
          boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.0);
          if (!fired.chink) { fired.chink = true; Audio.playSheathChink(); }
          // Rush-in mind-game check: if player dives inside < 3.5m early -> quick draw check!
          if (t >= tm.stepEnd + 0.12 && dist < 3.5) {
            fired.rushTriggered = true;
            fired.rushStart = t;
            boss.playerProfile.lastBranch = 'Mini-Iai -> Rush Check';
            Audio.playFeintGlint();
          }
        } else {
          // Player respected the bluff -> transition seamlessly into Gale Thrust / Split-Arc Gale Thrust!
          const nextThrust = boss.phase >= 2 ? 'vacuum_gale_thrust' : 'gale_thrust';
          boss.playerProfile.lastBranch = `Mini-Iai -> ${nextThrust}`;
          this.startMove(boss, nextThrust, player, { fromBluff: true });
          return;
        }
      }
    }

    // 5. Crescent Two-Hit & Three-Hit Fork Chain (Hit 1: 0.62s -> Hit 2: 0.42s -> Dynamic Fork!)
    else if (m === 'crescent_two' || m === 'crescent_three') {
      const is3 = m === 'crescent_three';
      if (t < tm.w1) {
        if (t < tm.w1 * 0.70) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.4);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp(t / tm.w1, 0, 1);
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      } else if (t < tm.h1End) {
        boss.telegraphType = null;
        if (!fired.h1) { fired.h1 = this.nextSwingId(boss); Audio.playBossSwing(false); api.triggerWindGust(fwdX, fwdZ, 5.0); }
        boss.vx = fwdX * 6.0; boss.vz = fwdZ * 6.0;
        boss.activeAttack = {
          swingId: fired.h1, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.35, hitMinY: 0, hitMaxY: 2.3,
          damage: K.damage.crescentHit, postureOnDeflect: K.postureOnDeflect.light,
          weight: 'light', isPerilous: false, postureBreakPunish: punishTag
        };
      } else if (t < tm.p2End) {
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
        if (t < tm.p2End - 0.10) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.6);
        boss.telegraphType = 'normal';
        boss.telegraphIntensity = clamp((t - tm.h1End) / (tm.p2End - tm.h1End), 0, 1);
      } else if (t < tm.h2End) {
        boss.telegraphType = null;
        if (!fired.h2) { fired.h2 = this.nextSwingId(boss); Audio.playBossSwing(false); }
        boss.vx = fwdX * 5.4; boss.vz = fwdZ * 5.4;
        boss.activeAttack = {
          swingId: fired.h2, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.24, hitMinY: 0, hitMaxY: 2.6,
          damage: K.damage.crescentHit, postureOnDeflect: K.postureOnDeflect.medium,
          weight: 'medium', isPerilous: false, postureBreakPunish: punishTag
        };
      } else {
        if (!fired.branched) {
          fired.branched = true;
          if (this.tryBranchAfterSecondHit(boss, player)) return;
        }
        if (is3 && t < tm.p3End) {
          boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
          if (t < tm.p3End - 0.10) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
          boss.telegraphType = 'lightning';
          boss.telegraphIntensity = clamp((t - tm.h2End) / (tm.p3End - tm.h2End), 0, 1);
        } else if (is3 && t < tm.h3End) {
          boss.telegraphType = null;
          if (!fired.h3) {
            fired.h3 = this.nextSwingId(boss);
            Audio.playBossSwing(true); Audio.playShockwave(true);
            api.triggerShake(0.26, 0.24);
            const ix = boss.x + fwdX * 1.9, iz = boss.z + fwdZ * 1.9;
            api.spawnSmoke(ix, iz, 9, 0.85, 1.3);
            api.spawnCrackDecal(ix, iz, 2.3, true);
            boss.hazards.push({
              type: 'shockwave_line', swingId: this.nextSwingId(boss),
              x: ix, z: iz, dirX: fwdX, dirZ: fwdZ, yaw: boss.yaw,
              speed: 14.5, maxDist: 4.5, traveled: 0, width: 1.8,
              hitMinY: 0, hitMaxY: 0.85,
              damage: K.damage.overheadWave, postureOnDeflect: K.postureOnDeflect.wave,
              weight: 'light', isLightning: true
            });
          }
          boss.vx = fwdX * 4.2; boss.vz = fwdZ * 4.2;
          boss.activeAttack = {
            swingId: fired.h3, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
            radius: 3.65, halfAngle: 1.0, hitMinY: 0, hitMaxY: 2.8,
            damage: K.damage.tempestSlam, postureOnDeflect: K.postureOnDeflect.heavy,
            weight: 'heavy', isPerilous: false, postureBreakPunish: punishTag
          };
        } else {
          boss.telegraphType = null;
          boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
          if (t >= tm.end) { this.finishAttack(boss); return; }
        }
      }
    }

    // 6. Phase III Tempest Four-Hit Relentless Branch (1.00x Speed — adds Low Spin Sweep + Wide Jumpable Wave!)
    else if (m === 'tempest_four') {
      if (t < tm.w1) {
        if (t < tm.w1 * 0.72) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.8);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = clamp(t / tm.w1, 0, 1);
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      } else if (t < tm.h1End) {
        boss.telegraphType = null;
        if (!fired.h1) { fired.h1 = this.nextSwingId(boss); Audio.playBossSwing(false); }
        boss.vx = fwdX * 6.0; boss.vz = fwdZ * 6.0;
        boss.activeAttack = {
          swingId: fired.h1, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.35, hitMinY: 0, hitMaxY: 2.3,
          damage: K.damage.crescentHit, postureOnDeflect: K.postureOnDeflect.light, weight: 'light', isPerilous: false
        };
      } else if (t < tm.p2End) {
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
        if (t < tm.p2End - 0.10) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.8);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = clamp((t - tm.h1End) / (tm.p2End - tm.h1End), 0, 1);
      } else if (t < tm.h2End) {
        boss.telegraphType = null;
        if (!fired.h2) { fired.h2 = this.nextSwingId(boss); Audio.playBossSwing(false); }
        boss.vx = fwdX * 5.4; boss.vz = fwdZ * 5.4;
        boss.activeAttack = {
          swingId: fired.h2, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.24, hitMinY: 0, hitMaxY: 2.6,
          damage: K.damage.crescentHit, postureOnDeflect: K.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else if (t < tm.p3End) {
        // Low Spin Sweep coil
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
        if (t < tm.p3End - 0.10) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.2);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = clamp((t - tm.h2End) / (tm.p3End - tm.h2End), 0, 1);
      } else if (t < tm.h3End) {
        boss.telegraphType = null;
        if (!fired.h3) { fired.h3 = this.nextSwingId(boss); Audio.playBossSwing(false); api.spawnSmoke(boss.x, boss.z, 6, 0.8, 1.0); }
        boss.vx = fwdX * 4.8; boss.vz = fwdZ * 4.8;
        boss.activeAttack = {
          swingId: fired.h3, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.65, halfAngle: 1.75, hitMinY: 0, hitMaxY: 0.82, // JUMPABLE low spin sweep!
          damage: K.damage.lowAnkleSweep, postureOnDeflect: K.postureOnDeflect.medium, weight: 'medium', isPerilous: false
        };
      } else if (t < tm.p4End) {
        // Delayed Wide Crescent Lightning Wave
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
        if (t < tm.p4End - 0.12) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.2);
        boss.telegraphType = 'lightning'; boss.telegraphIntensity = clamp((t - tm.h3End) / (tm.p4End - tm.h3End), 0, 1);
      } else if (t < tm.h4End) {
        boss.telegraphType = null;
        if (!fired.h4) {
          fired.h4 = this.nextSwingId(boss);
          Audio.playBossSwing(true); Audio.playShockwave(true);
          api.triggerShake(0.28, 0.24);
          api.triggerWindGust(fwdX, fwdZ, 8.2);
          boss.hazards.push({
            type: 'shockwave_line', swingId: this.nextSwingId(boss),
            x: boss.x + fwdX * 1.8, z: boss.z + fwdZ * 1.8,
            dirX: fwdX, dirZ: fwdZ, yaw: boss.yaw,
            speed: 14.2, maxDist: 6.8, traveled: 0, width: 2.5,
            hitMinY: 0, hitMaxY: 0.85, // wide JUMPABLE crescent lightning wave!
            damage: K.damage.tempestWave, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'medium', isLightning: true
          });
        }
        boss.vx = fwdX * 4.2; boss.vz = fwdZ * 4.2;
        boss.activeAttack = {
          swingId: fired.h4, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.7, halfAngle: 1.4, hitMinY: 0, hitMaxY: 2.5,
          damage: K.damage.tempestSlam, postureOnDeflect: K.postureOnDeflect.heavy, weight: 'heavy', isPerilous: false
        };
      } else {
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 7. Overhead Cleave & Delayed Vertical Slam (jumpable stone ripple hitMaxY = 0.85m!)
    else if (m === 'overhead_cleave' || m === 'delayed_overhead') {
      const isDelayed = m === 'delayed_overhead';
      if (t < tm.wind) {
        if (t < tm.wind * 0.72) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 6.0);
        if (isDelayed && !fired.feintGlint && t >= tm.feintAt) {
          fired.feintGlint = true;
          boss.feintGlintTimer = 0.16;
          Audio.playFeintGlint();
        }
        boss.telegraphType = boss.phase >= 2 ? 'lightning' : 'normal';
        boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx = 0; boss.vz = 0;
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!fired.slam) { fired.slam = this.nextSwingId(boss); Audio.playBossSwing(true); }
        if (!fired.wave && t >= tm.wind + 0.04) {
          fired.wave = true;
          Audio.playShockwave(boss.phase >= 2 || isDelayed);
          api.triggerShake(0.30, 0.26);
          api.triggerWindGust(fwdX, fwdZ, 6.2);
          const ix = boss.x + fwdX * 1.95, iz = boss.z + fwdZ * 1.95;
          api.spawnSmoke(ix, iz, 10, 0.9, 1.35);
          api.spawnCrackDecal(ix, iz, 2.4, boss.phase >= 2 || isDelayed);
          boss.hazards.push({
            type: 'shockwave_line', swingId: this.nextSwingId(boss),
            x: ix, z: iz, dirX: fwdX, dirZ: fwdZ, yaw: boss.yaw,
            speed: 14.0, maxDist: 4.5, traveled: 0, width: 1.55,
            hitMinY: 0, hitMaxY: 0.85, // JUMPABLE narrow stone ripple!
            damage: K.damage.overheadWave, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'light', isLightning: boss.phase >= 2 || isDelayed
          });
        }
        boss.vx = fwdX * 3.0; boss.vz = fwdZ * 3.0;
        boss.activeAttack = {
          swingId: fired.slam, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.65, halfAngle: 0.80, hitMinY: 0, hitMaxY: 2.8,
          damage: isDelayed ? K.damage.delayedOverheadSlam : K.damage.overheadSlam,
          postureOnDeflect: K.postureOnDeflect.heavy, weight: 'heavy',
          isPerilous: false, postureBreakPunish: punishTag
        };
      } else if (t < tm.end) {
        boss.vx *= Math.pow(0.003, dt); boss.vz *= Math.pow(0.003, dt);
      } else { this.finishAttack(boss); return; }
    }

    // 8. Armored Back-Hop / Disengage Sweep (0.35s)
    else if (m === 'backhop_disengage') {
      if (t < tm.wind) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 11.0);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = 0.75;
        boss.vx = -fwdX * 5.0; boss.vz = -fwdZ * 5.0;
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!fired.hop) { fired.hop = this.nextSwingId(boss); Audio.playBossSwing(false); api.spawnSmoke(boss.x, boss.z, 6, 0.7, 1.1); }
        boss.vx = -fwdX * 13.5; boss.vz = -fwdZ * 13.5;
        boss.activeAttack = {
          swingId: fired.hop, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 2.95, halfAngle: 1.45, hitMinY: 0, hitMaxY: 2.1,
          damage: K.damage.backhopSweep, postureOnDeflect: K.postureOnDeflect.light,
          weight: 'light', isPerilous: false, knockbackOnly: true
        };
      } else if (t < tm.end) {
        boss.vx *= Math.pow(0.008, dt); boss.vz *= Math.pow(0.008, dt);
      } else {
        const next = boss.queuedFollowup;
        boss.queuedFollowup = null;
        if (next) { this.startMove(boss, next.moveId, player, next.opts || {}); return; }
        this.finishAttack(boss); return;
      }
    }

    // 9. 180° Turning Sweep (0.52s readable wind-up -> spark wave)
    else if (m === 'turning_sweep') {
      if (t < tm.wind) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 11.5);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx *= Math.pow(0.01, dt); boss.vz *= Math.pow(0.01, dt);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 13.0);
        if (!fired.sweep) {
          fired.sweep = this.nextSwingId(boss);
          Audio.playBossSwing(true);
          api.triggerWindGust(fwdX, fwdZ, 6.5);
          api.spawnSmoke(boss.x, boss.z, 6, 0.7, 1.05);
          boss.hazards.push({
            type: 'shockwave_line', swingId: this.nextSwingId(boss),
            x: boss.x + fwdX * 1.4, z: boss.z + fwdZ * 1.4,
            dirX: fwdX, dirZ: fwdZ, yaw: boss.yaw,
            speed: 14.5, maxDist: 4.4, traveled: 0, width: 1.25,
            hitMinY: 0, hitMaxY: 0.80,
            damage: K.damage.turningWave, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'light', isLightning: true
          });
        }
        boss.vx = fwdX * 4.0; boss.vz = fwdZ * 4.0;
        boss.activeAttack = {
          swingId: fired.sweep, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.45, halfAngle: 1.95, hitMinY: 0, hitMaxY: 2.3,
          damage: K.damage.turningSweep, postureOnDeflect: K.postureOnDeflect.medium,
          weight: 'medium', isPerilous: false
        };
      } else if (t < tm.end) {
        boss.vx *= Math.pow(0.005, dt); boss.vz *= Math.pow(0.005, dt);
      } else { this.finishAttack(boss); return; }
    }

    // 10. Gale Thrust & Split-Arc Gale Thrust (P2+ leaves 0.45s delayed ground crack; 0-HP blockable!)
    else if (m === 'gale_thrust' || m === 'vacuum_gale_thrust') {
      const isSplit = m === 'vacuum_gale_thrust';
      if (t < tm.wind) {
        const aimedYaw = normalizeAngle(toPlayerYaw + sideBias * 0.65);
        if (t < tm.wind * 0.72) boss.yaw = turnToward(boss.yaw, aimedYaw, dt * 7.4);
        if (!fired.peril) { fired.peril = true; boss.perilousFlashTimer = 0.56; Audio.playPerilousChime(); }
        boss.telegraphType = 'perilous'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx = -fwdX * 0.8 * (1 - t / tm.wind); boss.vz = -fwdZ * 0.8 * (1 - t / tm.wind);
      } else if (t < tm.actEnd) {
        boss.telegraphType = null; boss.isDashing = true;
        if (!fired.lunge) {
          fired.lunge = this.nextSwingId(boss); fired.sx = boss.x; fired.sz = boss.z;
          Audio.playBossSwing(true); api.triggerWindGust(fwdX, fwdZ, 9.0); api.spawnSmoke(boss.x, boss.z, 7, 0.7, 1.15);
        }
        const frac = (t - tm.wind) / (tm.actEnd - tm.wind);
        const spd = 33.0 * (1 - frac * 0.42);
        boss.vx = fwdX * spd; boss.vz = fwdZ * spd;
        boss.activeAttack = {
          swingId: fired.lunge, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.35, halfAngle: 0.62, hitMinY: 0, hitMaxY: 2.2,
          damage: K.damage.galeThrust, postureOnDeflect: K.postureOnDeflect.galeThrust,
          weight: 'heavy', isPerilous: true, postureBreakPunish: punishTag
        };
      } else {
        boss.isDashing = false;
        if (isSplit && !fired.fissure) {
          fired.fissure = true;
          boss.hazards.push({
            type: 'lightning_scar', swingId: this.nextSwingId(boss),
            x1: fired.sx, z1: fired.sz, x2: boss.x, z2: boss.z,
            width: 1.25, hitMinY: 0, hitMaxY: 3.2, timer: 0, delay: 0.45, activeDuration: 0.16,
            damage: K.damage.vacuumFissure, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'light', detonated: false
          });
        }
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 11. Retreating Feint Cut (Phase II/III: occasional Mini-Iai or Iai chain)
    else if (m === 'feint_cut') {
      if (t < tm.wind) {
        if (t < tm.wind * 0.6) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5);
        boss.telegraphType = 'normal'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.vx = -fwdX * 2.6; boss.vz = -fwdZ * 2.6;
      } else if (t < tm.actEnd) {
        boss.telegraphType = null;
        if (!fired.cut) { fired.cut = this.nextSwingId(boss); Audio.playBossSwing(false); api.spawnSmoke(boss.x, boss.z, 5, 0.6, 1.0); }
        boss.vx = -fwdX * 10.2; boss.vz = -fwdZ * 10.2;
        boss.activeAttack = {
          swingId: fired.cut, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.15, halfAngle: 1.25, hitMinY: 0, hitMaxY: 2.2,
          damage: K.damage.feintCut, postureOnDeflect: K.postureOnDeflect.light,
          weight: 'light', isPerilous: false
        };
      } else {
        if (!fired.iaiCheck) {
          fired.iaiCheck = true;
          if (boss.phase >= 2 && Math.random() < 0.42) {
            boss.playerProfile.lastBranch = 'FeintCut -> Mini-Iai Bluff';
            this.startMove(boss, 'mini_iai_bluff', player);
            return;
          }
        }
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 12. Lightning Iai, Double Iai & Phase III Judgment Iai Cross (Triple-Dash Crossing Fissures!)
    else if (m === 'lightning_iai' || m === 'double_iai' || m === 'judgment_iai_cross') {
      const dashes = m === 'judgment_iai_cross' ? 3 : (m === 'double_iai' ? 2 : 1);
      if (t < tm.backStep) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.5);
        boss.vx = -Math.sin(boss.yaw) * 8.0; boss.vz = -Math.cos(boss.yaw) * 8.0;
      } else if (t < tm.launch1) {
        boss.vx *= Math.pow(0.002, dt); boss.vz *= Math.pow(0.002, dt);
        boss.swordSheathed = true; boss.telegraphType = 'lightning';
        boss.telegraphIntensity = clamp((t - tm.backStep) / Math.max(0.1, tm.launch1 - tm.backStep), 0, 1);
        if (t < tm.flash1) boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 7.8);
        if (!fired.chink1) { fired.chink1 = true; boss.perilousFlashTimer = 0.72; Audio.playSheathChink(); Audio.playPerilousChime(); }
        if (Math.random() < dt * 16) api.spawnLightningSparks(boss.x, 1.0, boss.z, 1);
        if (!fired.flash1 && t >= tm.flash1) { fired.flash1 = true; boss.hiltFlashTimer = 0.24; Audio.playIaiHiltFlash(); }
      } else if (t < tm.dash1End) {
        boss.swordSheathed = false; boss.telegraphType = null; boss.isDashing = true;
        if (!fired.dash1) {
          fired.dash1 = this.nextSwingId(boss); fired.d1x = boss.x; fired.d1z = boss.z;
          Audio.playLightningDash(); api.triggerShake(0.24, 0.20); api.triggerWindGust(fwdX, fwdZ, 10.0); api.spawnSmoke(boss.x, boss.z, 8, 0.8, 1.2);
        }
        boss.vx = fwdX * 48.0; boss.vz = fwdZ * 48.0;
        boss.activeAttack = {
          swingId: fired.dash1, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
          radius: 3.15, halfAngle: 1.55, hitMinY: 0, hitMaxY: 2.5,
          damage: K.damage.iaiSlash, postureOnDeflect: K.postureOnDeflect.iaiSlash,
          weight: 'heavy', isPerilous: true, isIai: true
        };
      } else {
        if (!fired.scar1) {
          fired.scar1 = true; boss.isDashing = false;
          boss.hazards.push({
            type: 'lightning_scar', swingId: this.nextSwingId(boss),
            x1: fired.d1x, z1: fired.d1z, x2: boss.x, z2: boss.z,
            width: 1.45, hitMinY: 0, hitMaxY: 3.4, timer: 0,
            delay: dashes === 3 ? 1.60 : 0.40, activeDuration: 0.18,
            damage: K.damage.iaiWave, postureOnDeflect: K.postureOnDeflect.wave,
            weight: 'medium', detonated: false
          });
        }
        if (dashes === 1) {
          boss.wantsCameraPullback = false;
          boss.vx *= Math.pow(0.003, dt); boss.vz *= Math.pow(0.003, dt);
          if (t >= tm.end) { this.finishAttack(boss); return; }
        } else if (t < tm.launch2) {
          boss.vx *= Math.pow(0.002, dt); boss.vz *= Math.pow(0.002, dt);
          boss.swordSheathed = true; boss.telegraphType = 'lightning';
          boss.telegraphIntensity = clamp((t - tm.dash1End) / Math.max(0.1, tm.launch2 - tm.dash1End), 0, 1);
          if (!fired.chink2) { fired.chink2 = true; Audio.playSheathChink(); }
          if (t < tm.flash2) {
            const aim2 = normalizeAngle(toPlayerYaw + (dashes === 3 ? 0.34 : 0) + sideBias);
            boss.yaw = turnToward(boss.yaw, aim2, dt * 12.0);
          }
          if (!fired.flash2 && t >= tm.flash2) { fired.flash2 = true; boss.hiltFlashTimer = 0.24; Audio.playIaiHiltFlash(); }
        } else if (t < tm.dash2End) {
          boss.swordSheathed = false; boss.telegraphType = null; boss.isDashing = true;
          if (!fired.dash2) {
            fired.dash2 = this.nextSwingId(boss); fired.d2x = boss.x; fired.d2z = boss.z;
            Audio.playLightningDash(); api.triggerShake(0.24, 0.20); api.triggerWindGust(fwdX, fwdZ, 10.0);
          }
          boss.vx = fwdX * 46.0; boss.vz = fwdZ * 46.0;
          boss.activeAttack = {
            swingId: fired.dash2, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
            radius: 3.15, halfAngle: 1.55, hitMinY: 0, hitMaxY: 2.5,
            damage: K.damage.iaiSlash, postureOnDeflect: K.postureOnDeflect.iaiSlash,
            weight: 'heavy', isPerilous: true, isIai: true
          };
        } else {
          if (!fired.scar2) {
            fired.scar2 = true; boss.isDashing = false;
            boss.hazards.push({
              type: 'lightning_scar', swingId: this.nextSwingId(boss),
              x1: fired.d2x, z1: fired.d2z, x2: boss.x, z2: boss.z,
              width: 1.45, hitMinY: 0, hitMaxY: 3.4, timer: 0,
              delay: dashes === 3 ? 1.25 : 0.40, activeDuration: 0.18,
              damage: K.damage.iaiWave, postureOnDeflect: K.postureOnDeflect.wave,
              weight: 'medium', detonated: false
            });
          }
          if (dashes === 2) {
            boss.wantsCameraPullback = false;
            boss.vx *= Math.pow(0.003, dt); boss.vz *= Math.pow(0.003, dt);
            if (t >= tm.end) { this.finishAttack(boss); return; }
          } else if (t < tm.launch3) {
            // Dash 3 of Judgment Iai Cross (0.55s crisp re-sheathe beat carving crossing Z/triangle!)
            boss.vx *= Math.pow(0.002, dt); boss.vz *= Math.pow(0.002, dt);
            boss.swordSheathed = true; boss.telegraphType = 'lightning';
            boss.telegraphIntensity = clamp((t - tm.dash2End) / Math.max(0.1, tm.launch3 - tm.dash2End), 0, 1);
            if (!fired.chink3) { fired.chink3 = true; Audio.playSheathChink(); }
            if (t < tm.flash3) {
              const aim3 = normalizeAngle(toPlayerYaw - 0.34 + sideBias);
              boss.yaw = turnToward(boss.yaw, aim3, dt * 12.0);
            }
            if (!fired.flash3 && t >= tm.flash3) { fired.flash3 = true; boss.hiltFlashTimer = 0.24; Audio.playIaiHiltFlash(); }
          } else if (t < tm.dash3End) {
            boss.swordSheathed = false; boss.telegraphType = null; boss.isDashing = true;
            if (!fired.dash3) {
              fired.dash3 = this.nextSwingId(boss); fired.d3x = boss.x; fired.d3z = boss.z;
              Audio.playLightningDash(); api.triggerShake(0.28, 0.24); api.triggerWindGust(fwdX, fwdZ, 11.0);
            }
            boss.vx = fwdX * 46.0; boss.vz = fwdZ * 46.0;
            boss.activeAttack = {
              swingId: fired.dash3, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
              radius: 3.15, halfAngle: 1.55, hitMinY: 0, hitMaxY: 2.5,
              damage: K.damage.iaiSlash, postureOnDeflect: K.postureOnDeflect.iaiSlash,
              weight: 'heavy', isPerilous: true, isIai: true
            };
          } else {
            if (!fired.scar3) {
              fired.scar3 = true; boss.isDashing = false;
              boss.hazards.push({
                type: 'lightning_scar', swingId: this.nextSwingId(boss),
                x1: fired.d3x, z1: fired.d3z, x2: boss.x, z2: boss.z,
                width: 1.5, hitMinY: 0, hitMaxY: 3.4, timer: 0, delay: 0.90, activeDuration: 0.18,
                damage: K.damage.iaiWave, postureOnDeflect: K.postureOnDeflect.wave,
                weight: 'medium', detonated: false
              });
            }
            boss.wantsCameraPullback = false;
            boss.vx *= Math.pow(0.003, dt); boss.vz *= Math.pow(0.003, dt);
            if (t >= tm.end) { this.finishAttack(boss); return; }
          }
        }
      }
    }

    // 13. ROLL-ONLY AOE #1: Stormbreaker Judgment (All Phases, eligible point-blank!)
    else if (m === 'stormbreaker') {
      boss.vx = 0; boss.vz = 0;
      if (t < tm.wind) {
        if (!fired.charge) { fired.charge = true; Audio.playAoeCharge(tm.wind); }
        if (!fired.flash && t >= tm.flash) { fired.flash = true; boss.aoeFlashTimer = 0.24; Audio.playAoeFlash(); }
        boss.telegraphType = 'aoe'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.aoeTelegraph = { kind: 'stormbreaker', x: boss.x, z: boss.z, radius: tm.maxR, progress: clamp(t / tm.wind, 0, 1), flashActive: t >= tm.flash };
        if (Math.random() < dt * 24) api.spawnInwardSparks(boss.x, 0.3, boss.z, tm.maxR, 2, 0xff9254);
      } else {
        boss.telegraphType = null;
        if (!fired.detonate) {
          fired.detonate = true;
          Audio.playAoeDetonate(boss.phase >= 3);
          api.triggerShake(0.36, 0.34); api.triggerWindGust(fwdX, fwdZ, 11.0);
          api.spawnSmoke(boss.x, boss.z, 12, 1.4, 1.45); api.spawnCrackDecal(boss.x, boss.z, 3.4, true);
          boss.hazards.push({
            type: 'aoe_ring_wall', kind: 'stormbreaker', swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z, currentRadius: 0.7, maxRadius: tm.maxR,
            bandThickness: 1.55, speed: 13.5, hitMinY: 0, hitMaxY: 6.0,
            damage: boss.phase >= 3 ? K.damage.stormbreakerP3 : K.damage.stormbreakerP12,
            weight: 'heavy', unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 14. ROLL-ONLY AOE #2: Crimson Horizon Nova (Phase II & III — Two-Beat!)
    else if (m === 'crimson_nova') {
      boss.vx = 0; boss.vz = 0;
      if (t < tm.wind) {
        if (!fired.charge) { fired.charge = true; Audio.playAoeCharge(tm.wind); }
        if (!fired.flash && t >= tm.flash) { fired.flash = true; boss.aoeFlashTimer = 0.26; Audio.playTempleGong(false); Audio.playAoeFlash(); }
        boss.telegraphType = 'aoe'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.aoeTelegraph = { kind: 'crimson_nova', x: boss.x, z: boss.z, radius: 8.2, progress: clamp(t / tm.wind, 0, 1), flashActive: t >= tm.flash };
        if (Math.random() < dt * 24) api.spawnInwardSparks(boss.x, 0.9, boss.z, 8.2, 2, 0xff4c54);
      } else {
        boss.telegraphType = null;
        if (!fired.beat1) {
          fired.beat1 = true;
          Audio.playAoeDetonate(false); api.triggerShake(0.32, 0.28);
          api.spawnSmoke(boss.x, boss.z, 10, 1.8, 1.4); api.spawnCrackDecal(boss.x, boss.z, 4.2, true);
          boss.hazards.push({
            type: 'aoe_pillar', kind: 'nova', swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z, innerRadius: 0, outerRadius: 4.2,
            hitMinY: 0, hitMaxY: 7.0, timer: 0, duration: 0.26,
            damage: K.damage.novaInner, weight: 'heavy',
            unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t < tm.beat2) {
          const b2Prog = (t - tm.wind) / (tm.beat2 - tm.wind);
          boss.aoeTelegraph = { kind: 'crimson_nova', x: boss.x, z: boss.z, radius: 8.2, progress: 0.51 + b2Prog * 0.49, flashActive: b2Prog > 0.65 };
          if (!fired.flash2 && b2Prog >= 0.62) { fired.flash2 = true; boss.aoeFlashTimer = 0.22; Audio.playAoeFlash(); }
        } else if (!fired.beat2) {
          fired.beat2 = true;
          Audio.playAoeDetonate(true); api.triggerShake(0.38, 0.34); api.triggerWindGust(fwdX, fwdZ, 11.0);
          boss.hazards.push({
            type: 'aoe_pillar', kind: 'nova', swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z, innerRadius: 4.2, outerRadius: 8.2,
            hitMinY: 0, hitMaxY: 7.0, timer: 0, duration: 0.28,
            damage: K.damage.novaOuter, weight: 'heavy',
            unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 15. ROLL-ONLY AOE #3: Eclipse Cataclysm (Phase III Ultimate — 1.90s charge -> 8.0m wall -> 2.20s kneel)
    else if (m === 'eclipse_cataclysm') {
      boss.vx = 0; boss.vz = 0;
      if (t < tm.wind) {
        if (!fired.charge) { fired.charge = true; Audio.playAoeCharge(tm.wind); }
        if (!fired.flash && t >= tm.flash) { fired.flash = true; boss.aoeFlashTimer = 0.26; Audio.playAoeFlash(); }
        boss.telegraphType = 'aoe'; boss.telegraphIntensity = clamp(t / tm.wind, 0, 1);
        boss.aoeTelegraph = { kind: 'eclipse', x: boss.x, z: boss.z, radius: tm.maxR, progress: clamp(t / tm.wind, 0, 1), flashActive: t >= tm.flash };
        if (Math.random() < dt * 32) api.spawnInwardSparks(boss.x, 1.2, boss.z, tm.maxR, 3, 0xff5a42);
      } else {
        boss.telegraphType = null; boss.wantsCameraPullback = false; boss.wantsEclipseVignette = false;
        if (!fired.detonate) {
          fired.detonate = true;
          Audio.playAoeDetonate(true); Audio.playTempleGong(true);
          api.triggerShake(0.45, 0.45); api.triggerWindGust(fwdX, fwdZ, 12.0);
          api.spawnSmoke(boss.x, boss.z, 14, 2.2, 1.65); api.spawnCrackDecal(boss.x, boss.z, 5.2, true);
          boss.hazards.push({
            type: 'aoe_ring_wall', kind: 'eclipse', swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z, currentRadius: 0.8, maxRadius: tm.maxR,
            bandThickness: 1.75, speed: 15.5, hitMinY: 0, hitMaxY: 8.0,
            damage: K.damage.eclipseCataclysm, weight: 'heavy',
            unparryable: true, unblockable: true, unjumpable: true
          });
        }
        if (t >= tm.end) { this.finishAttack(boss); return; }
      }
    }

    // 16. Parabolic Leaping Overhead Cleave Fork (360° Jumpable Ripple OR Close Crimson Nova!) & Skyfall Slam
    else if (m === 'leaping_cleave' || m === 'skyfall_slam') {
      const isSkyfall = m === 'skyfall_slam';
      const launchT = tm.launch;

      if (t < launchT) {
        boss.yaw = turnToward(boss.yaw, toPlayerYaw, dt * 8.0);
        boss.telegraphType = isSkyfall ? 'lightning' : 'normal';
        boss.telegraphIntensity = clamp(t / launchT, 0, 1);
        boss.vx = 0; boss.vz = 0;
      } else if (!fired.launched) {
        fired.launched = true;
        boss.grounded = false;
        const grav = isSkyfall ? 28.0 : 26.0;
        const initVy = isSkyfall ? 15.2 : 11.2;
        const airDur = (2 * initVy) / grav;
        fired.grav = grav; fired.airTime = 0; fired.airDur = airDur;
        boss.vy = initVy;

        const dx = player.x - boss.x, dz = player.z - boss.z;
        const d = Math.hypot(dx, dz) || 1;
        const travel = clamp(d - 1.35, 1.2, isSkyfall ? 8.5 : 6.8);
        boss.vx = (dx / d) * (travel / airDur);
        boss.vz = (dz / d) * (travel / airDur);
        boss.yaw = Math.atan2(dx, dz);

        Audio.playJumpTakeoff(); Audio.playBossSwing(false);
        api.spawnSmoke(boss.x, boss.z, 8, 0.7, 1.25);
      } else if (!boss.grounded) {
        fired.airTime += dt;
        if (fired.airDur - fired.airTime > 0.35) {
          const dx = player.x - boss.x, dz = player.z - boss.z;
          const rem = Math.max(0.25, fired.airDur - fired.airTime);
          boss.vx += (clamp(dx / rem, -10, 10) - boss.vx) * Math.min(1, dt * 3.2);
          boss.vz += (clamp(dz / rem, -10, 10) - boss.vz) * Math.min(1, dt * 3.2);
          boss.yaw = turnToward(boss.yaw, Math.atan2(dx, dz), dt * 6.0);
        }

        if (isSkyfall && boss.vy < 0) {
          const remT = Math.max(0.05, fired.airDur - fired.airTime);
          boss.aoeTelegraph = {
            kind: 'skyfall_target', x: boss.x + boss.vx * remT, z: boss.z + boss.vz * remT,
            radius: 2.5, progress: clamp(1 - remT / 0.55, 0.1, 1), flashActive: remT < 0.18
          };
        }

        boss.vy -= fired.grav * dt;
        boss.y += boss.vy * dt;
        if (boss.y <= 0) {
          boss.y = 0; boss.vy = 0; boss.grounded = true; boss.landTimer = 0;
          boss.telegraphType = null;
          boss.vx *= 0.2; boss.vz *= 0.2;

          fired.slamId = this.nextSwingId(boss);
          Audio.playJumpLand(true); Audio.playShockwave(isSkyfall);
          api.triggerShake(isSkyfall ? 0.34 : 0.26, 0.28);
          api.spawnSmoke(boss.x, boss.z, 11, 1.1, 1.4);
          api.spawnCrackDecal(boss.x, boss.z, isSkyfall ? 3.0 : 2.5, isSkyfall);

          // Skyfall & Leaping Cleave BOTH emit a 360° LOW JUMPABLE Dust Ripple (hitMaxY = 0.85m!)
          boss.hazards.push({
            type: 'low_ripple', swingId: this.nextSwingId(boss),
            x: boss.x, z: boss.z, currentRadius: 1.6, maxRadius: isSkyfall ? 7.6 : 6.6,
            bandThickness: 1.1, speed: 11.2, hitMinY: 0, hitMaxY: 0.85, // JUMPABLE into Plunging Slam!
            damage: isSkyfall ? K.damage.skyfallRipple : K.damage.leapingRipple,
            postureOnDeflect: K.postureOnDeflect.wave, weight: 'light'
          });
        }
      } else {
        boss.landTimer += dt;
        boss.vx *= Math.pow(0.004, dt); boss.vz *= Math.pow(0.004, dt);
        if (boss.landTimer < 0.16) {
          boss.activeAttack = {
            swingId: fired.slamId, type: 'arc', originX: boss.x, originZ: boss.z, yaw: boss.yaw,
            radius: isSkyfall ? 3.5 : 3.4, halfAngle: isSkyfall ? 1.8 : 1.05,
            hitMinY: 0, hitMaxY: 2.8,
            damage: isSkyfall ? K.damage.skyfallSlam : K.damage.leapingCleave,
            postureOnDeflect: K.postureOnDeflect.heavy, weight: 'heavy', isPerilous: false
          };
        } else if (!isSkyfall && !fired.leapForked && boss.landTimer >= 0.34) {
          // Leaping Cleave Fork: if player hugs closely -> chain into Crimson Horizon Nova!
          fired.leapForked = true;
          if (boss.phase >= 2 && dist < 3.0 && boss.aoeCooldown <= 0 && (boss.playerProfile.hugTimer >= 1.6 || Math.random() < 0.45)) {
            boss.aoeCooldown = 8.5;
            boss.playerProfile.lastBranch = 'Leap -> Crimson Horizon Nova';
            this.startMove(boss, 'crimson_nova', player);
            return;
          }
        } else if (boss.landTimer >= tm.recover) {
          this.finishAttack(boss); return;
        }
      }
    }

    boss.x += boss.vx * dt;
    boss.z += boss.vz * dt;
    clampToCourtyard(boss);
  },

  updateHazards(boss, dt, api) {
    while (boss.hazards.length > MAX_HAZARDS) boss.hazards.shift();
    for (let i = boss.hazards.length - 1; i >= 0; i--) {
      const h = boss.hazards[i];
      if (h.type === 'shockwave_line') {
        const step = h.speed * dt;
        h.x += h.dirX * step; h.z += h.dirZ * step;
        h.traveled += step;
        if (Math.random() < dt * 22) api.spawnSmoke(h.x, h.z, 1, 0.4, 0.9);
        if (h.traveled >= h.maxDist || Math.hypot(h.x, h.z) > CONFIG.ARENA.radius) boss.hazards.splice(i, 1);
      } else if (h.type === 'aoe_ring_wall' || h.type === 'low_ripple') {
        h.currentRadius += h.speed * dt;
        if (Math.random() < dt * 18) {
          const a = Math.random() * Math.PI * 2;
          api.spawnSmoke(h.x + Math.cos(a) * h.currentRadius, h.z + Math.sin(a) * h.currentRadius, 1, 0.4, 0.95);
        }
        if (h.currentRadius >= h.maxRadius) boss.hazards.splice(i, 1);
      } else if (h.type === 'aoe_pillar') {
        h.timer += dt;
        if (h.timer >= h.duration) boss.hazards.splice(i, 1);
      } else if (h.type === 'lightning_scar') {
        h.timer += dt;
        if (!h.detonated && h.timer >= h.delay) {
          h.detonated = true;
          Audio.playLightningDetonate();
          api.triggerShake(h.isWind ? 0.18 : 0.28, h.isWind ? 0.18 : 0.25);
          for (let k = 0; k < 5; k++) {
            const f = (k + 0.5) / 5;
            api.spawnLightningSparks(h.x1 + (h.x2 - h.x1) * f, 0.8 + Math.random() * 1.4, h.z1 + (h.z2 - h.z1) * f, 2);
          }
        }
        if (h.timer >= h.delay + h.activeDuration + 0.18) boss.hazards.splice(i, 1);
      }
    }
  }
};

registerBoss('kuroda', KurodaBoss);
