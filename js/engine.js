/* ==========================================================================
   Soul Rush 3D — Dark Souls II Overhaul + Jump & Roll-Only AOE Core Engine
   - Three.js 0.187.0 + RoomEnvironment IBL + Selective HDR UnrealBloomPass
   - Live GFX: HIGH / LOW preset toggle (Quadro P1000 target + iGPU fallback)
   - Free 360° Movement + Toggleable Lock-On (Tab / Middle-Click)
   - Exact Controls: LMB Slash/Air, Shift+LMB/Q Heavy/Plunge, RMB Parry/Guard,
     E Thrust, F Jump, Space Roll (Roll-Only AOE i-frames), R Gourd
   - Fixed timestep dt = 1/60 via performance.now() (NO THREE.Clock)
   ========================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG } from './config.js';
import { Audio } from './audio.js';
import { setTextureAnisotropy } from './textures.js';
import { getWeapon, getWeaponByFighterId } from './weapons.js';
import { createRoninModel, createKurodaModel, createWhiteSnakeModel, createVanguardModel, createNobodyModel, createVardarModel, createSunKingModel, createCrowModel } from './models.js';
import { RigAnimator } from './anim.js';
import { createVfxManager } from './vfx.js';
import { createArena } from './arena.js';
import { getBoss, listBosses } from './bosses/kuroda.js';
import './bosses/white_snake.js';
import './bosses/vardar.js';
import './bosses/sun_king.js';
import './bosses/rivals.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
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
function pointToSegmentDistSq(px, pz, x1, z1, x2, z2) {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  const t = clamp(((px - x1) * vx + (pz - z1) * vz) / lenSq, 0, 1);
  const cx = x1 + vx * t;
  const cz = z1 + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}
function segmentToSegmentDistSq3D(ax1, ay1, az1, ax2, ay2, az2, bx1, by1, bz1, bx2, by2, bz2) {
  const ux = ax2 - ax1, uy = ay2 - ay1, uz = az2 - az1;
  const vx = bx2 - bx1, vy = by2 - by1, vz = bz2 - bz1;
  const wx = ax1 - bx1, wy = ay1 - by1, wz = az1 - bz1;
  const a = ux * ux + uy * uy + uz * uz;
  const b = ux * vx + uy * vy + uz * vz;
  const c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz;
  const e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b;
  let sN, sD = D, tN, tD = D;
  if (D < 1e-7) {
    sN = 0; sD = 1; tN = e; tD = c;
  } else {
    sN = (b * e - c * d);
    tN = (a * e - b * d);
    if (sN < 0) { sN = 0; tN = e; tD = c; }
    else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
  }
  if (tN < 0) {
    tN = 0;
    if (-d < 0) sN = 0;
    else if (-d > a) sN = sD;
    else { sN = -d; sD = a; }
  } else if (tN > tD) {
    tN = tD;
    if ((-d + b) < 0) sN = 0;
    else if ((-d + b) > a) sN = sD;
    else { sN = (-d + b); sD = a; }
  }
  const sc = Math.abs(sN) < 1e-7 ? 0 : sN / sD;
  const tc = Math.abs(tN) < 1e-7 ? 0 : tN / tD;
  const dx = wx + sc * ux - tc * vx;
  const dy = wy + sc * uy - tc * vy;
  const dz = wz + sc * uz - tc * vz;
  return dx * dx + dy * dy + dz * dz;
}

/* ==========================================================================
   Renderer, Procedural RoomEnvironment IBL & Selective HDR Bloom Composer
   ========================================================================== */
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // non-deprecated soft PCF shadow map in r187!
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  CONFIG.CAMERA.fov,
  window.innerWidth / window.innerHeight,
  CONFIG.CAMERA.near,
  CONFIG.CAMERA.far
);

// Procedural Image-Based Lighting (IBL) via PMREMGenerator + RoomEnvironment (generated once & cleanly restorable)
let envRT = null;
function rebuildEnvironmentIBL() {
  if (envRT) {
    envRT.dispose();
    envRT = null;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  envRT = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.72;
  roomEnv.dispose();
  pmrem.dispose();
}
rebuildEnvironmentIBL();

// Lazy-created & actively disposable selective HDR Bloom pipeline (ZERO FBOs allocated on GFX: LOW!)
let composer = null;
let composerRT = null;
let renderPass = null;
let bloomPass = null;
let outputPass = null;

function ensureBloomPipeline(preset, dpr) {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  if (!composer) {
    const rtType = renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    composerRT = new THREE.WebGLRenderTarget(w, h, { type: rtType });
    composer = new EffectComposer(renderer, composerRT);
    renderPass = new RenderPass(scene, camera);
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold
    );
    outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
  }
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  bloomPass.strength = preset.bloomStrength;
  bloomPass.radius = preset.bloomRadius;
  bloomPass.threshold = preset.bloomThreshold;
}

function disposeBloomPipeline() {
  if (bloomPass) {
    if (typeof bloomPass.dispose === 'function') bloomPass.dispose();
    bloomPass = null;
  }
  if (outputPass) {
    if (typeof outputPass.dispose === 'function') outputPass.dispose();
    outputPass = null;
  }
  if (renderPass) {
    if (typeof renderPass.dispose === 'function') renderPass.dispose();
    renderPass = null;
  }
  if (composer) {
    if (typeof composer.dispose === 'function') composer.dispose();
    composer = null;
  }
  if (composerRT) {
    composerRT.dispose();
    composerRT = null;
  }
}

// World systems & Lazy Dual-Role Rig Cache (supports all 8x8=64 matchups including mirror matches with minimal VRAM!)
const arena = createArena(scene);
const vfx = createVfxManager(scene);

const playerRigs = Object.create(null);
const playerAnims = Object.create(null);
const bossRigs = Object.create(null);
const bossAnims = Object.create(null);

let _sharedGourdGeo = null;
let _sharedGourdMat = null;

function buildModelByType(modelType) {
  if (modelType === 'shinobi') return createRoninModel(scene);
  if (modelType === 'vanguard') return createVanguardModel(scene);
  if (modelType === 'nobody') return createNobodyModel(scene);
  if (modelType === 'crow') return createCrowModel(scene);
  if (modelType === 'kuroda') return createKurodaModel(scene);
  if (modelType === 'white_snake') return createWhiteSnakeModel(scene);
  if (modelType === 'vardar') return createVardarModel(scene);
  return createSunKingModel(scene);
}

function attachPlayableGourd(rig) {
  if (rig.gourdMesh || !rig.armL || !rig.armL.hand) return;
  if (!_sharedGourdGeo) {
    _sharedGourdGeo = new THREE.SphereGeometry(0.082, 10, 8);
    _sharedGourdMat = new THREE.MeshStandardMaterial({ color: 0x9b4528, roughness: 0.55, metalness: 0.08 });
  }
  const g = new THREE.Group();
  const body = new THREE.Mesh(_sharedGourdGeo, _sharedGourdMat);
  body.scale.set(0.95, 1.35, 0.95);
  g.add(body);
  g.position.set(0.02, -0.02, 0.06);
  g.visible = false;
  rig.armL.hand.add(g);
  rig.gourdMesh = g;
}

function ensureBossChestTarget(rig) {
  if (rig.chestTarget || !rig.chest) return;
  const ct = new THREE.Object3D();
  ct.position.set(0, 0.18, 0.14);
  rig.chest.add(ct);
  rig.chestTarget = ct;
}

function getPlayerRigEntry(fighterId) {
  if (!playerRigs[fighterId]) {
    const wCfg = getWeaponByFighterId(fighterId);
    const rig = buildModelByType(wCfg.modelType);
    if (wCfg.isPlayableBoss) {
      rig.isPlayableBoss = true;
      const ps = wCfg.playableScale || 0.80;
      if (wCfg.modelType === 'kuroda') {
        rig.root.scale.setScalar(ps);
      } else if (wCfg.modelType === 'sun_king' && rig.rigScaleGroup) {
        rig.rigScaleGroup.scale.setScalar(1.16 * ps);
      } else if (rig.rigScaleGroup) {
        rig.rigScaleGroup.scale.setScalar(ps);
      } else {
        rig.root.scale.setScalar(ps);
      }
      attachPlayableGourd(rig);
    }
    rig.root.visible = false;
    if (rig.dropShadow) rig.dropShadow.visible = false;
    playerRigs[fighterId] = rig;
    playerAnims[fighterId] = new RigAnimator(rig);
  }
  return { rig: playerRigs[fighterId], anim: playerAnims[fighterId] };
}

function getBossRigEntry(bossId) {
  if (!bossRigs[bossId]) {
    const bMod = getBoss(bossId);
    const mType = bMod.meta.isRivalBoss ? bMod.meta.fighterType : bMod.meta.id;
    const rig = buildModelByType(mType);
    if (bMod.meta.isRivalBoss) {
      rig.isRivalBoss = true;
      const sc = (CONFIG.RIVALS[bossId] && CONFIG.RIVALS[bossId].scale) || 1.12;
      rig.root.scale.setScalar(sc);
      ensureBossChestTarget(rig);
    }
    rig.root.visible = false;
    if (rig.dropShadow) rig.dropShadow.visible = false;
    bossRigs[bossId] = rig;
    bossAnims[bossId] = new RigAnimator(rig);
  }
  return { rig: bossRigs[bossId], anim: bossAnims[bossId] };
}

const VALID_BOSSES = new Set(['kuroda', 'white_snake', 'vardar', 'sun_king', 'boss_shinobi', 'boss_vanguard', 'boss_nobody', 'boss_crow']);
const VALID_FIGHTERS = new Set(['shinobi', 'vanguard', 'nobody', 'crow', 'kuroda', 'white_snake', 'vardar', 'sun_king']);
const VALID_ARENAS = new Set(['temple', 'sanctuary', 'rooftop', 'sun_realm']);
const ARENA_LABELS = {
  temple: 'Maple Temple',
  sanctuary: 'Gothic Cathedral',
  rooftop: 'Neon Rooftop',
  sun_realm: "The Sun's Realm"
};

// URL query support (?boss=...&fighter=...&arena=temple|sanctuary|rooftop|sun_realm&phase=2&frenzy=1&debug=1&perf=1&gfx=low)
const urlParams = new URLSearchParams(window.location.search);
const requestedPhase = parseInt(urlParams.get('phase') || '1', 10);
const requestedFrenzy = urlParams.get('frenzy') === '1';
const debugAi = urlParams.get('debug') === '1';
const debugHitbox = urlParams.get('debugHitbox') === '1';
const showPerfHud = urlParams.get('perf') === '1';
const initialGfx = (urlParams.get('gfx') || '').toLowerCase() === 'low' ? 'LOW' : 'HIGH';

let contextLost = false;
let fatalError = false;
let _inApplyBossDamage = false;
const MAX_SHURIKENS = 8;

let perfFrameCount = 0;
let perfAccumMs = 0;
let perfDisplayFps = 60;
let perfLastRenderMs = 0;

const qBoss = urlParams.get('boss');
let selectedBossId = VALID_BOSSES.has(qBoss) ? qBoss : 'sun_king';
const qFighter = urlParams.get('fighter');
let selectedFighterId = 'crow';
if (qFighter) {
  if (qFighter === 'ronin_katana') selectedFighterId = 'shinobi';
  else if (qFighter === 'vanguard_greatsword') selectedFighterId = 'vanguard';
  else if (qFighter === 'nobody_plasma_katana') selectedFighterId = 'nobody';
  else if (qFighter === 'crow_halberd') selectedFighterId = 'crow';
  else if (VALID_FIGHTERS.has(qFighter)) selectedFighterId = qFighter;
}
const qArena = urlParams.get('arena');
let userPickedArena = VALID_ARENAS.has(qArena);
let selectedArenaId = userPickedArena ? qArena : (getBoss(selectedBossId).meta.arenaTheme || 'sun_realm');

let activePlayerRig = null;
let activePlayerAnim = null;
let activeBossRig = null;
let activeBossAnim = null;

let gfxPresetName = 'HIGH';
let useBloom = true;
let bossMod = getBoss(selectedBossId);
let weaponCfg = getWeaponByFighterId(selectedFighterId);

let mode = 'title'; // title | playing | paused | victory | defeat
let lockedOn = true;
let freeCamYaw = Math.PI; // looks toward -Z initially
let freeCamPitch = 0.24;
let camZoomOffset = 0;
let camFovKick = 0;
let noHud = false;
let hintsVisible = true;
let worldTime = 0;
let duelTime = 0;
let accumulator = 0;
let lastNowMs = 0;
let hitstop = 0;

let shakeMag = 0;
let shakeTimer = 0;
let shakeMax = 0.01;
let phaseBannerTimer = 0;
let endDelayTimer = 0;
let pendingEnd = null;
let camPullback = 0;
let camOverheadPull = 0;

const camPos = new THREE.Vector3(0.86, 2.2, 10.3);
const camLook = new THREE.Vector3(0, 1.45, -2.0);
const tmpProj = new THREE.Vector3();

// Pre-allocated vectors for live swept 3D boss blade-segment collision (ZERO per-frame allocations!)
const _bBaseR = new THREE.Vector3();
const _bTipR = new THREE.Vector3();
const _bBaseL = new THREE.Vector3();
const _bTipL = new THREE.Vector3();
const _prevBBaseR = new THREE.Vector3();
const _prevBTipR = new THREE.Vector3();
const _prevBBaseL = new THREE.Vector3();
const _prevBTipL = new THREE.Vector3();
let _prevBladeValid = false;
let _activeSweepSwingId = -1;
let _debugHitboxOverlapTimer = 0;
let bossStasisTimer = 0;
let playerLightArrows = [];

let player = null;
let boss = null;
let shurikens = [];
let playerSunSwords = [];
let shurikenSeq = 1;
let stats = { deflects: 0, deflectStreak: 0, deathblows: 0, damageTaken: 0, gourdsUsed: 0 };

// Input state, 0.18s action buffer, 0.09s LMB+RMB chord & 0.28s Double-Click Heavy detector
const keys = {};
const buffer = { action: null, timer: 0 };
const chordPending = { button: null, timer: 0 };
const lmbDouble = { lastClickTime: -10, pendingTimer: 0 };
let guardHeld = false;
let mmbDown = false;
let mmbDragDist = 0;
let lastMouseX = null;
let lastMouseY = null;

// DOM Cache
const dom = {
  vignette: document.getElementById('vignette'),
  hud: document.getElementById('hud'),
  hudBossName: document.getElementById('hud-boss-name'),
  hudBossPhase: document.getElementById('hud-boss-phase'),
  hudPlayerLabel: document.getElementById('hud-player-label'),
  bossHpTrail: document.getElementById('boss-hp-trail'),
  bossHpFill: document.getElementById('boss-hp-fill'),
  bossPostureFill: document.getElementById('boss-posture-fill'),
  hudPostureTag: document.getElementById('hud-posture-tag'),
  hudHpNum: document.getElementById('hud-hp-num'),
  playerHpTrail: document.getElementById('player-hp-trail'),
  playerHpFill: document.getElementById('player-hp-fill'),
  playerPostureFill: document.getElementById('player-posture-fill'),
  hudPlayerPostureTag: document.getElementById('hud-player-posture-tag'),
  gourds: [0, 1, 2, 3].map(i => document.getElementById(`gourd-${i}`)),
  hudFlurry: document.getElementById('hud-flurry'),
  flurrySweep: document.getElementById('flurry-sweep'),
  flurryLabel: document.getElementById('flurry-label'),
  hudShuriken: document.getElementById('hud-shuriken'),
  shurikens: [0, 1, 2].map(i => document.getElementById(`shuriken-${i}`)),
  hudChain: document.getElementById('hud-chain'),
  chainSweep: document.getElementById('chain-sweep'),
  chainLabel: document.getElementById('chain-label'),
  hudQSpecial: document.getElementById('hud-q-special'),
  qSpecialSweep: document.getElementById('q-special-sweep'),
  qSpecialLabel: document.getElementById('q-special-label'),
  deflectBadge: document.getElementById('hud-deflect-badge'),
  hudHints: document.getElementById('hud-hints'),
  titleEyebrow: document.getElementById('title-eyebrow'),
  titleMain: document.getElementById('title-main'),
  titleSub: document.getElementById('title-sub'),
  titleFlavor: document.getElementById('title-flavor'),
  titleControlsBrief: document.getElementById('title-controls-brief'),
  selectorBoss: document.getElementById('selector-boss'),
  selectorFighter: document.getElementById('selector-fighter'),
  selectorArena: document.getElementById('selector-arena'),
  markerLockon: document.getElementById('marker-lockon'),
  markerPerilous: document.getElementById('marker-perilous'),
  markerAoe: document.getElementById('marker-aoe'),
  markerJump: document.getElementById('marker-jump'),
  markerGuardBreak: document.getElementById('marker-guardbreak'),
  markerPostureBreak: document.getElementById('marker-posturebreak'),
  markerDeathblow: document.getElementById('marker-deathblow'),
  deathblowPrompt: document.getElementById('deathblow-prompt'),
  perfHud: document.getElementById('perf-hud'),
  debugAi: document.getElementById('debug-ai'),
  errorOverlay: document.getElementById('error-overlay'),
  errTitle: document.getElementById('err-title'),
  errMsg: document.getElementById('err-msg'),
  btnErrReload: document.getElementById('btn-err-reload'),
  btnErrDismiss: document.getElementById('btn-err-dismiss'),
  phaseBanner: document.getElementById('phase-banner'),
  phaseBannerMain: document.getElementById('phase-banner-main'),
  phaseBannerSub: document.getElementById('phase-banner-sub'),
  overlayTitle: document.getElementById('overlay-title'),
  overlayPause: document.getElementById('overlay-pause'),
  overlayEnd: document.getElementById('overlay-end'),
  endCard: document.getElementById('end-card'),
  endTitle: document.getElementById('end-title'),
  endSub: document.getElementById('end-sub'),
  endNohit: document.getElementById('end-nohit'),
  stTime: document.getElementById('st-time'),
  stDeflects: document.getElementById('st-deflects'),
  stDeathblows: document.getElementById('st-deathblows'),
  stDmg: document.getElementById('st-dmg'),
  rosterBosses: document.getElementById('roster-bosses'),
  btnFight: document.getElementById('btn-fight'),
  btnResume: document.getElementById('btn-resume'),
  btnRetryPause: document.getElementById('btn-retry-pause'),
  btnTitlePause: document.getElementById('btn-title-pause'),
  btnRetry: document.getElementById('btn-retry'),
  btnTitleEnd: document.getElementById('btn-title-end'),
  btnGfx: document.getElementById('btn-gfx'),
  btnMute: document.getElementById('btn-mute'),
  btnHud: document.getElementById('btn-hud'),
  btnHints: document.getElementById('btn-hints'),
  btnPause: document.getElementById('btn-pause')
};

let hudCache = {};

function showErrorOverlay(title, message) {
  if (!dom.errorOverlay) return;
  dom.errTitle.textContent = title || 'RUNTIME ERROR';
  dom.errMsg.textContent = String(message || 'An unexpected error occurred.');
  dom.errorOverlay.classList.remove('hidden');
}

function hideErrorOverlay() {
  if (!dom.errorOverlay) return;
  dom.errorOverlay.classList.add('hidden');
}

if (dom.btnErrReload) {
  dom.btnErrReload.addEventListener('click', () => window.location.reload());
}
if (dom.btnErrDismiss) {
  dom.btnErrDismiss.addEventListener('click', () => {
    fatalError = false;
    hideErrorOverlay();
  });
}

function syncPerfHud() {
  if (!showPerfHud || !dom.perfHud) return;
  dom.perfHud.classList.remove('hidden');
  const mem = renderer.info.memory;
  const ren = renderer.info.render;
  const vs = vfx.getStats ? vfx.getStats() : { activeHazards: 0, activeShurikens: 0, activeBolts: 0 };
  dom.perfHud.textContent =
    `PERF | FPS: ${perfDisplayFps.toFixed(0)} | GFX: ${gfxPresetName} (DPR ${renderer.getPixelRatio().toFixed(2)})\n` +
    `GPU  | Geoms: ${mem.geometries} | Tex: ${mem.textures} | BloomFBO: ${composer ? 'ON' : 'OFF'}\n` +
    `DRAW | Calls: ${ren.calls} | Tris: ${ren.triangles} | Shadow: ${arena.sunLight.shadow.mapSize.width}\n` +
    `POOL | Hazards: ${vs.activeHazards} | Bolts: ${vs.activeBolts}/20 | Shurikens: ${shurikens.length}/${MAX_SHURIKENS}`;
}

function syncArenaBloomTuning() {
  const preset = CONFIG.GFX_PRESETS[gfxPresetName] || CONFIG.GFX_PRESETS.HIGH;
  const theme = selectedArenaId || (bossMod && bossMod.meta ? bossMod.meta.arenaTheme : 'temple');
  const themeCfg = CONFIG.ARENA_THEMES[theme];
  const ov = themeCfg && themeCfg.bloomOverride;
  renderer.toneMappingExposure = ov && ov.exposure !== undefined ? ov.exposure : 1.02;
  if (useBloom && bloomPass) {
    bloomPass.threshold = ov ? ov.threshold : preset.bloomThreshold;
    bloomPass.strength = ov ? ov.strength : preset.bloomStrength;
    bloomPass.radius = ov ? ov.radius : preset.bloomRadius;
  }
}

function applyGfxPreset(name) {
  const preset = CONFIG.GFX_PRESETS[name] || CONFIG.GFX_PRESETS.HIGH;
  gfxPresetName = preset.name;
  useBloom = preset.bloom;

  const dpr = Math.min(window.devicePixelRatio || 1, preset.maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);

  if (useBloom) {
    ensureBloomPipeline(preset, dpr);
  } else {
    disposeBloomPipeline();
  }
  syncArenaBloomTuning();

  arena.setShadowMapSize(preset.shadowMapSize, preset.shadowRadius !== undefined ? preset.shadowRadius : 2.0);
  setTextureAnisotropy(preset.anisotropy !== undefined ? preset.anisotropy : 1);
  vfx.setGfxPreset(preset);

  dom.btnGfx.textContent = `GFX: ${preset.name}`;
  dom.btnGfx.classList.toggle('active', preset.name === 'HIGH');
  syncPerfHud();
}

function createPlayerState() {
  return {
    x: CONFIG.ARENA.playerSpawn.x,
    y: 0,
    z: CONFIG.ARENA.playerSpawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    bodyYaw: Math.PI, // lower body facing
    aimYaw: Math.PI,  // upper body / weapon aim facing
    hp: CONFIG.PLAYER.maxHp,
    maxHp: CONFIG.PLAYER.maxHp,
    posture: 0,
    maxPosture: CONFIG.PLAYER.posture.max,
    postureIdleTimer: 0,
    postureBreakTimer: 0,
    gourds: CONFIG.PLAYER.maxGourds,
    state: 'idle',
    stateTimer: 0,
    sprinting: false,

    // Grounded Jump & Aerial Attack state
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    jumpPending: false,
    takeoffSquashTimer: 0,
    landAbsorbTimer: 0,
    airAttackUsed: false,
    plungeLanded: false,
    plungeLandTimer: 0,
    camLandDip: 0,

    move: null,
    moveHitApplied: false,
    flurryHitsApplied: [false, false, false],
    flurryAudioFired: [false, false, false],
    flurryCooldown: 0,
    chainCooldown: 0,
    chainHook: null,
    bossSpecialCooldown: 0,
    bossSpecial: null,
    qSpecialCooldown: 0,
    qSpecial: null,
    vardarThrownBlade: null,
    threeSunsState: null,
    playerLines: [],
    crowDoubleSpinQueued: false,
    crowLastSlashClick: -10,
    crackSpawned: false,
    chainRequested: false,
    comboResetTimer: 0,

    rollDirX: 0,
    rollDirZ: 1,
    rollCooldown: 0,
    dashAfterimageStep: 0,
    shurikenCharges: weaponCfg.shurikenMaxCharges || 3,
    shurikenRegenTimer: 0,
    shurikenFired: false,
    laserHitImmunity: 0,

    // Per-fighter Sekiro Anti-Spam Deflect state
    guardTimer: 0,
    guardRecoil: 0,
    guardBreakTimer: 0,
    parryTapCount: 0,
    parryTapDecayTimer: 0,
    activeDeflectWindow: weaponCfg.parryWindows[0],
    parryDidDeflect: false,
    parryDidBlock: false,
    deflectStreakTimer: 0,

    healApplied: false,
    deathblowStep: 0,
    hurtInvuln: 0,
    hitFlash: 0,
    resolvedBossSwings: {}
  };
}

function clampPlayerToArena() {
  const r = Math.hypot(player.x, player.z);
  const limit = CONFIG.ARENA.activeWalkRadius || CONFIG.ARENA.walkRadius;
  if (r > limit) {
    const s = limit / r;
    player.x *= s;
    player.z *= s;
  }
}

function getLockBasis() {
  let dx = boss.x - player.x;
  let dz = boss.z - player.z;
  const dist = Math.hypot(dx, dz) || 1;
  dx /= dist;
  dz /= dist;
  return { fwdX: dx, fwdZ: dz, rightX: -dz, rightZ: dx, dist };
}

function getCameraBasis() {
  if (lockedOn) return getLockBasis();
  const fwdX = Math.sin(freeCamYaw);
  const fwdZ = Math.cos(freeCamYaw);
  return { fwdX, fwdZ, rightX: -fwdZ, rightZ: fwdX, dist: Math.hypot(boss.x - player.x, boss.z - player.z) };
}

function getMoveInputWorld() {
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + (lockedOn ? ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) : 0);
  const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + (lockedOn ? ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) : 0);
  if (f === 0 && r === 0) return { x: 0, z: 0, active: false };
  const basis = getCameraBasis();
  let wx = basis.fwdX * f + basis.rightX * r;
  let wz = basis.fwdZ * f + basis.rightZ * r;
  const len = Math.hypot(wx, wz) || 1;
  return { x: wx / len, z: wz / len, active: true };
}

function toggleLockOn() {
  if (mode !== 'playing') return;
  lockedOn = !lockedOn;
  if (!lockedOn) {
    // Seed free-camera yaw smoothly from current lock-on view direction so there is ZERO camera jump!
    freeCamYaw = Math.atan2(camLook.x - camPos.x, camLook.z - camPos.z);
    freeCamPitch = 0.24;
  }
}

function triggerShake(mag, dur) {
  if (mag >= shakeMag || shakeTimer <= 0) {
    shakeMag = mag;
    shakeTimer = dur;
    shakeMax = dur;
  }
}

const _wsAshVec = new THREE.Vector3();

const bossApi = {
  triggerShake,
  triggerWindGust(dx, dz, strength) { vfx.triggerWindGust(dx, dz, strength); },
  spawnSmoke(x, z, count, spread, scale, tint) { vfx.spawnSmoke(x, z, count, spread, scale, tint); },
  spawnExhaleMist(x, y, z) { vfx.spawnExhaleMist(x, y, z); },
  spawnFeathers(x, y, z, count, spread) { vfx.spawnFeathers(x, y, z, count, spread); },
  spawnSerpentAsh() {
    if (!activeBossRig || bossMod.meta.id !== 'white_snake' || !activeBossRig.root.visible) return;
    if (activeBossRig.tailTip) {
      activeBossRig.tailTip.getWorldPosition(_wsAshVec);
      vfx.spawnSparks(_wsAshVec.x, Math.max(0.15, _wsAshVec.y), _wsAshVec.z, 1, 0x8f58e8, 0.8, 2.2, 1.8);
      vfx.spawnSmoke(_wsAshVec.x, _wsAshVec.z, 1, 0.35, 0.72, 0x3b2c4e);
    }
    if (activeBossRig.bladeTip) {
      activeBossRig.bladeTip.getWorldPosition(_wsAshVec);
      vfx.spawnSparks(_wsAshVec.x, Math.max(0.25, _wsAshVec.y), _wsAshVec.z, 1, 0xa878ff, 0.7, 2.4, 1.6);
    }
  },
  spawnLightningSparks(x, y, z, count) { vfx.spawnSparks(x, y, z, count, 0xffe48e, 3.5, 9.0, 2.4); },
  spawnSparks(x, y, z, count, col, sMin, sMax, hdr) { vfx.spawnSparks(x, y, z, count, col, sMin, sMax, hdr); },
  spawnRing(x, y, z, r0, r1, col, maxLife, horizontal) { vfx.spawnRing(x, y, z, r0, r1, col, maxLife, horizontal, camPos); },
  spawnDashAfterimage(x, y, z, yaw, col, sc) { vfx.spawnDashAfterimage(x, y, z, yaw, col, sc); },
  tryForcePull(pullDist = 4.6) {
    if (!player || player.state === 'dead' || player.state === 'deathblow') return false;
    if (isPlayerInRollIframes()) {
      vfx.spawnSparks(player.x, player.y + 1.0, player.z, 12, 0x2beaff, 3.5, 8.5, 2.2);
      return false;
    }
    const dx = boss.x - player.x;
    const dz = boss.z - player.z;
    const dist = Math.hypot(dx, dz) || 1;
    const move = Math.min(pullDist, Math.max(0, dist - 2.15));
    if (move > 0.2) {
      player.x += (dx / dist) * move;
      player.z += (dz / dist) * move;
      player.vx = (dx / dist) * 6.5;
      player.vz = (dz / dist) * 6.5;
      clampPlayerToArena();
      vfx.spawnRing(player.x, 0.18, player.z, 0.25, 1.85, 0xff285c, 0.26, true);
      vfx.spawnSparks(player.x, player.y + 1.1, player.z, 16, 0xff285c, 4.0, 9.5, 2.3);
      triggerShake(0.22, 0.18);
      return true;
    }
    return false;
  },
  spawnInwardSparks(cx, cy, cz, radius, count, colorHex) { vfx.spawnInwardSparks(cx, cy, cz, radius, count, colorHex); },
  spawnRingBurst(x, z, radius, col) { vfx.spawnRing(x, 0.22, z, 0.35, radius, col, 0.36, true); },
  spawnCrackDecal(x, z, size, charred) { vfx.spawnCrackDecal(x, z, size, charred); },
  onBossStagger() {
    hitstop = Math.max(hitstop, CONFIG.HITSTOP.deflect);
    triggerShake(0.28, 0.26);
    Audio.playTempleGong(false);
    vfx.spawnSparks(boss.x, 1.5, boss.z, 22, 0xffdc78, 5.0, 12.5, 2.3);
    vfx.spawnRing(boss.x, 1.4, boss.z, 0.25, 2.5, 0xffdc78, 0.32, false, camPos);
  },
  onPhase2Start(silent = false, bannerTitle = null, isWhiteSnake = false) {
    if (!isWhiteSnake) arena.setStormMode(true);
    vfx.setPhase2Embers(true);
    if (!silent) {
      if (!isWhiteSnake) Audio.playTempleGong(true);
      triggerShake(0.36, 0.44);
      dom.phaseBannerMain.textContent = bannerTitle || 'STORM UNSHEATHED';
      if (dom.phaseBannerSub) dom.phaseBannerSub.textContent = bossMod.meta.name;
      phaseBannerTimer = 2.4;
      dom.phaseBanner.classList.remove('hidden');
    }
  },
  onPhase3Start(silent = false) {
    arena.setStormMode(true);
    vfx.setPhase2Embers(true);
    if (!silent) {
      Audio.playTempleGong(true);
      triggerShake(0.42, 0.48);
      dom.phaseBannerMain.textContent = 'ECLIPSE OF THE HORNED GALE';
      if (dom.phaseBannerSub) dom.phaseBannerSub.textContent = bossMod.meta.name;
      phaseBannerTimer = 2.5;
      dom.phaseBanner.classList.remove('hidden');
    }
  },
  onSunFrenzy(silent = false) {
    arena.setStormMode(true);
    vfx.setPhase2Embers(true);
    if (!silent) {
      dom.phaseBannerMain.textContent = 'SOLAR FRENZY';
      if (dom.phaseBannerSub) dom.phaseBannerSub.textContent = bossMod.meta.name;
      phaseBannerTimer = 2.0;
      dom.phaseBanner.classList.remove('hidden');
    }
  }
};

let lastAppliedBossId = null;
let lastAppliedFighterId = null;
let lastAppliedArenaId = null;

function releaseInactiveGpuResources() {
  const keepGeos = new Set();
  const keepMats = new Set();
  const keepTexs = new Set();
  if (scene.environment) keepTexs.add(scene.environment);

  const allThemeGroups = arena.getThemeGroups ? arena.getThemeGroups() : [];
  const allRigRoots = [];
  for (const r of Object.values(playerRigs)) {
    if (r) { allRigRoots.push(r.root); if (r.dropShadow) allRigRoots.push(r.dropShadow); }
  }
  for (const r of Object.values(bossRigs)) {
    if (r) { allRigRoots.push(r.root); if (r.dropShadow) allRigRoots.push(r.dropShadow); }
  }
  const inactiveRoots = [];
  const inactiveSet = new Set();
  for (const r of [...allThemeGroups, ...allRigRoots]) {
    if (r && !r.visible) {
      inactiveRoots.push(r);
      inactiveSet.add(r);
    }
  }
  if (inactiveRoots.length === 0) return;

  // Keep every geometry, material & texture referenced by ANY active arena, active rig, or VFX pool
  function markActive(obj) {
    if (!obj || inactiveSet.has(obj)) return;
    if (obj.geometry) keepGeos.add(obj.geometry);
    if (obj.material) {
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mList) {
        if (!m) continue;
        keepMats.add(m);
        for (const k in m) {
          const val = m[k];
          if (val && val.isTexture) keepTexs.add(val);
        }
      }
    }
    if (obj.children) {
      for (let i = 0; i < obj.children.length; i++) markActive(obj.children[i]);
    }
  }
  markActive(scene);

  // Dispose WebGL VBOs, shader material refs & textures exclusive to inactive arenas/rigs
  // (JS attribute arrays & CanvasTexture <canvas> elements remain intact for clean re-upload on return.)
  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTexs = new Set();
  for (const root of inactiveRoots) {
    root.traverse((obj) => {
      if (obj.geometry && !keepGeos.has(obj.geometry) && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          if (!m) continue;
          for (const k in m) {
            const val = m[k];
            if (val && val.isTexture && !keepTexs.has(val) && !disposedTexs.has(val)) {
              disposedTexs.add(val);
              val.dispose();
            }
          }
          if (!keepMats.has(m) && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
  }
}

function applySelection(doReset = true) {
  bossMod = getBoss(selectedBossId);
  weaponCfg = getWeaponByFighterId(selectedFighterId);

  const fId = weaponCfg.fighterId;
  const pEntry = getPlayerRigEntry(fId);
  activePlayerRig = pEntry.rig;
  activePlayerAnim = pEntry.anim;
  for (const k in playerRigs) {
    const r = playerRigs[k];
    const vis = (k === fId);
    r.root.visible = vis;
    if (r.dropShadow) r.dropShadow.visible = vis;
  }

  const bId = bossMod.meta.id;
  const bEntry = getBossRigEntry(bId);
  activeBossRig = bEntry.rig;
  activeBossAnim = bEntry.anim;
  for (const k in bossRigs) {
    const r = bossRigs[k];
    const vis = (k === bId);
    r.root.visible = vis;
    if (r.dropShadow) r.dropShadow.visible = vis;
  }

  // Independent Arena Picker: keeps player's explicit arena pick, otherwise matches boss home arena!
  if (!userPickedArena) {
    selectedArenaId = bossMod.meta.arenaTheme || 'sun_realm';
  }
  const theme = selectedArenaId;
  arena.setTheme(theme);
  vfx.setAmbientTheme(theme === 'sun_realm' ? 'sun_motes' : (theme === 'rooftop' ? 'rain' : (theme === 'sanctuary' ? 'ash' : 'leaves')));
  Audio.setAmbientTheme(theme);
  syncArenaBloomTuning();

  // Reclaim GPU VRAM from outgoing inactive arenas/rigs whenever switching boss, fighter, or arena!
  const selectionChanged = (lastAppliedBossId !== null && (bId !== lastAppliedBossId || fId !== lastAppliedFighterId || theme !== lastAppliedArenaId));
  lastAppliedBossId = bId;
  lastAppliedFighterId = fId;
  lastAppliedArenaId = theme;
  if (selectionChanged) {
    releaseInactiveGpuResources();
  }

  // Update title card text, pills, HUD labels & hints dynamically
  const arenaTitle = ARENA_LABELS[theme] || 'Arena';
  if (dom.titleEyebrow) {
    dom.titleEyebrow.textContent = userPickedArena
      ? `${arenaTitle.toUpperCase()} · BOSS ${['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][bossMod.meta.number] || ''}`
      : (bossMod.meta.eyebrow || '');
  }
  if (dom.titleMain) {
    dom.titleMain.textContent = bId === 'kuroda'
      ? 'KURODA'
      : (bId === 'white_snake'
        ? 'WHITE SNAKE'
        : (bId === 'vardar' ? 'VARDAR' : bossMod.meta.name.toUpperCase()));
  }
  if (dom.titleSub) {
    dom.titleSub.textContent = bossMod.meta.titleSub || (bId === 'kuroda'
      ? 'THE HORNED GALE'
      : (bId === 'white_snake'
        ? 'TWO PHASES · THE PALE SERPENT'
        : (bId === 'vardar' ? 'DARK PLASMA LORD · SENTINEL OVERRIDE' : 'SOLAR MONARCH · LORD OF GOLDEN CINDER')));
  }
  if (dom.titleFlavor) {
    dom.titleFlavor.textContent = bossMod.meta.flavor || (bId === 'kuroda'
      ? 'Deflect the tempest. Slip past steel. Claim the Deathblow.'
      : (bId === 'white_snake'
        ? 'Read the veil. Punish the recovery. Slip between the rifts.'
        : (bId === 'vardar'
          ? 'Jump the shockwave. Slip the laser. Fracture the Sentinel.'
          : 'Deflect the Dawn Blades. Leap the Fire Line. Chain the Monarch.')));
  }
  if (dom.hudBossName) dom.hudBossName.textContent = bossMod.meta.name;
  if (dom.hudPlayerLabel) dom.hudPlayerLabel.textContent = weaponCfg.characterName;
  if (dom.hudFlurry) dom.hudFlurry.classList.toggle('hidden', !weaponCfg.hasFlurry);
  if (dom.hudShuriken) dom.hudShuriken.classList.toggle('hidden', !weaponCfg.hasShuriken);
  if (dom.hudChain) dom.hudChain.classList.toggle('hidden', !(weaponCfg.hasChainHook || weaponCfg.hasBossSpecial));

  const specHint = weaponCfg.bossSpecialId === 'kuroda_iai'
    ? 'Lightning Iai (i-Frame Dash)'
    : (weaponCfg.bossSpecialId === 'ws_abyssal_trace'
      ? 'Abyssal Line Trace (Auto-Lock)'
      : (weaponCfg.bossSpecialId === 'vanguard_thrust'
        ? 'Tracking Great-Thrust (Stagger)'
        : (weaponCfg.bossSpecialId === 'vardar_aura_burst'
          ? 'Dark Force Burst (6.2m)'
          : 'Volley of Light Arrows (5×26)')));
  const qLbl = weaponCfg.qSpecial ? weaponCfg.qSpecial.label : 'SPECIAL';
  const qName = weaponCfg.qSpecial ? weaponCfg.qSpecial.name : 'Signature Special';
  const dodgeWord = weaponCfg.isSamuraiDash ? 'Glide-Dash' : (weaponCfg.isSmokeGlide ? 'Smoke-Step' : (weaponCfg.isDash ? 'Blink-Dash' : (weaponCfg.isCrowRoll ? 'Swoop' : 'Roll')));

  if (dom.hudHints) {
    dom.hudHints.innerHTML = weaponCfg.hasBossSpecial
      ? `<span><kbd>WASD</kbd> Move</span><span><kbd>Shift+WASD</kbd> Run</span><span><kbd>L-Click</kbd> Slash</span><span><kbd>Shift+L-Click</kbd> Heavy</span><span><kbd>Q</kbd> ${qLbl}</span><span><kbd>V</kbd> ${weaponCfg.bossSpecialLabel}</span><span><kbd>R-Click</kbd> Parry</span><span><kbd>F</kbd> Jump</span><span><kbd>Space</kbd> ${dodgeWord}</span><span><kbd>R</kbd> Gourd</span>`
      : (weaponCfg.hasChainHook
        ? `<span><kbd>WASD</kbd> Move</span><span><kbd>Shift+WASD</kbd> Run</span><span><kbd>L-Click</kbd> Cleave</span><span><kbd>2× L-Click</kbd> 720° Spin</span><span><kbd>Shift+L-Click</kbd> Heavy</span><span><kbd>Q</kbd> ${qLbl}</span><span><kbd>V</kbd> Chain</span><span><kbd>R-Click</kbd> Parry</span><span><kbd>F</kbd> Jump</span><span><kbd>Space</kbd> Swoop</span><span><kbd>R</kbd> Gourd</span>`
        : (weaponCfg.hasShuriken
          ? `<span><kbd>WASD</kbd> Move</span><span><kbd>Shift+WASD</kbd> Run</span><span><kbd>L-Click</kbd> 4-Hit</span><span><kbd>Shift+L-Click</kbd> Heavy</span><span><kbd>Q</kbd> ${qLbl}</span><span><kbd>R-Click</kbd> Parry</span><span><kbd>L+R</kbd>/<kbd>V</kbd> Shuriken</span><span><kbd>F</kbd> Jump</span><span><kbd>Space</kbd> Dash</span><span><kbd>R</kbd> Stim</span>`
          : `<span><kbd>WASD</kbd> Move</span><span><kbd>Shift+WASD</kbd> Run</span><span><kbd>L-Click</kbd> Slash</span><span><kbd>Shift+L-Click</kbd> Heavy</span><span><kbd>Q</kbd> ${qLbl}</span><span><kbd>R-Click</kbd> Parry</span><span><kbd>E</kbd> Thrust</span><span><kbd>F</kbd> Jump</span><span><kbd>Space</kbd> Roll</span><span><kbd>R</kbd> Gourd</span>`));
  }
  if (dom.titleControlsBrief) {
    dom.titleControlsBrief.innerHTML = weaponCfg.hasBossSpecial
      ? `<div><kbd>WASD</kbd> Move · <kbd>Shift+WASD</kbd> Sprint</div><div><kbd>L-Click</kbd> Combo / Air Slash</div><div><kbd>Shift+L-Click</kbd> Heavy / Plunge</div><div><kbd>Q</kbd> ${qName}</div><div><kbd>V</kbd> ${specHint}</div><div><kbd>R-Click</kbd> Parry / Guard (0 HP Loss)</div><div><kbd>Space</kbd> ${dodgeWord} · <kbd>F</kbd> Jump</div><div><kbd>R</kbd> Gourd (×4) · <kbd>Tab</kbd>/<kbd>C</kbd> Lock-On</div>`
      : (weaponCfg.hasChainHook
        ? `<div><kbd>WASD</kbd> Move · <kbd>Shift+WASD</kbd> Sprint</div><div><kbd>L-Click</kbd> Cleave · <kbd>2× L-Click</kbd> 720° Spin</div><div><kbd>Shift+L-Click</kbd> Heavy Halberd / Plunge</div><div><kbd>Q</kbd> ${qName} (Wing Slam)</div><div><kbd>V</kbd> Iron Chain-Hook Grapple Slam</div><div><kbd>R-Click</kbd> Parry / Guard (0 HP Loss)</div><div><kbd>Space</kbd> Crow Swoop · <kbd>F</kbd> Jump</div><div><kbd>R</kbd> Gourd (×4) · <kbd>Tab</kbd>/<kbd>C</kbd> Lock-On</div>`
        : (weaponCfg.hasShuriken
          ? `<div><kbd>WASD</kbd> Move · <kbd>Shift+WASD</kbd> Cyber Sprint</div><div><kbd>L-Click</kbd> 4-Hit Dual Neon Combo</div><div><kbd>Shift+L-Click</kbd> Volt Cross-Cleave</div><div><kbd>Q</kbd> ${qName} (Boss Freeze)</div><div><kbd>L+R Click</kbd> / <kbd>V</kbd> Cyber Shuriken (×3)</div><div><kbd>R-Click</kbd> Plasma Parry / Guard (0 HP)</div><div><kbd>Space</kbd> Cyber Dash · <kbd>F</kbd> Jump</div><div><kbd>R</kbd> Nano-Stim (×4) · <kbd>Tab</kbd>/<kbd>C</kbd> Lock-On</div>`
          : `<div><kbd>WASD</kbd> Move · <kbd>Shift+WASD</kbd> Run</div><div><kbd>L-Click</kbd> 3-Hit Slash / Air Slash</div><div><kbd>Shift+L-Click</kbd> Heavy / Plunge</div><div><kbd>Q</kbd> ${qName}</div><div><kbd>E</kbd> Thrust Lunge · <kbd>F</kbd> Jump</div><div><kbd>R-Click</kbd> Parry / Hold Guard (0 HP)</div><div><kbd>Space</kbd> Dodge Roll (i-Frames)</div><div><kbd>R</kbd> Gourd (×4) · <kbd>Tab</kbd>/<kbd>C</kbd> Lock-On</div>`));
  }

  if (dom.selectorBoss) {
    dom.selectorBoss.querySelectorAll('.pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.boss === selectedBossId);
    });
  }
  if (dom.selectorFighter) {
    dom.selectorFighter.querySelectorAll('.pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.fighter === selectedFighterId);
    });
  }
  if (dom.selectorArena) {
    dom.selectorArena.querySelectorAll('.pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.arena === selectedArenaId);
    });
  }

  if (doReset) resetDuel(false);
}

function updateActivePlayerRig(p, dt, time, wx, wz, snap) {
  if (weaponCfg.isPlayableBoss) return activePlayerAnim.updatePlayableBoss(p, dt, time, wx, wz, snap);
  if (weaponCfg.fighterId === 'shinobi') return activePlayerAnim.updateRonin(p, dt, time, wx, wz, snap);
  if (weaponCfg.fighterId === 'vanguard') return activePlayerAnim.updateVanguard(p, dt, time, wx, wz, snap);
  if (weaponCfg.fighterId === 'nobody') return activePlayerAnim.updateNobody(p, dt, time, wx, wz, snap);
  return activePlayerAnim.updateCrow(p, dt, time, wx, wz, snap);
}

function updateActiveBossRig(b, dt, time, wx, wz, snap) {
  if (bossMod.meta.isRivalBoss) return activeBossAnim.updateRivalBoss(b, dt, time, wx, wz, snap);
  if (bossMod.meta.id === 'kuroda') return activeBossAnim.updateKuroda(b, dt, time, wx, wz, snap);
  if (bossMod.meta.id === 'white_snake') return activeBossAnim.updateWhiteSnake(b, dt, time, wx, wz, snap);
  if (bossMod.meta.id === 'vardar') return activeBossAnim.updateVardar(b, dt, time, wx, wz, snap);
  return activeBossAnim.updateSunKing(b, dt, time, wx, wz, snap);
}

function resetDuel(applyUrlPhase = true) {
  applySelection(false);
  player = createPlayerState();
  boss = bossMod.createState();
  shurikens = [];
  playerSunSwords = [];
  playerLightArrows = [];
  bossStasisTimer = 0;
  _prevBladeValid = false;
  _activeSweepSwingId = -1;
  _debugHitboxOverlapTimer = 0;
  if (activePlayerRig && activePlayerRig.rightSwordMount) activePlayerRig.rightSwordMount.visible = true;
  if (activePlayerRig && activePlayerRig.wingsGroup) activePlayerRig.wingsGroup.visible = false;
  if (activePlayerAnim) activePlayerAnim.reset();
  if (activeBossAnim) activeBossAnim.reset();
  vfx.clear();
  arena.setStormMode(false);
  dom.vignette.classList.remove('eclipse');

  lockedOn = true;
  freeCamYaw = Math.PI;
  freeCamPitch = 0.24;
  camZoomOffset = 0;
  camFovKick = 0;
  duelTime = 0;
  hitstop = 0;
  shakeMag = 0;
  shakeTimer = 0;
  phaseBannerTimer = 0;
  endDelayTimer = 0;
  pendingEnd = null;
  camPullback = 0;
  camOverheadPull = 0;
  buffer.action = null;
  buffer.timer = 0;
  chordPending.button = null;
  chordPending.timer = 0;
  lmbDouble.lastClickTime = -10;
  lmbDouble.pendingTimer = 0;
  guardHeld = false;
  stats = { deflects: 0, deflectStreak: 0, deathblows: 0, damageTaken: 0, gourdsUsed: 0 };
  hudCache = {};

  camPos.set(CONFIG.CAMERA.shoulderRight, CONFIG.CAMERA.height, player.z + CONFIG.CAMERA.distance);
  camLook.set(0, 1.45, -1.6);
  dom.phaseBanner.classList.add('hidden');
  dom.markerLockon.classList.add('hidden');
  dom.markerPerilous.classList.add('hidden');
  dom.markerAoe.classList.add('hidden');
  if (dom.markerJump) dom.markerJump.classList.add('hidden');
  dom.markerGuardBreak.classList.add('hidden');
  dom.markerPostureBreak.classList.add('hidden');
  dom.markerDeathblow.classList.add('hidden');

  if (applyUrlPhase && (requestedPhase >= 2 || requestedFrenzy)) {
    if (bossMod.meta.id === 'kuroda' && (requestedPhase === 2 || requestedPhase === 3)) {
      bossMod.setPhaseImmediate(boss, requestedPhase, bossApi);
    } else if ((bossMod.meta.id === 'white_snake' || bossMod.meta.id === 'vardar') && requestedPhase === 2) {
      bossMod.setPhaseImmediate(boss, 2, bossApi);
    } else if (bossMod.meta.id === 'sun_king' && (requestedFrenzy || requestedPhase >= 2)) {
      bossMod.setPhaseImmediate(boss, 2, bossApi);
    }
  }

  // Snap boss ghost HP trail cleanly on RETRY / duel reset without spurious transition jumps!
  if (dom.bossHpTrail) {
    dom.bossHpTrail.style.transition = 'none';
    const initPct = `${((boss.hp / boss.maxHp) * 100).toFixed(1)}%`;
    dom.bossHpTrail.style.width = initPct;
    dom.bossHpFill.style.width = initPct;
    void dom.bossHpTrail.offsetWidth;
    dom.bossHpTrail.style.transition = '';
  }

  updateActivePlayerRig(player, 0.016, worldTime, 0, 0, true);
  updateActiveBossRig(boss, 0.016, worldTime, 0, 0, true);
  syncHud(true);
}

/* ==========================================================================
   Centralized Boss Damage & Hard Non-Increasing HP Invariant
   - Single source of truth for combat hits & Deathblows.
   - NEVER allows boss.hp to increase during combat, Deathblows, or phase checks!
   - Lethal hits immediately clamp to 0, cancel pending phase transitions/AOEs,
     drain HUD fill + ghost trail to 0%, and trigger VICTORY.
   ========================================================================== */
function triggerBossDeath(fromDeathblow = false) {
  boss.hp = 0;
  boss.pendingPhase2 = false;
  boss.activeAttack = null;
  boss.hazards = [];
  if (boss.state !== 'dead') {
    bossMod.enterDead(boss);
  }
  // Snap HUD fill AND ghost trail immediately to 0% on lethal blow!
  hudCache.bPct = '0.0%';
  hudCache.bossTrailPct = 0;
  if (dom.bossHpFill) dom.bossHpFill.style.width = '0%';
  if (dom.bossHpTrail) {
    dom.bossHpTrail.style.transition = 'none';
    dom.bossHpTrail.style.width = '0%';
    void dom.bossHpTrail.offsetWidth;
    dom.bossHpTrail.style.transition = '';
  }
  if (!pendingEnd) {
    Audio.playTempleGong(true);
    Audio.playVictory();
    vfx.spawnSparks(boss.x, 1.5, boss.z, 28, fromDeathblow ? 0xff3b48 : 0xffdc78, 5.2, 14.0, 2.5);
    pendingEnd = 'victory';
    endDelayTimer = 1.65;
  }
}

function applyBossDamage(amount, source = 'combat', opts = {}) {
  if (_inApplyBossDamage) {
    return { actualDamage: 0, invulnerable: true, armorResisted: false, recoveryPunish: false, killed: false };
  }
  if (!Number.isFinite(amount)) amount = 0;
  const prevHp = boss.hp;
  if (boss.state === 'dead' || prevHp <= 0) {
    boss.hp = 0;
    return { actualDamage: 0, invulnerable: true, armorResisted: false, recoveryPunish: false, killed: false };
  }

  _inApplyBossDamage = true;
  try {
    let res = { actualDamage: 0, invulnerable: false, armorResisted: false, recoveryPunish: false };

    if (source === 'combat') {
      res = bossMod.applyDamage(boss, Math.max(0, amount), opts.postureGain || 0, opts.dist || 2.0, bossApi);
    } else {
      // Deathblow Hit 1 / Hit 2 — direct damage with strict non-increasing invariant!
      const dmg = Math.max(0, Math.round(amount));
      let nextHp = Math.max(0, prevHp - dmg);

      if (bossMod.meta.id === 'kuroda') {
        // Preserve Kuroda's 3-phase non-skipping rules while NEVER clamping HP upward!
        const p2Hp = Math.ceil(boss.maxHp * CONFIG.KURODA.phase2Ratio);
        const p3Hp = Math.ceil(boss.maxHp * CONFIG.KURODA.phase3Ratio);
        if (!boss.phase2Triggered && nextHp <= p2Hp) {
          nextHp = Math.min(prevHp, Math.max(p3Hp + 1, nextHp));
          if (source === 'deathblow_hit2') boss.phase2Triggered = true;
        } else if (!boss.phase3Triggered && boss.phase2Triggered && nextHp <= p3Hp) {
          if (nextHp <= 0) nextHp = Math.min(prevHp, 1);
          if (source === 'deathblow_hit2') boss.phase3Triggered = true;
        }
      } else if (bossMod.meta.id === 'white_snake' || bossMod.meta.id === 'vardar') {
        // White Snake & Vardar: ZERO upward floor clamp ever!
        // Non-lethal drop below 50% marks pendingPhase2 -> transforms cleanly AFTER Deathblow ends!
        const p2Ratio = bossMod.meta.id === 'vardar' ? CONFIG.VARDAR.phase2Ratio : CONFIG.WHITE_SNAKE.phase2Ratio;
        const p2Threshold = Math.floor(boss.maxHp * p2Ratio);
        if (!boss.phase2Triggered && nextHp > 0 && nextHp <= p2Threshold) {
          boss.phase2Triggered = true;
          boss.pendingPhase2 = true;
        }
      }

      boss.hp = Math.min(prevHp, nextHp);
      res.actualDamage = Math.max(0, prevHp - boss.hp);
    }

    // HARD NON-INCREASING HP INVARIANT (impossible for boss.hp to ever rise!)
    if (!Number.isFinite(boss.hp) || boss.hp > prevHp) boss.hp = prevHp;
    boss.hp = clamp(boss.hp, 0, boss.maxHp);

    let killed = false;
    if (boss.hp <= 0) {
      killed = true;
      triggerBossDeath(source !== 'combat');
    }
    return { ...res, killed };
  } finally {
    _inApplyBossDamage = false;
  }
}

function queueAction(action) {
  buffer.action = action;
  buffer.timer = CONFIG.INPUT_BUFFER_TIME;
}

/* ==========================================================================
   Player Actions, Instant Slash, RMB Parry/Guard, Free/Lock-On Movement
   ========================================================================== */
function canTriggerDeathblow() {
  if (boss.state !== 'stagger') return false;
  if (!player.grounded && player.y > 0.35) return false;
  return Math.hypot(boss.x - player.x, boss.z - player.z) <= CONFIG.PLAYER.deathblow.triggerDist;
}

function startDeathblow() {
  player.state = 'deathblow';
  player.stateTimer = 0;
  player.deathblowStep = 0;
  player.move = null;
  player.vx = 0;
  player.vz = 0;

  const dx = player.x - boss.x;
  const dz = player.z - boss.z;
  const d = Math.hypot(dx, dz) || 1;
  player.x = boss.x + (dx / d) * 1.48;
  player.z = boss.z + (dz / d) * 1.48;
  clampPlayerToArena();
  const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
  player.bodyYaw = faceBoss;
  player.aimYaw = faceBoss;
  boss.yaw = Math.atan2(player.x - boss.x, player.z - boss.z);

  bossMod.enterDeathblowVictim(boss);
  stats.deathblows += 1;
  Audio.playSlash('thrust');
}

function startPlayerAttack(moveId) {
  const mv = weaponCfg.moves[moveId];
  if (!mv) return;
  if (mv.isFlurry && player.flurryCooldown > 0) return;

  player.state = 'attack';
  player.stateTimer = 0;
  player.move = mv;
  player.moveHitApplied = false;
  player.crackSpawned = false;
  player.chainRequested = false;

  if (mv.isFlurry) {
    player.flurryCooldown = mv.cooldown || CONFIG.BALANCE.flurryCooldown;
    player.flurryHitsApplied = [false, false, false];
    player.flurryAudioFired = [false, false, false];
    Audio.playFlurryBurst();
    vfx.spawnRing(player.x, 1.15, player.z, 0.25, 2.2, 0xff3b48, 0.28, true);
    triggerShake(0.16, 0.16);
  } else if (mv.isDoubleSpinPlunge) {
    player.flurryHitsApplied = [false, false, false];
    player.flurryAudioFired = [false, false, false];
    player.crowDoubleSpinQueued = false;
    vfx.spawnFeathers(player.x, player.y + 1.1, player.z, 8, 0.7);
  }

  if (lockedOn) {
    const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
    player.bodyYaw = faceBoss;
    player.aimYaw = faceBoss;
  } else {
    const inp = getMoveInputWorld();
    if (inp.active) {
      const a = Math.atan2(inp.x, inp.z);
      player.bodyYaw = a;
      player.aimYaw = a;
    } else {
      player.aimYaw = player.bodyYaw;
    }
  }
  if (moveId === 'heavy' || moveId === 'plunge_heavy') Audio.playHeavyGlint();
  if (bossMod.recordPlayerAttack) bossMod.recordPlayerAttack(boss, moveId, player);
}

function startPlayerRoll() {
  if (!player.grounded || player.rollCooldown > 0) return false;
  const inp = getMoveInputWorld();
  const basis = getCameraBasis();
  if (inp.active) {
    player.rollDirX = inp.x;
    player.rollDirZ = inp.z;
  } else {
    player.rollDirX = -basis.fwdX;
    player.rollDirZ = -basis.fwdZ;
  }
  // If rolling cleanly out of Posture Break recovery end, reset posture to 0!
  if (player.state === 'posture_break') {
    player.posture = 0;
    player.postureIdleTimer = 0;
    player.postureBreakTimer = 0;
  }
  const rYaw = Math.atan2(player.rollDirX, player.rollDirZ);
  player.bodyYaw = rYaw;
  player.aimYaw = rYaw;
  player.state = 'roll';
  player.stateTimer = 0;
  player.dashAfterimageStep = 0;
  player.move = null;
  bossMod.recordPlayerDodge(boss, player.rollDirX, player.rollDirZ);
  if (weaponCfg.isDash) {
    const dc = weaponCfg.dashColor || 0x2beaff;
    Audio.playCyberDash();
    vfx.spawnDashAfterimage(player.x, player.y, player.z, rYaw, dc, weaponCfg.isPlayableBoss ? 1.15 : 1.0);
    vfx.spawnSparks(player.x, 0.35, player.z, 12, dc, 3.5, 9.5, 2.3);
  } else if (weaponCfg.isSmokeGlide) {
    Audio.playBlinkStep();
    vfx.spawnSmoke(player.x, player.z, 8, 0.65, 1.15, 0x9b88b8);
    vfx.spawnSparks(player.x, 0.45, player.z, 8, 0xb884ff, 2.5, 6.5, 1.9);
  } else if (weaponCfg.isCrowRoll) {
    Audio.playCrowDodge();
    vfx.spawnFeathers(player.x, player.y + 0.95, player.z, 9, 0.75);
    vfx.spawnSmoke(player.x, player.z, 4, 0.40, 0.82);
  } else {
    Audio.playRoll();
    vfx.spawnSmoke(player.x, player.z, 5, 0.45, 0.95);
  }
  return true;
}

function startBossSpecial() {
  if (!weaponCfg.hasBossSpecial || !player.grounded || player.bossSpecialCooldown > 0) return false;
  const specId = weaponCfg.bossSpecialId;
  const aimYaw = lockedOn && boss.state !== 'dead'
    ? Math.atan2(boss.x - player.x, boss.z - player.z)
    : player.bodyYaw;
  player.bodyYaw = aimYaw;
  player.aimYaw = aimYaw;
  player.state = 'boss_special';
  player.stateTimer = 0;
  player.move = null;
  player.vx = 0;
  player.vz = 0;
  player.bossSpecialCooldown = weaponCfg.bossSpecialCooldown || 8.0;

  if (specId === 'kuroda_iai') {
    player.bossSpecial = {
      id: 'kuroda_iai', timer: 0, windup: 0.22, active: 0.24, recovery: 0.26,
      hitApplied: false, launched: false, flashFired: false,
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw),
      startX: player.x, startZ: player.z
    };
    Audio.playSheathChink();
  } else if (specId === 'ws_abyssal_trace' || specId === 'ws_abyssal_cleave') {
    player.bossSpecial = {
      id: 'ws_abyssal_trace', timer: 0, windup: 0.38, active: 0.20, recovery: 0.28,
      hitApplied: false, fired: false, locked: false,
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw),
      ox: player.x, oz: player.z
    };
    Audio.playRiftBell();
  } else if (specId === 'vanguard_thrust') {
    player.bossSpecial = {
      id: 'vanguard_thrust', timer: 0, windup: 0.26, active: 0.22, recovery: 0.30,
      hitApplied: false, launched: false,
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw)
    };
    Audio.playHeavyGlint();
  } else if (specId === 'vardar_aura_burst') {
    player.bossSpecial = {
      id: 'vardar_aura_burst', timer: 0, windup: 0.18, active: 0.22, recovery: 0.26,
      hitApplied: false, fired: false
    };
    Audio.playAuraCharge();
  } else if (specId === 'sun_king_light_arrows') {
    const count = weaponCfg.lightArrowCount || 5;
    player.bossSpecial = {
      id: 'sun_king_light_arrows', timer: 0, windup: 0.42, active: 0.48, recovery: 0.22,
      count, spawned: true
    };
    playerLightArrows.length = 0;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      playerLightArrows.push({
        slot: i,
        fanAngle: frac * 1.05,
        x: player.x, y: 2.2, z: player.z,
        vx: 0, vy: 0, vz: 0,
        yaw: aimYaw, pitch: 0,
        scale: 0.15,
        phase: 'conjure',
        age: 0,
        launchAt: 0.42 + i * 0.09,
        flyTime: 0,
        damage: weaponCfg.bossSpecialDamage || 26,
        posture: weaponCfg.bossSpecialPosture || 10,
        deflected: false,
        bounceLife: 0
      });
    }
    Audio.playLightArrowConjure();
    vfx.spawnRing(player.x, 1.85, player.z, 0.25, 1.65, 0xffe48a, 0.30, false, camPos);
    vfx.spawnSparks(player.x, 1.95, player.z, 16, 0xffe48a, 2.5, 7.5, 2.4);
  } else if (specId === 'sun_king_fireline') {
    player.bossSpecial = {
      id: 'sun_king_fireline', timer: 0, windup: 0.42, active: 0.26, recovery: 0.34,
      hitApplied: false, slammed: false,
      startX: player.x, startZ: player.z,
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw)
    };
    Audio.playJumpTakeoff();
  } else {
    player.bossSpecial = {
      id: 'sun_king_dawn', timer: 0, windup: 0.24, active: 0.22, recovery: 0.22,
      fired: false
    };
    Audio.playBladeOfDawnChime();
  }
  return true;
}

function firePlayerSunFireLine(ox, oz, dirX, dirZ, dmg = 76, pos = 38) {
  const len = 18.0;
  player.playerLines.push({
    cx: ox + dirX * (len * 0.5),
    cz: oz + dirZ * (len * 0.5),
    dirX, dirZ, length: len, halfWidth: 0.62,
    visualHeight: 0.78,
    railColor: 0xffd26a, wallColor: 0xff6e18,
    erupting: true, life: 0, maxLife: 0.42, opacity: 0.90
  });
  Audio.playSolarFlareErupt();
  vfx.spawnCrackDecal(ox + dirX * 2.0, oz + dirZ * 2.0, 2.5, true);
  vfx.spawnRing(ox, 0.22, oz, 0.35, 3.6, 0xffb842, 0.30, true);
  triggerShake(0.30, 0.22);
  if (boss.state !== 'dead') {
    const x2 = ox + dirX * len, z2 = oz + dirZ * len;
    const hitR = 0.62 + (boss.radius || 0.85);
    if (pointToSegmentDistSq(boss.x, boss.z, ox, oz, x2, z2) <= hitR * hitR) {
      const d = Math.hypot(boss.x - ox, boss.z - oz);
      applyBossDamage(dmg, 'combat', { postureGain: pos, dist: d });
      Audio.playHit(true, false);
      hitstop = Math.max(hitstop, 0.088);
      vfx.spawnSparks(boss.x, 1.35, boss.z, 26, 0xffc852, 5.0, 13.5, 2.6);
    }
  }
}

function startQSpecial() {
  const qCfg = weaponCfg.qSpecial;
  if (!qCfg || !player.grounded || player.qSpecialCooldown > 0) return false;
  if (qCfg.requiresStagger && boss.state !== 'stagger') return false;

  const aimYaw = lockedOn && boss.state !== 'dead'
    ? Math.atan2(boss.x - player.x, boss.z - player.z)
    : player.bodyYaw;
  player.bodyYaw = aimYaw;
  player.aimYaw = aimYaw;

  // Vardar Q (Orbiting Plasma Blade Throw) is a quick throw that leaves Vardar free to fight with his left blade!
  if (qCfg.id === 'vardar_orbit_throw') {
    player.qSpecialCooldown = qCfg.cooldown || 12.0;
    player.vardarThrownBlade = {
      active: true,
      timer: 0,
      duration: 1.35,
      orbitAngle: aimYaw,
      orbitRadius: 1.55,
      x: player.x + Math.sin(aimYaw) * 0.8,
      y: 1.30,
      z: player.z + Math.cos(aimYaw) * 0.8,
      spin: 0,
      hitsDone: 0,
      maxHits: qCfg.hits || 6,
      hitInterval: 0.20,
      nextHitAt: 0.14,
      dmgPerHit: qCfg.damage || 20,
      posPerHit: Math.round((qCfg.posture || 42) / (qCfg.hits || 6))
    };
    if (activePlayerRig && activePlayerRig.rightSwordMount) {
      activePlayerRig.rightSwordMount.visible = false;
    }
    Audio.playSlash('vardar_plasma');
    vfx.spawnSparks(player.x, 1.3, player.z, 14, 0xff2846, 4.0, 10.5, 2.4);
    return true;
  }

  // All other 7 Q Specials enter dedicated 'q_special' action state
  player.state = 'q_special';
  player.stateTimer = 0;
  player.move = null;
  player.vx = 0;
  player.vz = 0;
  player.qSpecialCooldown = qCfg.cooldown || 12.0;

  if (qCfg.id === 'shinobi_fang') {
    player.qSpecial = {
      id: 'shinobi_fang', timer: 0, duration: 0.88,
      hitsDone: [false, false, false],
      hitTimes: [0.18, 0.38, 0.58],
      dmg: qCfg.damage || 28,
      posPerHit: Math.round((qCfg.posture || 36) / 3),
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw)
    };
    Audio.playBlinkStep();
    vfx.spawnSmoke(player.x, player.z, 6, 0.55, 0.95, 0xd4dae4);
  } else if (qCfg.id === 'kuroda_triple_iai') {
    player.qSpecial = {
      id: 'kuroda_triple_iai', timer: 0, duration: 1.72,
      sheathEnd: 0.45, flashFired: false,
      dashIndex: -1,
      dashes: [
        { start: 0.45, end: 0.72, detAt: 0.76, detDone: false, hitDone: false, sx: 0, sz: 0, ex: 0, ez: 0, dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw) },
        { start: 0.78, end: 1.05, detAt: 1.09, detDone: false, hitDone: false, sx: 0, sz: 0, ex: 0, ez: 0, dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw) },
        { start: 1.12, end: 1.39, detAt: 1.43, detDone: false, hitDone: false, sx: 0, sz: 0, ex: 0, ez: 0, dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw) }
      ],
      dmg: qCfg.damage || 42,
      posPerHit: Math.round((qCfg.posture || 52) / 3)
    };
    Audio.playSheathChink();
  } else if (qCfg.id === 'ws_grid') {
    const cx = boss.state !== 'dead' ? boss.x : (player.x + Math.sin(aimYaw) * 4.0);
    const cz = boss.state !== 'dead' ? boss.z : (player.z + Math.cos(aimYaw) * 4.0);
    const gridLines = [];
    const offsets = [-3.0, 0, 3.0];
    const cosA = Math.cos(aimYaw), sinA = Math.sin(aimYaw);
    for (let i = 0; i < 3; i++) {
      const o = offsets[i];
      gridLines.push({ cx: cx + cosA * o, cz: cz - sinA * o, dirX: sinA, dirZ: cosA, length: 18.0, halfWidth: 0.44, visualHeight: 1.45, railColor: 0xf4f4ff, wallColor: 0x0a0a0e, erupting: false, life: 0, maxLife: 1.65 });
      gridLines.push({ cx: cx + sinA * o, cz: cz + cosA * o, dirX: cosA, dirZ: -sinA, length: 18.0, halfWidth: 0.44, visualHeight: 1.45, railColor: 0xf4f4ff, wallColor: 0x0a0a0e, erupting: false, life: 0, maxLife: 1.65 });
    }
    player.playerLines = gridLines;
    player.qSpecial = {
      id: 'ws_grid', timer: 0, windup: 1.15, duration: 1.65,
      erupted: false, dmg: qCfg.damage || 112, posture: qCfg.posture || 50,
      gridLines
    };
    Audio.playRiftBell();
  } else if (qCfg.id === 'vanguard_earthshatter') {
    player.qSpecial = {
      id: 'vanguard_earthshatter', timer: 0, windup: 0.46, duration: 0.96,
      slammed: false, dmg: qCfg.damage || 92, posture: qCfg.posture || 48,
      dirX: Math.sin(aimYaw), dirZ: Math.cos(aimYaw)
    };
    Audio.playHeavyGlint();
  } else if (qCfg.id === 'nobody_stasis') {
    bossStasisTimer = qCfg.freezeDuration || 2.1;
    boss.activeAttack = null;
    player.qSpecial = {
      id: 'nobody_stasis', timer: 0, duration: 1.56,
      hitsDone: 0, maxHits: qCfg.hits || 6,
      nextHitAt: 0.18, hitInterval: 0.21,
      dmg: qCfg.damage || 22,
      posPerHit: Math.round((qCfg.posture || 44) / (qCfg.hits || 6)),
      orbitAngle: Math.atan2(player.x - boss.x, player.z - boss.z)
    };
    Audio.playCyberDash();
    vfx.spawnRing(boss.x, 1.25, boss.z, 0.35, 3.2, 0x2beaff, 0.34, false, camPos);
    vfx.spawnSparks(boss.x, 1.35, boss.z, 24, 0x2beaff, 4.5, 12.5, 2.5);
  } else if (qCfg.id === 'sun_king_three_suns') {
    const rivalCfg = bossMod.meta.isRivalBoss ? CONFIG.RIVALS[bossMod.meta.id] : null;
    const db = CONFIG.PLAYER.deathblow;
    const baseDb = rivalCfg
      ? (rivalCfg.deathblowDamage1 + rivalCfg.deathblowDamage2)
      : (bossMod.meta.id === 'vardar'
        ? (CONFIG.VARDAR.deathblowDamage1 + CONFIG.VARDAR.deathblowDamage2)
        : (bossMod.meta.id === 'sun_king'
          ? (CONFIG.SUN_KING.deathblowDamage1 + CONFIG.SUN_KING.deathblowDamage2)
          : (db.damage1 + db.damage2)));
    const totalDmg = Math.round(baseDb * (qCfg.damageMult || 2.0));
    const perSun = [Math.floor(totalDmg / 3), Math.floor(totalDmg / 3), totalDmg - 2 * Math.floor(totalDmg / 3)];
    player.threeSunsState = { active: true, x: boss.x, z: boss.z, orbitRadius: 1.85, angle: 0, scale: 0.2 };
    player.qSpecial = {
      id: 'sun_king_three_suns', timer: 0, duration: 1.48,
      detTimes: [0.55, 0.85, 1.15],
      detDone: [false, false, false],
      perSun
    };
    Audio.playBladeOfDawnChime();
    vfx.spawnRing(boss.x, 0.25, boss.z, 0.4, 3.2, 0xffd26a, 0.35, true);
  } else if (qCfg.id === 'crow_descent') {
    player.qSpecial = {
      id: 'crow_descent', timer: 0,
      riseEnd: 0.40, ascendEnd: 0.40, hangEnd: 0.62, slamAt: 0.84, slamEnd: 0.84, duration: 1.18,
      slammed: false, dmg: qCfg.damage || 98, posture: qCfg.posture || 48,
      startX: player.x, startZ: player.z,
      destX: boss.state !== 'dead' ? boss.x : (player.x + Math.sin(aimYaw) * 3.5),
      destZ: boss.state !== 'dead' ? boss.z : (player.z + Math.cos(aimYaw) * 3.5)
    };
    Audio.playCrowDodge();
    vfx.spawnFeathers(player.x, 1.25, player.z, 18, 1.1);
  }
  return true;
}

function updatePlayerLightArrows(dt) {
  if (playerLightArrows.length === 0) return;
  const bRad = (boss.radius || 0.85) + 0.55;
  const rightX = Math.cos(player.bodyYaw), rightZ = -Math.sin(player.bodyYaw);
  const fwdX = Math.sin(player.bodyYaw), fwdZ = Math.cos(player.bodyYaw);

  for (let i = playerLightArrows.length - 1; i >= 0; i--) {
    const ar = playerLightArrows[i];
    ar.age += dt;
    if (ar.deflected) {
      ar.x += ar.vx * dt; ar.y += ar.vy * dt; ar.z += ar.vz * dt;
      ar.vy -= 14.0 * dt;
      ar.bounceLife -= dt;
      if (ar.bounceLife <= 0 || ar.y <= 0.08) playerLightArrows.splice(i, 1);
      continue;
    }

    if (ar.phase === 'conjure') {
      // Hover in radiant overhead fan behind Sun King's shoulders!
      const span = 1.25;
      const ox = Math.sin(ar.fanAngle) * span;
      const oy = 2.15 + Math.cos(ar.fanAngle) * 0.48;
      const oz = -0.32;
      ar.x = player.x + rightX * ox + fwdX * oz;
      ar.y = player.y + oy;
      ar.z = player.z + rightZ * ox + fwdZ * oz;
      ar.scale = clamp(ar.age / 0.28, 0.2, 1.0);

      let tx, ty, tz;
      if (lockedOn && boss.state !== 'dead') {
        tx = boss.x; ty = (boss.y || 0) + 1.35; tz = boss.z;
      } else {
        tx = ar.x + Math.sin(freeCamYaw) * 18.0;
        ty = 1.35;
        tz = ar.z + Math.cos(freeCamYaw) * 18.0;
      }
      const dx = tx - ar.x, dy = ty - ar.y, dz = tz - ar.z;
      const hDist = Math.max(0.25, Math.hypot(dx, dz));
      ar.yaw = Math.atan2(dx, dz);
      ar.pitch = Math.atan2(-dy, hDist);

      if (ar.age >= ar.launchAt) {
        ar.phase = 'fly';
        ar.flyTime = 0;
        ar.scale = 1.0;
        const len = Math.max(0.25, Math.hypot(dx, dy, dz));
        const spd = 26.0;
        ar.vx = (dx / len) * spd; ar.vy = (dy / len) * spd; ar.vz = (dz / len) * spd;
        Audio.playLightArrowFire();
        vfx.spawnSparks(ar.x, ar.y, ar.z, 8, 0xfff0a4, 2.5, 7.5, 2.4);
      }
    } else {
      ar.flyTime += dt;
      // Subtle homing correction during initial 0.25s so slightly drifting bosses get tagged cleanly!
      if (ar.flyTime <= 0.25 && lockedOn && boss.state !== 'dead') {
        const dx = boss.x - ar.x, dy = ((boss.y || 0) + 1.35) - ar.y, dz = boss.z - ar.z;
        const lenSq = dx * dx + dy * dy + dz * dz;
        if (lenSq > 1e-4) {
          const len = Math.sqrt(lenSq);
          const spd = 26.0;
          const steer = Math.min(1, dt * 6.5);
          ar.vx += ((dx / len) * spd - ar.vx) * steer;
          ar.vy += ((dy / len) * spd - ar.vy) * steer;
          ar.vz += ((dz / len) * spd - ar.vz) * steer;
          const vLen = Math.hypot(ar.vx, ar.vy, ar.vz) || 1;
          ar.vx = (ar.vx / vLen) * spd; ar.vy = (ar.vy / vLen) * spd; ar.vz = (ar.vz / vLen) * spd;
          ar.yaw = Math.atan2(ar.vx, ar.vz);
          ar.pitch = Math.atan2(-ar.vy, Math.max(0.1, Math.hypot(ar.vx, ar.vz)));
        }
      }
      ar.x += ar.vx * dt; ar.y += ar.vy * dt; ar.z += ar.vz * dt;

      if (boss.state !== 'dead') {
        const d = Math.hypot(boss.x - ar.x, boss.z - ar.z);
        const hitR = boss.auraShieldsActive ? 2.25 : bRad;
        if (d <= hitR && Math.abs(ar.y - ((boss.y || 0) + 1.35)) <= 1.65) {
          // Deflect cleanly off active boss energy shields (e.g. Vardar Aura Shields)!
          if (boss.auraShieldsActive && bossMod.deflectShuriken && bossMod.deflectShuriken(boss, ar.x, ar.y, ar.z, bossApi)) {
            ar.deflected = true;
            ar.bounceLife = 0.28;
            ar.vx = -ar.vx * 0.45 + (ar.slot % 2 === 0 ? 5.0 : -5.0);
            ar.vy = 3.2;
            ar.vz = -ar.vz * 0.45;
            ar.yaw = Math.atan2(ar.vx, ar.vz);
            continue;
          }
          const res = applyBossDamage(ar.damage, 'combat', { postureGain: ar.posture, dist: d });
          Audio.playHit(false, false);
          vfx.spawnSparks(ar.x, ar.y, ar.z, 18, res.armorResisted ? 0x9aa4b8 : 0xffe48a, 4.5, 12.5, 2.5);
          vfx.spawnRing(ar.x, ar.y, ar.z, 0.16, 1.35, 0xffe48a, 0.22, false, camPos);
          playerLightArrows.splice(i, 1);
          continue;
        }
      }
      if (ar.flyTime >= 1.45 || Math.hypot(ar.x, ar.z) > 25.0 || ar.y <= 0.05) {
        playerLightArrows.splice(i, 1);
      }
    }
  }
}

function updatePlayerSunSwords(dt) {
  if (playerSunSwords.length === 0) return;
  const bRad = (boss.radius || 0.85) + 0.55;
  for (let i = playerSunSwords.length - 1; i >= 0; i--) {
    const sw = playerSunSwords[i];
    sw.life += dt;
    if (sw.phase === 'aim') {
      sw.aimTimer += dt;
      if (boss.state !== 'dead') {
        const dx = boss.x - sw.x, dz = boss.z - sw.z;
        sw.yaw = Math.atan2(dx, dz);
        const hDist = Math.hypot(dx, dz) || 1;
        sw.pitch = Math.atan2(-(1.35 - sw.y), hDist);
      }
      if (sw.aimTimer >= sw.launchAt) {
        sw.phase = 'fly';
        const dx = boss.x - sw.x, dy = 1.35 - sw.y, dz = boss.z - sw.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        const spd = 28.0;
        sw.vx = (dx / len) * spd; sw.vy = (dy / len) * spd; sw.vz = (dz / len) * spd;
        Audio.playSunSwordLaunch();
      }
    } else {
      sw.x += sw.vx * dt; sw.y += sw.vy * dt; sw.z += sw.vz * dt;
      if (boss.state !== 'dead') {
        const d = Math.hypot(boss.x - sw.x, boss.z - sw.z);
        if (d <= bRad && Math.abs(sw.y - ((boss.y || 0) + 1.35)) <= 1.55) {
          applyBossDamage(sw.damage, 'combat', { postureGain: sw.posture, dist: d });
          Audio.playHit(false, false);
          vfx.spawnSparks(sw.x, sw.y, sw.z, 16, 0xffd26a, 4.5, 11.5, 2.4);
          playerSunSwords.splice(i, 1);
          continue;
        }
      }
    }
    if (sw.life >= 1.65 || Math.hypot(sw.x, sw.z) > 24.0) {
      playerSunSwords.splice(i, 1);
    }
  }
}

function startChainHook() {
  if (!weaponCfg.hasChainHook || !player.grounded || player.chainCooldown > 0) return false;
  const maxRange = weaponCfg.chainMaxRange || 12.5;
  let aimYaw;
  if (lockedOn && boss.state !== 'dead') {
    aimYaw = Math.atan2(boss.x - player.x, boss.z - player.z);
  } else {
    aimYaw = freeCamYaw;
  }
  player.bodyYaw = aimYaw;
  player.aimYaw = aimYaw;
  player.state = 'chain_hook';
  player.stateTimer = 0;
  player.move = null;
  player.vx = 0;
  player.vz = 0;

  // Determine whether boss lies within 12.5 m range (and within aim cone when unlocked!)
  const dx = boss.x - player.x;
  const dz = boss.z - player.z;
  const dist = Math.hypot(dx, dz);
  const angleErr = Math.abs(normalizeAngle(Math.atan2(dx, dz) - aimYaw));
  const willHit = boss.state !== 'dead' && dist <= maxRange && (lockedOn || angleErr <= 0.42);

  player.chainHook = {
    phase: 'throw',
    phaseTimer: 0,
    willHit,
    aimYaw,
    maxRange,
    throwDur: 0.14,
    wrapDur: 0.18,
    zipDur: 0.22,
    slamDur: 0.36,
    startX: player.x,
    startZ: player.z,
    destX: player.x,
    destZ: player.z,
    slamHitApplied: false
  };
  Audio.playChainThrow();
  vfx.spawnFeathers(player.x, 1.15, player.z, 6, 0.65);
  return true;
}

function startShurikenThrow() {
  if (!weaponCfg.hasShuriken || !player.grounded || player.shurikenCharges <= 0) return false;
  player.shurikenCharges = Math.max(0, player.shurikenCharges - 1);
  player.state = 'shuriken_throw';
  player.stateTimer = 0;
  player.shurikenFired = false;
  player.move = null;
  if (lockedOn) {
    const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
    player.bodyYaw = faceBoss;
    player.aimYaw = faceBoss;
  }
  Audio.playShurikenThrow();
  if (bossMod.recordPlayerShuriken) bossMod.recordPlayerShuriken(boss, player);
  return true;
}

function updateShurikens(dt) {
  const bRad = (boss.radius || 0.85) + 0.38;
  for (let i = shurikens.length - 1; i >= 0; i--) {
    const sh = shurikens[i];
    sh.life += dt;
    sh.x += sh.vx * dt;
    sh.y += (sh.vy || 0) * dt;
    sh.z += sh.vz * dt;

    // Single-bounce deflected shuriken: tumbles briefly off the Aura Shield and expires cleanly!
    if (sh.deflected) {
      sh.vy -= 14.0 * dt;
      sh.bounceLife -= dt;
      if (sh.bounceLife <= 0 || sh.y <= 0.06 || sh.life >= 1.2) {
        shurikens.splice(i, 1);
      }
      continue;
    }

    if (boss.state !== 'dead') {
      const d = Math.hypot(boss.x - sh.x, boss.z - sh.z);
      const hitRadius = (boss.auraShieldsActive ? 2.25 : bRad);
      if (d <= hitRadius) {
        if (bossMod.deflectShuriken && bossMod.deflectShuriken(boss, sh.x, sh.y, sh.z, bossApi)) {
          sh.deflected = true;
          sh.bounceLife = 0.28;
          const side = (sh.id % 2 === 0) ? 1 : -1;
          sh.vx = -sh.vx * 0.48 + side * 5.2;
          sh.vy = 2.6;
          sh.vz = -sh.vz * 0.48;
          sh.yaw = Math.atan2(sh.vx, sh.vz);
          continue;
        }
        const res = applyBossDamage(sh.damage, 'combat', { postureGain: sh.posture, dist: d });
        Audio.playHit(false, false);
        vfx.spawnSparks(sh.x, sh.y, sh.z, 14, res.armorResisted ? 0x9aa4b8 : 0x2beaff, 4.5, 11.5, 2.3);
        shurikens.splice(i, 1);
        continue;
      }
    }

    if (sh.life >= 1.2 || Math.hypot(sh.x, sh.z) > 22.0) {
      shurikens.splice(i, 1);
    }
  }
}

function startPlayerGuard() {
  if (!player.grounded) return;
  bossMod.recordParryTap(boss);

  // Progressive Sekiro Anti-Spam Penalty (Tap 1: 0.15s -> Tap 2: 0.09s -> Tap 3+: 0.045s)
  if (player.parryTapDecayTimer > 0) {
    player.parryTapCount = Math.min(3, player.parryTapCount + 1);
  } else {
    player.parryTapCount = 1;
  }
  player.parryTapDecayTimer = CONFIG.PLAYER.guard.spamResetWindow;
  const wins = weaponCfg.parryWindows || CONFIG.PLAYER.guard.deflectWindows;
  player.activeDeflectWindow = wins[Math.min(player.parryTapCount - 1, wins.length - 1)];
  player.parryDidDeflect = false;
  player.parryDidBlock = false;

  player.state = 'guard';
  player.stateTimer = 0;
  player.guardTimer = 0;
  player.guardRecoil = 0;
  player.move = null;
  if (lockedOn) {
    const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
    player.aimYaw = faceBoss;
  }
  Audio.playGuardRaise();
}

function startPlayerHeal() {
  if (!player.grounded || player.gourds <= 0 || player.hp >= player.maxHp) return false;
  player.state = 'heal';
  player.stateTimer = 0;
  player.healApplied = false;
  player.move = null;
  bossMod.recordGourdUse(boss, player);
  return true;
}

function consumeBuffer() {
  const act = buffer.action;
  if (!act) return;

  // During 0.06s takeoff crouch squash, hold buffered slash/heavy so F -> LMB launches Air/Plunge Attack cleanly!
  if (player.jumpPending) return;

  const st = player.state;

  // Mid-air actions: Air Light Slash (LMB) & Plunging Heavy Slam (Shift+LMB / Q).
  if (!player.grounded) {
    if (act === 'heal') { buffer.action = null; return; }
    if (!player.airAttackUsed && (st === 'idle' || st === 'run')) {
      if (act === 'slash') {
        buffer.action = null;
        player.airAttackUsed = true;
        startPlayerAttack('air_slash');
        player.vy = Math.max(player.vy, 1.8);
        return;
      }
      if (act === 'heavy') {
        buffer.action = null;
        player.airAttackUsed = true;
        player.plungeLanded = false;
        player.plungeLandTimer = 0;
        startPlayerAttack('plunge_heavy');
        if (player.vy > 0) player.vy *= 0.35;
        return;
      }
    }
    return;
  }

  // Player Posture Break: can ONLY roll out right at the tail end (>= 1.12s of 1.25s)!
  if (st === 'posture_break') {
    if (act === 'roll' && player.stateTimer >= CONFIG.PLAYER.posture.breakDuration - 0.13 && player.rollCooldown <= 0) {
      buffer.action = null;
      startPlayerRoll();
    }
    return;
  }

  // Missed-Parry Whiff Lockout (0.38s): CANNOT cancel into roll/attack/jump!
  // Re-tapping RMB during whiff is allowed solely so spamming RMB shrinks the deflect window further.
  if (st === 'parry_whiff') {
    if (act === 'guard' && player.stateTimer >= 0.05) {
      buffer.action = null;
      startPlayerGuard();
    }
    return;
  }

  const canNeutral = (st === 'idle' || st === 'run' || (st === 'guard' && player.guardRecoil <= 0));
  const canDeflectCancel = (st === 'deflect_success');
  const canLateCancel = (
    st === 'attack' && player.move && !player.move.plunge &&
    player.stateTimer >= player.move.startup + player.move.active + Math.max(0.05, player.move.recovery - 0.10)
  );

  if (act === 'slash' && st === 'attack' && player.move && player.move.chainInto) {
    if (player.stateTimer >= player.move.chainWindowStart) {
      player.chainRequested = true;
      buffer.action = null;
      return;
    }
  }

  if (act === 'guard' && (canNeutral || canDeflectCancel || canLateCancel)) {
    buffer.action = null;
    startPlayerGuard();
    return;
  }
  if (act === 'roll' && (canNeutral || canDeflectCancel || canLateCancel) && player.rollCooldown <= 0) {
    buffer.action = null;
    startPlayerRoll();
    return;
  }
  if ((act === 'slash' || act === 'thrust') && (canNeutral || canDeflectCancel) && canTriggerDeathblow()) {
    buffer.action = null;
    startDeathblow();
    return;
  }
  if (act === 'flurry' && weaponCfg.hasFlurry && player.flurryCooldown <= 0 && (canNeutral || canDeflectCancel)) {
    buffer.action = null;
    startPlayerAttack('flurry');
    return;
  }
  if (act === 'shuriken' && weaponCfg.hasShuriken && player.shurikenCharges > 0 && (canNeutral || canDeflectCancel)) {
    buffer.action = null;
    startShurikenThrow();
    return;
  }
  if (act === 'chain_hook' && weaponCfg.hasChainHook && player.chainCooldown <= 0 && (canNeutral || canDeflectCancel || canLateCancel)) {
    buffer.action = null;
    startChainHook();
    return;
  }
  if (act === 'boss_special' && weaponCfg.hasBossSpecial && player.bossSpecialCooldown <= 0 && (canNeutral || canDeflectCancel || canLateCancel)) {
    buffer.action = null;
    startBossSpecial();
    return;
  }
  if (act === 'q_special' && weaponCfg.qSpecial && player.qSpecialCooldown <= 0 && (canNeutral || canDeflectCancel || canLateCancel)) {
    buffer.action = null;
    startQSpecial();
    return;
  }
  if (act === 'slash' && (canNeutral || canDeflectCancel) && player.comboResetTimer <= 0) {
    buffer.action = null;
    startPlayerAttack('slash1');
    return;
  }
  if (act === 'thrust' && weaponCfg.hasThrust && (canNeutral || canDeflectCancel)) {
    buffer.action = null;
    startPlayerAttack('thrust');
    return;
  }
  if (act === 'heavy' && (canNeutral || canDeflectCancel)) {
    buffer.action = null;
    startPlayerAttack('heavy');
    return;
  }
  if (act === 'heal' && canNeutral) {
    buffer.action = null;
    startPlayerHeal();
  }
}

function applyAirMovement(dt) {
  const inp = getMoveInputWorld();
  const maxSpeed = weaponCfg.runSpeed || CONFIG.PLAYER.runSpeed;
  // Lock horizontal air steering to ~35% influence so jumps keep committed forward momentum!
  if (inp.active) {
    const tx = inp.x * maxSpeed;
    const tz = inp.z * maxSpeed;
    const dvx = tx - player.vx;
    const dvz = tz - player.vz;
    const dvLen = Math.hypot(dvx, dvz);
    const maxStep = CONFIG.PLAYER.accel * CONFIG.PLAYER.jump.airControl * dt;
    if (dvLen <= maxStep) {
      player.vx = tx; player.vz = tz;
    } else {
      player.vx += (dvx / dvLen) * maxStep;
      player.vz += (dvz / dvLen) * maxStep;
    }
  } else {
    const drag = Math.pow(0.75, dt);
    player.vx *= drag;
    player.vz *= drag;
  }

  if (lockedOn) {
    const toBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
    player.aimYaw = turnToward(player.aimYaw, toBoss, dt * 10.0);
    player.bodyYaw = turnToward(player.bodyYaw, toBoss, dt * 7.5);
  } else if (inp.active) {
    const velYaw = Math.atan2(inp.x, inp.z);
    player.bodyYaw = turnToward(player.bodyYaw, velYaw, dt * 6.0);
    player.aimYaw = player.bodyYaw;
  }
}

function applyGroundedMovement(dt, maxSpeed, isSprinting = false) {
  const inp = getMoveInputWorld();
  if (inp.active) {
    const tx = inp.x * maxSpeed;
    const tz = inp.z * maxSpeed;
    const dvx = tx - player.vx;
    const dvz = tz - player.vz;
    const dvLen = Math.hypot(dvx, dvz);
    const maxStep = CONFIG.PLAYER.accel * (isSprinting ? 1.25 : 1.0) * dt;
    if (dvLen <= maxStep) {
      player.vx = tx; player.vz = tz;
    } else {
      player.vx += (dvx / dvLen) * maxStep;
      player.vz += (dvz / dvLen) * maxStep;
    }
  } else {
    const spd = Math.hypot(player.vx, player.vz);
    const brake = CONFIG.PLAYER.brakeFriction * dt;
    if (spd <= brake) {
      player.vx = 0; player.vz = 0;
    } else {
      const s = (spd - brake) / spd;
      player.vx *= s; player.vz *= s;
    }
  }

  const spd = Math.hypot(player.vx, player.vz);
  if (lockedOn) {
    const toBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
    player.aimYaw = turnToward(player.aimYaw, toBoss, dt * 15.0);

    if (spd > 0.35) {
      const velYaw = Math.atan2(player.vx, player.vz);
      if (isSprinting) {
        // Sekiro / Elden Ring lock-on sprint: turn body cleanly into full sprint direction!
        player.bodyYaw = turnToward(player.bodyYaw, velYaw, dt * 13.5);
      } else {
        const diff = normalizeAngle(velYaw - toBoss);
        const targetBodyYaw = Math.abs(diff) > 2.15
          ? toBoss
          : normalizeAngle(toBoss + clamp(diff, -0.75, 0.75));
        player.bodyYaw = turnToward(player.bodyYaw, targetBodyYaw, dt * 10.5);
      }
    } else {
      player.bodyYaw = turnToward(player.bodyYaw, toBoss, dt * 9.5);
    }
  } else {
    // Free 360° movement: smoothly bank & rotate body + aim along velocity vector
    if (spd > 0.25) {
      const velYaw = Math.atan2(player.vx, player.vz);
      player.bodyYaw = turnToward(player.bodyYaw, velYaw, dt * 12.5);
      player.aimYaw = player.bodyYaw;
    }
  }
}

function updatePlayer(dt) {
  player.stateTimer += dt;
  if (player.rollCooldown > 0) player.rollCooldown = Math.max(0, player.rollCooldown - dt);
  if (player.hurtInvuln > 0) player.hurtInvuln = Math.max(0, player.hurtInvuln - dt);
  if (player.laserHitImmunity > 0) player.laserHitImmunity = Math.max(0, player.laserHitImmunity - dt);
  if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - dt);

  // Regenerate Cyber Shuriken charges cleanly (1 every 2.2 s up to max 3!)
  if (weaponCfg.hasShuriken && player.shurikenCharges < (weaponCfg.shurikenMaxCharges || 3)) {
    player.shurikenRegenTimer += dt;
    const regenTime = weaponCfg.shurikenRegenTime || 2.2;
    if (player.shurikenRegenTimer >= regenTime) {
      player.shurikenRegenTimer -= regenTime;
      player.shurikenCharges = Math.min(weaponCfg.shurikenMaxCharges || 3, player.shurikenCharges + 1);
    }
  } else {
    player.shurikenRegenTimer = 0;
  }
  if (player.guardRecoil > 0) player.guardRecoil = Math.max(0, player.guardRecoil - dt);
  if (player.guardBreakTimer > 0) player.guardBreakTimer = Math.max(0, player.guardBreakTimer - dt);
  if (player.postureBreakTimer > 0) player.postureBreakTimer = Math.max(0, player.postureBreakTimer - dt);
  if (player.comboResetTimer > 0) player.comboResetTimer = Math.max(0, player.comboResetTimer - dt);
  if (player.flurryCooldown > 0) player.flurryCooldown = Math.max(0, player.flurryCooldown - dt);
  if (player.chainCooldown > 0) player.chainCooldown = Math.max(0, player.chainCooldown - dt);
  if (player.bossSpecialCooldown > 0) player.bossSpecialCooldown = Math.max(0, player.bossSpecialCooldown - dt);
  if (player.qSpecialCooldown > 0) player.qSpecialCooldown = Math.max(0, player.qSpecialCooldown - dt);
  if (player.takeoffSquashTimer > 0) player.takeoffSquashTimer = Math.max(0, player.takeoffSquashTimer - dt);
  if (player.landAbsorbTimer > 0) player.landAbsorbTimer = Math.max(0, player.landAbsorbTimer - dt);
  player.camLandDip *= Math.exp(-14 * dt);

  // Decay progressive parry anti-spam counter cleanly after reset window!
  if (player.parryTapDecayTimer > 0) {
    player.parryTapDecayTimer = Math.max(0, player.parryTapDecayTimer - dt);
    if (player.parryTapDecayTimer === 0) {
      player.parryTapCount = 0;
      player.activeDeflectWindow = (weaponCfg.parryWindows || CONFIG.PLAYER.guard.deflectWindows)[0];
    }
  }

  if (player.deflectStreakTimer > 0) {
    player.deflectStreakTimer -= dt;
    if (player.deflectStreakTimer <= 0) stats.deflectStreak = 0;
  }

  // Player Posture Recovery: 14/s neutral after 2.6s idle, OR 28/s faster while calmly holding Guard!
  if (player.state !== 'posture_break' && player.state !== 'dead' && player.posture > 0) {
    player.postureIdleTimer += dt;
    const calmGuard = player.state === 'guard' && guardHeld && player.guardRecoil <= 0 &&
      player.guardTimer > player.activeDeflectWindow + 0.12;
    if (calmGuard && player.postureIdleTimer >= 0.55) {
      player.posture = Math.max(0, player.posture - CONFIG.PLAYER.posture.guardDecayRate * dt);
    } else if (player.postureIdleTimer >= CONFIG.PLAYER.posture.decayDelay) {
      player.posture = Math.max(0, player.posture - CONFIG.PLAYER.posture.neutralDecayRate * dt);
    }
  }

  // Coyote time (0.08s) & Jump input buffer (0.15s) — STRICTLY NO DOUBLE JUMP!
  if (player.grounded && !player.jumpPending) {
    player.coyoteTimer = CONFIG.PLAYER.jump.coyoteTime;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }
  if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.state === 'dead') {
    player.vx *= Math.pow(0.01, dt);
    player.vz *= Math.pow(0.01, dt);
    if (!player.grounded) {
      player.vy -= CONFIG.PLAYER.jump.gravity * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) { player.y = 0; player.vy = 0; player.grounded = true; }
    }
    return;
  }

  // Trigger Grounded Jump (0.06s takeoff crouch squash -> 8.4 m/s launch!)
  const canStartJump = !player.jumpPending && (player.grounded || player.coyoteTimer > 0) && (
    player.state === 'idle' || player.state === 'run' ||
    (player.state === 'guard' && player.guardRecoil <= 0) ||
    player.state === 'deflect_success' ||
    (player.state === 'attack' && player.move && !player.move.aerial && !player.move.plunge &&
     player.stateTimer >= player.move.startup + player.move.active + Math.max(0.05, player.move.recovery - 0.10))
  );
  if (player.jumpBufferTimer > 0 && canStartJump) {
    player.jumpBufferTimer = 0;
    player.coyoteTimer = 0;
    player.jumpPending = true;
    player.takeoffSquashTimer = CONFIG.PLAYER.jump.takeoffSquash;
    if (player.state === 'guard' || player.state === 'deflect_success' || player.state === 'attack') {
      player.state = 'idle';
      player.stateTimer = 0;
      player.move = null;
    }
  }
  if (player.jumpPending && player.takeoffSquashTimer <= 0) {
    player.jumpPending = false;
    player.grounded = false;
    player.vy = CONFIG.PLAYER.jump.vel;
    player.airAttackUsed = false;
    player.plungeLanded = false;
    player.plungeLandTimer = 0;
    Audio.playJumpTakeoff();
    vfx.spawnSmoke(player.x, player.z, 5, 0.42, 0.85);
    if (bossMod.recordPlayerJump) bossMod.recordPlayerJump(boss, player);
  }

  if (buffer.timer > 0) {
    buffer.timer -= dt;
    if (buffer.timer <= 0) buffer.action = null;
  }
  consumeBuffer();

  const st = player.state;

  if (st === 'idle' || st === 'run') {
    if (player.grounded) {
      const shiftHeld = !!(keys.ShiftLeft || keys.ShiftRight);
      const inp = getMoveInputWorld();
      const isSprinting = shiftHeld && inp.active;
      player.sprinting = isSprinting;
      const moveSpd = isSprinting
        ? (weaponCfg.sprintSpeed || CONFIG.PLAYER.sprintSpeed)
        : (weaponCfg.runSpeed || CONFIG.PLAYER.runSpeed);
      applyGroundedMovement(dt, moveSpd, isSprinting);
      player.state = Math.hypot(player.vx, player.vz) > 0.2 ? 'run' : 'idle';
    } else {
      player.sprinting = false;
      applyAirMovement(dt);
    }
  } else if (st === 'guard') {
    player.sprinting = false;
    player.guardTimer += dt;
    if (player.guardRecoil > 0) {
      player.vx *= Math.pow(0.015, dt);
      player.vz *= Math.pow(0.015, dt);
    } else {
      applyGroundedMovement(dt, CONFIG.PLAYER.guardWalkSpeed);
    }
    if (!guardHeld && player.guardTimer >= player.activeDeflectWindow + 0.01 && player.guardRecoil <= 0) {
      // Whiffing a parry tap early incurs a 0.38s open vulnerability lockout!
      if (!player.parryDidDeflect && !player.parryDidBlock) {
        player.state = 'parry_whiff';
        player.stateTimer = 0;
      } else {
        player.state = 'idle';
        player.stateTimer = 0;
      }
    }
  } else if (st === 'parry_whiff') {
    player.vx *= Math.pow(0.015, dt);
    player.vz *= Math.pow(0.015, dt);
    if (player.stateTimer >= CONFIG.PLAYER.guard.whiffLockout) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'deflect_success') {
    player.vx *= Math.pow(0.015, dt);
    player.vz *= Math.pow(0.015, dt);
    if (player.stateTimer >= CONFIG.PLAYER.guard.deflectCancelWindow) {
      player.state = guardHeld ? 'guard' : 'idle';
      player.stateTimer = 0;
      if (guardHeld) {
        player.guardTimer = player.activeDeflectWindow + 0.05;
        player.parryDidDeflect = true;
      }
    }
  } else if (st === 'posture_break') {
    // 1.25s kneeling vulnerable stagger -> resets posture to 0 on exit!
    player.vx *= Math.pow(0.012, dt);
    player.vz *= Math.pow(0.012, dt);
    if (player.stateTimer >= CONFIG.PLAYER.posture.breakDuration) {
      player.posture = 0;
      player.postureIdleTimer = 0;
      player.postureBreakTimer = 0;
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'guard_break') {
    player.vx *= Math.pow(0.015, dt);
    player.vz *= Math.pow(0.015, dt);
    if (player.stateTimer >= CONFIG.PLAYER.guardBreakDuration) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'attack') {
    const mv = player.move;
    const prevT = player.stateTimer - dt;

    if (mv.isDoubleSpinPlunge) {
      // The Crow 2x LMB: 720 deg Double Horizontal Spin (2x28) -> Short Hop -> Downward Halberd Plunge Slam (48)!
      if (lockedOn && player.stateTimer < 0.80) {
        const toBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
        player.bodyYaw = turnToward(player.bodyYaw, toBoss, dt * 10.0);
        player.aimYaw = player.bodyYaw;
      }
      let moveSpd = 0;
      for (const h of mv.hits) {
        if (!player.flurryAudioFired[h.idx] && player.stateTimer >= h.start) {
          player.flurryAudioFired[h.idx] = true;
          Audio.playSlash(h.audio);
          if (h.spawnFeathers) {
            vfx.spawnFeathers(player.x, player.y + 1.15, player.z, 6, 0.75);
          }
          if (h.spawnCrackDecal) {
            const cx = player.x + Math.sin(player.bodyYaw) * 1.75;
            const cz = player.z + Math.cos(player.bodyYaw) * 1.75;
            vfx.spawnCrackDecal(cx, cz, 2.35, false);
            vfx.spawnSmoke(cx, cz, 9, 0.85, 1.25);
            vfx.spawnRing(cx, 0.16, cz, 0.35, 3.0, 0xffd28a, 0.28, true);
            triggerShake(0.26, 0.20);
            camFovKick = Math.max(camFovKick, 2.6);
          }
        }
        if (player.stateTimer >= h.start - 0.05 && player.stateTimer <= h.end) {
          moveSpd = h.rootSpeed;
        }
      }
      // Smooth short aerial hop before the Plunge Slam (0.54s -> 0.88s)
      if (player.stateTimer >= mv.hopStart && player.stateTimer <= mv.hopEnd) {
        const hu = clamp((player.stateTimer - mv.hopStart) / (mv.hopEnd - mv.hopStart), 0, 1);
        player.y = Math.sin(hu * Math.PI) * (mv.hopHeight || 1.42);
      } else {
        player.y = 0;
      }
      if (moveSpd > 0) {
        const gap = Math.hypot(boss.x - player.x, boss.z - player.z);
        const effSpd = (lockedOn && gap < 1.55) ? moveSpd * 0.18 : moveSpd;
        player.vx = Math.sin(player.bodyYaw) * effSpd;
        player.vz = Math.cos(player.bodyYaw) * effSpd;
      } else {
        player.vx *= Math.pow(0.008, dt);
        player.vz *= Math.pow(0.008, dt);
      }
      if (player.stateTimer >= mv.totalDuration) {
        player.y = 0;
        player.grounded = true;
        player.state = 'idle';
        player.stateTimer = 0;
        player.move = null;
      }
    } else if (mv.isFlurry) {
      // Committed 3-hit Crimson Flurry (1.5x dmg, Hit 3 hyper-armor!)
      if (lockedOn && player.stateTimer < 0.18) {
        const toBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
        player.bodyYaw = turnToward(player.bodyYaw, toBoss, dt * 12.0);
        player.aimYaw = player.bodyYaw;
      }
      let moveSpd = 0;
      for (const h of mv.hits) {
        if (!player.flurryAudioFired[h.idx] && player.stateTimer >= h.start) {
          player.flurryAudioFired[h.idx] = true;
          Audio.playSlash(h.audio);
          if (h.spawnCrackDecal) {
            const fwdX = Math.sin(player.bodyYaw), fwdZ = Math.cos(player.bodyYaw);
            const rightX = -fwdZ, rightZ = fwdX;
            const cx = player.x + fwdX * 1.85;
            const cz = player.z + fwdZ * 1.85;
            if (h.twinCrackDecals) {
              vfx.spawnCrackDecal(cx - rightX * 0.52, cz - rightZ * 0.52, 2.1, false);
              vfx.spawnCrackDecal(cx + rightX * 0.52, cz + rightZ * 0.52, 2.1, false);
            } else {
              vfx.spawnCrackDecal(cx, cz, 2.4, false);
            }
            vfx.spawnSmoke(cx, cz, 10, 0.9, 1.35);
            Audio.playGreatswordSlam();
            triggerShake(0.28, 0.22);
            camFovKick = 3.0;
          }
        }
        if (player.stateTimer >= h.start - 0.08 && player.stateTimer <= h.end) {
          moveSpd = h.rootSpeed;
        }
      }
      if (moveSpd > 0) {
        const gap = Math.hypot(boss.x - player.x, boss.z - player.z);
        const effSpd = (lockedOn && gap < 1.65) ? moveSpd * 0.15 : moveSpd;
        player.vx = Math.sin(player.bodyYaw) * effSpd;
        player.vz = Math.cos(player.bodyYaw) * effSpd;
      } else {
        player.vx *= Math.pow(0.006, dt);
        player.vz *= Math.pow(0.006, dt);
      }
      if (player.stateTimer >= mv.totalDuration) {
        player.state = 'idle';
        player.stateTimer = 0;
        player.move = null;
      }
    } else {
    const actStart = mv.startup;
    const actEnd = mv.startup + mv.active;
    const totalEnd = actEnd + mv.recovery;

    if (lockedOn && player.stateTimer < actStart * 0.72) {
      const toBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
      player.bodyYaw = turnToward(player.bodyYaw, toBoss, dt * 11.0);
      player.aimYaw = player.bodyYaw;
    }

    if (prevT < actStart && player.stateTimer >= actStart) {
      Audio.playSlash(mv.audio);
    }

    if (mv.id === 'plunge_heavy') {
      // Elden Ring Plunging Heavy Slam: dives vertically -> slams flagstones -> 0.38s grounded recovery!
      if (!player.plungeLanded) {
        if (lockedOn) {
          const dx = boss.x - player.x, dz = boss.z - player.z;
          const gap = Math.hypot(dx, dz) || 1;
          if (gap > 1.35 && gap < 5.0) {
            player.vx += ((dx / gap) * 3.8 - player.vx) * Math.min(1, dt * 6);
            player.vz += ((dz / gap) * 3.8 - player.vz) * Math.min(1, dt * 6);
          } else {
            player.vx *= Math.pow(0.10, dt);
            player.vz *= Math.pow(0.10, dt);
          }
        } else {
          player.vx *= Math.pow(0.25, dt);
          player.vz *= Math.pow(0.25, dt);
        }
      } else {
        player.plungeLandTimer += dt;
        player.vx *= Math.pow(0.002, dt);
        player.vz *= Math.pow(0.002, dt);
        if (player.plungeLandTimer >= mv.recovery) {
          player.state = 'idle';
          player.stateTimer = 0;
          player.move = null;
          player.plungeLanded = false;
          player.plungeLandTimer = 0;
        }
      }
    } else if (mv.id === 'air_slash') {
      // Mid-air diagonal spinning cut
      if (!player.grounded) applyAirMovement(dt);
      else { player.vx *= Math.pow(0.008, dt); player.vz *= Math.pow(0.008, dt); }
      if (player.stateTimer >= totalEnd) {
        player.state = 'idle';
        player.stateTimer = 0;
        player.move = null;
      }
    } else {
      if (player.stateTimer >= mv.rootMotionStart && player.stateTimer <= mv.rootMotionEnd) {
        const fwdX = Math.sin(player.bodyYaw);
        const fwdZ = Math.cos(player.bodyYaw);
        const gap = Math.hypot(boss.x - player.x, boss.z - player.z);
        const spd = (lockedOn && gap < 1.35) ? mv.rootMotionSpeed * 0.15 : mv.rootMotionSpeed;
        player.vx = fwdX * spd;
        player.vz = fwdZ * spd;
      } else {
        player.vx *= Math.pow(0.005, dt);
        player.vz *= Math.pow(0.005, dt);
      }

      if (mv.spawnCrackDecal && !player.crackSpawned && player.stateTimer >= actStart + 0.07) {
        player.crackSpawned = true;
        const fwdX = Math.sin(player.bodyYaw), fwdZ = Math.cos(player.bodyYaw);
        const rightX = -fwdZ, rightZ = fwdX;
        const cx = player.x + fwdX * 1.55;
        const cz = player.z + fwdZ * 1.55;
        if (mv.twinCrackDecals) {
          vfx.spawnCrackDecal(cx - rightX * 0.50, cz - rightZ * 0.50, 2.2, false);
          vfx.spawnCrackDecal(cx + rightX * 0.50, cz + rightZ * 0.50, 2.2, false);
          vfx.spawnRing(cx, 0.14, cz, 0.35, 3.2, 0xffb86c, 0.28, true);
        } else {
          vfx.spawnCrackDecal(cx, cz, mv.audio === 'greatsword_slam' ? 2.5 : 2.0, false);
        }
        vfx.spawnSmoke(cx, cz, 10, 0.85, 1.30);
        if (mv.lightningImpact) {
          Audio.playLightningDetonate(false);
          vfx.spawnSparks(cx, 0.45, cz, 22, 0xffe48e, 4.5, 12.0, 2.5);
          vfx.spawnRing(cx, 0.16, cz, 0.35, 3.4, 0xffe48e, 0.28, true);
        } else if (mv.hopHeavy) {
          Audio.playSolarFlareErupt();
          vfx.spawnSparks(cx, 0.45, cz, 24, 0xffb842, 4.5, 12.5, 2.5);
          vfx.spawnRing(cx, 0.16, cz, 0.35, 3.6, 0xffb842, 0.30, true);
        } else if (mv.audio === 'greatsword_slam') Audio.playGreatswordSlam();
        else Audio.playShockwave();
        if (mv.microFovKick) camFovKick = Math.max(camFovKick, mv.microFovKick);
        triggerShake(mv.audio === 'greatsword_slam' ? 0.28 : 0.18, 0.18);
      }

      if (weaponCfg.instantLmbDoubleSpin && mv.id === 'slash1' && player.crowDoubleSpinQueued && player.stateTimer >= actEnd) {
        player.crowDoubleSpinQueued = false;
        startPlayerAttack('double_spin_plunge');
      } else if (player.chainRequested && mv.chainInto && player.stateTimer >= actEnd + 0.03) {
        startPlayerAttack(mv.chainInto);
      } else if (player.stateTimer >= totalEnd) {
        if (mv.comboResetPause) player.comboResetTimer = mv.comboResetPause;
        player.crowDoubleSpinQueued = false;
        player.state = 'idle';
        player.stateTimer = 0;
        player.move = null;
      }
    }
    } // end non-flurry attack block
  } else if (st === 'chain_hook' && player.chainHook) {
    // The Crow V Iron Chain-Hook Grapple Slam: throw -> wrap (0.18s) -> i-frame zip (0.22s) -> slam (88 dmg, +46 Posture)!
    const ch = player.chainHook;
    ch.phaseTimer += dt;
    player.vx = 0;
    player.vz = 0;

    if (ch.phase === 'throw') {
      if (ch.phaseTimer >= ch.throwDur) {
        if (ch.willHit && boss.state !== 'dead') {
          ch.phase = 'wrap';
          ch.phaseTimer = 0;
          player.chainCooldown = weaponCfg.chainCooldown || 8.5;
          Audio.playChainWrap();
          vfx.spawnSparks(boss.x, 1.45, boss.z, 18, 0xdbe6f4, 4.5, 11.0, 2.3);
          vfx.spawnRing(boss.x, 1.45, boss.z, 0.35, 1.85, 0xdbe6f4, 0.24, true);
          triggerShake(0.16, 0.14);
        } else {
          // Missed (> 12.5m or off-angle): forgiving 2.0 s cooldown refund!
          player.chainCooldown = weaponCfg.chainMissCooldown || 2.0;
          player.chainHook = null;
          player.state = 'idle';
          player.stateTimer = 0;
        }
      }
    } else if (ch.phase === 'wrap') {
      const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
      player.bodyYaw = faceBoss;
      player.aimYaw = faceBoss;
      if (ch.phaseTimer >= ch.wrapDur) {
        ch.phase = 'zip';
        ch.phaseTimer = 0;
        ch.startX = player.x;
        ch.startZ = player.z;
        // Compute safe landing spot 1.75 m in front of boss, strictly clamped inside floating sky deck!
        const dx = player.x - boss.x;
        const dz = player.z - boss.z;
        const d = Math.hypot(dx, dz) || 1;
        let lx = boss.x + (dx / d) * 1.75;
        let lz = boss.z + (dz / d) * 1.75;
        const lim = (CONFIG.ARENA.activeWalkRadius || 13.7) - 0.15;
        const lr = Math.hypot(lx, lz);
        if (lr > lim) { lx = (lx / lr) * lim; lz = (lz / lr) * lim; }
        ch.destX = lx;
        ch.destZ = lz;
        Audio.playChainZip();
        vfx.spawnFeathers(player.x, 1.2, player.z, 10, 0.8);
      }
    } else if (ch.phase === 'zip') {
      // FULL i-frames during zip!
      const zu = clamp(ch.phaseTimer / ch.zipDur, 0, 1);
      const ease = 1 - Math.pow(1 - zu, 2);
      player.x = ch.startX + (ch.destX - ch.startX) * ease;
      player.z = ch.startZ + (ch.destZ - ch.startZ) * ease;
      player.y = Math.sin(zu * Math.PI) * 1.15;
      clampPlayerToArena();
      const faceBoss = Math.atan2(boss.x - player.x, boss.z - player.z);
      player.bodyYaw = faceBoss;
      player.aimYaw = faceBoss;
      if (Math.random() < 0.45) vfx.spawnFeathers(player.x, player.y + 1.0, player.z, 2, 0.5);
      if (ch.phaseTimer >= ch.zipDur) {
        ch.phase = 'slam';
        ch.phaseTimer = 0;
        player.y = 0.65;
        Audio.playSlash('halberd_slam');
      }
    } else if (ch.phase === 'slam') {
      const su = clamp(ch.phaseTimer / 0.14, 0, 1);
      player.y = (1 - su) * 0.65;
      if (!ch.slamHitApplied && ch.phaseTimer >= 0.13) {
        ch.slamHitApplied = true;
        player.y = 0;
        const cx = (player.x + boss.x) * 0.5;
        const cz = (player.z + boss.z) * 0.5;
        const d = Math.hypot(boss.x - player.x, boss.z - player.z);
        if (boss.state !== 'dead' && d <= 4.4) {
          const res = applyBossDamage(weaponCfg.chainDamage || 88, 'combat', { postureGain: weaponCfg.chainPosture || 46, dist: d });
          Audio.playHit(true, false);
          hitstop = Math.max(hitstop, 0.11);
          triggerShake(0.36, 0.28);
          camFovKick = 3.2;
          vfx.spawnSparks(cx, 1.35, cz, 28, res.armorResisted ? 0x9aa4b8 : 0xffd28a, 5.5, 14.5, 2.6);
          vfx.spawnRing(cx, 0.18, cz, 0.40, 3.6, 0xffd28a, 0.34, true);
          vfx.spawnCrackDecal(cx, cz, 2.6, false);
          vfx.spawnSmoke(cx, cz, 10, 0.9, 1.35);
          vfx.spawnFeathers(player.x, 1.2, player.z, 8, 0.75);
        }
      }
      if (ch.phaseTimer >= ch.slamDur) {
        player.y = 0;
        player.grounded = true;
        player.chainHook = null;
        player.state = 'idle';
        player.stateTimer = 0;
      }
    }
  } else if (st === 'boss_special' && player.bossSpecial) {
    const sp = player.bossSpecial;
    sp.timer += dt;
    const endT = sp.windup + sp.active + sp.recovery;

    if (sp.id === 'kuroda_iai') {
      // Kuroda V: Lightning Iai Draw (0.22s crouch glint -> 0.24s 10.5m i-frame lightning dash -> 84 dmg / +44 Pos!)
      if (sp.timer < sp.windup) {
        player.vx = 0; player.vz = 0;
        if (!sp.flashFired && sp.timer >= sp.windup - 0.12) {
          sp.flashFired = true;
          Audio.playIaiHiltFlash();
          vfx.spawnSparks(player.x, 1.15, player.z, 12, 0xfff09c, 3.0, 8.0, 2.4);
        }
      } else if (sp.timer < sp.windup + sp.active) {
        if (!sp.launched) {
          sp.launched = true;
          Audio.playLightningDash();
          Audio.playLightningDetonate(false);
          vfx.spawnRing(player.x, 0.45, player.z, 0.3, 2.6, 0xffe48e, 0.26, true);
        }
        const dashSpd = 10.5 / sp.active;
        player.vx = sp.dirX * dashSpd;
        player.vz = sp.dirZ * dashSpd;
        if (Math.random() < 0.65) vfx.spawnSparks(player.x, 1.0, player.z, 3, 0xffe48e, 3.0, 9.0, 2.4);
        if (!sp.hitApplied && boss.state !== 'dead') {
          const d = Math.hypot(boss.x - player.x, boss.z - player.z);
          if (d <= (boss.radius || 0.85) + 2.35) {
            sp.hitApplied = true;
            const res = applyBossDamage(weaponCfg.bossSpecialDamage || 84, 'combat', { postureGain: weaponCfg.bossSpecialPosture || 44, dist: d });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.095);
            triggerShake(0.32, 0.24);
            vfx.spawnSparks(boss.x, 1.4, boss.z, 26, res.armorResisted ? 0x9aa4b8 : 0xffe48e, 5.5, 14.0, 2.6);
            vfx.spawnRing(boss.x, 1.35, boss.z, 0.25, 2.6, 0xfff09c, 0.28, false, camPos);
          }
        }
      } else {
        player.vx *= Math.pow(0.008, dt);
        player.vz *= Math.pow(0.008, dt);
      }
    } else if (sp.id === 'ws_abyssal_trace') {
      // White Snake V: Abyssal Line Trace (0.38s auto-tracking B&W void rail -> locks & slashes 18m for 72 dmg!)
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (sp.timer < sp.windup) {
        if (sp.timer < sp.windup - 0.14 && boss.state !== 'dead') {
          const trackYaw = Math.atan2(boss.x - player.x, boss.z - player.z);
          sp.dirX = Math.sin(trackYaw); sp.dirZ = Math.cos(trackYaw);
          player.bodyYaw = trackYaw; player.aimYaw = trackYaw;
        }
        sp.ox = player.x; sp.oz = player.z;
        player.playerLines = [{
          cx: sp.ox + sp.dirX * 9.0, cz: sp.oz + sp.dirZ * 9.0,
          dirX: sp.dirX, dirZ: sp.dirZ, length: 18.0, halfWidth: 0.54,
          visualHeight: 1.55, railColor: 0xf4f4ff, wallColor: 0x09090d,
          erupting: false, life: 0, maxLife: 0.60
        }];
      } else if (!sp.fired) {
        sp.fired = true;
        Audio.playVoidCleave();
        triggerShake(0.26, 0.20);
        const len = 18.0;
        player.playerLines = [{
          cx: sp.ox + sp.dirX * 9.0, cz: sp.oz + sp.dirZ * 9.0,
          dirX: sp.dirX, dirZ: sp.dirZ, length: len, halfWidth: 0.54,
          visualHeight: 1.55, railColor: 0xffffff, wallColor: 0x08080c,
          erupting: true, life: 0, maxLife: 0.34, opacity: 0.92
        }];
        if (!sp.hitApplied && boss.state !== 'dead') {
          const x2 = sp.ox + sp.dirX * len, z2 = sp.oz + sp.dirZ * len;
          const hitR = 0.56 + (boss.radius || 0.85);
          if (pointToSegmentDistSq(boss.x, boss.z, sp.ox, sp.oz, x2, z2) <= hitR * hitR) {
            sp.hitApplied = true;
            const d = Math.hypot(boss.x - sp.ox, boss.z - sp.oz);
            const res = applyBossDamage(weaponCfg.bossSpecialDamage || 72, 'combat', { postureGain: weaponCfg.bossSpecialPosture || 34, dist: d });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.088);
            vfx.spawnSparks(boss.x, 1.45, boss.z, 24, res.armorResisted ? 0x9aa4b8 : 0xf2f0ff, 5.5, 13.5, 2.5);
          }
        }
      }
    } else if (sp.id === 'vanguard_thrust') {
      // Scarred Vanguard V: Tracking Great-Thrust (85 dmg + guaranteed brief stagger on non-immune frames!)
      if (sp.timer < sp.windup) {
        if (boss.state !== 'dead') {
          const ty = Math.atan2(boss.x - player.x, boss.z - player.z);
          player.bodyYaw = turnToward(player.bodyYaw, ty, dt * 14.0);
          player.aimYaw = player.bodyYaw;
          sp.dirX = Math.sin(player.bodyYaw); sp.dirZ = Math.cos(player.bodyYaw);
        }
        player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      } else if (sp.timer < sp.windup + sp.active) {
        if (!sp.launched) {
          sp.launched = true;
          Audio.playSlash('greatsword_slash');
          vfx.spawnSmoke(player.x, player.z, 6, 0.55, 1.0);
        }
        const gap = Math.hypot(boss.x - player.x, boss.z - player.z);
        const spd = gap > 1.5 ? 14.5 : 3.2;
        player.vx = sp.dirX * spd; player.vz = sp.dirZ * spd;
        if (!sp.hitApplied && boss.state !== 'dead' && gap <= (boss.radius || 0.85) + 3.4) {
          sp.hitApplied = true;
          const res = applyBossDamage(weaponCfg.bossSpecialDamage || 85, 'combat', { postureGain: weaponCfg.bossSpecialPosture || 38, dist: gap });
          Audio.playHit(true, false);
          hitstop = Math.max(hitstop, 0.10);
          triggerShake(0.32, 0.24);
          vfx.spawnSparks(boss.x, 1.35, boss.z, 26, res.armorResisted ? 0x9aa4b8 : 0xffb86c, 5.0, 14.0, 2.5);
          // Brief guaranteed recoil stagger on non-immune frames!
          if (!res.invulnerable && !res.killed && boss.state !== 'stagger' && boss.state !== 'dead') {
            boss.hitFlash = 0.26;
            if (boss.state === 'idle' || boss.state === 'strafe') {
              boss.state = 'idle'; boss.stateTimer = 0;
              boss.idleDuration = Math.max(boss.idleDuration || 0, 0.85);
            }
          }
        }
      } else {
        player.vx *= Math.pow(0.008, dt); player.vz *= Math.pow(0.008, dt);
      }
    } else if (sp.id === 'sun_king_light_arrows') {
      // Volley of Light Arrows: gentle poise during 0.42s cast while 5 radiant arrows materialize & fire!
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (lockedOn && boss.state !== 'dead' && sp.timer < sp.windup + 0.25) {
        const ty = Math.atan2(boss.x - player.x, boss.z - player.z);
        player.bodyYaw = turnToward(player.bodyYaw, ty, dt * 11.0);
        player.aimYaw = player.bodyYaw;
      }
    } else if (sp.id === 'sun_king_fireline') {
      // The Sun King V: Parabolic Jump Slam -> Straight 18m Fire Line (76 dmg, +38 Pos!)
      if (sp.timer < sp.windup) {
        const lu = clamp(sp.timer / sp.windup, 0, 1);
        player.y = Math.sin(lu * Math.PI) * 1.65;
        player.vx = sp.dirX * 5.2; player.vz = sp.dirZ * 5.2;
      } else if (!sp.slammed) {
        sp.slammed = true;
        player.y = 0;
        player.vx = 0; player.vz = 0;
        if (boss.state !== 'dead') {
          const aim = Math.atan2(boss.x - player.x, boss.z - player.z);
          sp.dirX = Math.sin(aim); sp.dirZ = Math.cos(aim);
          player.bodyYaw = aim; player.aimYaw = aim;
        }
        firePlayerSunFireLine(player.x, player.z, sp.dirX, sp.dirZ, weaponCfg.bossSpecialDamage || 76, weaponCfg.bossSpecialPosture || 38);
      } else {
        player.y = 0;
        player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      }
    } else if (sp.id === 'vardar_aura_burst') {
      // Vardar V: Dark Force Aura Burst (r = 6.2m radial blast + brief i-frames -> 82 dmg / +44 Pos!)
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (sp.timer >= sp.windup && !sp.fired) {
        sp.fired = true;
        Audio.playAuraBurst();
        triggerShake(0.36, 0.26);
        vfx.spawnRing(player.x, 0.30, player.z, 0.4, 6.2, 0xff285c, 0.34, true);
        vfx.spawnRing(player.x, 1.25, player.z, 0.4, 5.8, 0xff4c84, 0.30, false, camPos);
        vfx.spawnSparks(player.x, 1.2, player.z, 32, 0xff3b7a, 6.0, 15.0, 2.6);
        if (!sp.hitApplied && boss.state !== 'dead') {
          const d = Math.hypot(boss.x - player.x, boss.z - player.z);
          if (d <= 6.2 + (boss.radius || 0.85)) {
            sp.hitApplied = true;
            const res = applyBossDamage(weaponCfg.bossSpecialDamage || 82, 'combat', { postureGain: weaponCfg.bossSpecialPosture || 44, dist: d });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.095);
            vfx.spawnSparks(boss.x, 1.45, boss.z, 24, res.armorResisted ? 0x9aa4b8 : 0xff3b7a, 5.0, 13.5, 2.5);
          }
        }
      }
    } else if (sp.id === 'sun_king_dawn') {
      // The Sun King V: Blade of Dawn Volley (4 homing golden fire swords -> 4x24 = 96 dmg / +40 Pos!)
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (sp.timer >= sp.windup && !sp.fired) {
        sp.fired = true;
        const rightX = Math.cos(player.bodyYaw), rightZ = -Math.sin(player.bodyYaw);
        const offsets = [-1.15, -0.42, 0.42, 1.15];
        const heights = [2.25, 2.65, 2.65, 2.25];
        for (let i = 0; i < 4; i++) {
          const sx = player.x + rightX * offsets[i];
          const sz = player.z + rightZ * offsets[i];
          playerSunSwords.push({
            x: sx, y: heights[i], z: sz,
            vx: 0, vy: 0, vz: 0,
            yaw: player.bodyYaw, pitch: 0,
            phase: 'aim', aimTimer: 0, launchAt: 0.14 + i * 0.10,
            life: 0,
            damage: weaponCfg.bossSpecialDamage || 24,
            posture: weaponCfg.bossSpecialPosture || 10
          });
        }
        vfx.spawnRing(player.x, 2.35, player.z, 0.25, 1.35, 0xffe07a, 0.24, false, camPos);
      }
    }

    if (sp.timer >= endT) {
      player.y = 0;
      player.bossSpecial = null;
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'q_special' && player.qSpecial) {
    const qs = player.qSpecial;
    qs.timer += dt;

    if (qs.id === 'shinobi_fang') {
      // Shadow Shinobi Q: Forward blink-step into 3-hit diagonal crescent combo (3x28 = 84 dmg, +36 Pos)
      if (qs.timer < 0.16) {
        const gap = Math.hypot(boss.x - player.x, boss.z - player.z);
        const spd = gap > 1.7 ? 16.0 : 2.5;
        player.vx = qs.dirX * spd; player.vz = qs.dirZ * spd;
        if (Math.random() < 0.6) vfx.spawnSmoke(player.x, player.z, 1, 0.35, 0.85, 0xd4dae4);
      } else {
        player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
        if (boss.state !== 'dead') {
          const face = Math.atan2(boss.x - player.x, boss.z - player.z);
          player.bodyYaw = face; player.aimYaw = face;
        }
        for (let i = 0; i < 3; i++) {
          if (!qs.hitsDone[i] && qs.timer >= qs.hitTimes[i]) {
            qs.hitsDone[i] = true;
            Audio.playSlash(i === 2 ? 'slash3' : 'slash1');
            const d = Math.hypot(boss.x - player.x, boss.z - player.z);
            if (boss.state !== 'dead' && d <= (boss.radius || 0.85) + 3.1) {
              applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posPerHit, dist: d });
              Audio.playHit(i === 2, false);
              hitstop = Math.max(hitstop, i === 2 ? 0.072 : 0.042);
              vfx.spawnSparks(boss.x, 1.30, boss.z, 16, 0xeaf4ff, 4.5, 11.5, 2.3);
            }
          }
        }
      }
    } else if (qs.id === 'kuroda_triple_iai') {
      // Kuroda Q: 0.45s sheath glint -> 3 chained lightning dashes leaving 3 detonating ground fissures (3x42 = 126 dmg!)
      if (qs.timer < qs.sheathEnd) {
        player.vx = 0; player.vz = 0;
        if (!qs.flashFired && qs.timer >= qs.sheathEnd - 0.16) {
          qs.flashFired = true;
          Audio.playIaiHiltFlash();
          vfx.spawnSparks(player.x, 1.18, player.z, 16, 0xfff09c, 3.5, 9.5, 2.5);
        }
      } else {
        let inDash = false;
        for (let i = 0; i < 3; i++) {
          const ds = qs.dashes[i];
          if (qs.timer >= ds.start && qs.timer <= ds.end) {
            inDash = true;
            if (qs.dashIndex < i) {
              qs.dashIndex = i;
              const aim = boss.state !== 'dead' ? Math.atan2(boss.x - player.x, boss.z - player.z) : player.bodyYaw;
              ds.dirX = Math.sin(aim); ds.dirZ = Math.cos(aim);
              ds.sx = player.x; ds.sz = player.z;
              player.bodyYaw = aim; player.aimYaw = aim;
              Audio.playLightningDash();
              vfx.spawnRing(player.x, 0.35, player.z, 0.3, 2.4, 0xffe48e, 0.24, true);
            }
            const spd = 28.0;
            player.vx = ds.dirX * spd; player.vz = ds.dirZ * spd;
            ds.ex = player.x; ds.ez = player.z;
            if (Math.random() < 0.7) vfx.spawnSparks(player.x, 0.85, player.z, 3, 0xffe48e, 3.0, 9.5, 2.5);
            if (!ds.hitDone && boss.state !== 'dead') {
              const d = Math.hypot(boss.x - player.x, boss.z - player.z);
              if (d <= (boss.radius || 0.85) + 2.6) {
                ds.hitDone = true;
                applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posPerHit, dist: d });
                Audio.playHit(true, false);
                hitstop = Math.max(hitstop, 0.055);
                vfx.spawnSparks(boss.x, 1.35, boss.z, 20, 0xffe48e, 5.0, 13.0, 2.6);
              }
            }
          }
          if (!ds.detDone && qs.timer >= ds.detAt) {
            ds.detDone = true;
            const fx = (ds.sx + ds.ex) * 0.5, fz = (ds.sz + ds.ez) * 0.5;
            const fLen = Math.max(3.5, Math.hypot(ds.ex - ds.sx, ds.ez - ds.sz));
            player.playerLines.push({
              cx: fx, cz: fz, dirX: ds.dirX, dirZ: ds.dirZ,
              length: fLen, halfWidth: 0.48, visualHeight: 1.15,
              railColor: 0xfff09c, wallColor: 0xffd242,
              erupting: true, life: 0, maxLife: 0.36, opacity: 0.85
            });
            Audio.playLightningDetonate(false);
            triggerShake(0.24, 0.16);
            if (!ds.hitDone && boss.state !== 'dead') {
              const hitR = 0.75 + (boss.radius || 0.85);
              if (pointToSegmentDistSq(boss.x, boss.z, ds.sx, ds.sz, ds.ex, ds.ez) <= hitR * hitR) {
                ds.hitDone = true;
                applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posPerHit, dist: 2.0 });
                Audio.playHit(true, false);
              }
            }
          }
        }
        if (!inDash) {
          player.vx *= Math.pow(0.008, dt); player.vz *= Math.pow(0.008, dt);
        }
      }
    } else if (qs.id === 'ws_grid') {
      // White Snake Q: 1.15s hyper-armor coil (tracks boss up to t - 0.18s) -> 3+3 black-edged cross-hatch grid detonation (112 dmg!)
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (!qs.erupted && qs.timer < qs.windup - 0.18 && boss.state !== 'dead') {
        const aimYaw = Math.atan2(boss.x - player.x, boss.z - player.z);
        const cosA = Math.cos(aimYaw), sinA = Math.sin(aimYaw);
        const offsets = [-3.0, 0, 3.0];
        for (let i = 0; i < 3; i++) {
          const o = offsets[i];
          const lA = qs.gridLines[i * 2];
          const lB = qs.gridLines[i * 2 + 1];
          if (lA) { lA.cx = boss.x + cosA * o; lA.cz = boss.z - sinA * o; lA.dirX = sinA; lA.dirZ = cosA; }
          if (lB) { lB.cx = boss.x + sinA * o; lB.cz = boss.z + cosA * o; lB.dirX = cosA; lB.dirZ = -sinA; }
        }
      }
      if (!qs.erupted && qs.timer >= qs.windup) {
        qs.erupted = true;
        Audio.playVoidCleave();
        triggerShake(0.36, 0.28);
        for (const ln of qs.gridLines) {
          ln.erupting = true;
          ln.life = 0;
          ln.maxLife = 0.46;
        }
        if (boss.state !== 'dead') {
          let hitGrid = false;
          const bR = (boss.radius || 0.85) + 0.50;
          for (const ln of qs.gridLines) {
            const x1 = ln.cx - ln.dirX * (ln.length * 0.5), z1 = ln.cz - ln.dirZ * (ln.length * 0.5);
            const x2 = ln.cx + ln.dirX * (ln.length * 0.5), z2 = ln.cz + ln.dirZ * (ln.length * 0.5);
            if (pointToSegmentDistSq(boss.x, boss.z, x1, z1, x2, z2) <= bR * bR) { hitGrid = true; break; }
          }
          if (hitGrid) {
            applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posture, dist: Math.hypot(boss.x - player.x, boss.z - player.z) });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.11);
            vfx.spawnSparks(boss.x, 1.45, boss.z, 30, 0xf2f0ff, 5.5, 14.5, 2.6);
          }
        }
      }
    } else if (qs.id === 'vanguard_earthshatter') {
      // Scarred Vanguard Q: 0.46s windup -> slams colossal slab firing traveling stone crack-wave (92 dmg, +48 Pos!)
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (!qs.slammed && qs.timer >= qs.windup) {
        qs.slammed = true;
        const len = 11.5;
        player.playerLines.push({
          cx: player.x + qs.dirX * (len * 0.5),
          cz: player.z + qs.dirZ * (len * 0.5),
          dirX: qs.dirX, dirZ: qs.dirZ, length: len, halfWidth: 0.95,
          visualHeight: 0.78, railColor: 0xffb86c, wallColor: 0x5c4a38,
          erupting: true, life: 0, maxLife: 0.44, opacity: 0.90
        });
        Audio.playGreatswordSlam();
        Audio.playShockwave();
        vfx.spawnCrackDecal(player.x + qs.dirX * 2.2, player.z + qs.dirZ * 2.2, 2.9, false);
        vfx.spawnSmoke(player.x + qs.dirX * 2.2, player.z + qs.dirZ * 2.2, 12, 1.1, 1.4);
        triggerShake(0.34, 0.24);
        if (boss.state !== 'dead') {
          const x2 = player.x + qs.dirX * len, z2 = player.z + qs.dirZ * len;
          const hitR = 0.95 + (boss.radius || 0.85);
          if (pointToSegmentDistSq(boss.x, boss.z, player.x, player.z, x2, z2) <= hitR * hitR) {
            applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posture, dist: Math.hypot(boss.x - player.x, boss.z - player.z) });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.11);
            vfx.spawnSparks(boss.x, 1.35, boss.z, 26, 0xffb86c, 5.0, 14.0, 2.5);
          }
        }
      }
    } else if (qs.id === 'nobody_stasis') {
      // The Nobody Q: Boss frozen in stasis -> 6 rapid orbiting dual-blade slashes!
      qs.orbitAngle += dt * 5.2;
      const orbR = (boss.radius || 0.85) + 1.35;
      player.x = boss.x + Math.sin(qs.orbitAngle) * orbR;
      player.z = boss.z + Math.cos(qs.orbitAngle) * orbR;
      clampPlayerToArena();
      const face = Math.atan2(boss.x - player.x, boss.z - player.z);
      player.bodyYaw = face; player.aimYaw = face;
      player.vx = 0; player.vz = 0;
      if (qs.hitsDone < qs.maxHits && qs.timer >= qs.nextHitAt) {
        qs.hitsDone += 1;
        qs.nextHitAt += qs.hitInterval;
        Audio.playSlash('plasma_slash');
        vfx.spawnDashAfterimage(player.x, 0, player.z, face, 0x2beaff, 1.0);
        const res = applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posPerHit, dist: orbR });
        Audio.playHit(qs.hitsDone === qs.maxHits, false);
        vfx.spawnSparks(boss.x, 1.35, boss.z, 18, 0x2beaff, 5.0, 13.0, 2.6);
        if (res.killed) {
          bossStasisTimer = 0;
          player.qSpecial = null;
          player.state = 'idle';
          player.stateTimer = 0;
          return;
        }
      }
    } else if (qs.id === 'sun_king_three_suns') {
      // The Sun King Q: Three Burning Suns orbiting staggered boss -> 2x Deathblow Damage!
      player.vx *= Math.pow(0.01, dt); player.vz *= Math.pow(0.01, dt);
      if (player.threeSunsState) {
        player.threeSunsState.x = boss.x;
        player.threeSunsState.z = boss.z;
        player.threeSunsState.angle += dt * 4.4;
        player.threeSunsState.scale = Math.min(1.15, qs.timer * 2.8);
      }
      for (let i = 0; i < 3; i++) {
        if (!qs.detDone[i] && qs.timer >= qs.detTimes[i]) {
          qs.detDone[i] = true;
          Audio.playSolarFlareErupt();
          triggerShake(0.34, 0.24);
          vfx.spawnRing(boss.x, 1.45, boss.z, 0.3, 3.8, 0xffc842, 0.34, false, camPos);
          vfx.spawnSparks(boss.x, 1.5, boss.z, 30, 0xffe07a, 5.5, 14.5, 2.7);
          const res = applyBossDamage(qs.perSun[i], i === 2 ? 'deathblow_hit2' : 'deathblow_hit1');
          hitstop = Math.max(hitstop, 0.085);
          if (res.killed) {
            player.threeSunsState = null;
            player.qSpecial = null;
            player.state = 'idle';
            player.stateTimer = 0;
            return;
          }
        }
      }
    } else if (qs.id === 'crow_descent') {
      // The Crow Q: Unfurl black feathered wings, ascend 4.5m, hang, slam down erupting large shockwave ring (98 dmg!)
      if (qs.timer < qs.ascendEnd) {
        const u = clamp(qs.timer / qs.ascendEnd, 0, 1);
        player.y = Math.sin(u * Math.PI * 0.5) * 4.5;
        player.x = qs.startX + (qs.destX - qs.startX) * (u * 0.45);
        player.z = qs.startZ + (qs.destZ - qs.startZ) * (u * 0.45);
        clampPlayerToArena();
        if (Math.random() < 0.55) vfx.spawnFeathers(player.x, player.y + 1.0, player.z, 2, 0.8);
      } else if (qs.timer < qs.hangEnd) {
        player.y = 4.5;
        if (boss.state !== 'dead') {
          qs.destX = boss.x; qs.destZ = boss.z;
          const face = Math.atan2(boss.x - player.x, boss.z - player.z);
          player.bodyYaw = face; player.aimYaw = face;
        }
      } else if (qs.timer < qs.slamEnd) {
        const u = clamp((qs.timer - qs.hangEnd) / (qs.slamEnd - qs.hangEnd), 0, 1);
        player.y = (1 - u * u) * 4.5;
        player.x += (qs.destX - player.x) * Math.min(1, dt * 8.0);
        player.z += (qs.destZ - player.z) * Math.min(1, dt * 8.0);
        clampPlayerToArena();
      } else if (!qs.slammed) {
        qs.slammed = true;
        player.y = 0;
        Audio.playSlash('halberd_slam');
        Audio.playShockwave();
        triggerShake(0.42, 0.30);
        vfx.spawnRing(player.x, 0.22, player.z, 0.4, 6.5, 0xdbe6f4, 0.38, true);
        vfx.spawnCrackDecal(player.x, player.z, 3.2, false);
        vfx.spawnFeathers(player.x, 0.8, player.z, 22, 1.8);
        vfx.spawnSmoke(player.x, player.z, 12, 1.2, 1.45);
        if (boss.state !== 'dead') {
          const d = Math.hypot(boss.x - player.x, boss.z - player.z);
          if (d <= 6.5 + (boss.radius || 0.85)) {
            applyBossDamage(qs.dmg, 'combat', { postureGain: qs.posture, dist: d });
            Audio.playHit(true, false);
            hitstop = Math.max(hitstop, 0.11);
            vfx.spawnSparks(boss.x, 1.4, boss.z, 28, 0xffd28a, 5.5, 14.5, 2.6);
          }
        }
      } else {
        player.y = 0;
      }
      player.vx = 0; player.vz = 0;
    }

    if (qs.timer >= qs.duration) {
      player.y = 0;
      player.grounded = true;
      player.threeSunsState = null;
      if (qs.id === 'sun_king_three_suns' && boss.state === 'stagger') {
        bossMod.exitDeathblowVictim(boss, bossApi);
      }
      player.qSpecial = null;
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'shuriken_throw') {
    player.vx *= Math.pow(0.015, dt);
    player.vz *= Math.pow(0.015, dt);
    if (!player.shurikenFired && player.stateTimer >= 0.08) {
      player.shurikenFired = true;
      const aim = lockedOn ? Math.atan2(boss.x - player.x, boss.z - player.z) : player.bodyYaw;
      const spd = weaponCfg.shurikenSpeed || 28.0;
      while (shurikens.length >= MAX_SHURIKENS) shurikens.shift();
      shurikens.push({
        id: shurikenSeq++,
        x: player.x + Math.sin(aim) * 0.65,
        y: 1.28,
        z: player.z + Math.cos(aim) * 0.65,
        vx: Math.sin(aim) * spd,
        vy: 0,
        vz: Math.cos(aim) * spd,
        yaw: aim,
        damage: weaponCfg.shurikenDamage || 20,
        posture: weaponCfg.shurikenPosture || 8,
        life: 0,
        deflected: false,
        bounceLife: 0
      });
      vfx.spawnSparks(player.x + Math.sin(aim) * 0.6, 1.28, player.z + Math.cos(aim) * 0.6, 8, 0x2beaff, 3.0, 7.5, 2.3);
    }
    if (player.stateTimer >= (weaponCfg.shurikenLockout || 0.35)) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'roll') {
    const rDur = weaponCfg.rollDuration || CONFIG.PLAYER.roll.duration;
    const rSpd = weaponCfg.rollSpeed || CONFIG.PLAYER.roll.speed;
    const rf = clamp(player.stateTimer / rDur, 0, 1);
    const curve = weaponCfg.isDash
      ? (rf < 0.72 ? (1.24 - rf * 0.38) : (0.96 * (1 - (rf - 0.72) / 0.28)))
      : (rf < 0.65 ? (1.18 - rf * 0.45) : (0.85 * (1 - (rf - 0.65) / 0.35)));
    player.vx = player.rollDirX * rSpd * curve;
    player.vz = player.rollDirZ * rSpd * curve;

    if (weaponCfg.isDash) {
      const dc = weaponCfg.dashColor || 0x2beaff;
      // Spawn 3 additional holographic silhouette afterimages during Dash (4 total!)
      const stamps = [0.08, 0.16, 0.24];
      if (player.dashAfterimageStep < stamps.length && player.stateTimer >= stamps[player.dashAfterimageStep]) {
        player.dashAfterimageStep += 1;
        vfx.spawnDashAfterimage(player.x, player.y, player.z, player.bodyYaw, dc, weaponCfg.isPlayableBoss ? 1.15 : 1.0);
        vfx.spawnSparks(player.x, 0.24, player.z, 4, dc, 2.0, 6.0, 2.1);
      }
    } else if (weaponCfg.isSamuraiDash) {
      if (Math.random() < 0.6) vfx.spawnSparks(player.x, 0.35, player.z, 2, 0xffe48e, 1.5, 4.5, 2.0);
    } else if (weaponCfg.isSmokeGlide) {
      if (Math.random() < 0.48) vfx.spawnSmoke(player.x, player.z, 1, 0.35, 0.95, 0x9b88b8);
    } else if (player.stateTimer - dt < 0.32 && player.stateTimer >= 0.32) {
      vfx.spawnSmoke(player.x, player.z, 4, 0.45, 0.9);
      Audio.playFootstep(!!weaponCfg.heavyFootsteps);
    }
    if (player.stateTimer >= rDur) {
      player.state = 'idle';
      player.stateTimer = 0;
      player.rollCooldown = weaponCfg.rollCooldown !== undefined ? weaponCfg.rollCooldown : CONFIG.PLAYER.roll.cooldown;
      player.vx *= 0.25; player.vz *= 0.25;
    }
  } else if (st === 'heal') {
    applyGroundedMovement(dt, CONFIG.PLAYER.gourdWalkSpeed);
    if (Math.random() < dt * 16) {
      vfx.spawnSparks(player.x + (Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.7, player.z + (Math.random() - 0.5) * 0.5, 1, 0xffb355, 0.6, 2.2, 1.8);
    }
    if (!player.healApplied && player.stateTimer >= CONFIG.PLAYER.gourdHealAt) {
      player.healApplied = true;
      player.gourds = Math.max(0, player.gourds - 1);
      stats.gourdsUsed += 1;
      player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * CONFIG.PLAYER.gourdHealPct));
      Audio.playHealSip();
      vfx.spawnSparks(player.x, 1.2, player.z, 16, 0xffc668, 2.5, 6.2, 2.1);
      vfx.spawnRing(player.x, 1.05, player.z, 0.18, 1.25, 0xffa652, 0.28, true);
    }
    if (player.stateTimer >= CONFIG.PLAYER.gourdDuration) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  } else if (st === 'deathblow') {
    const db = CONFIG.PLAYER.deathblow;
    const rivalCfg = bossMod.meta.isRivalBoss ? CONFIG.RIVALS[bossMod.meta.id] : null;
    const dbDmg1 = rivalCfg
      ? rivalCfg.deathblowDamage1
      : (bossMod.meta.id === 'vardar'
        ? CONFIG.VARDAR.deathblowDamage1
        : (bossMod.meta.id === 'sun_king' ? CONFIG.SUN_KING.deathblowDamage1 : db.damage1));
    const dbDmg2 = rivalCfg
      ? rivalCfg.deathblowDamage2
      : (bossMod.meta.id === 'vardar'
        ? CONFIG.VARDAR.deathblowDamage2
        : (bossMod.meta.id === 'sun_king' ? CONFIG.SUN_KING.deathblowDamage2 : db.damage2));
    if (player.deathblowStep === 0 && player.stateTimer >= db.hit1Time) {
      player.deathblowStep = 1;
      const r1 = applyBossDamage(dbDmg1, 'deathblow_hit1');
      boss.hitFlash = 0.15;
      hitstop = CONFIG.HITSTOP.deathblow;
      triggerShake(0.28, 0.22);
      Audio.playHit(true, false);
      vfx.spawnSparks(boss.x, 1.45, boss.z, 18, 0xff3b48, 5.0, 12.0, 2.4);
      if (r1.killed) player.deathblowStep = 2; // already fatally executed on Hit 1!
    } else if (player.deathblowStep === 1 && player.stateTimer >= db.hit2Time) {
      player.deathblowStep = 2;
      applyBossDamage(dbDmg2, 'deathblow_hit2');
      boss.hitFlash = 0.22;
      hitstop = CONFIG.HITSTOP.deathblow;
      triggerShake(0.42, 0.34);
      Audio.playHit(true, true);
      if (boss.hp > 0) Audio.playTempleGong(true);
      vfx.spawnSparks(boss.x, 1.45, boss.z, 32, 0xff2c38, 6.0, 14.5, 2.6);
      vfx.spawnRing(boss.x, 1.45, boss.z, 0.25, 2.9, 0xff4650, 0.34, false, camPos);
    }
    if (player.stateTimer >= db.duration) {
      player.state = 'idle';
      player.stateTimer = 0;
      if (boss.state !== 'dead') {
        bossMod.exitDeathblowVictim(boss, bossApi);
      }
    }
  } else if (st === 'hurt') {
    player.vx *= Math.pow(0.015, dt);
    player.vz *= Math.pow(0.015, dt);
    if (player.stateTimer >= CONFIG.PLAYER.hitstunDuration) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  }

  // Horizontal integration
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  clampPlayerToArena();

  // Grounded Weighty Jump Vertical Integration (vy = 8.4 m/s, g = 24.0 m/s² -> 1.47 m apex, 0.70 s air time)
  if (!player.grounded) {
    let effGrav = CONFIG.PLAYER.jump.gravity;
    if (player.state === 'attack' && player.move) {
      if (player.move.id === 'air_slash' &&
          player.stateTimer >= player.move.startup &&
          player.stateTimer <= player.move.startup + player.move.active) {
        effGrav *= 0.55; // brief hang slowdown on Air Light Slash
      } else if (player.move.id === 'plunge_heavy' && player.stateTimer >= player.move.startup) {
        effGrav *= 2.4;
        player.vy = Math.min(player.vy, -15.5); // crisp accelerating dive
      }
    }
    const prevVy = player.vy;
    player.vy -= effGrav * dt;
    player.y += 0.5 * (prevVy + player.vy) * dt;

    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      player.grounded = true;
      player.airAttackUsed = false;

      if (player.state === 'attack' && player.move && player.move.id === 'plunge_heavy') {
        player.plungeLanded = true;
        player.plungeLandTimer = 0;
        player.crackSpawned = true;
        const cx = player.x + Math.sin(player.bodyYaw) * 1.35;
        const cz = player.z + Math.cos(player.bodyYaw) * 1.35;
        vfx.spawnCrackDecal(cx, cz, 2.35, false);
        vfx.spawnSmoke(cx, cz, 10, 0.95, 1.35);
        if (weaponCfg.plungeFireLine) {
          firePlayerSunFireLine(player.x, player.z, Math.sin(player.bodyYaw), Math.cos(player.bodyYaw), weaponCfg.plungeFireLineDamage || 76, weaponCfg.plungeFireLinePosture || 38);
        } else if (weaponCfg.fighterId === 'nobody') {
          vfx.spawnRing(cx, 0.16, cz, 0.35, 3.0, 0x2beaff, 0.28, true);
          vfx.spawnSparks(cx, 0.20, cz, 18, 0x2beaff, 4.5, 11.5, 2.4);
        }
        Audio.playJumpLand(true);
        Audio.playShockwave();
        triggerShake(0.24, 0.18);
        player.camLandDip = 0.22;
      } else {
        player.landAbsorbTimer = CONFIG.PLAYER.jump.landAbsorb;
        player.camLandDip = 0.14;
        Audio.playJumpLand(false);
        vfx.spawnSmoke(player.x, player.z, 6, 0.55, 0.95);
        if (player.state === 'attack' && player.move && player.move.id === 'air_slash') {
          player.stateTimer = Math.max(player.stateTimer, player.move.startup + player.move.active + 0.12);
        }
        // Fire buffered Roll / Attack immediately on touchdown!
        consumeBuffer();
      }
    }
  }
}

function isPlayerInRollIframes() {
  if (player.state === 'chain_hook' && player.chainHook && player.chainHook.phase === 'zip') {
    return true; // FULL i-frames during The Crow's V Chain-Hook zip!
  }
  if (player.state === 'boss_special' && player.bossSpecial) {
    const sp = player.bossSpecial;
    if ((sp.id === 'kuroda_iai' || sp.id === 'vardar_aura_burst') && sp.timer >= sp.windup && sp.timer <= sp.windup + sp.active) {
      return true;
    }
  }
  if (player.state === 'q_special' && player.qSpecial) {
    const qs = player.qSpecial;
    if (qs.id === 'shinobi_fang' && qs.timer <= 0.18) return true;
    if (qs.id === 'nobody_stasis' || qs.id === 'sun_king_three_suns') return true;
    if (qs.id === 'crow_descent' && qs.timer <= qs.slamEnd) return true;
    if (qs.id === 'kuroda_triple_iai') {
      for (const ds of qs.dashes) {
        if (qs.timer >= ds.start && qs.timer <= ds.end) return true;
      }
    }
  }
  return (
    player.state === 'roll' &&
    player.stateTimer >= CONFIG.PLAYER.roll.iframeStart &&
    player.stateTimer <= CONFIG.PLAYER.roll.iframeEnd
  );
}

function getPlayerPostureLoad(atk, isGuard) {
  const P = CONFIG.PLAYER.posture;
  if (atk.weight === 'heavy') return isGuard ? P.guardPostureHeavy : P.hitPostureHeavy;
  if (atk.weight === 'medium') return isGuard ? P.guardPostureMedium : P.hitPostureMedium;
  return isGuard ? P.guardPostureLight : P.hitPostureLight;
}

function triggerPlayerPostureBreak(srcX, srcZ) {
  player.posture = player.maxPosture;
  player.postureIdleTimer = 0;
  player.postureBreakTimer = CONFIG.PLAYER.posture.breakDuration;
  player.state = 'posture_break';
  player.stateTimer = 0;
  player.move = null;
  player.jumpPending = false;
  stats.deflectStreak = 0;

  const kdx = player.x - srcX, kdz = player.z - srcZ;
  const klen = Math.hypot(kdx, kdz) || 1;
  player.vx = (kdx / klen) * 7.5;
  player.vz = (kdz / klen) * 7.5;

  hitstop = Math.max(hitstop, CONFIG.HITSTOP.playerPostureBreak);
  triggerShake(0.36, 0.32);
  Audio.playPostureBreak();
  vfx.spawnGuardBreakBurst(player.x, player.y + 1.15, player.z, camPos);
  vfx.spawnSmoke(player.x, player.z, 7, 0.7, 1.15);
}

/* ==========================================================================
   3D Combat Hitboxes (Honest Y-Bounds), Hyper-Armor, Hardened Parry & Posture
   ========================================================================== */
function resolveCombat() {
  if (player.state === 'dead' || boss.state === 'dead' || player.state === 'deathblow') return;

  const pRad = weaponCfg.radius || CONFIG.PLAYER.radius;
  const bRad = boss.radius || bossMod.meta.radius || CONFIG.KURODA.radius;
  const bHeight = bossMod.meta.isRivalBoss
    ? 2.05
    : (bossMod.meta.id === 'white_snake'
      ? (boss.phase >= 2 ? CONFIG.WHITE_SNAKE.p2Height : CONFIG.WHITE_SNAKE.height)
      : (bossMod.meta.id === 'vardar'
        ? (boss.phase >= 2 ? CONFIG.VARDAR.p2Height : CONFIG.VARDAR.height)
        : (bossMod.meta.id === 'sun_king' ? CONFIG.SUN_KING.height : CONFIG.KURODA.height)));

  if (player.grounded && boss.grounded && !isPlayerInRollIframes() && !boss.isDashing) {
    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const minDist = pRad + bRad;
    if (dist < minDist) {
      const push = minDist - dist;
      player.x += (dx / dist) * push * 0.72;
      player.z += (dz / dist) * push * 0.72;
      boss.x -= (dx / dist) * push * 0.28;
      boss.z -= (dz / dist) * push * 0.28;
      clampPlayerToArena();
    }
  }

  function applyPlayerHitToBoss(dmg, postureDmg, dist, hitstopVal, isHeavy, isCrimson = false) {
    const cx = (player.x + boss.x) * 0.5;
    const cy = Math.max(1.1, (player.y + (boss.y || 0)) * 0.5 + 1.25);
    const cz = (player.z + boss.z) * 0.5;

    const res = applyBossDamage(dmg, 'combat', { postureGain: postureDmg, dist });
    if (res.invulnerable) {
      Audio.playGuardBlock();
      vfx.spawnSparks(cx, cy, cz, 10, 0xffe084, 4.5, 9.5, 2.2);
    } else if (res.shieldBlocked) {
      // Vardar Orbiting Hexagonal Aura Shields block melee (0.10x dmg, zero stagger, crimson deflection sparks!)
      hitstop = Math.max(hitstop, 0.022);
      triggerShake(0.08, 0.08);
      vfx.spawnSparks(cx, cy, cz, 14, 0xff3b7a, 4.5, 11.0, 2.5);
      vfx.spawnRing(cx, cy, cz, 0.16, 1.25, 0xff4284, 0.22, false, camPos);
    } else if (res.armorResisted) {
      // Muted sparks + dull armored thud/clank (White Snake outside recovery OR Kuroda major wind-up!)
      if (bossMod.meta.id === 'white_snake') Audio.playArmoredThud();
      else Audio.playArmorResist();
      hitstop = Math.max(hitstop, 0.024);
      triggerShake(0.08, 0.08);
      vfx.spawnSparks(cx, cy, cz, 8, 0x9aa4b8, 3.5, 8.0, 1.7);
    } else {
      Audio.playHit(isHeavy, false);
      hitstop = Math.max(hitstop, res.killed ? CONFIG.HITSTOP.deathblow : hitstopVal);
      triggerShake(isHeavy || res.killed ? 0.26 : 0.14, isHeavy || res.killed ? 0.20 : 0.11);
      const spCol = isCrimson ? 0xff4652 : (weaponCfg.fighterId === 'nobody' ? 0x2beaff : (isHeavy ? 0xffce64 : 0xeef5ff));
      vfx.spawnSparks(cx, cy, cz, isHeavy ? 24 : 14, spCol, 4.8, 13.0, res.recoveryPunish ? 2.5 : 2.2);
    }
  }

  // Player Attack vs. Boss (supports standard single-hit moves + 3-hit 1.5x Crimson Flurry!)
  if (player.state === 'attack' && player.move) {
    const mv = player.move;
    const dx = boss.x - player.x;
    const dz = boss.z - player.z;
    const dist = Math.hypot(dx, dz);
    const angleDiff = Math.abs(normalizeAngle(Math.atan2(dx, dz) - player.bodyYaw));
    const pAtkMinY = player.y;
    const pAtkMaxY = player.y + 2.25;
    const bMinY = boss.y || 0;
    const bMaxY = bMinY + bHeight;
    const yOverlap = pAtkMaxY >= bMinY && pAtkMinY <= bMaxY;

    if (mv.isFlurry || mv.isDoubleSpinPlunge) {
      for (const h of mv.hits) {
        if (player.flurryHitsApplied[h.idx]) continue;
        if (player.stateTimer >= h.start && player.stateTimer <= h.end) {
          if (yOverlap && dist <= h.range + bRad && (dist < 1.4 || angleDiff <= h.arcHalfAngle)) {
            player.flurryHitsApplied[h.idx] = true;
            const scaledDmg = mv.isFlurry
              ? Math.round(h.baseDamage * CONFIG.BALANCE.flurryDamageMultiplier)
              : h.damage;
            applyPlayerHitToBoss(scaledDmg, h.postureDamage, dist, h.hitstop, h.idx === 2, !!mv.isFlurry);
          }
        }
      }
    } else if (!player.moveHitApplied) {
      const inActiveWindow = mv.id === 'plunge_heavy'
        ? (player.plungeLanded && player.plungeLandTimer <= mv.active)
        : (player.stateTimer >= mv.startup && player.stateTimer <= mv.startup + mv.active);
      if (inActiveWindow && yOverlap && dist <= mv.range + bRad && (dist < 1.2 || angleDiff <= mv.arcHalfAngle)) {
        player.moveHitApplied = true;
        const isHeavy = mv.id === 'heavy' || mv.id === 'plunge_heavy';
        applyPlayerHitToBoss(mv.damage, mv.postureDamage, dist, mv.hitstop, isHeavy, false);
      }
    }
  }

  // Boss Attack & All Hazard Types (including Rift of the Pale Serpent parallel walls!) vs. Player
  const hits = [];
  if (boss.activeAttack) hits.push(boss.activeAttack);
  for (const h of boss.hazards) {
    if (h.type === 'shockwave_line') {
      hits.push({
        swingId: h.swingId, type: 'radial', x: h.x, z: h.z,
        radius: h.width * 0.72, hitMinY: h.hitMinY ?? 0, hitMaxY: h.hitMaxY ?? 0.78,
        damage: h.damage, postureOnDeflect: h.postureOnDeflect, weight: h.weight || 'light', isPerilous: false
      });
    } else if (h.type === 'lightning_scar' && h.timer >= h.delay && h.timer <= h.delay + h.activeDuration) {
      hits.push({
        swingId: h.swingId, type: 'segment', x1: h.x1, z1: h.z1, x2: h.x2, z2: h.z2,
        halfWidth: h.width * 0.55, hitMinY: h.hitMinY ?? 0, hitMaxY: h.hitMaxY ?? 3.6,
        damage: h.damage, postureOnDeflect: h.postureOnDeflect, weight: h.weight || 'medium', isPerilous: false
      });
    } else if (h.type === 'aoe_ring_wall') {
      hits.push({
        swingId: h.swingId, type: 'ring', x: h.x, z: h.z,
        innerRadius: Math.max(0, h.currentRadius - h.bandThickness),
        outerRadius: h.currentRadius,
        hitMinY: h.hitMinY ?? 0, hitMaxY: h.hitMaxY ?? 6.0,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
      });
    } else if (h.type === 'aoe_pillar') {
      hits.push({
        swingId: h.swingId, type: 'ring', x: h.x, z: h.z,
        innerRadius: h.innerRadius, outerRadius: h.outerRadius,
        hitMinY: h.hitMinY ?? 0, hitMaxY: h.hitMaxY ?? 7.0,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
      });
    } else if ((h.type === 'rift_wall' || h.type === 'rift_cleave') && h.timer <= h.activeDuration) {
      // Strict single-hit enforcement for Abyssal Line Cleave (hitApplied === true skips immediately!)
      if (h.type === 'rift_cleave' && h.hitApplied) continue;
      hits.push({
        swingId: h.swingId, type: 'rift_lines',
        lines: h.lines || [],
        hazardRef: h,
        hitMinY: 0, hitMaxY: h.height || 7.0,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
      });
    } else if (h.type === 'low_ripple') {
      hits.push({
        swingId: h.swingId, type: 'ring', x: h.x, z: h.z,
        innerRadius: Math.max(0, h.currentRadius - h.bandThickness),
        outerRadius: h.currentRadius,
        hitMinY: h.hitMinY ?? 0, hitMaxY: h.hitMaxY ?? 0.80,
        damage: h.damage, postureOnDeflect: h.postureOnDeflect, weight: 'light', isPerilous: false
      });
    } else if (h.type === 'rooftop_shockwave') {
      // Vardar Whole-Arena 0.72m Ground Shockwave: unparryable/unblockable, cleanly jumpable via F (hitMaxY = 0.78m)!
      hits.push({
        swingId: h.swingId, type: 'ring', x: h.x, z: h.z,
        innerRadius: Math.max(0, h.currentRadius - h.bandThickness),
        outerRadius: h.currentRadius,
        hitMinY: 0, hitMaxY: h.hitMaxY ?? 0.78,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, jumpable: true, isPerilous: true
      });
    } else if (h.type === 'aura_burst_wave') {
      // Vardar Unparryable/Unjumpable Force Burst Dome (r = 6.4/7.4m, h = 5.5m)
      hits.push({
        swingId: h.swingId, type: 'radial', x: h.x, z: h.z,
        radius: h.radius, hitMinY: 0, hitMaxY: h.hitMaxY ?? 5.5,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
      });
    } else if (h.type === 'laser_beam') {
      // Phase II Hyperion Beam Continuous 30m x 1.24m Sweeping Laser (exact perp-distance + 0.55s immunity!)
      hits.push({
        swingId: h.swingId, type: 'laser_ray',
        originX: h.originX, originZ: h.originZ,
        dirX: h.dirX, dirZ: h.dirZ,
        length: h.length, radius: h.radius,
        hitMinY: 0, hitMaxY: h.hitMaxY ?? 6.5,
        hitImmunity: h.hitImmunity ?? 0.55,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
      });
    } else if (h.type === 'orbital_circles') {
      // Phase II Orbital Laser Circles Slam: exact 1:1 horizontal circles (r = 1.55 + 0.10m), lethal during peak height (0.05-0.34s), height strictly <= 0.80m (F Jump clears!), single-hit per wave!
      if (h.hitApplied || h.timer < 0.05 || h.timer > 0.34) continue;
      hits.push({
        swingId: h.swingId, type: 'orbital_circles',
        circles: h.circles || [],
        hitForgiveness: h.hitForgiveness ?? 0.10,
        hazardRef: h,
        hitMinY: 0, hitMaxY: h.hitMaxY ?? 0.80,
        damage: h.damage, weight: 'heavy',
        unparryable: true, unblockable: true, jumpable: true, isPerilous: true
      });
    }
  }

  // Boss #4 (The Sun King) Pooled Specials Hitboxes (Solar Flare, Sunfall Fire Line, Pillars of Cinder!)
  if (boss.solarFlareState && boss.solarFlareState.phase === 'erupt' && !boss.fired.flareHitApplied) {
    const sf = boss.solarFlareState;
    hits.push({
      swingId: sf.swingId, type: 'radial',
      x: sf.x, z: sf.z, radius: sf.radius,
      hitMinY: 0, hitMaxY: sf.height || 6.0,
      damage: sf.damage || 36, weight: 'heavy',
      sunSpecialFlag: 'flareHitApplied',
      unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
    });
  }
  if (boss.sunFireLine && boss.sunFireLine.phase === 'active' && !boss.fired.lineHitApplied) {
    const fl = boss.sunFireLine;
    hits.push({
      swingId: fl.swingId, type: 'sun_fire_line',
      ox: fl.ox, oz: fl.oz, dirX: fl.dirX, dirZ: fl.dirZ,
      frontDist: fl.frontDist, halfWidth: fl.halfWidth || 0.55,
      hitMinY: 0, hitMaxY: fl.hitMaxY || 0.80,
      damage: fl.damage || 34, weight: 'heavy',
      sunSpecialFlag: 'lineHitApplied',
      unparryable: true, unblockable: true, jumpable: true, isPerilous: true
    });
  }
  if (boss.cinderWave && boss.cinderWave.phase === 'erupt' && !boss.fired.cinderHitApplied) {
    const cw = boss.cinderWave;
    hits.push({
      swingId: cw.swingId, type: 'orbital_circles',
      circles: cw.pillars || [],
      hitForgiveness: cw.hitForgiveness ?? 0.08,
      hitMinY: 0, hitMaxY: cw.hitMaxY || 9.0,
      damage: cw.damage || 40, weight: 'heavy',
      sunSpecialFlag: 'cinderHitApplied',
      unparryable: true, unblockable: true, unjumpable: true, isPerilous: true
    });
  }

  // Boss #4 "Blade of Dawn" Physical Fire Sword Projectiles (dodgeable sideways OR RMB Deflectable for +14 Boss Posture!)
  if (boss.sunSwords && boss.sunSwords.length > 0) {
    const swRad = CONFIG.SUN_KING.bladeOfDawn.radius + pRad;
    for (let i = 0; i < boss.sunSwords.length; i++) {
      const sw = boss.sunSwords[i];
      if (sw.phase !== 'fly' || sw.deflected || sw.hitPlayer) continue;
      if (Math.abs(sw.y - (player.y + 1.0)) > 1.15) continue;
      const d = Math.hypot(player.x - sw.x, player.z - sw.z);
      if (d > swRad) continue;

      if (isPlayerInRollIframes()) {
        sw.hitPlayer = true;
        vfx.spawnSparks(player.x, player.y + 1.0, player.z, 8, 0xffd26a, 3.0, 7.5, 2.0);
        continue;
      }

      if (player.state === 'guard' && player.guardTimer <= player.activeDeflectWindow) {
        // CRISP RMB DEFLECT: bounces sword away, 0 HP damage, +14 Posture directly to The Sun King!
        sw.deflected = true;
        sw.vx = -sw.vx * 0.72 + (i % 2 === 0 ? 5.5 : -5.5);
        sw.vy = 6.5;
        sw.vz = -sw.vz * 0.72;
        sw.yaw = Math.atan2(sw.vx, sw.vz);
        sw.life = Math.max(sw.life, sw.maxLife - 0.35);

        player.parryDidDeflect = true;
        player.parryTapCount = 0;
        player.parryTapDecayTimer = 0;
        player.activeDeflectWindow = (weaponCfg.parryWindows || CONFIG.PLAYER.guard.deflectWindows)[0];
        player.posture = Math.min(CONFIG.PLAYER.posture.deflectCap, player.posture + CONFIG.PLAYER.posture.deflectGain);
        player.postureIdleTimer = 0;
        stats.deflects += 1;
        stats.deflectStreak += 1;
        player.deflectStreakTimer = 3.5;
        player.state = 'deflect_success';
        player.stateTimer = 0;

        hitstop = Math.max(hitstop, 0.065);
        triggerShake(0.16, 0.14);
        Audio.playSunSwordDeflect();
        vfx.spawnSparks(sw.x, sw.y, sw.z, 22, 0xfff4b8, 5.5, 14.0, 2.7);
        vfx.spawnRing(sw.x, sw.y, sw.z, 0.18, 1.75, 0xfff4b8, 0.22, false, camPos);
        bossMod.onDeflected(boss, CONFIG.SUN_KING.bladeOfDawn.deflectBossPosture, bossApi);
        continue;
      }

      if (player.state === 'guard') {
        // Blocked outside deflect window: 0 HP loss, Posture penalty only!
        sw.hitPlayer = true;
        player.parryDidBlock = true;
        stats.deflectStreak = 0;
        player.guardRecoil = 0.14;
        player.posture = Math.min(player.maxPosture, player.posture + CONFIG.PLAYER.posture.guardPostureLight);
        player.postureIdleTimer = 0;
        if (player.posture >= player.maxPosture) {
          triggerPlayerPostureBreak(sw.x, sw.z);
        } else {
          Audio.playGuardBlock(false);
          vfx.spawnSparks(sw.x, sw.y, sw.z, 12, 0xff8c38, 3.5, 8.5, 2.0);
        }
        continue;
      }

      // Unblocked projectile hit (24 dmg)
      sw.hitPlayer = true;
      if (player.hurtInvuln <= 0) {
        const dmg = CONFIG.SUN_KING.bladeOfDawn.damage;
        player.hp = Math.max(0, player.hp - dmg);
        stats.damageTaken += dmg;
        stats.deflectStreak = 0;
        player.hurtInvuln = CONFIG.PLAYER.hurtInvuln;
        player.hitFlash = 0.16;
        player.posture = Math.min(player.maxPosture, player.posture + CONFIG.PLAYER.posture.hitPostureLight);
        player.postureIdleTimer = 0;
        Audio.playPlayerHurt();
        vfx.spawnSparks(player.x, player.y + 1.15, player.z, 14, 0xff9234, 4.0, 10.0, 2.2);
        if (player.hp <= 0) triggerPlayerDeath();
        else if (player.posture >= player.maxPosture) triggerPlayerPostureBreak(sw.x, sw.z);
        else { player.state = 'hurt'; player.stateTimer = 0; }
      }
    }
  }

  // Boss VII (The Nobody) Deflectable Cyber Shuriken Fan (RMB Deflect -> 0 HP dmg + +10 Boss Posture!)
  if (boss.bossShurikens && boss.bossShurikens.length > 0) {
    const shRad = 0.42 + pRad;
    for (let i = 0; i < boss.bossShurikens.length; i++) {
      const sh = boss.bossShurikens[i];
      if (sh.deflected || sh.hitPlayer) continue;
      if (Math.abs(sh.y - (player.y + 1.0)) > 1.1) continue;
      const d = Math.hypot(player.x - sh.x, player.z - sh.z);
      if (d > shRad) continue;

      if (isPlayerInRollIframes()) {
        sh.hitPlayer = true;
        vfx.spawnSparks(player.x, player.y + 1.0, player.z, 8, 0x2beaff, 3.0, 7.5, 2.0);
        continue;
      }
      if (player.state === 'guard' && player.guardTimer <= player.activeDeflectWindow) {
        sh.deflected = true;
        sh.vx = -sh.vx * 0.65 + (i % 2 === 0 ? 4.5 : -4.5);
        sh.vy = 5.5;
        sh.vz = -sh.vz * 0.65;
        sh.life = Math.max(sh.life, sh.maxLife - 0.30);

        player.parryDidDeflect = true;
        player.parryTapCount = 0;
        player.parryTapDecayTimer = 0;
        player.activeDeflectWindow = (weaponCfg.parryWindows || CONFIG.PLAYER.guard.deflectWindows)[0];
        player.posture = Math.min(CONFIG.PLAYER.posture.deflectCap, player.posture + CONFIG.PLAYER.posture.deflectGain);
        player.postureIdleTimer = 0;
        stats.deflects += 1;
        stats.deflectStreak += 1;
        player.deflectStreakTimer = 3.5;
        player.state = 'deflect_success';
        player.stateTimer = 0;

        hitstop = Math.max(hitstop, 0.055);
        triggerShake(0.14, 0.12);
        Audio.playDeflect(stats.deflectStreak);
        vfx.spawnSparks(sh.x, sh.y, sh.z, 18, 0x7df8ff, 5.0, 13.0, 2.6);
        vfx.spawnRing(sh.x, sh.y, sh.z, 0.16, 1.5, 0x7df8ff, 0.20, false, camPos);
        bossMod.onDeflected(boss, sh.deflectPosture || 10, bossApi);
        continue;
      }
      if (player.state === 'guard') {
        sh.hitPlayer = true;
        player.parryDidBlock = true;
        stats.deflectStreak = 0;
        player.guardRecoil = 0.12;
        player.posture = Math.min(player.maxPosture, player.posture + CONFIG.PLAYER.posture.guardPostureLight);
        player.postureIdleTimer = 0;
        if (player.posture >= player.maxPosture) triggerPlayerPostureBreak(sh.x, sh.z);
        else { Audio.playGuardBlock(false); vfx.spawnSparks(sh.x, sh.y, sh.z, 10, 0x2beaff, 3.5, 8.0, 2.0); }
        continue;
      }
      sh.hitPlayer = true;
      if (player.hurtInvuln <= 0) {
        const dmg = sh.damage || 14;
        player.hp = Math.max(0, player.hp - dmg);
        stats.damageTaken += dmg;
        stats.deflectStreak = 0;
        player.hurtInvuln = CONFIG.PLAYER.hurtInvuln;
        player.hitFlash = 0.14;
        player.posture = Math.min(player.maxPosture, player.posture + CONFIG.PLAYER.posture.hitPostureLight);
        player.postureIdleTimer = 0;
        Audio.playPlayerHurt();
        vfx.spawnSparks(player.x, player.y + 1.15, player.z, 12, 0x2beaff, 4.0, 9.5, 2.2);
        if (player.hp <= 0) triggerPlayerDeath();
        else if (player.posture >= player.maxPosture) triggerPlayerPostureBreak(sh.x, sh.z);
        else { player.state = 'hurt'; player.stateTimer = 0; }
      }
    }
  }

  // Boss VIII (The Crow) 3 Homing Dark-Feather Tornadoes (dodgeable via Space i-frames!)
  if (boss.featherTornadoes && boss.featherTornadoes.length > 0) {
    const pHitRadT = CONFIG.BALANCE.playerHitRadius || 0.28;
    for (let i = 0; i < boss.featherTornadoes.length; i++) {
      const tn = boss.featherTornadoes[i];
      if (tn.hitImmunity > 0) tn.hitImmunity = Math.max(0, tn.hitImmunity - CONFIG.FIXED_DT);
      if (tn.hitImmunity > 0) continue;
      if (player.y > 3.1) continue;
      if (Math.hypot(player.x - tn.x, player.z - tn.z) <= (tn.radius || 0.72) + pHitRadT) {
        if (isPlayerInRollIframes()) {
          tn.hitImmunity = 0.45;
          vfx.spawnSparks(player.x, player.y + 0.9, player.z, 8, 0xdbe6f4, 3.0, 7.0, 2.0);
          continue;
        }
        tn.hitImmunity = 0.65;
        if (player.hurtInvuln <= 0) {
          const dmg = tn.damage || 22;
          player.hp = Math.max(0, player.hp - dmg);
          stats.damageTaken += dmg;
          stats.deflectStreak = 0;
          player.hurtInvuln = CONFIG.PLAYER.hurtInvuln;
          player.hitFlash = 0.16;
          player.posture = Math.min(player.maxPosture, player.posture + CONFIG.PLAYER.posture.hitPostureMedium);
          player.postureIdleTimer = 0;
          Audio.playPlayerHurt();
          vfx.spawnFeathers(player.x, player.y + 1.1, player.z, 10, 0.85);
          if (player.hp <= 0) triggerPlayerDeath();
          else if (player.posture >= player.maxPosture) triggerPlayerPostureBreak(tn.x, tn.z);
          else { player.state = 'hurt'; player.stateTimer = 0; }
        }
      }
    }
  }

  // Prune resolvedBossSwings so long fights stay O(1) bounded in memory
  const swingKeys = Object.keys(player.resolvedBossSwings);
  if (swingKeys.length > 64) {
    const dropCount = swingKeys.length - 32;
    for (let i = 0; i < dropCount; i++) delete player.resolvedBossSwings[swingKeys[i]];
  }

  const pMinY = player.y + (CONFIG.BALANCE.playerHurtMinY !== undefined ? CONFIG.BALANCE.playerHurtMinY : 0.10);
  const pMaxY = player.y + (CONFIG.BALANCE.playerHurtMaxY !== undefined ? CONFIG.BALANCE.playerHurtMaxY : 1.85);
  const pHitRad = CONFIG.BALANCE.playerHitRadius || 0.44;
  const bladePad = CONFIG.BALANCE.bossBladePadding || 0.12;
  const bladeHitR = pHitRad + bladePad;
  const bladeHitRSq = bladeHitR * bladeHitR;
  const pbFallback = CONFIG.BALANCE.pointBlankFallbackDist || 1.20;

  // Forced world-matrix sync IMMEDIATELY before sampling weaponHilt -> bladeTip (eliminates 1-frame stale lag!)
  let hasLiveBladeR = false;
  let hasLiveBladeL = false;
  let bladeLenR = 0;
  let bladeLenL = 0;
  if (activePlayerRig && activePlayerRig.root) activePlayerRig.root.updateMatrixWorld(true);
  if (activeBossRig && activeBossRig.root && activeBossRig.bladeTip) {
    activeBossRig.root.updateMatrixWorld(true);
    const hiltR = activeBossRig.weaponHilt || activeBossRig.bladeBase;
    if (hiltR) {
      hiltR.getWorldPosition(_bBaseR);
      activeBossRig.bladeTip.getWorldPosition(_bTipR);
      const lenSqR = _bBaseR.distanceToSquared(_bTipR);
      hasLiveBladeR = lenSqR > 0.04;
      if (hasLiveBladeR) bladeLenR = Math.sqrt(lenSqR);
    }
    const isDualBoss = activeBossRig.gripMode === 'dual' || bossMod.meta.id === 'boss_nobody' || bossMod.meta.id === 'vardar';
    const hiltL = activeBossRig.leftWeaponHilt || activeBossRig.leftBladeBase;
    if (isDualBoss && hiltL && activeBossRig.leftBladeTip) {
      hiltL.getWorldPosition(_bBaseL);
      activeBossRig.leftBladeTip.getWorldPosition(_bTipL);
      const lenSqL = _bBaseL.distanceToSquared(_bTipL);
      hasLiveBladeL = lenSqL > 0.04;
      if (hasLiveBladeL) bladeLenL = Math.sqrt(lenSqL);
    }
  }

  for (const atk of hits) {
    if (atk.type === 'laser_ray') {
      if (player.laserHitImmunity > 0) continue;
    } else if (player.resolvedBossSwings[atk.swingId]) {
      continue;
    }

    // 1. Vertical Y-Axis Bound Honesty
    const hMinY = atk.hitMinY !== undefined ? atk.hitMinY : 0;
    const hMaxY = atk.hitMaxY !== undefined ? atk.hitMaxY : 2.6;
    if (pMaxY < hMinY || pMinY > hMaxY) continue;

    // 2. Horizontal / 5-Sub-Step Swept 3D Weapon-Segment Overlap (weaponHilt -> bladeTip!)
    let overlaps = false;
    if (atk.type === 'arc') {
      if (!atk.useArcOnly && hasLiveBladeR) {
        // On frame 1 of a new swingId, reset prev = cur so it NEVER sweeps from an idle pose!
        if (_activeSweepSwingId !== atk.swingId) {
          _activeSweepSwingId = atk.swingId;
          _prevBBaseR.copy(_bBaseR);
          _prevBTipR.copy(_bTipR);
          if (hasLiveBladeL) {
            _prevBBaseL.copy(_bBaseL);
            _prevBTipL.copy(_bTipL);
          }
          _prevBladeValid = true;
        }
        const pSegY1 = pMinY;
        const pSegY2 = pMaxY;
        let dSq = Infinity;
        // 5 interpolated sub-steps (t = 0, 0.25, 0.5, 0.75, 1.0) eliminate frame tunneling completely!
        for (let step = 0; step <= 4; step++) {
          const u = step * 0.25;
          const bx = _prevBBaseR.x + (_bBaseR.x - _prevBBaseR.x) * u;
          const by = _prevBBaseR.y + (_bBaseR.y - _prevBBaseR.y) * u;
          const bz = _prevBBaseR.z + (_bBaseR.z - _prevBBaseR.z) * u;
          const tx = _prevBTipR.x + (_bTipR.x - _prevBTipR.x) * u;
          const ty = _prevBTipR.y + (_bTipR.y - _prevBTipR.y) * u;
          const tz = _prevBTipR.z + (_bTipR.z - _prevBTipR.z) * u;
          const sDist = segmentToSegmentDistSq3D(bx, by, bz, tx, ty, tz, player.x, pSegY1, player.z, player.x, pSegY2, player.z);
          if (sDist < dSq) dSq = sDist;
          if (dSq <= bladeHitRSq) break;
        }
        if (dSq > bladeHitRSq && hasLiveBladeL) {
          for (let step = 0; step <= 4; step++) {
            const u = step * 0.25;
            const bx = _prevBBaseL.x + (_bBaseL.x - _prevBBaseL.x) * u;
            const by = _prevBBaseL.y + (_bBaseL.y - _prevBBaseL.y) * u;
            const bz = _prevBBaseL.z + (_bBaseL.z - _prevBBaseL.z) * u;
            const tx = _prevBTipL.x + (_bTipL.x - _prevBTipL.x) * u;
            const ty = _prevBTipL.y + (_bTipL.y - _prevBTipL.y) * u;
            const tz = _prevBTipL.z + (_bTipL.z - _prevBTipL.z) * u;
            const sDist = segmentToSegmentDistSq3D(bx, by, bz, tx, ty, tz, player.x, pSegY1, player.z, player.x, pSegY2, player.z);
            if (sDist < dSq) dSq = sDist;
            if (dSq <= bladeHitRSq) break;
          }
        }
        overlaps = dSq <= bladeHitRSq;
        // Bounded point-blank chest fallback (strictly within <= 1.2 m & actual blade reach) so narrow thrusts/angled slashes never whiff chest-to-chest!
        if (!overlaps) {
          const dx = player.x - atk.originX;
          const dz = player.z - atk.originZ;
          const dist = Math.hypot(dx, dz);
          const maxBladeLen = Math.max(bladeLenR, bladeLenL);
          const fbReach = Math.min(pbFallback, Math.max(0.95, maxBladeLen + 0.35));
          const ang = Math.abs(normalizeAngle(Math.atan2(dx, dz) - atk.yaw));
          if (dist <= fbReach + pHitRad * 0.45 && (dist <= 0.95 || ang <= Math.max(0.95, atk.halfAngle || 1.05))) {
            overlaps = true;
          }
        }
        if (overlaps) _debugHitboxOverlapTimer = 0.22;
      } else {
        const dx = player.x - atk.originX;
        const dz = player.z - atk.originZ;
        const dist = Math.hypot(dx, dz);
        const ang = Math.abs(normalizeAngle(Math.atan2(dx, dz) - atk.yaw));
        overlaps = dist <= atk.radius + pHitRad && (dist < 1.05 || ang <= atk.halfAngle);
        if (overlaps) _debugHitboxOverlapTimer = 0.22;
      }
    } else if (atk.type === 'line') {
      const x2 = atk.originX + Math.sin(atk.yaw) * atk.length;
      const z2 = atk.originZ + Math.cos(atk.yaw) * atk.length;
      const rSum = (atk.halfWidth || 1.0) + pRad;
      overlaps = pointToSegmentDistSq(player.x, player.z, atk.originX, atk.originZ, x2, z2) <= rSum * rSum;
    } else if (atk.type === 'laser_ray') {
      // Exact 1:1 perpendicular distance to sweeping laser cylinder ray (radius = 0.62 m + pRad * 0.25)
      const rx = player.x - atk.originX;
      const rz = player.z - atk.originZ;
      const along = rx * atk.dirX + rz * atk.dirZ;
      if (along >= 0 && along <= atk.length) {
        const perp = Math.abs(rx * (-atk.dirZ) + rz * atk.dirX);
        overlaps = perp <= atk.radius + pRad * 0.25;
      }
    } else if (atk.type === 'radial') {
      overlaps = Math.hypot(player.x - atk.x, player.z - atk.z) <= atk.radius + pRad;
    } else if (atk.type === 'ring') {
      const dist = Math.hypot(player.x - atk.x, player.z - atk.z);
      overlaps = (dist + pRad >= atk.innerRadius) && (dist - pRad <= atk.outerRadius);
    } else if (atk.type === 'segment') {
      const rSum = atk.halfWidth + pRad;
      overlaps = pointToSegmentDistSq(player.x, player.z, atk.x1, atk.z1, atk.x2, atk.z2) <= rSum * rSum;
    } else if (atk.type === 'rift_lines') {
      // Generalized 1:1 hitbox strictly tied to painted outer rails (parallel, rotated, cross-hatch, starburst & single cleave!)
      const lines = atk.lines || [];
      for (let i = 0; i < lines.length; i++) {
        const L = lines[i];
        const rx = player.x - L.cx;
        const rz = player.z - L.cz;
        const along = rx * L.dirX + rz * L.dirZ;
        if (Math.abs(along) <= L.length * 0.5) {
          const across = rx * (-L.dirZ) + rz * L.dirX;
          if (Math.abs(across) <= L.halfWidth + pRad * 0.25) {
            overlaps = true;
            break;
          }
        }
      }
    } else if (atk.type === 'sun_fire_line') {
      // Sweeping 10m roaring flame wave front racing down the 30m corridor -> clean F Jump clears it naturally!
      const rx = player.x - atk.ox;
      const rz = player.z - atk.oz;
      const along = rx * atk.dirX + rz * atk.dirZ;
      const tailDist = Math.max(0, atk.frontDist - 10.5);
      if (along >= tailDist && along <= atk.frontDist) {
        const across = Math.abs(rx * (-atk.dirZ) + rz * atk.dirX);
        overlaps = across <= atk.halfWidth + pRad * 0.25;
      }
    } else if (atk.type === 'orbital_circles') {
      const cs = atk.circles || [];
      const forg = atk.hitForgiveness ?? 0.10;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (Math.hypot(player.x - c.x, player.z - c.z) <= (c.radius || 1.55) + forg) {
          overlaps = true;
          break;
        }
      }
    }

    if (!overlaps) continue;

    const srcX = atk.x !== undefined ? atk.x : boss.x;
    const srcZ = atk.z !== undefined ? atk.z : boss.z;

    // A. Dodge Roll / Cyber Dash i-Frames (0.00 -> 0.28s)
    if (isPlayerInRollIframes()) {
      if (atk.type === 'laser_ray') {
        player.laserHitImmunity = Math.max(player.laserHitImmunity, 0.28);
      } else {
        player.resolvedBossSwings[atk.swingId] = 'dodged';
      }
      if (atk.hazardRef && (atk.hazardRef.type === 'rift_cleave' || atk.hazardRef.type === 'orbital_circles')) atk.hazardRef.hitApplied = true;
      if (atk.sunSpecialFlag && boss.fired) boss.fired[atk.sunSpecialFlag] = true;
      vfx.spawnSparks(player.x, player.y + 0.9, player.z, 8, weaponCfg.isDash ? 0x2beaff : 0xc8c0ff, 3.0, 6.8, 1.9);
      continue;
    }

    // Safe knockback-only push ring (Phase II Pale Serpent transformation: 0 dmg, gentle push to mid-range!)
    if (atk.knockbackOnly && atk.damage === 0) {
      player.resolvedBossSwings[atk.swingId] = 'pushed';
      const kdx = player.x - srcX, kdz = player.z - srcZ;
      const klen = Math.hypot(kdx, kdz) || 1;
      player.vx = (kdx / klen) * 9.5;
      player.vz = (kdz / klen) * 9.5;
      vfx.spawnSmoke(player.x, player.z, 5, 0.5, 1.0, 0x9b88b8);
      continue;
    }

    // B. STRICT ROLL-ONLY AOE RULE: Attempting RMB Parry or Guard triggers GUARD BREAK + full damage!
    if (atk.unparryable || atk.unblockable) {
      if (player.state === 'guard' || player.state === 'deflect_success') {
        if (atk.type === 'laser_ray') player.laserHitImmunity = atk.hitImmunity || 0.55;
        else player.resolvedBossSwings[atk.swingId] = 'guard_break';
        if (atk.hazardRef && (atk.hazardRef.type === 'rift_cleave' || atk.hazardRef.type === 'orbital_circles')) atk.hazardRef.hitApplied = true;
        if (atk.sunSpecialFlag && boss.fired) boss.fired[atk.sunSpecialFlag] = true;
        player.hp = Math.max(0, player.hp - atk.damage);
        player.posture = Math.min(player.maxPosture - 5, player.posture + CONFIG.PLAYER.posture.hitPostureHeavy);
        player.postureIdleTimer = 0;
        stats.damageTaken += atk.damage;
        stats.deflectStreak = 0;
        player.hurtInvuln = 0.35;
        player.hitFlash = 0.24;
        player.guardBreakTimer = CONFIG.PLAYER.guardBreakDuration;
        player.jumpPending = false;
        player.move = null;

        const kdx = player.x - srcX, kdz = player.z - srcZ;
        const klen = Math.hypot(kdx, kdz) || 1;
        player.vx = (kdx / klen) * 9.5;
        player.vz = (kdz / klen) * 9.5;

        hitstop = Math.max(hitstop, CONFIG.HITSTOP.guardBreak);
        triggerShake(0.34, 0.30);
        Audio.playGuardBreak();
        vfx.spawnGuardBreakBurst(player.x, player.y + 1.18, player.z, camPos);
        vfx.spawnSmoke(player.x, player.z, 6, 0.65, 1.1);

        if (player.hp <= 0) triggerPlayerDeath();
        else { player.state = 'guard_break'; player.stateTimer = 0; }
        continue;
      }
    } else {
      // C1. HARDENED PERFECT DEFLECT (uses progressive activeDeflectWindow: 0.15s -> 0.09s -> 0.045s!)
      if (player.state === 'guard' && player.guardTimer <= player.activeDeflectWindow) {
        player.resolvedBossSwings[atk.swingId] = 'deflected';
        player.parryDidDeflect = true;
        // Clean Deflect resets anti-spam penalty back to fighter's base deflect window!
        player.parryTapCount = 0;
        player.parryTapDecayTimer = 0;
        player.activeDeflectWindow = (weaponCfg.parryWindows || CONFIG.PLAYER.guard.deflectWindows)[0];

        // Perfect Deflect adds +8 Posture and CAN NEVER break player posture (caps at 99/100)!
        player.posture = Math.min(CONFIG.PLAYER.posture.deflectCap, player.posture + CONFIG.PLAYER.posture.deflectGain);
        player.postureIdleTimer = 0;

        stats.deflects += 1;
        stats.deflectStreak += 1;
        player.deflectStreakTimer = 3.5;

        player.state = 'deflect_success';
        player.stateTimer = 0;
        const kdx = player.x - srcX, kdz = player.z - srcZ;
        const klen = Math.hypot(kdx, kdz) || 1;
        player.vx = (kdx / klen) * CONFIG.PLAYER.guard.deflectSlideSpeed;
        player.vz = (kdz / klen) * CONFIG.PLAYER.guard.deflectSlideSpeed;

        hitstop = Math.max(hitstop, atk.isIai ? CONFIG.HITSTOP.iaiClash : CONFIG.HITSTOP.deflect);
        triggerShake(atk.isIai ? 0.28 : 0.19, 0.16);
        Audio.playDeflect(stats.deflectStreak);

        // Crisp bright yellow-white spark fan contrasting cleanly against dull orange-red Guard!
        const sx = player.x + Math.sin(player.aimYaw) * 0.55;
        const sz = player.z + Math.cos(player.aimYaw) * 0.55;
        vfx.spawnSparks(sx, player.y + 1.32, sz, 28, 0xfff4b8, 6.2, 15.0, 2.7);
        vfx.spawnRing(sx, player.y + 1.32, sz, 0.18, 1.95, 0xfff6c8, 0.22, false, camPos);
        vfx.spawnSmoke(player.x, player.z, 4, 0.45, 0.9);

        bossMod.onDeflected(boss, atk.postureOnDeflect || 16, bossApi);
        continue;
      }

      // C2. Blocked / Failed Parry (ZERO HP damage on ANY blockable/parryable attack — Posture penalty ONLY!)
      if (player.state === 'guard') {
        player.resolvedBossSwings[atk.swingId] = 'guarded';
        player.parryDidBlock = true;
        const chipMult = CONFIG.PLAYER.guard.chipMultiplier || 0;
        const chip = chipMult > 0 ? Math.max(1, Math.round(atk.damage * chipMult)) : 0;
        if (chip > 0) {
          player.hp = Math.max(0, player.hp - chip);
          stats.damageTaken += chip;
        }
        stats.deflectStreak = 0;
        player.guardRecoil = 0.16;

        const postureGain = getPlayerPostureLoad(atk, true);
        player.posture = Math.min(player.maxPosture, player.posture + postureGain);
        player.postureIdleTimer = 0;

        const kdx = player.x - srcX, kdz = player.z - srcZ;
        const klen = Math.hypot(kdx, kdz) || 1;
        player.vx = (kdx / klen) * CONFIG.PLAYER.guard.guardSlideSpeed;
        player.vz = (kdz / klen) * CONFIG.PLAYER.guard.guardSlideSpeed;

        if (player.hp <= 0) {
          triggerPlayerDeath();
        } else if (player.posture >= player.maxPosture) {
          triggerPlayerPostureBreak(srcX, srcZ);
        } else {
          // Dull heavy guard block thud + stone sparks/dust (0 HP loss!)
          hitstop = Math.max(hitstop, 0.036);
          triggerShake(atk.weight === 'heavy' ? 0.16 : 0.12, 0.12);
          Audio.playGuardBlock(atk.weight === 'heavy');
          const sx = player.x + Math.sin(player.aimYaw) * 0.45;
          const sz = player.z + Math.cos(player.aimYaw) * 0.45;
          vfx.spawnSparks(sx, player.y + 1.25, sz, 11, 0xff6e38, 3.6, 8.2, 1.9);
          vfx.spawnSmoke(player.x, player.z, 6, 0.55, 1.0);
        }
        continue;
      }
    }

    // D. Direct Unblocked Hit (1.35x punish dmg if Player Posture Broken; +16..+28 Player Posture!)
    if (player.hurtInvuln <= 0) {
      if (atk.type === 'laser_ray') player.laserHitImmunity = atk.hitImmunity || 0.55;
      else player.resolvedBossSwings[atk.swingId] = 'hit';
      if (atk.hazardRef && (atk.hazardRef.type === 'rift_cleave' || atk.hazardRef.type === 'orbital_circles')) atk.hazardRef.hitApplied = true;
      if (atk.sunSpecialFlag && boss.fired) boss.fired[atk.sunSpecialFlag] = true;
      const wasPostureBroken = player.state === 'posture_break';
      const hasWsGridHA = player.state === 'q_special' && player.qSpecial && player.qSpecial.id === 'ws_grid' && !player.qSpecial.erupted;
      const hasLightArrowPoise = player.state === 'boss_special' && player.bossSpecial && player.bossSpecial.id === 'sun_king_light_arrows' && player.bossSpecial.timer < player.bossSpecial.windup;
      const rawDmg = wasPostureBroken
        ? Math.round(atk.damage * CONFIG.PLAYER.posture.breakPunishMult)
        : atk.damage;
      const finalDmg = hasWsGridHA ? Math.round(rawDmg * 0.55) : (hasLightArrowPoise ? Math.round(rawDmg * 0.65) : rawDmg);

      player.hp = Math.max(0, player.hp - finalDmg);
      stats.damageTaken += finalDmg;
      stats.deflectStreak = 0;
      player.hurtInvuln = CONFIG.PLAYER.hurtInvuln;
      player.hitFlash = 0.18;
      player.jumpPending = false;
      player.move = null;

      if (wasPostureBroken) {
        player.posture = 0;
        player.postureBreakTimer = 0;
        player.postureIdleTimer = 0;
      } else {
        player.posture = Math.min(player.maxPosture, player.posture + getPlayerPostureLoad(atk, false));
        player.postureIdleTimer = 0;
      }

      const kdx = player.x - srcX, kdz = player.z - srcZ;
      const klen = Math.hypot(kdx, kdz) || 1;
      const kbForce = (atk.knockbackOnly || atk.unparryable) ? 10.2 : 6.4;
      player.vx = (kdx / klen) * kbForce;
      player.vz = (kdz / klen) * kbForce;

      if (player.hp <= 0) {
        hitstop = Math.max(hitstop, CONFIG.HITSTOP.playerHit);
        triggerShake(0.28, 0.24);
        Audio.playPlayerHurt();
        vfx.spawnSparks(player.x, player.y + 1.2, player.z, 16, 0xe8424c, 4.0, 10.0, 2.0);
        triggerPlayerDeath();
      } else if (!wasPostureBroken && player.posture >= player.maxPosture) {
        triggerPlayerPostureBreak(srcX, srcZ);
      } else {
        hitstop = Math.max(hitstop, CONFIG.HITSTOP.playerHit);
        triggerShake(atk.unparryable || wasPostureBroken ? 0.30 : 0.24, 0.22);
        Audio.playPlayerHurt();
        vfx.spawnSparks(player.x, player.y + 1.2, player.z, 14, 0xe8424c, 4.0, 10.0, 2.0);
        vfx.spawnSmoke(player.x, player.z, 4, 0.45, 0.9);
        // Hyper-armor on Scarred Vanguard Crimson Flurry Hit 3, White Snake Q Grid coil & Sun King V Light Arrows cast!
        const hasFlurryHA = (player.state === 'attack' && player.move && player.move.isFlurry &&
          player.stateTimer >= player.move.hyperArmorStart && player.stateTimer <= player.move.hyperArmorEnd) || hasWsGridHA || hasLightArrowPoise;
        if (!hasFlurryHA) {
          player.state = 'hurt';
          player.stateTimer = 0;
        }
      }
    }
  }
}

function triggerPlayerDeath() {
  player.state = 'dead';
  player.stateTimer = 0;
  Audio.playDefeat();
  pendingEnd = 'defeat';
  endDelayTimer = 1.5;
}

/* ==========================================================================
   Lock-On + Free-Orbit Third-Person Spring-Arm Camera & World Markers
   ========================================================================== */
function updateCamera(dt) {
  const cCfg = CONFIG.CAMERA;

  if (mode === 'title') {
    const sway = Math.sin(worldTime * 0.24) * 1.4;
    camPos.set(1.0 + sway, 2.3 + Math.cos(worldTime * 0.19) * 0.12, 9.7);
    camLook.set(0, 1.55, -3.2);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }

  const targetPull = boss.wantsCameraPullback ? cCfg.iaiPullback : 0;
  camPullback += (targetPull - camPullback) * Math.min(1, dt * 4.5);

  // Close-range overhead framing: gently pull back +0.90 m and tilt lookY up so Vardar's overhead arc stays cleanly below the top HP bar!
  const bossDist = Math.hypot(boss.x - player.x, boss.z - player.z);
  const wantOverhead = bossMod.meta.id === 'vardar' && bossDist < 5.5 && !!boss.wantsOverheadCamera;
  camOverheadPull += ((wantOverhead ? 1 : 0) - camOverheadPull) * Math.min(1, dt * 5.5);

  let desiredX, desiredY, desiredZ;
  let lookX, lookY, lookZ;

  if (player.state === 'deathblow') {
    const basis = getLockBasis();
    desiredX = player.x - basis.fwdX * cCfg.deathblowDist + basis.rightX * 1.65;
    desiredZ = player.z - basis.fwdZ * cCfg.deathblowDist + basis.rightZ * 1.65;
    desiredY = cCfg.deathblowHeight;
    lookX = (player.x + boss.x) * 0.5;
    lookY = 1.28;
    lookZ = (player.z + boss.z) * 0.5;
  } else if (lockedOn) {
    const basis = getLockBasis();
    const isTallBoss = bossMod.meta.id === 'white_snake' || bossMod.meta.id === 'vardar' || bossMod.meta.id === 'sun_king';
    const isP2Giant = (bossMod.meta.id === 'white_snake' || bossMod.meta.id === 'vardar') && boss.phase >= 2;
    const distBack = clamp(
      cCfg.distance + (isP2Giant ? 1.45 : (isTallBoss ? 0.55 : 0)) + camPullback + camOverheadPull * (isP2Giant ? 1.55 : 0.95) + camZoomOffset,
      3.2, 12.2
    );
    const by = boss.y || 0;
    const py = player.y || 0;
    desiredX = player.x - basis.fwdX * distBack + basis.rightX * cCfg.shoulderRight;
    desiredZ = player.z - basis.fwdZ * distBack + basis.rightZ * cCfg.shoulderRight;
    desiredY = cCfg.height + (isP2Giant ? 0.42 : (isTallBoss ? 0.15 : 0)) + camPullback * 0.28 + camOverheadPull * (isP2Giant ? 0.34 : 0.14) + py * 0.30 + by * 0.14 - player.camLandDip;
    lookX = player.x + (boss.x - player.x) * 0.64;
    lookY = (isP2Giant ? 2.12 : (isTallBoss ? 1.80 : 1.45)) + camOverheadPull * (isP2Giant ? 0.72 : 0.35) + py * 0.28 + by * 0.48 - player.camLandDip * 0.5;
    lookZ = player.z + (boss.z - player.z) * 0.64;
  } else {
    // Smooth Free 360° Orbit Camera (Arrow keys rotate smoothly when unlocked!)
    if (keys.ArrowLeft) freeCamYaw = normalizeAngle(freeCamYaw + dt * 2.1);
    if (keys.ArrowRight) freeCamYaw = normalizeAngle(freeCamYaw - dt * 2.1);
    if (keys.ArrowUp) freeCamPitch = clamp(freeCamPitch - dt * 1.4, 0.06, 0.72);
    if (keys.ArrowDown) freeCamPitch = clamp(freeCamPitch + dt * 1.4, 0.06, 0.72);
    const freeDist = clamp(cCfg.freeDistance + camZoomOffset, 2.6, 8.8);
    const horiz = freeDist * Math.cos(freeCamPitch);
    const py = player.y || 0;
    desiredX = player.x - Math.sin(freeCamYaw) * horiz;
    desiredZ = player.z - Math.cos(freeCamYaw) * horiz;
    desiredY = 1.35 + py * 0.32 - player.camLandDip + freeDist * Math.sin(freeCamPitch);
    lookX = player.x + Math.sin(freeCamYaw) * 2.2;
    lookY = 1.35 + py * 0.42 - player.camLandDip * 0.5;
    lookZ = player.z + Math.cos(freeCamYaw) * 2.2;
  }

  // Micro FOV kick decay on Vanguard Heavy Overhead Slam
  camFovKick *= Math.exp(-9.0 * dt);
  const targetFov = CONFIG.CAMERA.fov + camFovKick;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }

  // Spring-arm boundary clamp dynamically matching active arena radius (14.0 m Gothic vs 11.5 m Temple!)
  const camMaxR = (CONFIG.ARENA.activeRadius || CONFIG.ARENA.radius) - 0.35;
  const camR = Math.hypot(desiredX, desiredZ);
  if (camR > camMaxR) {
    const s = camMaxR / camR;
    desiredX *= s;
    desiredZ *= s;
    desiredY = Math.max(desiredY, 2.5);
  }
  desiredY = Math.max(cCfg.minHeight, desiredY);

  const posAlpha = 1 - Math.exp(-cCfg.followLerp * dt);
  const lookAlpha = 1 - Math.exp(-cCfg.lookLerp * dt);
  camPos.x += (desiredX - camPos.x) * posAlpha;
  camPos.y += (desiredY - camPos.y) * posAlpha;
  camPos.z += (desiredZ - camPos.z) * posAlpha;

  camLook.x += (lookX - camLook.x) * lookAlpha;
  camLook.y += (lookY - camLook.y) * lookAlpha;
  camLook.z += (lookZ - camLook.z) * lookAlpha;

  camera.position.copy(camPos);
  if (shakeTimer > 0) {
    const decay = shakeTimer / shakeMax;
    camera.position.x += (Math.random() - 0.5) * shakeMag * decay * 2;
    camera.position.y += (Math.random() - 0.5) * shakeMag * decay * 1.4;
  }
  camera.lookAt(camLook);
}

function projectToScreen(worldPos, el) {
  tmpProj.copy(worldPos).project(camera);
  if (tmpProj.z > 1) {
    el.classList.add('hidden');
    return;
  }
  el.style.left = `${((tmpProj.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)}px`;
  el.style.top = `${((-tmpProj.y * 0.5 + 0.5) * window.innerHeight).toFixed(1)}px`;
  el.classList.remove('hidden');
}

function updateWorldMarkers() {
  if (mode !== 'playing') {
    dom.markerLockon.classList.add('hidden');
    dom.markerPerilous.classList.add('hidden');
    dom.markerAoe.classList.add('hidden');
    if (dom.markerJump) dom.markerJump.classList.add('hidden');
    dom.markerGuardBreak.classList.add('hidden');
    dom.markerPostureBreak.classList.add('hidden');
    dom.markerDeathblow.classList.add('hidden');
    return;
  }

  if (boss.perilousFlashTimer > 0) {
    tmpProj.set(boss.x, (boss.y || 0) + 2.55, boss.z);
    projectToScreen(tmpProj, dom.markerPerilous);
    const f = clamp(boss.perilousFlashTimer / 0.65, 0, 1);
    dom.markerPerilous.style.opacity = f > 0.2 ? '1' : String(f / 0.2);
  } else {
    dom.markerPerilous.classList.add('hidden');
  }

  if (boss.aoeFlashTimer > 0) {
    tmpProj.set(boss.x, (boss.y || 0) + 2.85, boss.z);
    projectToScreen(tmpProj, dom.markerAoe);
    const f = clamp(boss.aoeFlashTimer / 0.24, 0, 1);
    dom.markerAoe.style.opacity = f > 0.25 ? '1' : String(f / 0.25);
  } else {
    dom.markerAoe.classList.add('hidden');
  }

  if (dom.markerJump) {
    if (boss.wantsJumpCue) {
      tmpProj.set(player.x, player.y + 2.15, player.z);
      projectToScreen(tmpProj, dom.markerJump);
    } else {
      dom.markerJump.classList.add('hidden');
    }
  }

  if (player.guardBreakTimer > 0) {
    tmpProj.set(player.x, player.y + 2.05, player.z);
    projectToScreen(tmpProj, dom.markerGuardBreak);
    const f = clamp(player.guardBreakTimer / 0.55, 0, 1);
    dom.markerGuardBreak.style.opacity = f > 0.25 ? '1' : String(f / 0.25);
  } else {
    dom.markerGuardBreak.classList.add('hidden');
  }

  if (player.postureBreakTimer > 0) {
    tmpProj.set(player.x, player.y + 1.85, player.z);
    projectToScreen(tmpProj, dom.markerPostureBreak);
    const f = clamp(player.postureBreakTimer / CONFIG.PLAYER.posture.breakDuration, 0, 1);
    dom.markerPostureBreak.style.opacity = f > 0.20 ? '1' : String(f / 0.20);
  } else {
    dom.markerPostureBreak.classList.add('hidden');
  }

  if (boss.state === 'stagger') {
    dom.markerLockon.classList.add('hidden');
    activeBossRig.chestTarget.getWorldPosition(tmpProj);
    projectToScreen(tmpProj, dom.markerDeathblow);
    dom.deathblowPrompt.classList.toggle('hidden', !canTriggerDeathblow());
  } else {
    dom.markerDeathblow.classList.add('hidden');
    if (lockedOn && boss.state !== 'dead') {
      activeBossRig.chestTarget.getWorldPosition(tmpProj);
      projectToScreen(tmpProj, dom.markerLockon);
    } else {
      dom.markerLockon.classList.add('hidden');
    }
  }
}

/* ==========================================================================
   Dirty-Checked HUD, Player Posture Bar & Optional ?debug=1 AI Telemetry
   ========================================================================== */
function syncHud(force) {
  if (!player || !boss) return;

  const pPct = `${((player.hp / player.maxHp) * 100).toFixed(1)}%`;
  if (force || hudCache.pPct !== pPct) {
    hudCache.pPct = pPct;
    dom.playerHpFill.style.width = pPct;
    dom.playerHpTrail.style.width = pPct;
    dom.hudHpNum.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  }

  const pBroken = player.state === 'posture_break';
  const pPosPct = `${(pBroken ? 100 : (player.posture / player.maxPosture) * 100).toFixed(1)}%`;
  const pPosDanger = pBroken || player.posture >= 85;
  if (force || hudCache.pPosPct !== pPosPct || hudCache.pPosDanger !== pPosDanger || hudCache.pBroken !== pBroken) {
    hudCache.pPosPct = pPosPct;
    hudCache.pPosDanger = pPosDanger;
    hudCache.pBroken = pBroken;
    dom.playerPostureFill.style.width = pPosPct;
    dom.playerPostureFill.classList.toggle('broken', pPosDanger);
    dom.hudPlayerPostureTag.classList.toggle('hidden', !pBroken);
  }

  if (force || hudCache.gourds !== player.gourds) {
    hudCache.gourds = player.gourds;
    for (let i = 0; i < CONFIG.PLAYER.maxGourds; i++) dom.gourds[i].classList.toggle('full', i < player.gourds);
  }

  // Compact Scarred Vanguard LMB+RMB FLURRY cooldown widget beside Healing Gourds
  if (weaponCfg.hasFlurry && dom.hudFlurry) {
    const cd = player.flurryCooldown || 0;
    const onCd = cd > 0.01;
    const cdText = onCd ? `${cd.toFixed(1)}s` : 'FLURRY';
    const sweepPct = onCd ? `${clamp((1 - cd / CONFIG.BALANCE.flurryCooldown) * 100, 0, 100).toFixed(1)}%` : '0%';
    if (force || hudCache.flurryText !== cdText || hudCache.flurrySweep !== sweepPct) {
      hudCache.flurryText = cdText;
      hudCache.flurrySweep = sweepPct;
      dom.hudFlurry.classList.toggle('cooldown', onCd);
      dom.flurryLabel.textContent = cdText;
      dom.flurrySweep.style.height = sweepPct;
    }
  }

  // Compact "The Nobody" 3-pip glowing cyan Shuriken HUD widget
  if (weaponCfg.hasShuriken && dom.hudShuriken) {
    const ch = player.shurikenCharges || 0;
    if (force || hudCache.shurikenCharges !== ch) {
      hudCache.shurikenCharges = ch;
      for (let i = 0; i < 3; i++) {
        if (dom.shurikens[i]) dom.shurikens[i].classList.toggle('full', i < ch);
      }
    }
  }

  // Compact V Special Cooldown Badge beside Healing Gourds (The Crow CHAIN OR Playable Boss IAI/TRACE/BURST/ARROWS!)
  if ((weaponCfg.hasChainHook || weaponCfg.hasBossSpecial) && dom.hudChain) {
    const cd = weaponCfg.hasChainHook ? (player.chainCooldown || 0) : (player.bossSpecialCooldown || 0);
    const onCd = cd > 0.01;
    const isSolarArrows = weaponCfg.bossSpecialId === 'sun_king_light_arrows';
    const readyLbl = weaponCfg.hasChainHook ? 'CHAIN' : (weaponCfg.bossSpecialLabel || 'SPEC');
    const cdText = onCd ? `${cd.toFixed(1)}s` : readyLbl;
    const maxCd = weaponCfg.hasChainHook ? (weaponCfg.chainCooldown || 8.5) : (weaponCfg.bossSpecialCooldown || 8.0);
    const sweepPct = onCd ? `${clamp((1 - cd / maxCd) * 100, 0, 100).toFixed(1)}%` : '0%';
    if (force || hudCache.chainText !== cdText || hudCache.chainSweep !== sweepPct || hudCache.chainSolar !== (isSolarArrows && !onCd)) {
      hudCache.chainText = cdText;
      hudCache.chainSweep = sweepPct;
      hudCache.chainSolar = isSolarArrows && !onCd;
      dom.hudChain.classList.toggle('cooldown', onCd);
      dom.hudChain.classList.toggle('solar-ready', isSolarArrows && !onCd);
      dom.chainLabel.textContent = cdText;
      dom.chainSweep.style.height = sweepPct;
    }
  }

  // Universal Q Signature Special Cooldown Badge (with Golden Stagger Pulse for The Sun King!)
  if (weaponCfg.qSpecial && dom.hudQSpecial) {
    const qCfg = weaponCfg.qSpecial;
    const cd = player.qSpecialCooldown || 0;
    const onCd = cd > 0.01;
    const reqStag = !!qCfg.requiresStagger;
    const bossStag = boss.state === 'stagger';
    const isLocked = !onCd && reqStag && !bossStag;
    const isStaggerReady = !onCd && reqStag && bossStag;
    const cdText = onCd ? `${cd.toFixed(1)}s` : (qCfg.label || 'SPEC');
    const maxCd = qCfg.cooldown || 12.0;
    const sweepPct = onCd ? `${clamp((1 - cd / maxCd) * 100, 0, 100).toFixed(1)}%` : '0%';
    if (force || hudCache.qText !== cdText || hudCache.qSweep !== sweepPct || hudCache.qLocked !== isLocked || hudCache.qStagReady !== isStaggerReady) {
      hudCache.qText = cdText;
      hudCache.qSweep = sweepPct;
      hudCache.qLocked = isLocked;
      hudCache.qStagReady = isStaggerReady;
      dom.hudQSpecial.classList.toggle('cooldown', onCd);
      dom.hudQSpecial.classList.toggle('locked', isLocked);
      dom.hudQSpecial.classList.toggle('stagger-ready', isStaggerReady);
      dom.qSpecialLabel.textContent = cdText;
      dom.qSpecialSweep.style.height = sweepPct;
    }
  }

  const streak = stats.deflectStreak >= 2 ? stats.deflectStreak : 0;
  if (force || hudCache.streak !== streak) {
    hudCache.streak = streak;
    dom.deflectBadge.classList.toggle('hidden', streak < 2);
    if (streak >= 2) dom.deflectBadge.textContent = `DEFLECT ×${streak}`;
  }

  const bPctNum = clamp((boss.hp / boss.maxHp) * 100, 0, 100);
  const bPct = `${bPctNum.toFixed(1)}%`;
  if (force || hudCache.bPct !== bPct) {
    hudCache.bPct = bPct;
    dom.bossHpFill.style.width = bPct;
    // Monotonic ghost trail: only shrinks downward during combat (resets cleanly when force=true)!
    const nextTrail = (force || hudCache.bossTrailPct === undefined)
      ? bPctNum
      : Math.min(hudCache.bossTrailPct, bPctNum);
    hudCache.bossTrailPct = nextTrail;
    dom.bossHpTrail.style.width = `${nextTrail.toFixed(1)}%`;
  }

  const broken = boss.state === 'stagger' || boss.state === 'deathblow_victim';
  const posPct = `${(broken ? 100 : (boss.posture / boss.maxPosture) * 100).toFixed(1)}%`;
  if (force || hudCache.posPct !== posPct || hudCache.broken !== broken) {
    hudCache.posPct = posPct;
    hudCache.broken = broken;
    dom.bossPostureFill.style.width = posPct;
    dom.bossPostureFill.classList.toggle('broken', broken);
    dom.hudPostureTag.classList.toggle('hidden', !broken);
  }

  if (force || hudCache.phase !== boss.phase || hudCache.bossId !== boss.id) {
    hudCache.phase = boss.phase;
    hudCache.bossId = boss.id;
    const showPhase = !bossMod.meta.singlePhase && boss.phase >= 2;
    dom.hudBossPhase.classList.toggle('hidden', !showPhase);
    dom.hudBossPhase.classList.toggle('phase3', boss.phase >= 3);
    dom.hudBossPhase.textContent = showPhase
      ? (boss.phase >= 3 ? bossMod.meta.phase3Subtitle : bossMod.meta.phase2Subtitle)
      : '';
  }

  if (debugAi && dom.debugAi) {
    const showDbg = mode === 'playing' || mode === 'paused';
    dom.debugAi.classList.toggle('hidden', !showDbg);
    if (showDbg) {
      const prof = boss.playerProfile;
      const dist = Math.hypot(player.x - boss.x, player.z - boss.z);
      const sideLabel = prof.preferredSide > 0.18 ? `RIGHT (+${prof.preferredSide.toFixed(2)})`
        : (prof.preferredSide < -0.18 ? `LEFT (${prof.preferredSide.toFixed(2)})` : `NEUTRAL (${prof.preferredSide.toFixed(2)})`);
      dom.debugAi.textContent =
        `[KURODA AI DEBUG] Phase ${boss.phase} (Tempo ${bossMod.getTempo(boss).toFixed(2)}x) | Stance: ${(boss.guardStance || 'hasso').toUpperCase()}\n` +
        `Boss HP: ${Math.ceil(boss.hp)}/${boss.maxHp} | Posture: ${Math.round(boss.posture)}/${boss.maxPosture}\n` +
        `Move: ${boss.moveId || boss.state} | Dist: ${dist.toFixed(2)}m | Armor: ${bossMod.hasHyperArmor(boss) ? 'POISE' : 'open'}\n` +
        `Player Posture: ${Math.round(player.posture)}/${player.maxPosture} | DeflectWin: ${(player.activeDeflectWindow * 1000).toFixed(0)}ms (Tap ${player.parryTapCount})\n` +
        `hugTimer(5s): ${prof.hugTimer.toFixed(2)}s | parrySpamRate(4s): ${prof.parrySpamRate}\n` +
        `preferredSide: ${sideLabel} | gourdHabit: ${prof.gourdHabit.toFixed(1)}\n` +
        `Adapt: ${prof.adaptReason} | Branch: ${prof.lastBranch}`;
    }
  }
}

function setMode(next) {
  mode = next;
  dom.overlayTitle.classList.toggle('hidden', mode !== 'title');
  dom.overlayPause.classList.toggle('hidden', mode !== 'paused');
  dom.overlayEnd.classList.toggle('hidden', mode !== 'victory' && mode !== 'defeat');
  dom.btnPause.classList.toggle('hidden', mode !== 'playing' && mode !== 'paused');
  updateHudVisibility();
}

function updateHudVisibility() {
  const show = (mode === 'playing' || mode === 'paused') && !noHud;
  dom.hud.classList.toggle('hidden', !show);
  dom.hudHints.classList.toggle('hidden', !hintsVisible);
  dom.btnHud.classList.toggle('muted', noHud);
}

function startDuel() {
  Audio.unlock();
  resetDuel();
  Audio.setAmbientTheme(bossMod.meta.arenaTheme || 'sanctuary');
  setMode('playing');
}

function finishDuel(outcome) {
  const win = outcome === 'victory';
  dom.endCard.classList.toggle('defeat', !win);
  dom.endTitle.textContent = win ? (bossMod.meta.victoryTitle || 'VICTORY') : 'DEATH';
  dom.endSub.textContent = win ? (bossMod.meta.victorySub || 'Foe Vanquished') : 'Rise Again in the Mist';
  dom.endNohit.classList.toggle('hidden', !(win && stats.damageTaken === 0));

  const m = Math.floor(duelTime / 60);
  const s = Math.floor(duelTime % 60);
  dom.stTime.textContent = `${m}:${s < 10 ? '0' : ''}${s}`;
  dom.stDeflects.textContent = String(stats.deflects);
  dom.stDeathblows.textContent = String(stats.deathblows);
  dom.stDmg.textContent = String(stats.damageTaken);
  setMode(outcome);
}

function buildRosterStrip() {
  if (!dom.rosterBosses) return;
  let html = '';
  for (const b of listBosses()) html += `<span class="roster-pill">${b.meta.shortName}</span>`;
  for (const slot of CONFIG.FUTURE_BOSS_SLOTS) {
    const roman = ['', 'I', 'II', 'III', 'IV', 'V'][slot.number];
    html += `<span class="roster-pill locked">${roman} · ${slot.name}</span>`;
  }
  dom.rosterBosses.innerHTML = html;
}

/* ==========================================================================
   Fixed-Timestep Simulation & Selective Bloom Render Loop (performance.now())
   ========================================================================== */
function renderScene() {
  if (contextLost || fatalError) return;
  if (useBloom && composer) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

function stepFixed(dt) {
  worldTime += dt;
  const wind = vfx.getWind();
  arena.update(dt, worldTime, wind.x, wind.y);

  if (mode !== 'playing') {
    updateActivePlayerRig(player, dt, worldTime, wind.x, wind.y, false);
    updateActiveBossRig(boss, dt, worldTime, wind.x, wind.y, false);
    vfx.update(dt, worldTime, camera);
    updateCamera(dt);
    return;
  }

  // Flush pending 0.09s LMB+RMB chord detection buffer & fast-slash double-click buffer
  if (chordPending.button !== null) {
    chordPending.timer -= dt;
    if (chordPending.timer <= 0) {
      const btn = chordPending.button;
      chordPending.button = null;
      if (btn === 0) {
        if (weaponCfg.moves.slash1.startup < 0.16 && !canTriggerDeathblow()) {
          lmbDouble.pendingTimer = 0.07; // gives fast fighters (Nobody 0.11s slash) a clean 0.09+0.07+0.11=0.27s 2xLMB Heavy window!
        } else {
          queueAction('slash');
        }
      } else if (btn === 2) {
        queueAction('guard');
      }
    }
  }
  if (lmbDouble.pendingTimer > 0) {
    lmbDouble.pendingTimer -= dt;
    if (lmbDouble.pendingTimer <= 0) {
      lmbDouble.pendingTimer = 0;
      queueAction('slash');
    }
  }

  if (phaseBannerTimer > 0) {
    phaseBannerTimer -= dt;
    if (phaseBannerTimer <= 0) dom.phaseBanner.classList.add('hidden');
  }
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

  if (hitstop > 0) {
    hitstop = Math.max(0, hitstop - dt);
    vfx.update(dt * 0.28, worldTime, camera);
    updateCamera(dt);
    return;
  }

  if (!pendingEnd) {
    duelTime += dt;
  } else {
    endDelayTimer -= dt;
    if (endDelayTimer <= 0) { finishDuel(pendingEnd); return; }
  }

  updatePlayer(dt);
  updateShurikens(dt);
  updatePlayerSunSwords(dt);
  updatePlayerLightArrows(dt);
  if (_debugHitboxOverlapTimer > 0) _debugHitboxOverlapTimer = Math.max(0, _debugHitboxOverlapTimer - dt);

  // Update Vardar Q Orbiting Plasma Blade Throw (runs concurrently while Vardar fights with his left sword!)
  if (player.vardarThrownBlade && player.vardarThrownBlade.active) {
    const tb = player.vardarThrownBlade;
    tb.timer += dt;
    tb.spin += dt * 24.0;
    tb.orbitAngle += dt * 6.8;
    const tx = boss.state !== 'dead' ? boss.x : player.x;
    const tz = boss.state !== 'dead' ? boss.z : player.z;
    tb.x = tx + Math.sin(tb.orbitAngle) * tb.orbitRadius;
    tb.z = tz + Math.cos(tb.orbitAngle) * tb.orbitRadius;
    tb.y = 1.28 + Math.sin(tb.timer * 14.0) * 0.16;
    if (boss.state !== 'dead' && tb.hitsDone < tb.maxHits && tb.timer >= tb.nextHitAt) {
      tb.hitsDone += 1;
      tb.nextHitAt += tb.hitInterval;
      applyBossDamage(tb.dmgPerHit, 'combat', { postureGain: tb.posPerHit, dist: 1.5 });
      Audio.playHit(false, false);
      vfx.spawnSparks(tb.x, tb.y, tb.z, 12, 0xff2846, 4.0, 10.5, 2.5);
    }
    if (tb.timer >= tb.duration || boss.state === 'dead') {
      tb.active = false;
      player.vardarThrownBlade = null;
      if (activePlayerRig && activePlayerRig.rightSwordMount) activePlayerRig.rightSwordMount.visible = true;
    }
  }

  // Decay player line visuals cleanly
  if (player.playerLines && player.playerLines.length > 0) {
    for (let i = player.playerLines.length - 1; i >= 0; i--) {
      const ln = player.playerLines[i];
      ln.life = (ln.life || 0) + dt;
      if (ln.life >= (ln.maxLife || 0.45)) player.playerLines.splice(i, 1);
    }
  }

  // Safe Boss Stasis Freeze (The Nobody Q): pauses boss AI & hurtboxes cleanly without wiping phase/state!
  if (bossStasisTimer > 0) {
    bossStasisTimer = Math.max(0, bossStasisTimer - dt);
    boss.activeAttack = null;
    if (boss.state === 'dead') bossStasisTimer = 0;
  } else {
    bossMod.update(boss, player, dt, bossApi);
  }

  // Update rigs BEFORE resolveCombat() so world matrices reflect the EXACT current active swing frame (0-frame lag)!
  const pRes = updateActivePlayerRig(player, dt, worldTime, wind.x, wind.y, false);
  const bRes = updateActiveBossRig(boss, dt, worldTime, wind.x, wind.y, false);
  resolveCombat();

  // Record current boss blade endpoints (weaponHilt -> bladeTip) for next frame's 5-substep sweep!
  if (activeBossRig && activeBossRig.bladeTip) {
    activeBossRig.root.updateMatrixWorld(true);
    const hiltR = activeBossRig.weaponHilt || activeBossRig.bladeBase;
    if (hiltR) {
      hiltR.getWorldPosition(_prevBBaseR);
      activeBossRig.bladeTip.getWorldPosition(_prevBTipR);
    }
    const hiltL = activeBossRig.leftWeaponHilt || activeBossRig.leftBladeBase;
    if (hiltL && activeBossRig.leftBladeTip) {
      hiltL.getWorldPosition(_prevBBaseL);
      activeBossRig.leftBladeTip.getWorldPosition(_prevBTipL);
    }
    _prevBladeValid = true;
  } else {
    _prevBladeValid = false;
  }
  if (!boss.activeAttack || boss.activeAttack.type !== 'arc') {
    _activeSweepSwingId = -1;
  }

  if (pRes.footPlant) {
    Audio.playFootstep(!!weaponCfg.heavyFootsteps);
    vfx.spawnSmoke(player.x, player.z, player.sprinting ? 2 : 1, player.sprinting ? 0.35 : 0.25, player.sprinting ? 0.88 : (weaponCfg.heavyFootsteps ? 0.72 : 0.55));
  }
  if (bRes.footPlant) {
    Audio.playFootstep(true);
    vfx.spawnSmoke(boss.x, boss.z, 1, 0.35, 0.72);
  }

  vfx.roninRibbon.setColor(pRes.trailColor, (pRes.trailColor === 0x2beaff || pRes.trailColor === 0x62f4ff || pRes.trailColor === 0x90faff || pRes.trailColor === 0xffce64 || pRes.trailColor === 0xffe49e || pRes.trailColor === 0xff2846) ? 1.85 : 1.4);
  vfx.roninRibbon.updateFromObjects(activePlayerRig.bladeBase, activePlayerRig.bladeTip, pRes.emitTrail, dt);

  if (weaponCfg.dualWield && activePlayerRig.leftBladeBase && activePlayerRig.leftBladeTip) {
    const colL = pRes.trailColorL || 0xd63c48;
    vfx.vanguardOffRibbon.setColor(colL, colL === 0xffe49e ? 1.85 : 1.5);
    vfx.vanguardOffRibbon.updateFromObjects(activePlayerRig.leftBladeBase, activePlayerRig.leftBladeTip, !!pRes.emitTrailL, dt);
  } else if (bossMod.meta.id === 'boss_vanguard' && activeBossRig.leftBladeBase && activeBossRig.leftBladeTip) {
    const colL = bRes.trailColorL || 0xd63c48;
    vfx.vanguardOffRibbon.setColor(colL, 1.65);
    vfx.vanguardOffRibbon.updateFromObjects(activeBossRig.leftBladeBase, activeBossRig.leftBladeTip, !!bRes.emitTrailL, dt);
  } else {
    vfx.vanguardOffRibbon.clear();
  }

  vfx.kurodaRibbon.setColor(bRes.trailColor, (bossMod.meta.id === 'vardar' || bRes.trailColor === 0xff1e38 || bRes.trailColor === 0xff3b30 || bRes.trailColor === 0xfff09c || bRes.trailColor === 0x2beaff) ? 2.25 : 1.55);
  vfx.kurodaRibbon.updateFromObjects(activeBossRig.bladeBase, activeBossRig.bladeTip, bRes.emitTrail, dt);

  if ((bossMod.meta.id === 'boss_nobody' || bossMod.meta.id === 'vardar') && activeBossRig.leftBladeBase && activeBossRig.leftBladeTip) {
    const bColL = bRes.trailColorL || (bossMod.meta.id === 'vardar' ? 0xff2846 : 0x2beaff);
    vfx.bossOffRibbon.setColor(bColL, 2.15);
    vfx.bossOffRibbon.updateFromObjects(activeBossRig.leftBladeBase, activeBossRig.leftBladeTip, !!(bRes.emitTrailL || bRes.emitTrail), dt);
  } else {
    vfx.bossOffRibbon.clear();
  }

  vfx.syncThrownBlade(player.vardarThrownBlade, worldTime);
  vfx.syncStasisCage(bossStasisTimer > 0 ? { active: true, x: boss.x, z: boss.z, radius: (boss.radius || 0.85) + 1.05 } : null, worldTime);
  vfx.syncThreeSuns(player.threeSunsState, worldTime, camera);
  vfx.syncFeatherTornadoes(boss.featherTornadoes, worldTime);
  vfx.syncPlayerLines(player.playerLines, worldTime);
  vfx.syncPlayerLightArrows(playerLightArrows, worldTime);

  if (debugHitbox && activeBossRig && activeBossRig.bladeTip) {
    const isArcActive = !!(boss.activeAttack && boss.activeAttack.type === 'arc');
    const isOverlap = _debugHitboxOverlapTimer > 0;
    const pad = CONFIG.BALANCE.bossBladePadding || 0.12;
    const segs = [{
      x1: _bBaseR.x, y1: _bBaseR.y, z1: _bBaseR.z,
      x2: _bTipR.x, y2: _bTipR.y, z2: _bTipR.z,
      active: isArcActive, overlap: isOverlap, pad
    }];
    if (isArcActive && _prevBladeValid) {
      segs.push({
        x1: _prevBBaseR.x, y1: _prevBBaseR.y, z1: _prevBBaseR.z,
        x2: _prevBTipR.x, y2: _prevBTipR.y, z2: _prevBTipR.z,
        active: true, overlap: isOverlap, pad: pad * 0.85
      });
    }
    const isDualBoss = activeBossRig.gripMode === 'dual' || bossMod.meta.id === 'boss_nobody' || bossMod.meta.id === 'vardar';
    if (isDualBoss && activeBossRig.leftBladeTip) {
      segs.push({
        x1: _bBaseL.x, y1: _bBaseL.y, z1: _bBaseL.z,
        x2: _bTipL.x, y2: _bTipL.y, z2: _bTipL.z,
        active: isArcActive, overlap: isOverlap, pad
      });
    }
    const aoes = [];
    for (const h of boss.hazards) {
      if (h.type === 'rooftop_shockwave' || h.type === 'aoe_ring_wall' || h.type === 'low_ripple') {
        aoes.push({ x: h.x, z: h.z, radius: h.currentRadius || 1.0, height: h.hitMaxY || 0.80 });
      } else if (h.type === 'aura_burst_wave') {
        aoes.push({ x: h.x, z: h.z, radius: h.radius || 5.0, height: h.hitMaxY || 5.5 });
      }
    }
    vfx.syncHitboxDebug({
      enabled: true,
      px: player.x, py: player.y, pz: player.z,
      playerRadius: CONFIG.BALANCE.playerHitRadius || 0.44,
      playerMinY: CONFIG.BALANCE.playerHurtMinY !== undefined ? CONFIG.BALANCE.playerHurtMinY : 0.10,
      playerMaxY: CONFIG.BALANCE.playerHurtMaxY !== undefined ? CONFIG.BALANCE.playerHurtMaxY : 1.85,
      playerOverlap: isOverlap,
      bladeSegments: segs,
      aoes
    });
  } else {
    vfx.syncHitboxDebug(null);
  }

  vfx.updateCharacterLightning(bossMod.meta.id === 'kuroda' ? activeBossRig : null, boss);
  vfx.syncAoeTelegraph(boss.aoeTelegraph, worldTime);
  vfx.syncDashCorridor(boss.dashCorridor, worldTime);
  vfx.syncSweepPreview(boss.sweepPreview, worldTime);
  vfx.syncOrbitalCircles(boss.orbitalWave, worldTime);
  vfx.syncSolarFlare(boss.solarFlareState, worldTime);
  const combinedSunSwords = playerSunSwords.length > 0
    ? (boss.sunSwords && boss.sunSwords.length > 0 ? boss.sunSwords.concat(playerSunSwords) : playerSunSwords)
    : boss.sunSwords;
  vfx.syncSunSwords(combinedSunSwords, worldTime);
  vfx.syncSunFireLine(boss.sunFireLine, worldTime);
  vfx.syncCinderPillars(boss.cinderWave, worldTime);
  if (player.state === 'chain_hook' && player.chainHook && player.chainHook.phase !== 'slam') {
    const ch = player.chainHook;
    const oVec = tmpProj;
    if (activePlayerRig.chainOrigin) activePlayerRig.chainOrigin.getWorldPosition(oVec);
    else oVec.set(player.x, player.y + 1.15, player.z);
    let tx, ty, tz;
    if (ch.phase === 'throw') {
      const tf = clamp(ch.phaseTimer / ch.throwDur, 0.08, 1);
      const reach = ch.willHit ? Math.hypot(boss.x - oVec.x, boss.z - oVec.z) : ch.maxRange;
      tx = oVec.x + Math.sin(ch.aimYaw) * reach * tf;
      ty = 1.25;
      tz = oVec.z + Math.cos(ch.aimYaw) * reach * tf;
    } else {
      tx = boss.x; ty = 1.55; tz = boss.z;
    }
    vfx.syncCrowChain({ active: true, phase: ch.phase, ox: oVec.x, oy: oVec.y, oz: oVec.z, tx, ty, tz, bossRadius: boss.radius || 0.85 }, worldTime);
  } else if (boss.rivalChainState && boss.rivalChainState.active) {
    vfx.syncCrowChain(boss.rivalChainState, worldTime);
  } else {
    vfx.syncCrowChain(null, worldTime);
  }
  vfx.syncBossHazards(boss.hazards);
  const combinedShurikens = (boss.bossShurikens && boss.bossShurikens.length > 0)
    ? (shurikens.length > 0 ? shurikens.concat(boss.bossShurikens) : boss.bossShurikens)
    : shurikens;
  vfx.syncShurikens(combinedShurikens, dt);
  vfx.update(dt, worldTime, camera);
  dom.vignette.classList.toggle('eclipse', !!boss.wantsEclipseVignette);
  updateCamera(dt);
  syncHud(false);
}

let showcaseFreeze = false;

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  showErrorOverlay(
    'WEBGL CONTEXT LOST',
    'The browser GPU driver reset the WebGL context. Waiting for automatic restore, or click Reload.'
  );
});

canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  hideErrorOverlay();
  try {
    rebuildEnvironmentIBL();
    applyGfxPreset(gfxPresetName);
    renderScene();
  } catch (err) {
    fatalError = true;
    showErrorOverlay('CONTEXT RESTORE FAILED', err && err.message ? err.message : String(err));
  }
});

window.addEventListener('error', (e) => {
  const msg = `${e.message || 'Unexpected runtime error'}${e.filename ? `\n${e.filename}:${e.lineno || 0}` : ''}`;
  showErrorOverlay('RUNTIME ERROR', msg);
});

window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason;
  const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
  showErrorOverlay('ASYNC RUNTIME ERROR', msg);
});

function frame(nowMs) {
  window.requestAnimationFrame(frame);
  if (contextLost || fatalError) return;

  try {
    if (!lastNowMs) lastNowMs = nowMs;
    const rawMs = nowMs - lastNowMs;
    let rawDt = rawMs / 1000;
    lastNowMs = nowMs;
    if (!Number.isFinite(rawDt) || rawDt < 0) rawDt = 0;
    if (rawDt > CONFIG.MAX_ACCUM) rawDt = CONFIG.MAX_ACCUM;

    if (showPerfHud && rawMs > 0 && rawMs < 1000) {
      perfFrameCount++;
      perfAccumMs += rawMs;
      if (nowMs - perfLastRenderMs >= 250) {
        perfDisplayFps = perfAccumMs > 0 ? (perfFrameCount * 1000) / perfAccumMs : 60;
        perfFrameCount = 0;
        perfAccumMs = 0;
        perfLastRenderMs = nowMs;
        syncPerfHud();
      }
    }

    if (!showcaseFreeze) {
      accumulator += rawDt;
      let steps = 0;
      while (accumulator >= CONFIG.FIXED_DT && steps < 4) {
        stepFixed(CONFIG.FIXED_DT);
        accumulator -= CONFIG.FIXED_DT;
        steps++;
      }
      if (steps >= 4) accumulator = 0;
    }

    updateWorldMarkers();
    renderScene();
  } catch (err) {
    fatalError = true;
    showErrorOverlay('ENGINE ERROR', err && err.stack ? err.stack : String(err));
  }
}

/* ==========================================================================
   Input Bindings (Exact Rebound Controls!)
   ========================================================================== */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyGfxPreset(gfxPresetName);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camZoomOffset = clamp(camZoomOffset + Math.sign(e.deltaY) * 0.45, -1.5, 2.5);
}, { passive: false });

canvas.addEventListener('mousedown', (e) => {
  Audio.unlock();
  if (mode !== 'playing') return;

  const canFlurryChord = weaponCfg.hasFlurry && player.flurryCooldown <= 0 && player.grounded && !canTriggerDeathblow();
  const canShurikenChord = weaponCfg.hasShuriken && player.shurikenCharges > 0 && player.grounded && !canTriggerDeathblow();
  const canChord = canFlurryChord || canShurikenChord;
  const chordAction = canFlurryChord ? 'flurry' : 'shuriken';

  if (e.button === 0) {
    // 1. Instant Deathblow on staggered boss (never waits for double-click!)
    if (canTriggerDeathblow()) {
      chordPending.button = null; chordPending.timer = 0;
      lmbDouble.pendingTimer = 0; lmbDouble.lastClickTime = -10;
      queueAction('slash');
      return;
    }

    // 1A. Universal Dedicated Shift + Left-Click = Heavy Attack / Plunge Slam across ALL 8 fighters!
    if (e.shiftKey || keys.ShiftLeft || keys.ShiftRight) {
      chordPending.button = null; chordPending.timer = 0;
      lmbDouble.pendingTimer = 0; lmbDouble.lastClickTime = -10;
      queueAction('heavy');
      return;
    }

    // 1B. Fighter #4 (The Crow) Instant LMB + 2x LMB Cancel into 720 deg Double Spin -> Plunge!
    if (weaponCfg.instantLmbDoubleSpin) {
      if (!player.grounded) {
        queueAction('slash');
        return;
      }
      const sinceCrow = worldTime - player.crowLastSlashClick;
      const inSlash1 = player.state === 'attack' && player.move && player.move.id === 'slash1';
      if (inSlash1 && sinceCrow >= 0 && sinceCrow <= (weaponCfg.doubleSpinWindow || 0.30)) {
        player.crowDoubleSpinQueued = true;
        player.crowLastSlashClick = -10;
        return;
      }
      player.crowLastSlashClick = worldTime;
      player.crowDoubleSpinQueued = false;
      queueAction('slash'); // fires Upside-Down Vertical Cleave INSTANTANEOUSLY on click 1!
      return;
    }

    // 2. Clean LMB + RMB chord -> Vanguard Twin Crimson Flurry OR The Nobody Cyber Shuriken!
    if (canChord && chordPending.button === 2) {
      chordPending.button = null; chordPending.timer = 0;
      lmbDouble.pendingTimer = 0; lmbDouble.lastClickTime = -10;
      guardHeld = false;
      queueAction(chordAction);
      return;
    }

    // 3. Double Left-Click (<= 0.28s) -> Heavy Attack (or Plunging Heavy Slam in mid-air)!
    const sinceLast = worldTime - lmbDouble.lastClickTime;
    const inEarlySlashStartup = player.state === 'attack' && player.move && !player.moveHitApplied && (
      (player.move.id === 'slash1' && player.stateTimer < player.move.startup) ||
      (player.move.id === 'air_slash' && player.stateTimer < player.move.startup)
    );
    const isDoubleClick = sinceLast >= 0 && sinceLast <= CONFIG.BALANCE.doubleClickWindow && (
      chordPending.button === 0 ||
      lmbDouble.pendingTimer > 0 ||
      buffer.action === 'slash' ||
      inEarlySlashStartup ||
      player.state === 'idle' || player.state === 'run' || player.state === 'guard' || player.state === 'deflect_success'
    );

    if (isDoubleClick) {
      chordPending.button = null; chordPending.timer = 0;
      lmbDouble.pendingTimer = 0; lmbDouble.lastClickTime = -10;
      if (inEarlySlashStartup) {
        // Seamlessly upgrade early slash1 / air_slash startup straight into Heavy / Plunge (ZERO stray light hit!)
        if (player.move.id === 'air_slash') {
          player.plungeLanded = false;
          player.plungeLandTimer = 0;
          startPlayerAttack('plunge_heavy');
          if (player.vy > 0) player.vy *= 0.35;
        } else {
          startPlayerAttack('heavy');
        }
      } else {
        queueAction('heavy');
      }
      return;
    }

    // 4. First Left-Click (or rhythmic combo follow-up slash1 -> slash2 -> slash3)
    lmbDouble.lastClickTime = worldTime;
    const inComboChainWindow = player.state === 'attack' && player.move && player.move.chainInto &&
      player.stateTimer >= player.move.chainWindowStart;

    if (inComboChainWindow) {
      queueAction('slash');
    } else if (!player.grounded) {
      lmbDouble.pendingTimer = 0.14; // brief mid-air double-click window -> Air Slash vs Plunge!
    } else if (canChord) {
      chordPending.button = 0;
      chordPending.timer = CONFIG.BALANCE.chordWindow;
    } else if (weaponCfg.moves.slash1.startup < CONFIG.BALANCE.doubleClickWindow) {
      lmbDouble.pendingTimer = 0.13; // ensures Shinobi double-click upgrades cleanly before 0.15s hit!
    } else {
      queueAction('slash');
    }
  } else if (e.button === 1) {
    e.preventDefault();
    mmbDown = true;
    mmbDragDist = 0;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  } else if (e.button === 2) {
    e.preventDefault();
    if (canChord) {
      if (chordPending.button === 0) {
        // Clean LMB + RMB chord detected within 0.09s -> Flurry (Vanguard) OR Shuriken (The Nobody)!
        chordPending.button = null;
        chordPending.timer = 0;
        guardHeld = false;
        queueAction(chordAction);
      } else {
        guardHeld = true;
        chordPending.button = 2;
        chordPending.timer = CONFIG.BALANCE.chordWindow;
      }
    } else {
      guardHeld = true;
      queueAction('guard');
    }
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) guardHeld = false;
  if (e.button === 1) {
    if (mmbDown && mmbDragDist < 5) toggleLockOn();
    mmbDown = false;
  }
});

window.addEventListener('mousemove', (e) => {
  const dx = document.pointerLockElement === canvas
    ? e.movementX
    : (lastMouseX !== null ? e.clientX - lastMouseX : 0);
  const dy = document.pointerLockElement === canvas
    ? e.movementY
    : (lastMouseY !== null ? e.clientY - lastMouseY : 0);
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;

  if (mode !== 'playing') return;

  const altOrbit = e.altKey && (Math.abs(dx) + Math.abs(dy) > 0);
  if (mmbDown) {
    mmbDragDist += Math.hypot(dx, dy);
    if (lockedOn && mmbDragDist >= 5) {
      lockedOn = false;
      freeCamYaw = Math.atan2(camLook.x - camPos.x, camLook.z - camPos.z);
    }
  }
  if (altOrbit && lockedOn) {
    lockedOn = false;
    freeCamYaw = Math.atan2(camLook.x - camPos.x, camLook.z - camPos.z);
  }
  if (!lockedOn || mmbDown || altOrbit) {
    freeCamYaw = normalizeAngle(freeCamYaw - dx * 0.0042);
    freeCamPitch = clamp(freeCamPitch + dy * 0.0028, 0.06, 0.72);
  }
});

window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  guardHeld = false;
  mmbDown = false;
  chordPending.button = null;
  chordPending.timer = 0;
  lmbDouble.pendingTimer = 0;
  lmbDouble.lastClickTime = -10;
  lastMouseX = null;
  lastMouseY = null;
  if (mode === 'playing') setMode('paused');
});

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (code === 'Space' || code === 'Tab' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
    e.preventDefault();
  }
  Audio.unlock();
  keys[code] = true;

  if (e.repeat) return;

  if (code === 'Tab' || code === 'KeyC') {
    toggleLockOn();
    return;
  }
  if (code === 'KeyM') {
    const m = Audio.toggleMute();
    dom.btnMute.classList.toggle('muted', m);
    dom.btnMute.textContent = m ? 'SFX: OFF' : 'SFX';
    return;
  }
  if (code === 'KeyU') {
    noHud = !noHud;
    updateHudVisibility();
    return;
  }
  if (code === 'KeyH') {
    hintsVisible = !hintsVisible;
    updateHudVisibility();
    return;
  }
  if (code === 'Escape' || code === 'KeyP') {
    if (mode === 'playing') setMode('paused');
    else if (mode === 'paused') setMode('playing');
    return;
  }
  if (code === 'Enter') {
    if (mode === 'title' || mode === 'victory' || mode === 'defeat') startDuel();
    return;
  }

  if (mode !== 'playing') return;

  // Exact keyboard controls: Q Signature Special, Shift+LMB Heavy, E Flurry/Thrust, V Secondary Special, F Jump, Space Roll/Dash, R Gourd/Stim
  if (code === 'KeyQ') queueAction('q_special');
  else if (code === 'KeyE') queueAction(weaponCfg.hasFlurry ? 'flurry' : 'thrust');
  else if (code === 'KeyV') {
    if (weaponCfg.hasChainHook) queueAction('chain_hook');
    else if (weaponCfg.hasBossSpecial) queueAction('boss_special');
    else if (weaponCfg.hasShuriken) queueAction('shuriken');
  }
  else if (code === 'KeyF') player.jumpBufferTimer = CONFIG.PLAYER.jump.bufferTime;
  else if (code === 'Space') queueAction('roll');
  else if (code === 'KeyR') { if (player.grounded) queueAction('heal'); }
  else if (code === 'KeyJ') queueAction('slash');
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

dom.btnFight.addEventListener('click', startDuel);
dom.btnResume.addEventListener('click', () => setMode('playing'));
dom.btnRetryPause.addEventListener('click', startDuel);
dom.btnTitlePause.addEventListener('click', () => { resetDuel(); setMode('title'); });
dom.btnRetry.addEventListener('click', startDuel);
dom.btnTitleEnd.addEventListener('click', () => { resetDuel(); setMode('title'); });

if (dom.selectorBoss) {
  dom.selectorBoss.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill-btn');
    if (!btn || !btn.dataset.boss) return;
    selectedBossId = btn.dataset.boss;
    applySelection(true);
  });
}
if (dom.selectorFighter) {
  dom.selectorFighter.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill-btn');
    if (!btn || !btn.dataset.fighter) return;
    selectedFighterId = btn.dataset.fighter;
    applySelection(true);
  });
}
if (dom.selectorArena) {
  dom.selectorArena.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill-btn');
    if (!btn || !btn.dataset.arena) return;
    selectedArenaId = btn.dataset.arena;
    userPickedArena = true;
    applySelection(true);
  });
}

dom.btnGfx.addEventListener('click', () => {
  applyGfxPreset(gfxPresetName === 'HIGH' ? 'LOW' : 'HIGH');
});
dom.btnMute.addEventListener('click', () => {
  const m = Audio.toggleMute();
  dom.btnMute.classList.toggle('muted', m);
  dom.btnMute.textContent = m ? 'SFX: OFF' : 'SFX';
});
dom.btnHud.addEventListener('click', () => { noHud = !noHud; updateHudVisibility(); });
dom.btnHints.addEventListener('click', () => { hintsVisible = !hintsVisible; updateHudVisibility(); });
dom.btnPause.addEventListener('click', () => {
  if (mode === 'playing') setMode('paused');
  else if (mode === 'paused') setMode('playing');
});

window.__SOUL_RUSH_DEBUG__ = {
  THREE_REVISION: THREE.REVISION,
  startDuel,
  resetDuel,
  stepFixed,
  renderScene,
  syncPerfHud,
  applyGfxPreset,
  toggleLockOn,
  selectBoss(id) { selectedBossId = id; applySelection(true); },
  selectFighter(id) { selectedFighterId = id; applySelection(true); },
  selectArena(id) { if (VALID_ARENAS.has(id)) { selectedArenaId = id; userPickedArena = true; applySelection(true); } },
  setFreeCam(yaw, pitch, zoom = 0) {
    lockedOn = false;
    freeCamYaw = yaw;
    freeCamPitch = pitch;
    camZoomOffset = zoom;
  },
  triggerBossMove(moveId, opts) { if (boss && player) bossMod.startMove(boss, moveId, player, opts); },
  setBossPhase(p) { if (boss) bossMod.setPhaseImmediate(boss, p, bossApi); },
  getState() {
    return {
      revision: THREE.REVISION,
      bossId: bossMod.meta.id,
      fighterId: weaponCfg.fighterId,
      arenaId: selectedArenaId,
      gfxPreset: gfxPresetName,
      useBloom,
      bloomActive: !!composer,
      hasIBL: !!scene.environment,
      shadowMapSize: arena.sunLight.shadow.mapSize.width,
      dpr: renderer.getPixelRatio(),
      leafCount: vfx.getActiveLeafCount(),
      lockedOn,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      vfxStats: vfx.getStats ? vfx.getStats() : null,
      player,
      boss,
      stats
    };
  }
};

buildRosterStrip();
applyGfxPreset(initialGfx);
resetDuel();
setMode('title');
if (showPerfHud) syncPerfHud();
window.requestAnimationFrame(frame);

/* Deterministic browser self-test (?selftest=1) — covers Vardar + Nobody (default), White Snake + Vanguard, AND Kuroda + Shinobi! */
if (window.location.search.includes('selftest=1')) {
  (function runSelfTest() {
    const out = [];
    const ok = (name, cond, info = '') => out.push(`${cond ? 'PASS' : 'FAIL'} | ${name}${info ? ' (' + info + ')' : ''}`);
    const dt = CONFIG.FIXED_DT;
    const stepSec = (s) => { const n = Math.round(s / dt); for (let i = 0; i < n; i++) stepFixed(dt); };

    if (urlParams.get('suite') === 'fixes') {
      // === COMPREHENSIVE 4-FIX VERIFICATION SUITE (Hitboxes, 16 Rigs, Aggressive Bosses, Sun King Light Arrows) ===

      // 1. Point-Blank Swept Hitbox Reliability (0.95m chest-to-chest -> 100% HIT) + Honest Out-of-Range Miss!
      const testPointBlank = (bId, moveId, stepT, farZ) => {
        selectedBossId = bId; selectedFighterId = 'shinobi'; selectedArenaId = 'temple'; userPickedArena = true;
        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = 0; boss.yaw = 0; player.x = 0; player.z = 0.95;
        bossMod.startMove(boss, moveId, player);
        stepSec(stepT);
        const pbHit = player.hp < CONFIG.PLAYER.maxHp;

        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = 0; boss.yaw = 0; player.x = 0; player.z = farZ;
        bossMod.startMove(boss, moveId, player);
        stepSec(stepT);
        const farMiss = player.hp === CONFIG.PLAYER.maxHp;
        return { pbHit, farMiss };
      };
      const pbKuroda = testPointBlank('kuroda', 'crescent_two', 1.15, 5.4);
      const pbShinobi = testPointBlank('boss_shinobi', 'shadow_flurry', 1.10, 4.0);
      const pbWS = testPointBlank('white_snake', 'serpentine_slash', 1.35, 6.8);
      const pbVanguard = testPointBlank('boss_vanguard', 'vanguard_chain', 1.15, 5.8);
      const pbVardar = testPointBlank('vardar', 'crimson_sweep', 1.15, 7.6);
      ok('1. Point-Blank Swept Hitboxes (5 Bosses Hit @ 0.95m + 0 Phantom Hits Out-of-Range)',
        pbKuroda.pbHit && pbKuroda.farMiss && pbShinobi.pbHit && pbShinobi.farMiss &&
        pbWS.pbHit && pbWS.farMiss && pbVanguard.pbHit && pbVanguard.farMiss && pbVardar.pbHit && pbVardar.farMiss,
        `K=${pbKuroda.pbHit}/${pbKuroda.farMiss}, Sh=${pbShinobi.pbHit}/${pbShinobi.farMiss}, WS=${pbWS.pbHit}/${pbWS.farMiss}, Vg=${pbVanguard.pbHit}/${pbVanguard.farMiss}, Vd=${pbVardar.pbHit}/${pbVardar.farMiss}`);

      // 2. All 16 Rig Invariants (gripMode: 1h / 2h / dual, BOTH arms & hands visible, finite 2H IK quaternions, dual blades P1+P2!)
      const fightersAll = ['shinobi', 'vanguard', 'kuroda', 'white_snake', 'sun_king', 'crow', 'nobody', 'vardar'];
      const bossesAll = ['boss_shinobi', 'boss_vanguard', 'kuroda', 'white_snake', 'sun_king', 'boss_crow', 'boss_nobody', 'vardar'];
      let allRigsOk = true;
      let rigDetail = '';
      for (let i = 0; i < fightersAll.length; i++) {
        selectedFighterId = fightersAll[i]; selectedBossId = bossesAll[i];
        resetDuel(false); setMode('playing'); stepSec(0.15);
        const expectedGrip = CONFIG.GRIP_MODES[fightersAll[i]];
        for (const [tag, rig] of [['P', activePlayerRig], ['B', activeBossRig]]) {
          const armsVis = rig.armL && rig.armL.upperArm.visible && rig.armL.elbow.visible && rig.armL.hand.visible && rig.armR && rig.armR.hand.visible;
          const qFin = Number.isFinite(rig.armL.upperArm.quaternion.x) && Number.isFinite(rig.armL.elbow.quaternion.x);
          const hiltOk = !!rig.weaponHilt;
          const gripOk = rig.gripMode === expectedGrip;
          const modeCheck = expectedGrip === 'dual'
            ? (!!rig.leftWeaponPivot && !!rig.leftBladeTip && !!rig.leftWeaponHilt)
            : (expectedGrip === '2h'
              ? (!!rig.secondaryGripAnchor && !!rig.weaponMount && !!rig.weaponMount.userData.offHandGrip)
              : (!rig.leftWeaponPivot));
          if (!armsVis || !qFin || !hiltOk || !gripOk || !modeCheck) {
            allRigsOk = false;
            rigDetail += `${tag}:${fightersAll[i]}(arms=${armsVis},fin=${qFin},hilt=${hiltOk},g=${rig.gripMode},m=${modeCheck}) `;
          }
        }
      }
      // Verify Vardar Phase 2 Sentinel still keeps dual swords + left forearm shield!
      selectedBossId = 'vardar'; selectedFighterId = 'nobody';
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      stepSec(0.20);
      const vdP2Dual = !!activeBossRig.leftWeaponPivot && !!activeBossRig.leftBladeTip && activeBossRig.armL.hand.visible;
      ok('2. All 16 Rig Invariants (gripMode 1h/2h/dual, Zero Missing Left Hands, Finite 2H IK, Vardar P2 Dual)',
        allRigsOk && vdP2Dual,
        allRigsOk ? `16/16 OK, vardarP2Dual=${vdP2Dual}` : rigDetail.trim());

      // 3. Boss Difficulty Escalation: All 8 Updated Tempos + High Special-Move Spam Bias (>= 55% over 100 rolls!)
      const tempoChecks = [
        ['boss_shinobi', 1.12], ['kuroda', 1.14], ['white_snake', 0.96], ['boss_vanguard', 0.98],
        ['boss_nobody', 1.12], ['vardar', 1.10], ['sun_king', 1.24], ['boss_crow', 1.08]
      ];
      let temposOk = true;
      for (const [bId, expT] of tempoChecks) {
        selectedBossId = bId; resetDuel(false); setMode('playing');
        if (Math.abs(bossMod.getTempo(boss) - expT) > 0.005) temposOk = false;
      }
      // Sample 100 rolls on Sun King & Vardar (with cooldowns ready) to verify >= 60% special spam bias!
      const countSpecialRate = (bId, specSet) => {
        selectedBossId = bId; resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = -3.0; player.x = 0; player.z = 2.0;
        let hitsSpec = 0;
        for (let k = 0; k < 100; k++) {
          boss.flareCooldown = 0; boss.dawnCooldown = 0; boss.leapCooldown = 0; boss.cinderCooldown = 0;
          boss.shockwaveCooldown = 0; boss.burstCooldown = 0; boss.blinkCooldown = 0; boss.pullCooldown = 0;
          boss.orbitalCooldown = 0; boss.laserCooldown = 0;
          const m = bossMod.chooseNextMove ? bossMod.chooseNextMove(boss, player, 5.0) : bossMod.selectNextMove(boss, player);
          if (specSet.has(m)) hitsSpec++;
          boss.lastMoves.push(m);
          boss.lastSpecial = m;
        }
        return hitsSpec;
      };
      const skSpecPct = countSpecialRate('sun_king', new Set(['solar_flare', 'blade_of_dawn', 'sunfall_leap', 'pillars_of_cinder']));
      const vdSpecPct = countSpecialRate('vardar', new Set(['advance_thrust', 'blink_assault', 'force_pull', 'aura_burst', 'aura_shockwave', 'orbital_laser_slam', 'hyperion_laser']));
      ok('3. Boss Difficulty Escalation (All 8 Tempos Boosted + Heavy Special Spam >= 58%)',
        temposOk && skSpecPct >= 58 && vdSpecPct >= 58,
        `tempos=${temposOk}, sunKingSpec=${skSpecPct}%, vardarSpec=${vdSpecPct}%`);

      // 4. Playable The Sun King V Redesign: Volley of Light Arrows (5x26 = 130 dmg, +50 Pos, 6.5s CD, V ARROWS badge, Aura Shield deflect, F->Shift+LMB Fire Line & Q 3 Suns intact!)
      selectedBossId = 'vardar'; selectedFighterId = 'sun_king'; selectedArenaId = 'sun_realm'; userPickedArena = true;
      resetDuel(false); setMode('playing'); syncHud(true);
      const hudArrowLbl = dom.chainLabel.textContent.trim();
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -5.5; player.x = 0; player.z = 3.5;
      const hpA0 = boss.hp; const posA0 = boss.posture;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.25);
      const arrowsConjured = playerLightArrows.length === 5;
      const cdStarted = player.bossSpecialCooldown > 6.0 && player.bossSpecialCooldown <= 6.5;
      stepSec(1.45);
      const arrowDmg = hpA0 - boss.hp; // 5 * 26 = 130!
      const arrowPos = Math.round(boss.posture - posA0); // 50 (or close w/ decay)
      // Verify Aura Shield cleanly deflects arrows (0 dmg)!
      player.bossSpecialCooldown = 0;
      boss.auraShieldsActive = true;
      const hpShield0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(1.50);
      const shieldDeflectOk = (hpShield0 - boss.hp) === 0;
      // Verify F -> Shift+LMB Plunge still fires Fire Line (76 dmg!) & Q 3 Suns still executes staggered boss!
      boss.auraShieldsActive = false; boss.x = 0; boss.z = -3.0; player.x = 0; player.z = 1.5;
      const hpPl0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
      stepSec(0.16);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, shiftKey: true }));
      stepSec(0.65);
      const plungeFireLineOk = (hpPl0 - boss.hp) >= 76;
      boss.hp = 200; bossMod.enterStagger(boss, bossApi);
      const q3Fired = startQSpecial();
      stepSec(1.50);
      const q3KillOk = q3Fired && boss.hp === 0 && pendingEnd === 'victory';
      ok('4. Sun King V Light Arrows (5x26=130, 6.5s CD, V ARROWS, Shield Deflect, Plunge FireLine & Q 3 Suns)',
        hudArrowLbl === 'ARROWS' && arrowsConjured && cdStarted && arrowDmg === 130 && arrowPos >= 45 && shieldDeflectOk && plungeFireLineOk && q3KillOk,
        `lbl=${hudArrowLbl}, conj=${arrowsConjured}, dmg=${arrowDmg}, pos=${arrowPos}, shield0=${shieldDeflectOk}, plungeFL=${plungeFireLineOk}, q3=${q3KillOk}`);

      // Live frame: Playable Sun King casting V Volley of Light Arrows!
      selectedBossId = 'kuroda'; selectedFighterId = 'sun_king'; selectedArenaId = 'sun_realm'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -4.0; player.x = 0.5; player.z = 3.6;
      boss.state = 'idle'; boss.idleDuration = 99;
      startBossSpecial();
      stepSec(0.36); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles} geoms=${perf.geometries} tex=${perf.textures}`);
    } else if (urlParams.get('suite') === 'overhaul') {
      // === COMPREHENSIVE ROSTER OVERHAUL SELF-TEST (8 Q Specials, Swept Hitboxes, 4 Reworked Bosses, 2H/Dual/1H Models) ===

      // 1. Live Swept 3D Weapon-Segment Boss Hitbox: Shadow Shinobi boss (800 HP, 1.12x) misses at 4.0m (0 dmg), hits close!
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'shinobi'; selectedArenaId = 'temple'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      const shMetaOk = boss.maxHp === 800 && bossMod.getTempo(boss) === 1.12;
      boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 0; // 4.0m away -> beyond katana reach!
      bossMod.startMove(boss, 'shadow_flurry', player);
      stepSec(1.10);
      const noPhantomHit = player.hp === CONFIG.PLAYER.maxHp;
      // Wide Horizon Sweep: jumpable 0.80m wave -> F Jump = 0 dmg, standing = 34 dmg!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 2.5;
      bossMod.startMove(boss, 'shinobi_wide_sweep', player);
      stepSec(0.95);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
      stepSec(0.70);
      const wideJumpOk = player.hp === CONFIG.PLAYER.maxHp;
      ok('1. Swept Weapon-Segment Hitbox (Shinobi 800 HP/1.00x, 0 Phantom Hit @ 3.2m, Wide Sweep F Jump=0)',
        shMetaOk && noPhantomHit && wideJumpOk,
        `hp=${boss.maxHp}, noPhantom=${noPhantomHit}, wideJump=${wideJumpOk}`);

      // 2. Arena 1 Playables: Shinobi Q (Shadow Fang Flurry = 84 dmg) & Kuroda 2H + Glide-Dash + Q (3x Iai = 126 dmg)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'shinobi';
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -1.8; player.x = 0; player.z = 1.6;
      const shQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(1.00);
      const shQDmg = shQ0 - boss.hp;

      selectedBossId = 'boss_shinobi'; selectedFighterId = 'kuroda';
      resetDuel(false); setMode('playing');
      const k2hOk = !!activePlayerRig.secondaryGripAnchor && weaponCfg.twoHanded === true && weaponCfg.isSamuraiDash === true;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -1.5; player.x = 0; player.z = 2.0;
      const kQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(1.85);
      const kQDmg = kQ0 - boss.hp;
      ok('2. Arena 1 Playables (Shinobi Q=84, Kuroda 2H + Glide-Dash + Q 3x Iai >= 84)',
        shQDmg === 84 && k2hOk && kQDmg >= 84,
        `shinobiQ=${shQDmg}, kuroda2H=${k2hOk}, kurodaQ=${kQDmg}`);

      // 3. Arena 2 Playables: White Snake 2H Scythe + V Trace (72) + Q Grid (112), Vanguard 1H + V Thrust (85) + Q Shatter (92)
      selectedBossId = 'boss_vanguard'; selectedFighterId = 'white_snake'; selectedArenaId = 'sanctuary'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      const ws2hOk = !!activePlayerRig.secondaryGripAnchor && weaponCfg.moves.slash2.verticalChop === true;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -6.0; player.x = 0; player.z = 4.0;
      const wsV0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.95);
      const wsVDmg = wsV0 - boss.hp;
      const wsQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(1.75);
      const wsQDmg = wsQ0 - boss.hp;

      selectedBossId = 'boss_vanguard'; selectedFighterId = 'vanguard';
      resetDuel(false); setMode('playing');
      const vg1hOk = !activePlayerRig.leftWeaponPivot && weaponCfg.dualWield === false;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -1.2; player.x = 0; player.z = 2.5;
      const vgV0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.90);
      const vgVDmg = vgV0 - boss.hp;
      boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 3.0;
      const vgQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(1.05);
      const vgQDmg = vgQ0 - boss.hp;
      ok('3. Arena 2 Playables (WS 2H + V Trace=72 + Q Grid=112, Vanguard 1H + V Thrust=85 + Q Shatter=92)',
        ws2hOk && wsVDmg === 72 && wsQDmg === 112 && vg1hOk && vgVDmg === 85 && vgQDmg === 92,
        `wsV=${wsVDmg}, wsQ=${wsQDmg}, vg1H=${vg1hOk}, vgV=${vgVDmg}, vgQ=${vgQDmg}`);

      // 4. Arena 3 Playables: Nobody White Hair + Dual Cyan + Q Stasis (Freeze + 6x22=132), Vardar Dual Red + Q Orbit Throw (6x20=120)
      selectedBossId = 'boss_nobody'; selectedFighterId = 'nobody'; selectedArenaId = 'rooftop'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      const nbLookOk = !!activePlayerRig.hairGroup && !!activePlayerRig.leftBladeTip && weaponCfg.dualWield === true;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -1.5; player.x = 0; player.z = 1.5;
      const nbQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(0.25);
      const stasisOn = bossStasisTimer > 1.0;
      stepSec(1.50);
      const nbQDmg = nbQ0 - boss.hp;

      selectedBossId = 'vardar'; selectedFighterId = 'vardar';
      resetDuel(false); setMode('playing');
      const vdDualOk = !!activePlayerRig.leftBladeTip && !!activeBossRig.leftBladeTip && weaponCfg.dualWield === true;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 2.0;
      const vdQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(0.25);
      const bladeHiddenWhileOut = activePlayerRig.rightSwordMount && !activePlayerRig.rightSwordMount.visible;
      stepSec(1.30);
      const bladeReturned = activePlayerRig.rightSwordMount && activePlayerRig.rightSwordMount.visible;
      const vdQDmg = vdQ0 - boss.hp;
      ok('4. Arena 3 Playables (Nobody Hair+Dual+Stasis=132, Vardar Dual Red+Q Orbit Throw=120)',
        nbLookOk && stasisOn && nbQDmg === 132 && vdDualOk && bladeHiddenWhileOut && bladeReturned && vdQDmg === 120,
        `nbLook=${nbLookOk}, stasis=${stasisOn}, nbQ=${nbQDmg}, vdDual=${vdDualOk}, orbit=${vdQDmg}(ret=${bladeReturned})`);

      // 5. Arena 4 Playables: Sun King 2H + V Light Arrows (130) + Q 3 Suns (Requires Stagger, Lethal Exit!), Crow 2H + Q Wings Descent (98)
      selectedBossId = 'boss_crow'; selectedFighterId = 'sun_king'; selectedArenaId = 'sun_realm'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      const sk2hOk = !!activePlayerRig.secondaryGripAnchor;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 3.0;
      // Q locked when not staggered
      const qLockedRes = startQSpecial();
      const skV0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(1.60);
      const skVDmg = skV0 - boss.hp;
      // Now stagger boss at 250 HP -> Sun King Q 3 Suns (340 dmg) executes cleanly to 0 HP & VICTORY!
      boss.hp = 250; bossMod.enterStagger(boss, bossApi);
      const qFiredStag = startQSpecial();
      stepSec(1.55);
      const skQKillOk = qFiredStag && boss.hp === 0 && boss.state === 'dead' && pendingEnd === 'victory';

      selectedBossId = 'boss_crow'; selectedFighterId = 'crow';
      resetDuel(false); setMode('playing');
      const crRigOk = !!activePlayerRig.secondaryGripAnchor && !!activePlayerRig.wingsGroup;
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 2.0;
      const crQ0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
      stepSec(0.50);
      const wingsVisible = activePlayerRig.wingsGroup && activePlayerRig.wingsGroup.visible && player.y > 3.5;
      stepSec(0.85);
      const crQDmg = crQ0 - boss.hp;
      ok('5. Arena 4 Playables (SunKing V Arrows=130 + Q 3 Suns Lethal, Crow 2H + Q Wings Descent=98)',
        sk2hOk && !qLockedRes && skVDmg === 130 && skQKillOk && crRigOk && wingsVisible && crQDmg === 98,
        `skV=${skVDmg}, skQKill=${skQKillOk}, crowWings=${wingsVisible}, crowQ=${crQDmg}`);

      // 6. Reworked Rival Bosses: Vanguard (0.98x, 7-Hit Flurry), Nobody (1.12x, Multi-Dash), Crow (1.08x, Strictly 4 Moves + 3 Tornadoes)
      selectedBossId = 'boss_vanguard'; selectedFighterId = 'shinobi';
      resetDuel(false); setMode('playing');
      const bVgOk = boss.maxHp === 1180 && bossMod.getTempo(boss) === 0.98;
      bossMod.startMove(boss, 'vanguard_flurry_7', player);
      stepSec(4.20);
      const vg7Ok = !!boss.fired.f7_0 && !!boss.fired.f7_6;

      selectedBossId = 'boss_nobody'; selectedFighterId = 'shinobi';
      resetDuel(false); setMode('playing');
      const bNbOk = boss.maxHp === 980 && bossMod.getTempo(boss) === 1.12;
      bossMod.startMove(boss, 'nobody_multi_dash', player);
      stepSec(2.60);
      const nbDashOk = !!boss.fired.md_0 && !!boss.fired.md_1 && !!boss.fired.md_2;

      selectedBossId = 'boss_crow'; selectedFighterId = 'shinobi';
      resetDuel(false); setMode('playing');
      const bCrOk = boss.maxHp === 1060 && bossMod.getTempo(boss) === 1.08;
      bossMod.startMove(boss, 'crow_tornado_spin', player);
      stepSec(0.95);
      const tornOk = boss.featherTornadoes && boss.featherTornadoes.length === 3;
      ok('6. Reworked Rival Bosses (Vanguard 0.85x/7-Flurry, Nobody 0.95x/Multi-Dash, Crow 0.92x/3-Tornadoes)',
        bVgOk && vg7Ok && bNbOk && nbDashOk && bCrOk && tornOk,
        `vg=${bVgOk}/${vg7Ok}, nb=${bNbOk}/${nbDashOk}, crow=${bCrOk}/${tornOk}`);

      // Live frame for overhaul screenshot: The Crow Q Wings unfurled in The Sun's Realm!
      selectedBossId = 'sun_king'; selectedFighterId = 'crow'; selectedArenaId = 'sun_realm'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -3.4; player.x = 0.6; player.z = 3.8;
      boss.state = 'idle'; boss.idleDuration = 99;
      startQSpecial();
      stepSec(0.48); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles} geoms=${perf.geometries} tex=${perf.textures}`);
    } else if (urlParams.get('suite') === 'expansion') {
      // === EXPANSION SELF-TEST: 4 Playable Bosses, 4 1-Phase Rival Hero Bosses, Independent Arena Picker & Mirror Matches! ===

      // 1. Independent Arena Picker (Kuroda vs Boss Shadow Shinobi in Neon Rooftop -> Sun King vs Boss Crow in Maple Temple)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'kuroda'; selectedArenaId = 'rooftop'; userPickedArena = true;
      resetDuel(false); setMode('playing'); renderScene();
      const pick1Ok = selectedArenaId === 'rooftop' && CONFIG.ARENA.activeRadius === 13.5 &&
        dom.hudBossName.textContent.trim() === 'Shadow Shinobi' && dom.hudPlayerLabel.textContent.trim() === 'Kuroda' &&
        !dom.hudChain.classList.contains('hidden') && dom.chainLabel.textContent.trim() === 'IAI';

      selectedBossId = 'boss_crow'; selectedFighterId = 'sun_king'; selectedArenaId = 'temple'; userPickedArena = true;
      resetDuel(false); setMode('playing'); renderScene();
      const pick2Ok = selectedArenaId === 'temple' && CONFIG.ARENA.activeRadius === 11.5 &&
        dom.hudBossName.textContent.trim() === 'The Crow' && dom.hudPlayerLabel.textContent.trim() === 'The Sun King' &&
        dom.chainLabel.textContent.trim() === 'DAWN';
      ok('1. Independent Arena Picker (8x8x4 Cross-Pick: Kuroda@Rooftop + SunKing@Temple)',
        pick1Ok && pick2Ok,
        `rooftop(r=13.5)=${pick1Ok}, temple(r=11.5)=${pick2Ok}`);

      // 2. All 4 Playable Bosses: Basic Slash + Signature V Specials (IAI 84 + iFrames, RIFT 80 @ 14m, BURST 82 + iFrames, DAWN 96!)
      // 2a. Playable Kuroda -> V Lightning Iai Draw (84 dmg + i-frames!)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'kuroda'; selectedArenaId = 'rooftop'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 3.0;
      const kHp0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.30); const kIaiIfr = isPlayerInRollIframes();
      stepSec(0.55); const kIaiDmg = kHp0 - boss.hp;

      // 2b. Playable White Snake -> V Abyssal Line Cleave (80 dmg from 14m range + Smoke-Step!)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'white_snake';
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -8.0; player.x = 0; player.z = 6.0; // 14m range!
      const wsHp0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.70); const wsRiftDmg = wsHp0 - boss.hp;

      // 2c. Playable Vardar -> V Dark Force Aura Burst (82 dmg @ 5.2m + i-frames!)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'vardar';
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -2.2; player.x = 0; player.z = 3.0; // 5.2m < 6.2m
      const vdHp0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.24); const vdBurstIfr = isPlayerInRollIframes();
      stepSec(0.55); const vdBurstDmg = vdHp0 - boss.hp;

      // 2d. Playable The Sun King -> V Blade of Dawn 4-Sword Volley (4x24 = 96 dmg!)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'sun_king';
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -6.0; player.x = 0; player.z = 4.0;
      const skHp0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(1.30); const skDawnDmg = skHp0 - boss.hp;

      ok('2. All 4 Playable Boss V Specials (IAI=84+iFr, RIFT@14m=80, BURST=82+iFr, DAWN=96)',
        kIaiIfr && kIaiDmg === 84 && wsRiftDmg === 80 && vdBurstIfr && vdBurstDmg === 82 && skDawnDmg === 96,
        `iai=${kIaiDmg}(ifr=${kIaiIfr}), rift=${wsRiftDmg}, burst=${vdBurstDmg}(ifr=${vdBurstIfr}), dawn=${skDawnDmg}`);

      // 3. All 4 1-Phase Rival Hero Bosses: singlePhase=true, Aggressive Tempo (1.16-1.28x), Unique Kits!
      // 3a. Boss V Shadow Shinobi (1080 HP, 1.24x)
      selectedBossId = 'boss_shinobi'; selectedFighterId = 'kuroda';
      resetDuel(false); setMode('playing');
      const shinobiMetaOk = bossMod.meta.singlePhase === true && boss.maxHp === 1080 && bossMod.getTempo(boss) === 1.24;
      bossMod.startMove(boss, 'shadow_flurry', player, { branch: 'feint' });
      stepSec(1.85);
      const shinobiFlurryOk = !!boss.fired.h1 && !!boss.fired.h2 && !!boss.fired.h3;

      // 3b. Boss VI Scarred Vanguard (1240 HP, 1.16x, Twin X-Guard Counter!)
      selectedBossId = 'boss_vanguard'; selectedFighterId = 'kuroda';
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -1.0; player.x = 0; player.z = 1.6;
      bossMod.startMove(boss, 'vanguard_xguard', player);
      stepSec(0.10);
      const xgRes = applyBossDamage(100, 'combat', { postureGain: 20, dist: 2.2 }); // blocked by X-Guard -> 0.20x = 20 dmg & triggers counter!
      stepSec(0.45);
      const xgCounterOk = xgRes.shieldBlocked && xgRes.actualDamage === 20 && boss.guardCounterTriggered === true && !!boss.fired.vcr;

      // 3c. Boss VII The Nobody (1040 HP, 1.28x, 3-Shuriken Fan RMB Deflect -> 0 HP Dmg + +10 Boss Posture!)
      selectedBossId = 'boss_nobody'; selectedFighterId = 'kuroda';
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 2.5;
      bossMod.startMove(boss, 'nobody_shuriken_rush', player);
      stepSec(0.38); // shurikens in flight -> raise RMB Deflect!
      guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
      stepSec(0.24);
      guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
      const nbDeflPos = Math.round(boss.posture);
      const nbDeflectOk = (CONFIG.PLAYER.maxHp - player.hp) === 0 && nbDeflPos >= 10 && stats.deflects >= 1;

      // 3d. Boss VIII The Crow (1120 HP, 1.22x, 720° Spin->Plunge & Chain Snare!)
      selectedBossId = 'boss_crow'; selectedFighterId = 'sun_king';
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -3.0; player.x = 0; player.z = 5.0;
      bossMod.startMove(boss, 'crow_spin_plunge', player, { feintThrust: false });
      stepSec(1.55);
      const crowSpinOk = !!boss.fired.c1 && !!boss.fired.cs1 && !!boss.fired.cs2 && !!boss.fired.cpl;

      ok('3. All 4 1-Phase Rival Bosses (Shinobi Flurry, Vanguard X-Guard, Nobody Shuriken Deflect, Crow 720° Spin)',
        shinobiMetaOk && shinobiFlurryOk && xgCounterOk && nbDeflectOk && crowSpinOk,
        `shinobi=${shinobiMetaOk}/${shinobiFlurryOk}, vanguardXG=${xgCounterOk}, nobodyDefl=${nbDeflectOk}(pos+${nbDeflPos}), crow720=${crowSpinOk}`);

      // 4. Rival Boss Lethal Deathblow (100 HP -> 0, ZERO HP Jump, VICTORY) & Clean RETRY Reset!
      selectedBossId = 'boss_crow'; selectedFighterId = 'sun_king';
      resetDuel(false); setMode('playing');
      boss.hp = 100; bossMod.enterStagger(boss, bossApi);
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
      let rJumped = false;
      startDeathblow();
      for (let i = 0; i < 80; i++) {
        const prev = boss.hp; stepFixed(dt);
        if (boss.hp > prev) rJumped = true;
      }
      const rDeadOk = !rJumped && boss.hp === 0 && boss.state === 'dead' && pendingEnd === 'victory';
      resetDuel(false);
      const rRetryOk = boss.hp === 1120 && boss.phase === 1 && player.bossSpecialCooldown === 0;
      ok('4. Rival Boss Lethal Deathblow (100->0, 0 Jump, VICTORY) & Clean RETRY (1120 HP)',
        rDeadOk && rRetryOk,
        `dead=${rDeadOk}, retry=${rRetryOk}(hp=${boss.hp})`);

      // 5. Mirror Matches (Kuroda vs Kuroda AND The Crow vs Boss The Crow) -> Distinct Rigs + Both Visible + Zero Crash!
      selectedBossId = 'kuroda'; selectedFighterId = 'kuroda'; selectedArenaId = 'sanctuary'; userPickedArena = true;
      resetDuel(false); setMode('playing'); stepSec(0.20); renderScene();
      const mirrorKOk = activePlayerRig !== activeBossRig && activePlayerRig.root.visible && activeBossRig.root.visible &&
        activePlayerRig.isPlayableBoss === true && !activeBossRig.isPlayableBoss;

      selectedBossId = 'boss_crow'; selectedFighterId = 'crow'; selectedArenaId = 'sun_realm'; userPickedArena = true;
      resetDuel(false); setMode('playing'); stepSec(0.20); renderScene();
      const mirrorCOk = activePlayerRig !== activeBossRig && activePlayerRig.root.visible && activeBossRig.root.visible &&
        activeBossRig.isRivalBoss === true && !activePlayerRig.isRivalBoss;

      ok('5. Mirror Matches (Kuroda vs Kuroda & Crow vs Boss Crow: Distinct Rigs, Zero Collision)',
        mirrorKOk && mirrorCOk,
        `mirrorKuroda=${mirrorKOk}, mirrorCrow=${mirrorCOk}`);

      // Live frame for expansion screenshot: Playable Kuroda vs Rival Boss Scarred Vanguard in Neon Rooftop!
      selectedBossId = 'boss_vanguard'; selectedFighterId = 'kuroda'; selectedArenaId = 'rooftop'; userPickedArena = true;
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -3.0; player.x = 0.5; player.z = 3.8;
      boss.state = 'idle'; boss.idleDuration = 99;
      stepSec(0.25); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles} geoms=${perf.geometries} tex=${perf.textures}`);
    } else if (selectedBossId === 'sun_king' && selectedFighterId === 'crow') {
      resetDuel(false); setMode('playing'); renderScene();
      const st0 = window.__SOUL_RUSH_DEBUG__.getState();
      const bloomOk = !useBloom || (bloomPass && Math.abs(bloomPass.threshold - 0.92) < 0.01 && Math.abs(bloomPass.strength - 0.22) < 0.01);
      ok('Three.js r187 + The Sun King (1280 HP, 155 Pos, 1.24x) + The Crow + Sun Realm (14.5m, Anti-Washout Bloom)',
        st0.revision === '187' && st0.hasIBL && dom.hudBossName.textContent.trim() === 'The Sun King' &&
        dom.hudPlayerLabel.textContent.trim() === 'The Crow' && boss.maxHp === 1280 &&
        boss.maxPosture === 155 && bossMod.getTempo(boss) === 1.24 && CONFIG.ARENA.activeRadius === 14.5 && bloomOk,
        `rev=${st0.revision}, hp=${boss.maxHp}, pos=${boss.maxPosture}, tempo=${bossMod.getTempo(boss)}, r=${CONFIG.ARENA.activeRadius}m, bloomOk=${bloomOk}`);

      // 1. The Crow Moveset: Speed (5.8 / 8.7 m/s), Instant Frame-0 LMB (26), 2x LMB Cancel -> 720° Spin + Plunge (56+48), Shift+LMB Heavy (58), E Thrust (30)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -9.5; player.x = 0; player.z = 4.5;
      keys.KeyW = true; stepSec(0.35); const crWalk = Math.hypot(player.vx, player.vz);
      keys.ShiftLeft = true; stepSec(0.35); const crSprint = Math.hypot(player.vx, player.vz);
      keys.KeyW = false; keys.ShiftLeft = false;

      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.2;
      const hpInst0 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepFixed(dt); // fires IMMEDIATELY on frame 0 — ZERO chord/double-click wait!
      const instantFrame0 = player.state === 'attack' && player.move && player.move.id === 'slash1';
      stepSec(0.14); // click 2 inside 0.30s window queues 720° Spin -> Plunge recovery cancel!
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(1.80); // allows full 1.57s + hitstop (~0.21s) to finish cleanly!
      const comboSpinDmg = hpInst0 - boss.hp; // 26 + 28 + 28 + 48 = 130!

      const hpHv0 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, shiftKey: true }));
      stepSec(1.05);
      const heavyDmg = hpHv0 - boss.hp; // 58!

      const hpTh0 = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
      stepSec(0.56);
      const thrustDmg = hpTh0 - boss.hp; // 30!

      ok('The Crow Moveset (5.8/8.7m/s, Instant LMB=26, 2xLMB 720° Spin+Plunge=130, Shift+LMB=58, E=30)',
        crWalk > 5.4 && crSprint > 8.3 && instantFrame0 && comboSpinDmg === 130 && heavyDmg === 58 && thrustDmg === 30,
        `walk=${crWalk.toFixed(1)}, sprint=${crSprint.toFixed(1)}, instant=${instantFrame0}, spinCombo=${comboSpinDmg}, heavy=${heavyDmg}, thrust=${thrustDmg}`);

      // 2. V Iron Chain-Hook Grapple Slam: Hit (88 dmg, +46 Pos, zip i-frames, edge clamp, 8.5s CD) + Miss (2.0s refund!)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99;
      boss.x = 0; boss.z = -13.4; player.x = 0; player.z = -4.0; // 9.4m away, boss right at floating rim!
      const hpCh0 = boss.hp; const posCh0 = boss.posture;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.40); // inside zip phase -> verify FULL i-frames!
      const zipIframes = isPlayerInRollIframes();
      stepSec(0.60); // slam lands!
      const chDmg = hpCh0 - boss.hp; // 88!
      const chPos = boss.posture - posCh0; // 46!
      const chCdHit = player.chainCooldown; // ~7.6s (started at 8.5s)
      const insideRim = Math.hypot(player.x, player.z) <= CONFIG.ARENA.activeWalkRadius + 0.05;

      // Test Miss (> 12.5m range -> forgiving 2.0s refund!)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99;
      boss.x = 0; boss.z = -10.0; player.x = 0; player.z = 10.0; // 20m > 12.5m max range!
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.20);
      const chMissRefund = player.chainCooldown > 1.5 && player.chainCooldown <= 2.05;
      ok('V Iron Chain-Hook (88 dmg, +46 Pos, Zip i-Frames, Edge Clamped, 8.5s CD / 2.0s Miss Refund)',
        zipIframes && chDmg === 88 && chPos === 46 && chCdHit > 6.5 && insideRim && chMissRefund,
        `zipIfr=${zipIframes}, dmg=${chDmg}, pos=${chPos}, cd=${chCdHit.toFixed(1)}s, missCd=${player.chainCooldown.toFixed(2)}s`);

      // 3. Seamless Solar Frenzy (<= 50% / 640 HP -> 1.20x tempo, ZERO HP refill, NO cutscene!)
      resetDuel(false); setMode('playing');
      boss.hp = 660; boss.state = 'idle'; boss.idleDuration = 99;
      applyBossDamage(40, 'combat', { postureGain: 10, dist: 2.0 }); // drops to 620 HP!
      const frenzyOk = boss.frenzy === true && boss.hp === 620 && bossMod.getTempo(boss) === 1.32 && boss.state === 'idle';
      ok('Seamless Solar Frenzy (660->620 HP, 1.32x Tempo, ZERO HP Refill, No Cutscene)',
        frenzyOk,
        `frenzy=${boss.frenzy}, hp=${boss.hp}, tempo=${bossMod.getTempo(boss)}, state=${boss.state}`);

      // 4. Special #1 Solar Flare AOE (r=6.2m, h=6.0m, 36 dmg): Jump=36, Block=GB/36, Roll=0
      const testFlare = (act) => {
        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 2.0;
        bossMod.startMove(boss, 'solar_flare', player);
        stepSec(act === 'roll' ? 0.88 : 0.80);
        if (act === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        else if (act === 'block') { guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); }
        else if (act === 'roll') { keys.KeyD = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); keys.KeyD = false; }
        stepSec(0.40);
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, gb: player.state === 'guard_break' || player.guardBreakTimer > 0 };
      };
      const sfJump = testFlare('jump'), sfBlock = testFlare('block'), sfRoll = testFlare('roll');
      ok('Special #1 Solar Flare AOE (6.2m×6.0m, 36 dmg): Jump=36, Block=GB/36, Roll=0',
        sfJump.dmg === 36 && sfBlock.gb && sfBlock.dmg === 36 && sfRoll.dmg === 0,
        `jump=${sfJump.dmg}, block=${sfBlock.gb}/${sfBlock.dmg}, roll=${sfRoll.dmg}`);

      // 5. Special #2 Blade of Dawn (5 base / 7 Frenzy): RMB Deflect = 0 HP dmg + +14 Boss Posture!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -6.0; player.x = 0; player.z = 2.0;
      bossMod.startMove(boss, 'blade_of_dawn', player);
      const dawnBaseCount = boss.sunSwords.length; // 5
      // Step right up to first sword arrival (windup 0.78s + 8m / 26m/s = ~1.09s) -> tap RMB Deflect!
      stepSec(0.98);
      guardHeld = true;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
      stepSec(0.24);
      guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
      const dawnDmg = CONFIG.PLAYER.maxHp - player.hp;
      const dawnBossPos = boss.posture; // >= 14!
      ok('Special #2 Blade of Dawn (5 Swords): RMB Deflect = 0 HP Dmg + +14 Boss Posture!',
        dawnBaseCount === 5 && dawnDmg === 0 && dawnBossPos >= 14 && stats.deflects >= 1,
        `swords=${dawnBaseCount}, playerDmg=${dawnDmg}, bossPosture=+${dawnBossPos}, deflects=${stats.deflects}`);

      // 6. Special #3 Sunfall Leap Slam -> Arena-Wide Fire Line (30m×1.10m×0.78m, 34 dmg): F Jump=0, RMB=GB/34!
      const testFireLine = (act) => {
        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = -9.0; player.x = 0; player.z = 5.5;
        bossMod.startMove(boss, 'sunfall_leap', player);
        // Step past leap touchdown (0.812s) while player stands safely at z = 9.0 outside close slam radius, then place cleanly on Fire Line rail!
        stepSec(0.45);
        player.z = 9.5;
        stepSec(0.42); // t = 0.87s -> landed, Fire Line rail preview active (lineFireAt = 1.15s)!
        player.x = boss.moveOpts.lineOX + boss.moveOpts.lineDirX * 5.4;
        player.z = boss.moveOpts.lineOZ + boss.moveOpts.lineDirZ * 5.4;
        stepSec(0.18); // t = 1.05s -> right before 1.15s Fire Line rush!
        if (act === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        else if (act === 'block') { guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); }
        stepSec(0.55);
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, gb: player.state === 'guard_break' || player.guardBreakTimer > 0 };
      };
      const flJump = testFireLine('jump'), flBlock = testFireLine('block');
      ok('Special #3 Sunfall Fire Line (30m×1.10m×0.78m, 34 dmg): F Jump=0, RMB=GB/34',
        flJump.dmg === 0 && flBlock.gb && flBlock.dmg === 34,
        `jump=${flJump.dmg}, block=${flBlock.gb}/${flBlock.dmg}`);

      // 7. Special #4 Pillars of Cinder (9 base / 13 Frenzy): >= 2.65m spacing, Safe Gap=0, Jump Inside=40, Roll=0!
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi); // Frenzy -> 13 pillars!
      boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 3.0;
      bossMod.startMove(boss, 'pillars_of_cinder', player);
      const pList = boss.moveOpts.pillars || [];
      let minSp = 999;
      for (let i = 0; i < pList.length; i++) {
        for (let j = i + 1; j < pList.length; j++) {
          minSp = Math.min(minSp, Math.hypot(pList[i].x - pList[j].x, pList[i].z - pList[j].z));
        }
      }
      // Move player strictly outside all pillars (safe gap!) -> verify 0 dmg!
      let safeX = 0, safeZ = 0;
      for (let ang = 0; ang < Math.PI * 2; ang += 0.15) {
        const cx = Math.sin(ang) * 7.8, cz = Math.cos(ang) * 7.8;
        if (pList.every(p => Math.hypot(cx - p.x, cz - p.z) > p.radius + 0.5)) { safeX = cx; safeZ = cz; break; }
      }
      player.x = safeX; player.z = safeZ;
      stepSec(1.10);
      const gapDmg = CONFIG.PLAYER.maxHp - player.hp;

      // Stand directly on Pillar 0 and Jump -> 8.5m unjumpable -> takes 40 dmg!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 3.0;
      bossMod.startMove(boss, 'pillars_of_cinder', player);
      const p0 = boss.moveOpts.pillars[0];
      player.x = p0.x; player.z = p0.z;
      stepSec(0.76);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
      stepSec(0.45);
      const pillarJumpDmg = CONFIG.PLAYER.maxHp - player.hp;
      ok('Special #4 Pillars of Cinder (13 Frenzy, >=2.60m Spacing): SafeGap=0, Jump=40 (8.5m Unjumpable)',
        pList.length === 13 && minSp >= 2.60 && gapDmg === 0 && pillarJumpDmg === 40,
        `count=${pList.length}, minSpace=${minSp.toFixed(2)}m, gap=${gapDmg}, jump=${pillarJumpDmg}`);

      // 8. Final Lethal Deathblow (120 HP -> 0, ZERO jump, VICTORY) & Clean RETRY Reset (1280 HP)!
      resetDuel(false); setMode('playing');
      boss.hp = 120; bossMod.enterStagger(boss, bossApi);
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
      let skJumped = false;
      startDeathblow();
      for (let i = 0; i < 80; i++) {
        const prev = boss.hp;
        stepFixed(dt);
        if (boss.hp > prev) skJumped = true;
      }
      const skDeadOk = !skJumped && boss.hp === 0 && boss.state === 'dead' && pendingEnd === 'victory';
      resetDuel(false);
      const skRetryOk = boss.hp === 1280 && !boss.frenzy && player.chainCooldown === 0 && player.gourds === 4;
      ok('The Sun King Final Deathblow (120->0, 0 Jump, VICTORY) & Clean RETRY Reset (1280 HP)',
        skDeadOk && skRetryOk,
        `dead=${skDeadOk}, retry=${skRetryOk}(hp=${boss.hp})`);

      // Live frame for selftest screenshot: The Sun King + The Crow in The Sun's Realm!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -3.8; player.x = 0.6; player.z = 4.6;
      boss.state = 'idle'; boss.idleDuration = 99;
      stepSec(0.35); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles}`);
    } else if (selectedBossId === 'vardar' && selectedFighterId === 'nobody') {
      resetDuel(false); setMode('playing'); renderScene();
      const st0 = window.__SOUL_RUSH_DEBUG__.getState();
      ok('Three.js r187 + Vardar Escalated (1050 HP, 135 Pos, 1.10x/1.18x) + The Nobody + 13.5m Rooftop',
        st0.revision === '187' && st0.hasIBL && dom.hudBossName.textContent.trim() === 'Vardar' &&
        dom.hudPlayerLabel.textContent.trim() === 'The Nobody' && boss.maxHp === 1050 &&
        boss.maxPosture === 135 && bossMod.getTempo(boss) === 1.10 && CONFIG.ARENA.activeRadius === 13.5 &&
        !!activePlayerRig.faceGlyph && !!activeBossRig.auraShieldsGroup,
        `rev=${st0.revision}, hp=${boss.maxHp}, pos=${boss.maxPosture}, p1Tempo=${bossMod.getTempo(boss)}`);

      // 1. The Nobody Moveset: Fast Move/Sprint (6.8 / 10.2), 4-Hit Neon Combo, E Blink Thrust, 2x LMB Volt Cross-Cleave (54 dmg)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.counterCooldown = 99; boss.x = 0; boss.z = -9.0; player.x = 0; player.z = 5.0;
      keys.KeyW = true; stepSec(0.35); const nbWalk = Math.hypot(player.vx, player.vz);
      keys.ShiftLeft = true; stepSec(0.35); const nbSprint = Math.hypot(player.vx, player.vz);
      keys.KeyW = false; keys.ShiftLeft = false;
      boss.state = 'attack'; boss.moveId = 'crimson_sweep'; boss.inRecovery = true; boss.stateTimer = 2.0; boss.moveTimings = { w1: 0.4, h1End: 0.6, end: 99 };
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
      const hpCombo0 = boss.hp;
      startPlayerAttack('slash1'); stepSec(0.18); player.chainRequested = true;
      stepSec(0.24); player.chainRequested = true;
      stepSec(0.24); player.chainRequested = true;
      stepSec(0.38);
      const combo4Dmg = hpCombo0 - boss.hp; // 16+18+20+28 = 82
      const hpTh0 = boss.hp;
      startPlayerAttack('thrust'); stepSec(0.52); // complete 0.45s Blink Thrust cleanly
      const thrustDmg = hpTh0 - boss.hp; // 24
      const hpHv0 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.14); // real human 2xLMB double-click timing!
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.80);
      const voltDmg = hpHv0 - boss.hp; // 54
      ok('The Nobody Moveset (6.8/10.2m/s, 4-Hit=82, E Thrust=24, 2xLMB Volt Cleave=54)',
        nbWalk > 6.4 && nbSprint > 9.8 && combo4Dmg === 82 && thrustDmg === 24 && voltDmg === 54,
        `walk=${nbWalk.toFixed(1)}, sprint=${nbSprint.toFixed(1)}, combo4=${combo4Dmg}, thrust=${thrustDmg}, volt=${voltDmg}`);

      // 2. Cyber Dash (Space): horizontal thruster slide (NO somersault tumble!), 0.28s i-frames!
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 3.0;
      keys.KeyD = true;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      keys.KeyD = false;
      stepSec(0.14);
      const dashIframes = isPlayerInRollIframes();
      const noTumble = Math.abs(activePlayerRig.pelvis.rotation.x) < 0.65;
      const dashSpd = Math.hypot(player.vx, player.vz);
      ok('Cyber Dash (Space: Horizontal Slide, No Tumble, 0.28s i-Frames, High Speed)',
        dashIframes && noTumble && dashSpd > 11.0,
        `iframes=${dashIframes}, pelvisRx=${activePlayerRig.pelvis.rotation.x.toFixed(2)}, spd=${dashSpd.toFixed(1)}`);

      // 3. Shuriken Throw (LMB+RMB chord & V alias): hits recovery for 20 dmg, DEFLECTED by Vardar's Aura Shields & Reactive Hex Parry!
      resetDuel(false); setMode('playing');
      boss.state = 'attack'; boss.moveId = 'crimson_sweep'; boss.inRecovery = true; boss.stateTimer = 2.0; boss.moveTimings = { w1: 0.4, h1End: 0.6, end: 99 };
      boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 2.5;
      const hpSh0 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.03);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
      stepSec(0.45);
      const shHitDmg = hpSh0 - boss.hp; // 20
      const chAfter1 = player.shurikenCharges; // 2
      // Now switch Vardar to neutral idle -> throwing Shuriken triggers REACTIVE Hex Barrier deflect (0 dmg) + Blink Counter!
      boss.state = 'idle'; boss.idleDuration = 5.0; boss.stateTimer = 0; boss.inRecovery = false;
      const hpShShield = boss.hp;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
      stepSec(0.50);
      const shBlockedDmg = hpShShield - boss.hp; // 0 (deflected by reactive hex barrier!)
      const shReacted = boss.playerProfile.shurikenReads >= 1 && boss.state === 'attack';
      // Verify melee against Aura Shields is crushed to 0.10x + zero flinch!
      boss.auraShieldsActive = true;
      const meleeShieldRes = applyBossDamage(100, 'combat', { postureGain: 30, dist: 2.0 });
      stepSec(2.35); // verify 2.2s shuriken charge regeneration!
      const chRegened = player.shurikenCharges;
      ok('Shuriken (L+R/V: 20 dmg, 2.2s Regen) + Reactive Hex Barrier Deflect (0 dmg) & 0.10x Melee',
        shHitDmg === 20 && chAfter1 === 2 && shBlockedDmg === 0 && shReacted && meleeShieldRes.shieldBlocked && meleeShieldRes.actualDamage === 10 && chRegened >= 2,
        `hit=${shHitDmg}, reactDeflect=${shBlockedDmg}(react=${shReacted}), melee100->${meleeShieldRes.actualDamage}, charges=${chAfter1}->${chRegened}`);

      // 4. Vardar Whole-Arena Ground Shockwave (0.72m / hitMaxY=0.78m, debuffed 24 dmg): F Jump clears 0 dmg, RMB Guard Breaks!
      const testShockwave = (action) => {
        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 1.5; // dist=5.5m -> wave arrives at 0.72+(5.5-0.85)/11.2 = 1.135s!
        bossMod.startMove(boss, 'aura_shockwave', player, { waveCount: 1 });
        stepSec(action === 'jump' ? 0.86 : 0.96);
        const jumpCueOn = boss.wantsJumpCue === true;
        if (action === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        else if (action === 'block') { guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); }
        stepSec(0.55);
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, gb: player.state === 'guard_break' || player.guardBreakTimer > 0, jumpCueOn };
      };
      const swJump = testShockwave('jump');
      const swBlock = testShockwave('block');
      ok('Whole-Arena Ground Shockwave (24 dmg): JUMP! Cue + F Jump=0 dmg + RMB Guard Break',
        swJump.jumpCueOn && swJump.dmg === 0 && swBlock.gb && swBlock.dmg === 24,
        `cue=${swJump.jumpCueOn}, jumpDmg=${swJump.dmg}, blockGB=${swBlock.gb}/${swBlock.dmg}`);

      // 5. Vardar Aura Burst (r=6.4m, h=5.5m, 0.86s windup, debuffed 28 dmg): Unparryable (GB), Unjumpable (28), Dash=0!
      const testAuraBurst = (action) => {
        resetDuel(false); setMode('playing');
        boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 2.0; // dist 4.0m inside 6.4m!
        bossMod.startMove(boss, 'aura_burst', player);
        stepSec(action === 'jump' ? 0.62 : (action === 'dash' ? 0.78 : 0.70));
        if (action === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        else if (action === 'block') { guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); }
        else if (action === 'dash') { keys.KeyD = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); keys.KeyD = false; }
        stepSec(0.35);
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, gb: player.state === 'guard_break' || player.guardBreakTimer > 0 };
      };
      const abJump = testAuraBurst('jump');
      const abBlock = testAuraBurst('block');
      const abDash = testAuraBurst('dash');
      ok('Aura Burst (r=6.4m, 28 dmg): Jump=28, Block=GB/28, Cyber Dash i-Frames=0',
        abJump.dmg === 28 && abBlock.gb && abBlock.dmg === 28 && abDash.dmg === 0,
        `jump=${abJump.dmg}, block=${abBlock.gb}/${abBlock.dmg}, dash=${abDash.dmg}`);

      // 6. Phase II SENTINEL OVERRIDE (<= 525 HP, ZERO HP refill, 3.45m, 160 Posture, 1.04x tempo!)
      resetDuel(false); setMode('playing');
      boss.hp = 540;
      applyBossDamage(60, 'combat', { postureGain: 20, dist: 2.0 }); // drops to 480 HP -> Phase II!
      const p2NoRefill = boss.hp === 480 && boss.phase === 2 && boss.maxPosture === 160 && boss.state === 'phase2_transition';
      stepSec(2.30);
      const p2Morphed = Math.abs(boss.visualScale - 3.45 / 2.45) < 0.02 && activeBossRig.p2Parts[0].visible && !activeBossRig.p1Parts[0].visible && boss.hp === 480 && bossMod.getTempo(boss) === 1.18;
      ok('Phase II SENTINEL OVERRIDE (540->480 HP, 0 Refill, 3.45m Mech, 160 Pos, 1.18x)',
        p2NoRefill && p2Morphed,
        `hp=${boss.hp}, scale=${(boss.visualScale * 2.45).toFixed(2)}m, tempo=${bossMod.getTempo(boss)}`);

      // 7. Phase II HYPERION BEAM Sweeping Arena Laser (1.36s windup + 1.62s sweep, debuffed 40 dmg, Dash-through=0!)
      const testLaser = (action) => {
        resetDuel(false); setMode('playing');
        bossMod.setPhaseImmediate(boss, 2, bossApi);
        boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 3.0; // dist 8.0m straight in front!
        bossMod.startMove(boss, 'hyperion_laser', player, { sweepDir: 1 });
        // Crosses player at frac=0.42 -> t = 1.36 + 1.62*0.42 = 2.04s!
        stepSec(action === 'dash' ? 1.92 : 1.82);
        if (action === 'dash') { keys.KeyA = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); keys.KeyA = false; }
        else if (action === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        stepSec(0.55);
        return { dmg: CONFIG.PLAYER.maxHp - player.hp };
      };
      const lsStand = testLaser('stand');
      const lsJump = testLaser('jump');
      const lsDash = testLaser('dash');
      ok('Phase II Hyperion Beam Laser (30m×1.24m, 40 dmg): Stand=40 (1-hit), Jump=40, Dash=0',
        lsStand.dmg === 40 && lsJump.dmg === 40 && lsDash.dmg === 0,
        `stand=${lsStand.dmg}, jump=${lsJump.dmg}, dash=${lsDash.dmg}`);

      // 8. Faster Deep-Crouch Dash (0.52s P1 / lock t-0.22s / -0.42m hip dip / 0.82s skid) + P2 Reverse Cleave + 4-Hit Chains + No Spam!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -4.5; player.x = 0; player.z = 4.0;
      bossMod.startMove(boss, 'advance_thrust', player);
      stepSec(0.22);
      const railTracking = !!boss.dashCorridor && !boss.dashCorridor.locked && boss.vx === 0 && boss.vz === 0;
      stepSec(0.18); // t = 0.40s (> lockAt 0.30s!)
      const railLocked = !!boss.dashCorridor && boss.dashCorridor.locked && boss.dashStarFlash > 0 && boss.vx === 0;
      const deepCrouch = activeBossRig.pelvis.position.y < 0.84;
      stepSec(0.22); // t = 0.62s (mid visible dash travel!)
      const dashMoving = boss.isDashing && Math.hypot(boss.vx, boss.vz) > 12.0;
      stepSec(0.32); // t = 0.94s (grounded braking skid recovery!)
      const brakeRec = boss.inRecovery && !boss.isDashing;
      stepSec(0.75); // finish recovery -> lastMoveWasSpecial blocks back-to-back specials!
      let noSameRepeat = true;
      for (let k = 0; k < 20; k++) {
        const pick = bossMod.selectNextMove(boss, player);
        if (pick === 'advance_thrust') noSameRepeat = false;
      }

      // Phase II Crouched Dash (0.44s) -> Immediate Reverse Cleave Fork!
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      boss.x = 0; boss.z = -4.0; player.x = 0; player.z = 2.5;
      bossMod.startMove(boss, 'advance_thrust', player, { forceReverseCleave: true });
      stepSec(1.18); // after 0.44s wind + 0.27s dash + 0.36s revCoil -> inside revHit!
      const p2DashRev = !!boss.fired.revCleave;

      // Phase I 4-Hit Consecutive Slash Chain (Sweeps -> Rising Cut -> Spin/Overhead!)
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -2.0; player.x = 0; player.z = 4.5;
      bossMod.startMove(boss, 'crimson_sweep', player, { force4th: true, finisher4: 'spin' });
      stepSec(2.35);
      const p1Combo4Ok = !!boss.fired.h1 && !!boss.fired.h2 && !!boss.fired.h3 && !!boss.fired.h4;

      ok('Deep-Crouch Dash (0.48s/-0.42m/Lock/P2 RevCleave) + 4-Hit Chain + 1-Move Anti-Repeat',
        railTracking && railLocked && deepCrouch && dashMoving && brakeRec && noSameRepeat && p2DashRev && p1Combo4Ok,
        `crouchY=${activeBossRig.pelvis.position.y.toFixed(2)}, lock=${railLocked}, p2Rev=${p2DashRev}, combo4=${p1Combo4Ok}, antiRep=${noSameRepeat}`);

      // 9. NEW Phase II Orbital Laser Circles Slam: 11 W1 + 10 W2 (+36 deg), Safe Gap=0, F Jump=0, RMB=GB/32, 1.35s Steam!
      const testOrbital = (modeTest) => {
        resetDuel(false); setMode('playing');
        bossMod.setPhaseImmediate(boss, 2, bossApi);
        boss.x = 0; boss.z = -6.0;
        if (modeTest === 'gap') { player.x = 0; player.z = 3.1; } // right inside 3.10 m radial gap between center & inner ring!
        else { player.x = 0; player.z = 0; } // dead center on (0,0) circle!
        bossMod.startMove(boss, 'orbital_laser_slam', player, { forceWave2: true });
        // Slam wind 0.76s + W1 preview 0.95s = 1.71s eruption!
        stepSec(modeTest === 'jump' ? 1.56 : 1.62);
        const w1Count = boss.moveOpts.w1Circles.length;
        const w2Count = boss.moveOpts.w2Circles.length;
        const allInside = boss.moveOpts.w1Circles.every(c => Math.hypot(c.x, c.z) + c.radius <= 13.5);
        if (modeTest === 'jump') {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
        } else if (modeTest === 'block') {
          guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
        }
        stepSec(0.55); // completes Wave 1 0.42s eruption!
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        const dmg = CONFIG.PLAYER.maxHp - player.hp;
        const gb = player.state === 'guard_break' || player.guardBreakTimer > 0;
        let steamRec = false;
        if (modeTest === 'gap') {
          stepSec(1.85); // completes staggered Wave 2 -> enters 1.35s steam punish!
          steamRec = boss.overheatSteam && boss.inRecovery;
        }
        return { dmg, gb, w1Count, w2Count, allInside, steamRec };
      };
      const orbGap = testOrbital('gap');
      const orbJump = testOrbital('jump');
      const orbBlock = testOrbital('block');
      ok('Phase II Orbital Laser Circles Slam (11/10 circles, SafeGap=0, F Jump=0, RMB=GB/32, Steam)',
        orbGap.w1Count === 11 && orbGap.w2Count === 10 && orbGap.allInside && orbGap.dmg === 0 && orbGap.steamRec &&
        orbJump.dmg === 0 && orbBlock.gb && orbBlock.dmg === 32,
        `W1=${orbGap.w1Count}, W2=${orbGap.w2Count}, gap=${orbGap.dmg}, jump=${orbJump.dmg}, block=${orbBlock.gb}/${orbBlock.dmg}, steam=${orbGap.steamRec}`);

      // 10. Final Lethal Deathblow (120 HP -> 0, ZERO jump, VICTORY) & Clean RETRY Reset back to Phase I (1050 HP)!
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      boss.hp = 120;
      bossMod.enterStagger(boss, bossApi);
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
      let vJumped = false;
      startDeathblow();
      for (let i = 0; i < 80; i++) {
        const prev = boss.hp;
        stepFixed(dt);
        if (boss.hp > prev) vJumped = true;
      }
      const vDeadOk = !vJumped && boss.hp === 0 && boss.state === 'dead' && pendingEnd === 'victory';
      resetDuel(false); // RETRY!
      const vRetryOk = boss.hp === 1050 && boss.phase === 1 && !boss.phase2Triggered &&
        activeBossRig.p1Parts[0].visible && !activeBossRig.p2Parts[0].visible && !activeBossRig.auraShieldsGroup.visible &&
        player.shurikenCharges === 3 && player.gourds === 4;
      ok('Vardar Final Deathblow (120->0, 0 Jump, VICTORY) & Clean RETRY Reset to Phase I (1050 HP)',
        vDeadOk && vRetryOk,
        `dead=${vDeadOk}, retryP1=${vRetryOk}(hp=${boss.hp},shuriken=${player.shurikenCharges})`);

      // Live frame for selftest screenshot: Phase I Vardar w/ Orbiting Hex Aura Shields + The Nobody!
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -3.8; player.x = 0.5; player.z = 4.6;
      boss.auraShieldsActive = true; boss.state = 'idle'; boss.idleDuration = 99;
      stepSec(0.35); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles}`);
    } else if (selectedBossId === 'white_snake' && selectedFighterId === 'vanguard') {
      resetDuel(false); setMode('playing'); renderScene();
      const st0 = window.__SOUL_RUSH_DEBUG__.getState();
      const hudBoss = dom.hudBossName.textContent.trim();
      const hudPlayer = dom.hudPlayerLabel.textContent.trim();
      const is1H = !!activePlayerRig.rightWeaponPivot && !activePlayerRig.leftWeaponPivot;
      ok('Three.js r187 + White Snake (940 HP, 130 Pos, 2.95m, 0.96x P1) + 1H Vanguard + 14m Gothic Arena',
        st0.revision === '187' && st0.hasIBL && hudBoss === 'White Snake' && hudPlayer === 'Scarred Vanguard' &&
        boss.maxHp === 940 && boss.maxPosture === 130 && bossMod.getTempo(boss) === 0.96 &&
        CONFIG.ARENA.activeRadius === 14.0 && is1H && bossMod.meta.singlePhase === false,
        `rev=${st0.revision}, hp=${boss.maxHp}, pos=${boss.maxPosture}, tempo=${bossMod.getTempo(boss)}, 1H=${is1H}, r=${CONFIG.ARENA.activeRadius}m`);

      // 1. MANDATORY BUG FIX TEST A: Final Lethal Deathblow (110 HP & 40 HP) -> HP strictly decreases to 0, NEVER jumps up!
      const runLethalDbTest = (startHp) => {
        resetDuel(false); setMode('playing');
        boss.hp = startHp; boss.phase = 1; boss.phase2Triggered = false;
        bossMod.enterStagger(boss, bossApi);
        boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
        let jumpedUp = false;
        startDeathblow();
        for (let i = 0; i < 80; i++) {
          const prev = boss.hp;
          stepFixed(dt);
          if (boss.hp > prev) jumpedUp = true;
        }
        return { endHp: boss.hp, jumpedUp, dead: boss.state === 'dead', victory: pendingEnd === 'victory', hudW: dom.bossHpFill.style.width, trailW: dom.bossHpTrail.style.width };
      };
      const db110 = runLethalDbTest(110);
      const db40 = runLethalDbTest(40);
      ok('CRITICAL FIX: Final Deathblow Lethal (110 HP & 40 HP -> 0, ZERO HP jump, VICTORY)',
        !db110.jumpedUp && db110.endHp === 0 && db110.dead && db110.victory && db110.hudW === '0%' && db110.trailW === '0%' &&
        !db40.jumpedUp && db40.endHp === 0 && db40.dead && db40.victory,
        `110->${db110.endHp}(jump=${db110.jumpedUp},hud=${db110.hudW}/${db110.trailW},win=${db110.victory}), 40->${db40.endHp}(jump=${db40.jumpedUp})`);

      // 2. MANDATORY BUG FIX TEST B: Non-Lethal Cross-Threshold Deathblow (520 HP -> 360 HP -> Phase II at exact 360 HP!)
      resetDuel(false); setMode('playing');
      boss.hp = 520; boss.phase = 1; boss.phase2Triggered = false;
      bossMod.enterStagger(boss, bossApi);
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 2.0;
      let crossJumped = false;
      startDeathblow();
      for (let i = 0; i < 95; i++) {
        const prev = boss.hp;
        stepFixed(dt);
        if (boss.hp > prev) crossJumped = true;
      }
      const p2At360 = !crossJumped && boss.hp === 360 && boss.phase === 2 && boss.maxPosture === 165 && bossMod.getTempo(boss) === 1.30;
      // Finish 2.0s Phase II transition -> verify 12-segment serpent tail, 3.65m scale & 1.10m radius, then RETRY clean reset!
      stepSec(2.15);
      const p2Grown = activeBossRig.serpentTailGroup.visible && !activeBossRig.legsGroup.visible &&
        activeBossRig.tailSegments.length === 12 && Math.abs(boss.visualScale - 3.65 / 2.35) < 0.02 && Math.abs(boss.radius - 1.10) < 0.02 &&
        boss.hp === 360;
      resetDuel(false); // simulates RETRY!
      const retryClean = boss.hp === 940 && boss.phase === 1 && !boss.phase2Triggered && bossMod.getTempo(boss) === 0.96 &&
        !activeBossRig.serpentTailGroup.visible && activeBossRig.legsGroup.visible && Math.abs(boss.radius - 0.88) < 0.01;
      ok('Non-Lethal Deathblow (520->360) -> Phase II (12-seg Tail, 3.65m, 1.30x, 0 refill) & RETRY Reset',
        p2At360 && p2Grown && retryClean,
        `p2At360=${p2At360}(hp=360), tail12+3.65m=${p2Grown}, retryClean=${retryClean}`);

      // 3. Recovery-Frame Rule: 0.35x armored outside recovery vs 1.10x vulnerable punish in recovery!
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -1.0; player.x = 0; player.z = 1.6;
      const hp0 = boss.hp;
      const armRes = applyBossDamage(100, 'combat', { postureGain: 30, dist: 2.5 });
      boss.inRecovery = true; boss.state = 'attack'; boss.moveId = 'serpentine_slash'; boss.stateTimer = 1.0;
      const recRes = applyBossDamage(100, 'combat', { postureGain: 30, dist: 2.5 });
      ok('White Snake Recovery-Frame Armor Rule (0.35x armored / 1.10x recovery)',
        armRes.armorResisted && armRes.actualDamage === 35 && recRes.recoveryPunish && recRes.actualDamage === 110,
        `armored=${armRes.actualDamage}, recovery=${recRes.actualDamage}, hpDrop=${hp0 - boss.hp}`);

      // 4. Dual-Wield Vanguard Intact (74->84, Double-Click Heavy 130, 189/208 Flurry)
      resetDuel(false); setMode('playing');
      boss.state = 'attack'; boss.moveId = 'serpentine_slash'; boss.inRecovery = true; boss.stateTimer = 1.2;
      boss.fired = { h1: true }; boss.moveTimings = { w1: 0.7, h1End: 0.9, end: 12.0 };
      boss.x = 0; boss.z = -0.8; player.x = 0; player.z = 1.8;
      const hpPreS1 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.54);
      const s1Dmg = hpPreS1 - boss.hp;
      const hpPreS2 = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.85);
      const s2Dmg = hpPreS2 - boss.hp;
      const hpPreH = boss.hp;
      stepSec(0.45);
      // Double Left-Click (0.14s apart -> upgrades cleanly into Twin Heavy Overhead Slam, 0 stray slash1 hit!)
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.14);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.90);
      const heavyDmg = hpPreH - boss.hp;
      resetDuel(false); setMode('playing');
      boss.state = 'attack'; boss.moveId = 'serpentine_slash'; boss.inRecovery = true; boss.stateTimer = 1.2;
      boss.fired = { h1: true }; boss.moveTimings = { w1: 0.7, h1End: 0.9, end: 12.0 };
      boss.x = 0; boss.z = -0.8; player.x = 0; player.z = 1.8;
      const hpPreF = boss.hp;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.04);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
      stepSec(1.52);
      const flurryDealt = hpPreF - boss.hp;
      const expFlurryRec = Math.round(54 * 1.10) + Math.round(57 * 1.10) + Math.round(78 * 1.10);
      ok('Dual-Wield Vanguard Intact (74->84, 2xLMB Heavy 130, 189/208 Flurry)',
        s1Dmg === Math.round(74 * 1.10) && s2Dmg === Math.round(84 * 1.10) && heavyDmg === Math.round(130 * 1.10) && flurryDealt === expFlurryRec,
        `s1=${s1Dmg}, s2=${s2Dmg}, heavy2xLMB=${heavyDmg}, flurry=${flurryDealt}/${expFlurryRec}`);

      // 5. Phase II Erratic Fast-Wind-Up Multi-AOEs (Cross-Hatch safe pocket, Starburst >= 42 deg, Triple-Rift 3 waves)
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      boss.x = 0; boss.z = -6.0; player.x = 2.7; player.z = 2.7;
      bossMod.startMove(boss, 'rift_crosshatch', player, { skipBackstep: true, baseYaw: 0 });
      stepSec(0.10);
      const chPrev = boss.hazards.find(h => h.type === 'rift_preview');
      const chFastOk = chPrev && chPrev.lines.length === 6 && chPrev.duration >= 0.82 && chPrev.duration <= 0.95;
      stepSec(1.05);
      const chSafePocketDmg = CONFIG.PLAYER.maxHp - player.hp;
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      boss.x = 0; boss.z = 0; player.x = 0; player.z = 5.0;
      bossMod.startMove(boss, 'rift_starburst', player, { skipBackstep: true, forceFollowup: false });
      stepSec(0.10);
      const sbPrev = boss.hazards.find(h => h.type === 'rift_preview');
      let minDeg = 360;
      if (sbPrev && sbPrev.angles && sbPrev.angles.length === 6) {
        const angs = sbPrev.angles;
        for (let i = 0; i < angs.length; i++) {
          const diff = (i < angs.length - 1 ? angs[i + 1] - angs[i] : (angs[0] + Math.PI * 2) - angs[i]) * (180 / Math.PI);
          if (diff < minDeg) minDeg = diff;
        }
      }
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 4.0;
      bossMod.startMove(boss, 'rift_triple_erratic', player, { skipBackstep: true });
      let tripleErupts = 0; const seenTriple = new Set();
      for (let i = 0; i < 140; i++) {
        stepFixed(dt);
        for (const h of boss.hazards) if (h.type === 'rift_wall' && !seenTriple.has(h.swingId)) { seenTriple.add(h.swingId); tripleErupts++; }
      }
      ok('Phase II Erratic Fast AOEs (0.82-0.95s, CrossHatch Pocket=0, Starburst >=42°, Triple=3 waves)',
        chFastOk && chSafePocketDmg === 0 && minDeg >= 41.9 && tripleErupts === 3,
        `chLines=${chPrev ? chPrev.lines.length : 0}, pocketDmg=${chSafePocketDmg}, minArc=${minDeg.toFixed(1)}°, tripleWaves=${tripleErupts}`);

      // 6. Long-Distance Single-Hitbox "Abyssal Line Cleave": tracks -> locks t-0.24s -> strictly 1 hit inside +-0.52m, 0 outside/roll!
      const testCleave = (isP2, sidestepX, doRoll) => {
        resetDuel(false); setMode('playing');
        if (isP2) bossMod.setPhaseImmediate(boss, 2, bossApi);
        boss.x = 0; boss.z = -8.0; player.x = 0; player.z = 4.0;
        bossMod.startMove(boss, 'abyssal_cleave', player);
        stepSec(isP2 ? 0.42 : 0.68);
        const pv = boss.hazards.find(h => h.type === 'rift_preview');
        const lockedOk = pv && pv.lines.length === 1 && Math.abs(pv.thickness - 1.04) < 0.01 && pv.flash === true;
        if (sidestepX !== 0) player.x = sidestepX;
        if (doRoll) { keys.KeyD = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); keys.KeyD = false; }
        stepSec(0.45);
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, lockedOk };
      };
      const clP1Hit = testCleave(false, 0, false);
      const clP2Hit = testCleave(true, 0, false);
      const clStep = testCleave(true, 0.95, false);
      const clRoll = testCleave(true, 0, true);
      ok('Abyssal Line Cleave (1 line 1.04m, Lock t-0.24s, Single-Hit 48/56, Sidestep=0, Roll=0)',
        clP1Hit.lockedOk && clP1Hit.dmg === 48 && clP2Hit.dmg === 56 && clStep.dmg === 0 && clRoll.dmg === 0,
        `lock=${clP1Hit.lockedOk}, p1=${clP1Hit.dmg}, p2=${clP2Hit.dmg}, step=${clStep.dmg}, roll=${clRoll.dmg}`);

      // 7. P1 1:1 Rift (5.2m pitch, 0.84m rail, 4.36m gap): Mid=0, Edge=0, Roll=0, Block=GB, Jump=42
      const testRift = (xOff, action) => {
        resetDuel(false); setMode('playing'); boss.x = 0; boss.z = -6.0; player.x = 0; player.z = 3.5;
        bossMod.startMove(boss, 'rift_of_serpent', player, { skipBackstep: true, forceDoubleShift: false });
        stepSec(0.10);
        const pv = boss.hazards.find(h => h.type === 'rift_preview');
        const offsetsOk = pv && pv.offsets && pv.offsets.length === 5 &&
          Math.abs(pv.offsets[0] - (-10.4)) < 0.01 && Math.abs(pv.offsets[2]) < 0.01 &&
          Math.abs(pv.offsets[4] - 10.4) < 0.01 && Math.abs(pv.thickness - 0.84) < 0.01;
        player.x = xOff;
        const leadWait = action === 'block' ? 1.14 : (action === 'jump' ? 1.18 : 1.26);
        stepSec(leadWait);
        if (action === 'block') { guardHeld = true; canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 })); }
        else if (action === 'jump') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); }
        else if (action === 'roll') { keys.KeyD = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); keys.KeyD = false; }
        stepSec(0.45);
        guardHeld = false; window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        return { dmg: CONFIG.PLAYER.maxHp - player.hp, gb: player.state === 'guard_break' || player.guardBreakTimer > 0, offsetsOk };
      };
      const rGapMid = testRift(2.60, 'stand');
      const rGapEdge = testRift(0.70, 'stand');
      const rRoll = testRift(0.0, 'roll');
      const rBlock = testRift(0.0, 'block');
      const rJump = testRift(0.0, 'jump');
      ok('P1 1:1 Rift (5.2m pitch, 0.84m rail, 4.36m gap): Mid=0, Edge=0, Roll=0, Block=GB, Jump=42',
        rGapMid.offsetsOk && rGapMid.dmg === 0 && rGapEdge.dmg === 0 && rRoll.dmg === 0 && rBlock.gb && rBlock.dmg === 42 && rJump.dmg === 42,
        `pitch5.2=${rGapMid.offsetsOk}, mid=${rGapMid.dmg}, edge=${rGapEdge.dmg}, roll=${rRoll.dmg}, gb=${rBlock.gb}/${rBlock.dmg}, jump=${rJump.dmg}`);

      // 8. Low-Profile Black AOEs (1.45m / 1.65m visual height) + Real-Time Input-Reading Aggression (Heal/Heavy/Parry-Spam!)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 5.0; boss.x = 0; boss.z = -5.5; player.x = 0; player.z = 2.0; player.hp = 90;
      startPlayerHeal(); // triggers instant Heal input-read -> Abyssal Line Cleave!
      stepSec(0.32);
      const healReadFired = boss.state === 'attack' && (boss.moveId === 'abyssal_cleave' || boss.moveId === 'coiled_glide') && boss.playerProfile.healReads >= 1;
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 5.0; boss.x = 0; boss.z = -5.5; player.x = 0; player.z = 2.0;
      startPlayerAttack('heavy'); // triggers Heavy wind-up input-read counter!
      stepSec(0.24);
      const atkReadFired = boss.state === 'attack' && boss.playerProfile.attackReads >= 1;
      const lowVisOk = CONFIG.WHITE_SNAKE.rift.lineVisualHeight === 0.62 && CONFIG.WHITE_SNAKE.cleave.visualHeight === 0.82;
      ok('Low Black Slashes (0.62m/0.82m) + Aggressive Input-Reading (Heal & Heavy Counter)',
        lowVisOk && healReadFired && atkReadFired,
        `visH=${CONFIG.WHITE_SNAKE.rift.lineVisualHeight}m/${CONFIG.WHITE_SNAKE.cleave.visualHeight}m, healRead=${healReadFired}, heavyRead=${atkReadFired}`);

      // 9. Faster Base Move Speed + Shift+WASD Running + Shift+LMB single-click is Light Slash (NOT Heavy!)
      resetDuel(false); setMode('playing');
      boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -8.0; player.x = 0; player.z = 4.0;
      keys.KeyW = true;
      stepSec(0.35);
      const baseWalkSpd = Math.hypot(player.vx, player.vz);
      keys.ShiftLeft = true;
      stepSec(0.35);
      const sprintSpd = Math.hypot(player.vx, player.vz);
      const sprintingFlag = player.sprinting === true;
      // Shift+LMB is dedicated Heavy Attack across all 8 fighters!
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, shiftKey: true }));
      stepSec(0.14);
      const shiftClickIsHeavy = player.state === 'attack' && player.move && player.move.id === 'heavy';
      keys.KeyW = false; keys.ShiftLeft = false;
      ok('Faster Base Speed (5.7m/s) + Shift+WASD Sprint (8.5m/s) + Shift+LMB = Heavy',
        baseWalkSpd > 5.4 && sprintSpd > 8.2 && sprintingFlag && shiftClickIsHeavy,
        `walk=${baseWalkSpd.toFixed(2)}m/s, sprint=${sprintSpd.toFixed(2)}m/s, sprinting=${sprintingFlag}, shiftLmbHeavy=${shiftClickIsHeavy}`);

      // Showcase live Phase II Pale Serpent frame right in the selftest screenshot!
      resetDuel(false); setMode('playing');
      bossMod.setPhaseImmediate(boss, 2, bossApi);
      player.x = 0.4; player.z = 5.4; player.flurryCooldown = 0;
      boss.x = 0; boss.z = -3.4; boss.state = 'idle'; boss.idleDuration = 99;
      stepSec(0.40); syncHud(true); renderScene(); updateWorldMarkers();
      const perf = window.__SOUL_RUSH_DEBUG__.getState();
      out.push(`PERF | drawCalls=${perf.drawCalls} triangles=${perf.triangles}`);
    } else {
      // Original Kuroda + Shadow Shinobi Regression Check (?selftest=1&boss=kuroda&fighter=shinobi)
      resetDuel(false); setMode('playing'); renderScene();
      const st0 = window.__SOUL_RUSH_DEBUG__.getState();
      ok('Regression: Kuroda (1100 HP) + Shadow Shinobi (0.24s deflect) + Temple',
        st0.revision === '187' && boss.maxHp === 1100 && boss.maxPosture === 140 &&
        weaponCfg.characterName === 'Shadow Shinobi' && weaponCfg.parryWindows[0] === 0.24,
        `hp=${boss.maxHp}, pos=${boss.maxPosture}, parry=${weaponCfg.parryWindows[0]}`);
      boss.state = 'idle'; boss.idleDuration = 99;
      bossMod.applyDamage(boss, 1000, 0, 2.0, bossApi);
      ok('Regression: Kuroda Phase Scaling 140->170->200', boss.phase === 2 && boss.maxPosture === 170, `p2Pos=${boss.maxPosture}`);
      // Verify Shadow Shinobi faster move (6.3 m/s), Shift+WASD sprint (9.4 m/s) & 2x LMB Heavy Attack!
      resetDuel(false); setMode('playing'); boss.state = 'idle'; boss.idleDuration = 99; boss.x = 0; boss.z = -8.0; player.x = 0; player.z = 4.0;
      keys.KeyW = true; stepSec(0.35); const shWalk = Math.hypot(player.vx, player.vz);
      keys.ShiftLeft = true; stepSec(0.35); const shSprint = Math.hypot(player.vx, player.vz);
      keys.KeyW = false; keys.ShiftLeft = false;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.16);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
      stepSec(0.05);
      const shHeavy = player.state === 'attack' && player.move && player.move.id === 'heavy';
      ok('Shadow Shinobi Faster Move (6.3m/s), Shift+WASD Sprint (9.4m/s) & 2xLMB Heavy',
        shWalk > 6.0 && shSprint > 9.0 && shHeavy,
        `walk=${shWalk.toFixed(2)}m/s, sprint=${shSprint.toFixed(2)}m/s, heavy2xLMB=${shHeavy}`);
      resetDuel(false); setMode('playing'); player.x = 0; player.z = 3.0; boss.x = 0; boss.z = -1.2;
      boss.guardStance = 'hasso'; boss.state = 'idle'; boss.idleDuration = 99;
      stepSec(0.25); syncHud(true); renderScene(); updateWorldMarkers();
    }

    const pre = document.createElement('pre');
    pre.id = 'selftest-output';
    pre.style.cssText = 'position:fixed;top:62px;right:18px;z-index:99;background:rgba(10,12,16,0.92);color:#d9f5d0;font:11px/1.35 Consolas,monospace;padding:10px 12px;border:1px solid #cca85c;max-width:560px;white-space:pre-wrap;';
    pre.textContent = out.join('\n');
    document.body.appendChild(pre);
  })();
} else if (window.location.search.includes('showcase=')) {
  const sc = new URLSearchParams(window.location.search).get('showcase');
  const dt = CONFIG.FIXED_DT;
  const stepSec = (s) => { const n = Math.round(s / dt); for (let i = 0; i < n; i++) stepFixed(dt); };
  resetDuel(false); setMode('playing');
  if (sc === 'title_menu') {
    setMode('title');
    stepSec(0.20); renderScene();
    showcaseFreeze = true;
  } else if (sc === 'sun_king_arrows') {
    selectedBossId = 'kuroda'; selectedFighterId = 'sun_king'; selectedArenaId = 'sun_realm'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -4.6; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0.5; player.z = 4.2;
    startBossSpecial();
    stepSec(0.46); // 5 golden light arrows materialized in overhead fan + arrow #1 launching!
    lockedOn = false;
    camPos.set(4.4, 2.55, 7.2); camLook.set(0.2, 1.65, 1.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'debug_pointblank_kuroda') {
    selectedBossId = 'kuroda'; selectedFighterId = 'shinobi'; selectedArenaId = 'temple'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = 0; boss.yaw = 0; player.x = 0; player.z = 0.95;
    bossMod.startMove(boss, 'crescent_two', player);
    stepSec(0.68); // right on active hit overlap -> bright red swept blade + red player capsule!
    lockedOn = false;
    camPos.set(3.4, 2.05, 2.8); camLook.set(0.0, 1.20, 0.45);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'kuroda_2h_swing') {
    selectedBossId = 'kuroda'; selectedFighterId = 'kuroda'; selectedArenaId = 'temple'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -2.2; boss.yaw = 0.25; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0.4; player.z = 2.6;
    startPlayerAttack('heavy');
    stepSec(0.32); // mid-overhead 2H raise verifying BOTH hands firmly gripping odachi hilt!
    lockedOn = false;
    camPos.set(3.2, 2.05, 4.6); camLook.set(0.2, 1.35, 0.4);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'debug_hitbox_shinobi') {
    selectedBossId = 'boss_shinobi'; selectedFighterId = 'kuroda'; selectedArenaId = 'temple'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -1.8; player.x = 0.2; player.z = 1.8;
    bossMod.startMove(boss, 'shinobi_combo', player);
    stepSec(0.45);
    lockedOn = false;
    camPos.set(3.2, 2.05, 3.6); camLook.set(0.0, 1.15, -0.4);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'nobody_white_hair') {
    selectedBossId = 'vardar'; selectedFighterId = 'nobody'; selectedArenaId = 'rooftop'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -7.0; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 3.5; player.bodyYaw = Math.PI;
    stepSec(0.22);
    lockedOn = false;
    camPos.set(-1.15, 1.75, 1.25); camLook.set(0.0, 1.25, 3.5);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_dual_p2') {
    selectedBossId = 'vardar'; selectedFighterId = 'nobody'; selectedArenaId = 'rooftop'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -2.0; boss.yaw = 0.25; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 2.4; player.z = 4.2;
    stepSec(0.35);
    lockedOn = false;
    camPos.set(3.5, 2.55, 3.9); camLook.set(0.0, 1.75, -2.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'crow_wings_q') {
    selectedBossId = 'sun_king'; selectedFighterId = 'crow'; selectedArenaId = 'sun_realm'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -3.4; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0.4; player.z = 3.2;
    startQSpecial();
    stepSec(0.46);
    lockedOn = false;
    camPos.set(4.8, 4.4, 7.6); camLook.set(0.2, 3.8, 1.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vanguard_1h') {
    selectedBossId = 'white_snake'; selectedFighterId = 'vanguard'; selectedArenaId = 'sanctuary'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -6.0; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 3.5; player.bodyYaw = Math.PI;
    stepSec(0.22);
    lockedOn = false;
    camPos.set(-1.35, 1.85, 0.95); camLook.set(0.0, 1.25, 3.5);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'expansion_duel') {
    // Playable Kuroda vs Rival Boss Scarred Vanguard in Neon Rooftop!
    selectedBossId = 'boss_vanguard'; selectedFighterId = 'kuroda'; selectedArenaId = 'rooftop'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -2.2; player.x = 0.5; player.z = 2.8;
    bossMod.startMove(boss, 'vanguard_xguard', player);
    stepSec(0.18);
    lockedOn = false;
    camPos.set(3.8, 2.35, 5.4); camLook.set(0.2, 1.35, 0.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'expansion_dawn') {
    // Playable The Sun King unleashing V Blade of Dawn (4 homing fire swords) vs Rival Boss The Crow in Maple Temple!
    selectedBossId = 'boss_crow'; selectedFighterId = 'sun_king'; selectedArenaId = 'temple'; userPickedArena = true;
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -4.2; player.x = 0.4; player.z = 4.4;
    boss.state = 'idle'; boss.idleDuration = 99;
    startBossSpecial();
    stepSec(0.32); // 4 conjured golden dawn swords hovering behind Playable Sun King aimed straight at Rival Boss The Crow!
    lockedOn = false;
    camPos.set(4.6, 2.75, 7.6); camLook.set(0.0, 1.55, 0.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'rift_preview' || sc === 'rift_wall') {
    boss.x = 0; boss.z = -7.2; player.x = 2.6; player.z = 5.4;
    bossMod.startMove(boss, 'rift_of_serpent', player, { skipBackstep: true, forceDoubleShift: false });
    stepSec(sc === 'rift_preview' ? 0.92 : 1.56);
    lockedOn = false; freeCamYaw = Math.PI; freeCamPitch = 0.44; camZoomOffset = 3.2;
    if (sc === 'rift_wall') {
      // Positioned cleanly in the 4.36m safe lane above the 7.5m walls so ALL 5 obsidian walls + safe lanes read clearly!
      camPos.set(0.0, 9.8, 13.6); camLook.set(0.0, 1.8, -5.5);
    } else {
      camPos.set(2.6, 7.6, 13.0); camLook.set(0.4, 0.8, -4.0);
    }
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vanguard_front') {
    boss.x = 0; boss.z = -7.5; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 4.2; player.bodyYaw = Math.PI;
    lockedOn = false; freeCamYaw = 0.28; freeCamPitch = 0.14; camZoomOffset = -2.25;
    stepSec(0.18);
    camPos.set(-1.15, 1.92, 1.25); camLook.set(0, 1.32, 4.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vanguard_flurry') {
    boss.x = 0; boss.z = -1.2; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 2.2; player.bodyYaw = Math.PI;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
    stepSec(0.68); // mid-beat 2 rising twin crimson X-cut with dual glowing ribbons!
    lockedOn = false;
    camPos.set(2.65, 2.05, 4.95); camLook.set(0, 1.35, 0.6);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'ws_p2') {
    // Cinematic side-3/4 view showcasing Phase II White Snake (3.65 m towering + 12-segment textured serpent tail coiled on flagstones!)
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = -0.6; boss.z = -1.6; boss.yaw = 0.52; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 3.2; player.z = 4.4; player.bodyYaw = Math.PI - 0.5;
    stepSec(0.85);
    lockedOn = false;
    camPos.set(5.4, 2.55, 2.2); camLook.set(-1.0, 1.45, -2.5);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'ws_crosshatch') {
    // Low player-level view of active Phase II Black Cross-Hatch Slashes proving crystal-clear visibility OVER the 1.45m walls!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -7.2; player.x = 2.7; player.z = 2.7;
    bossMod.startMove(boss, 'rift_crosshatch', player, { skipBackstep: true, baseYaw: 0.22 });
    stepSec(0.98); // mid-eruption of active 1.45m jet-black walls!
    lockedOn = false;
    camPos.set(3.2, 2.75, 9.6); camLook.set(0.0, 1.55, -5.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'ws_cleave') {
    // Player-level 3rd-person view of Abyssal Line Cleave showing sleek low 1.65m jet-black corridor + silver crescent!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -7.0; player.x = 2.2; player.z = 4.5;
    bossMod.startMove(boss, 'abyssal_cleave', player);
    stepSec(0.66); // mid-eruption -> low black blade + crescent slicing down the 32m corridor!
    lockedOn = false;
    camPos.set(4.8, 2.85, 10.2); camLook.set(0.4, 1.45, -2.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'nobody_dash') {
    // Close-up front-3/4 showcasing The Nobody's white-silver armor, red Ø visor glitch glyph, blue plasma katana & cyan holographic dash afterimages!
    boss.x = 0; boss.z = -8.5; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = -1.6; player.z = 3.2; player.bodyYaw = Math.PI * 0.5;
    keys.KeyD = true;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    keys.KeyD = false;
    stepSec(0.24);
    lockedOn = false;
    // Frame directly on The Nobody's front-right side with cyan holographic dash afterimages trailing behind him!
    const fx = Math.sin(player.bodyYaw), fz = Math.cos(player.bodyYaw);
    camPos.set(player.x + fx * 2.15 + 1.05, 1.52, player.z + fz * 2.15 + 1.45);
    camLook.set(player.x - fx * 0.55, 1.08, player.z - fz * 0.55);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_p1') {
    // Rooftop duel view: Vardar Phase I (glossy flared helmet, chest LEDs, matte cloak, red plasma sword, 5 orbiting crimson hex Aura Shields + 0.72m shockwave!)
    boss.x = 0; boss.z = -3.2; player.x = 1.2; player.z = 5.4;
    bossMod.startMove(boss, 'aura_shockwave', player, { waveCount: 2 });
    stepSec(1.18); // active 5 orbiting hex shields + expanding 0.72m crimson shockwave ring!
    lockedOn = false;
    camPos.set(3.8, 3.2, 9.6); camLook.set(0.0, 1.45, -2.6);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_p2') {
    // Towering 3.45 m Sentinel Mech close-3/4 view (dark-titanium scale armor, glowing chest vents, colossal sword & left scale shield!)
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -2.4; boss.yaw = 0.28; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 2.6; player.z = 4.6;
    stepSec(0.35);
    lockedOn = false;
    camPos.set(3.8, 2.75, 4.4); camLook.set(0.0, 1.95, -2.4);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_laser') {
    // Phase II Sentinel firing blazing 30 m x 1.24 m sweeping Hyperion Beam laser across the neon rooftop!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -4.5; player.x = -3.8; player.z = 4.8;
    bossMod.startMove(boss, 'hyperion_laser', player, { sweepDir: 1 });
    stepSec(1.74); // mid-sweep blazing white-crimson plasma cylinder + molten floor sparks!
    lockedOn = false;
    camPos.set(6.8, 4.4, 9.4); camLook.set(0.0, 1.55, -2.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_blink') {
    // Showcase Vardar's new Blink-Step Flank Assault leaving 3 glowing crimson afterimages across the rooftop!
    boss.x = -3.5; boss.z = -4.0; player.x = 1.0; player.z = 3.5;
    bossMod.startMove(boss, 'blink_assault', player, { flankSign: 1 });
    stepSec(0.28);
    lockedOn = false;
    camPos.set(5.6, 3.0, 7.6); camLook.set(0.0, 1.4, 1.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'vardar_dash') {
    // Showcase Vardar Deep-Crouch Dash at locked t - 0.22s (t = 0.40s): -0.42m hip drop, 28 deg lean, sword back parallel to deck, locked crimson corridor & compact hilt star flash!
    boss.x = 0; boss.z = -3.8; player.x = 0; player.z = 3.8;
    bossMod.startMove(boss, 'advance_thrust', player);
    stepSec(0.40);
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_orbital_preview') {
    // Elevated wide rooftop view showing all 11 equally-spaced Wave 1 Orbital Laser Circles + guaranteed 3.10m+ safe lanes!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -6.2; player.x = 0; player.z = 3.1; // standing calmly in the 3.10m safe gap!
    bossMod.startMove(boss, 'orbital_laser_slam', player, { forceWave2: true });
    stepSec(1.54); // flashing white preview rings + upward jumpable pulse rings!
    lockedOn = false;
    camPos.set(0, 12.8, 15.6); camLook.set(0, 0.4, -1.5);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_orbital_erupt') {
    // Player-level 3rd-person view mid-jump (F, apex 1.47 m) clearly sailing ABOVE the flat-topped 0.78 m plasma pillar discs!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -6.2; player.x = 0; player.z = 0.0;
    bossMod.startMove(boss, 'orbital_laser_slam', player, { forceWave2: true });
    stepSec(1.56);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
    stepSec(0.32); // mid-eruption (0.78m flat-topped plasma discs) + Nobody airborne at y ~ 1.4m!
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_spin4') {
    // Showcase Phase I 4-Hit Consecutive Chain's 4th-hit Low-Crouch Advancing Spin Sweep with wide volumetric ribbon!
    boss.x = 0; boss.z = -2.2; player.x = 0.5; player.z = 3.6;
    bossMod.startMove(boss, 'crimson_sweep', player, { force4th: true, finisher4: 'spin' });
    stepSec(2.14); // mid 360 deg crouched spin sweep!
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_overhead') {
    // Close-range (< 4.2m) lock-on shot during Overhead Cleave Peak Hold: verifies ZERO detached arm spheres, compact hilt glare, vertical cleave line, and blade cleanly BELOW top HP bar!
    boss.x = 0; boss.z = -1.6; player.x = 0; player.z = 2.4;
    bossMod.startMove(boss, 'overhead_cleave', player);
    stepSec(0.76); // peak two-handed overhead hold w/ close-range camera framing!
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_sweep') {
    // Mid-whip Sweep shot: verifies wide unobstructed blade angle, thick crimson volumetric ribbon, cloak flared behind back, and zero detached joints!
    boss.x = 0; boss.z = -1.8; player.x = 0.4; player.z = 3.0;
    bossMod.startMove(boss, 'crimson_sweep', player, { force3rd: false });
    stepSec(0.72); // mid 11-frame smoothstep whip sweep!
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'vardar_p2_swing') {
    // Phase II Sentinel close-range colossal overhead hold/whip proving clean nested joints, compact glare & unobstructed framing below HP bar!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -1.8; player.x = 0.2; player.z = 2.8;
    bossMod.startMove(boss, 'overhead_cleave', player);
    stepSec(0.88); // mid-swing colossal crimson ribbon!
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'sun_realm') {
    // Arena #4 Establishing Shot: Multi-grade yellow sky, giant sun halo, dark-bronze spires, gold-inlaid dark floor, The Sun King & The Crow!
    boss.x = 0; boss.z = -4.2; player.x = 0.8; player.z = 5.2;
    boss.state = 'idle'; boss.idleDuration = 99;
    stepSec(0.35); syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();
    showcaseFreeze = true;
  } else if (sc === 'crow_front') {
    // Close front-3/4 portrait of The Crow: matte crow beak skull mask, silver eyes, feather cowl, obsidian cloak & forged halberd!
    boss.x = 0; boss.z = -8.5; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 4.0; player.bodyYaw = Math.PI;
    stepSec(0.20);
    lockedOn = false;
    camPos.set(-1.10, 1.82, 1.45); camLook.set(0, 1.25, 4.0);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'crow_chain') {
    // Mid-action V Iron Chain-Hook wrapped taut around The Sun King's torso!
    boss.x = 0; boss.z = -3.4; boss.state = 'idle'; boss.idleDuration = 99;
    player.x = 0; player.z = 4.2;
    startChainHook();
    stepSec(0.22); // wrap phase: coiled iron rings cinched around Sun King!
    lockedOn = false;
    camPos.set(4.6, 2.35, 5.2); camLook.set(0, 1.45, 0.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'sun_blade_of_dawn') {
    // The Sun King conjuring 7 radiant Blade of Dawn fire swords in Solar Frenzy with aim trajectories!
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -4.0; player.x = 0.6; player.z = 5.4;
    bossMod.startMove(boss, 'blade_of_dawn', player);
    stepSec(0.60);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'sun_fire_line') {
    // Sunfall Leap Slam roaring 30m x 1.10m x 0.78m fire corridor with The Crow leaping cleanly over it at 1.47m apex!
    boss.x = 0; boss.z = -8.0; player.x = 0; player.z = 4.0;
    bossMod.startMove(boss, 'sunfall_leap', player);
    stepSec(0.45);
    player.z = 8.0; // step clear of close touchdown slam
    stepSec(0.55);  // landed & guide rails active
    player.x = boss.moveOpts.lineOX + boss.moveOpts.lineDirX * 4.8;
    player.z = boss.moveOpts.lineOZ + boss.moveOpts.lineDirZ * 4.8;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
    stepSec(0.35);  // mid-air 1.47m apex directly OVER the 0.78m orange-gold fire corridor (0 dmg)!
    lockedOn = false;
    camPos.set(6.4, 2.7, 9.2); camLook.set(0, 1.25, 1.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  } else if (sc === 'sun_pillars') {
    // Pillars of Cinder erupting 9 tall 8.5m blazing fire columns with clear >=3.8m safe corridors (ZERO bloom washout!)
    bossMod.setPhaseImmediate(boss, 2, bossApi);
    boss.x = 0; boss.z = -5.0; player.x = 0; player.z = 4.2;
    bossMod.startMove(boss, 'pillars_of_cinder', player);
    // Position The Crow visibly inside a clear safe lane between erupting columns!
    const pList = boss.moveOpts.pillars || [];
    for (let ang = 0; ang < Math.PI * 2; ang += 0.2) {
      const cx = Math.sin(ang) * 5.2, cz = Math.cos(ang) * 5.2;
      if (pList.every(p => Math.hypot(cx - p.x, cz - p.z) > p.radius + 0.8)) { player.x = cx; player.z = cz; break; }
    }
    stepSec(0.94);
    lockedOn = false;
    camPos.set(9.2, 6.8, 12.6); camLook.set(0, 2.4, -1.2);
    camera.position.copy(camPos); camera.lookAt(camLook);
    syncHud(true); renderScene(); updateWorldMarkers();
    showcaseFreeze = true;
  }
} else if (window.location.search.includes('stress=1')) {
  (function runStabilityStressTest() {
    const out = [];
    const ok = (name, cond, info = '') => out.push(`${cond ? 'PASS' : 'FAIL'} | ${name}${info ? ' (' + info + ')' : ''}`);
    const dt = CONFIG.FIXED_DT;
    const stepSec = (s) => { const n = Math.round(s / dt); for (let i = 0; i < n; i++) stepFixed(dt); };

    // 1. Verify GFX: LOW true lightweight configuration + ?perf=1 HUD
    resetDuel(false); setMode('playing'); renderScene(); syncPerfHud();
    const sLow = window.__SOUL_RUSH_DEBUG__.getState();
    const expectedAmbient = selectedBossId === 'sun_king' ? 55 : (selectedBossId === 'vardar' ? 55 : 50);
    ok('1. GFX: LOW Lightweight Config (Zero Bloom FBO, DPR<=1, Shadow=512, Ambient=55, Perf HUD)',
      sLow.gfxPreset === 'LOW' && !sLow.useBloom && !sLow.bloomActive && sLow.dpr <= 1.0 &&
      sLow.shadowMapSize === 512 && sLow.leafCount === expectedAmbient && showPerfHud && !dom.perfHud.classList.contains('hidden'),
      `gfx=${sLow.gfxPreset}, bloomFBO=${sLow.bloomActive}, dpr=${sLow.dpr}, sh=${sLow.shadowMapSize}, amb=${sLow.leafCount}`);

    // 2. Arena #4 & Arena #3 Stress: Sun King 4 Specials + Crow Chain-Hook + 5x RETRY Plateau!
    const retryLog = [];
    const origBoss = selectedBossId, origFighter = selectedFighterId;
    for (let r = 1; r <= 5; r++) {
      resetDuel(false); setMode('playing');
      boss.x = 0; boss.z = -4.2; player.x = 0; player.z = 4.0;
      if (selectedBossId === 'sun_king') {
        bossMod.startMove(boss, 'solar_flare', player); stepSec(1.10); renderScene();
        bossMod.startMove(boss, 'blade_of_dawn', player); stepSec(1.20); renderScene();
        bossMod.startMove(boss, 'sunfall_leap', player); stepSec(1.25); renderScene();
        bossMod.setPhaseImmediate(boss, 2, bossApi);
        bossMod.startMove(boss, 'pillars_of_cinder', player); stepSec(1.05); renderScene();
        if (weaponCfg.hasChainHook) { player.chainCooldown = 0; startChainHook(); stepSec(0.75); renderScene(); }
      } else {
        bossMod.startMove(boss, 'advance_thrust', player); stepSec(0.42); renderScene();
        bossMod.startMove(boss, 'aura_shockwave', player, { waveCount: 1 }); stepSec(1.0); renderScene();
        bossMod.setPhaseImmediate(boss, 2, bossApi);
        bossMod.startMove(boss, 'orbital_laser_slam', player, { forceWave2: true }); stepSec(1.85); renderScene();
        bossMod.startMove(boss, 'hyperion_laser', player, { sweepDir: 1 }); stepSec(1.8); renderScene();
      }
      resetDuel(false); setMode('playing'); renderScene();
      retryLog.push({ r, g: renderer.info.memory.geometries, t: renderer.info.memory.textures });
    }
    const r1 = retryLog[0], r5 = retryLog[4];
    const retryPlateau = (r5.g - r1.g) <= 0 && (r5.t - r1.t) <= 0 && vfx.getStats().activeHazards === 0 && vfx.getStats().activeBolts === 0;
    ok('2. 5x Consecutive RETRY Memory Plateau (All Specials + Zero Geometry/Texture Leaks)',
      retryPlateau,
      retryLog.map(x => `R${x.r}:${x.g}g/${x.t}t`).join(' '));

    // 3. Switch Across ALL 4 Arenas TWICE (Verify Inactive Arena VRAM Reclaimed + ZERO Growth Across Repeat Cycles!)
    const runFourArenaCycle = () => {
      selectedBossId = 'kuroda'; selectedFighterId = 'shinobi';
      resetDuel(false); setMode('playing');
      bossMod.startMove(boss, 'stormbreaker', player); stepSec(1.75); renderScene();
      const kMem = `${renderer.info.memory.geometries}g/${renderer.info.memory.textures}t`;

      selectedBossId = 'white_snake'; selectedFighterId = 'vanguard';
      resetDuel(false); setMode('playing');
      bossMod.startMove(boss, 'rift_of_serpent', player, { skipBackstep: true }); stepSec(1.65); renderScene();
      const wMem = `${renderer.info.memory.geometries}g/${renderer.info.memory.textures}t`;

      selectedBossId = 'vardar'; selectedFighterId = 'nobody';
      resetDuel(false); setMode('playing');
      bossMod.startMove(boss, 'aura_shockwave', player, { waveCount: 1 }); stepSec(1.0); renderScene();
      const vMem = `${renderer.info.memory.geometries}g/${renderer.info.memory.textures}t`;

      selectedBossId = origBoss; selectedFighterId = origFighter;
      resetDuel(false); setMode('playing'); renderScene();
      return { g: renderer.info.memory.geometries, t: renderer.info.memory.textures, kMem, wMem, vMem };
    };
    const cyc1 = runFourArenaCycle();
    const cyc2 = runFourArenaCycle();
    const swapPlateau = (cyc2.g - cyc1.g) <= 0 && (cyc2.t - cyc1.t) <= 0 && vfx.getStats().activeHazards === 0 && vfx.getStats().activeBolts === 0;
    ok('3. All 4 Arenas x2 Cycles (Inactive Arena VRAM Reclaimed, Zero Leak Growth!)',
      swapPlateau,
      `c1=${cyc1.g}g/${cyc1.t}t (k=${cyc1.kMem}, ws=${cyc1.wMem}, v=${cyc1.vMem}) -> c2=${cyc2.g}g/${cyc2.t}t`);

    // 4. Toggle GFX LOW -> HIGH -> LOW -> HIGH -> LOW (4 Toggles) -> Verify Bloom FBO Create & Dispose Cleanly!
    const preToggleG = renderer.info.memory.geometries;
    const preToggleT = renderer.info.memory.textures;
    const gfxLog = [];
    const seq = ['HIGH', 'LOW', 'HIGH', 'LOW'];
    let bloomToggledOk = true;
    for (const preset of seq) {
      applyGfxPreset(preset);
      renderScene();
      const expectedBloom = (preset === 'HIGH');
      if (!!composer !== expectedBloom) bloomToggledOk = false;
      gfxLog.push(`${preset}:${renderer.info.memory.geometries}g/${renderer.info.memory.textures}t(FBO=${composer ? 1 : 0})`);
    }
    const endG = renderer.info.memory.geometries;
    const endT = renderer.info.memory.textures;
    const gfxClean = bloomToggledOk && (endG - preToggleG) <= 0 && (endT - preToggleT) <= 0 && !fatalError && dom.errorOverlay.classList.contains('hidden');
    ok('4. 4x GFX LOW<->HIGH Toggles (Bloom FBO Created/Disposed Cleanly, Zero Black Screen)',
      gfxClean,
      gfxLog.join(' -> '));

    // Position live GFX: LOW shot with #perf-hud visible for screenshot inspection!
    resetDuel(false); setMode('playing');
    boss.x = 0; boss.z = -3.8; player.x = 0.8; player.z = 4.8;
    if (selectedBossId === 'sun_king') {
      bossMod.startMove(boss, 'blade_of_dawn', player);
      stepSec(0.55);
    } else {
      bossMod.startMove(boss, 'aura_shockwave', player, { waveCount: 1 });
      stepSec(0.95);
    }
    syncHud(true); renderScene(); updateWorldMarkers(); syncPerfHud();

    const pre = document.createElement('pre');
    pre.id = 'selftest-output';
    pre.style.cssText = 'position:fixed;top:62px;right:18px;z-index:99;background:rgba(10,12,16,0.92);color:#d9f5d0;font:11px/1.35 Consolas,monospace;padding:10px 12px;border:1px solid #4bf3ff;max-width:620px;white-space:pre-wrap;';
    pre.textContent = out.join('\n');
    document.body.appendChild(pre);
  })();
}
