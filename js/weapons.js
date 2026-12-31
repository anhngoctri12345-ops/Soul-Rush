/* ==========================================================================
   Soul Rush 3D — Modular Playable Weapons & Rebalanced Moveset Registry
   Snappy controls with curbed spam-DPS + 0.18s combo-reset pause after Slash 3.
   ========================================================================== */

import { CONFIG } from './config.js';

const weaponRegistry = new Map();

export function registerWeapon(id, config) {
  weaponRegistry.set(id, config);
}

export function getWeapon(id) {
  return weaponRegistry.get(id) || weaponRegistry.values().next().value;
}

export function getWeaponByFighterId(fighterId) {
  if (fighterId === 'shinobi' || fighterId === 'ronin_katana') return getWeapon('ronin_katana');
  if (fighterId === 'vanguard' || fighterId === 'vanguard_greatsword') return getWeapon('vanguard_greatsword');
  if (fighterId === 'nobody' || fighterId === 'nobody_plasma_katana') return getWeapon('nobody_plasma_katana');
  if (fighterId === 'crow' || fighterId === 'crow_halberd') return getWeapon('crow_halberd');
  if (fighterId === 'kuroda' || fighterId === 'kuroda_odachi') return getWeapon('kuroda_odachi');
  if (fighterId === 'white_snake' || fighterId === 'white_snake_scythe') return getWeapon('white_snake_scythe');
  if (fighterId === 'vardar' || fighterId === 'vardar_plasma') return getWeapon('vardar_plasma');
  if (fighterId === 'sun_king' || fighterId === 'sun_king_greatsword') return getWeapon('sun_king_greatsword');
  return getWeapon('crow_halberd');
}

export function listWeapons() {
  return Array.from(weaponRegistry.values());
}

registerWeapon('ronin_katana', {
  id: 'ronin_katana',
  fighterId: 'shinobi',
  modelType: 'shinobi',
  number: 1,
  characterName: 'Shadow Shinobi',
  name: 'Black Shinobi Katana',
  subtitle: 'Instant Slash · Ichimonji Cleave',
  height: 1.74,
  runSpeed: 6.3,
  sprintSpeed: 9.4,
  radius: 0.46,
  parryWindows: [0.24, 0.17, 0.11],
  hasFlurry: false,
  hasThrust: true,
  qSpecial: {
    id: 'shinobi_fang',
    label: 'FANG',
    name: 'Shadow Fang Flurry',
    cooldown: 12.0,
    damage: 28,
    hits: 3,
    posture: 36
  },
  heavyFootsteps: false,
  rollDuration: 0.46,
  rollSpeed: 8.4,

  moves: {
    slash1: {
      id: 'slash1',
      label: 'Horizontal Slash',
      startup: 0.15,
      active: 0.11,
      recovery: 0.25,
      damage: 18,
      postureDamage: 10,
      range: 2.6,
      arcHalfAngle: 1.08,
      rootMotionSpeed: 5.0,
      rootMotionStart: 0.09,
      rootMotionEnd: 0.25,
      hitstop: 0.045,
      audio: 'slash1',
      trailColor: 0xeaf4ff,
      chainInto: 'slash2',
      chainWindowStart: 0.14
    },

    slash2: {
      id: 'slash2',
      label: 'Backhand Slash',
      startup: 0.15,
      active: 0.11,
      recovery: 0.25,
      damage: 20,
      postureDamage: 10,
      range: 2.65,
      arcHalfAngle: 1.08,
      rootMotionSpeed: 5.4,
      rootMotionStart: 0.09,
      rootMotionEnd: 0.25,
      hitstop: 0.045,
      audio: 'slash2',
      trailColor: 0xe4efff,
      chainInto: 'slash3',
      chainWindowStart: 0.14
    },

    slash3: {
      id: 'slash3',
      label: 'Rising Diagonal',
      startup: 0.16,
      active: 0.12,
      recovery: 0.28,
      comboResetPause: 0.18, // brief natural pause after 3rd slash to curb infinite mash-DPS!
      damage: 24,
      postureDamage: 12,
      range: 2.8,
      arcHalfAngle: 0.98,
      rootMotionSpeed: 6.4,
      rootMotionStart: 0.09,
      rootMotionEnd: 0.27,
      hitstop: 0.055,
      audio: 'slash3',
      trailColor: 0xffffff,
      chainInto: null,
      chainWindowStart: 0.22
    },

    // E: Grounded Lunge Thrust
    thrust: {
      id: 'thrust',
      label: 'Lunge Thrust',
      startup: 0.18,
      active: 0.13,
      recovery: 0.28,
      damage: 22,
      postureDamage: 14,
      range: 3.45,
      arcHalfAngle: 0.56,
      rootMotionSpeed: 9.6,
      rootMotionStart: 0.11,
      rootMotionEnd: 0.30,
      hitstop: 0.052,
      audio: 'thrust',
      trailColor: 0xf4faff,
      chainInto: null,
      chainWindowStart: 0.24
    },

    // Left Shift + Left-Click or Q: Ichimonji Overhead Heavy Cleave
    heavy: {
      id: 'heavy',
      label: 'Ichimonji Cleave',
      startup: 0.54,
      active: 0.16,
      recovery: 0.46,
      damage: 50,
      postureDamage: 32,
      range: 3.05,
      arcHalfAngle: 0.74,
      rootMotionSpeed: 6.8,
      rootMotionStart: 0.42,
      rootMotionEnd: 0.66,
      hitstop: 0.068,
      audio: 'heavy',
      trailColor: 0xffce64,
      spawnCrackDecal: true,
      chainInto: null,
      chainWindowStart: 0.58
    },

    // F -> Left-Click mid-air: Downward diagonal spinning Air Light Slash
    air_slash: {
      id: 'air_slash',
      label: 'Air Light Slash',
      startup: 0.10,
      active: 0.16,
      recovery: 0.22,
      damage: 22,
      postureDamage: 12,
      range: 2.85,
      arcHalfAngle: 1.25,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.050,
      audio: 'slash3',
      trailColor: 0xecf6ff,
      aerial: true,
      chainInto: null
    },

    // F -> Shift+Left-Click or Q mid-air: Elden Ring Plunging Heavy Slam
    plunge_heavy: {
      id: 'plunge_heavy',
      label: 'Plunging Heavy Slam',
      startup: 0.12,
      active: 0.18,
      recovery: 0.38,
      damage: 48,
      postureDamage: 30,
      range: 3.2,
      arcHalfAngle: 1.35,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.072,
      audio: 'heavy',
      trailColor: 0xffce64,
      spawnCrackDecal: true,
      aerial: true,
      plunge: true,
      chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #2 — Scarred Vanguard (Dual-Wield Twin Ultra Greatswords, 1.90 m)
   - LMB: Paired Horizontal Slash 2-Hit Chain (74 -> 84 scissor X-cut)
   - Shift+LMB / Q: Twin Heavy Overhead Slam (130 dmg, +58 posture, twin decals)
   - LMB+RMB chord / E: Twin Crimson Flurry (1.5x = 54 + 57 + 78 = 189 dmg, +74 pos, 10.0s CD)
   - RMB: Crossed-Slab X-Guard / Parry (0.24 -> 0.17 -> 0.11s, 0 HP dmg on block!)
   ========================================================================== */
registerWeapon('vanguard_greatsword', {
  id: 'vanguard_greatsword',
  fighterId: 'vanguard',
  modelType: 'vanguard',
  number: 2,
  characterName: 'Scarred Vanguard',
  name: 'Colossal Ultra Greatsword (1H)',
  subtitle: '1H Oversized Slab · V Great-Thrust · Q Earthshatter',
  height: 1.90,
  runSpeed: 5.7,
  sprintSpeed: 8.5,
  radius: 0.52,
  parryWindows: [0.24, 0.17, 0.11],
  dualWield: false,
  hasFlurry: true,
  hasThrust: false,
  hasBossSpecial: true,
  bossSpecialId: 'vanguard_thrust',
  bossSpecialLabel: 'THRUST',
  bossSpecialCooldown: 8.0,
  bossSpecialDamage: 85,
  bossSpecialPosture: 38,
  qSpecial: {
    id: 'vanguard_earthshatter',
    label: 'SHATTER',
    name: 'Earthshatter Cleave',
    cooldown: 13.0,
    damage: 92,
    posture: 48
  },
  heavyFootsteps: true,
  rollDuration: 0.48,
  rollSpeed: 7.9,

  moves: {
    // LMB Hit 1: Paired Horizontal Slash (wide R->L sweep + trailing L backhand)
    slash1: {
      id: 'slash1',
      label: 'Paired Horizontal Slash',
      startup: 0.36,
      active: 0.15,
      recovery: 0.38,
      damage: 74,
      postureDamage: 28,
      range: 3.45,
      arcHalfAngle: 1.28,
      rootMotionSpeed: 4.4,
      rootMotionStart: 0.24,
      rootMotionEnd: 0.48,
      hitstop: 0.085,
      audio: 'greatsword_slash',
      trailColor: 0xe6eef8,
      trailColorL: 0xd63c48,
      chainInto: 'slash2',
      chainWindowStart: 0.34
    },

    // LMB Hit 2 (chained): Explosive Inward Twin Scissor X-Cut!
    slash2: {
      id: 'slash2',
      label: 'Twin Scissor X-Cut',
      startup: 0.32,
      active: 0.16,
      recovery: 0.42,
      comboResetPause: 0.16,
      damage: 84,
      postureDamage: 34,
      range: 3.55,
      arcHalfAngle: 1.32,
      rootMotionSpeed: 5.2,
      rootMotionStart: 0.22,
      rootMotionEnd: 0.46,
      hitstop: 0.095,
      audio: 'greatsword_slash',
      trailColor: 0xf4f8ff,
      trailColorL: 0xff4c58,
      chainInto: null,
      chainWindowStart: 0.60
    },

    // Shift+LMB / Q: Twin Heavy Overhead Slam (twin side-by-side stone crack decals!)
    heavy: {
      id: 'heavy',
      label: 'Twin Heavy Overhead Slam',
      startup: 0.60,
      active: 0.18,
      recovery: 0.54,
      damage: 130,
      postureDamage: 58,
      range: 3.60,
      arcHalfAngle: 0.88,
      rootMotionSpeed: 5.2,
      rootMotionStart: 0.46,
      rootMotionEnd: 0.74,
      hitstop: 0.11,
      audio: 'greatsword_slam',
      trailColor: 0xffb86c,
      trailColorL: 0xff5a4a,
      spawnCrackDecal: true,
      twinCrackDecals: true,
      microFovKick: 3.4,
      chainInto: null,
      chainWindowStart: 0.88
    },

    // LMB+RMB chord or E: 3-Beat Twin Crimson Flurry (1.5x = 54 + 57 + 78 = 189 dmg, +74 Posture, 10.0s CD!)
    flurry: {
      id: 'flurry',
      label: 'Twin Crimson Flurry',
      isFlurry: true,
      cooldown: CONFIG.BALANCE.flurryCooldown,
      startup: 0.20,
      active: 0.95,
      recovery: 0.47,
      totalDuration: 1.62,
      hyperArmorStart: 0.72,
      hyperArmorEnd: 1.22,
      trailColor: 0xff3b48,
      trailColorL: 0xffe49e,
      trailColorHit3: 0xffe49e,
      chainInto: null,
      hits: [
        {
          idx: 0,
          start: 0.20,
          end: 0.35,
          baseDamage: 36, // * 1.5 = 54
          postureDamage: 20,
          range: 3.55,
          arcHalfAngle: 1.35,
          rootSpeed: 5.8,
          hitstop: 0.085,
          audio: 'greatsword_slash'
        },
        {
          idx: 1,
          start: 0.52,
          end: 0.68,
          baseDamage: 38, // * 1.5 = 57
          postureDamage: 24,
          range: 3.60,
          arcHalfAngle: 1.35,
          rootSpeed: 6.2,
          hitstop: 0.095,
          audio: 'greatsword_slash'
        },
        {
          idx: 2,
          start: 0.96,
          end: 1.15,
          baseDamage: 52, // * 1.5 = 78 (Total = 189 dmg, +74 Posture!)
          postureDamage: 30,
          range: 3.80,
          arcHalfAngle: 1.42,
          rootSpeed: 7.4,
          hitstop: 0.11,
          audio: 'greatsword_slam',
          spawnCrackDecal: true,
          twinCrackDecals: true,
          hyperArmor: true
        }
      ]
    },

    // F -> LMB: Dual-Blade Air Cross-Slash
    air_slash: {
      id: 'air_slash',
      label: 'Air Cross-Slash',
      startup: 0.14,
      active: 0.18,
      recovery: 0.28,
      damage: 62,
      postureDamage: 24,
      range: 3.4,
      arcHalfAngle: 1.35,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.085,
      audio: 'greatsword_slash',
      trailColor: 0xeaf2ff,
      trailColorL: 0xff4652,
      aerial: true,
      chainInto: null
    },

    // F -> Shift+LMB / Q: Twin Plunging Slab Slam
    plunge_heavy: {
      id: 'plunge_heavy',
      label: 'Twin Plunging Slam',
      startup: 0.14,
      active: 0.20,
      recovery: 0.46,
      damage: 110,
      postureDamage: 48,
      range: 3.6,
      arcHalfAngle: 1.42,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.11,
      audio: 'greatsword_slam',
      trailColor: 0xffb86c,
      trailColorL: 0xff4c52,
      spawnCrackDecal: true,
      twinCrackDecals: true,
      aerial: true,
      plunge: true,
      chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #3 — "The Nobody" (Cyberninja, Blue Neon Plasma Katana, 1.78 m)
   - Fastest & flashiest fighter: 6.8 m/s base / 10.2 m/s Shift+WASD sprint!
   - LMB: 4-Hit Flashy Neon Combo (16 / 18 / 20 / 28, hit 4 spin-slash!)
   - E: Blink Thrust (24 dmg, fast cyan after-streak lunge)
   - 2x LMB / Q: Volt Cross-Cleave (54 dmg, +36 posture, snappy 0.40s startup)
   - Space: Cyber Dash (replaces Roll! 0.38s horizontal blink-slide, 0.28s i-frames, cyan afterimages!)
   - LMB+RMB / V: Cyber Shuriken Throw (3 regenerating charges, 20 dmg, +8 posture)
   ========================================================================== */
registerWeapon('nobody_plasma_katana', {
  id: 'nobody_plasma_katana',
  fighterId: 'nobody',
  modelType: 'nobody',
  number: 3,
  characterName: 'The Nobody',
  name: 'Dual Neon Plasma Blades',
  subtitle: 'Dual Cyan Edge · Cyber Dash · Q Stasis Circle-Slash',
  height: 1.78,
  runSpeed: 6.8,
  sprintSpeed: 10.2,
  radius: 0.45,
  parryWindows: [0.24, 0.17, 0.11],
  dualWield: true,
  isDash: true,
  hasFlurry: false,
  hasShuriken: true,
  qSpecial: {
    id: 'nobody_stasis',
    label: 'STASIS',
    name: 'Stasis Circle-Slash',
    cooldown: 16.0,
    damage: 22,
    hits: 6,
    posture: 44,
    freezeDuration: 2.1
  },
  shurikenMaxCharges: 3,
  shurikenRegenTime: 2.2,
  shurikenLockout: 0.35,
  shurikenDamage: 20,
  shurikenPosture: 8,
  shurikenSpeed: 28.0,
  hasThrust: true,
  heavyFootsteps: false,
  rollDuration: 0.38,
  rollSpeed: 13.6,
  rollCooldown: 0.10,

  moves: {
    slash1: {
      id: 'slash1',
      label: 'Neon Slash I',
      startup: 0.11,
      active: 0.09,
      recovery: 0.17,
      damage: 16,
      postureDamage: 9,
      range: 2.75,
      arcHalfAngle: 1.12,
      rootMotionSpeed: 6.4,
      rootMotionStart: 0.06,
      rootMotionEnd: 0.19,
      hitstop: 0.036,
      audio: 'plasma_slash',
      trailColor: 0x2beaff,
      chainInto: 'slash2',
      chainWindowStart: 0.10
    },

    slash2: {
      id: 'slash2',
      label: 'Neon Backhand II',
      startup: 0.10,
      active: 0.09,
      recovery: 0.18,
      damage: 18,
      postureDamage: 10,
      range: 2.8,
      arcHalfAngle: 1.14,
      rootMotionSpeed: 6.8,
      rootMotionStart: 0.06,
      rootMotionEnd: 0.19,
      hitstop: 0.038,
      audio: 'plasma_slash',
      trailColor: 0x52f2ff,
      chainInto: 'slash3',
      chainWindowStart: 0.10
    },

    slash3: {
      id: 'slash3',
      label: 'Glitch Rising III',
      startup: 0.11,
      active: 0.10,
      recovery: 0.19,
      damage: 20,
      postureDamage: 11,
      range: 2.85,
      arcHalfAngle: 1.16,
      rootMotionSpeed: 7.4,
      rootMotionStart: 0.06,
      rootMotionEnd: 0.20,
      hitstop: 0.042,
      audio: 'plasma_slash',
      trailColor: 0x7ef8ff,
      chainInto: 'slash4',
      chainWindowStart: 0.11
    },

    slash4: {
      id: 'slash4',
      label: 'Cyber Spin-Slash IV',
      startup: 0.14,
      active: 0.11,
      recovery: 0.24,
      comboResetPause: 0.15,
      damage: 28,
      postureDamage: 15,
      range: 3.10,
      arcHalfAngle: 1.85,
      rootMotionSpeed: 8.6,
      rootMotionStart: 0.08,
      rootMotionEnd: 0.24,
      hitstop: 0.056,
      audio: 'plasma_heavy',
      trailColor: 0xf2ffff,
      glitchSparks: true,
      chainInto: null,
      chainWindowStart: 0.24
    },

    // E: Blink Thrust (fast cyber-lunge pierce)
    thrust: {
      id: 'thrust',
      label: 'Blink Thrust',
      startup: 0.13,
      active: 0.11,
      recovery: 0.21,
      damage: 24,
      postureDamage: 15,
      range: 3.75,
      arcHalfAngle: 0.58,
      rootMotionSpeed: 12.4,
      rootMotionStart: 0.08,
      rootMotionEnd: 0.23,
      hitstop: 0.048,
      audio: 'plasma_thrust',
      trailColor: 0x2beaff,
      glitchSparks: true,
      chainInto: null,
      chainWindowStart: 0.22
    },

    // 2x LMB / Q: Volt Cross-Cleave (Heavy Attack)
    heavy: {
      id: 'heavy',
      label: 'Volt Cross-Cleave',
      startup: 0.40,
      active: 0.14,
      recovery: 0.34,
      damage: 54,
      postureDamage: 36,
      range: 3.30,
      arcHalfAngle: 0.92,
      rootMotionSpeed: 8.2,
      rootMotionStart: 0.30,
      rootMotionEnd: 0.52,
      hitstop: 0.068,
      audio: 'plasma_heavy',
      trailColor: 0x7ef8ff,
      spawnCrackDecal: true,
      cyanCrackRing: true,
      glitchSparks: true,
      chainInto: null,
      chainWindowStart: 0.50
    },

    // F -> LMB mid-air: Air Spin Slash
    air_slash: {
      id: 'air_slash',
      label: 'Air Spin Slash',
      startup: 0.09,
      active: 0.15,
      recovery: 0.19,
      damage: 24,
      postureDamage: 13,
      range: 3.0,
      arcHalfAngle: 1.40,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.048,
      audio: 'plasma_slash',
      trailColor: 0x4ef4ff,
      aerial: true,
      chainInto: null
    },

    // F -> 2x LMB / Q mid-air: Plunging Neon Slam
    plunge_heavy: {
      id: 'plunge_heavy',
      label: 'Plunging Neon Slam',
      startup: 0.10,
      active: 0.16,
      recovery: 0.34,
      damage: 52,
      postureDamage: 32,
      range: 3.35,
      arcHalfAngle: 1.45,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.070,
      audio: 'plasma_heavy',
      trailColor: 0x7ef8ff,
      spawnCrackDecal: true,
      cyanCrackRing: true,
      glitchSparks: true,
      aerial: true,
      plunge: true,
      chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #4 — "The Crow" (Fast Black-Cloaked Crow-Masked Halberdier, 1.80 m)
   - LMB: Instant Upside-Down Vertical Cleave (fires frame 0, ZERO hold!)
   - 2x LMB (<= 0.30s): Cancels Hit 1 recovery into 720 deg Double Horizontal Spin -> Plunge Slam!
   - Shift+LMB / Q: Heavy Halberd Cleave (58 dmg, +34 Posture; Mid-air Plunge 52 dmg)
   - E: Long Spear Thrust (30 dmg, 4.4 m reach)
   - V: Iron Chain-Hook Grapple Slam (8.5s CD, 2.0s refund on miss; full zip i-frames -> 88 dmg!)
   - Space: Fast Crow Swoop Roll (0.38s, 0.28s i-frames, scattering dark crow feathers!)
   ========================================================================== */
registerWeapon('crow_halberd', {
  id: 'crow_halberd',
  fighterId: 'crow',
  modelType: 'crow',
  number: 4,
  characterName: 'The Crow',
  name: 'Forged Crow Halberd',
  subtitle: 'Instant Cleave · 720° Spin-Plunge · V Chain-Hook',
  height: 1.80,
  runSpeed: 5.8,
  sprintSpeed: 8.7,
  radius: 0.46,
  parryWindows: [0.24, 0.17, 0.11],
  twoHanded: true,
  dualWield: false,
  isDash: false,
  isCrowRoll: true,
  hasFlurry: false,
  hasShuriken: false,
  hasChainHook: true,
  qSpecial: {
    id: 'crow_descent',
    label: 'DESCENT',
    name: "Raven's Descent",
    cooldown: 14.0,
    damage: 98,
    posture: 48
  },
  chainCooldown: CONFIG.BALANCE.crowChainCooldown,
  chainMissCooldown: CONFIG.BALANCE.crowChainMissCooldown,
  chainMaxRange: 12.5,
  chainDamage: 88,
  chainPosture: 46,
  instantLmbDoubleSpin: true,
  doubleSpinWindow: CONFIG.BALANCE.crowDoubleSpinWindow,
  hasThrust: true,
  heavyFootsteps: false,
  rollDuration: 0.38,
  rollSpeed: 9.8,
  rollCooldown: 0.11,

  moves: {
    // LMB: Instant Upside-Down Vertical Cleave (fires IMMEDIATELY on click 1!)
    slash1: {
      id: 'slash1',
      label: 'Upside-Down Vertical Cleave',
      startup: 0.14,
      active: 0.11,
      recovery: 0.22,
      damage: 26,
      postureDamage: 14,
      range: 3.80,
      arcHalfAngle: 0.92,
      rootMotionSpeed: 5.6,
      rootMotionStart: 0.08,
      rootMotionEnd: 0.24,
      hitstop: 0.048,
      audio: 'halberd_slash',
      trailColor: 0xdbe6f2,
      chainInto: 'double_spin_plunge',
      chainWindowStart: 0.06
    },

    // 2x LMB (<= 0.30s): 720 deg Double Horizontal Spin (2x28) -> Short Hop -> Downward Plunge Slam (48)
    double_spin_plunge: {
      id: 'double_spin_plunge',
      label: '720° Crow Spin → Plunge',
      isDoubleSpinPlunge: true,
      startup: 0.10,
      active: 0.88,
      recovery: 0.34,
      totalDuration: 1.32,
      hopStart: 0.54,
      hopEnd: 0.88,
      hopHeight: 1.42,
      trailColor: 0xe6effa,
      trailColorHit3: 0xffd28a,
      chainInto: null,
      hits: [
        {
          idx: 0,
          start: 0.10,
          end: 0.24,
          damage: 28,
          postureDamage: 12,
          range: 3.90,
          arcHalfAngle: Math.PI,
          rootSpeed: 5.4,
          hitstop: 0.042,
          audio: 'halberd_spin',
          spawnFeathers: true
        },
        {
          idx: 1,
          start: 0.32,
          end: 0.46,
          damage: 28,
          postureDamage: 12,
          range: 3.90,
          arcHalfAngle: Math.PI,
          rootSpeed: 5.8,
          hitstop: 0.046,
          audio: 'halberd_spin',
          spawnFeathers: true
        },
        {
          idx: 2,
          start: 0.84,
          end: 0.98,
          damage: 48,
          postureDamage: 26,
          range: 3.95,
          arcHalfAngle: 1.22,
          rootSpeed: 7.2,
          hitstop: 0.078,
          audio: 'halberd_slam',
          spawnCrackDecal: true,
          isPlungeFinish: true
        }
      ]
    },

    // Shift + LMB or Q: Heavy Halberd Cleave
    heavy: {
      id: 'heavy',
      label: 'Heavy Halberd Cleave',
      startup: 0.40,
      active: 0.15,
      recovery: 0.38,
      damage: 58,
      postureDamage: 34,
      range: 4.10,
      arcHalfAngle: 1.15,
      rootMotionSpeed: 6.4,
      rootMotionStart: 0.28,
      rootMotionEnd: 0.52,
      hitstop: 0.072,
      audio: 'halberd_heavy',
      trailColor: 0xffd592,
      spawnCrackDecal: true,
      chainInto: null,
      chainWindowStart: 0.52
    },

    // E: Long Spear Thrust (4.4 m polearm reach!)
    thrust: {
      id: 'thrust',
      label: 'Long Spear Thrust',
      startup: 0.15,
      active: 0.12,
      recovery: 0.24,
      damage: 30,
      postureDamage: 16,
      range: 4.40,
      arcHalfAngle: 0.52,
      rootMotionSpeed: 9.8,
      rootMotionStart: 0.09,
      rootMotionEnd: 0.26,
      hitstop: 0.052,
      audio: 'halberd_thrust',
      trailColor: 0xeaf4ff,
      chainInto: null,
      chainWindowStart: 0.24
    },

    // F -> LMB mid-air: Air Halberd Spin
    air_slash: {
      id: 'air_slash',
      label: 'Air Halberd Spin',
      startup: 0.09,
      active: 0.16,
      recovery: 0.20,
      damage: 24,
      postureDamage: 13,
      range: 3.70,
      arcHalfAngle: 1.65,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.046,
      audio: 'halberd_spin',
      trailColor: 0xe6effa,
      aerial: true,
      chainInto: null
    },

    // F -> Shift+LMB / Q mid-air: Plunging Halberd Slam
    plunge_heavy: {
      id: 'plunge_heavy',
      label: 'Plunging Halberd Slam',
      startup: 0.10,
      active: 0.18,
      recovery: 0.34,
      damage: 52,
      postureDamage: 32,
      range: 3.90,
      arcHalfAngle: 1.38,
      rootMotionSpeed: 0,
      rootMotionStart: 0,
      rootMotionEnd: 0,
      hitstop: 0.074,
      audio: 'halberd_slam',
      trailColor: 0xffd592,
      spawnCrackDecal: true,
      aerial: true,
      plunge: true,
      chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #5 — Playable Boss: "Kuroda, The Horned Gale" (Storm Ōdachi)
   - LMB: 3-Hit Crescent Ōdachi Chain (28 / 30 / 36)
   - 2x LMB / Q: Stormbreaker Overhead Slam (68 dmg, +40 Posture, lightning!)
   - E: Gale Piercing Thrust (34 dmg, 4.4 m reach)
   - V: Lightning Iai Draw (7.5s CD, crouched sheath glint -> i-frame lightning dash 84 dmg!)
   ========================================================================== */
registerWeapon('kuroda_odachi', {
  id: 'kuroda_odachi',
  fighterId: 'kuroda',
  modelType: 'kuroda',
  isPlayableBoss: true,
  playableScale: 0.78,
  number: 5,
  characterName: 'Kuroda',
  name: 'Storm Ōdachi (2H)',
  subtitle: '2H Ōdachi · Extended Dash · Q Triple Lightning Iai',
  height: 1.92,
  runSpeed: 5.9,
  sprintSpeed: 8.9,
  radius: 0.50,
  parryWindows: [0.24, 0.17, 0.11],
  twoHanded: true,
  isSamuraiDash: true,
  hasBossSpecial: true,
  bossSpecialId: 'kuroda_iai',
  bossSpecialLabel: 'IAI',
  bossSpecialCooldown: 7.5,
  bossSpecialDamage: 84,
  bossSpecialPosture: 44,
  qSpecial: {
    id: 'kuroda_triple_iai',
    label: '3× IAI',
    name: 'Multiple Lightning Iai Draw',
    cooldown: 14.0,
    damage: 42,
    hits: 3,
    posture: 52
  },
  hasThrust: true,
  heavyFootsteps: true,
  rollDuration: 0.40,
  rollSpeed: 12.2,
  rollCooldown: 0.11,

  moves: {
    slash1: {
      id: 'slash1', label: 'Crescent Cut',
      startup: 0.19, active: 0.13, recovery: 0.25,
      damage: 28, postureDamage: 15, range: 3.65, arcHalfAngle: 1.24,
      rootMotionSpeed: 5.4, rootMotionStart: 0.11, rootMotionEnd: 0.30,
      hitstop: 0.054, audio: 'heavy', trailColor: 0xffe494,
      chainInto: 'slash2', chainWindowStart: 0.16
    },
    slash2: {
      id: 'slash2', label: 'Reverse Iron Sweep',
      startup: 0.18, active: 0.13, recovery: 0.25,
      damage: 30, postureDamage: 16, range: 3.70, arcHalfAngle: 1.26,
      rootMotionSpeed: 5.8, rootMotionStart: 0.10, rootMotionEnd: 0.29,
      hitstop: 0.056, audio: 'heavy', trailColor: 0xfff0b2,
      chainInto: 'slash3', chainWindowStart: 0.16
    },
    slash3: {
      id: 'slash3', label: 'Rising Gale Cleave',
      startup: 0.22, active: 0.14, recovery: 0.30, comboResetPause: 0.16,
      damage: 36, postureDamage: 20, range: 3.90, arcHalfAngle: 1.18,
      rootMotionSpeed: 6.8, rootMotionStart: 0.12, rootMotionEnd: 0.34,
      hitstop: 0.066, audio: 'heavy', trailColor: 0xffd268,
      chainInto: null, chainWindowStart: 0.26
    },
    thrust: {
      id: 'thrust', label: 'Gale Piercing Thrust',
      startup: 0.20, active: 0.13, recovery: 0.28,
      damage: 34, postureDamage: 18, range: 4.45, arcHalfAngle: 0.56,
      rootMotionSpeed: 10.6, rootMotionStart: 0.12, rootMotionEnd: 0.31,
      hitstop: 0.058, audio: 'thrust', trailColor: 0xffe89e,
      chainInto: null, chainWindowStart: 0.24
    },
    heavy: {
      id: 'heavy', label: 'Stormbreaker Slam',
      startup: 0.48, active: 0.16, recovery: 0.44,
      damage: 68, postureDamage: 40, range: 4.10, arcHalfAngle: 0.96,
      rootMotionSpeed: 6.2, rootMotionStart: 0.34, rootMotionEnd: 0.60,
      hitstop: 0.088, audio: 'heavy', trailColor: 0xffe066,
      spawnCrackDecal: true, lightningImpact: true,
      chainInto: null, chainWindowStart: 0.62
    },
    air_slash: {
      id: 'air_slash', label: 'Air Gale Cut',
      startup: 0.11, active: 0.16, recovery: 0.22,
      damage: 28, postureDamage: 15, range: 3.60, arcHalfAngle: 1.38,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.054, audio: 'heavy', trailColor: 0xffe494, aerial: true, chainInto: null
    },
    plunge_heavy: {
      id: 'plunge_heavy', label: 'Skyfall Ōdachi Slam',
      startup: 0.12, active: 0.18, recovery: 0.38,
      damage: 64, postureDamage: 36, range: 3.90, arcHalfAngle: 1.40,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.084, audio: 'heavy', trailColor: 0xffe066,
      spawnCrackDecal: true, lightningImpact: true, aerial: true, plunge: true, chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #6 — Playable Boss: "White Snake" (Abyssal Great Scythe)
   - LMB: 3-Hit Serpentine Scythe Chain (26 / 28 / 38, huge 4.2 m reap!)
   - 2x LMB / Q: 720° Rolling Tempest Slam (74 dmg, +42 Posture)
   - E: Coiled Serpent Glide (32 dmg, swift ash lunge)
   - V: Abyssal Line Cleave (8.0s CD, fires 18 m jet-black void slash rail, 80 dmg!)
   - Space: Serpent Smoke-Step Glide (0.40s, pale ash trail + i-frames)
   ========================================================================== */
registerWeapon('white_snake_scythe', {
  id: 'white_snake_scythe',
  fighterId: 'white_snake',
  modelType: 'white_snake',
  isPlayableBoss: true,
  playableScale: 0.84,
  number: 6,
  characterName: 'White Snake',
  name: 'Abyssal Great Scythe (2H)',
  subtitle: '2H Scythe · V Abyssal Line Trace · Q Serpent Grid',
  height: 1.97,
  runSpeed: 6.1,
  sprintSpeed: 9.2,
  radius: 0.50,
  parryWindows: [0.24, 0.17, 0.11],
  twoHanded: true,
  isSmokeGlide: true,
  hasBossSpecial: true,
  bossSpecialId: 'ws_abyssal_trace',
  bossSpecialLabel: 'TRACE',
  bossSpecialCooldown: 7.5,
  bossSpecialDamage: 72,
  bossSpecialPosture: 34,
  qSpecial: {
    id: 'ws_grid',
    label: 'GRID',
    name: 'Grid of the Pale Serpent',
    cooldown: 15.0,
    damage: 112,
    posture: 50
  },
  hasThrust: true,
  heavyFootsteps: false,
  rollDuration: 0.40,
  rollSpeed: 10.6,
  rollCooldown: 0.12,

  moves: {
    slash1: {
      id: 'slash1', label: 'Wide Horizontal Reap',
      startup: 0.18, active: 0.13, recovery: 0.24,
      damage: 26, postureDamage: 14, range: 4.55, arcHalfAngle: 1.38,
      rootMotionSpeed: 5.4, rootMotionStart: 0.10, rootMotionEnd: 0.28,
      hitstop: 0.052, audio: 'scythe', trailColor: 0xe6e0f5,
      chainInto: 'slash2', chainWindowStart: 0.15
    },
    slash2: {
      id: 'slash2', label: 'Vertical Overhead Chop',
      startup: 0.20, active: 0.13, recovery: 0.24,
      damage: 30, postureDamage: 16, range: 4.65, arcHalfAngle: 0.92,
      rootMotionSpeed: 5.8, rootMotionStart: 0.11, rootMotionEnd: 0.30,
      hitstop: 0.058, audio: 'scythe_heavy', trailColor: 0xf4f0ff,
      verticalChop: true,
      chainInto: 'slash3', chainWindowStart: 0.16
    },
    slash3: {
      id: 'slash3', label: 'Sweeping Return Cut',
      startup: 0.20, active: 0.15, recovery: 0.28, comboResetPause: 0.16,
      damage: 36, postureDamage: 20, range: 4.70, arcHalfAngle: 1.42,
      rootMotionSpeed: 6.4, rootMotionStart: 0.12, rootMotionEnd: 0.34,
      hitstop: 0.066, audio: 'scythe_heavy', trailColor: 0xd8c8ff,
      chainInto: null, chainWindowStart: 0.26
    },
    thrust: {
      id: 'thrust', label: 'Coiled Serpent Glide',
      startup: 0.17, active: 0.13, recovery: 0.26,
      damage: 32, postureDamage: 16, range: 4.75, arcHalfAngle: 0.92,
      rootMotionSpeed: 11.4, rootMotionStart: 0.09, rootMotionEnd: 0.28,
      hitstop: 0.056, audio: 'scythe', trailColor: 0xe2d8ff,
      chainInto: null, chainWindowStart: 0.24
    },
    heavy: {
      id: 'heavy', label: 'Pale Guillotine Cleave',
      startup: 0.46, active: 0.16, recovery: 0.42,
      damage: 74, postureDamage: 42, range: 4.80, arcHalfAngle: 1.15,
      rootMotionSpeed: 6.8, rootMotionStart: 0.30, rootMotionEnd: 0.58,
      hitstop: 0.086, audio: 'scythe_heavy', trailColor: 0xf0e8ff,
      spawnCrackDecal: true,
      chainInto: null, chainWindowStart: 0.62
    },
    air_slash: {
      id: 'air_slash', label: 'Air Crescent Reap',
      startup: 0.10, active: 0.16, recovery: 0.22,
      damage: 28, postureDamage: 14, range: 3.95, arcHalfAngle: 1.50,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.052, audio: 'scythe', trailColor: 0xb884ff, aerial: true, chainInto: null
    },
    plunge_heavy: {
      id: 'plunge_heavy', label: 'Plunging Void Reap',
      startup: 0.12, active: 0.18, recovery: 0.36,
      damage: 66, postureDamage: 36, range: 4.10, arcHalfAngle: 1.42,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.084, audio: 'scythe_heavy', trailColor: 0x8f52ff,
      spawnCrackDecal: true, aerial: true, plunge: true, chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #7 — Playable Boss: "Vardar" (Crimson Plasma Lord)
   - LMB: 3-Hit Crimson Plasma Sweep Chain (26 / 28 / 34)
   - 2x LMB / Q: Colossal Crimson Cleave (66 dmg, +38 Posture)
   - E: Crouched Advance Thrust (34 dmg, fast plasma lunge)
   - V: Dark Force Aura Burst (8.5s CD, r = 6.2 m radial blast, 82 dmg + i-frames!)
   - Space: Dark Blink-Dash (0.38s, crimson afterimages + i-frames)
   ========================================================================== */
registerWeapon('vardar_plasma', {
  id: 'vardar_plasma',
  fighterId: 'vardar',
  modelType: 'vardar',
  isPlayableBoss: true,
  playableScale: 0.80,
  number: 7,
  characterName: 'Vardar',
  name: 'Dual Crimson Plasma Blades',
  subtitle: 'Dual Red Plasma · V Force Burst · Q Orbiting Throw',
  height: 1.96,
  runSpeed: 6.0,
  sprintSpeed: 9.0,
  radius: 0.50,
  parryWindows: [0.24, 0.17, 0.11],
  dualWield: true,
  isDash: true,
  dashColor: 0xff2846,
  hasBossSpecial: true,
  bossSpecialId: 'vardar_aura_burst',
  bossSpecialLabel: 'BURST',
  bossSpecialCooldown: 8.5,
  bossSpecialDamage: 82,
  bossSpecialPosture: 44,
  qSpecial: {
    id: 'vardar_orbit_throw',
    label: 'ORBIT',
    name: 'Orbiting Plasma Blade Throw',
    cooldown: 12.0,
    damage: 20,
    hits: 6,
    posture: 42
  },
  hasThrust: true,
  heavyFootsteps: true,
  rollDuration: 0.38,
  rollSpeed: 12.8,
  rollCooldown: 0.11,

  moves: {
    slash1: {
      id: 'slash1', label: 'Crimson Sweep I',
      startup: 0.17, active: 0.13, recovery: 0.23,
      damage: 26, postureDamage: 14, range: 3.85, arcHalfAngle: 1.30,
      rootMotionSpeed: 5.8, rootMotionStart: 0.09, rootMotionEnd: 0.28,
      hitstop: 0.052, audio: 'vardar_plasma', trailColor: 0xff2846,
      chainInto: 'slash2', chainWindowStart: 0.14
    },
    slash2: {
      id: 'slash2', label: 'Crimson Return II',
      startup: 0.17, active: 0.13, recovery: 0.23,
      damage: 28, postureDamage: 15, range: 3.90, arcHalfAngle: 1.30,
      rootMotionSpeed: 6.2, rootMotionStart: 0.09, rootMotionEnd: 0.28,
      hitstop: 0.054, audio: 'vardar_plasma', trailColor: 0xff4662,
      chainInto: 'slash3', chainWindowStart: 0.14
    },
    slash3: {
      id: 'slash3', label: 'Plasma Cross-Cut III',
      startup: 0.20, active: 0.14, recovery: 0.28, comboResetPause: 0.15,
      damage: 34, postureDamage: 19, range: 4.05, arcHalfAngle: 1.36,
      rootMotionSpeed: 7.0, rootMotionStart: 0.11, rootMotionEnd: 0.32,
      hitstop: 0.064, audio: 'vardar_plasma_heavy', trailColor: 0xff6b7c,
      chainInto: null, chainWindowStart: 0.24
    },
    thrust: {
      id: 'thrust', label: 'Advance Plasma Thrust',
      startup: 0.17, active: 0.13, recovery: 0.26,
      damage: 34, postureDamage: 18, range: 4.55, arcHalfAngle: 0.58,
      rootMotionSpeed: 12.2, rootMotionStart: 0.10, rootMotionEnd: 0.29,
      hitstop: 0.058, audio: 'vardar_plasma', trailColor: 0xff2846,
      chainInto: null, chainWindowStart: 0.24
    },
    heavy: {
      id: 'heavy', label: 'Colossal Crimson Cleave',
      startup: 0.45, active: 0.16, recovery: 0.42,
      damage: 66, postureDamage: 38, range: 4.20, arcHalfAngle: 1.05,
      rootMotionSpeed: 6.8, rootMotionStart: 0.32, rootMotionEnd: 0.58,
      hitstop: 0.084, audio: 'vardar_plasma_heavy', trailColor: 0xff3b52,
      spawnCrackDecal: true,
      chainInto: null, chainWindowStart: 0.60
    },
    air_slash: {
      id: 'air_slash', label: 'Air Plasma Arc',
      startup: 0.10, active: 0.16, recovery: 0.21,
      damage: 26, postureDamage: 14, range: 3.70, arcHalfAngle: 1.45,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.052, audio: 'vardar_plasma', trailColor: 0xff2846, aerial: true, chainInto: null
    },
    plunge_heavy: {
      id: 'plunge_heavy', label: 'Crimson Plunge Slam',
      startup: 0.11, active: 0.18, recovery: 0.36,
      damage: 62, postureDamage: 36, range: 4.00, arcHalfAngle: 1.42,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.082, audio: 'vardar_plasma_heavy', trailColor: 0xff3b52,
      spawnCrackDecal: true, aerial: true, plunge: true, chainInto: null
    }
  }
});

/* ==========================================================================
   Fighter #8 — Playable Boss: "The Sun King" (Blazing Fire Greatsword)
   - LMB: 3-Hit Gwyn Blazing Greatsword Chain (28 / 30 / 38)
   - 2x LMB / Q: Sunfall Leap Slam (72 dmg, +42 Posture, charred flare ring!)
   - E: Blazing Sprint Slash (34 dmg, fast physical forward cleave!)
   - V: Blade of Dawn Volley (8.0s CD, conjures 4 homing fire swords -> 4x24 = 96 dmg!)
   ========================================================================== */
registerWeapon('sun_king_greatsword', {
  id: 'sun_king_greatsword',
  fighterId: 'sun_king',
  modelType: 'sun_king',
  isPlayableBoss: true,
  playableScale: 0.72,
  number: 8,
  characterName: 'The Sun King',
  name: 'Blazing Solar Greatsword (2H)',
  subtitle: '2H Fire Greatsword · V Light Arrows · Q Three Burning Suns',
  height: 2.05,
  runSpeed: 6.1,
  sprintSpeed: 9.3,
  radius: 0.52,
  parryWindows: [0.24, 0.17, 0.11],
  twoHanded: true,
  hasBossSpecial: true,
  bossSpecialId: 'sun_king_light_arrows',
  bossSpecialLabel: 'ARROWS',
  bossSpecialCooldown: 6.5,
  bossSpecialDamage: 26,
  bossSpecialPosture: 10,
  lightArrowCount: 5,
  plungeFireLine: true,
  plungeFireLineDamage: 76,
  plungeFireLinePosture: 38,
  qSpecial: {
    id: 'sun_king_three_suns',
    label: '3 SUNS',
    name: 'Three Burning Suns',
    cooldown: 16.0,
    requiresStagger: true,
    damageMult: 2.0
  },
  hasThrust: true,
  heavyFootsteps: true,
  rollDuration: 0.42,
  rollSpeed: 9.2,
  rollCooldown: 0.12,

  moves: {
    slash1: {
      id: 'slash1', label: 'Solar Sweep I',
      startup: 0.18, active: 0.13, recovery: 0.24,
      damage: 28, postureDamage: 15, range: 3.90, arcHalfAngle: 1.28,
      rootMotionSpeed: 6.0, rootMotionStart: 0.10, rootMotionEnd: 0.29,
      hitstop: 0.054, audio: 'sun_slash', trailColor: 0xffa834,
      chainInto: 'slash2', chainWindowStart: 0.15
    },
    slash2: {
      id: 'slash2', label: 'Cinder Return II',
      startup: 0.18, active: 0.13, recovery: 0.24,
      damage: 30, postureDamage: 16, range: 3.95, arcHalfAngle: 1.28,
      rootMotionSpeed: 6.4, rootMotionStart: 0.10, rootMotionEnd: 0.29,
      hitstop: 0.056, audio: 'sun_slash', trailColor: 0xffc44e,
      chainInto: 'slash3', chainWindowStart: 0.15
    },
    slash3: {
      id: 'slash3', label: 'Monarch Cinder Slam III',
      startup: 0.22, active: 0.15, recovery: 0.30, comboResetPause: 0.16,
      damage: 38, postureDamage: 22, range: 4.10, arcHalfAngle: 1.15,
      rootMotionSpeed: 7.0, rootMotionStart: 0.12, rootMotionEnd: 0.34,
      hitstop: 0.068, audio: 'sun_heavy', trailColor: 0xffe084,
      spawnCrackDecal: true,
      chainInto: null, chainWindowStart: 0.26
    },
    thrust: {
      id: 'thrust', label: 'Blazing Sprint Slash',
      startup: 0.18, active: 0.14, recovery: 0.26,
      damage: 34, postureDamage: 18, range: 4.40, arcHalfAngle: 1.10,
      rootMotionSpeed: 12.0, rootMotionStart: 0.09, rootMotionEnd: 0.30,
      hitstop: 0.058, audio: 'sun_slash', trailColor: 0xffb842,
      chainInto: null, chainWindowStart: 0.24
    },
    heavy: {
      id: 'heavy', label: 'Sunfall Leap Slam',
      startup: 0.46, active: 0.18, recovery: 0.44,
      damage: 72, postureDamage: 42, range: 4.25, arcHalfAngle: 1.22,
      rootMotionSpeed: 7.8, rootMotionStart: 0.16, rootMotionEnd: 0.56,
      hitstop: 0.088, audio: 'sun_heavy', trailColor: 0xffe07a,
      spawnCrackDecal: true, hopHeavy: true,
      chainInto: null, chainWindowStart: 0.62
    },
    air_slash: {
      id: 'air_slash', label: 'Air Solar Arc',
      startup: 0.10, active: 0.16, recovery: 0.21,
      damage: 28, postureDamage: 15, range: 3.75, arcHalfAngle: 1.42,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.054, audio: 'sun_slash', trailColor: 0xffa834, aerial: true, chainInto: null
    },
    plunge_heavy: {
      id: 'plunge_heavy', label: 'Plunging Solar Flare',
      startup: 0.12, active: 0.18, recovery: 0.36,
      damage: 66, postureDamage: 38, range: 4.05, arcHalfAngle: 1.44,
      rootMotionSpeed: 0, rootMotionStart: 0, rootMotionEnd: 0,
      hitstop: 0.084, audio: 'sun_heavy', trailColor: 0xffe07a,
      spawnCrackDecal: true, aerial: true, plunge: true, chainInto: null
    }
  }
});
