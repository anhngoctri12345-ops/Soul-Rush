/* ==========================================================================
   Soul Rush 3D — Global Configuration, GFX Presets & Unified Combat Tuning
   All primary balance levers (bossMaxHp, guardChipDamageMultiplier,
   parryWindows, bossTempoMultiplier, playerPosture, aiAggression) are grouped
   cleanly at the top in CONFIG.BALANCE.
   ========================================================================== */

const BALANCE = {
  // --- Boss HP, Phase-Scaled Posture & Readable Tempo ---
  bossMaxHp: 1100,
  whiteSnakeMaxHp: 940,                            // Single source of truth for White Snake HP (P1: 940->470, P2: 470->0)
  whiteSnakePhase2Ratio: 0.50,                     // Phase II ("The Pale Serpent") triggers <= 470 HP (ZERO HP refill!)
  whiteSnakePostureByPhase: { 1: 130, 2: 165 },    // P1: 130 Posture -> P2: 165 Posture (resets to 0 on P2)
  vardarMaxHp: 1050,                               // Single source of truth for Vardar HP (P1: 1050->525, P2: 525->0)
  vardarPhase2Ratio: 0.50,                         // Phase II ("SENTINEL OVERRIDE") triggers <= 525 HP (ZERO HP refill!)
  vardarPostureByPhase: { 1: 135, 2: 160 },        // P1: 135 Posture -> P2: 160 Posture (resets to 0 on P2)
  vardarP1Tempo: 1.10,                             // Escalated brisk Phase I tempo (+16%)
  vardarP2Tempo: 1.18,                             // Escalated relentless Phase II Sentinel tempo (+13%)
  vardarP1DashWindup: 0.48,                        // Crisp crouched dash wind-up (locks at t - 0.20s!)
  vardarP2DashWindup: 0.44,                        // Sentinel crouched dash wind-up (locks at t - 0.18s!)
  vardarDeathblowDamage: 155,                      // 50 + 105 balanced execution damage on Vardar
  sunKingMaxHp: 1280,                              // Single source of truth for The Sun King (Frenzy <= 640 HP, ZERO refill!)
  sunKingFrenzyRatio: 0.50,                        // Seamless Solar Frenzy at <= 50% HP (no cutscene, no HP gain)
  sunKingPosture: 155,                             // Posture Max (decay 9/s after 3.0s idle)
  sunKingTempo: 1.24,                              // Fast, relentless Gwyn-inspired pace (NO teleporting!)
  sunKingFrenzyTempo: 1.32,                        // Escalated Solar Frenzy pace <= 50% HP
  sunKingDeathblowDamage: 170,                     // 55 + 115 balanced execution damage on The Sun King
  crowChainCooldown: 8.5,                          // V Iron Chain-Hook Grapple Slam cooldown on hit
  crowChainMissCooldown: 2.0,                      // Forgiving 2.0s refund if chain misses
  crowDoubleSpinWindow: 0.30,                      // 2x LMB cancel window into 720 deg Double Spin -> Plunge
  bossPhaseRatios: { phase2: 0.65, phase3: 0.30 }, // P1: 1100->715, P2: 715->330, P3: <=330
  bossPostureByPhase: { 1: 140, 2: 170, 3: 200 },  // resets cleanly on Phase II & Phase III
  bossPostureDecayDelay: 3.0,
  bossPostureDecayRate: 10.0,
  bossTempoMultiplier: 1.14,                       // Kuroda escalated baseline tempo
  whiteSnakeTempoMultiplier: 0.96,                 // White Snake Phase 1 escalated 0.96x pacing
  whiteSnakeP1Tempo: 0.96,
  whiteSnakeP2Tempo: 1.30,                         // White Snake Phase 2 relentless 1.30x pacing!
  bossTempoByPhase: { 1: 1.14, 2: 1.18, 3: 1.24 },
  bossIdleRangeByPhase: {
    1: [0.32, 0.56],
    2: [0.26, 0.48],
    3: [0.20, 0.40]
  },
  bossPunishRecoveryScale: 0.82, // ~18% tighter recovery windows while preserving clear punish openings
  bossWindupDmgMult: 0.55,       // 45% damage resistance during major AOE / Iai wind-ups
  deathblowDamage: 160,          // capped critical execution damage (50 + 110)

  // --- Scarred Vanguard Special Flurry (LMB + RMB chord or E) & Double-Click Heavy ---
  flurryDamageMultiplier: 1.5,
  flurryCooldown: 10.0,
  chordWindow: 0.09,
  doubleClickWindow: 0.28,           // Double Left-Click (<= 0.28s) triggers Heavy Attack / Plunge!

  // --- Zero-Chip Block & Forgiving Sekiro Parry Windows ---
  guardChipDamageMultiplier: 0.0,    // ZERO HP loss (zero blood loss) on blocked/failed parries!
  parryWindows: [0.24, 0.17, 0.11],  // Tap 1 (0.24s) -> Tap 2 (0.17s) -> Tap 3+ (0.11s)
  parrySpamResetWindow: 0.65,        // resets cleanly to 0.24s after 0.65s idle or on Deflect
  parryWhiffLockout: 0.24,           // shortened missed-parry recovery lockout

  // --- Swept Sub-Stepped Boss Hitbox Constants (Honest Reach + Zero Point-Blank Whiffs!) ---
  playerHitRadius: 0.44,             // realistic player hurt capsule radius (y = [0.10, 1.85])
  playerHurtMinY: 0.10,
  playerHurtMaxY: 1.85,
  bossBladePadding: 0.12,            // max extra blade forgiveness padding (<= 0.12 m past visual tip)
  pointBlankFallbackDist: 1.20,      // bounded close-range chest fallback for narrow thrusts/angled slashes

  // --- Player Posture Bar (Max 100 — Strictly Posture Penalty on Blocks) ---
  playerPosture: {
    max: 100,
    deflectGain: 6,           // Perfect Deflect adds only +6 Posture...
    deflectCap: 99,           // ...and CAN NEVER break your posture (caps at 99/100)!
    guardChipPct: 0.0,        // 0% HP damage on any blockable/parryable strike!
    guardPostureLight: 20,    // +20..+34 Posture strictly scaled by attack weight
    guardPostureMedium: 26,
    guardPostureHeavy: 34,
    hitPostureLight: 16,
    hitPostureMedium: 22,
    hitPostureHeavy: 28,
    decayDelay: 2.2,
    neutralDecayRate: 16.0,   // idle recovery after 2.2s
    guardDecayRate: 30.0,     // faster Sekiro recovery while calmly holding Guard
    breakDuration: 1.10,      // kneeling vulnerable stagger on 100/100 break
    breakPunishMult: 1.35     // Kuroda punish strike multiplier during posture break
  },

  // --- Live Adaptive Habit Weights (Steers Move/Feint Choice, NEVER Speed!) ---
  aiAggression: {
    hugDist: 3.0,
    hugWindow: 5.0,
    hugThreshold: 2.0,
    hugWeightMult: 2.5,
    parrySpamWindow: 4.0,
    parrySpamThreshold: 3,
    parryAdaptMult: 2.4,
    gourdReactionDelay: 0.30,
    backAngleDeg: 105,
    preferredSideBias: 0.24
  }
};

export const CONFIG = {
  BALANCE,
  // Explicit gripMode contract enforced across BOTH Playable & Boss rigs (all 16 configurations!)
  GRIP_MODES: {
    shinobi: '1h',
    vanguard: '1h',
    kuroda: '2h',
    white_snake: '2h',
    sun_king: '2h',
    crow: '2h',
    nobody: 'dual',
    vardar: 'dual'
  },
  FIXED_DT: 1 / 60,
  MAX_ACCUM: 0.05,
  INPUT_BUFFER_TIME: 0.18,

  GFX_PRESETS: {
    HIGH: {
      name: 'HIGH',
      maxDpr: 1.5,
      shadowMapSize: 2048,
      shadowRadius: 2.4,
      anisotropy: 4,
      bloom: true,
      bloomThreshold: 1.05,
      bloomStrength: 0.28,
      bloomRadius: 0.35,
      leaves: 140,
      ashFlakes: 120,
      rainDrops: 160,
      sunMotes: 130,
      embers: 48,
      vfxScale: 1.0
    },
    LOW: {
      name: 'LOW',
      maxDpr: 1.0,
      shadowMapSize: 512,
      shadowRadius: 1.0,
      anisotropy: 1,
      bloom: false,
      bloomThreshold: 0.88,
      bloomStrength: 0.0,
      bloomRadius: 0.35,
      leaves: 50,
      ashFlakes: 45,
      rainDrops: 55,
      sunMotes: 55,
      embers: 16,
      vfxScale: 0.45
    }
  },

  ARENA_THEMES: {
    temple: {
      id: 'temple',
      name: 'Buddhist Maple Courtyard',
      radius: 11.5,
      walkRadius: 10.9,
      fogColor: 0x9aa4ae,
      fogStormColor: 0x727d8a,
      fogDensity: 0.029,
      skyTop: 0x788492
    },
    sanctuary: {
      id: 'sanctuary',
      name: 'Gothic Cathedral Forecourt',
      radius: 14.0,
      walkRadius: 13.3,
      fogColor: 0x1b212c,
      fogStormColor: 0x141923,
      fogDensity: 0.023,
      skyTop: 0x0b0f17
    },
    rooftop: {
      id: 'rooftop',
      name: 'Neon Skyline Rooftop',
      radius: 13.5,
      walkRadius: 12.85,
      fogColor: 0x161c36,
      fogStormColor: 0x221438,
      fogDensity: 0.017,
      skyTop: 0x080b18
    },
    sun_realm: {
      id: 'sun_realm',
      name: "The Sun's Realm",
      radius: 14.5,
      walkRadius: 13.7,
      fogColor: 0xe6b84c,
      fogStormColor: 0xd99e32,
      fogDensity: 0.014,
      skyTop: 0xffe04e,
      bloomOverride: {
        threshold: 0.92,
        strength: 0.22,
        radius: 0.30,
        exposure: 0.96
      }
    }
  },

  // Circular arena geometry (activeRadius/activeWalkRadius updated by arena.setTheme)
  ARENA: {
    radius: 11.5,
    walkRadius: 10.9,
    activeRadius: 14.0,
    activeWalkRadius: 13.3,
    balustradeRadius: 11.75,
    panoramaRadius: 30,
    panoramaHeight: 24,
    fogColor: 0x9aa4ae,
    fogStormColor: 0x727d8a,
    fogDensity: 0.029,
    playerSpawn: { x: 0, z: 4.8 },
    bossSpawn: { x: 0, z: -4.6 }
  },

  // Third-person Lock-On & Free-Orbit Camera (preserved untouched)
  CAMERA: {
    fov: 48,
    near: 0.15,
    far: 130,
    distance: 5.5,
    height: 2.2,
    shoulderRight: 0.86,
    freeDistance: 5.2,
    freeHeight: 2.05,
    iaiPullback: 1.8,
    deathblowDist: 3.35,
    deathblowHeight: 1.68,
    minHeight: 0.85,
    maxRadius: 11.15,
    followLerp: 8.8,
    lookLerp: 11.5
  },

  // Player #1 (Shadow Shinobi, 1.74 m) — Preserved Jump Physics, NO Stamina Bar
  PLAYER: {
    height: 1.74,
    hurtHeight: 1.65,
    maxHp: 160,
    maxGourds: 4,
    gourdHealPct: 0.45, // +72 HP
    gourdDuration: 0.95,
    gourdHealAt: 0.55,
    gourdWalkSpeed: 2.25,
    runSpeed: 6.3,          // brisker base movement speed
    sprintSpeed: 9.4,       // Shift + WASD fast sprint!
    guardWalkSpeed: 2.65,
    accel: 42.0,
    brakeFriction: 32.0,
    radius: 0.46,
    hitstunDuration: 0.25,
    guardBreakDuration: 0.55,
    hurtInvuln: 0.14,
    jump: {
      vel: 8.4,
      gravity: 24.0,
      coyoteTime: 0.08,
      bufferTime: 0.15,
      airControl: 0.35,
      takeoffSquash: 0.06,
      landAbsorb: 0.08
    },
    roll: {
      duration: 0.46,
      iframeStart: 0.0,
      iframeEnd: 0.28,
      cooldown: 0.14,
      speed: 8.4
    },
    guard: {
      deflectWindow: BALANCE.parryWindows[0],
      deflectWindows: BALANCE.parryWindows,
      spamResetWindow: BALANCE.parrySpamResetWindow,
      whiffLockout: BALANCE.parryWhiffLockout,
      chipMultiplier: BALANCE.guardChipDamageMultiplier, // 0.0 = ZERO blood loss on block!
      mitigation: 1.0 - BALANCE.guardChipDamageMultiplier,
      deflectCancelWindow: 0.28,
      guardSlideSpeed: 4.8,
      deflectSlideSpeed: 2.6
    },
    posture: BALANCE.playerPosture,
    deathblow: {
      triggerDist: 3.15,
      duration: 1.05,
      hit1Time: 0.28,
      hit2Time: 0.68,
      damage1: 50,
      damage2: 110 // total 160 balanced execution damage
    }
  },

  // Boss #1 ("The Horned Gale, Kuroda", 2.45 m) — 1100 HP, 1.00x Deceptive Moveset
  KURODA: {
    height: 2.45,
    maxHp: BALANCE.bossMaxHp,
    maxPosture: BALANCE.bossPostureByPhase[1],
    postureByPhase: BALANCE.bossPostureByPhase,
    phase2Ratio: BALANCE.bossPhaseRatios.phase2, // <= 65% HP (715): Storm Unsheathed
    phase3Ratio: BALANCE.bossPhaseRatios.phase3, // <= 30% HP (330): Eclipse of the Horned Gale
    postureDecayDelay: BALANCE.bossPostureDecayDelay,
    postureDecayRate: BALANCE.bossPostureDecayRate,
    tempoMultiplier: BALANCE.bossTempoMultiplier,
    tempoByPhase: BALANCE.bossTempoByPhase,
    idleRangeByPhase: BALANCE.bossIdleRangeByPhase,
    punishRecoveryScale: BALANCE.bossPunishRecoveryScale,
    windupDmgMult: BALANCE.bossWindupDmgMult,
    staggerDuration: 2.9,
    radius: 0.72,
    walkSpeed: 3.1,
    strafeSpeed: 2.35,
    p2StrafeSpeed: 2.55,
    damage: {
      crescentHit: 22,
      overheadSlam: 36,
      delayedOverheadSlam: 40,
      overheadWave: 18,
      lowAnkleSweep: 22,
      crossCutHit: 22,
      crossCutEcho: 20,
      miniIaiCheck: 20,
      galeThrust: 32,
      feintCut: 18,
      backhopSweep: 14,
      turningSweep: 24,
      turningWave: 18,
      iaiSlash: 42,
      iaiWave: 24,
      phase2Burst: 18,
      phase3Burst: 20,
      tempestSlam: 32,
      tempestWave: 22,
      vacuumFissure: 20,
      // Roll-Only Unparryable/Unblockable/Unjumpable AOEs
      stormbreakerP12: 44,
      stormbreakerP3: 52,
      novaInner: 40,
      novaOuter: 46,
      eclipseCataclysm: 60,
      // Parabolic Boss Jumping Attacks
      leapingCleave: 34,
      leapingRipple: 20,
      skyfallSlam: 38,
      skyfallRipple: 20
    },
    postureOnDeflect: {
      light: 16,
      medium: 18,
      heavy: 24,
      galeThrust: 28,
      iaiSlash: 28,
      wave: 12
    }
  },

  // Weighted impact hitstop durations (seconds)
  HITSTOP: {
    light: 0.045,
    heavy: 0.068,
    deflect: 0.10, // crisp 0.10s Sekiro deflect hitstop!
    deathblow: 0.11,
    iaiClash: 0.11,
    guardBreak: 0.095,
    playerPostureBreak: 0.09,
    playerHit: 0.052
  },

  // Boss #2 ("White Snake") — Two Phases: P1 (2.95 m, 0.82x) -> P2 "The Pale Serpent" (3.65 m + 12-seg Tail, 1.18x)
  WHITE_SNAKE: {
    height: 2.95,
    p2Height: 3.65,
    modelScale: 2.95 / 2.35,        // ~1.255x body & ~3.9 m scythe in Phase 1
    p2ModelScale: 3.65 / 2.35,      // ~1.553x towering body & ~4.8 m scythe in Phase 2!
    radius: 0.88,
    p2Radius: 1.10,
    maxHp: BALANCE.whiteSnakeMaxHp, // 940 HP single source of truth (P1: 940->470, P2: 470->0)
    phase2Ratio: BALANCE.whiteSnakePhase2Ratio, // 0.50 -> triggers <= 470 HP (ZERO HP gain!)
    maxPosture: BALANCE.whiteSnakePostureByPhase[1],
    postureByPhase: BALANCE.whiteSnakePostureByPhase,
    postureDecayDelay: 3.0,
    postureDecayRate: 9.0,
    tempoMultiplier: BALANCE.whiteSnakeP1Tempo, // Phase 1 = 0.82x
    p1Tempo: BALANCE.whiteSnakeP1Tempo,
    p2Tempo: BALANCE.whiteSnakeP2Tempo,         // Phase 2 = 1.18x
    p2MoveSpeedMult: 1.40,
    armorDmgMult: 0.35,     // 65% dmg resistance outside recovery frames!
    recoveryDmgMult: 1.10,  // vulnerable punish window after attacks!
    staggerDuration: 3.0,
    phase2TransitionDuration: 2.0,
    phase2ScaleLerpDuration: 1.1,
    walkSpeed: 4.5,
    strafeSpeed: 3.4,
    idleRange: [0.22, 0.38],   // relentless P1 pursuit
    p2IdleRange: [0.10, 0.22], // hyper-aggressive P2 Pale Serpent pressure!
    // Single mathematical source of truth for ALL Rift & Erratic Phase 2 AOE visuals + hitboxes!
    rift: {
      lineCount: 5,
      linePitch: 5.2,           // P1 equal spacing: [-10.4, -5.2, 0.0, +5.2, +10.4] m
      lineHalfWidth: 0.42,      // exact total wall & hitbox width = 0.84 m
      lineWidth: 0.84,
      safeGapWidth: 4.36,       // P1 clear standing corridor
      lineLength: 30.0,         // spans full 28 m circular forecourt edge-to-edge
      lineVisualHeight: 0.62,   // sleek knee-high pitch-black void slash -> 100% unobstructed floor & boss view!
      lineHeight: 4.2,          // strictly unjumpable collision ceiling (player max jump = 1.47 m)
      previewDuration: 1.45,
      flashLead: 0.20,
      activeDuration: 0.42,
      doubleShiftChance: 0.35,
      doubleShiftHpRatio: 0.72,
      doubleShiftOffset: 2.6,   // exact 0.5 * linePitch -> dead-center of Wave 1's safe lanes!
      doubleShiftPreview: 1.05,
      // Phase 2 fast erratic multi-AOE parameters (0.82-0.95s preview, 0.18s flash, >= 3.4 m clear space!)
      p2PreviewMin: 0.82,
      p2PreviewMax: 0.95,
      p2FlashLead: 0.18,
      p2ActiveDuration: 0.36,
      triplePitch: 4.6,         // 4.6 - 0.84 = 3.76 m clear safe lanes!
      tripleStagger: 0.42,      // 3 rapid chained rotating volleys!
      crosshatchPitch: 5.4,     // 3 parallel + 3 perpendicular -> 4.56 m square safe pockets!
      starburstRays: 6,         // 6 uneven rays radiating from boss (min safe wedge >= 42 deg!)
      starburstFollowupRays: 5, // 50% chance counter-rotated 5-ray burst 0.55 s later!
      starburstMinArcDeg: 42
    },
    // Long-Distance Single-Hitbox Line Slash: "Abyssal Line Cleave" (strictly 1 line, 1 hit!)
    cleave: {
      lineWidth: 1.04,
      halfWidth: 0.52,
      length: 32.0,
      visualHeight: 0.82,       // sleek low waist-high jet-black void cleave -> 100% unobstructed sightlines!
      height: 4.2,              // strictly unjumpable collision ceiling!
      p1Windup: 0.85,
      p2Windup: 0.58,
      lockLead: 0.24,           // tracks player first ~60%, locks rigidly 0.24 s before eruption!
      activeDuration: 0.28,
      p1Recovery: 1.05,
      p2Recovery: 0.85
    },
    damage: {
      rollingHit: 22,
      rollingSlam: 44,
      rollingRipple: 20,
      horizSlash: 28,
      horizBackhand: 30,
      riftWall: 42,
      coiledGlide: 26,
      abyssalCleaveP1: 48,
      abyssalCleaveP2: 56,
      phase2Burst: 0 // Safe knockback pushback ring only!
    },
    postureOnDeflect: {
      light: 16,
      medium: 20,
      heavy: 26,
      glide: 18
    }
  },

  // Boss #3 ("Vardar") — Phase I: Dark Cloaked Plasma Lord (2.55 m) -> Phase II: Sentinel Mech (3.45 m)
  VARDAR: {
    height: 2.55,
    p2Height: 3.45,
    modelScale: 2.55 / 2.45,
    p2ModelScale: 3.45 / 2.45,
    radius: 0.78,
    p2Radius: 1.04,
    maxHp: BALANCE.vardarMaxHp,                  // 1050 HP single source of truth!
    phase2Ratio: BALANCE.vardarPhase2Ratio,      // <= 50% (525 HP): SENTINEL OVERRIDE (ZERO HP gain!)
    maxPosture: BALANCE.vardarPostureByPhase[1], // 135 (P1) -> 160 (P2)
    postureByPhase: BALANCE.vardarPostureByPhase,
    postureDecayDelay: 3.5,
    postureDecayRate: 8.0,
    p1Tempo: BALANCE.vardarP1Tempo,
    p2Tempo: BALANCE.vardarP2Tempo,
    staggerDuration: 3.0,
    phase2TransitionDuration: 2.2,
    walkSpeed: 4.8,
    p2WalkSpeed: 5.5,
    strafeSpeed: 3.5,
    idleRange: [0.36, 0.58],
    p2IdleRange: [0.26, 0.44],
    deathblowDamage1: 50,
    deathblowDamage2: 105, // total 155 balanced execution damage
    dashThrust: {
      p1Windup: BALANCE.vardarP1DashWindup, // 0.52 s crouched wind-up
      p2Windup: BALANCE.vardarP2DashWindup, // 0.48 s crouched wind-up
      p1LockLead: 0.22,                     // locks corridor & fires hilt flash at t - 0.22 s
      p2LockLead: 0.20,                     // locks corridor & fires hilt flash at t - 0.20 s
      p1Travel: 0.25,
      p2Travel: 0.27,
      p1Reach: 9.0,
      p2Reach: 10.5,
      halfWidth: 1.15,                      // exact 2.30 m corridor rail & hitbox width
      brakeRecovery: 0.82                   // grounded braking skid recovery with boot sparks
    },
    orbitalSlam: {
      slamWindup: 0.76,
      wave1Preview: 0.95,
      wave2Preview: 0.85,
      flashLead: 0.22,
      eruptDuration: 0.42,
      wave2Chance: 0.65,
      circleRadius: 1.55,
      hitForgiveness: 0.10,                 // horizontalDist <= 1.55 + 0.10
      visualHeight: 0.78,                   // flat-topped plasma disc strictly <= 0.78 m!
      hitMaxY: 0.80,                        // F Jump (1.47 m apex) clears cleanly for 0 dmg!
      innerOrbitR: 6.2,                     // 3.10 m radial gap from center, 4.19 m chord gap
      outerOrbitR: 10.8,                    // 3.74 m diagonal gap from inner ring, inside 13.5 m rail
      damage: 32,
      steamRecovery: 1.35
    },
    auraAegis: {
      shieldCount: 5,
      shieldRadius: 2.2,
      meleeDmgMult: 0.10, // active Aura Shields crush melee to 0.10x + zero flinch & deflect shurikens!
      shockwaveMaxRadius: 13.6,
      shockwaveVisualHeight: 0.72,
      shockwaveHitMaxY: 0.78,     // cleanly jumpable with F (apex 1.47 m)!
      shockwaveBandThickness: 0.85,
      shockwaveSpeed: 11.2,
      p1WaveInterval: 1.05,
      p2WaveInterval: 0.88
    },
    auraBurst: {
      windup: 0.86,
      flashLead: 0.24,
      p1Radius: 6.4,
      p2Radius: 7.4,
      height: 5.5
    },
    laser: {
      windup: 1.36,
      lockLead: 0.26,
      sweepDuration: 1.62,
      sweepArc: (215 * Math.PI) / 180,
      length: 30.0,
      radius: 0.62,                    // total diameter = 1.24 m (1:1 exact hitbox!)
      hitMaxY: 6.5,
      hitImmunity: 0.55,               // prevents instant multi-tick death!
      damage: 40,
      overheatRecovery: 2.05
    },
    damage: {
      sweepP1: 17,
      sweepDelayedP1: 20,
      risingCutP1: 19,
      spinSweepP1: 20,
      overheadP1: 26,
      overheadRipple: 14,
      thrustP1: 20,
      auraBurstP1: 28,
      shockwaveP1: 24,
      sweepP2: 22,
      sweepDelayedP2: 26,
      risingCutP2: 24,
      spinSweepP2: 26,
      dashReverseP2: 26,
      overheadP2: 30,
      thrustP2: 24,
      shieldBash: 24,
      auraBurstP2: 32,
      shockwaveP2: 30,
      laserBeam: 40,
      orbitalCircle: 32,
      blinkSlash: 18,
      blinkSlashP2: 23,
      feintLowSweep: 17,
      feintLowSweepP2: 22,
      antiAirSlash: 19,
      antiAirSlashP2: 24,
      plasmaWave: 15,
      counterCrush: 28,
      sidestepRiposte: 18
    },
    postureOnDeflect: {
      light: 16,
      medium: 20,
      heavy: 26,
      thrust: 24
    }
  },

  // Boss #4 ("The Sun King") — Fast Aggressive White-Robed Fire Monarch (2.85 m, NO teleporting!)
  SUN_KING: {
    height: 2.85,
    radius: 0.86,
    maxHp: BALANCE.sunKingMaxHp,           // 1280 HP single source of truth
    frenzyRatio: BALANCE.sunKingFrenzyRatio, // <= 50% (640 HP): seamless Solar Frenzy (ZERO HP refill!)
    maxPosture: BALANCE.sunKingPosture,    // 155 Posture Max
    postureDecayDelay: 3.0,
    postureDecayRate: 9.0,
    tempo: BALANCE.sunKingTempo,           // 1.12x fast non-teleporting pressure
    frenzyTempo: BALANCE.sunKingFrenzyTempo, // 1.20x Solar Frenzy pace
    windupDmgMult: 0.60,                   // Hyper-armor during special wind-ups
    staggerDuration: 2.9,
    walkSpeed: 5.6,
    frenzyWalkSpeed: 6.4,
    strafeSpeed: 4.1,
    idleRange: [0.26, 0.46],
    frenzyIdleRange: [0.18, 0.34],
    deathblowDamage1: 55,
    deathblowDamage2: 115,                 // total 170 balanced execution damage
    solarFlare: {
      windup: 0.95,
      frenzyWindup: 0.82,
      flashLead: 0.20,
      activeDuration: 0.36,
      radius: 6.2,
      height: 6.0,
      damage: 36,
      recovery: 0.95
    },
    bladeOfDawn: {
      windup: 0.78,
      frenzyWindup: 0.66,
      count: 5,
      frenzyCount: 7,
      staggerInterval: 0.24,
      aimLineLead: 0.22,
      speed: 26.0,
      radius: 0.72,
      damage: 24,
      deflectBossPosture: 14,              // RMB deflect deals 0 HP dmg & +14 Posture to Sun King!
      recovery: 0.65
    },
    sunfallLeap: {
      leapDuration: 0.58,
      apexHeight: 4.8,
      slamRadius: 3.3,
      slamDamage: 32,
      lineLength: 30.0,
      lineWidth: 1.10,
      lineHalfWidth: 0.55,
      lineVisualHeight: 0.78,              // strictly capped <= 0.78 m so F Jump clears cleanly!
      lineHitMaxY: 0.80,
      linePreview: 0.34,
      lineActiveDuration: 0.78,
      lineSpeed: 42.0,
      lineDamage: 34,
      recovery: 0.95
    },
    pillarsOfCinder: {
      windup: 0.92,
      frenzyWindup: 0.80,
      flashLead: 0.20,
      count: 9,                            // denser Pillars of Cinder (6 -> 9 base!)
      frenzyCount: 13,                     // denser Frenzy Pillars (9 -> 13!)
      radius: 1.45,
      hitForgiveness: 0.08,
      minCenterSpacing: 2.65,              // tighter clustering w/ walkable dodge gaps >= 2.6 m!
      visualHeight: 8.5,
      hitMaxY: 9.0,
      activeDuration: 0.52,
      damage: 40,                          // strictly unchanged 40 dmg & wind-up/eruption speed!
      recovery: 1.05
    },
    damage: {
      sweep1: 20,
      sweep2: 22,
      sweep3: 26,
      sprintSlash: 24,
      solarFlare: 36,
      bladeOfDawn: 24,
      sunfallSlam: 32,
      sunfallFireLine: 34,
      cinderPillar: 40
    },
    postureOnDeflect: {
      light: 16,
      medium: 18,
      heavy: 24,
      bladeOfDawn: 14
    }
  },

  // Boss #5-8 ("Rival Heroes") — Strictly 1-Phase, Escalated Tempo, Relentless Specials & Swept Blade Hitboxes!
  RIVALS: {
    boss_shinobi: {
      maxHp: 800, maxPosture: 135, tempo: 1.12, radius: 0.54, height: 1.98, scale: 1.12,
      walkSpeed: 5.6, strafeSpeed: 4.3, idleRange: [0.26, 0.46],
      postureDecayDelay: 3.0, postureDecayRate: 9.5, staggerDuration: 2.9,
      deathblowDamage1: 50, deathblowDamage2: 110,
      damage: { slash: 17, backhand: 19, rising: 21, lowSweep: 20, ichimonji: 34, thrust: 26, spinCounter: 22, plunge: 32, wideSweep: 34 },
      postureOnDeflect: { light: 16, medium: 20, heavy: 26, thrust: 28 }
    },
    boss_vanguard: {
      maxHp: 1180, maxPosture: 165, tempo: 0.98, radius: 0.68, height: 2.16, scale: 1.13,
      walkSpeed: 4.5, strafeSpeed: 3.3, idleRange: [0.36, 0.58],
      postureDecayDelay: 3.2, postureDecayRate: 8.5, staggerDuration: 3.1,
      deathblowDamage1: 56, deathblowDamage2: 118,
      damage: { slab1: 24, slab2: 26, slam: 38, slamShockwave: 26, jumpSlam: 36, lineShockwave: 28, flurry7Hit: 18, flurry7Finisher: 32, bullrush: 28 },
      postureOnDeflect: { light: 16, medium: 20, heavy: 28 }
    },
    boss_nobody: {
      maxHp: 980, maxPosture: 135, tempo: 1.12, radius: 0.56, height: 2.02, scale: 1.12,
      walkSpeed: 5.8, strafeSpeed: 4.5, idleRange: [0.28, 0.48],
      postureDecayDelay: 3.0, postureDecayRate: 9.5, staggerDuration: 2.9,
      deathblowDamage1: 50, deathblowDamage2: 110,
      damage: { neon1: 16, neon2: 18, neon3: 22, blinkThrust: 24, shuriken: 16, voltCleave: 34, diveSlam: 30, ripple: 22, multiDash: 24 },
      postureOnDeflect: { light: 16, medium: 20, heavy: 26, shuriken: 10 }
    },
    boss_crow: {
      maxHp: 1060, maxPosture: 145, tempo: 1.08, radius: 0.58, height: 2.04, scale: 1.12,
      walkSpeed: 5.2, strafeSpeed: 3.9, idleRange: [0.32, 0.52],
      postureDecayDelay: 3.1, postureDecayRate: 9.0, staggerDuration: 3.0,
      deathblowDamage1: 54, deathblowDamage2: 114,
      damage: { chainSlam: 34, shockwaveSlam: 30, shockwaveWave: 24, tornado: 22, aerialSweep: 34 },
      postureOnDeflect: { light: 16, medium: 20, heavy: 26 }
    }
  },

  FUTURE_BOSS_SLOTS: []
};
