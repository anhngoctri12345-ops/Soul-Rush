/* ==========================================================================
   Soul Rush 3D — Continuous Quaternion Slerp Animation & Secondary Spring Rig
   - Eliminates angle snapping via continuous quaternion.slerp() per joint
   - Ties leg stride phase strictly to horizontal ground speed (ZERO ice-skating)
   - Upper-body torso layering twists spine/chest/head smoothly toward target
   - Spring-damped secondary lag for ribbons, ponytail, haori, hakama, ō-sode,
     kusazuri skirt tassets, and obi tassels
   ========================================================================== */
import * as THREE from 'three';

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _quat = new THREE.Quaternion();
const _ikSh = new THREE.Vector3();
const _ikEl = new THREE.Vector3();
const _ikWr = new THREE.Vector3();
const _ikTgt = new THREE.Vector3();
const _ikTo = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikPerp = new THREE.Vector3();
const _ikDir1 = new THREE.Vector3();
const _ikDir2 = new THREE.Vector3();
const _ikLocal = new THREE.Vector3();
const _ikDown = new THREE.Vector3(0, -1, 0);
const _ikParentQ = new THREE.Quaternion();
const _ikInvQ = new THREE.Quaternion();
const _ikSolvedQ = new THREE.Quaternion();
const _ikBasisX = new THREE.Vector3();
const _ikBasisY = new THREE.Vector3();
const _ikBasisZ = new THREE.Vector3();
const _ikMat4 = new THREE.Matrix4();

function setArmQuatAlongNegY(outQuat, localDir, poleLocal) {
  // Construct singularity-free orthonormal basis where -Y aligns with localDir (ZERO setFromUnitVectors flips!)
  _ikBasisY.copy(localDir).multiplyScalar(-1).normalize();
  _ikBasisZ.copy(poleLocal).addScaledVector(_ikBasisY, -poleLocal.dot(_ikBasisY));
  if (_ikBasisZ.lengthSq() < 1e-5) {
    _ikBasisZ.set(0, 0, 1).addScaledVector(_ikBasisY, -_ikBasisY.z);
    if (_ikBasisZ.lengthSq() < 1e-5) _ikBasisZ.set(1, 0, 0).addScaledVector(_ikBasisY, -_ikBasisY.x);
  }
  _ikBasisZ.normalize();
  _ikBasisX.crossVectors(_ikBasisY, _ikBasisZ).normalize();
  _ikBasisZ.crossVectors(_ikBasisX, _ikBasisY).normalize();
  _ikMat4.makeBasis(_ikBasisX, _ikBasisY, _ikBasisZ);
  outQuat.setFromRotationMatrix(_ikMat4);
}

// Zero-allocation, singularity-free analytical 2-Bone IK helper locking left hand solidly onto offHandGrip!
export function attachSecondaryHandToHilt(rig, weight = 0.96) {
  if (!rig || !rig.armL || !rig.armL.upperArm || !rig.armL.elbow || !rig.armL.wrist) return;
  const gripObj = (rig.weaponMount && rig.weaponMount.userData && rig.weaponMount.userData.offHandGrip) || rig.secondaryGripAnchor;
  if (!gripObj) return;

  // Guarantee left arm & hand remain visible at all times
  rig.armL.upperArm.visible = true;
  rig.armL.elbow.visible = true;
  if (rig.armL.forearm) rig.armL.forearm.visible = true;
  if (rig.armL.hand) rig.armL.hand.visible = true;

  rig.root.updateMatrixWorld(true);

  const up = rig.armL.upperArm;
  const el = rig.armL.elbow;
  const wr = rig.armL.wrist;

  up.getWorldPosition(_ikSh);
  el.getWorldPosition(_ikEl);
  wr.getWorldPosition(_ikWr);
  gripObj.getWorldPosition(_ikTgt);

  const L1 = _ikSh.distanceTo(_ikEl);
  const L2 = _ikEl.distanceTo(_ikWr);
  if (L1 < 0.05 || L2 < 0.05) return;

  _ikTo.subVectors(_ikTgt, _ikSh);
  const rawD = _ikTo.length();
  if (rawD < 1e-4) return;
  const minD = Math.abs(L1 - L2) + 0.03;
  const maxD = L1 + L2 - 0.012;
  const d = clamp(rawD, minD, maxD);
  _ikTo.multiplyScalar(1 / rawD);

  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Natural outward-downward-slightly-backward pole for left arm (+X is left side) -> NEVER folds into torso!
  _ikPole.set(0.88, -0.45, -0.32).applyQuaternion(rig.root.quaternion).normalize();
  _ikPerp.copy(_ikPole).addScaledVector(_ikTo, -_ikPole.dot(_ikTo));
  if (_ikPerp.lengthSq() < 1e-5) {
    _ikPerp.set(1, -0.5, 0).applyQuaternion(rig.root.quaternion);
    _ikPerp.addScaledVector(_ikTo, -_ikPerp.dot(_ikTo));
  }
  if (_ikPerp.lengthSq() < 1e-5) return;
  _ikPerp.normalize();

  _ikDir1.copy(_ikTo).multiplyScalar(cosAlpha).addScaledVector(_ikPerp, sinAlpha).normalize();

  up.parent.getWorldQuaternion(_ikParentQ);
  _ikInvQ.copy(_ikParentQ).invert();
  _ikLocal.copy(_ikDir1).applyQuaternion(_ikInvQ).normalize();
  _ikDir2.copy(_ikPerp).applyQuaternion(_ikInvQ).normalize();
  setArmQuatAlongNegY(_ikSolvedQ, _ikLocal, _ikDir2);
  if (Number.isFinite(_ikSolvedQ.x) && Number.isFinite(_ikSolvedQ.w)) {
    if (weight >= 0.99) up.quaternion.copy(_ikSolvedQ);
    else up.quaternion.slerp(_ikSolvedQ, weight);
  }

  up.updateMatrixWorld(true);
  el.getWorldPosition(_ikEl);
  _ikDir2.subVectors(_ikTgt, _ikEl);
  if (_ikDir2.lengthSq() > 1e-6) {
    _ikDir2.normalize();
    el.parent.getWorldQuaternion(_ikParentQ);
    _ikInvQ.copy(_ikParentQ).invert();
    _ikLocal.copy(_ikDir2).applyQuaternion(_ikInvQ).normalize();
    _ikPerp.copy(_ikPole).applyQuaternion(_ikInvQ).normalize();
    setArmQuatAlongNegY(_ikSolvedQ, _ikLocal, _ikPerp);
    if (Number.isFinite(_ikSolvedQ.x) && Number.isFinite(_ikSolvedQ.w)) {
      if (weight >= 0.99) el.quaternion.copy(_ikSolvedQ);
      else el.quaternion.slerp(_ikSolvedQ, weight);
    }
  }
  rig.root.updateMatrixWorld(true);
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function normalizeAngle(a) {
  if (!Number.isFinite(a)) return 0;
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export const Ease = {
  outCubic: (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3),
  inQuart: (t) => { const c = clamp(t, 0, 1); return c * c * c * c; },
  outBack: (t) => {
    const c = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
  }
};

function slerpJoint(obj, rx, ry, rz, alpha) {
  _euler.set(rx, ry, rz, 'XYZ');
  _quat.setFromEuler(_euler);
  if (alpha >= 0.999) {
    obj.quaternion.copy(_quat);
  } else {
    obj.quaternion.slerp(_quat, alpha);
  }
}

export class RigAnimator {
  constructor(rig) {
    this.rig = rig;
    this.stridePhase = 0;
    this.footSign = 1;
    this.prevVx = 0;
    this.prevVz = 0;
    this.springLagFwd = 0;
    this.springLagSide = 0;
    this.sodeBounceR = 0;
    this.sodeBounceL = 0;
    this.prevArmRX = -0.6;
    this.prevArmLX = -0.5;
    this.pelvisY = (rig.type === 'kuroda' || rig.type === 'vardar')
      ? 1.18
      : (rig.type === 'sun_king' ? 1.16 : (rig.type === 'crow' ? 0.94 : (rig.type === 'nobody' ? 0.90 : 0.85)));
    this.wsScale = 2.95 / 2.35;
    this.vardarScale = 2.55 / 2.45;
    this.tailWavePhase = 0;
    this._glitchDummy = new THREE.Object3D();
    this._auraDeploy = 0;
  }

  reset() {
    this.stridePhase = 0;
    this.footSign = 1;
    this.prevVx = 0;
    this.prevVz = 0;
    this.springLagFwd = 0;
    this.springLagSide = 0;
    this.sodeBounceR = 0;
    this.sodeBounceL = 0;
    this.pelvisY = (this.rig.type === 'kuroda' || this.rig.type === 'vardar')
      ? 1.18
      : (this.rig.type === 'sun_king' ? 1.16 : (this.rig.type === 'crow' ? 0.94 : (this.rig.type === 'nobody' ? 0.90 : 0.85)));
    this.wsScale = 2.95 / 2.35;
    this.vardarScale = 2.55 / 2.45;
    this.tailWavePhase = 0;
    this._auraDeploy = 0;
    if (this.rig.type === 'sun_king') {
      if (this.rig.crownFrenzyMat) this.rig.crownFrenzyMat.opacity = 0;
    } else if (this.rig.type === 'white_snake') {
      if (this.rig.rigScaleGroup && !this.rig.isPlayableBoss) this.rig.rigScaleGroup.scale.setScalar(this.wsScale);
      if (this.rig.legsGroup) this.rig.legsGroup.visible = true;
      if (this.rig.serpentTailGroup) this.rig.serpentTailGroup.visible = false;
      if (this.rig.matEye) this.rig.matEye.opacity = 0.0;
    } else if (this.rig.type === 'vardar') {
      if (this.rig.rigScaleGroup && !this.rig.isPlayableBoss) this.rig.rigScaleGroup.scale.setScalar(this.vardarScale);
      if (this.rig.p1Parts) for (const o of this.rig.p1Parts) o.visible = true;
      if (this.rig.p2Parts) for (const o of this.rig.p2Parts) o.visible = false;
      if (this.rig.auraShieldsGroup) this.rig.auraShieldsGroup.visible = false;
      if (this.rig.bladeTip) this.rig.bladeTip.position.y = 2.14;
      if (this.rig.matVent) this.rig.matVent.color.setRGB(1.45, 1.85, 2.25);
      if (this.rig.matSentinelEye) this.rig.matSentinelEye.color.setRGB(2.4, 1.9, 1.2);
    }
  }

  // Update spring inertia from velocity + sudden acceleration/deceleration + courtyard wind
  updateSprings(vx, vz, yaw, windX, windZ, dt) {
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const localFwd = vx * sinY + vz * cosY;
    const localRight = vx * cosY - vz * sinY;
    const windFwd = windX * sinY + windZ * cosY;
    const windRight = windX * cosY - windZ * sinY;

    const targetFwd = clamp((localFwd - windFwd * 0.45) * 0.16, -1.1, 1.35);
    const targetSide = clamp((localRight - windRight * 0.45) * 0.16, -0.95, 0.95);
    const k = 1 - Math.exp(-9.5 * dt);
    this.springLagFwd += (targetFwd - this.springLagFwd) * k;
    this.springLagSide += (targetSide - this.springLagSide) * k;
    this.prevVx = vx;
    this.prevVz = vz;
  }

  /* ========================================================================
     1. Wandering Ronin Continuous Quaternion Pose & Layered Stride Driver
     ======================================================================== */
  updateRonin(p, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(p.x, p.y || 0, p.z);
    rig.root.rotation.y = p.bodyYaw;

    // Pinned grounded floor drop-shadow disc directly beneath Ronin for crisp height perception
    if (rig.dropShadow) {
      const h = p.y || 0;
      rig.dropShadow.position.set(p.x, 0.022, p.z);
      const sc = clamp(1.0 - h * 0.16, 0.58, 1.0);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.68 - h * 0.14, 0.34, 0.68);
    }

    // Hit flash / Guard Break / Posture Break emissive pulse
    const flashHex = (p.state === 'guard_break' || (p.state === 'posture_break' && p.stateTimer < 0.25))
      ? 0x8a2216
      : (p.hitFlash > 0 ? 0x6b1d24 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const speed = Math.hypot(p.vx, p.vz);
    this.updateSprings(p.vx, p.vz, p.bodyYaw, windX, windZ, dt || 0.016);

    // Velocity-locked stride phase (grounded ONLY — ZERO ice-skating!)
    let footPlant = false;
    const grounded = p.grounded !== false;
    const canStride = grounded && (p.state === 'idle' || p.state === 'run' || p.state === 'guard' || p.state === 'heal');
    if (canStride && speed > 0.18 && dt > 0) {
      const sinY = Math.sin(p.bodyYaw);
      const cosY = Math.cos(p.bodyYaw);
      const fwdDot = p.vx * sinY + p.vz * cosY;
      const dirSign = fwdDot < -0.35 ? -1 : 1; // clean backpedal cycle when retreating
      this.stridePhase += speed * dt * 2.45 * dirSign;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    // Upper-body aim layering: spine/chest/head twist smoothly toward lock-on target!
    const aimDelta = clamp(normalizeAngle(p.aimYaw - p.bodyYaw), -0.90, 0.90);
    const breathe = Math.sin(time * 2.9) * 0.014;

    // Deepened agile Shadow Shinobi guard crouch (tucked chin under palm-leaf brim!)
    let targetPelvisY = 0.85 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.12, spineRy = aimDelta * 0.35, spineRz = 0;
    let chestRx = 0.08, chestRy = -0.20 + aimDelta * 0.40, chestRz = 0;
    let neckRx = 0.02, neckRy = aimDelta * 0.25;
    let headRx = 0.10, headRy = 0.10;

    let clavRZ = 0, rShX = -0.56, rShY = 0.10, rShZ = -0.16, rElX = -0.74, rWrX = 0;
    let clavLZ = 0, lShX = -0.48, lShY = -0.28, lShZ = 0.22, lElX = -0.84, lWrX = 0;
    let wPitch = -0.92, wYaw = 0, wRoll = 0.10;

    let rThighX = -0.22, rKneeX = 0.36, rAnkleX = -0.14;
    let lThighX = 0.18, lKneeX = 0.32, lAnkleX = -0.12;

    let blendSpeed = 12.5;
    let emitTrail = false;
    let trailColor = 0xeaf4ff;
    let glintOpacity = 0;
    let glintColor = [2.2, 1.65, 0.65];

    rig.gourdMesh.visible = false;

    const st = p.state;
    const t = p.stateTimer;

    // Grounded stride kinematics (thigh -> knee lift -> ankle toe-off/heel-plant + Shift+WASD full sprint lean!)
    if (canStride && speed > 0.18) {
      const isSprint = !!p.sprinting && speed > 6.6;
      const amp = clamp(speed / 6.3, 0.18, isSprint ? 1.32 : 1.04);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = (isSprint ? 0.81 : 0.86) + Math.abs(c) * 0.052 * amp;
      spineRx = (isSprint ? 0.28 : 0.12) + 0.10 * amp;
      pelvisRy = s * 0.15 * amp;

      // Subtle corner-banking roll into strafe/turn velocity
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const localRight = p.vx * cosY - p.vz * sinY;
      pelvisRz = clamp(-localRight * 0.022, -0.14, 0.14);
      chestRz = clamp(-localRight * 0.026, -0.15, 0.15);

      rThighX = -s * 0.72 * amp;
      rKneeX = Math.max(0.10, c * 0.82 * amp + 0.24);
      rAnkleX = clamp(s * 0.28 * amp - rKneeX * 0.28, -0.45, 0.35);

      lThighX = s * 0.72 * amp;
      lKneeX = Math.max(0.10, -c * 0.82 * amp + 0.24);
      lAnkleX = clamp(-s * 0.28 * amp - lKneeX * 0.28, -0.45, 0.35);

      // Agile shinobi sprint sweeps katana sleekly back-low & pumps off-arm dynamically!
      if (st === 'run') {
        if (isSprint) {
          lShX = -0.35 - s * 0.62 * amp; lElX = -1.10;
          rShX = 0.28 + s * 0.18; rShZ = -0.28; rElX = -0.42; wPitch = -0.58;
        } else {
          lShX = -0.38 - s * 0.42 * amp;
          rShX = -0.52 + s * 0.18 * amp;
        }
      }
    }

    // Airborne jump pose (tucked knees on ascent, reaching down on descent) & takeoff/landing squash
    if (!grounded && st !== 'attack' && st !== 'dead' && st !== 'hurt' && st !== 'guard_break') {
      blendSpeed = 16.0;
      const vy = p.vy || 0;
      if (vy > 0.5) {
        // Explosive upward drive with tucked knees and rising off-arm
        targetPelvisY = 0.94;
        spineRx = 0.18;
        rThighX = -0.82; rKneeX = 1.25; rAnkleX = 0.25;
        lThighX = -0.38; lKneeX = 0.78; lAnkleX = 0.20;
        lShX = -2.15; lShZ = 0.36; lElX = -0.45;
        rShX = -0.68; rShZ = -0.32; rElX = -0.62;
      } else {
        // Controlled descent preparing two-knee landing absorb
        targetPelvisY = 0.86;
        spineRx = 0.22;
        rThighX = -0.42; rKneeX = 0.62; rAnkleX = -0.15;
        lThighX = 0.14; lKneeX = 0.44; lAnkleX = -0.10;
        lShX = -1.25; lShZ = 0.52; lElX = -0.35;
        rShX = -0.78; rShZ = -0.38; rElX = -0.55;
      }
    } else if (grounded && (p.takeoffSquashTimer > 0 || p.landAbsorbTimer > 0) && st !== 'attack' && st !== 'roll') {
      // Crisp 0.06s takeoff crouch squash / 0.08s two-knee landing absorb
      blendSpeed = 28.0;
      targetPelvisY = 0.74;
      spineRx = 0.30;
      rThighX = -0.58; rKneeX = 0.95; rAnkleX = -0.22;
      lThighX = -0.48; lKneeX = 0.88; lAnkleX = -0.22;
    }

    if (st === 'posture_break') {
      // Sekiro Player Posture Break (1.25s vulnerable kneeling stagger!)
      blendSpeed = 16.0;
      const pb = clamp(t / 1.25, 0, 1);
      const k = Ease.outCubic(clamp(t / 0.18, 0, 1)) * (1 - clamp((pb - 0.84) / 0.16, 0, 1));
      targetPelvisY = lerp(0.90, 0.56, k);
      spineRx = lerp(0.06, 0.44, k);
      headRx = 0.36 * k;
      rThighX = lerp(-0.14, -1.05, k); rKneeX = lerp(0.22, 1.68, k);
      lThighX = lerp(0.14, 0.46, k); lKneeX = lerp(0.20, 1.22, k);
      rShX = -0.58; rShZ = -0.78 * k; rElX = -0.35; wPitch = lerp(-0.92, 0.45, k);
      lShX = -0.55; lShZ = 0.78 * k; lElX = -0.35;
      glintColor = [3.2, 0.62, 0.25];
      glintOpacity = clamp(1 - t / 0.24, 0, 1);
    } else if (st === 'guard_break') {
      // Shattered Guard Break stagger recoil — arms flung open!
      blendSpeed = 24.0;
      const gb = clamp(t / 0.55, 0, 1);
      targetPelvisY = lerp(0.80, 0.88, gb);
      spineRx = lerp(-0.42, 0.06, gb);
      chestRy = lerp(0.55, 0, gb);
      rShX = -0.75; rShZ = lerp(-1.25, -0.25, gb); rElX = -0.25;
      lShX = -0.75; lShZ = lerp(1.25, 0.25, gb); lElX = -0.25;
      glintColor = [3.0, 0.65, 0.35];
      glintOpacity = clamp(1 - t / 0.22, 0, 1);
    } else if (st === 'parry_whiff') {
      // Missed-parry recovery vulnerability (0.38s open off-balance stance)
      blendSpeed = 16.0;
      const wf = clamp(t / 0.38, 0, 1);
      targetPelvisY = 0.86;
      spineRx = lerp(0.16, 0.06, wf);
      chestRy = lerp(-0.34, -0.18, wf);
      rShX = -0.82; rShZ = lerp(-0.56, -0.20, wf); rElX = -0.50;
      lShX = -0.72; lShZ = 0.36; lElX = -0.62;
      wPitch = -0.58; wRoll = 0.45;
    } else if (st === 'guard' || st === 'deflect_success') {
      blendSpeed = 24.0;
      targetPelvisY = 0.84;
      spineRx = 0.12;
      chestRy = -0.06 + aimDelta * 0.45;
      clavRZ = 0.08;
      rShX = -1.12; rShY = 0.26; rShZ = -0.14; rElX = -0.84;
      lShX = -1.04; lShY = -0.44; lShZ = 0.22; lElX = -0.88;
      wPitch = -0.44; wRoll = 0.86;
      if (st === 'deflect_success') {
        // Crisp bright yellow-white flash on Perfect Deflect!
        chestRy = 0.28;
        rShZ = -0.32;
        glintColor = [2.9, 2.75, 1.95];
        glintOpacity = clamp(1 - t / 0.18, 0, 1);
      } else if (p.guardRecoil > 0) {
        // Dull orange-red flash on Sloppy Guard / Late Block!
        chestRy = 0.16;
        glintColor = [2.5, 0.72, 0.26];
        glintOpacity = clamp(p.guardRecoil / 0.15, 0, 1);
      } else if (p.guardTimer <= (p.activeDeflectWindow || 0.15)) {
        // Subtle active deflect glint that darkens/dims visibly when anti-spam penalty shrinks window!
        const taps = p.parryTapCount || 1;
        if (taps <= 1) { glintColor = [2.1, 2.15, 2.35]; glintOpacity = 0.55; }
        else if (taps === 2) { glintColor = [1.35, 1.05, 0.52]; glintOpacity = 0.34; }
        else { glintColor = [0.70, 0.48, 0.42]; glintOpacity = 0.20; }
      }
    } else if (st === 'heal') {
      blendSpeed = 12.0;
      rig.gourdMesh.visible = true;
      targetPelvisY = 0.86;
      spineRx = -0.05;
      headRx = -0.16;
      lShX = -1.68; lShY = -0.28; lElX = -1.18;
      rShX = -0.24; rShZ = -0.22; rElX = -0.35; wPitch = -0.36;
    } else if (st === 'hurt') {
      blendSpeed = 22.0;
      const hf = clamp(t / 0.25, 0, 1);
      spineRx = lerp(-0.32, 0.05, hf);
      chestRy = 0.38 * (1 - hf);
      rShX = -0.35; rShZ = -0.48;
    } else if (st === 'dead') {
      blendSpeed = 8.0;
      const df = Ease.outCubic(clamp(t / 0.78, 0, 1));
      targetPelvisY = lerp(0.90, 0.18, df);
      pelvisRx = lerp(0, -1.46, df);
      rKneeX = 0.6; lKneeX = 0.45;
    } else if (st === 'deathblow') {
      blendSpeed = 26.0;
      trailColor = 0xff4550;
      if (t < 0.28) {
        const u = Ease.outCubic(t / 0.28);
        targetPelvisY = lerp(0.86, 0.75, u);
        spineRx = lerp(0.1, 0.26, u);
        chestRy = lerp(-0.3, -0.78, u);
        rShX = -1.05; rElX = -1.22; wPitch = 0.68;
        rThighX = -0.52; rKneeX = 0.72; lThighX = 0.48;
      } else if (t < 0.56) {
        const u = Ease.inQuart(clamp((t - 0.28) / 0.14, 0, 1));
        targetPelvisY = 0.76;
        spineRx = 0.30;
        chestRy = lerp(-0.78, 0.38, u);
        rShX = -1.52; rElX = -0.06; wPitch = 0.0;
        rThighX = -0.64; rKneeX = 0.78; lThighX = 0.58;
        emitTrail = t < 0.46;
      } else {
        const u = Ease.outCubic(clamp((t - 0.56) / 0.22, 0, 1));
        targetPelvisY = lerp(0.76, 0.90, u);
        spineRx = lerp(0.30, -0.06, u);
        chestRy = lerp(0.38, -0.68, u);
        rShX = lerp(-1.52, -2.15, u); rShZ = -0.48; rElX = -0.22; wPitch = -0.35;
        emitTrail = t >= 0.62 && t <= 0.84;
      }
    } else if (st === 'q_special' && p.qSpecial) {
      blendSpeed = 28.0;
      const qt = p.qSpecial.timer;
      if (qt < 0.12) {
        targetPelvisY = 0.72; spineRx = 0.36; chestRy = -0.68; rShX = -1.28; rShZ = -0.88; wRoll = -1.16;
      } else if (qt < 0.28) {
        chestRy = 0.72; rShX = -1.44; rShZ = 0.78; rElX = -0.10; wRoll = 1.12; emitTrail = true; trailColor = 0xeaf6ff;
      } else if (qt < 0.44) {
        chestRy = -0.78; rShX = -1.40; rShZ = -0.88; rElX = -0.10; wRoll = -1.18; emitTrail = true; trailColor = 0xd8e8ff;
      } else if (qt < 0.64) {
        targetPelvisY = 0.94; spineRx = -0.06; chestRy = 0.84; rShX = -2.42; rShZ = 0.62; rElX = -0.10; wPitch = -0.24; emitTrail = true; trailColor = 0xffffff;
      } else {
        blendSpeed = 12.0; targetPelvisY = 0.86;
      }
    } else if (st === 'attack' && p.move) {
      blendSpeed = 28.0;
      const mv = p.move;
      const sEnd = mv.startup;
      const aEnd = sEnd + mv.active;
      const rEnd = aEnd + mv.recovery;
      trailColor = mv.trailColor;

      if (mv.id === 'slash1') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.80, u);
          pelvisRy = lerp(0, -0.28, u);
          spineRy = lerp(0, -0.36, u);
          chestRy = lerp(-0.18, -0.55, u);
          clavRZ = -0.14 * u;
          rShX = lerp(-0.52, -1.26, u); rShZ = lerp(-0.16, -0.84, u); rElX = -0.52;
          wPitch = 0.18; wRoll = -1.12;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.79;
          pelvisRy = lerp(-0.28, 0.32, u);
          spineRy = lerp(-0.36, 0.34, u);
          chestRy = lerp(-0.55, 0.48, u);
          spineRx = 0.22;
          rShX = -1.40; rShZ = lerp(-0.84, 0.65, u); rElX = -0.14; rWrX = -0.12;
          wPitch = -0.04; wRoll = lerp(-1.12, 1.06, u);
          rThighX = -0.44; rKneeX = 0.56; lThighX = 0.38; lKneeX = 0.36;
          emitTrail = true;
        } else {
          blendSpeed = 12.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.79, 0.90, u);
          chestRy = lerp(0.48, -0.18, u);
          rShX = lerp(-1.40, -0.52, u); rShZ = lerp(0.65, -0.16, u); rElX = lerp(-0.14, -0.68, u);
          wPitch = lerp(-0.04, -0.92, u); wRoll = lerp(1.06, 0.10, u);
        }
      } else if (mv.id === 'slash2') {
        if (mv.verticalChop) {
          // White Snake Hit 2: Crisp Vertical Overhead Scythe Chop!
          if (t < sEnd) {
            const u = Ease.outCubic(t / Math.max(0.04, sEnd));
            targetPelvisY = lerp(basePelvisY, basePelvisY - 0.08, u); spineRx = -0.20 * u; chestRy = 0;
            rShX = lerp(-0.58, -2.78, u); rShZ = -0.12; rElX = -0.26; wPitch = -0.28; wRoll = 0;
          } else if (t < aEnd) {
            const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
            targetPelvisY = lerp(basePelvisY - 0.08, basePelvisY - 0.22, u); spineRx = lerp(-0.20, 0.48, u);
            rShX = lerp(-2.78, -0.44, u); rElX = -0.08; wPitch = lerp(-0.28, 0.48, u); wRoll = 0;
            emitTrail = true;
          } else {
            blendSpeed = 11.0;
            const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
            rShX = lerp(-0.44, -0.58, u); spineRx = lerp(0.48, 0.08, u);
          }
        } else if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = 0.80;
          pelvisRy = 0.24 * u;
          spineRy = 0.34 * u;
          chestRy = 0.52 * u;
          rShX = -1.18; rShZ = lerp(0.2, 0.74, u); rElX = -0.50;
          wPitch = 0.12; wRoll = 1.15;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.81;
          pelvisRy = lerp(0.24, -0.30, u);
          spineRy = lerp(0.34, -0.36, u);
          chestRy = lerp(0.52, -0.50, u);
          spineRx = 0.20;
          rShX = -1.36; rShZ = lerp(0.74, -0.88, u); rElX = -0.12;
          wPitch = -0.05; wRoll = lerp(1.15, -1.14, u);
          rThighX = -0.38; rKneeX = 0.50; lThighX = 0.36;
          emitTrail = true;
        } else {
          blendSpeed = 12.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.81, 0.90, u);
          chestRy = lerp(-0.50, -0.18, u);
          rShX = lerp(-1.36, -0.52, u); rShZ = lerp(-0.88, -0.16, u); rElX = lerp(-0.12, -0.68, u);
          wPitch = lerp(-0.05, -0.92, u); wRoll = lerp(-1.14, 0.10, u);
        }
      } else if (mv.id === 'slash3') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.84, 0.74, u);
          spineRx = 0.28;
          chestRy = lerp(-0.3, -0.78, u);
          rShX = -0.34; rShZ = -0.60; rElX = -0.45; wPitch = -0.15;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = lerp(0.74, 0.94, u);
          spineRx = lerp(0.28, -0.06, u);
          chestRy = lerp(-0.78, 0.65, u);
          rShX = lerp(-0.34, -2.40, u); rShZ = lerp(-0.60, 0.48, u); rElX = -0.14;
          wPitch = -0.24;
          emitTrail = true;
        } else {
          blendSpeed = 11.5;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.94, 0.90, u);
          chestRy = lerp(0.65, -0.18, u);
          rShX = lerp(-2.40, -0.52, u); rShZ = lerp(0.48, -0.16, u); rElX = lerp(-0.14, -0.68, u);
          wPitch = lerp(-0.24, -0.92, u);
        }
      } else if (mv.id === 'thrust') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.75, u);
          spineRx = lerp(0.08, 0.28, u);
          chestRy = lerp(-0.18, -0.72, u);
          rShX = -0.42; rElX = -1.26; wPitch = 0.12;
          rThighX = -0.44; rKneeX = 0.62; lThighX = 0.46; lKneeX = 0.35;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.73;
          spineRx = 0.38;
          chestRy = lerp(-0.72, 0.24, u);
          rShX = lerp(-0.42, -1.52, u); rElX = lerp(-1.26, -0.05, u); wPitch = 0.0;
          rThighX = -0.66; rKneeX = 0.76; lThighX = 0.60; lKneeX = 0.22;
          emitTrail = true;
        } else {
          blendSpeed = 12.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.73, 0.90, u);
          spineRx = lerp(0.38, 0.06, u);
          chestRy = lerp(0.24, -0.18, u);
          rShX = lerp(-1.52, -0.52, u); rElX = lerp(-0.05, -0.68, u); wPitch = lerp(0.0, -0.92, u);
        }
      } else if (mv.id === 'heavy') {
        // Ichimonji two-handed planted overhead cleave + amber HDR hilt glint!
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.74, u);
          spineRx = lerp(0.06, -0.14, u);
          chestRx = lerp(0.04, -0.10, u);
          clavRZ = 0.16 * u; clavLZ = -0.16 * u;
          rShX = lerp(-0.52, -2.76, u); rShZ = 0.16; rElX = -0.45;
          lShX = lerp(-0.44, -2.68, u); lShZ = -0.18; lElX = -0.52;
          wPitch = lerp(-0.92, -0.46, u);
          rThighX = -0.45; rKneeX = 0.66; lThighX = 0.34; lKneeX = 0.52;
          if (u > 0.30) {
            glintColor = [2.6, 1.85, 0.55];
            glintOpacity = 0.8 + Math.sin(time * 34) * 0.2;
          }
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = lerp(0.74, 0.66, u);
          spineRx = lerp(-0.14, 0.44, u);
          chestRx = lerp(-0.10, 0.22, u);
          rShX = lerp(-2.76, -0.54, u); rElX = -0.08;
          lShX = lerp(-2.68, -0.60, u); lElX = -0.16;
          wPitch = -0.42;
          rThighX = -0.64; rKneeX = 0.84; lThighX = 0.48; lKneeX = 0.54;
          emitTrail = true;
        } else {
          blendSpeed = 10.5;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.66, 0.90, u);
          spineRx = lerp(0.44, 0.06, u);
          rShX = lerp(-0.54, -0.52, u); rElX = lerp(-0.08, -0.68, u);
          lShX = lerp(-0.60, -0.44, u); lElX = lerp(-0.16, -0.78, u);
          wPitch = lerp(-0.42, -0.92, u);
        }
      } else if (mv.id === 'air_slash') {
        // Mid-air diagonal spinning downward cut (28 dmg, silver curved ribbon!)
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          spineRx = 0.16; chestRy = lerp(-0.2, -0.95, u);
          rShX = -2.25; rShZ = -0.65; rElX = -0.35; wPitch = -0.25;
          rThighX = -0.75; rKneeX = 1.15; lThighX = -0.32; lKneeX = 0.72;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          spineRx = 0.32;
          chestRy = lerp(-0.95, 0.92, u);
          rShX = lerp(-2.25, -0.55, u); rShZ = lerp(-0.65, 0.75, u); rElX = -0.12;
          wPitch = -0.15; wRoll = lerp(-0.8, 0.9, u);
          rThighX = -0.55; rKneeX = 0.85; lThighX = 0.12; lKneeX = 0.52;
          emitTrail = true;
        } else {
          blendSpeed = 14.0;
          chestRy = 0.25; rShX = -0.65; rElX = -0.55;
        }
      } else if (mv.id === 'plunge_heavy') {
        // Elden Ring Plunging Heavy Slam: raised overhead dive -> violent grounded cleave!
        if (!p.plungeLanded) {
          blendSpeed = 24.0;
          spineRx = -0.14;
          rShX = -2.85; rShZ = 0.14; rElX = -0.38;
          lShX = -2.75; lShZ = -0.16; lElX = -0.44;
          wPitch = -0.42;
          rThighX = -0.78; rKneeX = 1.18; lThighX = -0.30; lKneeX = 0.75;
          glintColor = [2.6, 1.85, 0.55];
          glintOpacity = 0.85;
          emitTrail = true;
        } else {
          const lt = p.plungeLandTimer || 0;
          const slamEnd = 0.16;
          if (lt < slamEnd) {
            const u = Ease.inQuart(lt / slamEnd);
            targetPelvisY = lerp(0.76, 0.62, u);
            spineRx = lerp(-0.10, 0.52, u);
            rShX = lerp(-2.85, -0.50, u); rElX = -0.08;
            lShX = lerp(-2.75, -0.56, u); lElX = -0.14;
            wPitch = -0.44;
            rThighX = -0.68; rKneeX = 0.92; lThighX = 0.45; lKneeX = 0.56;
            emitTrail = true;
          } else {
            blendSpeed = 11.0;
            const u = Ease.outCubic(clamp((lt - slamEnd) / 0.38, 0, 1));
            targetPelvisY = lerp(0.62, 0.90, u);
            spineRx = lerp(0.52, 0.06, u);
            rShX = lerp(-0.50, -0.52, u); lShX = lerp(-0.56, -0.44, u);
            wPitch = lerp(-0.44, -0.92, u);
          }
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));

    // Smooth vertical pelvis height
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    // Special continuous 360° somersault rotation for Dodge Roll (no quaternion flip!)
    if (st === 'roll') {
      const rf = clamp(t / 0.46, 0, 1);
      rig.pelvis.position.y = 0.48 + Math.sin(rf * Math.PI) * 0.16;
      rig.pelvis.rotation.set(rf * Math.PI * 2, 0, 0);
      slerpJoint(rig.spine, 0.45, 0, 0, 0.45);
      slerpJoint(rig.chest, 0.25, 0, 0, 0.45);
      slerpJoint(rig.legR.thigh, -0.95, 0, 0, 0.45);
      slerpJoint(rig.legR.knee, 1.55, 0, 0, 0.45);
      slerpJoint(rig.legL.thigh, -0.78, 0, 0, 0.45);
      slerpJoint(rig.legL.knee, 1.45, 0, 0, 0.45);
      slerpJoint(rig.armR.upperArm, -0.92, 0, -0.25, 0.45);
      slerpJoint(rig.armR.elbow, -1.15, 0, 0, 0.45);
      slerpJoint(rig.armL.upperArm, -0.92, 0, 0.25, 0.45);
      slerpJoint(rig.armL.elbow, -1.15, 0, 0, 0.45);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
      slerpJoint(rig.spine, spineRx, spineRy, spineRz, alpha);
      slerpJoint(rig.chest, chestRx, chestRy, chestRz, alpha);
      slerpJoint(rig.neck, neckRx, neckRy, 0, alpha);
      slerpJoint(rig.head, headRx, headRy, 0, alpha);

      slerpJoint(rig.armR.clavicle, 0, 0, clavRZ, alpha);
      slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
      slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
      slerpJoint(rig.armR.wrist, rWrX, 0, 0, alpha);

      slerpJoint(rig.armL.clavicle, 0, 0, clavLZ, alpha);
      slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
      slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
      slerpJoint(rig.armL.wrist, lWrX, 0, 0, alpha);

      slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitch, -wYaw, -wRoll, alpha);

      slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
      slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
      slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);

      slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
      slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
      slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);
    }

    // Secondary Spring Motion: 2 neck scarf tails, 2 obi sash tails, chin cord, hat micro-lag & tattsuke-bakama pleats!
    const lagF = this.springLagFwd;
    const lagS = this.springLagSide;
    const vy = grounded ? 0 : (p.vy || 0);
    const verticalBillow = clamp(-vy * 0.11, -0.44, 1.05);

    // Subtle damped conical-hat micro-lag on rolls, jumps & heavy attacks (clamped tightly: ZERO shoulder/scabbard clip!)
    if (rig.hatPivot) {
      let hatPitch = clamp(-lagF * 0.08 + verticalBillow * 0.09, -0.13, 0.13);
      if (st === 'roll') hatPitch = 0.11;
      else if (st === 'attack' && p.move && (p.move.id === 'heavy' || p.move.id === 'plunge_heavy')) hatPitch = -0.09;
      const hatRoll = clamp(-lagS * 0.08, -0.10, 0.10);
      const hk = Math.min(1, (dt || 0.016) * 14);
      rig.hatPivot.rotation.x += (hatPitch - rig.hatPivot.rotation.x) * hk;
      rig.hatPivot.rotation.z += (hatRoll - rig.hatPivot.rotation.z) * hk;
    }

    // 2 flowing rear neck scarf tails emerging cleanly below the palm-leaf hat rim
    if (rig.scarfTails) {
      for (const stail of rig.scarfTails) {
        for (let s = 0; s < stail.chain.length; s++) {
          const seg = stail.chain[s];
          const tgtX = (s === 0 ? 0.24 : 0.08) + clamp(lagF * (0.48 + s * 0.16), -0.22, 0.85) + verticalBillow * (0.38 + s * 0.14) + Math.sin(time * 8.6 + s * 1.1 + stail.side) * (0.09 + s * 0.04);
          const tgtZ = (s === 0 ? stail.side * 0.14 : 0) - clamp(lagS * (0.28 + s * 0.12), -0.45, 0.45) + Math.cos(time * 6.8 + s + stail.side) * 0.07;
          seg.rotation.x += (clamp(tgtX, -0.25, 1.35) - seg.rotation.x) * Math.min(1, (dt || 0.016) * 15);
          seg.rotation.z += (tgtZ - seg.rotation.z) * Math.min(1, (dt || 0.016) * 14);
        }
      }
    }

    // 2 flowing black waist obi sash tails whipping behind runs, slashes, jumps & rolls
    if (rig.obiTails) {
      for (const otail of rig.obiTails) {
        for (let s = 0; s < otail.chain.length; s++) {
          const seg = otail.chain[s];
          const tgtX = (s === 0 ? 0.16 : 0.06) + clamp(lagF * (0.42 + s * 0.15), -0.18, 0.78) + verticalBillow * (0.44 + s * 0.15) + Math.sin(time * 7.2 + s * 1.0 + otail.side * 1.4) * (0.07 + s * 0.04);
          const tgtZ = (s === 0 ? otail.side * 0.12 : 0) - clamp(lagS * (0.26 + s * 0.10), -0.42, 0.42) + Math.cos(time * 5.8 + s + otail.side) * 0.06;
          seg.rotation.x += (clamp(tgtX, -0.22, 1.32) - seg.rotation.x) * Math.min(1, (dt || 0.016) * 14);
          seg.rotation.z += (tgtZ - seg.rotation.z) * Math.min(1, (dt || 0.016) * 13);
        }
      }
    }

    if (rig.chinCordTail) {
      rig.chinCordTail.rotation.x = 0.10 + clamp(lagF * 0.35 + verticalBillow * 0.35, -0.2, 0.85) + Math.sin(time * 9.0) * 0.06;
      rig.chinCordTail.rotation.z = -clamp(lagS * 0.25, -0.35, 0.35);
    }

    if (rig.haoriFlaps) {
      for (let i = 0; i < rig.haoriFlaps.length; i++) {
        const flare = clamp(speed * 0.06 + (st === 'roll' ? 0.35 : 0.06) + Math.max(0, verticalBillow * 0.30), 0.04, 0.62);
        rig.haoriFlaps[i].rotation.x = -flare - Math.sin(time * 5.0 + i) * 0.035;
      }
    }
    if (rig.hakamaPanels) {
      for (let i = 0; i < rig.hakamaPanels.length; i++) {
        rig.hakamaPanels[i].rotation.x = -0.06 - clamp(speed * 0.042, 0, 0.22);
      }
    }

    // HDR glint sprite
    rig.glintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
    rig.glintMat.opacity = glintOpacity;

    rig.root.updateMatrixWorld(true);
    return { emitTrail, trailColor, footPlant };
  }

  /* ========================================================================
     2. Kuroda Continuous Quaternion Pose, Hinged Ō-Sode & Kusazuri Physics
     ======================================================================== */
  updateKuroda(b, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(b.x, b.y || 0, b.z);
    rig.root.rotation.y = b.yaw;

    // Grounded tracking shadow disc pinned directly on stone floor beneath airborne Kuroda
    if (rig.dropShadow) {
      const h = b.y || 0;
      rig.dropShadow.position.set(b.x, 0.022, b.z);
      const sc = clamp(1.0 - h * 0.08, 0.55, 1.12);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.74 - h * 0.08, 0.36, 0.74);
    }

    const flashHex = b.hitFlash > 0 ? 0x56322d : 0x000000;
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    // HDR glowing eye slits (Phase III Eclipse blazes deep crimson-gold!)
    if (b.telegraphType === 'aoe' || b.telegraphType === 'perilous') rig.matEye.color.setRGB(3.2, 0.35, 0.38);
    else if (b.phase === 3) rig.matEye.color.setRGB(3.0, 1.35, 0.52);
    else if (b.phase === 2 || b.telegraphType === 'lightning') rig.matEye.color.setRGB(2.6, 2.15, 0.85);
    else if (b.telegraphType === 'normal') rig.matEye.color.setRGB(1.4, 1.5, 1.7);
    else rig.matEye.color.setRGB(0.85, 0.95, 1.1);

    rig.setSheathed(b.swordSheathed);

    const speed = Math.hypot(b.vx, b.vz);
    this.updateSprings(b.vx, b.vz, b.yaw, windX, windZ, dt || 0.016);

    let footPlant = false;
    if ((b.state === 'idle' || b.state === 'intro') && speed > 0.20 && dt > 0) {
      this.stridePhase += speed * dt * 2.15;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const breathe = Math.sin(time * 2.3) * 0.020;
    let targetPelvisY = 1.18 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.05, spineRy = -0.10, chestRx = 0.04, chestRy = -0.18;
    let headRx = 0;

    let clavRZ = 0, rShX = -0.60, rShY = 0.08, rShZ = -0.22, rElX = -0.58;
    let clavLZ = 0, lShX = -0.50, lShY = -0.34, lShZ = 0.24, lElX = -0.70;
    let wPitch = -1.12, wYaw = 0, wRoll = 0.12;

    let rThighX = -0.14, rKneeX = 0.22, rAnkleX = -0.08;
    let lThighX = 0.16, lKneeX = 0.22, lAnkleX = -0.06;

    let blendSpeed = 12.0;
    let emitTrail = false;
    let trailColor = b.phase >= 2 ? 0xffdf7a : 0xeef2fa;

    const st = b.state;
    const t = b.stateTimer;
    const m = b.moveId;

    // Grounded samurai guard strafe / stalk stride + 3 Visible Neutral Stances (Hassō / Gedan / Iai)!
    if (st === 'idle' || st === 'intro') {
      const gs = b.guardStance || 'hasso';
      if (gs === 'hasso') {
        // High Stance (Hassō / Jōdan): ōdachi raised proudly over right shoulder!
        rShX = -2.18; rShY = 0.22; rShZ = -0.44; rElX = -0.82;
        lShX = -1.68; lShY = -0.46; lShZ = 0.30; lElX = -0.88;
        wPitch = -0.48; wRoll = -0.18;
        chestRy = -0.34;
      } else if (gs === 'gedan') {
        // Low Stance (Gedan): blade angled menacingly low beside knee!
        targetPelvisY = 1.11 + breathe;
        spineRx = 0.14; chestRy = -0.12;
        rShX = -0.26; rShY = 0.05; rShZ = -0.28; rElX = -0.24;
        lShX = -0.34; lShY = -0.22; lShZ = 0.22; lElX = -0.45;
        wPitch = 0.24; wRoll = 0.22;
      } else if (gs === 'iai') {
        // Sheathed Stance (Iai): coiled readiness with hand poised over lacquered scabbard hilt!
        targetPelvisY = 1.04 + breathe;
        spineRx = 0.24; chestRy = 0.28; headRx = -0.08;
        rShX = -0.82; rShY = 0.56; rShZ = -0.10; rElX = -0.92;
        lShX = -0.62; lShY = -0.18; lShZ = 0.16; lElX = -0.78;
      }
      if (speed > 0.20) {
        const amp = clamp(speed / 3.1, 0.25, 1.0);
        const s = Math.sin(this.stridePhase);
        const c = Math.cos(this.stridePhase);
        targetPelvisY -= 0.03 - Math.abs(c) * 0.045 * amp;
        pelvisRy = s * 0.12 * amp;
        rThighX = -s * 0.48 * amp;
        rKneeX = Math.max(0.10, c * 0.56 * amp + 0.18);
        rAnkleX = -rKneeX * 0.25;
        lThighX = s * 0.48 * amp;
        lKneeX = Math.max(0.10, -c * 0.56 * amp + 0.18);
        lAnkleX = -lKneeX * 0.25;
      }
    }

    if (st === 'dead') {
      blendSpeed = 6.5;
      const df = Ease.outCubic(clamp(t / 1.3, 0, 1));
      targetPelvisY = lerp(1.18, 0.46, df);
      spineRx = lerp(0.08, 0.72, df);
      headRx = 0.45 * df;
      rThighX = -1.0 * df; rKneeX = 1.65 * df;
      lThighX = 0.55 * df; lKneeX = 1.35 * df;
      rShX = lerp(-0.60, -0.82, df); wPitch = lerp(-1.12, 0.65, df);
    } else if (st === 'stagger') {
      blendSpeed = 15.0;
      const k = Ease.outCubic(clamp(t / 0.22, 0, 1)) * (1 - clamp((t - 2.65) / 0.35, 0, 1));
      targetPelvisY = lerp(1.18, 0.64, k);
      spineRx = lerp(0.05, 0.38, k);
      headRx = 0.48 * k;
      rThighX = lerp(-0.14, -1.05, k); rKneeX = lerp(0.22, 1.72, k);
      lThighX = lerp(0.16, 0.48, k); lKneeX = lerp(0.22, 1.25, k);
      rShX = lerp(-0.60, -0.78, k); rElX = -0.28; wPitch = lerp(-1.12, 0.76, k);
      lShX = -0.35; lElX = -0.65;
    } else if (st === 'deathblow_victim') {
      blendSpeed = 20.0;
      targetPelvisY = 0.68;
      spineRx = t > 0.65 ? -0.34 : 0.36;
      headRx = t > 0.65 ? -0.28 : 0.42;
      rThighX = -0.95; rKneeX = 1.65; lThighX = 0.45; lKneeX = 1.2;
      rShX = -0.78; rElX = -0.30; wPitch = 0.76;
    } else if (st === 'phase2_transition' || st === 'phase3_transition') {
      blendSpeed = 14.0;
      if (t < 0.65) {
        const u = Ease.outCubic(t / 0.65);
        targetPelvisY = lerp(1.18, 0.94, u);
        spineRx = lerp(0.06, 0.32, u);
        rShX = lerp(-0.60, -0.92, u); rElX = -0.22; wPitch = lerp(-1.12, 0.85, u);
        lShX = -0.95; lElX = -0.35;
      } else {
        const u = Ease.outCubic(clamp((t - 0.65) / 0.35, 0, 1));
        targetPelvisY = lerp(0.94, 1.14, u);
        spineRx = lerp(0.32, -0.18, u);
        headRx = -0.28 * u;
        clavRZ = 0.22 * u; clavLZ = -0.22 * u;
        rShX = lerp(-0.92, -2.55, u); rShZ = -0.35; wPitch = lerp(0.85, -0.35, u);
        lShX = -1.5; lShZ = 0.55;
      }
    } else if (st === 'attack') {
      blendSpeed = 26.0;
      if (m === 'crescent_two' || m === 'crescent_three') {
        const is3 = m === 'crescent_three';
        const w1 = b.moveTimings.w1;
        const h1End = b.moveTimings.h1End;
        const p2End = b.moveTimings.p2End;
        const h2End = b.moveTimings.h2End;
        const p3End = b.moveTimings.p3End || 0;
        const h3End = b.moveTimings.h3End || 0;

        if (t < w1) {
          const u = Ease.outCubic(t / w1);
          targetPelvisY = lerp(1.18, 1.04, u);
          pelvisRy = -0.34 * u;
          spineRy = -0.38 * u;
          chestRy = lerp(-0.18, -0.58, u);
          clavRZ = -0.18 * u;
          rShX = lerp(-0.60, -1.78, u); rShZ = lerp(-0.22, -0.92, u); rElX = -0.44;
          wPitch = 0.12; wRoll = -1.12;
        } else if (t < h1End) {
          const u = Ease.inQuart((t - w1) / (h1End - w1));
          targetPelvisY = 1.00;
          pelvisRy = lerp(-0.34, 0.38, u);
          spineRy = lerp(-0.38, 0.42, u);
          chestRy = lerp(-0.58, 0.52, u);
          spineRx = 0.26;
          rShX = -1.42; rShZ = lerp(-0.92, 0.74, u); rElX = -0.12;
          wPitch = -0.04; wRoll = lerp(-1.12, 1.12, u);
          rThighX = -0.45; rKneeX = 0.55; lThighX = 0.40;
          emitTrail = true;
        } else if (t < p2End) {
          const u = Ease.outCubic((t - h1End) / (p2End - h1End));
          targetPelvisY = 0.99;
          pelvisRy = 0.35; spineRy = 0.38; chestRy = 0.45;
          rShX = -0.52; rShZ = 0.64; rElX = -0.48; wPitch = -0.20; wRoll = 0.95;
        } else if (t < h2End) {
          const u = Ease.inQuart((t - p2End) / (h2End - p2End));
          targetPelvisY = lerp(0.99, 1.22, u);
          pelvisRy = lerp(0.35, -0.36, u);
          spineRy = lerp(0.38, -0.38, u);
          chestRy = lerp(0.45, -0.50, u);
          spineRx = lerp(0.22, -0.08, u);
          rShX = lerp(-0.52, -2.42, u); rShZ = lerp(0.64, -0.74, u); rElX = -0.14;
          wPitch = -0.34;
          emitTrail = true;
        } else if (is3 && t < p3End) {
          targetPelvisY = 1.06;
          spineRx = -0.20; chestRy = -0.14;
          clavRZ = 0.22; clavLZ = -0.22;
          rShX = -2.86; lShX = -2.76; rElX = -0.40; wPitch = -0.45;
        } else if (is3 && t < h3End) {
          const u = Ease.inQuart((t - p3End) / (h3End - p3End));
          targetPelvisY = lerp(1.06, 0.90, u);
          spineRx = lerp(-0.20, 0.48, u);
          rShX = lerp(-2.86, -0.52, u); lShX = lerp(-2.76, -0.58, u); rElX = -0.10;
          wPitch = -0.42;
          emitTrail = true;
          trailColor = 0xffdf7a;
        } else {
          blendSpeed = 10.5;
          targetPelvisY = 1.08; spineRx = 0.20; chestRy = is3 ? 0.12 : -0.42;
          rShX = -0.68; wPitch = -0.48;
        }
      } else if (m === 'overhead_cleave' || m === 'delayed_overhead') {
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        const isDelayed = m === 'delayed_overhead';
        if (t < w) {
          const u = Ease.outCubic(clamp(t / (w * 0.50), 0, 1));
          const shiver = (isDelayed && b.feintGlintTimer > 0)
            ? Math.sin(t * 76) * 0.075
            : (t > w * 0.62 ? Math.sin(t * 50) * 0.04 : 0);
          targetPelvisY = lerp(1.18, 1.03, u);
          spineRx = lerp(0.05, isDelayed ? -0.30 : -0.24, u) + shiver;
          headRx = 0.24 * u;
          clavRZ = 0.24 * u; clavLZ = -0.24 * u;
          rShX = lerp(-0.60, isDelayed ? -2.96 : -2.86, u) + shiver; rElX = -0.42;
          lShX = lerp(-0.50, isDelayed ? -2.86 : -2.76, u) + shiver; lElX = -0.48;
          wPitch = lerp(-1.12, -0.45, u);
          rThighX = -0.32; rKneeX = 0.44; lThighX = 0.36; lKneeX = 0.38;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / (aEnd - w));
          targetPelvisY = lerp(1.03, 0.88, u);
          spineRx = lerp(-0.26, 0.54, u);
          rShX = lerp(-2.90, -0.52, u); rElX = -0.10;
          lShX = lerp(-2.80, -0.60, u); lElX = -0.16;
          wPitch = -0.44;
          rThighX = -0.56; rKneeX = 0.72; lThighX = 0.48;
          emitTrail = true;
          if (isDelayed) trailColor = 0xffb858;
        } else {
          blendSpeed = 9.5;
          const recDur = Math.max(0.25, (b.moveTimings.end || (aEnd + 0.8)) - aEnd);
          const u = Ease.outCubic(clamp((t - aEnd) / recDur, 0, 1));
          targetPelvisY = lerp(0.88, 1.16, u * u);
          spineRx = lerp(0.50, 0.08, u * u);
          rShX = lerp(-0.52, -0.60, u * u); wPitch = lerp(-0.44, -1.12, u * u);
        }
      } else if (m === 'backhop_disengage') {
        // Crisp 0.35s Armored Back-Hop / Disengage Push-Sweep!
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        blendSpeed = 28.0;
        if (t < w) {
          targetPelvisY = 0.96; spineRx = 0.28; chestRy = 0.55;
          rShX = -1.10; rShZ = 0.52; wPitch = 0.10; wRoll = 1.05;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / Math.max(0.05, aEnd - w));
          targetPelvisY = 1.08 + Math.sin(u * Math.PI) * 0.16;
          spineRx = 0.18; chestRy = lerp(0.55, -0.78, u);
          rShX = -1.32; rShZ = lerp(0.52, -0.82, u); rElX = -0.14;
          wPitch = -0.06; wRoll = lerp(1.05, -1.05, u);
          rThighX = -0.45; lThighX = 0.45;
          emitTrail = true;
        } else {
          targetPelvisY = 1.02; spineRx = 0.22; chestRy = -0.22;
        }
      } else if (m === 'turning_sweep') {
        // Fast 180° Turning Anti-Hug Sweep (0.42s coil -> explosive spin cut + low spark wave!)
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        blendSpeed = 28.0;
        if (t < w) {
          const u = Ease.outCubic(t / Math.max(0.05, w));
          targetPelvisY = lerp(1.14, 0.94, u);
          spineRx = 0.24; pelvisRy = -0.52 * u; chestRy = -0.82 * u;
          rShX = -1.20; rShZ = -0.88 * u; rElX = -0.42;
          wPitch = 0.14; wRoll = -1.18;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / Math.max(0.05, aEnd - w));
          targetPelvisY = 0.96;
          spineRx = 0.30; pelvisRy = lerp(-0.52, 0.62, u); chestRy = lerp(-0.82, 0.92, u);
          rShX = -1.42; rShZ = lerp(-0.88, 0.95, u); rElX = -0.10;
          wPitch = -0.04; wRoll = lerp(-1.18, 1.22, u);
          rThighX = -0.48; rKneeX = 0.60; lThighX = 0.46;
          emitTrail = true;
          trailColor = 0xffcf74;
        } else {
          blendSpeed = 12.0;
          targetPelvisY = 1.12; chestRy = 0.24; rShX = -0.64; wPitch = -0.88;
        }
      } else if (m === 'gale_thrust' || m === 'vacuum_gale_thrust') {
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        if (t < w) {
          const u = Ease.outCubic(t / w);
          targetPelvisY = lerp(1.18, 0.88, u);
          spineRx = lerp(0.06, 0.34, u);
          pelvisRy = -0.38 * u; chestRy = -0.54 * u;
          rShX = -0.36; rElX = -1.25; wPitch = 0.08;
          rThighX = -0.54; rKneeX = 0.72; lThighX = 0.54;
        } else if (t < aEnd) {
          const u = Ease.inQuart(clamp((t - w) / 0.13, 0, 1));
          targetPelvisY = 0.86;
          spineRx = 0.48;
          pelvisRy = lerp(-0.38, 0.18, u); chestRy = lerp(-0.54, 0.18, u);
          rShX = lerp(-0.36, -1.52, u); rElX = lerp(-1.25, -0.05, u); wPitch = 0.0;
          rThighX = -0.68; rKneeX = 0.76; lThighX = 0.64;
          emitTrail = true;
          trailColor = 0xff424c;
        } else {
          blendSpeed = 10.5;
          const u = Ease.outCubic(clamp((t - aEnd) / 0.92, 0, 1));
          targetPelvisY = lerp(0.86, 1.16, u);
          spineRx = lerp(0.48, 0.08, u);
          rShX = lerp(-1.52, -0.60, u); wPitch = lerp(0.0, -1.12, u);
        }
      } else if (m === 'feint_cut') {
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        if (t < w) {
          const u = Ease.outCubic(t / w);
          targetPelvisY = 1.02; chestRy = lerp(-0.18, 0.72, u);
          rShX = -1.15; rShZ = 0.55; wPitch = 0.10; wRoll = 1.05;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / (aEnd - w));
          targetPelvisY = 1.04; chestRy = lerp(0.72, -0.88, u);
          rShX = -1.35; rShZ = lerp(0.55, -0.84, u); rElX = -0.12;
          wPitch = -0.08; wRoll = lerp(1.05, -1.05, u);
          emitTrail = true;
        } else {
          blendSpeed = 12.0; targetPelvisY = 1.14; chestRy = -0.28; wPitch = -0.98;
        }
      } else if (m === 'high_guard_feint') {
        // High-Guard Feint (0.40s coiled Hassō hold + shiver before branching into Slam / Low Sweep / Retreat!)
        blendSpeed = 20.0;
        const shiver = b.feintGlintTimer > 0 ? Math.sin(t * 74) * 0.07 : Math.sin(t * 32) * 0.02;
        targetPelvisY = 1.05;
        spineRx = -0.22 + shiver; headRx = 0.18;
        clavRZ = 0.22; clavLZ = -0.22;
        rShX = -2.86 + shiver; rShZ = -0.24; rElX = -0.44;
        lShX = -2.74 + shiver; lShZ = 0.18; lElX = -0.48;
        wPitch = -0.46;
      } else if (m === 'low_ankle_sweep') {
        // Low Ankle Sweep: drops deep targeting the legs (parryable/blockable OR jumpable with F!)
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        blendSpeed = 24.0;
        if (t < w) {
          const u = Ease.outCubic(t / Math.max(0.05, w));
          targetPelvisY = lerp(1.06, 0.78, u);
          spineRx = lerp(0.10, 0.42, u); chestRy = lerp(-0.2, -0.82, u);
          rThighX = -0.78 * u; rKneeX = 1.18 * u; lThighX = 0.56 * u; lKneeX = 0.88 * u;
          rShX = -0.42; rShZ = -0.78 * u; rElX = -0.35; wPitch = 0.35; wRoll = -1.25;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / Math.max(0.05, aEnd - w));
          targetPelvisY = 0.76; spineRx = 0.48;
          chestRy = lerp(-0.82, 0.88, u);
          rShX = -0.34; rShZ = lerp(-0.78, 0.92, u); rElX = -0.10;
          wPitch = 0.42; wRoll = lerp(-1.25, 1.25, u);
          rThighX = -0.82; rKneeX = 1.24; lThighX = 0.62;
          emitTrail = true;
          trailColor = 0xe8f4ff;
        } else {
          blendSpeed = 10.5;
          targetPelvisY = 1.08; spineRx = 0.16; chestRy = 0.25;
          rShX = -0.58; wPitch = -0.88;
        }
      } else if (m === 'cross_cut_echo') {
        // Reverse diagonal sweep carving a glowing stationary wind seam!
        const w = b.moveTimings.wind;
        const aEnd = b.moveTimings.actEnd;
        blendSpeed = 26.0;
        if (t < w) {
          const u = Ease.outCubic(t / Math.max(0.05, w));
          targetPelvisY = 0.96; spineRx = 0.26; chestRy = lerp(0.1, 0.76, u);
          rShX = -0.42; rShZ = 0.72 * u; rElX = -0.44; wPitch = 0.12; wRoll = 1.12;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - w) / Math.max(0.05, aEnd - w));
          targetPelvisY = lerp(0.96, 1.20, u);
          spineRx = lerp(0.26, -0.10, u);
          chestRy = lerp(0.76, -0.82, u);
          rShX = lerp(-0.42, -2.42, u); rShZ = lerp(0.72, -0.86, u); rElX = -0.12;
          wPitch = -0.32; wRoll = lerp(1.12, -1.10, u);
          emitTrail = true;
          trailColor = 0xdaf2ff;
        } else {
          blendSpeed = 11.0;
          targetPelvisY = 1.14; chestRy = -0.35; rShX = -0.68; wPitch = -0.92;
        }
      } else if (m === 'mini_iai_bluff') {
        // Half-sheathed crouched bluff -> snaps into quick draw check if player rushes in!
        if (b.swordSheathed) {
          blendSpeed = 16.0;
          targetPelvisY = 0.84; spineRx = 0.36; chestRy = 0.34; headRx = -0.16;
          rThighX = -0.58; rKneeX = 0.88; lThighX = 0.50; lKneeX = 0.74;
          rShX = -0.86; rShY = 0.58; rElX = -0.92;
          lShX = -0.62; lShY = -0.16; lElX = -0.76;
        } else if (b.activeAttack) {
          blendSpeed = 30.0;
          targetPelvisY = 0.90; spineRx = 0.40; chestRy = -0.88;
          rShX = -1.38; rShZ = -0.88; rElX = -0.10; wPitch = -0.05; wRoll = -1.12;
          emitTrail = true; trailColor = 0xf4f8ff;
        } else {
          blendSpeed = 11.0;
          targetPelvisY = 1.10; chestRy = -0.36; rShX = -0.65; wPitch = -0.88;
        }
      } else if (m === 'tempest_four') {
        // Phase III Tempest Four-Hit: Crescent 1 -> Crescent 2 -> Low Spin Sweep -> Wide Crescent Lightning Wave!
        const { w1, h1End, p2End, h2End, p3End, h3End, p4End, h4End } = b.moveTimings;
        if (t < w1) {
          const u = Ease.outCubic(t / w1);
          targetPelvisY = lerp(1.18, 1.04, u); chestRy = -0.58 * u;
          rShX = lerp(-0.60, -1.78, u); rShZ = -0.88 * u; wRoll = -1.10;
        } else if (t < h1End) {
          const u = Ease.inQuart((t - w1) / (h1End - w1));
          targetPelvisY = 1.00; chestRy = lerp(-0.58, 0.54, u);
          rShX = -1.42; rShZ = lerp(-0.88, 0.74, u); rElX = -0.12; wRoll = lerp(-1.10, 1.10, u);
          emitTrail = true;
        } else if (t < p2End) {
          targetPelvisY = 0.98; chestRy = 0.48; rShX = -0.54; rShZ = 0.68; wRoll = 0.98;
        } else if (t < h2End) {
          const u = Ease.inQuart((t - p2End) / (h2End - p2End));
          targetPelvisY = lerp(0.98, 1.18, u); chestRy = lerp(0.48, -0.56, u);
          rShX = lerp(-0.54, -2.36, u); rShZ = lerp(0.68, -0.76, u); rElX = -0.14;
          emitTrail = true;
        } else if (t < p3End) {
          // Low Spin Sweep coil
          targetPelvisY = 0.78; spineRx = 0.42; chestRy = -0.84;
          rThighX = -0.78; rKneeX = 1.20; rShX = -0.38; rShZ = -0.82; wPitch = 0.36; wRoll = -1.24;
        } else if (t < h3End) {
          const u = Ease.inQuart((t - p3End) / (h3End - p3End));
          targetPelvisY = 0.76; spineRx = 0.46; chestRy = lerp(-0.84, 0.92, u);
          rShX = -0.34; rShZ = lerp(-0.82, 0.94, u); rElX = -0.10; wPitch = 0.42; wRoll = lerp(-1.24, 1.24, u);
          emitTrail = true; trailColor = 0xffcf74;
        } else if (t < p4End) {
          // Delayed Wide Crescent Lightning Wave charge
          targetPelvisY = 1.04; spineRx = -0.18; chestRy = -0.68;
          rShX = -1.68; rShZ = -0.96; lShX = -1.45; wRoll = -1.16;
        } else if (t < h4End) {
          const u = Ease.inQuart((t - p4End) / (h4End - p4End));
          targetPelvisY = 0.94; spineRx = 0.34; chestRy = lerp(-0.68, 0.88, u);
          rShX = -1.36; rShZ = lerp(-0.96, 0.92, u); rElX = -0.08; wRoll = lerp(-1.16, 1.18, u);
          emitTrail = true; trailColor = 0xfff09c;
        } else {
          blendSpeed = 9.5;
          targetPelvisY = 1.12; spineRx = 0.16; chestRy = 0.20; rShX = -0.66; wPitch = -0.88;
        }
      } else if (m === 'lightning_iai' || m === 'double_iai' || m === 'judgment_iai_cross') {
        if (b.swordSheathed) {
          blendSpeed = 16.0;
          targetPelvisY = 0.78;
          spineRx = 0.42; chestRy = 0.36; headRx = -0.22;
          rThighX = -0.68; rKneeX = 0.96; lThighX = 0.58; lKneeX = 0.80;
          rShX = -0.88; rShY = 0.62; rElX = -0.95;
          lShX = -0.65; lShY = -0.15; lElX = -0.78;
        } else if (b.isDashing) {
          blendSpeed = 30.0;
          targetPelvisY = 0.84;
          spineRx = 0.50; chestRy = -0.94;
          rShX = -1.45; rShZ = -0.92; rElX = -0.08;
          wPitch = -0.04; wRoll = -1.18;
          rThighX = -0.64; lThighX = 0.62;
          emitTrail = true;
          trailColor = 0xfff09c;
        } else {
          blendSpeed = 10.0;
          targetPelvisY = 1.06; spineRx = 0.18; chestRy = -0.58;
          rShX = -0.72; rShZ = -0.45; wPitch = -0.56;
        }
      } else if (m === 'stormbreaker') {
        // Planted two-handed skyward vertical blade raise -> crushing vertical AOE slam -> pry-free punish
        const w = b.moveTimings.wind;
        if (t < w) {
          const u = Ease.outCubic(clamp(t / (w * 0.55), 0, 1));
          const tremor = t > w * 0.6 ? Math.sin(t * 52) * 0.035 : 0;
          targetPelvisY = lerp(1.18, 1.02, u);
          spineRx = lerp(0.05, -0.22, u) + tremor;
          headRx = -0.25 * u;
          clavRZ = 0.24 * u; clavLZ = -0.24 * u;
          rShX = lerp(-0.60, -2.98, u) + tremor; rElX = -0.24;
          lShX = lerp(-0.50, -2.90, u) + tremor; lElX = -0.28;
          wPitch = -0.18;
          rThighX = -0.36; rKneeX = 0.52; lThighX = 0.36; lKneeX = 0.48;
        } else if (t < w + 0.18) {
          const u = Ease.inQuart((t - w) / 0.18);
          targetPelvisY = lerp(1.02, 0.84, u);
          spineRx = lerp(-0.22, 0.54, u);
          rShX = lerp(-2.98, -0.56, u); rElX = -0.10;
          lShX = lerp(-2.90, -0.62, u); lElX = -0.16;
          wPitch = 0.65;
          emitTrail = true;
          trailColor = 0xff5a48;
        } else {
          blendSpeed = 8.0;
          const u = Ease.outCubic(clamp((t - (w + 0.18)) / 1.70, 0, 1));
          targetPelvisY = lerp(0.84, 1.14, u * u);
          spineRx = lerp(0.50, 0.10, u * u);
          rShX = lerp(-0.56, -0.60, u * u); wPitch = lerp(0.65, -1.12, u * u);
        }
      } else if (m === 'crimson_nova') {
        // Drops to one knee crossing ōdachi flat across chest -> two-beat eruption -> ember recovery
        const w = b.moveTimings.wind;
        if (t < w) {
          const u = Ease.outCubic(clamp(t / 0.55, 0, 1));
          targetPelvisY = lerp(1.18, 0.68, u);
          spineRx = lerp(0.05, 0.28, u);
          headRx = 0.22 * u;
          rThighX = -0.95 * u; rKneeX = 1.55 * u; lThighX = 0.45 * u; lKneeX = 1.15 * u;
          rShX = -1.25; rShY = 0.42; rElX = -0.88;
          lShX = -1.18; lShY = -0.42; lElX = -0.92;
          wPitch = -0.45; wRoll = 1.38; // flat across chest!
        } else if (t < w + 0.55) {
          blendSpeed = 24.0;
          targetPelvisY = 1.08;
          spineRx = -0.26; headRx = -0.30;
          rShX = -1.65; rShZ = -0.95; rElX = -0.15;
          lShX = -1.65; lShZ = 0.95; lElX = -0.15;
          wPitch = -0.25;
        } else {
          blendSpeed = 8.5;
          targetPelvisY = 1.04; spineRx = 0.24; rShX = -0.65; wPitch = -0.55;
        }
      } else if (m === 'eclipse_cataclysm') {
        // Roaring wide crouched charge (1.90s) -> colossal blast -> 2.20s exhausted kneel punish!
        const w = b.moveTimings.wind;
        if (t < w) {
          const u = Ease.outCubic(clamp(t / 0.65, 0, 1));
          const tremor = t > 0.7 ? Math.sin(t * 58) * 0.045 : 0;
          targetPelvisY = lerp(1.18, 0.86, u);
          spineRx = lerp(0.05, 0.36, u) + tremor;
          clavRZ = 0.26 * u; clavLZ = -0.26 * u;
          rShX = -1.05 + tremor; rShZ = -0.68; rElX = -0.78;
          lShX = -1.05 + tremor; lShZ = 0.68; lElX = -0.78;
          wPitch = 0.72;
          rThighX = -0.62; rKneeX = 0.95; lThighX = 0.52; lKneeX = 0.85;
        } else if (t < w + 0.32) {
          blendSpeed = 28.0;
          targetPelvisY = 1.24;
          spineRx = -0.32; headRx = -0.35;
          rShX = -2.75; rShZ = -0.52; lShX = -2.45; lShZ = 0.65; wPitch = -0.25;
        } else {
          // 2.20s exhausted kneeling punish window!
          blendSpeed = 8.0;
          const rec = clamp((t - (w + 0.32)) / 2.20, 0, 1);
          const k = 1 - clamp((rec - 0.82) / 0.18, 0, 1);
          targetPelvisY = lerp(1.18, 0.66, k);
          spineRx = lerp(0.08, 0.46, k); headRx = 0.45 * k;
          rThighX = -0.96 * k; rKneeX = 1.62 * k; lThighX = 0.44 * k; lKneeX = 1.18 * k;
          rShX = -0.76; wPitch = 0.76 * k - 1.12 * (1 - k);
        }
      } else if (m === 'leaping_cleave' || m === 'skyfall_slam') {
        const launch = b.moveTimings.launch;
        if (t < launch) {
          // Deep crouched launch wind-up
          const u = Ease.outCubic(t / launch);
          targetPelvisY = lerp(1.18, 0.74, u);
          spineRx = lerp(0.05, 0.44, u);
          rThighX = -0.76 * u; rKneeX = 1.18 * u; lThighX = 0.46 * u; lKneeX = 0.98 * u;
          rShX = -1.25; lShX = -1.15; wPitch = -0.55;
        } else if (!b.grounded) {
          // Soaring parabolic leap coiled overhead!
          blendSpeed = 16.0;
          targetPelvisY = 1.15;
          spineRx = (b.vy || 0) > 0 ? -0.18 : 0.24;
          rShX = -2.92; lShX = -2.84; rElX = -0.32; lElX = -0.36; wPitch = -0.35;
          rThighX = -0.68; rKneeX = 1.08; lThighX = 0.32; lKneeX = 0.76;
          emitTrail = (b.vy || 0) < -2.0;
          trailColor = m === 'skyfall_slam' ? 0xffe288 : 0xffe8e8;
        } else {
          // Crushing vertical slam on touchdown -> recovery
          const lt = b.landTimer || 0;
          if (lt < 0.16) {
            const u = Ease.inQuart(lt / 0.16);
            targetPelvisY = lerp(1.06, 0.86, u);
            spineRx = lerp(0.18, 0.54, u);
            rShX = lerp(-2.92, -0.52, u); lShX = lerp(-2.84, -0.58, u);
            wPitch = -0.42;
            emitTrail = true;
            trailColor = m === 'skyfall_slam' ? 0xffe288 : 0xffffff;
          } else {
            blendSpeed = 9.0;
            const u = Ease.outCubic(clamp((lt - 0.16) / (m === 'skyfall_slam' ? 1.35 : 0.95), 0, 1));
            targetPelvisY = lerp(0.86, 1.16, u * u);
            spineRx = lerp(0.50, 0.08, u * u);
            rShX = lerp(-0.52, -0.60, u * u); wPitch = lerp(-0.42, -1.12, u * u);
          }
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    slerpJoint(rig.head, headRx, 0, 0, alpha);

    slerpJoint(rig.armR.clavicle, 0, 0, clavRZ, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);

    slerpJoint(rig.armL.clavicle, 0, 0, clavLZ, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);

    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitch, -wYaw, -wRoll, alpha);

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);

    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // Secondary spring motion on Kuroda's independently hinged Ō-Sode shoulder plates, Kusazuri tassets & Obi tassels!
    const armVelR = (rShX - this.prevArmRX) / Math.max(0.016, dt || 0.016);
    const armVelL = (lShX - this.prevArmLX) / Math.max(0.016, dt || 0.016);
    this.prevArmRX = rShX;
    this.prevArmLX = lShX;

    this.sodeBounceR += (clamp(-rShX * 0.24 - armVelR * 0.015, 0.05, 0.85) - this.sodeBounceR) * Math.min(1, (dt || 0.016) * 11);
    this.sodeBounceL += (clamp(-lShX * 0.24 - armVelL * 0.015, 0.05, 0.85) - this.sodeBounceL) * Math.min(1, (dt || 0.016) * 11);

    for (const sode of rig.oSode) {
      const lift = sode.sign < 0 ? this.sodeBounceR : this.sodeBounceL;
      sode.pivot.rotation.x = -lift; // tilts curved armor plate outward when arm lifts!
    }

    const crouchFlare = clamp((1.18 - this.pelvisY) * 0.68 + speed * 0.04 + (!b.grounded ? Math.abs(b.vy || 0) * 0.04 : 0), 0.06, 0.68);
    for (let i = 0; i < rig.kusazuriTassets.length; i++) {
      const kt = rig.kusazuriTassets[i];
      const legKick = i < 3 ? Math.abs(rThighX) * 0.28 : Math.abs(lThighX) * 0.28;
      kt.pivot.rotation.x = -(crouchFlare + legKick);
    }

    for (let i = 0; i < rig.obiTassels.length; i++) {
      rig.obiTassels[i].rotation.x = -this.springLagFwd * 0.35 + (!b.grounded ? clamp(-(b.vy || 0) * 0.05, -0.45, 0.75) : 0) + Math.sin(time * 4.8 + i) * 0.08;
      rig.obiTassels[i].rotation.z = this.springLagSide * 0.28 + Math.cos(time * 5.2 + i) * 0.07;
    }

    // HDR Blade Telegraph Glint Sprite (stark white-crimson on AOE + secondary shimmer on Delayed Feint!)
    if (b.feintGlintTimer > 0 && !b.swordSheathed) {
      rig.glintMat.color.setRGB(3.2, 2.45, 1.25);
      rig.glintMat.opacity = clamp(b.feintGlintTimer / 0.16, 0, 1);
      const sc = 1.85 + Math.sin(time * 48) * 0.25;
      rig.glintSprite.scale.set(sc, sc, 1);
    } else if (b.telegraphType && b.telegraphIntensity > 0.18 && !b.swordSheathed) {
      if (b.telegraphType === 'aoe') rig.glintMat.color.setRGB(3.5, 0.85, 0.55);
      else if (b.telegraphType === 'perilous') rig.glintMat.color.setRGB(3.2, 0.35, 0.40);
      else if (b.telegraphType === 'lightning') rig.glintMat.color.setRGB(2.6, 2.2, 1.0);
      else rig.glintMat.color.setRGB(2.0, 2.1, 2.3);
      rig.glintMat.opacity = clamp(b.telegraphIntensity * 0.96, 0, 1);
      const sc = (b.telegraphType === 'aoe' ? 2.0 : (b.telegraphType === 'perilous' ? 1.65 : 1.12)) * (0.85 + Math.sin(time * 30) * 0.18);
      rig.glintSprite.scale.set(sc, sc, 1);
    } else {
      rig.glintMat.opacity = 0;
    }

    // Exact 0.24s pre-launch white-gold cross-flash at Iai scabbard mouth!
    if (b.hiltFlashTimer > 0) {
      const f = b.hiltFlashTimer / 0.24;
      rig.hiltFlashMat.opacity = clamp(f * 1.2, 0, 1);
      const sc = 1.55 + (1 - f) * 1.5;
      rig.hiltFlashSprite.scale.set(sc * 1.45, sc * 0.72, 1);
    } else {
      rig.hiltFlashMat.opacity = 0;
    }

    rig.root.updateMatrixWorld(true);
    if (!b.swordSheathed && st !== 'dead' && st !== 'stagger' && st !== 'deathblow_victim') {
      attachSecondaryHandToHilt(rig, 0.94);
    }
    return { emitTrail: emitTrail && !b.swordSheathed, trailColor, footPlant };
  }

  /* ========================================================================
     3. White Snake — Haunting Glide, 720° Corkscrew Spin, Rift Pose & 8-Panel Cloak
     ======================================================================== */
  updateWhiteSnake(b, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(b.x, b.y || 0, b.z);
    rig.root.rotation.y = b.yaw;

    // Smooth Phase I (2.95 m) -> Phase II (3.65 m) towering scale & dropShadow scaling!
    const p1Scale = 2.95 / 2.35;
    const tgtScale = b.visualScale || p1Scale;
    this.wsScale = snap ? tgtScale : (this.wsScale + (tgtScale - this.wsScale) * Math.min(1, (dt || 0.016) * 8.5));
    if (rig.rigScaleGroup) rig.rigScaleGroup.scale.setScalar(this.wsScale);

    if (rig.dropShadow) {
      const h = b.y || 0;
      rig.dropShadow.position.set(b.x, 0.022, b.z);
      const sizeRatio = this.wsScale / p1Scale;
      const sc = clamp((1.0 - h * 0.10) * sizeRatio, 0.55, 1.45);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.70 - h * 0.10, 0.34, 0.72);
    }

    // Subtle hit flash (dull gray armor pulse vs crimson vulnerable punish pulse!)
    const flashHex = b.hitFlash > 0 ? (b.inRecovery ? 0x5c1c28 : 0x2a2e38) : 0x000000;
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    // Phase I: pinpoint violet flicker on dark-magic telegraphs ONLY.
    // Phase II ("The Pale Serpent"): steady piercing pale-violet serpent glow!
    const isP2 = (b.phase || 1) >= 2 || (b.tailGrowProgress || 0) > 0.25;
    const isMagic = b.telegraphType === 'magic' || b.telegraphType === 'aoe';
    if (b.state !== 'dead' && (isMagic || isP2)) {
      const pulse = isMagic ? (0.78 + Math.sin(time * 28) * 0.22) : (0.86 + Math.sin(time * 6.5) * 0.14);
      const mult = isMagic ? 1.15 : 0.78;
      rig.matEye.color.setRGB(2.6 * pulse * mult, 1.85 * pulse * mult, 3.9 * pulse * mult);
      rig.matEye.opacity = 1.0;
      rig.scytheGlowMat.color.setRGB(1.85 * pulse * mult, 0.85 * pulse * mult, 3.4 * pulse * mult);
      rig.scytheGlowMat.opacity = isMagic ? 0.96 : 0.86;
    } else {
      rig.matEye.opacity = 0.0;
      rig.scytheGlowMat.color.setRGB(0.48 * 1.35, 0.23 * 1.35, 1.0 * 1.35);
      rig.scytheGlowMat.opacity = 0.72;
    }

    const speed = Math.hypot(b.vx, b.vz);
    this.updateSprings(b.vx, b.vz, b.yaw, windX, windZ, dt || 0.016);

    const floatBreathe = Math.sin(time * (isP2 ? 3.2 : 2.2)) * 0.032;
    let targetPelvisY = 1.15 + floatBreathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = isP2 ? 0.11 : 0.06, spineRy = 0, chestRx = 0.04, chestRy = -0.14;
    let headRx = 0.06;

    let rShX = -0.58, rShY = 0.14, rShZ = -0.22, rElX = -0.68;
    let lShX = -0.46, lShY = -0.24, lShZ = 0.26, lElX = -0.78;
    let wPitch = -1.25, wYaw = 0, wRoll = 0.28;

    let blendSpeed = isP2 ? 13.5 : 10.5;
    let emitTrail = false;
    let trailColor = 0xa86cff;

    const st = b.state;
    const t = b.stateTimer;
    const m = b.moveId;
    const tm = b.moveTimings || {};

    if (st === 'dead') {
      blendSpeed = 6.0;
      const df = Ease.outCubic(clamp(t / 1.4, 0, 1));
      targetPelvisY = lerp(1.15, 0.42, df);
      spineRx = lerp(0.06, 0.78, df);
      headRx = 0.50 * df;
      rShX = -0.45; lShX = -0.45; wPitch = 0.55;
    } else if (st === 'phase2_transition') {
      // Dramatic 2.0 s Pale Serpent transformation: plants scythe straight down -> rears skyward as tail bursts out!
      blendSpeed = 12.0;
      if (t < 0.70) {
        const u = Ease.outCubic(t / 0.70);
        targetPelvisY = lerp(1.15, 0.88, u);
        spineRx = lerp(0.06, 0.42, u);
        headRx = 0.25 * u;
        rShX = -1.05; rShZ = -0.12; rElX = -0.20;
        lShX = -0.96; lShZ = 0.12; lElX = -0.28;
        wPitch = 0.48; wRoll = 0.0;
      } else {
        const u = Ease.outCubic(clamp((t - 0.70) / 0.90, 0, 1));
        targetPelvisY = lerp(0.88, 1.24, u);
        spineRx = lerp(0.42, -0.24, u);
        headRx = lerp(0.25, -0.22, u);
        rShX = lerp(-1.05, -2.18, u); rShZ = lerp(-0.12, -0.78, u); rElX = -0.24;
        lShX = lerp(-0.96, -1.96, u); lShZ = lerp(0.12, 0.78, u); lElX = -0.30;
        wPitch = lerp(0.48, -0.82, u); wRoll = -0.45 * u;
        emitTrail = u > 0.25;
        trailColor = 0xd8a8ff;
      }
    } else if (st === 'stagger' || st === 'deathblow_victim') {
      blendSpeed = 14.0;
      targetPelvisY = 0.68;
      spineRx = 0.42; headRx = 0.44;
      rShX = -0.68; rShZ = -0.42; rElX = -0.35; wPitch = 0.58;
      lShX = -0.36; lElX = -0.58;
    } else if (b.inRecovery) {
      // Planted scythe tip recovery pose (unmistakable vulnerable opening!)
      blendSpeed = 11.0;
      targetPelvisY = 0.96 + Math.sin(time * 5.0) * 0.015;
      spineRx = 0.26; headRx = 0.22;
      rShX = -0.92; rShZ = -0.18; rElX = -0.24;
      lShX = -0.78; lShZ = 0.22; lElX = -0.48;
      wPitch = 0.48; wRoll = 0.06;
    } else if (st === 'attack') {
      blendSpeed = 20.0;
      if (m === 'rolling_tempest') {
        if (t < tm.wind) {
          const u = Ease.outCubic(t / tm.wind);
          targetPelvisY = lerp(1.15, 0.88, u);
          spineRx = lerp(0.06, 0.42, u);
          rShX = -1.25; rShZ = -0.72; rElX = -0.45;
          wPitch = -0.65; wRoll = -1.1;
        } else if (t < tm.spinEnd) {
          // 720° continuous corkscrew rotation directly on pelvis.rotation!
          targetPelvisY = 1.12;
          spineRx = 0.24;
          rShX = -1.38; rShZ = -0.82; rElX = -0.18;
          lShX = -1.25; lShZ = 0.72; lElX = -0.22;
          wPitch = -0.18; wRoll = -1.25;
          emitTrail = true;
          trailColor = 0xb884ff;
        } else if (t < tm.hangEnd) {
          // 0.38s apex hang raising scythe straight overhead!
          targetPelvisY = 1.24;
          spineRx = -0.18;
          rShX = -2.85; rShZ = 0.08; rElX = -0.26;
          lShX = -2.72; lShZ = -0.10; lElX = -0.34;
          wPitch = -0.28; wRoll = 0;
          emitTrail = true;
          trailColor = 0xe8d0ff;
        } else {
          // Crushing downward slam!
          const u = Ease.inQuart(clamp((t - tm.hangEnd) / 0.16, 0, 1));
          targetPelvisY = lerp(1.24, 0.86, u);
          spineRx = lerp(-0.18, 0.56, u);
          rShX = lerp(-2.85, -0.52, u); rElX = -0.10;
          lShX = lerp(-2.72, -0.56, u); lElX = -0.16;
          wPitch = -0.35;
          emitTrail = true;
          trailColor = 0x7a3bff;
        }
      } else if (m === 'serpentine_slash') {
        if (t < tm.w1) {
          const u = Ease.outCubic(t / tm.w1);
          chestRy = lerp(-0.14, -0.85, u);
          rShX = -1.28; rShZ = -0.92; rElX = -0.38; wPitch = -0.18; wRoll = -1.25;
        } else if (t < tm.h1End) {
          const u = Ease.inQuart((t - tm.w1) / (tm.h1End - tm.w1));
          chestRy = lerp(-0.85, 0.88, u);
          rShX = -1.42; rShZ = lerp(-0.92, 0.82, u); rElX = -0.12;
          wPitch = -0.10; wRoll = lerp(-1.25, 1.15, u);
          emitTrail = true;
        } else if (b.moveOpts.doBackhand && t < tm.w2) {
          chestRy = 0.92;
          rShX = -1.28; rShZ = 0.86; rElX = -0.38; wPitch = -0.12; wRoll = 1.25;
        } else if (b.moveOpts.doBackhand && t < tm.h2End) {
          const u = Ease.inQuart((t - tm.w2) / (tm.h2End - tm.w2));
          chestRy = lerp(0.92, -0.92, u);
          rShX = -1.42; rShZ = lerp(0.86, -0.95, u); rElX = -0.12;
          wRoll = lerp(1.25, -1.25, u);
          emitTrail = true;
          trailColor = 0xd8b4ff;
        }
      } else if (m === 'rift_of_serpent' || m === 'rift_triple_erratic' || m === 'rift_crosshatch' || m === 'rift_starburst') {
        // Solemn diagonal scythe held across dark metal mask -> sweeping void cast!
        const erupting = !!b.riftSweepActive;
        targetPelvisY = 1.22 + Math.sin(time * 4.8) * 0.03;
        spineRx = -0.06;
        if (erupting) {
          chestRy = 0.76;
          rShX = -1.45; rShZ = 0.90; rElX = -0.12;
          lShX = -1.25; lShZ = -0.35;
          wPitch = -0.12; wRoll = 1.15;
          emitTrail = true;
          trailColor = 0xf2deff;
        } else {
          chestRy = -0.22;
          rShX = -1.62; rShY = 0.42; rShZ = -0.28; rElX = -0.82;
          lShX = -1.48; lShY = -0.42; lShZ = 0.30; lElX = -0.88;
          wPitch = 0.15; wRoll = 0.72;
        }
      } else if (m === 'abyssal_cleave') {
        // Long-distance single-hitbox bisecting scythe slash: deep coiled pull-back -> razor forward void tear!
        if (t < tm.erupt) {
          const u = Ease.outCubic(clamp(t / Math.max(0.1, tm.erupt), 0, 1));
          const locked = t >= tm.lock;
          targetPelvisY = lerp(1.15, 0.94, u);
          spineRx = lerp(0.08, 0.28, u);
          chestRy = lerp(-0.14, -0.92, u);
          rShX = lerp(-0.60, -2.65, u); rShZ = lerp(-0.22, -0.32, u); rElX = -0.24;
          lShX = lerp(-0.50, -2.45, u); lShZ = 0.18; lElX = -0.34;
          wPitch = -0.32; wRoll = locked ? Math.sin(time * 75) * 0.05 : 0;
        } else {
          const u = Ease.inQuart(clamp((t - tm.erupt) / 0.14, 0, 1));
          targetPelvisY = lerp(0.94, 0.86, u);
          spineRx = lerp(0.28, 0.52, u);
          chestRy = lerp(-0.92, 0.24, u);
          rShX = lerp(-2.65, -0.44, u); rShZ = 0.06; rElX = -0.08;
          lShX = lerp(-2.45, -0.52, u); lShZ = -0.06; lElX = -0.14;
          wPitch = -0.38; wRoll = 0;
          emitTrail = true;
          trailColor = 0xf4dcff;
        }
      } else if (m === 'coiled_glide') {
        if (t < tm.wind) {
          targetPelvisY = 0.96; spineRx = 0.32; chestRy = -0.68;
          rShX = -1.18; rShZ = -0.78; wRoll = -1.12;
        } else {
          targetPelvisY = 1.02; spineRx = 0.26;
          chestRy = lerp(-0.68, 0.78, clamp((t - tm.wind) / 0.22, 0, 1));
          rShX = -1.42; rShZ = lerp(-0.78, 0.72, clamp((t - tm.wind) / 0.22, 0, 1));
          wRoll = lerp(-1.12, 1.05, clamp((t - tm.wind) / 0.22, 0, 1));
          emitTrail = t >= tm.actStart;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    // Direct continuous corkscrew yaw for 720° Rolling Tempest (ZERO gimbal flip!)
    if (st === 'attack' && m === 'rolling_tempest' && t >= tm.wind && t < tm.spinEnd) {
      rig.pelvis.rotation.set(0.18, b.rollAngle || 0, Math.sin(b.rollAngle || 0) * 0.22);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    }

    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    slerpJoint(rig.head, headRx, 0, 0, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitch, -wYaw, -wRoll, alpha);

    // 8 articulated ivory cloak panels swirling outward dramatically on 720° spins, glides & Phase II serpent waist!
    const spinFlare = (m === 'rolling_tempest' && t >= tm.wind && t < tm.spinEnd) ? 0.68 : 0;
    const grow = clamp(b.tailGrowProgress || (isP2 ? 1 : 0), 0, 1);
    const p2CloakPart = grow * 0.28;
    const baseFlare = clamp(speed * 0.065 + spinFlare + p2CloakPart + 0.08, 0.06, 0.92);
    if (rig.cloakPanels) {
      for (const cp of rig.cloakPanels) {
        const wave = Math.sin(time * 3.8 + cp.idx * 0.9) * (0.06 + spinFlare * 0.14);
        cp.pivot.rotation.x = -(baseFlare + wave);
      }
    }

    // --- Phase II: 12-Segment Articulated Undulating Serpent Tail Slither Physics! ---
    if (rig.legsGroup) rig.legsGroup.visible = grow < 0.34;
    if (rig.serpentTailGroup && rig.tailSegments) {
      const showTail = grow > 0.01;
      rig.serpentTailGroup.visible = showTail;
      if (showTail) {
        const gEase = Ease.outCubic(grow);
        this.tailWavePhase += (1.8 + speed * 0.9) * (dt || 0.016);
        const isSpinning = st === 'attack' && m === 'rolling_tempest' && t >= tm.wind && t < tm.spinEnd;
        const isAttackWhip = st === 'attack' && !b.inRecovery && !isSpinning;
        const baseAmp = isSpinning ? 1.12 : (isAttackWhip ? 0.68 : (0.36 + clamp(speed * 0.09, 0, 0.42)));
        const freq = isSpinning ? 0.48 : 0.56;
        const spinPhase = isSpinning ? (b.rollAngle || 0) : 0;
        const deadDrop = st === 'dead' ? Ease.outCubic(clamp(t / 1.4, 0, 1)) : 0;

        const pts = [];
        const segs = rig.tailSegments;
        const pY = this.pelvisY;

        for (let i = 0; i <= segs.length; i++) {
          const frac = i / segs.length;
          const segRad = segs[Math.min(i, segs.length - 1)].radius;
          const distBack = (0.04 + i * segs[0].segLen) * gEase;

          // Descending smoothly from waist (i=0..2) straight onto flush flagstone floor (i>=3: y >= segRadius!)
          let sy;
          if (i === 0) sy = Math.max(segRad + 0.01, pY - 0.14);
          else if (i === 1) sy = Math.max(segRad + 0.01, lerp(pY - 0.14, segRad + 0.01, 0.52));
          else if (i === 2) sy = Math.max(segRad + 0.01, lerp(pY - 0.14, segRad + 0.01, 0.86));
          else sy = segRad + 0.012;
          if (deadDrop > 0) sy = lerp(sy, segRad + 0.01, deadDrop);

          let sx, sz;
          if (isSpinning && i >= 1) {
            // Whipping tightly in a sweeping coil arc around White Snake during 720° corkscrew spins!
            const coilA = -spinPhase * 0.55 - frac * 2.15;
            const coilR = 0.25 + distBack * 0.62;
            sx = Math.sin(coilA) * coilR;
            sz = -Math.cos(coilA) * coilR;
          } else {
            const waveEnv = Math.pow(frac, 0.72);
            sx = Math.sin(this.tailWavePhase - i * freq) * baseAmp * waveEnv * gEase
              + this.springLagSide * 0.32 * frac;
            // Foreshorten Z slightly along lateral wave so segments stay smoothly linked with zero gaps!
            sz = -distBack * (1.0 - Math.min(0.18, Math.abs(sx) * 0.06));
          }
          pts.push({ x: sx, y: sy, z: sz });
        }

        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const dz = p1.z - p0.z;
          const horiz = Math.hypot(dx, dz) || 0.0001;
          const yaw = Math.atan2(-dx, -dz); // local -Z points toward (dx, dz)!
          const pitch = Math.atan2(dy, horiz);

          seg.group.position.set(p0.x, p0.y, p0.z);
          seg.group.rotation.order = 'YXZ';
          seg.group.rotation.set(pitch, yaw, 0);
          seg.group.scale.set(gEase, gEase, Math.max(0.05, gEase));
        }
      }
    }

    if (isMagic && b.state !== 'dead') {
      rig.glintMat.opacity = clamp((b.telegraphIntensity || 0.8) * 0.92, 0, 1);
      const gs = 1.45 + Math.sin(time * 30) * 0.25;
      rig.glintSprite.scale.set(gs, gs, 1);
    } else {
      rig.glintMat.opacity = 0;
    }

    rig.root.updateMatrixWorld(true);
    if (st !== 'dead' && st !== 'stagger' && st !== 'deathblow_victim') {
      attachSecondaryHandToHilt(rig, 0.94);
    }
    return { emitTrail, trailColor, footPlant: false };
  }

  /* ========================================================================
     4. Scarred Vanguard — Smooth Fluid Slerp, Dual-Wield Twin Ultra Greatswords
        (Both blades shoulder-rested, 2-hit Paired Slash/X-Cut, Twin Heavy Slam,
         Crossed X-Guard, 3-Beat Twin Crimson Flurry & 7-Panel Dark-Red Cloak!)
     ======================================================================== */
  updateVanguard(p, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(p.x, p.y || 0, p.z);
    rig.root.rotation.y = p.bodyYaw;

    if (rig.dropShadow) {
      const h = p.y || 0;
      rig.dropShadow.position.set(p.x, 0.022, p.z);
      const sc = clamp(1.0 - h * 0.16, 0.58, 1.0);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.70 - h * 0.14, 0.34, 0.70);
    }

    const flashHex = (p.state === 'guard_break' || (p.state === 'posture_break' && p.stateTimer < 0.25))
      ? 0x8a2216
      : (p.hitFlash > 0 ? 0x6b1d24 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const speed = Math.hypot(p.vx, p.vz);
    this.updateSprings(p.vx, p.vz, p.bodyYaw, windX, windZ, dt || 0.016);

    // Strictly velocity-locked stride phase (ZERO ice-skating!)
    let footPlant = false;
    const grounded = p.grounded !== false;
    const canStride = grounded && (p.state === 'idle' || p.state === 'run' || p.state === 'guard' || p.state === 'heal');
    if (canStride && speed > 0.16 && dt > 0) {
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const dirSign = (p.vx * sinY + p.vz * cosY) < -0.35 ? -1 : 1;
      this.stridePhase += speed * dt * 2.28 * dirSign;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const aimDelta = clamp(normalizeAngle(p.aimYaw - p.bodyYaw), -0.92, 0.92);
    const breathe = Math.sin(time * 2.3) * 0.016;

    // Symmetrical Dual-Wield Twin Ultra Greatswords Shoulder-Rested Idle (ZERO cloak/shoulder clip!)
    let targetPelvisY = 0.96 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.07, spineRy = aimDelta * 0.38, spineRz = 0;
    let chestRx = 0.04, chestRy = aimDelta * 0.42, chestRz = 0;
    let neckRx = 0.0, neckRy = aimDelta * 0.24;
    let headRx = 0.04, headRy = 0.0;

    // Single 1H Oversized Ultra Greatsword (+22% bigger) Weighted Right-Shoulder Carry Idle!
    // Left arm hangs/balances naturally at side (braces loosely on guard/slams).
    let rShX = -0.68, rShY = 0.08, rShZ = -0.28, rElX = -1.28;
    let lShX = -0.18, lShY = -0.12, lShZ = 0.20, lElX = -0.34;
    let wPitchR = -1.56, wYawR = 0.34, wRollR = -0.16;
    let wPitchL = -1.56, wYawL = -0.38, wRollL = 0.18;

    let rThighX = -0.16, rKneeX = 0.28, rAnkleX = -0.12;
    let lThighX = 0.16, lKneeX = 0.28, lAnkleX = -0.12;

    // Longer fluid slerp crossfades (0.12-0.18s smooth settles on locomotion/idle!)
    let blendSpeed = 7.8;
    let emitTrail = false;
    let emitTrailL = false;
    let trailColor = 0xe6eef8;
    let trailColorL = 0xd63c48;
    let glintOpacity = 0;
    let glintColor = [2.4, 1.65, 0.65];

    if (rig.gourdMesh) rig.gourdMesh.visible = false;

    const st = p.state;
    const t = p.stateTimer;

    if (canStride && speed > 0.16) {
      const isSprint = !!p.sprinting && speed > 6.0;
      blendSpeed = isSprint ? 10.5 : 8.6;
      const amp = clamp(speed / 5.7, 0.18, isSprint ? 1.28 : 1.02);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = (isSprint ? 0.91 : 0.96) + Math.abs(c) * 0.048 * amp;
      spineRx = (isSprint ? 0.24 : 0.11) + 0.09 * amp;
      pelvisRy = s * 0.16 * amp;

      // Fluid corner-banking torso twist on strafes/turns
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const localRight = p.vx * cosY - p.vz * sinY;
      pelvisRz = clamp(-localRight * 0.022, -0.13, 0.13);
      chestRz = clamp(-localRight * 0.028, -0.15, 0.15);

      rThighX = -s * 0.68 * amp;
      rKneeX = Math.max(0.10, c * 0.78 * amp + 0.20);
      rAnkleX = -rKneeX * 0.25;
      lThighX = s * 0.68 * amp;
      lKneeX = Math.max(0.10, -c * 0.78 * amp + 0.20);
      lAnkleX = -lKneeX * 0.25;

      // Heavy charging dual-blade sway while sprinting!
      const swayAmp = isSprint ? 0.18 : 0.11;
      rShX = (isSprint ? -0.64 : -0.70) + s * swayAmp * amp;
      lShX = (isSprint ? -0.64 : -0.70) - s * swayAmp * amp;
    }

    if (!grounded && st !== 'attack' && st !== 'dead') {
      blendSpeed = 12.0;
      const vy = p.vy || 0;
      targetPelvisY = vy > 0 ? 1.02 : 0.92;
      rThighX = vy > 0 ? -0.78 : -0.42; rKneeX = vy > 0 ? 1.18 : 0.62;
      lThighX = vy > 0 ? -0.35 : 0.16; lKneeX = vy > 0 ? 0.75 : 0.42;
      rShX = -1.95; rShZ = -0.58; lShX = -1.95; lShZ = 0.58;
    } else if (grounded && (p.takeoffSquashTimer > 0 || p.landAbsorbTimer > 0) && st !== 'attack' && st !== 'roll') {
      blendSpeed = 18.0;
      targetPelvisY = 0.80; spineRx = 0.26;
      rThighX = -0.55; rKneeX = 0.92; lThighX = -0.46; lKneeX = 0.86;
    }

    if (st === 'posture_break') {
      blendSpeed = 13.0;
      const k = Ease.outCubic(clamp(t / 0.20, 0, 1));
      targetPelvisY = lerp(0.96, 0.60, k);
      spineRx = 0.44 * k; headRx = 0.36 * k;
      rThighX = -1.0 * k; rKneeX = 1.6 * k; lThighX = 0.45 * k; lKneeX = 1.2 * k;
      rShX = -0.55; rShZ = -0.82; wPitchR = 0.45;
      lShX = -0.55; lShZ = 0.82; wPitchL = 0.45;
      glintColor = [3.2, 0.62, 0.25]; glintOpacity = clamp(1 - t / 0.24, 0, 1);
    } else if (st === 'guard_break') {
      blendSpeed = 18.0;
      spineRx = -0.36; chestRy = 0.48;
      rShX = -0.72; rShZ = -1.25; lShX = -0.72; lShZ = 1.25;
      glintColor = [3.0, 0.65, 0.35]; glintOpacity = clamp(1 - t / 0.22, 0, 1);
    } else if (st === 'guard' || st === 'deflect_success') {
      // Crisp CROSSED-SLAB X-GUARD across chest with BOTH Ultra Greatswords!
      blendSpeed = 20.0;
      targetPelvisY = 0.90;
      spineRx = 0.14;
      chestRy = aimDelta * 0.45;
      rShX = -1.22; rShY = 0.38; rShZ = 0.22; rElX = -0.86; wPitchR = -0.42; wRollR = 0.72;
      lShX = -1.22; lShY = -0.38; lShZ = -0.22; lElX = -0.86; wPitchL = -0.42; wRollL = -0.72;
      if (st === 'deflect_success') {
        rShZ = -0.18; lShZ = 0.18;
        glintColor = [2.9, 2.75, 1.95]; glintOpacity = clamp(1 - t / 0.18, 0, 1);
      } else if (p.guardRecoil > 0) {
        spineRx = 0.24;
        glintColor = [2.5, 0.72, 0.26]; glintOpacity = clamp(p.guardRecoil / 0.15, 0, 1);
      } else if (p.guardTimer <= (p.activeDeflectWindow || 0.24)) {
        glintColor = [2.1, 2.15, 2.35]; glintOpacity = 0.50;
      }
    } else if (st === 'heal') {
      blendSpeed = 10.0;
      if (rig.gourdMesh) rig.gourdMesh.visible = true;
      spineRx = -0.05; headRx = -0.16;
      lShX = -1.68; lShY = -0.28; lShZ = 0.15; lElX = -1.18;
    } else if (st === 'hurt') {
      blendSpeed = 18.0;
      spineRx = -0.26; chestRy = 0.34;
    } else if (st === 'dead') {
      blendSpeed = 7.0;
      const df = Ease.outCubic(clamp(t / 0.85, 0, 1));
      targetPelvisY = lerp(0.96, 0.20, df);
      pelvisRx = lerp(0, -1.46, df);
    } else if (st === 'deathblow') {
      blendSpeed = 20.0;
      trailColor = 0xff4550; trailColorL = 0xff4550;
      if (t < 0.28) {
        chestRy = 0; rShX = -1.15; rShZ = -0.85; lShX = -1.15; lShZ = 0.85;
      } else if (t < 0.56) {
        rShX = -1.52; rShZ = 0.35; rElX = -0.08; wPitchR = 0.0;
        lShX = -1.52; lShZ = -0.35; lElX = -0.08; wPitchL = 0.0;
        emitTrail = true; emitTrailL = true;
      } else {
        rShX = -2.35; rShZ = -0.65; lShX = -2.35; lShZ = 0.65;
        emitTrail = true; emitTrailL = true;
      }
    } else if (st === 'boss_special' && p.bossSpecial && p.bossSpecial.id === 'vanguard_thrust') {
      blendSpeed = 24.0;
      const vt = p.bossSpecial.timer;
      if (vt < p.bossSpecial.windup) {
        const u = Ease.outCubic(vt / p.bossSpecial.windup);
        targetPelvisY = lerp(0.96, 0.78, u); spineRx = 0.28 * u; chestRy = -0.82 * u;
        rShX = -0.36; rShZ = -0.32; rElX = -1.26; wPitchR = 0.06; wRollR = 0;
        lShX = -0.72; lShZ = 0.42; lElX = -0.45;
        glintColor = [2.8, 1.8, 0.65]; glintOpacity = u * 0.90;
      } else if (vt < p.bossSpecial.windup + p.bossSpecial.active) {
        targetPelvisY = 0.76; spineRx = 0.44; chestRy = 0.34;
        rShX = -1.56; rShZ = -0.08; rElX = -0.06; wPitchR = 0.0; wRollR = 0;
        lShX = 0.45; lShZ = 0.56; lElX = -0.38;
        emitTrail = true; trailColor = 0xffe49e;
      } else {
        blendSpeed = 9.0; targetPelvisY = 0.90; spineRx = 0.22;
      }
    } else if (st === 'q_special' && p.qSpecial && p.qSpecial.id === 'vanguard_earthshatter') {
      blendSpeed = 24.0;
      const qt = p.qSpecial.timer;
      if (qt < p.qSpecial.windup) {
        const u = Ease.outCubic(qt / p.qSpecial.windup);
        targetPelvisY = lerp(0.96, 0.78, u); spineRx = -0.20 * u;
        rShX = lerp(-0.68, -2.86, u); rShZ = -0.22; rElX = -0.28; wPitchR = -0.34; wRollR = 0;
        lShX = -0.82; lShZ = 0.52;
        glintColor = [3.0, 1.6, 0.5]; glintOpacity = u * 0.95;
      } else if (qt < p.qSpecial.windup + p.qSpecial.active) {
        targetPelvisY = 0.68; spineRx = 0.54;
        rShX = -0.44; rShZ = -0.14; rElX = -0.08; wPitchR = 0.46; wRollR = 0;
        emitTrail = true; trailColor = 0xffb86c;
      } else {
        blendSpeed = 8.5; targetPelvisY = 0.88; spineRx = 0.26;
      }
    } else if (st === 'attack' && p.move) {
      blendSpeed = 22.0;
      const mv = p.move;
      trailColor = mv.trailColor || 0xe6eef8;
      trailColorL = mv.trailColorL || 0xd63c48;

      if (mv.isFlurry) {
        // 3-Beat TWIN CRIMSON FLURRY:
        // Beat 1: Sweeping Twin Counter-Slash -> Beat 2: Rising Twin X-Uppercut -> Beat 3: Leaping Twin Ground-Split Slam!
        if (t < 0.20) {
          const u = Ease.outCubic(t / 0.20);
          targetPelvisY = 0.82; chestRy = lerp(0, -0.88, u);
          rShX = -1.32; rShZ = -0.96; rElX = -0.36; wPitchR = 0; wRollR = -1.25;
          lShX = -1.28; lShZ = 0.88; lElX = -0.40; wPitchL = 0; wRollL = 1.15;
          glintColor = [3.2, 0.48, 0.42]; glintOpacity = u;
        } else if (t < 0.35) {
          const u = Ease.inQuart((t - 0.20) / 0.15);
          targetPelvisY = 0.80; spineRx = 0.26;
          chestRy = lerp(-0.88, 0.86, u);
          rShX = -1.42; rShZ = lerp(-0.96, 0.78, u); rElX = -0.10; wPitchR = -0.04; wRollR = lerp(-1.25, 1.15, u);
          lShX = -1.38; lShZ = lerp(0.88, -0.62, u); lElX = -0.14; wPitchL = -0.04; wRollL = lerp(1.15, -1.05, u);
          emitTrail = true; emitTrailL = true; trailColor = 0xff3b48; trailColorL = 0xff626c;
        } else if (t < 0.52) {
          // Coil low for Rising Twin X-Uppercut
          targetPelvisY = 0.74; spineRx = 0.32; chestRy = 0;
          rShX = -0.42; rShZ = 0.46; rElX = -0.48; wPitchR = -0.25; wRollR = 0.85;
          lShX = -0.42; lShZ = -0.46; lElX = -0.48; wPitchL = -0.25; wRollL = -0.85;
        } else if (t < 0.68) {
          const u = Ease.inQuart((t - 0.52) / 0.16);
          targetPelvisY = lerp(0.74, 1.06, u); spineRx = lerp(0.32, -0.12, u);
          rShX = lerp(-0.42, -2.58, u); rShZ = lerp(0.46, -0.82, u); rElX = -0.12; wPitchR = -0.32;
          lShX = lerp(-0.42, -2.58, u); lShZ = lerp(-0.46, 0.82, u); lElX = -0.12; wPitchL = -0.32;
          emitTrail = true; emitTrailL = true; trailColor = 0xff4c58; trailColorL = 0xffe49e;
        } else if (t < 0.96) {
          // Hyper-armor Leaping Twin Overhead Coil!
          const u = Ease.outCubic((t - 0.68) / 0.28);
          targetPelvisY = 0.96 + Math.sin(u * Math.PI) * 0.46;
          spineRx = -0.18; chestRy = 0;
          rShX = -2.86; rShZ = -0.22; rElX = -0.28; wPitchR = -0.35; wRollR = 0;
          lShX = -2.86; lShZ = 0.22; lElX = -0.28; wPitchL = -0.35; wRollL = 0;
          glintColor = [3.5, 2.2, 0.85]; glintOpacity = 0.95;
        } else if (t < 1.15) {
          // Explosive Twin Ground-Split Slam!
          const u = Ease.inQuart((t - 0.96) / 0.19);
          targetPelvisY = lerp(1.02, 0.68, u); spineRx = lerp(-0.14, 0.56, u);
          rShX = lerp(-2.86, -0.46, u); rShZ = -0.18; rElX = -0.08; wPitchR = -0.38;
          lShX = lerp(-2.86, -0.46, u); lShZ = 0.18; lElX = -0.08; wPitchL = -0.38;
          emitTrail = true; emitTrailL = true; trailColor = 0xffe49e; trailColorL = 0xff3b48;
        } else {
          blendSpeed = 7.5;
          const u = Ease.outCubic(clamp((t - 1.15) / 0.47, 0, 1));
          targetPelvisY = lerp(0.68, 0.96, u); spineRx = lerp(0.56, 0.07, u);
          rShX = lerp(-0.46, -0.72, u); rShZ = lerp(-0.18, -0.22, u); rElX = lerp(-0.08, -1.32, u);
          lShX = lerp(-0.46, -0.72, u); lShZ = lerp(0.18, 0.22, u); lElX = lerp(-0.08, -1.32, u);
        }
      } else if (mv.id === 'slash1') {
        // Hit 1: Paired Horizontal Slash (R->L slab sweep + trailing L backhand!)
        const sEnd = mv.startup, aEnd = sEnd + mv.active, rEnd = aEnd + mv.recovery;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.96, 0.84, u);
          pelvisRy = -0.30 * u; spineRy = -0.42 * u; chestRy = lerp(0, -0.84, u);
          rShX = lerp(-0.72, -1.32, u); rShZ = lerp(-0.22, -0.96, u); rElX = lerp(-1.32, -0.38, u);
          wPitchR = lerp(-1.58, 0.04, u); wRollR = -1.20;
          lShX = lerp(-0.72, -1.16, u); lShZ = lerp(0.22, 0.84, u); lElX = lerp(-1.32, -0.52, u);
          wPitchL = lerp(-1.58, 0.08, u); wRollL = 1.05;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.82; spineRx = 0.24;
          pelvisRy = lerp(-0.30, 0.36, u); chestRy = lerp(-0.84, 0.78, u);
          rShX = -1.42; rShZ = lerp(-0.96, 0.76, u); rElX = -0.10; wPitchR = -0.04; wRollR = lerp(-1.20, 1.15, u);
          lShX = -1.34; lShZ = lerp(0.84, -0.42, u); lElX = -0.18; wPitchL = -0.04; wRollL = lerp(1.05, -0.92, u);
          emitTrail = true; emitTrailL = u > 0.22;
        } else {
          blendSpeed = 8.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.82, 0.96, u); chestRy = lerp(0.78, 0, u);
          rShX = lerp(-1.42, -0.72, u); rShZ = lerp(0.76, -0.22, u); rElX = lerp(-0.10, -1.32, u);
          lShX = lerp(-1.34, -0.72, u); lShZ = lerp(-0.42, 0.22, u); lElX = lerp(-0.18, -1.32, u);
          wPitchR = lerp(-0.04, -1.58, u); wPitchL = lerp(-0.04, -1.58, u);
        }
      } else if (mv.id === 'slash2') {
        // Hit 2 (Chained): Explosive Inward Twin Scissor X-Cut!
        const sEnd = mv.startup, aEnd = sEnd + mv.active, rEnd = aEnd + mv.recovery;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.80, u); spineRx = 0.14; chestRy = 0;
          rShX = -1.36; rShZ = lerp(-0.3, -1.08, u); rElX = -0.26; wPitchR = 0.0; wRollR = -1.22;
          lShX = -1.36; lShZ = lerp(0.3, 1.08, u); lElX = -0.26; wPitchL = 0.0; wRollL = 1.22;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.78; spineRx = 0.34; chestRy = 0;
          rShX = -1.42; rShZ = lerp(-1.08, 0.68, u); rElX = -0.10; wPitchR = -0.06; wRollR = lerp(-1.22, 1.08, u);
          lShX = -1.42; lShZ = lerp(1.08, -0.68, u); lElX = -0.10; wPitchL = -0.06; wRollL = lerp(1.22, -1.08, u);
          emitTrail = true; emitTrailL = true;
        } else {
          blendSpeed = 7.8;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.78, 0.96, u); spineRx = lerp(0.34, 0.07, u);
          rShX = lerp(-1.42, -0.72, u); rShZ = lerp(0.68, -0.22, u); rElX = lerp(-0.10, -1.32, u);
          lShX = lerp(-1.42, -0.72, u); lShZ = lerp(-0.68, 0.22, u); lElX = lerp(-0.10, -1.32, u);
        }
      } else if (mv.id === 'heavy') {
        // Shift+LMB / Q: Symmetrical TWIN HEAVY OVERHEAD SLAM (amber glint on BOTH blades!)
        const sEnd = mv.startup, aEnd = sEnd + mv.active, rEnd = aEnd + mv.recovery;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.96, 0.80, u); spineRx = lerp(0.07, -0.18, u);
          rShX = lerp(-0.72, -2.86, u); rShZ = -0.24; rElX = lerp(-1.32, -0.30, u); wPitchR = lerp(-1.58, -0.36, u); wRollR = 0;
          lShX = lerp(-0.72, -2.86, u); lShZ = 0.24; lElX = lerp(-1.32, -0.30, u); wPitchL = lerp(-1.58, -0.36, u); wRollL = 0;
          if (u > 0.35) { glintColor = [2.8, 1.65, 0.55]; glintOpacity = 0.85 + Math.sin(time * 36) * 0.15; }
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = lerp(0.80, 0.66, u); spineRx = lerp(-0.18, 0.54, u);
          rShX = lerp(-2.86, -0.46, u); rShZ = -0.20; rElX = -0.08; wPitchR = -0.38;
          lShX = lerp(-2.86, -0.46, u); lShZ = 0.20; lElX = -0.08; wPitchL = -0.38;
          emitTrail = true; emitTrailL = true;
        } else {
          blendSpeed = 7.5;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.66, 0.96, u); spineRx = lerp(0.54, 0.07, u);
          rShX = lerp(-0.46, -0.72, u); rShZ = lerp(-0.20, -0.22, u); rElX = lerp(-0.08, -1.32, u);
          lShX = lerp(-0.46, -0.72, u); lShZ = lerp(0.20, 0.22, u); lElX = lerp(-0.08, -1.32, u);
          wPitchR = lerp(-0.38, -1.58, u); wPitchL = lerp(-0.38, -1.58, u);
        }
      } else if (mv.id === 'air_slash') {
        // Dual-blade Air Cross-Slash
        const sEnd = mv.startup, aEnd = sEnd + mv.active;
        if (t < sEnd) {
          rShX = -2.35; rShZ = -0.92; rElX = -0.28;
          lShX = -2.35; lShZ = 0.92; lElX = -0.28;
        } else if (t < aEnd) {
          rShX = -0.65; rShZ = 0.65; rElX = -0.10;
          lShX = -0.65; lShZ = -0.65; lElX = -0.10;
          emitTrail = true; emitTrailL = true;
        }
      } else if (mv.id === 'plunge_heavy') {
        // Twin Plunging Slab Slam
        if (!p.plungeLanded) {
          spineRx = -0.14;
          rShX = -2.86; rShZ = -0.22; wPitchR = -0.38;
          lShX = -2.86; lShZ = 0.22; wPitchL = -0.38;
          emitTrail = true; emitTrailL = true;
          glintColor = [2.8, 1.75, 0.55]; glintOpacity = 0.85;
        } else {
          const lt = p.plungeLandTimer || 0;
          targetPelvisY = lt < 0.16 ? 0.68 : lerp(0.68, 0.96, clamp((lt - 0.16) / 0.44, 0, 1));
          spineRx = lt < 0.16 ? 0.54 : lerp(0.54, 0.07, clamp((lt - 0.16) / 0.44, 0, 1));
          rShX = lt < 0.16 ? -0.46 : -1.48; lShX = lt < 0.16 ? -0.46 : -1.48;
          emitTrail = lt < 0.18; emitTrailL = lt < 0.18;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    if (st === 'roll') {
      const rf = clamp(t / 0.48, 0, 1);
      rig.pelvis.position.y = 0.52 + Math.sin(rf * Math.PI) * 0.18;
      rig.pelvis.rotation.set(rf * Math.PI * 2, 0, 0);
      slerpJoint(rig.spine, 0.42, 0, 0, 0.38);
      slerpJoint(rig.legR.thigh, -0.92, 0, 0, 0.38);
      slerpJoint(rig.legR.knee, 1.52, 0, 0, 0.38);
      slerpJoint(rig.legL.thigh, -0.78, 0, 0, 0.38);
      slerpJoint(rig.legL.knee, 1.42, 0, 0, 0.38);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
      slerpJoint(rig.spine, spineRx, spineRy, spineRz, alpha);
      slerpJoint(rig.chest, chestRx, chestRy, chestRz, alpha);
      slerpJoint(rig.neck, neckRx, neckRy, 0, alpha);
      slerpJoint(rig.head, headRx, headRy, 0, alpha);

      slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
      slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
      slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
      slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);

      slerpJoint(rig.rightWeaponPivot || rig.weaponPivot, wPitchR, wYawR, wRollR, alpha);
      if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitchL, wYawL, wRollL, alpha);

      slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
      slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
      slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
      slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
      slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
      slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);
    }

    // Weighted spring inertia on 7 overlapping contoured dark-red cloak panels!
    const lagF = this.springLagFwd;
    const verticalBillow = grounded ? 0 : clamp(-(p.vy || 0) * 0.08, -0.35, 0.72);
    if (rig.cloakPanels) {
      for (const cp of rig.cloakPanels) {
        const tgt = 0.14 + clamp(lagF * 0.46 + verticalBillow * 0.56 + (st === 'roll' ? 0.3 : 0), -0.08, 0.92)
          + Math.sin(time * 4.8 + cp.idx * 0.72) * 0.052;
        cp.pivot.rotation.x += (tgt - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 10);
      }
    }

    rig.glintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
    rig.glintMat.opacity = glintOpacity;
    if (rig.leftGlintMat) {
      rig.leftGlintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
      rig.leftGlintMat.opacity = glintOpacity;
    }

    rig.root.updateMatrixWorld(true);
    return { emitTrail, emitTrailL, trailColor, trailColorL, footPlant };
  }

  /* ========================================================================
     5. Fighter #3 — "The Nobody" (Sleek Cyberninja: Fast 4-Hit Neon Combo,
        Blink Thrust, Volt Cross-Cleave, Low Thruster Cyber Dash, Shuriken
        Flick, Jittering Red Ø Glitch Glyph & Floating Digital Pixel Shards!)
     ======================================================================== */
  updateNobody(p, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(p.x, p.y || 0, p.z);
    rig.root.rotation.y = p.bodyYaw;

    if (rig.dropShadow) {
      const h = p.y || 0;
      rig.dropShadow.position.set(p.x, 0.022, p.z);
      const sc = clamp(1.0 - h * 0.16, 0.56, 1.0);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.65 - h * 0.14, 0.30, 0.65);
    }

    const flashHex = (p.state === 'guard_break' || (p.state === 'posture_break' && p.stateTimer < 0.25))
      ? 0x8a1c2e
      : (p.hitFlash > 0 ? 0x6b1a28 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const speed = Math.hypot(p.vx, p.vz);
    this.updateSprings(p.vx, p.vz, p.bodyYaw, windX, windZ, dt || 0.016);

    let footPlant = false;
    const grounded = p.grounded !== false;
    const canStride = grounded && (p.state === 'idle' || p.state === 'run' || p.state === 'guard' || p.state === 'heal');
    if (canStride && speed > 0.16 && dt > 0) {
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const dirSign = (p.vx * sinY + p.vz * cosY) < -0.35 ? -1 : 1;
      this.stridePhase += speed * dt * 2.52 * dirSign;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const aimDelta = clamp(normalizeAngle(p.aimYaw - p.bodyYaw), -0.92, 0.92);
    const breathe = Math.sin(time * 3.4) * 0.014;

    // Sleek cyberninja ready stance: agile low crouch, blue plasma katana poised across right flank
    let targetPelvisY = 0.89 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.14, spineRy = aimDelta * 0.36, spineRz = 0;
    let chestRx = 0.08, chestRy = -0.22 + aimDelta * 0.42, chestRz = 0;
    let neckRx = -0.02, neckRy = aimDelta * 0.24;
    let headRx = 0.06, headRy = 0.08;

    let rShX = -0.46, rShY = 0.14, rShZ = -0.24, rElX = -0.78;
    let lShX = -0.48, lShY = -0.16, lShZ = 0.24, lElX = -0.78;
    let wPitch = -0.84, wYaw = 0, wRoll = 0.14;
    let wPitchL = -0.84, wYawL = 0, wRollL = -0.14;

    let rThighX = -0.22, rKneeX = 0.36, rAnkleX = -0.14;
    let lThighX = 0.20, lKneeX = 0.32, lAnkleX = -0.12;

    let blendSpeed = 16.5; // snappier cybernetic reflexes than Shadow Shinobi!
    let emitTrail = false;
    let trailColor = 0x2beaff;
    let glintOpacity = 0;
    let glintColor = [0.55, 2.5, 3.2];
    let glitchBoost = 0.0;

    if (rig.gourdMesh) rig.gourdMesh.visible = false;

    const st = p.state;
    const t = p.stateTimer;

    if (canStride && speed > 0.16) {
      const isSprint = !!p.sprinting && speed > 7.2;
      const amp = clamp(speed / 6.8, 0.18, isSprint ? 1.35 : 1.05);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = (isSprint ? 0.83 : 0.89) + Math.abs(c) * 0.052 * amp;
      spineRx = (isSprint ? 0.34 : 0.14) + 0.10 * amp;
      pelvisRy = s * 0.16 * amp;

      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const localRight = p.vx * cosY - p.vz * sinY;
      pelvisRz = clamp(-localRight * 0.024, -0.16, 0.16);
      chestRz = clamp(-localRight * 0.028, -0.16, 0.16);

      rThighX = -s * 0.76 * amp;
      rKneeX = Math.max(0.10, c * 0.86 * amp + 0.24);
      rAnkleX = clamp(s * 0.28 * amp - rKneeX * 0.28, -0.45, 0.35);

      lThighX = s * 0.76 * amp;
      lKneeX = Math.max(0.10, -c * 0.86 * amp + 0.24);
      lAnkleX = clamp(-s * 0.28 * amp - lKneeX * 0.28, -0.45, 0.35);

      if (st === 'run') {
        if (isSprint) {
          glitchBoost = 0.55;
          lShX = -0.32 - s * 0.70 * amp; lElX = -1.16;
          rShX = 0.42 + s * 0.16; rShZ = -0.34; rElX = -0.38; wPitch = -0.48;
        } else {
          lShX = -0.44 - s * 0.45 * amp;
          rShX = -0.44 + s * 0.18 * amp;
        }
      }
    }

    if (!grounded && st !== 'attack' && st !== 'dead' && st !== 'hurt' && st !== 'guard_break' && st !== 'roll') {
      blendSpeed = 19.0;
      const vy = p.vy || 0;
      if (vy > 0.5) {
        targetPelvisY = 0.96; spineRx = 0.20;
        rThighX = -0.86; rKneeX = 1.28; rAnkleX = 0.24;
        lThighX = -0.40; lKneeX = 0.80; lAnkleX = 0.20;
        lShX = -2.20; lShZ = 0.38; lElX = -0.42;
        rShX = -0.58; rShZ = -0.38; rElX = -0.58;
      } else {
        targetPelvisY = 0.88; spineRx = 0.24;
        rThighX = -0.44; rKneeX = 0.64; lThighX = 0.14; lKneeX = 0.44;
        lShX = -1.28; lShZ = 0.52; lElX = -0.34;
        rShX = -0.74; rShZ = -0.40; rElX = -0.52;
      }
    } else if (grounded && (p.takeoffSquashTimer > 0 || p.landAbsorbTimer > 0) && st !== 'attack' && st !== 'roll') {
      blendSpeed = 30.0;
      targetPelvisY = 0.75; spineRx = 0.32;
      rThighX = -0.60; rKneeX = 0.96; lThighX = -0.50; lKneeX = 0.88;
    }

    if (st === 'roll') {
      // CYBER DASH (Replaces Roll completely!): Low aggressive horizontal thruster/blink slide — NO tumble spin!
      blendSpeed = 28.0;
      glitchBoost = 1.35;
      const df = clamp(t / 0.38, 0, 1);
      const slideEnv = Math.sin(clamp(df * 1.15, 0, 1) * Math.PI);
      targetPelvisY = lerp(0.86, 0.62, slideEnv);
      pelvisRx = 0.22 * slideEnv;
      pelvisRy = -0.34 * slideEnv;
      spineRx = 0.46 * slideEnv;
      chestRy = -0.38 * slideEnv;
      headRx = -0.28 * slideEnv;
      // Right sword swept sleekly straight back, left arm extended low for balance!
      rShX = 0.64; rShZ = -0.44; rElX = -0.22; wPitch = -0.32;
      lShX = -1.12; lShZ = 0.42; lElX = -0.48;
      // Deep cyber-slide leg split
      lThighX = -0.82; lKneeX = 0.94; lAnkleX = -0.14;
      rThighX = 0.74; rKneeX = 0.56; rAnkleX = 0.22;
      emitTrail = df < 0.74;
      trailColor = 0x2beaff;
    } else if (st === 'shuriken_throw') {
      // Crisp 0.35s Cyber Shuriken whip-flick with left/off-arm snap!
      blendSpeed = 28.0;
      glitchBoost = 1.1;
      if (t < 0.11) {
        const u = Ease.outCubic(t / 0.11);
        targetPelvisY = 0.84; spineRx = 0.18;
        chestRy = lerp(-0.18, 0.64, u);
        lShX = -1.25; lShZ = lerp(0.26, -0.68, u); lElX = -1.08;
        rShX = 0.16; rShZ = -0.38; rElX = -0.48;
      } else {
        const u = Ease.outCubic(clamp((t - 0.11) / 0.18, 0, 1));
        targetPelvisY = lerp(0.84, 0.89, u);
        chestRy = lerp(0.64, -0.58, u);
        lShX = -1.48; lShZ = lerp(-0.68, 0.92, u); lElX = lerp(-1.08, -0.08, u);
        rShX = 0.24; rShZ = -0.34; rElX = -0.44;
        glintColor = [0.45, 2.6, 3.4]; glintOpacity = clamp(1 - (t - 0.11) / 0.14, 0, 1);
      }
    } else if (st === 'posture_break') {
      blendSpeed = 16.0;
      const pb = clamp(t / 1.10, 0, 1);
      const k = Ease.outCubic(clamp(t / 0.18, 0, 1)) * (1 - clamp((pb - 0.84) / 0.16, 0, 1));
      targetPelvisY = lerp(0.89, 0.56, k); spineRx = lerp(0.08, 0.44, k); headRx = 0.36 * k;
      rThighX = lerp(-0.18, -1.05, k); rKneeX = lerp(0.28, 1.68, k);
      lThighX = lerp(0.16, 0.46, k); lKneeX = lerp(0.24, 1.22, k);
      rShX = -0.56; rShZ = -0.78 * k; lShX = -0.56; lShZ = 0.78 * k;
      glintColor = [3.2, 0.42, 0.35]; glintOpacity = clamp(1 - t / 0.24, 0, 1);
    } else if (st === 'guard_break') {
      blendSpeed = 24.0;
      const gb = clamp(t / 0.55, 0, 1);
      spineRx = lerp(-0.42, 0.08, gb); chestRy = lerp(0.55, 0, gb);
      rShX = -0.75; rShZ = lerp(-1.25, -0.25, gb);
      lShX = -0.75; lShZ = lerp(1.25, 0.25, gb);
      glintColor = [3.2, 0.45, 0.42]; glintOpacity = clamp(1 - t / 0.22, 0, 1);
    } else if (st === 'parry_whiff') {
      blendSpeed = 18.0;
      targetPelvisY = 0.86; chestRy = -0.34;
      rShX = -0.82; rShZ = -0.48; rElX = -0.48; wPitch = -0.54; wRoll = 0.48;
    } else if (st === 'guard' || st === 'deflect_success') {
      blendSpeed = 26.0;
      targetPelvisY = 0.84; spineRx = 0.14; chestRy = -0.06 + aimDelta * 0.45;
      rShX = -1.16; rShY = 0.28; rShZ = -0.14; rElX = -0.86;
      lShX = -1.06; lShY = -0.44; lShZ = 0.24; lElX = -0.88;
      wPitch = -0.44; wRoll = 0.86;
      if (st === 'deflect_success') {
        chestRy = 0.28; rShZ = -0.34;
        glintColor = [0.65, 2.85, 3.4]; glintOpacity = clamp(1 - t / 0.18, 0, 1);
        glitchBoost = 0.9;
      } else if (p.guardRecoil > 0) {
        chestRy = 0.16;
        glintColor = [2.6, 0.62, 0.35]; glintOpacity = clamp(p.guardRecoil / 0.15, 0, 1);
      } else if (p.guardTimer <= (p.activeDeflectWindow || 0.34)) {
        glintColor = [0.55, 2.25, 2.9]; glintOpacity = 0.48;
      }
    } else if (st === 'heal') {
      blendSpeed = 14.0;
      if (rig.gourdMesh) rig.gourdMesh.visible = true;
      spineRx = -0.04; headRx = -0.12;
      lShX = -1.62; lShY = -0.26; lElX = -1.14;
      rShX = -0.24; rShZ = -0.26; wPitch = -0.36;
    } else if (st === 'hurt') {
      blendSpeed = 22.0;
      const hf = clamp(t / 0.25, 0, 1);
      spineRx = lerp(-0.32, 0.08, hf); chestRy = 0.38 * (1 - hf);
    } else if (st === 'dead') {
      blendSpeed = 8.0;
      const df = Ease.outCubic(clamp(t / 0.78, 0, 1));
      targetPelvisY = lerp(0.89, 0.18, df);
      pelvisRx = lerp(0, -1.46, df);
      rKneeX = 0.6; lKneeX = 0.45;
    } else if (st === 'deathblow') {
      blendSpeed = 28.0;
      trailColor = 0x2beaff; glitchBoost = 1.2;
      if (t < 0.28) {
        const u = Ease.outCubic(t / 0.28);
        targetPelvisY = lerp(0.86, 0.74, u); spineRx = lerp(0.1, 0.28, u);
        chestRy = lerp(-0.3, -0.82, u); rShX = -1.05; rElX = -1.24; wPitch = 0.68;
      } else if (t < 0.56) {
        const u = Ease.inQuart(clamp((t - 0.28) / 0.14, 0, 1));
        targetPelvisY = 0.76; spineRx = 0.32;
        chestRy = lerp(-0.82, 0.42, u); rShX = -1.54; rElX = -0.06; wPitch = 0.0;
        emitTrail = t < 0.46;
      } else {
        const u = Ease.outCubic(clamp((t - 0.56) / 0.22, 0, 1));
        targetPelvisY = lerp(0.76, 0.90, u); spineRx = lerp(0.32, -0.06, u);
        chestRy = lerp(0.42, -0.72, u);
        rShX = lerp(-1.54, -2.22, u); rShZ = -0.50; rElX = -0.20; wPitch = -0.35;
        emitTrail = t >= 0.62 && t <= 0.84;
        trailColor = 0xff3b52;
      }
    } else if (st === 'q_special' && p.qSpecial && p.qSpecial.id === 'nobody_stasis') {
      blendSpeed = 32.0;
      glitchBoost = 1.6;
      const qt = p.qSpecial.timer;
      const beat = Math.floor(qt * 5.0) % 2;
      targetPelvisY = 0.72; spineRx = 0.36; chestRy = beat === 0 ? 0.86 : -0.86;
      rShX = -1.46; rShZ = beat === 0 ? 0.86 : -0.94; rElX = -0.10; wRoll = beat === 0 ? 1.22 : -1.22;
      lShX = -1.46; lShZ = beat === 0 ? -0.94 : 0.86; lElX = -0.10; wRollL = beat === 0 ? -1.22 : 1.22;
      emitTrail = qt >= 0.16 && qt <= 1.95; trailColor = 0x62f4ff;
    } else if (st === 'attack' && p.move) {
      blendSpeed = 30.0;
      const mv = p.move;
      const sEnd = mv.startup, aEnd = sEnd + mv.active, rEnd = aEnd + mv.recovery;
      trailColor = mv.trailColor || 0x2beaff;

      if (mv.id === 'slash1') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.89, 0.80, u); pelvisRy = -0.30 * u; chestRy = lerp(-0.20, -0.60, u);
          rShX = lerp(-0.46, -1.28, u); rShZ = lerp(-0.24, -0.88, u); rElX = -0.50; wPitch = 0.16; wRoll = -1.16;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.79; spineRx = 0.24; pelvisRy = lerp(-0.30, 0.36, u); chestRy = lerp(-0.60, 0.54, u);
          rShX = -1.42; rShZ = lerp(-0.88, 0.70, u); rElX = -0.12; wPitch = -0.04; wRoll = lerp(-1.16, 1.12, u);
          lShX = -1.05; lShZ = lerp(0.75, 0.15, u); lElX = -0.35; wPitchL = -0.25; wRollL = 0.65;
          rThighX = -0.44; rKneeX = 0.56; lThighX = 0.38; emitTrail = true;
        } else {
          blendSpeed = 14.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.79, 0.89, u); chestRy = lerp(0.54, -0.22, u);
          rShX = lerp(-1.42, -0.46, u); rShZ = lerp(0.70, -0.24, u); wPitch = lerp(-0.04, -0.84, u);
        }
      } else if (mv.id === 'slash2') {
        if (mv.verticalChop) {
          // White Snake Hit 2: Crisp Vertical Overhead Scythe Chop!
          if (t < sEnd) {
            const u = Ease.outCubic(t / Math.max(0.04, sEnd));
            targetPelvisY = lerp(basePelvisY, basePelvisY - 0.08, u); spineRx = -0.20 * u; chestRy = 0;
            rShX = lerp(-0.58, -2.78, u); rShZ = -0.12; rElX = -0.26; wPitch = -0.28; wRoll = 0;
          } else if (t < aEnd) {
            const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
            targetPelvisY = lerp(basePelvisY - 0.08, basePelvisY - 0.22, u); spineRx = lerp(-0.20, 0.48, u);
            rShX = lerp(-2.78, -0.44, u); rElX = -0.08; wPitch = lerp(-0.28, 0.48, u); wRoll = 0;
            emitTrail = true;
          } else {
            blendSpeed = 11.0;
            const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
            rShX = lerp(-0.44, -0.58, u); spineRx = lerp(0.48, 0.08, u);
          }
        } else if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = 0.80; pelvisRy = 0.28 * u; chestRy = 0.56 * u;
          rShX = -1.20; rShZ = lerp(0.2, 0.78, u); rElX = -0.46; wPitch = 0.12; wRoll = 1.18;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.81; spineRx = 0.22; pelvisRy = lerp(0.28, -0.34, u); chestRy = lerp(0.56, -0.56, u);
          rShX = -1.38; rShZ = lerp(0.78, -0.92, u); rElX = -0.12; wPitch = -0.05; wRoll = lerp(1.18, -1.16, u);
          lShX = -1.42; lShZ = lerp(0.92, -0.68, u); lElX = -0.12; wPitchL = -0.04; wRollL = lerp(1.14, -1.10, u);
          emitTrail = true;
        } else {
          blendSpeed = 14.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.81, 0.89, u); chestRy = lerp(-0.56, -0.22, u);
          rShX = lerp(-1.38, -0.46, u); rShZ = lerp(-0.92, -0.24, u);
        }
      } else if (mv.id === 'slash3') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.84, 0.73, u); spineRx = 0.30; chestRy = lerp(-0.3, -0.82, u);
          rShX = -0.32; rShZ = -0.64; rElX = -0.42; wPitch = -0.15;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = lerp(0.73, 0.94, u); spineRx = lerp(0.30, -0.08, u); chestRy = lerp(-0.82, 0.68, u);
          rShX = lerp(-0.32, -2.46, u); rShZ = lerp(-0.64, 0.52, u); rElX = -0.12; wPitch = -0.24;
          emitTrail = true;
        } else {
          blendSpeed = 14.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.94, 0.89, u); chestRy = lerp(0.68, -0.22, u);
          rShX = lerp(-2.46, -0.46, u); rShZ = lerp(0.52, -0.24, u);
        }
      } else if (mv.id === 'slash4') {
        // 4th Hit Flashy 360° Low Cyber Spin-Slash radiating cyan glitch sparks!
        glitchBoost = 1.25;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.86, 0.68, u); spineRx = 0.38; chestRy = -0.72 * u;
          rShX = -1.36; rShZ = -0.98; rElX = -0.22; wPitch = -0.04; wRoll = -1.30;
        } else if (t < aEnd) {
          targetPelvisY = 0.70; spineRx = 0.34;
          rShX = -1.46; rShZ = -0.92; rElX = -0.08; wPitch = -0.02; wRoll = -1.32;
          lShX = -0.82; lShZ = 0.88; lElX = -0.35;
          rThighX = -0.58; rKneeX = 0.86; lThighX = 0.42; lKneeX = 0.52;
          emitTrail = true; trailColor = 0x62f4ff;
        } else {
          blendSpeed = 13.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.70, 0.89, u); spineRx = lerp(0.34, 0.14, u);
          rShX = lerp(-1.46, -0.46, u); rShZ = lerp(-0.92, -0.24, u);
        }
      } else if (mv.id === 'thrust') {
        // Blink Thrust: ultra-sharp forward cyber-pierce lunge!
        glitchBoost = 0.9;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.72, u); spineRx = lerp(0.10, 0.34, u); chestRy = lerp(-0.18, -0.76, u);
          rShX = -0.42; rElX = -1.28; wPitch = 0.12;
          rThighX = -0.48; rKneeX = 0.68; lThighX = 0.48;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = 0.70; spineRx = 0.44; chestRy = lerp(-0.76, 0.28, u);
          rShX = lerp(-0.42, -1.56, u); rElX = lerp(-1.28, -0.04, u); wPitch = 0.0;
          rThighX = -0.72; rKneeX = 0.80; lThighX = 0.64; lKneeX = 0.20;
          emitTrail = true; trailColor = 0x80f8ff;
        } else {
          blendSpeed = 14.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.70, 0.89, u); spineRx = lerp(0.44, 0.14, u);
          rShX = lerp(-1.56, -0.46, u); rElX = lerp(-0.04, -0.78, u);
        }
      } else if (mv.id === 'heavy') {
        // Volt Cross-Cleave: cyan-white overcharge glint -> explosive diagonal overhead cleave!
        glitchBoost = 1.15;
        if (t < sEnd) {
          const u = Ease.outCubic(t / sEnd);
          targetPelvisY = lerp(0.88, 0.72, u); spineRx = lerp(0.10, -0.14, u); chestRy = -0.35 * u;
          rShX = lerp(-0.46, -2.80, u); rShZ = -0.12; rElX = -0.40;
          lShX = lerp(-0.58, -2.68, u); lShZ = -0.14; lElX = -0.48;
          wPitch = lerp(-0.84, -0.44, u);
          if (u > 0.28) { glintColor = [0.65, 2.75, 3.6]; glintOpacity = 0.85 + Math.sin(time * 38) * 0.15; }
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          targetPelvisY = lerp(0.72, 0.64, u); spineRx = lerp(-0.14, 0.48, u); chestRy = lerp(-0.35, 0.42, u);
          rShX = lerp(-2.80, -0.50, u); rShZ = lerp(-0.12, 0.36, u); rElX = -0.06;
          lShX = lerp(-2.68, -0.58, u); lElX = -0.14; wPitch = -0.40;
          emitTrail = true; trailColor = 0x90faff;
        } else {
          blendSpeed = 12.0;
          const u = Ease.outCubic((t - aEnd) / (rEnd - aEnd));
          targetPelvisY = lerp(0.64, 0.89, u); spineRx = lerp(0.48, 0.14, u);
          rShX = lerp(-0.50, -0.46, u); lShX = lerp(-0.58, -0.58, u);
        }
      } else if (mv.id === 'air_slash') {
        if (t < sEnd) {
          spineRx = 0.18; chestRy = -0.95; rShX = -2.28; rShZ = -0.68;
        } else if (t < aEnd) {
          const u = Ease.inQuart((t - sEnd) / mv.active);
          spineRx = 0.34; chestRy = lerp(-0.95, 0.96, u);
          rShX = lerp(-2.28, -0.54, u); rShZ = lerp(-0.68, 0.78, u); rElX = -0.10;
          emitTrail = true;
        }
      } else if (mv.id === 'plunge_heavy') {
        glitchBoost = 1.0;
        if (!p.plungeLanded) {
          spineRx = -0.14;
          rShX = -2.86; rShZ = 0.12; rElX = -0.36;
          lShX = -2.76; lShZ = -0.14; lElX = -0.42; wPitch = -0.40;
          glintColor = [0.65, 2.75, 3.6]; glintOpacity = 0.88; emitTrail = true;
        } else {
          const lt = p.plungeLandTimer || 0;
          targetPelvisY = lt < 0.15 ? 0.62 : lerp(0.62, 0.89, clamp((lt - 0.15) / 0.34, 0, 1));
          spineRx = lt < 0.15 ? 0.52 : lerp(0.52, 0.14, clamp((lt - 0.15) / 0.34, 0, 1));
          rShX = lt < 0.15 ? -0.48 : -0.46; lShX = lt < 0.15 ? -0.54 : -0.58;
          emitTrail = lt < 0.16;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    // Continuous 360° spin for Slash4 (NO quaternion flip!)
    if (st === 'attack' && p.move && p.move.id === 'slash4' && t >= p.move.startup && t < p.move.startup + p.move.active) {
      const sp = clamp((t - p.move.startup) / p.move.active, 0, 1);
      rig.pelvis.rotation.set(0.14, sp * Math.PI * 2, 0);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    }

    slerpJoint(rig.spine, spineRx, spineRy, spineRz, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, chestRz, alpha);
    slerpJoint(rig.neck, neckRx, neckRy, 0, alpha);
    slerpJoint(rig.head, headRx, headRy, 0, alpha);

    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitchL, wYawL, wRollL, alpha);

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // Subtle periodic digital glitch offset on floating red Ø face glyph (left visor +X)!
    if (rig.faceGlyph) {
      const tick = Math.floor(time * 18);
      const jitter = (tick % 9 === 0) ? Math.sin(tick * 13.7) * 0.014 : 0;
      rig.faceGlyph.position.x = 0.034 + jitter;
      rig.faceGlyph.position.y = 0.028 + ((tick % 17 === 0) ? 0.005 : 0);
    }

    // Digital Glitch Dispersion Trail: 20 flickering cyan & black pixel cubes around helmet, shoulder & katana!
    if (rig.glitchCubes) {
      const count = rig.glitchCount || 20;
      const gDummy = this._glitchDummy;
      const activeRatio = clamp(0.45 + glitchBoost * 0.55 + (speed > 2 ? 0.2 : 0), 0.45, 1.0);
      for (let i = 0; i < count; i++) {
        const phase = time * (5.5 + (i % 5) * 1.4) + i * 2.13;
        const flicker = Math.sin(phase * 2.1) > (1.0 - activeRatio * 1.75);
        if (!flicker || st === 'dead') {
          gDummy.scale.set(0, 0, 0);
        } else {
          const anchor = i % 3; // 0: helmet edge, 1: left shoulder/back, 2: katana/waist wake
          const spread = 1.0 + glitchBoost * 0.95;
          let gx, gy, gz;
          if (anchor === 0) {
            gx = -0.14 - (Math.sin(phase) * 0.14 + 0.08) * spread;
            gy = 1.54 + Math.cos(phase * 1.3) * 0.16;
            gz = -0.14 - Math.abs(Math.sin(phase * 0.8)) * 0.24 * spread;
          } else if (anchor === 1) {
            gx = (i % 2 === 0 ? 1 : -1) * (0.28 + Math.sin(phase * 1.1) * 0.18) * spread;
            gy = 1.18 + Math.cos(phase) * 0.26;
            gz = -0.22 - Math.abs(Math.cos(phase * 0.9)) * 0.34 * spread;
          } else {
            gx = -0.30 + Math.sin(phase * 1.7) * 0.32 * spread;
            gy = 0.72 + Math.cos(phase * 1.2) * 0.34;
            gz = -0.16 - ((phase % 1.0) * 0.58 * spread);
          }
          const sc = (0.55 + ((i * 7) % 10) * 0.08) * (1.0 + glitchBoost * 0.35);
          gDummy.position.set(gx, gy, gz);
          gDummy.rotation.set(phase * 0.4, phase * 0.7, 0);
          gDummy.scale.set(sc, sc, sc);
        }
        gDummy.updateMatrix();
        rig.glitchCubes.setMatrixAt(i, gDummy.matrix);
      }
      rig.glitchCubes.instanceMatrix.needsUpdate = true;
    }

    rig.glintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
    rig.glintMat.opacity = glintOpacity;
    if (rig.leftGlintMat) {
      rig.leftGlintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
      rig.leftGlintMat.opacity = glintOpacity;
    }

    rig.root.updateMatrixWorld(true);
    return { emitTrail, emitTrailL: emitTrail, trailColor, trailColorL: trailColor, footPlant };
  }

  /* ========================================================================
     6. Boss #3 — "Vardar" (Dual-Form Animator:
        Phase I: Dark Cloaked Plasma Lord w/ 7-Panel Matte Cloak & 2.45 m Red Sword
        Phase II: Towering 3.45 m Scale-Armored Sentinel Mech w/ Glowing Rib
                  Vents, Left-Arm Scale Shield, 3.85 m Colossal Sword & Sweeping
                  Hyperion Beam Laser + 5 Orbiting Hexagonal Crimson Aura Shields!)
     ======================================================================== */
  updateVardar(b, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(b.x, b.y || 0, b.z);
    rig.root.rotation.y = b.yaw;

    const isP2 = b.phase >= 2;
    const morph = b.morphProgress !== undefined ? b.morphProgress : (isP2 ? 1.0 : 0.0);
    const showP2Visual = morph >= 0.45;

    // Smooth non-popping Phase I (2.55 m) -> Phase II (3.45 m) height & sword reach lerp!
    const targetScale = b.visualScale || (isP2 ? 3.45 / 2.45 : 2.55 / 2.45);
    this.vardarScale = snap
      ? targetScale
      : this.vardarScale + (targetScale - this.vardarScale) * Math.min(1, (dt || 0.016) * 4.2);
    if (rig.rigScaleGroup) rig.rigScaleGroup.scale.setScalar(this.vardarScale);

    // Toggle Phase I vs Phase II visual mesh layers cleanly inside the 2.4 s energy burst!
    if (rig.p1Parts) for (const o of rig.p1Parts) o.visible = !showP2Visual;
    if (rig.p2Parts) for (const o of rig.p2Parts) o.visible = showP2Visual;
    if (rig.bladeTip) rig.bladeTip.position.y = showP2Visual ? 2.78 : 2.16;
    if (rig.leftBladeTip) rig.leftBladeTip.position.y = showP2Visual ? 2.78 : 2.16;

    if (rig.dropShadow) {
      const ds = 1.0 + (this.vardarScale - 2.55 / 2.45) * 0.95;
      rig.dropShadow.position.set(b.x, 0.022, b.z);
      rig.dropShadow.scale.set(ds, ds, 1);
    }

    const flashHex = b.hitFlash > 0 ? 0x5c1824 : 0x000000;
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    // Phase II Sentinel Glowing Chest Rib Vents & Eye Slits (Ice-White -> Incandescent #FF3B24 on Hyperion Laser!)
    if (rig.matVent && rig.matSentinelEye) {
      const pulse = Math.sin(time * 6.5) * 0.20;
      if (b.laserActive) {
        rig.matVent.color.setRGB(4.4, 0.72, 0.38);
        rig.matSentinelEye.color.setRGB(4.6, 0.85, 0.45);
      } else if (b.laserCharging) {
        const ch = clamp(b.laserChargeProgress || 0, 0, 1);
        rig.matVent.color.setRGB(lerp(1.6, 4.2, ch), lerp(1.9, 0.65, ch), lerp(2.2, 0.36, ch));
        rig.matSentinelEye.color.setRGB(lerp(2.4, 4.4, ch), lerp(1.8, 0.55, ch), lerp(1.2, 0.34, ch));
      } else if (b.overheatSteam) {
        const fl = 0.75 + Math.sin(time * 24) * 0.25;
        rig.matVent.color.setRGB(2.1 * fl, 0.65 * fl, 0.32 * fl);
        rig.matSentinelEye.color.setRGB(1.4, 0.9, 0.65);
      } else {
        rig.matVent.color.setRGB(1.35 + pulse, 1.78 + pulse, 2.25);
        rig.matSentinelEye.color.setRGB(2.5 + pulse, 1.85, 1.15);
      }
    }

    const speed = Math.hypot(b.vx, b.vz);
    this.updateSprings(b.vx, b.vz, b.yaw, windX, windZ, dt || 0.016);

    const st = b.state;
    const t = b.stateTimer;
    const m = b.moveId;
    const tm = b.moveTimings || {};
    const inAttack = (st === 'attack');
    const smooth = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };

    let footPlant = false;
    if (!inAttack && (st === 'idle' || st === 'intro') && speed > 0.20 && dt > 0) {
      this.stridePhase += speed * dt * (isP2 ? 1.85 : 2.15);
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    // Strict animation priority: NEVER apply idle breathing or stride bobbing during attack states!
    const breathe = inAttack ? 0 : Math.sin(time * 2.1) * 0.018;
    let targetPelvisY = 1.18 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.05, spineRy = -0.10;
    let chestRx = 0.04, chestRy = -0.16;
    let headRx = 0.0, headRy = 0.0;

    // Clavicle elevation/roll keeps shoulder sockets seamlessly attached during wide coils & overhead raises!
    let rClavZ = 0, lClavZ = 0;
    let rShX = -0.58, rShY = 0.12, rShZ = -0.28, rElX = -0.62;
    let lShX = showP2Visual ? -0.96 : -0.44, lShY = showP2Visual ? -0.42 : -0.20, lShZ = showP2Visual ? 0.34 : 0.22, lElX = showP2Visual ? -0.95 : -0.58;
    let wPitch = -1.04, wYaw = 0, wRoll = 0.12;

    let rThighX = -0.14, rKneeX = 0.22, rAnkleX = -0.08;
    let lThighX = 0.16, lKneeX = 0.22, lAnkleX = -0.06;

    let blendSpeed = 12.0;
    let emitTrail = false;
    let trailColor = showP2Visual ? 0xff4238 : 0xff2846;
    let glintOpacity = 0;
    let glintScale = showP2Visual ? 0.48 : 0.42;
    let glintColor = [2.4, 0.56, 0.62];

    if (!inAttack && (st === 'idle' || st === 'intro') && speed > 0.20) {
      const amp = clamp(speed / 3.4, 0.24, 1.0);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY -= 0.02 - Math.abs(c) * 0.042 * amp;
      pelvisRy = s * 0.12 * amp;
      rThighX = -s * 0.46 * amp; rKneeX = Math.max(0.10, c * 0.54 * amp + 0.18); rAnkleX = -rKneeX * 0.24;
      lThighX = s * 0.46 * amp;  lKneeX = Math.max(0.10, -c * 0.54 * amp + 0.18); lAnkleX = -lKneeX * 0.24;
    }

    if (st === 'dead') {
      blendSpeed = 6.0;
      const df = Ease.outCubic(clamp(t / 1.4, 0, 1));
      targetPelvisY = lerp(1.18, 0.42, df);
      spineRx = lerp(0.06, 0.78, df); headRx = 0.48 * df;
      rThighX = -1.0 * df; rKneeX = 1.65 * df; lThighX = 0.55 * df; lKneeX = 1.35 * df;
      rShX = -0.68; wPitch = 0.65;
    } else if (st === 'stagger' || st === 'deathblow_victim') {
      blendSpeed = 14.0;
      targetPelvisY = 0.68; spineRx = 0.42; headRx = 0.42;
      rThighX = -0.96; rKneeX = 1.65; lThighX = 0.48; lKneeX = 1.25;
      rShX = -0.78; rShZ = -0.42; wPitch = 0.72;
      lShX = -0.42; lShZ = 0.52; lElX = -0.52;
    } else if (st === 'phase2_transition') {
      blendSpeed = 11.0;
      if (t < 0.95) {
        const u = Ease.outCubic(t / 0.95);
        targetPelvisY = lerp(1.18, 0.86, u);
        spineRx = lerp(0.06, 0.44, u); headRx = 0.28 * u;
        rShX = -1.18; rShZ = -0.25; rElX = -0.40; wPitch = 0.65;
        lShX = -1.18; lShZ = 0.25; lElX = -0.52;
      } else {
        const u = Ease.outCubic(clamp((t - 0.95) / 1.10, 0, 1));
        targetPelvisY = lerp(0.86, 1.22, u);
        spineRx = lerp(0.44, -0.20, u); headRx = lerp(0.28, -0.24, u);
        rClavZ = 0.16 * u; lClavZ = -0.16 * u;
        rShX = lerp(-1.18, -2.05, u); rShZ = lerp(-0.25, -0.82, u); rElX = -0.24; wPitch = lerp(0.65, -0.75, u);
        lShX = lerp(-1.18, -1.75, u); lShZ = lerp(0.25, 0.78, u); lElX = -0.42;
        emitTrail = u > 0.25;
      }
    } else if (st === 'attack') {
      // Explicit 4-Stage Readable Swing Choreography on EVERY Vardar Attack:
      // 1) Big Wide Wind-Up (outCubic) -> 2) Peak Coil Freeze Tell w/ tremor -> 3) Visible 10-13 Frame Whip (smoothstep!) -> 4) 0.22s Follow-Through Hold + Recovery Settle
      blendSpeed = 18.0;
      const trem = Math.sin(time * 44) * 0.032;

      if (m === 'crimson_sweep' || m === 'turn_sweep') {
        const h1Hold = tm.hold1 || (tm.w1 * 0.62);
        const h2Hold = tm.hold2 || (tm.w2 ? (tm.h1End + (tm.w2 - tm.h1End) * 0.55) : 0);
        const h3Hold = tm.hold3 || (tm.w3 ? (tm.h2End + (tm.w3 - tm.h2End) * 0.55) : 0);
        const h4Hold = tm.hold4 || (tm.w4 ? (tm.h3End + (tm.w4 - tm.h3End) * 0.55) : 0);
        const fin4 = b.moveOpts ? b.moveOpts.finisher4 : 'overhead';

        if (t < h1Hold) {
          // Hit 1 Stage 1: Wide horizontal right coil!
          const u = Ease.outCubic(clamp(t / Math.max(0.05, h1Hold), 0, 1));
          targetPelvisY = lerp(1.18, 1.04, u);
          spineRx = lerp(0.05, 0.14, u); chestRy = lerp(-0.16, -1.04, u);
          rClavZ = lerp(0, 0.16, u);
          rShX = lerp(-0.58, -1.46, u); rShZ = lerp(-0.28, -1.16, u); rElX = lerp(-0.62, -0.26, u);
          wPitch = lerp(-1.04, -0.06, u); wRoll = lerp(0.12, -1.32, u);
          lShX = showP2Visual ? -0.98 : -0.62; lShZ = 0.48;
          rThighX = -0.34 * u; rKneeX = 0.46 * u + 0.18; lThighX = 0.30 * u;
        } else if (t < tm.w1) {
          // Hit 1 Stage 2: Peak Right Coil Hold!
          targetPelvisY = 1.04; spineRx = 0.14; chestRy = -1.04 + trem;
          rClavZ = 0.16; rShX = -1.46; rShZ = -1.16 + trem; rElX = -0.26;
          wPitch = -0.06; wRoll = -1.32 + trem;
          lShX = showP2Visual ? -0.98 : -0.62; lShZ = 0.48;
          rThighX = -0.34; rKneeX = 0.64; lThighX = 0.30;
          glintOpacity = 0.34;
        } else if (t < tm.h1End) {
          // Hit 1 Stage 3: Smooth R->L Horizontal Whip!
          blendSpeed = 38.0;
          const u = smooth((t - tm.w1) / Math.max(0.05, tm.h1End - tm.w1));
          targetPelvisY = 1.00; spineRx = 0.26; chestRy = lerp(-1.04, 1.02, u);
          rClavZ = lerp(0.16, -0.08, u);
          rShX = -1.50; rShZ = lerp(-1.16, 0.96, u); rElX = -0.10;
          wPitch = -0.04; wRoll = lerp(-1.32, 1.28, u);
          rThighX = lerp(-0.34, 0.22, u); lThighX = lerp(0.30, -0.38, u); lKneeX = 0.56;
          emitTrail = true;
        } else if (tm.w2 && t < h2Hold) {
          const u = Ease.outCubic(clamp((t - tm.h1End) / Math.max(0.05, h2Hold - tm.h1End), 0, 1));
          targetPelvisY = 1.02; spineRx = 0.18; chestRy = lerp(1.02, 1.08, u);
          rShX = -1.44; rShZ = lerp(0.96, 1.04, u); rElX = lerp(-0.10, -0.30, u);
          wPitch = -0.06; wRoll = lerp(1.28, 1.34, u);
        } else if (tm.w2 && t < tm.w2) {
          targetPelvisY = 1.02; spineRx = 0.18; chestRy = 1.08 + trem;
          rShX = -1.44; rShZ = 1.04 + trem; rElX = -0.30;
          wPitch = -0.06; wRoll = 1.34 + trem;
          glintOpacity = 0.36;
        } else if (tm.h2End && t < tm.h2End) {
          // Hit 2 Stage 3: Snappy L->R Return Whip!
          blendSpeed = 38.0;
          const u = smooth((t - tm.w2) / Math.max(0.05, tm.h2End - tm.w2));
          targetPelvisY = 1.00; spineRx = 0.26; chestRy = lerp(1.08, -1.04, u);
          rClavZ = lerp(-0.08, 0.18, u);
          rShX = -1.50; rShZ = lerp(1.04, -1.16, u); rElX = -0.10;
          wPitch = -0.04; wRoll = lerp(1.34, -1.30, u);
          emitTrail = true;
        } else if (tm.w3 && t < h3Hold) {
          // Hit 3 Stage 1: Diagonal Rising Cross-Cut low-right coil!
          const u = Ease.outCubic(clamp((t - tm.h2End) / Math.max(0.05, h3Hold - tm.h2End), 0, 1));
          targetPelvisY = lerp(1.00, 0.92, u); spineRx = lerp(0.24, 0.36, u); chestRy = lerp(-1.04, -0.92, u);
          rShX = lerp(-1.50, -0.38, u); rShZ = lerp(-1.16, -0.92, u); rElX = -0.26;
          wPitch = lerp(-0.04, 0.36, u); wRoll = lerp(-1.30, -0.68, u);
        } else if (tm.w3 && t < tm.w3) {
          targetPelvisY = 0.92; spineRx = 0.36; chestRy = -0.92 + trem;
          rShX = -0.38; rShZ = -0.92 + trem; rElX = -0.26; wPitch = 0.36; wRoll = -0.68;
          glintOpacity = 0.38;
        } else if (tm.h3End && t < tm.h3End) {
          // Hit 3 Stage 3: Smooth Diagonal Rising Cross-Cut (low-right -> high-left!)
          blendSpeed = 38.0;
          const u = smooth((t - tm.w3) / Math.max(0.05, tm.h3End - tm.w3));
          targetPelvisY = lerp(0.92, 1.18, u); spineRx = lerp(0.36, -0.16, u); chestRy = lerp(-0.92, 0.92, u);
          rClavZ = lerp(0.05, 0.22, u);
          rShX = lerp(-0.38, -2.30, u); rShZ = lerp(-0.92, 0.84, u); rElX = -0.10;
          wPitch = lerp(0.36, -0.32, u); wRoll = lerp(-0.68, 0.72, u);
          emitTrail = true;
        } else if (tm.w4 && t < h4Hold) {
          // Hit 4 Stage 1: Delayed Overhead Raise OR Low-Crouch Spin Coil!
          const u = Ease.outCubic(clamp((t - tm.h3End) / Math.max(0.05, h4Hold - tm.h3End), 0, 1));
          if (fin4 === 'overhead') {
            targetPelvisY = lerp(1.18, 1.06, u); spineRx = lerp(-0.16, -0.20, u); chestRy = lerp(0.92, -0.10, u);
            rClavZ = 0.24; lClavZ = -0.18 * u;
            rShX = lerp(-2.30, -2.62, u); rShZ = lerp(0.84, -0.18, u); rElX = -0.24;
            lShX = lerp(showP2Visual ? -0.96 : -0.44, -2.26, u); lShZ = 0.18;
            wPitch = -0.22; wRoll = lerp(0.72, 0, u);
          } else {
            // Low-Crouch Advancing Spin Sweep coil!
            targetPelvisY = lerp(1.18, 0.84, u); spineRx = lerp(-0.16, 0.42, u); chestRy = lerp(0.92, -1.06, u);
            rShX = lerp(-2.30, -1.46, u); rShZ = lerp(0.84, -1.16, u); rElX = -0.18;
            wPitch = -0.04; wRoll = lerp(0.72, -1.34, u);
            rThighX = -0.56 * u; rKneeX = 0.82 * u + 0.18; lThighX = 0.48 * u;
          }
        } else if (tm.w4 && t < tm.w4) {
          if (fin4 === 'overhead') {
            targetPelvisY = 1.06; spineRx = -0.20; chestRy = -0.10;
            rClavZ = 0.24; lClavZ = -0.18; rShX = -2.62 + trem; rShZ = -0.18; rElX = -0.24;
            lShX = -2.26 + trem; lShZ = 0.18; wPitch = -0.22 + trem; wRoll = 0;
            glintColor = [2.8, 0.72, 0.52]; glintOpacity = 0.40;
          } else {
            targetPelvisY = 0.84; spineRx = 0.42; chestRy = -1.06 + trem;
            rShX = -1.46; rShZ = -1.16 + trem; rElX = -0.18; wPitch = -0.04; wRoll = -1.34;
            rThighX = -0.56; rKneeX = 1.00; lThighX = 0.48;
            glintColor = [2.8, 0.52, 0.62]; glintOpacity = 0.38;
          }
        } else if (tm.h4End && t < tm.h4End) {
          blendSpeed = 40.0;
          const u = smooth((t - tm.w4) / Math.max(0.05, tm.h4End - tm.w4));
          if (fin4 === 'overhead') {
            targetPelvisY = lerp(1.06, 0.84, u); spineRx = lerp(-0.20, 0.52, u); chestRy = lerp(-0.10, 0.20, u);
            rClavZ = lerp(0.24, -0.06, u);
            rShX = lerp(-2.62, -0.38, u); rShZ = -0.14; rElX = -0.10;
            lShX = lerp(-2.26, -0.58, u); wPitch = lerp(-0.22, 0.52, u); wRoll = 0;
          } else {
            // Full 360° Low-Crouch Advancing Spin Sweep (outstretched blade sweeps a huge crimson ring!)
            targetPelvisY = 0.84; spineRx = 0.40;
            pelvisRy = normalizeAngle(u * Math.PI * 2);
            chestRy = 0.35;
            rShX = -1.52; rShZ = -0.96; rElX = -0.08; wPitch = -0.02; wRoll = -1.36;
            rThighX = -0.58; rKneeX = 0.96; lThighX = 0.52;
          }
          emitTrail = true;
        } else {
          // Stage 4: 0.24 s Follow-Through Hold -> Smooth Recovery Settle!
          const recT = t - (tm.recStart || tm.h1End);
          if (recT < 0.24) {
            blendSpeed = 16.0;
            if (tm.h4End && fin4 === 'overhead') {
              targetPelvisY = 0.86; spineRx = 0.48; chestRy = 0.20;
              rShX = -0.40; rShZ = -0.14; rElX = -0.12; wPitch = 0.54; wRoll = 0;
            } else if (tm.h4End) {
              targetPelvisY = 0.92; spineRx = 0.32; chestRy = 0.96;
              rShX = -1.44; rShZ = 0.92; rElX = -0.14; wPitch = -0.04; wRoll = 1.24;
            } else if (tm.h3End) {
              targetPelvisY = 1.14; spineRx = -0.10; chestRy = 0.86;
              rShX = -2.18; rShZ = 0.78; rElX = -0.14; wPitch = -0.26; wRoll = 0.65;
            } else {
              targetPelvisY = 1.02; spineRx = 0.22; chestRy = 0.96;
              rShX = -1.42; rShZ = 0.92; rElX = -0.14; wPitch = -0.04; wRoll = 1.24;
            }
          } else {
            blendSpeed = 7.5;
            targetPelvisY = 1.12; spineRx = 0.14;
          }
        }
      } else if (m === 'overhead_cleave') {
        const holdS = tm.holdStart || (tm.wind * 0.65);
        if (t < holdS) {
          // Stage 1: Wide Two-Handed Overhead Raise (arms angled cleanly outside helmet — zero clipping/detached spheres!)
          const u = Ease.outCubic(clamp(t / Math.max(0.05, holdS), 0, 1));
          targetPelvisY = lerp(1.18, 1.06, u); spineRx = lerp(0.05, -0.18, u);
          rClavZ = lerp(0, 0.24, u); lClavZ = lerp(0, -0.20, u);
          rShX = lerp(-0.58, -2.62, u); rShZ = lerp(-0.28, -0.18, u); rElX = lerp(-0.62, -0.26, u);
          lShX = lerp(showP2Visual ? -0.96 : -0.44, -2.28, u); lShZ = lerp(0.24, 0.18, u); lElX = -0.38;
          wPitch = lerp(-1.04, -0.22, u); wRoll = 0;
          rThighX = -0.28 * u; rKneeX = 0.36 * u + 0.18;
        } else if (t < tm.wind) {
          // Stage 2: 0.24 s Clear Overhead Freeze Tell w/ blade tremor & compact hilt glint!
          targetPelvisY = 1.06; spineRx = -0.18;
          rClavZ = 0.24; lClavZ = -0.20;
          rShX = -2.62 + trem; rShZ = -0.18; rElX = -0.26;
          lShX = -2.28 + trem; lShZ = 0.18; lElX = -0.38;
          wPitch = -0.22 + trem; wRoll = 0;
          rThighX = -0.28; rKneeX = 0.54;
          glintColor = [2.6, 0.58, 0.50]; glintOpacity = 0.38;
        } else if (t < tm.actEnd) {
          // Stage 3: 12-Frame Heavy Overhead Cleave Whip!
          blendSpeed = 38.0;
          const u = smooth((t - tm.wind) / Math.max(0.05, tm.actEnd - tm.wind));
          targetPelvisY = lerp(1.06, 0.84, u); spineRx = lerp(-0.18, 0.52, u);
          rClavZ = lerp(0.24, -0.06, u); lClavZ = lerp(-0.20, 0.04, u);
          rShX = lerp(-2.62, -0.38, u); rShZ = -0.14; rElX = -0.10;
          lShX = lerp(-2.28, -0.58, u); lShZ = 0.24; lElX = -0.22;
          wPitch = lerp(-0.22, 0.52, u); wRoll = 0;
          rThighX = -0.46; rKneeX = 0.72; lThighX = 0.42;
          emitTrail = true;
        } else {
          // Stage 4: 0.26 s Ground-Planted Follow-Through Hold -> Calm Recovery!
          const recT = t - tm.actEnd;
          if (recT < 0.26) {
            blendSpeed = 16.0;
            targetPelvisY = 0.86; spineRx = 0.48;
            rShX = -0.40; rShZ = -0.14; rElX = -0.12; wPitch = 0.54;
            lShX = -0.58; lShZ = 0.24; lElX = -0.26;
            rThighX = -0.46; rKneeX = 0.72; lThighX = 0.42;
          } else {
            blendSpeed = 7.0;
            targetPelvisY = 1.02; spineRx = 0.22; rShX = -0.62; wPitch = 0.24;
          }
        }
      } else if (m === 'advance_thrust') {
        // Deep-Crouch Dash Sign: Immediate -0.42 m hip drop (1.18 -> 0.76 m), 28° forward torso pitch, sword straight back PARALLEL to wet deck!
        if (t < tm.lockAt) {
          blendSpeed = 34.0;
          const u = Ease.outCubic(clamp(t / Math.max(0.08, tm.lockAt), 0, 1));
          targetPelvisY = lerp(1.18, 0.76, u); // exact -0.42 m deep crouch body drop!
          spineRx = lerp(0.05, 0.49, u);       // ~28° aggressive forward lean!
          chestRy = lerp(-0.16, -0.82, u);
          headRx = lerp(0, -0.34, u);          // head tucked forward toward target!
          rClavZ = lerp(0, 0.12, u);
          // Sword arm pulled STRAIGHT BACK parallel to the wet rooftop deck!
          rShX = lerp(-0.58, 1.18, u); rShZ = lerp(-0.28, -0.42, u); rElX = lerp(-0.62, -0.10, u);
          wPitch = lerp(-1.04, -0.18, u); wRoll = lerp(0.12, -0.14, u);
          lShX = showP2Visual ? -1.14 : -1.32; lShZ = 0.34; lElX = -0.68;
          rThighX = lerp(-0.14, -0.82, u); rKneeX = lerp(0.22, 1.24, u);
          lThighX = lerp(0.16, 0.68, u); lKneeX = lerp(0.22, 0.74, u);
          glintOpacity = u * 0.28;
        } else if (t < tm.wind) {
          // Locked Deep Crouch (t - 0.22s P1 / t - 0.20s P2): compact crisp crimson-white CROSS-STAR hilt flash!
          blendSpeed = 28.0;
          targetPelvisY = 0.76; spineRx = 0.50; chestRy = -0.82 + trem; headRx = -0.34;
          rClavZ = 0.12; rShX = 1.18 + trem; rShZ = -0.42; rElX = -0.10;
          wPitch = -0.18; wRoll = -0.14;
          lShX = showP2Visual ? -1.14 : -1.32; lShZ = 0.34; lElX = -0.68;
          rThighX = -0.82; rKneeX = 1.24; lThighX = 0.68; lKneeX = 0.74;
          glintColor = [3.6, 2.5, 2.6];
          glintScale = showP2Visual ? 0.88 : 0.78;
          glintOpacity = 0.96;
        } else if (t < tm.actEnd) {
          // Visible High-Speed Dash Thrust (full forward spear extension!)
          blendSpeed = 40.0;
          const u = smooth((t - tm.wind) / Math.max(0.05, tm.actEnd - tm.wind));
          targetPelvisY = 0.84; spineRx = 0.48; chestRy = lerp(-0.82, 0.38, u); headRx = -0.26;
          rClavZ = -0.06;
          rShX = lerp(1.18, -1.56, u); rShZ = lerp(-0.42, -0.06, u); rElX = -0.06;
          wPitch = lerp(-0.18, 0.0, u); wRoll = 0;
          lShX = 0.45; lShZ = 0.64; lElX = -0.42;
          rThighX = -0.72; rKneeX = 0.88; lThighX = 0.64; lKneeX = 0.38;
          emitTrail = true;
        } else if (tm.revCoilEnd && t < tm.revCoilEnd) {
          // Phase II Sentinel Dash -> Immediate Reverse Cleave wide-left coil!
          blendSpeed = 24.0;
          targetPelvisY = 0.94; spineRx = 0.28; chestRy = 1.06 + (t >= tm.revHold ? trem : 0);
          rShX = -1.46; rShZ = 1.04; rElX = -0.28; wPitch = -0.06; wRoll = 1.32;
          if (t >= tm.revHold) glintOpacity = 0.38;
        } else if (tm.revHitEnd && t < tm.revHitEnd) {
          // Phase II Reverse Cleave 11-frame smooth L->R whip!
          blendSpeed = 38.0;
          const u = smooth((t - tm.revCoilEnd) / Math.max(0.05, tm.revHitEnd - tm.revCoilEnd));
          targetPelvisY = 0.94; spineRx = 0.30; chestRy = lerp(1.06, -1.04, u);
          rShX = -1.50; rShZ = lerp(1.04, -1.14, u); rElX = -0.10; wPitch = -0.04; wRoll = lerp(1.32, -1.28, u);
          emitTrail = true;
        } else {
          // Grounded 0.82 s Braking Slide/Skid Recovery!
          const recT = t - (tm.recStart || tm.actEnd);
          if (recT < 0.38) {
            blendSpeed = 14.0;
            if (tm.revHitEnd) {
              targetPelvisY = 0.98; spineRx = 0.24; chestRy = -0.96;
              rShX = -1.42; rShZ = -1.08; rElX = -0.14; wRoll = -1.22;
            } else {
              targetPelvisY = 0.82; spineRx = 0.42; chestRy = 0.34; headRx = -0.18;
              rShX = -1.42; rShZ = -0.08; rElX = -0.10; wPitch = 0.06; wRoll = 0;
              lShX = 0.38; lShZ = 0.62; lElX = -0.38;
              rThighX = -0.74; rKneeX = 0.98; lThighX = 0.52; lKneeX = 0.48;
            }
          } else {
            blendSpeed = 7.2;
            targetPelvisY = 1.08; spineRx = 0.16;
          }
        }
      } else if (m === 'orbital_laser_slam') {
        // Phase II Signature: High Overhead Colossal Sword Hoist -> Heavy Deck Slam -> Planted Channel -> 1.35s Steam Punish!
        if (t < tm.slamWind) {
          const u = Ease.outCubic(clamp(t / Math.max(0.08, tm.slamWind - 0.16), 0, 1));
          const hold = t >= tm.slamWind - 0.18;
          targetPelvisY = lerp(1.18, 1.04, u); spineRx = lerp(0.05, -0.20, u);
          rClavZ = lerp(0, 0.24, u); lClavZ = lerp(0, -0.20, u);
          rShX = lerp(-0.58, -2.62, u) + (hold ? trem : 0); rShZ = -0.18; rElX = -0.24;
          lShX = lerp(-0.96, -2.24, u) + (hold ? trem : 0); lShZ = 0.18; lElX = -0.34;
          wPitch = lerp(-1.04, -0.22, u); wRoll = 0;
          if (hold) { glintColor = [3.0, 0.55, 0.62]; glintOpacity = 0.42; }
        } else if (t < tm.slamWind + 0.22) {
          blendSpeed = 36.0;
          const u = smooth((t - tm.slamWind) / 0.22);
          targetPelvisY = lerp(1.04, 0.84, u); spineRx = lerp(-0.20, 0.52, u);
          rClavZ = lerp(0.24, -0.06, u);
          rShX = lerp(-2.62, -0.44, u); rShZ = -0.10; rElX = -0.12;
          lShX = lerp(-2.24, -0.82, u); lShZ = 0.26;
          wPitch = lerp(-0.22, 0.62, u); wRoll = 0;
          rThighX = -0.52; rKneeX = 0.78; lThighX = 0.42;
          emitTrail = true;
        } else if (t < tm.recStart) {
          // Planted blade buried in rooftop flagstones channeling the Orbital Laser Circles!
          blendSpeed = 10.0;
          targetPelvisY = 0.88 + Math.sin(time * 8.0) * 0.012;
          spineRx = 0.42; headRx = 0.18;
          rShX = -0.52; rShZ = -0.10; rElX = -0.16; wPitch = 0.64;
          lShX = -1.16; lShZ = 0.42; lElX = -0.78;
          rThighX = -0.52; rKneeX = 0.78; lThighX = 0.42;
        } else {
          // 1.35 s Chest-Vent Steam Punish Hunch!
          blendSpeed = 7.5;
          targetPelvisY = 0.86 + Math.sin(time * 6.0) * 0.016;
          spineRx = 0.44; headRx = 0.36;
          rShX = -0.66; rShZ = -0.48; rElX = -0.28; wPitch = 0.62;
          lShX = -0.54; lShZ = 0.60; lElX = -0.34;
        }
      } else if (m === 'shield_bash') {
        const holdS = tm.holdStart || (tm.wind * 0.62);
        if (t < holdS) {
          const u = Ease.outCubic(clamp(t / Math.max(0.05, holdS), 0, 1));
          targetPelvisY = lerp(1.18, 1.00, u); chestRy = lerp(-0.16, 0.78, u);
          lClavZ = -0.16 * u; lShX = -1.38; lShZ = 0.76; lElX = -0.78;
          rShX = -0.32; rShZ = -0.58;
        } else if (t < tm.wind) {
          targetPelvisY = 1.00; chestRy = 0.78 + trem;
          lClavZ = -0.16; lShX = -1.38; lShZ = 0.76 + trem; lElX = -0.78;
          rShX = -0.32; rShZ = -0.58;
        } else if (t < tm.actEnd) {
          blendSpeed = 36.0;
          const u = smooth((t - tm.wind) / Math.max(0.05, tm.actEnd - tm.wind));
          targetPelvisY = 0.96; spineRx = 0.34; chestRy = lerp(0.78, -0.68, u);
          lShX = -1.52; lShZ = lerp(0.76, -0.48, u); lElX = lerp(-0.78, -0.18, u);
          rShX = -0.22; rShZ = -0.64;
        } else {
          const recT = t - tm.actEnd;
          blendSpeed = recT < 0.24 ? 14.0 : 7.5;
          if (recT < 0.24) { targetPelvisY = 0.98; spineRx = 0.28; chestRy = -0.62; lShX = -1.48; lShZ = -0.44; }
          else targetPelvisY = 1.12;
        }
      } else if (m === 'feint_combo') {
        const holdS = tm.holdStart || (tm.feintAt + (tm.sweepStart - tm.feintAt) * 0.5);
        if (t < tm.feintAt) {
          const u = Ease.outCubic(clamp(t / Math.max(0.05, tm.feintAt), 0, 1));
          targetPelvisY = lerp(1.18, 1.04, u); spineRx = lerp(0.05, -0.18, u);
          rClavZ = 0.20 * u; rShX = lerp(-0.58, -2.56, u); rShZ = -0.18; rElX = -0.28; wPitch = -0.24;
        } else if (t < holdS) {
          const u = Ease.outCubic(clamp((t - tm.feintAt) / Math.max(0.05, holdS - tm.feintAt), 0, 1));
          targetPelvisY = lerp(1.04, 0.92, u); spineRx = lerp(-0.18, 0.34, u); chestRy = lerp(0, -1.02, u);
          rShX = lerp(-2.56, -1.32, u); rShZ = lerp(-0.18, -1.14, u); rElX = -0.24; wPitch = 0.06; wRoll = -1.30;
          glintColor = [2.8, 1.35, 0.45]; glintOpacity = 0.38;
        } else if (t < tm.sweepStart) {
          targetPelvisY = 0.92; spineRx = 0.34; chestRy = -1.02 + trem;
          rShX = -1.32; rShZ = -1.14 + trem; rElX = -0.24; wPitch = 0.06; wRoll = -1.30;
          glintColor = [2.8, 1.35, 0.45]; glintOpacity = 0.36;
        } else if (t < tm.sweepEnd) {
          blendSpeed = 38.0;
          const u = smooth((t - tm.sweepStart) / Math.max(0.05, tm.sweepEnd - tm.sweepStart));
          targetPelvisY = 0.90; spineRx = 0.38; chestRy = lerp(-1.02, 1.04, u);
          rShX = -1.46; rShZ = lerp(-1.14, 0.98, u); rElX = -0.08; wRoll = lerp(-1.30, 1.26, u);
          emitTrail = true;
        } else {
          const recT = t - tm.sweepEnd;
          blendSpeed = recT < 0.24 ? 15.0 : 7.5;
          if (recT < 0.24) { targetPelvisY = 0.94; spineRx = 0.30; chestRy = 0.98; rShX = -1.42; rShZ = 0.94; wRoll = 1.22; }
          else targetPelvisY = 1.12;
        }
      } else if (m === 'blink_assault') {
        if (t < tm.chargeEnd) {
          // Readable dash crouch + locked hilt star flash!
          const u = Ease.outCubic(clamp(t / Math.max(0.08, tm.lockAt || tm.chargeEnd), 0, 1));
          targetPelvisY = lerp(1.18, 0.88, u); spineRx = 0.40 * u; chestRy = -0.82 * u;
          rShX = lerp(-0.58, 0.52, u); rShZ = -0.78; rElX = -0.24; wPitch = -0.32;
          if (t >= (tm.lockAt || tm.chargeEnd)) {
            glintColor = [3.4, 2.2, 2.4]; glintScale = showP2Visual ? 0.84 : 0.74; glintOpacity = 0.92;
          }
        } else if (t < tm.glideEnd) {
          blendSpeed = 28.0;
          targetPelvisY = 0.90; spineRx = 0.46; chestRy = -0.65;
          rShX = 0.45; rShZ = -0.82; rElX = -0.22; wPitch = -0.30;
          emitTrail = true;
        } else if (t < tm.slashStart) {
          targetPelvisY = 0.98; chestRy = -1.04 + trem;
          rShX = -1.44; rShZ = -1.12 + trem; rElX = -0.26; wPitch = -0.06; wRoll = -1.28;
          glintOpacity = 0.36;
        } else if (t < tm.slashEnd) {
          blendSpeed = 38.0;
          const u = smooth((t - tm.slashStart) / Math.max(0.05, tm.slashEnd - tm.slashStart));
          targetPelvisY = 0.94; spineRx = 0.32; chestRy = lerp(-1.04, 1.00, u);
          rShX = -1.48; rShZ = lerp(-1.12, 0.96, u); rElX = -0.08; wRoll = lerp(-1.28, 1.24, u);
          emitTrail = true;
        } else {
          const recT = t - tm.slashEnd;
          blendSpeed = recT < 0.24 ? 15.0 : 7.5;
          if (recT < 0.24) { targetPelvisY = 0.98; spineRx = 0.26; chestRy = 0.94; rShX = -1.42; rShZ = 0.90; wRoll = 1.18; }
          else targetPelvisY = 1.12;
        }
      } else if (m === 'force_pull') {
        if (t < tm.pullAt) {
          targetPelvisY = 1.14; spineRx = -0.06; chestRy = 0.38;
          lShX = -1.52; lShY = -0.12; lShZ = 0.14; lElX = -0.14;
          rShX = -0.34; rShZ = -0.56; rElX = -0.52; wPitch = -0.82;
          glintColor = [2.6, 0.36, 0.68]; glintOpacity = 0.36;
        } else {
          targetPelvisY = 1.06; spineRx = 0.14; chestRy = -0.42;
          lShX = -1.18; lShZ = 0.62; lElX = -1.12;
        }
      } else if (m === 'anti_air_slash') {
        if (t < tm.wind) {
          targetPelvisY = 0.86; spineRx = 0.42; chestRy = -0.74;
          rShX = -0.22; rShZ = -0.76; rElX = -0.32; wPitch = 0.38;
        } else if (t < tm.actEnd) {
          blendSpeed = 36.0;
          const u = smooth((t - tm.wind) / Math.max(0.05, tm.actEnd - tm.wind));
          targetPelvisY = lerp(0.86, 1.24, u); spineRx = lerp(0.42, -0.22, u); chestRy = lerp(-0.74, 0.72, u);
          rClavZ = lerp(0, 0.24, u);
          rShX = lerp(-0.22, -2.58, u); rShZ = lerp(-0.76, 0.46, u); rElX = -0.10; wPitch = -0.28;
          emitTrail = true;
        } else {
          const recT = t - tm.actEnd;
          blendSpeed = recT < 0.22 ? 14.0 : 7.5;
          if (recT < 0.22) { targetPelvisY = 1.18; spineRx = -0.14; chestRy = 0.64; rShX = -2.35; rShZ = 0.42; }
          else targetPelvisY = 1.12;
        }
      } else if (m === 'force_sidestep') {
        if (t < tm.stepEnd) {
          targetPelvisY = 0.94; spineRx = 0.28; pelvisRz = -(b.moveOpts.side || 1) * 0.24;
          rShX = -0.65; rShZ = -0.84; rElX = -0.38;
        } else if (t < tm.actStart) {
          chestRy = -1.00 + trem; rShX = -1.42; rShZ = -1.08 + trem; rElX = -0.26; wRoll = -1.26;
          glintOpacity = 0.34;
        } else if (t < tm.actEnd) {
          blendSpeed = 38.0;
          const u = smooth((t - tm.actStart) / Math.max(0.05, tm.actEnd - tm.actStart));
          chestRy = lerp(-1.00, 0.96, u); rShX = -1.46; rShZ = lerp(-1.08, 0.92, u); rElX = -0.08;
          wRoll = lerp(-1.26, 1.22, u); emitTrail = true;
        } else {
          const recT = t - tm.actEnd;
          blendSpeed = recT < 0.22 ? 15.0 : 7.5;
          if (recT < 0.22) { chestRy = 0.90; rShX = -1.40; rShZ = 0.88; wRoll = 1.18; }
          else targetPelvisY = 1.12;
        }
      } else if (m === 'sentinel_counter') {
        if (tm.counterStart < 0) {
          targetPelvisY = 1.06; spineRx = 0.14; chestRy = 0.42;
          lShX = -1.38; lShY = -0.52; lShZ = -0.16; lElX = -0.96;
          rShX = -0.48; rShZ = -0.68; rElX = -0.45;
          glintColor = [2.6, 0.48, 0.60]; glintOpacity = 0.34;
        } else {
          const ct = t - tm.counterStart;
          if (ct < tm.crushWind) {
            targetPelvisY = 0.98; spineRx = -0.18; chestRy = 0.65;
            rClavZ = 0.22; lShX = -1.52; lShZ = 0.68; rShX = -2.55; rShZ = -0.28;
          } else if (ct < tm.crushEnd) {
            blendSpeed = 36.0;
            const u = smooth((ct - tm.crushWind) / Math.max(0.05, tm.crushEnd - tm.crushWind));
            targetPelvisY = 0.88; spineRx = 0.46; chestRy = lerp(0.65, -0.78, u);
            lShX = -1.56; lShZ = lerp(0.68, -0.55, u); rShX = lerp(-2.55, -0.44, u); rElX = -0.08;
            emitTrail = true;
          } else {
            blendSpeed = 8.0; targetPelvisY = 1.08;
          }
        }
      } else if (m === 'aura_burst') {
        if (t < tm.erupt) {
          const u = Ease.outCubic(t / Math.max(0.05, tm.erupt));
          targetPelvisY = lerp(1.18, 0.94, u); spineRx = 0.32 * u; headRx = 0.20 * u;
          rShX = -1.22; rShZ = 0.32; rElX = -0.88;
          lShX = -1.22; lShZ = -0.32; lElX = -0.88;
          glintColor = [2.8, 0.52, 0.72]; glintOpacity = u * 0.40;
        } else if (t < tm.recStart) {
          targetPelvisY = 1.24; spineRx = -0.24; headRx = -0.20;
          rClavZ = 0.16; lClavZ = -0.16;
          rShX = -1.65; rShZ = -1.12; rElX = -0.15;
          lShX = -1.65; lShZ = 1.12; lElX = -0.15;
          emitTrail = true;
        } else {
          blendSpeed = 7.5; targetPelvisY = 1.04; spineRx = 0.20;
        }
      } else if (m === 'aura_shockwave') {
        if (t < tm.recStart) {
          const pounding = !!b.shockwaveSlamming;
          if (pounding) {
            blendSpeed = 30.0;
            targetPelvisY = 0.86; spineRx = 0.48;
            rShX = -0.78; rShZ = -0.10; rElX = -0.16; wPitch = 0.78;
            lShX = showP2Visual ? -1.12 : -1.45; lShZ = showP2Visual ? 0.24 : 0.78;
            emitTrail = true;
          } else {
            targetPelvisY = 1.18; spineRx = -0.14;
            rClavZ = 0.22;
            rShX = -2.48; rShZ = -0.22; rElX = -0.26; wPitch = -0.28;
            lShX = showP2Visual ? -1.08 : -1.62; lShZ = showP2Visual ? 0.38 : 0.82; lElX = -0.52;
            glintColor = [2.6, 0.46, 0.65]; glintOpacity = 0.36;
          }
        } else {
          blendSpeed = 7.5;
          targetPelvisY = 0.94 + Math.sin(time * 5.0) * 0.016;
          spineRx = 0.34; headRx = 0.26;
          rShX = -0.76; rElX = -0.28; wPitch = 0.58;
          lShX = -0.45; lShZ = 0.48; lElX = -0.45;
        }
      } else if (m === 'hyperion_laser') {
        if (t < tm.recStart) {
          const aimOff = clamp(normalizeAngle((b.laserYaw !== undefined ? b.laserYaw : b.yaw) - b.yaw), -2.2, 2.2);
          targetPelvisY = 1.06;
          pelvisRy = clamp(aimOff * 0.32, -0.75, 0.75);
          spineRy = clamp(aimOff * 0.34, -0.75, 0.75);
          chestRy = clamp(aimOff * 0.34, -0.75, 0.75);
          spineRx = b.laserActive ? -0.14 : 0.06;
          headRx = b.laserActive ? -0.06 : 0.04;
          lShX = -1.25; lShY = -0.24; lShZ = 0.82; lElX = -0.82;
          rShX = -0.42; rShZ = -0.78; rElX = -0.36; wPitch = -0.68;
          rThighX = -0.34; rKneeX = 0.48; lThighX = 0.32; lKneeX = 0.44;
        } else {
          blendSpeed = 7.5;
          targetPelvisY = 0.84 + Math.sin(time * 6.0) * 0.018;
          spineRx = 0.46; headRx = 0.40;
          rShX = -0.65; rShZ = -0.52; rElX = -0.28; wPitch = 0.64;
          lShX = -0.52; lShZ = 0.64; lElX = -0.32;
          rThighX = -0.52; rKneeX = 0.78; lThighX = 0.36; lKneeX = 0.62;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    slerpJoint(rig.head, headRx, headRy, 0, alpha);

    slerpJoint(rig.armR.clavicle, 0, 0, rClavZ, alpha);
    slerpJoint(rig.armL.clavicle, 0, 0, lClavZ, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) {
      const lwPitch = inAttack ? wPitch : -0.82;
      const lwRoll = inAttack ? -wRoll : -0.18;
      slerpJoint(rig.leftWeaponPivot, lwPitch, -wYaw, lwRoll, alpha);
    }

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // Phase I 7-panel matte-black cloak drapes cohesively strictly behind the back & flares backward on crouched dashes!
    if (rig.cloakPanels && !showP2Visual) {
      const lagF = this.springLagFwd;
      const isDashCrouch = inAttack && m === 'advance_thrust' && t < (tm.actEnd || 0);
      const atkFlare = isDashCrouch ? 0.28 : (inAttack ? 0.14 : 0.0);
      const baseCloak = clamp(0.14 + atkFlare + speed * 0.045 + Math.max(0, lagF * 0.28), 0.12, 0.54);
      for (const cp of rig.cloakPanels) {
        const wave = Math.sin(time * 4.4 + cp.idx * 0.78) * 0.032;
        const rightClear = (inAttack && cp.idx <= 2) ? 0.08 : 0;
        cp.pivot.rotation.x += ((baseCloak + rightClear + wave) - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 12);
        if (cp.baseRotY !== undefined) {
          const targetRY = cp.baseRotY + (inAttack && cp.idx <= 2 ? 0.10 : 0);
          cp.pivot.rotation.y += (targetRY - cp.pivot.rotation.y) * Math.min(1, (dt || 0.016) * 10);
        }
      }
    }

    // 5 Orbiting Hexagonal Crimson Aura Shields around r = 2.2 m!
    if (rig.auraShieldsGroup && rig.auraShieldPanels) {
      const wantShields = !!b.auraShieldsActive && st !== 'dead';
      const deployTarget = wantShields ? 1 : 0;
      this._auraDeploy = snap
        ? deployTarget
        : this._auraDeploy + (deployTarget - this._auraDeploy) * Math.min(1, (dt || 0.016) * 11.0);
      rig.auraShieldsGroup.visible = this._auraDeploy > 0.04;
      if (rig.auraShieldsGroup.visible) {
        const orbitR = 2.25 * (showP2Visual ? 1.15 : 1.0) * (0.45 + this._auraDeploy * 0.55);
        const orbitY = showP2Visual ? 1.88 : 1.44;
        const panels = rig.auraShieldPanels;
        for (let i = 0; i < panels.length; i++) {
          const ang = time * 1.65 + (i / panels.length) * Math.PI * 2;
          const pMesh = panels[i];
          pMesh.position.set(Math.sin(ang) * orbitR, orbitY + Math.sin(time * 3.5 + i) * 0.10, Math.cos(ang) * orbitR);
          pMesh.rotation.set(0, ang, Math.sin(time * 2.0 + i) * 0.08);
          pMesh.scale.setScalar(this._auraDeploy * (showP2Visual ? 1.18 : 1.0));
        }
        if (b.shieldFlashTimer > 0) {
          rig.auraShieldMat.color.setRGB(3.8, 1.45, 2.0);
          rig.auraShieldMat.opacity = 1.0;
        } else {
          rig.auraShieldMat.color.setRGB(2.0, 0.44, 0.78);
          rig.auraShieldMat.opacity = 0.86 * this._auraDeploy;
        }
      }
    }

    // Compact hilt glint sprite (never washes out the blade silhouette!)
    if (b.dashStarFlash > 0) {
      const sf = clamp(b.dashStarFlash / 0.28, 0, 1);
      glintColor = [3.6, 2.55, 2.65];
      glintScale = (showP2Visual ? 0.90 : 0.78) * (0.85 + sf * 0.25);
      glintOpacity = Math.max(glintOpacity, 0.95);
    }
    rig.glintSprite.scale.set(glintScale, glintScale, 1);
    rig.glintMat.color.setRGB(glintColor[0], glintColor[1], glintColor[2]);
    rig.glintMat.opacity = glintOpacity;

    rig.root.updateMatrixWorld(true);
    return { emitTrail, emitTrailL: emitTrail, trailColor, trailColorL: trailColor, footPlant };
  }

  /* ========================================================================
     7. Boss #4 — "The Sun King" (Gwyn-Inspired Fire Monarch Animator)
        - Brisk non-teleporting stride & sprint slash, 3-hit blazing sweeps,
          Solar Flare, Blade of Dawn flourish, parabolic Sunfall Leap, and
          Pillars of Cinder sword plunge + Solar Frenzy crown flame surge!
     ======================================================================== */
  updateSunKing(b, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(b.x, b.y || 0, b.z);
    rig.root.rotation.y = b.yaw;

    if (rig.dropShadow) {
      const h = b.y || 0;
      rig.dropShadow.position.set(b.x, 0.022, b.z);
      const sc = clamp(1.0 - h * 0.08, 0.50, 1.0);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.72 - h * 0.08, 0.30, 0.72);
    }

    const flashHex = b.hitFlash > 0 ? 0x6b3216 : 0x000000;
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const isFrenzy = !!b.frenzy;
    // Live sleek blade flame flicker + Solar Frenzy crown ember halo!
    if (rig.flameGroup) {
      const fBoost = isFrenzy ? 1.24 : 1.0;
      const flick = 0.92 + Math.sin(time * 28) * 0.09 + Math.cos(time * 43) * 0.05;
      rig.flameGroup.scale.set(fBoost * flick, 0.98 + Math.sin(time * 22) * 0.04, fBoost * flick);
    }
    if (rig.crownFrenzyMat) {
      const targetOp = (isFrenzy && b.state !== 'dead') ? (0.72 + Math.sin(time * 14) * 0.18) : 0.0;
      rig.crownFrenzyMat.opacity += (targetOp - rig.crownFrenzyMat.opacity) * Math.min(1, (dt || 0.016) * 6.0);
      if (rig.crownFrenzyRing) rig.crownFrenzyRing.rotation.z = time * 1.4;
    }
    if (rig.matEmberEye) {
      const eb = isFrenzy ? 1.35 : 1.0;
      rig.matEmberEye.color.setRGB(2.4 * eb, 1.85 * eb, 0.78 * eb);
    }

    const speed = Math.hypot(b.vx || 0, b.vz || 0);
    this.updateSprings(b.vx || 0, b.vz || 0, b.yaw, windX, windZ, dt || 0.016);

    let footPlant = false;
    const grounded = b.grounded !== false;
    if (grounded && (b.state === 'idle' || (b.state === 'attack' && b.moveId === 'sprint_slash' && b.isDashing)) && speed > 0.25 && dt > 0) {
      this.stridePhase += speed * dt * 1.85;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const breathe = Math.sin(time * 2.4) * 0.018;
    let targetPelvisY = 1.16 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.06, spineRy = 0, chestRx = 0.04, chestRy = -0.18;
    let headRx = 0.04;
    let rClavZ = 0, lClavZ = 0;
    let rShX = -0.58, rShY = 0.14, rShZ = -0.26, rElX = -0.58;
    let lShX = -0.52, lShY = -0.24, lShZ = 0.28, lElX = -0.68;
    let wPitch = -0.96, wYaw = 0, wRoll = 0.16;
    let rThighX = -0.14, rKneeX = 0.22, rAnkleX = -0.08;
    let lThighX = 0.16, lKneeX = 0.22, lAnkleX = -0.08;

    let blendSpeed = 10.5;
    let emitTrail = false;
    let trailColor = 0xffa834;
    let glintOpacity = 0;

    const st = b.state;
    const t = b.stateTimer;
    const m = b.moveId;
    const tm = b.moveTimings || {};
    const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

    if (st === 'idle' && speed > 0.25) {
      const amp = clamp(speed / 5.4, 0.2, 1.15);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = 1.14 + Math.abs(c) * 0.05 * amp;
      spineRx = 0.12 + 0.08 * amp;
      rThighX = -s * 0.58 * amp; rKneeX = Math.max(0.08, c * 0.68 * amp + 0.16);
      lThighX = s * 0.58 * amp;  lKneeX = Math.max(0.08, -c * 0.68 * amp + 0.16);
    }

    if (st === 'dead') {
      blendSpeed = 5.5;
      const df = Ease.outCubic(clamp(t / 1.35, 0, 1));
      targetPelvisY = lerp(1.16, 0.36, df);
      spineRx = lerp(0.06, 0.85, df); headRx = 0.55 * df;
      rShX = -0.45; lShX = -0.45; wPitch = 0.62;
    } else if (st === 'stagger' || st === 'deathblow_victim') {
      blendSpeed = 13.0;
      targetPelvisY = 0.72; spineRx = 0.44; headRx = 0.42;
      rShX = -0.64; rShZ = -0.48; rElX = -0.32; wPitch = 0.64;
      lShX = -0.44; lShZ = 0.48; lElX = -0.48;
      rThighX = -0.78; rKneeX = 1.34; lThighX = 0.36; lKneeX = 0.82;
    } else if (st === 'attack') {
      blendSpeed = 20.0;
      if (m === 'sun_combo') {
        if (t < tm.w1) {
          const u = Ease.outCubic(t / Math.max(0.05, tm.w1));
          chestRy = lerp(-0.18, -1.04, u);
          rShX = -1.44; rShZ = lerp(-0.26, -1.16, u); rElX = -0.26; wPitch = -0.08; wRoll = -1.28;
          glintOpacity = u * 0.55;
        } else if (t < tm.a1End) {
          blendSpeed = 36.0;
          const u = smooth((t - tm.w1) / Math.max(0.05, tm.a1End - tm.w1));
          chestRy = lerp(-1.04, 1.02, u); spineRx = 0.28;
          rShX = -1.48; rShZ = lerp(-1.16, 1.00, u); rElX = -0.08; wPitch = -0.04; wRoll = lerp(-1.28, 1.24, u);
          emitTrail = true; trailColor = 0xffa432;
        } else if (t < tm.w2End) {
          chestRy = 1.06; rShX = -1.44; rShZ = 1.04; rElX = -0.26; wRoll = 1.28;
        } else if (t < tm.a2End) {
          blendSpeed = 36.0;
          const u = smooth((t - tm.w2End) / Math.max(0.05, tm.a2End - tm.w2End));
          chestRy = lerp(1.06, -1.04, u); spineRx = 0.28;
          rShX = -1.48; rShZ = lerp(1.04, -1.14, u); rElX = -0.08; wRoll = lerp(1.28, -1.28, u);
          emitTrail = true; trailColor = 0xffc64e;
        } else if (t < tm.w3End) {
          const u = Ease.outCubic((t - tm.a2End) / Math.max(0.05, tm.w3End - tm.a2End));
          targetPelvisY = lerp(1.14, 1.04, u); spineRx = lerp(0.12, -0.22, u); chestRy = 0;
          rClavZ = 0.24 * u; lClavZ = -0.20 * u;
          rShX = lerp(-1.2, -2.68, u); rShZ = -0.14; rElX = -0.24;
          lShX = lerp(-0.8, -2.42, u); lShZ = 0.14; lElX = -0.32;
          wPitch = -0.24; wRoll = 0; glintOpacity = u * 0.85;
        } else if (t < tm.a3End) {
          blendSpeed = 38.0;
          const u = smooth((t - tm.w3End) / Math.max(0.05, tm.a3End - tm.w3End));
          targetPelvisY = lerp(1.04, 0.86, u); spineRx = lerp(-0.22, 0.54, u);
          rShX = lerp(-2.68, -0.38, u); rShZ = -0.08; rElX = -0.08;
          lShX = lerp(-2.42, -0.62, u); lShZ = 0.18; wPitch = lerp(-0.24, 0.58, u);
          emitTrail = true; trailColor = 0xffe490;
        } else {
          blendSpeed = 8.0; targetPelvisY = 1.04; spineRx = 0.24;
        }
      } else if (m === 'sprint_slash') {
        if (t < tm.runDur) {
          const s = Math.sin(this.stridePhase * 1.2);
          targetPelvisY = 0.94; spineRx = 0.42; chestRy = -0.45;
          rShX = 0.48; rShZ = -0.45; rElX = -0.22; wPitch = -0.32;
          lShX = -0.82; lShZ = 0.35;
          rThighX = -s * 0.78; rKneeX = 0.55; lThighX = s * 0.78; lKneeX = 0.55;
        } else if (t < tm.windEnd) {
          chestRy = -1.04; rShX = -1.42; rShZ = -1.12; wRoll = -1.26; glintOpacity = 0.65;
        } else if (t < tm.actEnd) {
          blendSpeed = 38.0;
          const u = smooth((t - tm.windEnd) / Math.max(0.05, tm.actEnd - tm.windEnd));
          chestRy = lerp(-1.04, 1.02, u); spineRx = 0.36;
          rShX = -1.48; rShZ = lerp(-1.12, 0.98, u); rElX = -0.08; wRoll = lerp(-1.26, 1.24, u);
          emitTrail = true; trailColor = 0xffbd42;
        } else {
          blendSpeed = 8.0; targetPelvisY = 1.04; spineRx = 0.20;
        }
      } else if (m === 'solar_flare') {
        if (t < tm.windup) {
          const u = Ease.outCubic(t / Math.max(0.05, tm.windup));
          targetPelvisY = lerp(1.16, 0.88, u); spineRx = 0.36 * u; headRx = 0.22 * u;
          rShX = -1.25; rShZ = 0.36; rElX = -0.92;
          lShX = -1.25; lShZ = -0.36; lElX = -0.92;
          glintOpacity = u * 0.95;
        } else if (t < tm.actEnd) {
          targetPelvisY = 1.24; spineRx = -0.26; headRx = -0.24;
          rClavZ = 0.22; lClavZ = -0.22;
          rShX = -2.10; rShZ = -1.05; rElX = -0.14;
          lShX = -2.10; lShZ = 1.05; lElX = -0.14;
          emitTrail = true; trailColor = 0xffe898;
        } else {
          blendSpeed = 7.5; targetPelvisY = 1.02; spineRx = 0.22;
        }
      } else if (m === 'blade_of_dawn') {
        // Regal skyward sword flourish summoning floating fire greatswords!
        targetPelvisY = 1.20; spineRx = -0.14; headRx = -0.12;
        rClavZ = 0.24; rShX = -2.55; rShZ = -0.22; rElX = -0.18; wPitch = -0.18;
        lShX = -1.48; lShZ = 0.68; lElX = -0.36;
        glintOpacity = b.inRecovery ? 0 : 0.88;
      } else if (m === 'sunfall_leap') {
        if (t < tm.crouch) {
          targetPelvisY = 0.78; spineRx = 0.44;
          rThighX = -0.78; rKneeX = 1.22; lThighX = -0.64; lKneeX = 1.12;
          rShX = -1.35; rShZ = -0.42; lShX = -1.22; lShZ = 0.42;
        } else if (t < tm.landAt) {
          // Soaring Gwyn airborne overhead greatsword raise!
          targetPelvisY = 1.22; spineRx = -0.22;
          rClavZ = 0.26; lClavZ = -0.22;
          rShX = -2.78; rShZ = -0.14; rElX = -0.22;
          lShX = -2.58; lShZ = 0.14; lElX = -0.28;
          wPitch = -0.26; wRoll = 0;
          rThighX = -0.58; rKneeX = 1.08; lThighX = 0.24; lKneeX = 0.62;
          emitTrail = true; trailColor = 0xffcf58;
        } else if (t < tm.lineEnd) {
          blendSpeed = 34.0;
          targetPelvisY = 0.82; spineRx = 0.56;
          rShX = -0.42; rShZ = -0.08; rElX = -0.10; wPitch = 0.64;
          lShX = -0.68; lShZ = 0.20;
          rThighX = -0.64; rKneeX = 0.96; lThighX = 0.42; lKneeX = 0.52;
          emitTrail = t < tm.landAt + 0.18; trailColor = 0xffe490;
        } else {
          blendSpeed = 7.5; targetPelvisY = 1.04; spineRx = 0.24;
        }
      } else if (m === 'pillars_of_cinder') {
        if (t < 0.26) {
          targetPelvisY = 1.18; spineRx = -0.18;
          rClavZ = 0.24; rShX = -2.64; rShZ = -0.12; rElX = -0.22; wPitch = -0.22;
          lShX = -2.42; lShZ = 0.12;
        } else if (t < tm.eruptEnd) {
          // Plunged blade straight into stone flagstones channeling fire columns!
          targetPelvisY = 0.86; spineRx = 0.48; headRx = 0.22;
          rShX = -0.52; rShZ = -0.08; rElX = -0.16; wPitch = 0.72;
          lShX = -0.78; lShZ = 0.26; lElX = -0.32;
          rThighX = -0.56; rKneeX = 0.88; lThighX = 0.36; lKneeX = 0.58;
          glintOpacity = t < tm.windup ? 0.82 : 0;
        } else {
          blendSpeed = 7.5; targetPelvisY = 1.04; spineRx = 0.22;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    slerpJoint(rig.head, headRx, 0, 0, alpha);
    slerpJoint(rig.armR.clavicle, 0, 0, rClavZ, alpha);
    slerpJoint(rig.armL.clavicle, 0, 0, lClavZ, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // 7 Articulated White-Gold Lower Robe Panels swaying with speed, leaps & flame surge!
    if (rig.cloakPanels) {
      const leapFlare = (!grounded) ? 0.56 : 0;
      const baseFlare = clamp(0.10 + speed * 0.052 + leapFlare + (isFrenzy ? 0.12 : 0), 0.08, 0.78);
      for (const cp of rig.cloakPanels) {
        const wave = Math.sin(time * (isFrenzy ? 6.2 : 4.2) + cp.idx * 0.9) * 0.055;
        cp.pivot.rotation.x += ((baseFlare + wave) - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 11);
      }
    }

    rig.glintMat.opacity = glintOpacity;
    rig.root.updateMatrixWorld(true);
    if (st !== 'dead' && st !== 'stagger' && st !== 'deathblow_victim') {
      attachSecondaryHandToHilt(rig, 0.94);
    }
    return { emitTrail, trailColor, footPlant };
  }

  /* ========================================================================
     8. Fighter #4 — "The Crow" (Fast Obsidian-Cloaked Crow-Masked Halberdier)
        - Instant Upside-Down Vertical Cleave (LMB), 720 deg Double Horizontal
          Spin -> Short Hop -> Plunge Slam (2x LMB), Long Spear Thrust (E),
          V Iron Chain-Hook (throw -> wrap -> i-frame zip -> slam), and
          fast Crow Swoop Roll with flowing 7-panel black cloak!
     ======================================================================== */
  updateCrow(p, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    rig.root.position.set(p.x, p.y || 0, p.z);
    rig.root.rotation.y = p.bodyYaw;

    if (rig.dropShadow) {
      const h = p.y || 0;
      rig.dropShadow.position.set(p.x, 0.022, p.z);
      const sc = clamp(1.0 - h * 0.16, 0.56, 1.0);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.65 - h * 0.14, 0.30, 0.65);
    }

    const flashHex = (p.state === 'guard_break' || (p.state === 'posture_break' && p.stateTimer < 0.25))
      ? 0x8a2216
      : (p.hitFlash > 0 ? 0x6b1d24 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const speed = Math.hypot(p.vx, p.vz);
    this.updateSprings(p.vx, p.vz, p.bodyYaw, windX, windZ, dt || 0.016);

    let footPlant = false;
    const grounded = p.grounded !== false;
    const canStride = grounded && (p.state === 'idle' || p.state === 'run' || p.state === 'guard' || p.state === 'heal');
    if (canStride && speed > 0.18 && dt > 0) {
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const dirSign = (p.vx * sinY + p.vz * cosY) < -0.35 ? -1 : 1;
      this.stridePhase += speed * dt * 2.45 * dirSign;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const aimDelta = clamp(normalizeAngle(p.aimYaw - p.bodyYaw), -0.95, 0.95);
    const breathe = Math.sin(time * 2.8) * 0.015;

    // Alert, agile Bloodborne/crow-hunter stance with long Halberd slanted cleanly across right shoulder/side!
    let targetPelvisY = 0.92 + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.12, spineRy = aimDelta * 0.36;
    let chestRx = 0.05, chestRy = aimDelta * 0.40 - 0.16;
    let headRx = -0.04, headRy = aimDelta * 0.24;

    let rShX = -0.62, rShY = 0.12, rShZ = -0.26, rElX = -0.78;
    let lShX = -0.54, lShY = -0.22, lShZ = 0.24, lElX = -0.72;
    let wPitch = -1.14, wYaw = 0.12, wRoll = 0.24;

    let rThighX = -0.18, rKneeX = 0.32, rAnkleX = -0.14;
    let lThighX = 0.18, lKneeX = 0.30, lAnkleX = -0.12;

    let blendSpeed = 12.0;
    let emitTrail = false;
    let trailColor = 0xdbe6f2;
    let glintOpacity = 0;
    let directSpinPelvis = false;
    let directSpinAngle = 0;

    if (rig.gourdMesh) rig.gourdMesh.visible = false;

    const st = p.state;
    const t = p.stateTimer;
    const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

    if (canStride && speed > 0.18) {
      const isSprint = !!p.sprinting && speed > 6.2;
      blendSpeed = isSprint ? 14.0 : 11.5;
      const amp = clamp(speed / 5.8, 0.2, isSprint ? 1.32 : 1.04);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = (isSprint ? 0.84 : 0.90) + Math.abs(c) * 0.05 * amp;
      spineRx = (isSprint ? 0.34 : 0.18) + 0.08 * amp;
      pelvisRy = s * 0.18 * amp;
      rThighX = -s * 0.72 * amp; rKneeX = Math.max(0.10, c * 0.82 * amp + 0.20);
      lThighX = s * 0.72 * amp;  lKneeX = Math.max(0.10, -c * 0.82 * amp + 0.20);
      if (isSprint) {
        rShX = 0.32; rShZ = -0.34; rElX = -0.35; wPitch = -0.62;
        lShX = -0.68 - s * 0.35;
      }
    }

    if (!grounded && st !== 'attack' && st !== 'chain_hook' && st !== 'dead') {
      blendSpeed = 14.0;
      const vy = p.vy || 0;
      targetPelvisY = vy > 0 ? 0.98 : 0.88;
      rThighX = vy > 0 ? -0.82 : -0.44; rKneeX = vy > 0 ? 1.24 : 0.64;
      lThighX = vy > 0 ? -0.38 : 0.18; lKneeX = vy > 0 ? 0.78 : 0.44;
      rShX = -1.42; rShZ = -0.58; lShX = -1.32; lShZ = 0.58;
    } else if (grounded && (p.takeoffSquashTimer > 0 || p.landAbsorbTimer > 0) && st !== 'attack' && st !== 'roll' && st !== 'chain_hook') {
      blendSpeed = 20.0;
      targetPelvisY = 0.76; spineRx = 0.28;
      rThighX = -0.58; rKneeX = 0.96; lThighX = -0.48; lKneeX = 0.88;
    }

    if (st === 'roll') {
      // Fast 0.38 s Low Crow Swoop Roll!
      blendSpeed = 26.0;
      const u = clamp(t / 0.38, 0, 1);
      targetPelvisY = 0.56 + Math.sin(u * Math.PI) * 0.10;
      pelvisRx = 0.68; spineRx = 0.52; headRx = -0.34;
      rShX = 0.55; rShZ = -0.68; rElX = -0.42; wPitch = -0.45;
      lShX = 0.52; lShZ = 0.68; lElX = -0.45;
      rThighX = -0.95; rKneeX = 1.48; lThighX = 0.52; lKneeX = 0.86;
    } else if (st === 'chain_hook' && p.chainHook) {
      // V Iron Chain-Hook Grapple Slam: throw -> wrap -> i-frame zip -> slam!
      const ch = p.chainHook;
      blendSpeed = 26.0;
      if (ch.phase === 'throw') {
        targetPelvisY = 0.86; spineRx = 0.24; chestRy = -0.48;
        lShX = -1.58; lShZ = 0.14; lElX = -0.06; // whips left gauntlet straight forward!
        rShX = 0.38; rShZ = -0.44; rElX = -0.38; wPitch = -0.65;
      } else if (ch.phase === 'wrap') {
        targetPelvisY = 0.82; spineRx = -0.14; chestRy = -0.34;
        lShX = -1.42; lShZ = 0.22; lElX = -0.58; // tugs chain taut!
        rShX = -0.88; rShZ = -0.58; rElX = -0.55;
      } else if (ch.phase === 'zip') {
        // Streamlined predator airborne zip directly toward boss (FULL i-frames!)
        targetPelvisY = 0.96; spineRx = 0.56; headRx = -0.36; chestRy = 0.12;
        lShX = -1.62; lShZ = 0.08; lElX = -0.10;
        rShX = -2.42; rShZ = -0.34; rElX = -0.24; wPitch = -0.32;
        rThighX = -0.64; rKneeX = 1.12; lThighX = 0.34; lKneeX = 0.72;
        emitTrail = true; trailColor = 0xe8f2ff;
      } else {
        // Crushing Chain-Hook Grapple Slam!
        const u = smooth(clamp(ch.phaseTimer / 0.18, 0, 1));
        targetPelvisY = lerp(1.08, 0.78, u); spineRx = lerp(-0.18, 0.58, u);
        rShX = lerp(-2.68, -0.38, u); rShZ = -0.10; rElX = -0.08; wPitch = lerp(-0.26, 0.54, u);
        lShX = lerp(-2.22, -0.62, u); lShZ = 0.22;
        emitTrail = ch.phaseTimer < 0.22; trailColor = 0xffd28a;
        glintOpacity = ch.phaseTimer < 0.14 ? 0.92 : 0;
      }
    } else if (st === 'posture_break') {
      blendSpeed = 14.0;
      const k = Ease.outCubic(clamp(t / 0.18, 0, 1));
      targetPelvisY = lerp(0.92, 0.56, k); spineRx = 0.48 * k; headRx = 0.38 * k;
      rThighX = -1.0 * k; rKneeX = 1.6 * k; lThighX = 0.45 * k; lKneeX = 1.2 * k;
    } else if (st === 'guard_break') {
      blendSpeed = 18.0; spineRx = -0.34; chestRy = 0.46; rShX = -0.78; rShZ = -1.18;
    } else if (st === 'guard' || st === 'deflect_success') {
      blendSpeed = 22.0;
      targetPelvisY = 0.86; spineRx = 0.16; chestRy = aimDelta * 0.45;
      rShX = -1.28; rShY = 0.38; rShZ = 0.12; rElX = -0.82; wPitch = -0.32; wRoll = 0.82;
      lShX = -1.18; lShY = -0.38; lShZ = -0.12; lElX = -0.88;
      if (st === 'deflect_success') glintOpacity = clamp(1 - t / 0.18, 0, 1);
    } else if (st === 'heal') {
      blendSpeed = 10.0;
      if (rig.gourdMesh) rig.gourdMesh.visible = true;
      spineRx = -0.05; headRx = -0.16;
      lShX = -1.68; lShY = -0.28; lShZ = 0.15; lElX = -1.18;
    } else if (st === 'hurt') {
      blendSpeed = 18.0; spineRx = -0.26; chestRy = 0.34;
    } else if (st === 'dead') {
      blendSpeed = 7.0;
      const df = Ease.outCubic(clamp(t / 0.85, 0, 1));
      targetPelvisY = lerp(0.92, 0.18, df); pelvisRx = lerp(0, -1.46, df);
    } else if (st === 'deathblow') {
      blendSpeed = 22.0; trailColor = 0xff4c54;
      if (t < 0.28) {
        rShX = -2.42; rShZ = -0.22; wPitch = -0.34;
      } else if (t < 0.65) {
        rShX = -1.52; rElX = -0.06; wPitch = 0.0; emitTrail = true;
      } else {
        rShX = -0.45; spineRx = 0.48; wPitch = 0.52; emitTrail = true;
      }
    } else if (st === 'q_special' && p.qSpecial && p.qSpecial.id === 'crow_descent') {
      blendSpeed = 24.0;
      const qt = p.qSpecial.timer;
      if (qt < p.qSpecial.riseEnd) {
        targetPelvisY = 1.02; spineRx = -0.18; headRx = -0.18;
        rShX = -2.42; rShZ = -0.18; wPitch = -0.30;
        rThighX = -0.52; rKneeX = 0.95; lThighX = 0.18; lKneeX = 0.56;
        glintOpacity = 0.85;
      } else if (qt < p.qSpecial.slamAt) {
        targetPelvisY = 0.96; spineRx = 0.24;
        rShX = -2.86; rShZ = -0.08; wPitch = -0.26;
        emitTrail = true; trailColor = 0xdbe6f2;
      } else {
        targetPelvisY = 0.72; spineRx = 0.58;
        rShX = -0.38; rShZ = -0.08; rElX = -0.08; wPitch = 0.56;
        emitTrail = qt < p.qSpecial.slamAt + 0.18; trailColor = 0xffd28a;
      }
    } else if (st === 'attack' && p.move) {
      blendSpeed = 26.0;
      const mv = p.move;
      trailColor = mv.trailColor || 0xdbe6f2;

      if (mv.id === 'slash1') {
        // Instant Upside-Down Vertical Cleave (inverted fast upward-over-and-down halberd flip!)
        if (t < mv.startup) {
          const u = Ease.outCubic(t / mv.startup);
          targetPelvisY = lerp(0.92, 0.80, u); spineRx = 0.28 * u;
          rShX = lerp(-0.62, -0.18, u); rShZ = -0.14; rElX = -0.28; wPitch = lerp(-1.14, 0.58, u);
        } else if (t < mv.startup + mv.active) {
          const u = smooth((t - mv.startup) / mv.active);
          targetPelvisY = lerp(0.80, 0.96, u); spineRx = lerp(0.28, -0.18, u);
          rShX = lerp(-0.18, -2.58, u); rShZ = -0.08; rElX = -0.10; wPitch = lerp(0.58, -0.48, u);
          lShX = lerp(-0.54, -2.18, u);
          emitTrail = true;
        } else {
          blendSpeed = 12.0; targetPelvisY = 0.92; spineRx = -0.04; rShX = -2.20;
        }
      } else if (mv.isDoubleSpinPlunge) {
        // 2x LMB: 720 deg Double Horizontal Spin (0.06..0.52) -> Short Hop (0.54..0.84) -> Downward Plunge Slam (0.84..0.98)!
        if (t < 0.52) {
          directSpinPelvis = true;
          directSpinAngle = clamp((t - 0.04) / 0.46, 0, 1) * Math.PI * 4.0; // full 720 deg spin!
          targetPelvisY = 0.84; spineRx = 0.24;
          rShX = -1.44; rShZ = -0.88; rElX = -0.12; wPitch = -0.06; wRoll = -1.32;
          lShX = -1.28; lShZ = 0.72; lElX = -0.24;
          emitTrail = t >= 0.08; trailColor = 0xe6effa;
        } else if (t < 0.84) {
          const u = clamp((t - 0.52) / 0.32, 0, 1);
          targetPelvisY = 0.94 + Math.sin(u * Math.PI) * 0.25;
          spineRx = -0.22;
          rShX = -2.78; rShZ = -0.12; rElX = -0.22; wPitch = -0.26; wRoll = 0;
          lShX = -2.55; lShZ = 0.14; lElX = -0.28;
          rThighX = -0.68; rKneeX = 1.18; lThighX = -0.28; lKneeX = 0.78;
          glintOpacity = 0.82;
        } else if (t < 0.98) {
          blendSpeed = 38.0;
          const u = smooth((t - 0.84) / 0.14);
          targetPelvisY = lerp(1.04, 0.76, u); spineRx = lerp(-0.22, 0.58, u);
          rShX = lerp(-2.78, -0.36, u); rShZ = -0.06; rElX = -0.08; wPitch = lerp(-0.26, 0.56, u);
          lShX = lerp(-2.55, -0.62, u);
          emitTrail = true; trailColor = 0xffd28a;
        } else {
          blendSpeed = 9.0; targetPelvisY = 0.84; spineRx = 0.36; rShX = -0.46; wPitch = 0.48;
        }
      } else if (mv.id === 'heavy') {
        if (t < mv.startup) {
          const u = Ease.outCubic(t / mv.startup);
          targetPelvisY = lerp(0.92, 0.84, u); chestRy = lerp(0, -1.08, u);
          rShX = -1.42; rShZ = lerp(-0.26, -1.14, u); rElX = -0.28; wRoll = -1.26;
          glintOpacity = u * 0.90;
        } else if (t < mv.startup + mv.active) {
          const u = smooth((t - mv.startup) / mv.active);
          chestRy = lerp(-1.08, 1.06, u); spineRx = 0.32;
          rShX = -1.48; rShZ = lerp(-1.14, 0.98, u); rElX = -0.08; wRoll = lerp(-1.26, 1.24, u);
          emitTrail = true; trailColor = 0xffd592;
        } else {
          blendSpeed = 9.0; chestRy = 0.86;
        }
      } else if (mv.id === 'thrust') {
        if (t < mv.startup) {
          chestRy = -0.78; rShX = -0.82; rShZ = -0.32; rElX = -1.05; wPitch = 0.08;
        } else if (t < mv.startup + mv.active) {
          const u = smooth((t - mv.startup) / mv.active);
          spineRx = 0.34; chestRy = lerp(-0.78, 0.28, u);
          rShX = -1.52; rShZ = -0.06; rElX = -0.06; wPitch = 0.0;
          lShX = -1.42; lShZ = 0.08; lElX = -0.14;
          emitTrail = true; trailColor = 0xeaf4ff;
        } else {
          blendSpeed = 10.0; spineRx = 0.16;
        }
      } else if (mv.id === 'air_slash') {
        directSpinPelvis = true;
        directSpinAngle = clamp(t / 0.24, 0, 1) * Math.PI * 2.0;
        rShX = -1.44; rShZ = -0.88; wRoll = -1.28; emitTrail = t >= mv.startup && t <= mv.startup + mv.active;
      } else if (mv.id === 'plunge_heavy') {
        if (t < mv.startup) {
          rShX = -2.76; lShX = -2.52; wPitch = -0.26; glintOpacity = 0.88;
        } else {
          rShX = -0.38; lShX = -0.58; spineRx = 0.56; wPitch = 0.54;
          emitTrail = t <= mv.startup + mv.active + 0.06; trailColor = 0xffd592;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    if (directSpinPelvis) {
      rig.pelvis.rotation.set(0.14, directSpinAngle, 0);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    }
    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    slerpJoint(rig.head, headRx, headRy, 0, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitch, -wYaw, -wRoll, alpha);

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // 7 Full-Length Flowing Obsidian Cloak Panels billowing dramatically behind spins, rolls, jumps & zips!
    if (rig.cloakPanels) {
      const zipBoost = (st === 'chain_hook' && p.chainHook && p.chainHook.phase === 'zip') ? 0.62 : 0;
      const spinBoost = directSpinPelvis ? 0.54 : 0;
      const rollBoost = st === 'roll' ? 0.45 : 0;
      const airBoost = !grounded ? 0.38 : 0;
      const baseFlare = clamp(0.14 + speed * 0.055 + zipBoost + spinBoost + rollBoost + airBoost + Math.max(0, this.springLagFwd * 0.25), 0.12, 0.88);
      for (const cp of rig.cloakPanels) {
        const wave = Math.sin(time * 5.2 + cp.idx * 0.85) * 0.045;
        cp.pivot.rotation.x += ((baseFlare + wave) - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 13);
      }
    }

    // Pre-allocated Black Feathered Wings unfurl cleanly during Q Raven's Descent!
    if (rig.wingsGroup) {
      const showWings = st === 'q_special' && p.qSpecial && p.qSpecial.id === 'crow_descent' && p.qSpecial.timer < (p.qSpecial.slamAt + 0.28);
      rig.wingsGroup.visible = showWings;
      if (showWings && rig.wingL && rig.wingR) {
        const flap = Math.sin(time * 18) * 0.32;
        const diveTuck = p.qSpecial.timer >= p.qSpecial.riseEnd && p.qSpecial.timer < p.qSpecial.slamAt ? 0.55 : 0;
        rig.wingL.rotation.set(0.18, -0.32 - diveTuck, 0.22 + flap);
        rig.wingR.rotation.set(0.18, 0.32 + diveTuck, -0.22 - flap);
      }
    }

    rig.glintMat.opacity = glintOpacity;
    rig.root.updateMatrixWorld(true);
    if (st !== 'heal' && st !== 'roll' && st !== 'dead' && st !== 'chain_hook' && st !== 'posture_break') {
      attachSecondaryHandToHilt(rig, 0.94);
    }
    return { emitTrail, trailColor, footPlant };
  }

  /* ========================================================================
     9. Playable Bosses Animator (Kuroda, White Snake, Vardar, The Sun King)
        - Full player locomotion, sprint, jump, roll/smoke-glide/crimson-dash,
          parry/guard, heal, deathblow, 3-hit combos, thrust, heavy & V Specials!
     ======================================================================== */
  updatePlayableBoss(p, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    const type = rig.type;
    rig.root.position.set(p.x, p.y || 0, p.z);
    rig.root.rotation.y = p.bodyYaw;

    if (rig.dropShadow) {
      const h = p.y || 0;
      rig.dropShadow.position.set(p.x, 0.022, p.z);
      const baseSc = 0.78;
      const sc = clamp((1.0 - h * 0.14) * baseSc, 0.45, 0.84);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.68 - h * 0.14, 0.30, 0.68);
    }

    const flashHex = (p.state === 'guard_break' || (p.state === 'posture_break' && p.stateTimer < 0.25))
      ? 0x8a2216
      : (p.hitFlash > 0 ? 0x6b1d24 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);

    const st = p.state;
    const t = p.stateTimer;
    const sp = p.bossSpecial;
    const isSpecial = st === 'boss_special' && !!sp;

    // Boss-specific visual state sync (sheath, eyes, flame flicker, aura shields, Vardar thrown blade!)
    const qs = p.qSpecial;
    const isQSpecial = st === 'q_special' && !!qs;
    if (type === 'kuroda') {
      const sheathed = (isSpecial && sp.id === 'kuroda_iai' && sp.timer < sp.windup) ||
        (isQSpecial && qs.id === 'kuroda_triple_iai' && qs.timer < qs.windup);
      if (rig.setSheathed) rig.setSheathed(sheathed);
      if (rig.matEye) {
        if (isSpecial || isQSpecial || (st === 'attack' && p.move && p.move.id === 'heavy')) rig.matEye.color.setRGB(3.0, 2.25, 0.85);
        else rig.matEye.color.setRGB(1.4, 1.55, 1.75);
      }
      if (rig.hiltFlashMat) {
        const flashOn = (isSpecial && sp.id === 'kuroda_iai' && sp.timer >= sp.windup - 0.14 && sp.timer < sp.windup) ||
          (isQSpecial && qs.id === 'kuroda_triple_iai' && qs.timer >= qs.windup - 0.16 && qs.timer < qs.windup);
        rig.hiltFlashMat.opacity = flashOn ? 0.95 : 0;
        if (flashOn && rig.hiltFlashSprite) rig.hiltFlashSprite.scale.set(2.1, 1.0, 1);
      }
    } else if (type === 'white_snake') {
      if (rig.legsGroup) rig.legsGroup.visible = true;
      if (rig.serpentTailGroup) rig.serpentTailGroup.visible = false;
      const glowHi = isSpecial || isQSpecial || (st === 'attack' && p.move && (p.move.id === 'heavy' || p.move.id === 'plunge_heavy'));
      if (rig.matEye) {
        rig.matEye.opacity = glowHi ? 0.95 : 0.35;
        rig.matEye.color.setRGB(2.4, 1.75, 3.6);
      }
      if (rig.scytheGlowMat) {
        const pMul = glowHi ? 1.55 : 1.15;
        rig.scytheGlowMat.color.setRGB(0.65 * pMul, 0.28 * pMul, 1.45 * pMul);
        rig.scytheGlowMat.opacity = glowHi ? 0.96 : 0.78;
      }
    } else if (type === 'vardar') {
      if (rig.p1Parts) for (const o of rig.p1Parts) o.visible = true;
      if (rig.p2Parts) for (const o of rig.p2Parts) o.visible = false;
      if (rig.rightSwordMount) rig.rightSwordMount.visible = !(p.vardarThrownBlade && p.vardarThrownBlade.active);
      if (rig.leftSwordMount) rig.leftSwordMount.visible = true;
      if (rig.auraShieldsGroup && rig.auraShieldPanels) {
        const wantAura = isSpecial && sp.id === 'vardar_aura_burst';
        this._auraDeploy += ((wantAura ? 1 : 0) - this._auraDeploy) * Math.min(1, (dt || 0.016) * 14);
        rig.auraShieldsGroup.visible = this._auraDeploy > 0.04;
        if (rig.auraShieldsGroup.visible) {
          const orbitR = 2.0 * (0.45 + this._auraDeploy * 0.55);
          for (let i = 0; i < rig.auraShieldPanels.length; i++) {
            const ang = time * 4.5 + (i / rig.auraShieldPanels.length) * Math.PI * 2;
            const pm = rig.auraShieldPanels[i];
            pm.position.set(Math.sin(ang) * orbitR, 1.42, Math.cos(ang) * orbitR);
            pm.rotation.set(0, ang, 0);
            pm.scale.setScalar(this._auraDeploy * 0.95);
          }
          rig.auraShieldMat.color.setRGB(3.2, 0.58, 0.95);
          rig.auraShieldMat.opacity = 0.92 * this._auraDeploy;
        }
      }
    } else if (type === 'sun_king') {
      if (rig.flameGroup) {
        const fBoost = isSpecial ? 1.32 : 1.05;
        const flick = 0.92 + Math.sin(time * 28) * 0.09 + Math.cos(time * 43) * 0.05;
        rig.flameGroup.scale.set(fBoost * flick, 1.0, fBoost * flick);
      }
      if (rig.crownFrenzyMat) {
        const tgt = (isSpecial || (st === 'attack' && p.move && p.move.id === 'heavy')) ? 0.85 : 0.0;
        rig.crownFrenzyMat.opacity += (tgt - rig.crownFrenzyMat.opacity) * Math.min(1, (dt || 0.016) * 10);
        if (rig.crownFrenzyRing) rig.crownFrenzyRing.rotation.z = time * 1.8;
      }
    }

    if (rig.gourdMesh) rig.gourdMesh.visible = (st === 'heal');

    const speed = Math.hypot(p.vx, p.vz);
    this.updateSprings(p.vx, p.vz, p.bodyYaw, windX, windZ, dt || 0.016);

    let footPlant = false;
    const grounded = p.grounded !== false;
    const canStride = grounded && (st === 'idle' || st === 'run' || st === 'guard' || st === 'heal');
    if (canStride && speed > 0.18 && dt > 0) {
      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const dirSign = (p.vx * sinY + p.vz * cosY) < -0.35 ? -1 : 1;
      this.stridePhase += speed * dt * 2.05 * dirSign;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const aimDelta = clamp(normalizeAngle(p.aimYaw - p.bodyYaw), -0.88, 0.88);
    const breathe = Math.sin(time * 2.4) * 0.016;
    const basePelvisY = type === 'white_snake' ? 1.15 : (type === 'sun_king' ? 1.16 : 1.18);

    let targetPelvisY = basePelvisY + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.08, spineRy = aimDelta * 0.35, spineRz = 0;
    let chestRx = 0.05, chestRy = -0.18 + aimDelta * 0.40, chestRz = 0;
    let headRx = 0.04, headRy = aimDelta * 0.22;
    let rClavZ = 0, lClavZ = 0;

    let rShX = -0.58, rShY = 0.12, rShZ = -0.24, rElX = -0.62;
    let lShX = -0.48, lShY = -0.26, lShZ = 0.24, lElX = -0.70;
    let wPitch = type === 'white_snake' ? -1.24 : (type === 'sun_king' ? -0.96 : -1.06);
    let wYaw = 0, wRoll = type === 'white_snake' ? 0.26 : 0.14;

    let rThighX = -0.16, rKneeX = 0.26, rAnkleX = -0.10;
    let lThighX = 0.16, lKneeX = 0.24, lAnkleX = -0.08;

    let blendSpeed = 12.0;
    let emitTrail = false;
    let trailColor = type === 'kuroda' ? 0xffe494 : (type === 'white_snake' ? 0xb884ff : (type === 'vardar' ? 0xff2846 : 0xffa834));
    let glintOpacity = 0;
    let directSpin = false;
    let directSpinAngle = 0;
    const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

    if (canStride && speed > 0.18) {
      const isSprint = !!p.sprinting && speed > 6.2;
      const amp = clamp(speed / 6.0, 0.20, isSprint ? 1.30 : 1.04);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = (isSprint ? basePelvisY - 0.08 : basePelvisY) + Math.abs(c) * 0.05 * amp;
      spineRx = (isSprint ? 0.28 : 0.12) + 0.08 * amp;
      pelvisRy = s * 0.14 * amp;

      const sinY = Math.sin(p.bodyYaw), cosY = Math.cos(p.bodyYaw);
      const localRight = p.vx * cosY - p.vz * sinY;
      pelvisRz = clamp(-localRight * 0.02, -0.12, 0.12);
      chestRz = clamp(-localRight * 0.024, -0.14, 0.14);

      rThighX = -s * 0.66 * amp; rKneeX = Math.max(0.10, c * 0.74 * amp + 0.20); rAnkleX = -rKneeX * 0.24;
      lThighX = s * 0.66 * amp;  lKneeX = Math.max(0.10, -c * 0.74 * amp + 0.20); lAnkleX = -lKneeX * 0.24;

      if (st === 'run' && isSprint) {
        rShX = 0.36; rShZ = -0.34; rElX = -0.36; wPitch = -0.46;
        lShX = -0.52 - s * 0.45 * amp; lElX = -0.95;
      }
    }

    if (!grounded && st !== 'attack' && st !== 'boss_special' && st !== 'dead' && st !== 'roll') {
      blendSpeed = 15.0;
      const vy = p.vy || 0;
      targetPelvisY = vy > 0 ? basePelvisY + 0.06 : basePelvisY - 0.04;
      spineRx = 0.18;
      rThighX = vy > 0 ? -0.78 : -0.40; rKneeX = vy > 0 ? 1.18 : 0.58;
      lThighX = vy > 0 ? -0.34 : 0.18; lKneeX = vy > 0 ? 0.76 : 0.42;
      rShX = -0.72; rShZ = -0.38; lShX = -1.65; lShZ = 0.45;
    } else if (grounded && (p.takeoffSquashTimer > 0 || p.landAbsorbTimer > 0) && st !== 'attack' && st !== 'roll' && st !== 'boss_special') {
      blendSpeed = 24.0;
      targetPelvisY = basePelvisY - 0.20; spineRx = 0.28;
      rThighX = -0.58; rKneeX = 0.94; lThighX = -0.48; lKneeX = 0.86;
    }

    if (st === 'roll') {
      blendSpeed = 26.0;
      if (type === 'vardar' || type === 'white_snake' || type === 'kuroda') {
        // Horizontal Dark Blink-Dash (Vardar), Smoke-Step (White Snake), or Upright Crouched Samurai Glide-Dash (Kuroda)!
        const df = clamp(t / (type === 'vardar' ? 0.38 : 0.40), 0, 1);
        const env = Math.sin(clamp(df * 1.15, 0, 1) * Math.PI);
        targetPelvisY = lerp(basePelvisY - 0.04, basePelvisY - 0.30, env);
        pelvisRx = 0.20 * env; pelvisRy = -0.32 * env; spineRx = 0.42 * env;
        rShX = 0.58; rShZ = -0.44; rElX = -0.22; wPitch = -0.30;
        lShX = -1.04; lShZ = 0.42; lElX = -0.52;
        lThighX = -0.76; lKneeX = 0.92; rThighX = 0.68; rKneeX = 0.52;
        emitTrail = df < 0.72;
      } else {
        const rf = clamp(t / 0.44, 0, 1);
        targetPelvisY = 0.68 + Math.sin(rf * Math.PI) * 0.14;
        pelvisRx = 0.76; spineRx = 0.48; headRx = -0.32;
        rShX = 0.52; rShZ = -0.62; rElX = -0.44; wPitch = -0.42;
        lShX = 0.48; lShZ = 0.62; lElX = -0.48;
        rThighX = -0.92; rKneeX = 1.46; lThighX = 0.50; lKneeX = 0.84;
      }
    } else if (isQSpecial) {
      blendSpeed = 28.0;
      const qt = qs.timer;
      if (qs.id === 'kuroda_triple_iai') {
        if (qt < qs.windup) {
          targetPelvisY = 0.80; spineRx = 0.44; chestRy = 0.38; headRx = -0.20;
          rThighX = -0.68; rKneeX = 0.98; lThighX = 0.56; lKneeX = 0.80;
          rShX = -0.88; rShY = 0.62; rElX = -0.94; lShX = -0.65; lElX = -0.76;
        } else {
          targetPelvisY = 0.86; spineRx = 0.48;
          const bSign = (Math.floor((qt - qs.windup) / 0.20) % 2 === 0) ? -1 : 1;
          chestRy = 0.92 * bSign; rShX = -1.46; rShZ = 0.92 * bSign; rElX = -0.08; wPitch = -0.04; wRoll = 1.18 * bSign;
          emitTrail = qt < qs.windup + 0.66; trailColor = 0xfff09c;
        }
      } else if (qs.id === 'ws_grid') {
        if (qt < qs.windup) {
          const u = Ease.outCubic(clamp(qt / qs.windup, 0, 1));
          targetPelvisY = lerp(1.15, 0.96, u); spineRx = -0.14 * u; chestRy = Math.sin(qt * 8) * 0.25;
          rShX = lerp(-0.58, -2.52, u); rShZ = -0.24; rElX = -0.24; wPitch = -0.34; glintOpacity = 0.95;
        } else {
          targetPelvisY = 0.92; spineRx = 0.42; chestRy = 0.82;
          rShX = -1.42; rShZ = 0.88; rElX = -0.10; wRoll = 1.18;
          emitTrail = qt < qs.windup + 0.28; trailColor = 0xf4f0ff;
        }
      } else if (qs.id === 'vardar_orbit_throw') {
        if (qt < 0.16) {
          chestRy = -0.82; rShX = -1.35; rShZ = -0.92; rElX = -0.32;
        } else {
          chestRy = 0.64; rShX = -1.52; rShZ = 0.42; rElX = -0.08;
          lShX = -0.85; lShZ = 0.42; lElX = -0.68;
          emitTrail = qt < 0.30; trailColor = 0xff2846;
        }
      } else if (qs.id === 'sun_king_three_suns') {
        targetPelvisY = 1.22; spineRx = -0.18; headRx = -0.16;
        rClavZ = 0.24; rShX = -2.68; rShZ = -0.18; rElX = -0.18; wPitch = -0.18;
        glintOpacity = 0.96;
      }
    } else if (isSpecial) {
      blendSpeed = 28.0;
      const stT = sp.timer;
      if (sp.id === 'kuroda_iai') {
        if (stT < sp.windup) {
          targetPelvisY = 0.82; spineRx = 0.42; chestRy = 0.38; headRx = -0.20;
          rThighX = -0.66; rKneeX = 0.96; lThighX = 0.56; lKneeX = 0.78;
          rShX = -0.88; rShY = 0.62; rElX = -0.94; lShX = -0.65; lElX = -0.76;
        } else if (stT < sp.windup + sp.active) {
          targetPelvisY = 0.88; spineRx = 0.48; chestRy = -0.94;
          rShX = -1.46; rShZ = -0.92; rElX = -0.08; wPitch = -0.04; wRoll = -1.18;
          emitTrail = true; trailColor = 0xfff09c;
        } else {
          blendSpeed = 10.0; targetPelvisY = 1.08; chestRy = -0.50; rShX = -0.72; wPitch = -0.56;
        }
      } else if (sp.id === 'ws_abyssal_cleave' || sp.id === 'ws_abyssal_trace') {
        if (stT < sp.windup) {
          const u = Ease.outCubic(clamp(stT / sp.windup, 0, 1));
          targetPelvisY = lerp(1.15, 0.94, u); spineRx = 0.24 * u; chestRy = -0.86 * u;
          rShX = lerp(-0.58, -2.68, u); rShZ = -0.28; rElX = -0.24;
          lShX = lerp(-0.48, -2.44, u); lShZ = 0.20; wPitch = -0.32; glintOpacity = u * 0.95;
        } else if (stT < sp.windup + sp.active) {
          const u = smooth((stT - sp.windup) / sp.active);
          targetPelvisY = 0.86; spineRx = lerp(0.24, 0.54, u); chestRy = lerp(-0.86, 0.26, u);
          rShX = lerp(-2.68, -0.44, u); lShX = lerp(-2.44, -0.52, u); rElX = -0.08; wPitch = -0.38;
          emitTrail = true; trailColor = 0xf4dcff;
        } else {
          blendSpeed = 10.0; targetPelvisY = 1.04; spineRx = 0.22; rShX = -0.62;
        }
      } else if (sp.id === 'vardar_aura_burst') {
        if (stT < sp.windup) {
          const u = Ease.outCubic(clamp(stT / sp.windup, 0, 1));
          targetPelvisY = lerp(1.18, 0.92, u); spineRx = 0.34 * u; headRx = 0.22 * u;
          rShX = -1.24; rShZ = 0.34; rElX = -0.88; lShX = -1.24; lShZ = -0.34; lElX = -0.88;
          glintOpacity = u * 0.85;
        } else if (stT < sp.windup + sp.active) {
          targetPelvisY = 1.24; spineRx = -0.24; headRx = -0.22;
          rClavZ = 0.18; lClavZ = -0.18;
          rShX = -1.72; rShZ = -1.14; rElX = -0.14; lShX = -1.72; lShZ = 1.14; lElX = -0.14;
          emitTrail = true; trailColor = 0xff3b7a;
        } else {
          blendSpeed = 10.0; targetPelvisY = 1.10; spineRx = 0.16;
        }
      } else if (sp.id === 'sun_king_dawn' || sp.id === 'sun_king_fireline' || sp.id === 'sun_king_light_arrows') {
        if (sp.id === 'sun_king_light_arrows') {
          // Volley of Light Arrows: braces 2H greatsword on right shoulder while raising glowing left palm to conjure 5 radiant arrows!
          if (stT < sp.windup) {
            const u = Ease.outCubic(clamp(stT / sp.windup, 0, 1));
            targetPelvisY = 1.18; spineRx = -0.14 * u; headRx = -0.10 * u; chestRy = 0.24 * u;
            rClavZ = 0.14 * u; rShX = lerp(-0.58, -1.62, u); rShZ = -0.34; rElX = -1.08; wPitch = -0.58;
            lClavZ = -0.22 * u; lShX = lerp(-0.48, -2.28, u); lShZ = 0.42; lElX = -0.26;
            glintOpacity = u * 0.95;
          } else {
            // Sweeps left palm forward launching the staggered fan of 5 light arrows!
            const u = clamp((stT - sp.windup) / Math.max(0.05, sp.active), 0, 1);
            targetPelvisY = 1.14; spineRx = lerp(-0.14, 0.16, u); chestRy = lerp(0.24, -0.34, u);
            rShX = -1.45; rShZ = -0.34; rElX = -1.05; wPitch = -0.52;
            lShX = lerp(-2.28, -1.42, u); lShZ = lerp(0.42, 0.12, u); lElX = -0.14;
            glintOpacity = (1 - u) * 0.85;
          }
        } else if (sp.id === 'sun_king_fireline') {
          if (stT < sp.windup) {
            targetPelvisY = 1.24; spineRx = -0.22; rClavZ = 0.24; rShX = -2.76; rShZ = -0.14; wPitch = -0.24; glintOpacity = 0.92;
          } else if (stT < sp.windup + sp.active) {
            targetPelvisY = 0.84; spineRx = 0.56; rShX = -0.40; rElX = -0.08; wPitch = 0.60; emitTrail = true; trailColor = 0xffe490;
          } else { blendSpeed = 9.0; targetPelvisY = 1.06; }
        } else if (stT < sp.windup) {
          const u = Ease.outCubic(clamp(stT / sp.windup, 0, 1));
          targetPelvisY = 1.20; spineRx = -0.16 * u; headRx = -0.14 * u;
          rClavZ = 0.24 * u; rShX = lerp(-0.58, -2.62, u); rShZ = -0.22; rElX = -0.18; wPitch = -0.18;
          lShX = -1.48; lShZ = 0.68; glintOpacity = u * 0.95;
        } else if (stT < sp.windup + sp.active) {
          targetPelvisY = 1.16; spineRx = 0.20; chestRy = 0.45;
          rShX = -1.42; rShZ = 0.64; rElX = -0.14; wPitch = -0.12;
          emitTrail = true; trailColor = 0xffe490;
        } else {
          blendSpeed = 10.0; targetPelvisY = 1.14;
        }
      }
    } else if (st === 'posture_break') {
      blendSpeed = 14.0;
      const k = Ease.outCubic(clamp(t / 0.18, 0, 1));
      targetPelvisY = lerp(basePelvisY, 0.68, k); spineRx = 0.44 * k; headRx = 0.36 * k;
      rThighX = -0.96 * k; rKneeX = 1.56 * k; lThighX = 0.44 * k; lKneeX = 1.18 * k;
      rShX = -0.68; rShZ = -0.68 * k; lShX = -0.58; lShZ = 0.68 * k; wPitch = 0.52;
    } else if (st === 'guard_break') {
      blendSpeed = 20.0;
      spineRx = -0.36; chestRy = 0.48; rShX = -0.76; rShZ = -1.16; lShX = -0.76; lShZ = 1.16;
    } else if (st === 'parry_whiff') {
      blendSpeed = 16.0;
      targetPelvisY = basePelvisY - 0.04; chestRy = -0.34; rShX = -0.82; rShZ = -0.46; wPitch = -0.52; wRoll = 0.48;
    } else if (st === 'guard' || st === 'deflect_success') {
      blendSpeed = 24.0;
      targetPelvisY = basePelvisY - 0.08; spineRx = 0.14; chestRy = -0.04 + aimDelta * 0.45;
      rShX = -1.18; rShY = 0.32; rShZ = -0.10; rElX = -0.84;
      lShX = -1.08; lShY = -0.40; lShZ = 0.22; lElX = -0.88;
      wPitch = -0.40; wRoll = 0.88;
      if (st === 'deflect_success') { chestRy = 0.28; rShZ = -0.32; glintOpacity = clamp(1 - t / 0.18, 0, 1); }
    } else if (st === 'heal') {
      blendSpeed = 12.0;
      spineRx = -0.05; headRx = -0.16;
      lShX = -1.68; lShY = -0.28; lElX = -1.18;
      rShX = -0.32; rShZ = -0.26; wPitch = -0.46;
    } else if (st === 'hurt') {
      blendSpeed = 20.0;
      const hf = clamp(t / 0.25, 0, 1);
      spineRx = lerp(-0.30, 0.06, hf); chestRy = 0.36 * (1 - hf);
    } else if (st === 'dead') {
      blendSpeed = 6.5;
      const df = Ease.outCubic(clamp(t / 0.90, 0, 1));
      targetPelvisY = lerp(basePelvisY, 0.32, df); pelvisRx = lerp(0, -1.42, df);
    } else if (st === 'deathblow') {
      blendSpeed = 24.0; trailColor = 0xff4550;
      if (t < 0.28) {
        chestRy = -0.82; rShX = -1.08; rElX = -1.18; wPitch = 0.62;
      } else if (t < 0.56) {
        chestRy = 0.42; rShX = -1.52; rElX = -0.06; wPitch = 0.0; emitTrail = t < 0.46;
      } else {
        chestRy = -0.68; rShX = -2.28; rShZ = -0.48; wPitch = -0.34; emitTrail = t >= 0.62 && t <= 0.84;
      }
    } else if (st === 'attack' && p.move) {
      blendSpeed = 26.0;
      const mv = p.move;
      const sEnd = mv.startup, aEnd = sEnd + mv.active, rEnd = aEnd + mv.recovery;
      trailColor = mv.trailColor || trailColor;

      if (mv.id === 'slash1') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / Math.max(0.04, sEnd));
          targetPelvisY = lerp(basePelvisY, basePelvisY - 0.10, u); chestRy = lerp(-0.18, -0.92, u);
          rShX = -1.40; rShZ = lerp(-0.24, -1.06, u); rElX = -0.36; wPitch = -0.04; wRoll = -1.24;
        } else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          targetPelvisY = basePelvisY - 0.12; spineRx = 0.26; chestRy = lerp(-0.92, 0.92, u);
          rShX = -1.46; rShZ = lerp(-1.06, 0.88, u); rElX = -0.10; wPitch = -0.04; wRoll = lerp(-1.24, 1.20, u);
          if (type === 'vardar') { lShX = -1.18; lShZ = lerp(0.88, -0.45, u); lElX = -0.22; }
          emitTrail = true;
        } else {
          blendSpeed = 11.0;
          const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
          chestRy = lerp(0.92, -0.18, u); rShX = lerp(-1.46, -0.58, u); rShZ = lerp(0.88, -0.24, u);
        }
      } else if (mv.id === 'slash2') {
        if (mv.verticalChop) {
          // White Snake Hit 2: Crisp Vertical Overhead Scythe Chop!
          if (t < sEnd) {
            const u = Ease.outCubic(t / Math.max(0.04, sEnd));
            targetPelvisY = lerp(basePelvisY, basePelvisY - 0.08, u); spineRx = -0.20 * u; chestRy = 0;
            rShX = lerp(-0.58, -2.78, u); rShZ = -0.12; rElX = -0.26; wPitch = -0.28; wRoll = 0;
          } else if (t < aEnd) {
            const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
            targetPelvisY = lerp(basePelvisY - 0.08, basePelvisY - 0.22, u); spineRx = lerp(-0.20, 0.48, u);
            rShX = lerp(-2.78, -0.44, u); rElX = -0.08; wPitch = lerp(-0.28, 0.48, u); wRoll = 0;
            emitTrail = true;
          } else {
            blendSpeed = 11.0;
            const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
            rShX = lerp(-0.44, -0.58, u); spineRx = lerp(0.48, 0.08, u);
          }
        } else if (t < sEnd) {
          const u = Ease.outCubic(t / Math.max(0.04, sEnd));
          chestRy = lerp(0.18, 0.92, u); rShX = -1.36; rShZ = lerp(0.24, 0.96, u); rElX = -0.36; wPitch = -0.04; wRoll = 1.24;
        } else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          spineRx = 0.24; chestRy = lerp(0.92, -0.94, u);
          rShX = -1.44; rShZ = lerp(0.96, -1.04, u); rElX = -0.10; wPitch = -0.04; wRoll = lerp(1.24, -1.24, u);
          emitTrail = true;
        } else {
          blendSpeed = 11.0;
          const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
          chestRy = lerp(-0.94, -0.18, u); rShX = lerp(-1.44, -0.58, u); rShZ = lerp(-1.04, -0.24, u);
        }
      } else if (mv.id === 'slash3') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / Math.max(0.04, sEnd));
          targetPelvisY = lerp(basePelvisY, basePelvisY - 0.16, u); spineRx = 0.28; chestRy = -0.82 * u;
          rShX = -0.34; rShZ = -0.78; rElX = -0.38; wPitch = 0.18;
        } else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          targetPelvisY = lerp(basePelvisY - 0.16, basePelvisY + 0.06, u); spineRx = lerp(0.28, -0.14, u); chestRy = lerp(-0.82, 0.84, u);
          rShX = lerp(-0.34, -2.42, u); rShZ = lerp(-0.78, 0.64, u); rElX = -0.10; wPitch = -0.28;
          emitTrail = true;
        } else {
          blendSpeed = 10.5;
          const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
          chestRy = lerp(0.84, -0.18, u); rShX = lerp(-2.42, -0.58, u); rShZ = lerp(0.64, -0.24, u);
        }
      } else if (mv.id === 'thrust') {
        if (t < sEnd) {
          const u = Ease.outCubic(t / Math.max(0.04, sEnd));
          targetPelvisY = lerp(basePelvisY, basePelvisY - 0.20, u); spineRx = 0.34 * u; chestRy = -0.74 * u;
          rShX = -0.40; rElX = -1.24; wPitch = 0.08;
        } else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          targetPelvisY = basePelvisY - 0.22; spineRx = 0.44; chestRy = lerp(-0.74, 0.26, u);
          rShX = lerp(-0.40, -1.54, u); rElX = lerp(-1.24, -0.06, u); wPitch = 0.0;
          emitTrail = true;
        } else {
          blendSpeed = 11.0;
          const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
          spineRx = lerp(0.44, 0.08, u); rShX = lerp(-1.54, -0.58, u);
        }
      } else if (mv.id === 'heavy') {
        if (mv.spinHeavy && t < sEnd * 0.72) {
          // White Snake 360° Rolling Tempest Heavy Wind-up Spin!
          directSpin = true;
          directSpinAngle = clamp(t / Math.max(0.05, sEnd * 0.72), 0, 1) * Math.PI * 2.0;
          targetPelvisY = basePelvisY - 0.06; spineRx = 0.24;
          rShX = -1.42; rShZ = -0.88; rElX = -0.16; wPitch = -0.14; wRoll = -1.24;
          emitTrail = true;
        } else if (t < sEnd) {
          const u = Ease.outCubic(t / Math.max(0.05, sEnd));
          const hop = mv.hopHeavy ? Math.sin(u * Math.PI) * 0.44 : 0;
          targetPelvisY = lerp(basePelvisY, basePelvisY - 0.14, u) + hop;
          spineRx = -0.22 * u; rClavZ = 0.24 * u; lClavZ = -0.20 * u;
          rShX = lerp(-0.58, -2.74, u); rShZ = -0.14; rElX = -0.24;
          lShX = lerp(-0.48, -2.52, u); lShZ = 0.14; lElX = -0.32;
          wPitch = -0.26; wRoll = 0; glintOpacity = u > 0.3 ? 0.90 : 0;
        } else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          targetPelvisY = lerp(basePelvisY - 0.08, basePelvisY - 0.30, u);
          spineRx = lerp(-0.22, 0.54, u);
          rShX = lerp(-2.74, -0.44, u); lShX = lerp(-2.52, -0.56, u); rElX = -0.08;
          wPitch = lerp(-0.26, 0.54, u); wRoll = 0;
          emitTrail = true;
        } else {
          blendSpeed = 9.0;
          const u = Ease.outCubic((t - aEnd) / Math.max(0.05, rEnd - aEnd));
          targetPelvisY = lerp(basePelvisY - 0.30, basePelvisY, u);
          spineRx = lerp(0.54, 0.08, u); rShX = lerp(-0.44, -0.58, u);
        }
      } else if (mv.id === 'air_slash') {
        if (t < sEnd) { spineRx = 0.18; chestRy = -0.92; rShX = -2.26; rShZ = -0.68; }
        else if (t < aEnd) {
          const u = smooth((t - sEnd) / Math.max(0.04, mv.active));
          spineRx = 0.32; chestRy = lerp(-0.92, 0.92, u);
          rShX = lerp(-2.26, -0.54, u); rShZ = lerp(-0.68, 0.78, u); rElX = -0.10; emitTrail = true;
        }
      } else if (mv.id === 'plunge_heavy') {
        if (!p.plungeLanded) {
          spineRx = -0.16; rShX = -2.80; lShX = -2.62; wPitch = -0.26; glintOpacity = 0.88; emitTrail = true;
        } else {
          const lt = p.plungeLandTimer || 0;
          targetPelvisY = lt < 0.16 ? basePelvisY - 0.32 : lerp(basePelvisY - 0.32, basePelvisY, clamp((lt - 0.16) / 0.34, 0, 1));
          spineRx = lt < 0.16 ? 0.54 : lerp(0.54, 0.08, clamp((lt - 0.16) / 0.34, 0, 1));
          rShX = lt < 0.16 ? -0.44 : -0.58; lShX = lt < 0.16 ? -0.54 : -0.48; wPitch = lt < 0.16 ? 0.52 : -0.96;
          emitTrail = lt < 0.18;
        }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    if (directSpin) {
      rig.pelvis.rotation.set(0.16, directSpinAngle, 0);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    }
    slerpJoint(rig.spine, spineRx, spineRy, spineRz, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, chestRz, alpha);
    if (rig.neck) slerpJoint(rig.neck, 0, headRy * 0.5, 0, alpha);
    slerpJoint(rig.head, headRx, headRy * 0.5, 0, alpha);

    if (rig.armR.clavicle) slerpJoint(rig.armR.clavicle, 0, 0, rClavZ, alpha);
    if (rig.armL.clavicle) slerpJoint(rig.armL.clavicle, 0, 0, lClavZ, alpha);
    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);
    slerpJoint(rig.weaponPivot, wPitch, wYaw, wRoll, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitch, -wYaw, -wRoll, alpha);

    if (rig.legR) {
      slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
      slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
      slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    }
    if (rig.legL) {
      slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
      slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
      slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);
    }

    // Secondary cloth/armor springs
    if (rig.oSode) {
      const armVelR = (rShX - this.prevArmRX) / Math.max(0.016, dt || 0.016);
      const armVelL = (lShX - this.prevArmLX) / Math.max(0.016, dt || 0.016);
      this.prevArmRX = rShX; this.prevArmLX = lShX;
      this.sodeBounceR += (clamp(-rShX * 0.24 - armVelR * 0.012, 0.05, 0.80) - this.sodeBounceR) * Math.min(1, (dt || 0.016) * 11);
      this.sodeBounceL += (clamp(-lShX * 0.24 - armVelL * 0.012, 0.05, 0.80) - this.sodeBounceL) * Math.min(1, (dt || 0.016) * 11);
      for (const sode of rig.oSode) sode.pivot.rotation.x = -(sode.sign < 0 ? this.sodeBounceR : this.sodeBounceL);
    }
    if (rig.kusazuriTassets) {
      const cf = clamp((basePelvisY - this.pelvisY) * 0.65 + speed * 0.04, 0.06, 0.62);
      for (let i = 0; i < rig.kusazuriTassets.length; i++) {
        rig.kusazuriTassets[i].pivot.rotation.x = -(cf + Math.abs(i < 3 ? rThighX : lThighX) * 0.25);
      }
    }
    if (rig.obiTassels) {
      for (let i = 0; i < rig.obiTassels.length; i++) {
        rig.obiTassels[i].rotation.x = -this.springLagFwd * 0.35 + Math.sin(time * 4.8 + i) * 0.08;
      }
    }
    if (rig.cloakPanels) {
      const airBoost = !grounded ? 0.38 : 0;
      const rollBoost = st === 'roll' ? 0.40 : 0;
      const baseFlare = clamp(0.12 + speed * 0.055 + airBoost + rollBoost + (directSpin ? 0.50 : 0), 0.10, 0.85);
      const sign = (type === 'white_snake') ? -1 : 1;
      for (const cp of rig.cloakPanels) {
        const wave = Math.sin(time * 4.8 + cp.idx * 0.85) * 0.045;
        cp.pivot.rotation.x += ((sign * (baseFlare + wave)) - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 12);
      }
    }

    if (rig.glintMat) rig.glintMat.opacity = glintOpacity;
    rig.root.updateMatrixWorld(true);
    const sheathedK = type === 'kuroda' && ((isSpecial && sp.id === 'kuroda_iai' && sp.timer < sp.windup) || (isQSpecial && qs.id === 'kuroda_triple_iai' && qs.timer < qs.sheathEnd));
    const oneHandCast = type === 'sun_king' && isSpecial && sp.id === 'sun_king_light_arrows';
    if (rig.secondaryGripAnchor && !sheathedK && !oneHandCast && st !== 'heal' && st !== 'roll' && st !== 'dead' && st !== 'posture_break') {
      attachSecondaryHandToHilt(rig, 0.96);
    }
    return { emitTrail, emitTrailL: emitTrail && !!rig.leftWeaponPivot, trailColor, trailColorL: trailColor, footPlant };
  }

  /* ========================================================================
     10. Rival Hero Bosses Animator (Bosses V–VIII: Shadow Shinobi, Scarred
         Vanguard, The Nobody & The Crow as Aggressive 1-Phase Bosses!)
     ======================================================================== */
  updateRivalBoss(b, dt, time, windX = 0, windZ = 0, snap = false) {
    const rig = this.rig;
    const fType = b.fighterType;
    rig.root.position.set(b.x, b.y || 0, b.z);
    rig.root.rotation.y = b.yaw;

    if (rig.dropShadow) {
      const h = b.y || 0;
      rig.dropShadow.position.set(b.x, 0.022, b.z);
      const sc = clamp((1.0 - h * 0.12) * (b.visualScale || 1.12), 0.58, 1.28);
      rig.dropShadow.scale.set(sc, sc, 1);
      rig.dropShadow.material.opacity = clamp(0.70 - h * 0.10, 0.30, 0.70);
    }

    const flashHex = b.guardCounterArmed ? 0x4a2024 : (b.hitFlash > 0 ? 0x5c2228 : 0x000000);
    for (const m of rig.flashMaterials) m.emissive.setHex(flashHex);
    if (rig.gourdMesh) rig.gourdMesh.visible = false;

    const speed = Math.hypot(b.vx || 0, b.vz || 0);
    this.updateSprings(b.vx || 0, b.vz || 0, b.yaw, windX, windZ, dt || 0.016);

    const st = b.state;
    const t = b.stateTimer;
    const m = b.moveId;
    const tm = b.moveTimings || {};
    const grounded = b.grounded !== false;

    let footPlant = false;
    const strideActive = grounded && (st === 'idle' || st === 'intro' || (st === 'attack' && m === 'vanguard_bullrush' && t < (tm.runDur || 0)));
    if (strideActive && speed > 0.22 && dt > 0) {
      this.stridePhase += speed * dt * 2.45;
      const s = Math.sin(this.stridePhase);
      if (s * this.footSign < 0) {
        this.footSign = -this.footSign;
        footPlant = true;
      }
    }

    const basePelvisY = fType === 'vanguard' ? 0.96 : (fType === 'crow' ? 0.92 : (fType === 'nobody' ? 0.89 : 0.85));
    const breathe = Math.sin(time * 3.0) * 0.014;

    let targetPelvisY = basePelvisY + breathe;
    let pelvisRx = 0, pelvisRy = 0, pelvisRz = 0;
    let spineRx = 0.14, spineRy = 0, chestRx = 0.06, chestRy = -0.18;
    let headRx = 0.06, headRy = 0;

    let rShX = -0.58, rShY = 0.12, rShZ = -0.24, rElX = -0.74;
    let lShX = -0.52, lShY = -0.24, lShZ = 0.24, lElX = -0.82;
    let wPitchR = fType === 'crow' ? -1.14 : -0.90, wYawR = 0, wRollR = 0.16;
    let wPitchL = fType === 'nobody' ? -0.86 : -1.56, wYawL = fType === 'nobody' ? 0 : -0.38, wRollL = fType === 'nobody' ? -0.14 : 0.18;

    if (fType === 'vanguard') {
      // Single 1H Oversized Ultra Greatsword (+22% bigger) Weighted Right-Shoulder Carry!
      rShX = -0.68; rShZ = -0.28; rElX = -1.28; wPitchR = -1.56; wYawR = 0.34; wRollR = -0.16;
      lShX = -0.20; lShZ = 0.22; lElX = -0.36;
      chestRy = 0;
    }

    let rThighX = -0.20, rKneeX = 0.34, rAnkleX = -0.14;
    let lThighX = 0.18, lKneeX = 0.30, lAnkleX = -0.12;

    let blendSpeed = 14.0;
    let emitTrail = false;
    let emitTrailL = false;
    let trailColor = fType === 'nobody' ? 0x2beaff : (fType === 'crow' ? 0xdbe6f2 : (fType === 'vanguard' ? 0xe6eef8 : 0xeaf4ff));
    let trailColorL = 0xff4652;
    let glintOpacity = 0;
    let directSpin = false;
    let directSpinAngle = b.spinAngle || 0;
    let glitchBoost = 0;
    const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

    if (strideActive && speed > 0.22) {
      const amp = clamp(speed / 5.2, 0.22, 1.25);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      targetPelvisY = basePelvisY - 0.02 + Math.abs(c) * 0.048 * amp;
      spineRx = 0.16 + 0.08 * amp;
      pelvisRy = s * 0.15 * amp;
      rThighX = -s * 0.72 * amp; rKneeX = Math.max(0.10, c * 0.80 * amp + 0.20);
      lThighX = s * 0.72 * amp;  lKneeX = Math.max(0.10, -c * 0.80 * amp + 0.20);
    }

    if (st === 'dead') {
      blendSpeed = 7.0;
      const df = Ease.outCubic(clamp(t / 0.90, 0, 1));
      targetPelvisY = lerp(basePelvisY, 0.18, df);
      pelvisRx = lerp(0, -1.46, df);
    } else if (st === 'stagger' || st === 'deathblow_victim') {
      blendSpeed = 14.0;
      targetPelvisY = basePelvisY - 0.34; spineRx = 0.44; headRx = 0.38;
      rThighX = -0.98; rKneeX = 1.62; lThighX = 0.46; lKneeX = 1.22;
      rShX = -0.62; rShZ = -0.64; lShX = -0.56; lShZ = 0.64; wPitchR = 0.48; wPitchL = 0.48;
    } else if (st === 'attack') {
      blendSpeed = 26.0;
      const act = !!b.activeAttack;

      // Helper for alternating crisp horizontal/diagonal combo rhythms
      const poseSlashR = (wind, actPhase, dir = 1) => {
        if (wind) {
          chestRy = -0.88 * dir; rShX = -1.36; rShZ = -0.96 * dir; rElX = -0.42; wPitchR = 0.04; wRollR = -1.20 * dir;
        } else if (actPhase) {
          spineRx = 0.26; chestRy = 0.88 * dir; rShX = -1.44; rShZ = 0.84 * dir; rElX = -0.10; wPitchR = -0.04; wRollR = 1.16 * dir;
          emitTrail = true;
        }
      };

      if (m === 'shinobi_vault_plunge' || m === 'nobody_glitch_dive' || m === 'crow_feather_dive') {
        glitchBoost = 1.1;
        if (t < tm.leap) {
          targetPelvisY = basePelvisY + 0.06; spineRx = -0.18;
          rShX = -2.82; rShZ = -0.12; rElX = -0.28; lShX = -2.62; lShZ = 0.14; wPitchR = -0.34;
          rThighX = -0.76; rKneeX = 1.18; lThighX = -0.28; lKneeX = 0.74;
          glintOpacity = 0.85; emitTrail = true;
        } else if (t < tm.landEnd) {
          targetPelvisY = basePelvisY - 0.24; spineRx = 0.56;
          rShX = -0.46; lShX = -0.56; rElX = -0.08; wPitchR = 0.48; emitTrail = true;
        } else {
          blendSpeed = 10.0; targetPelvisY = basePelvisY - 0.08; spineRx = 0.26;
        }
      } else if (m === 'shadow_flurry') {
        if (t < tm.w1) poseSlashR(true, false, 1);
        else if (t < tm.a1End) poseSlashR(false, true, 1);
        else if (t < tm.w2End) poseSlashR(true, false, -1);
        else if (t < tm.a2End) poseSlashR(false, true, -1);
        else if (t < tm.w3End) {
          if (b.moveOpts.branch === 'feint') {
            spineRx = -0.18; rShX = -2.82; lShX = -2.72; wPitchR = -0.42; glintOpacity = b.feintGlintTimer > 0 ? 0.95 : 0.4;
          } else {
            targetPelvisY = 0.72; spineRx = 0.36; poseSlashR(true, false, 1);
          }
        } else if (t < tm.a3End) {
          if (b.moveOpts.branch === 'feint') { spineRx = 0.52; rShX = -0.48; lShX = -0.54; wPitchR = -0.38; emitTrail = true; trailColor = 0xffcf64; }
          else { targetPelvisY = 0.70; poseSlashR(false, true, 1); }
        } else if (t < tm.w4End) poseSlashR(true, false, -1);
        else if (t < tm.a4End) poseSlashR(false, true, -1);
        else if (tm.w5End && t < tm.w5End) { targetPelvisY = 0.74; chestRy = -0.82; rShX = -1.42; rShZ = -0.96; }
        else if (tm.a5End && t < tm.a5End) { directSpin = true; targetPelvisY = 0.74; rShX = -1.46; rShZ = -0.92; wRollR = -1.28; emitTrail = true; }
        else { blendSpeed = 10.0; targetPelvisY = basePelvisY; }
      } else if (m === 'shinobi_ichimonji') {
        const inWind = t < tm.w1 || (t >= tm.a1End && t < tm.w2End);
        if (inWind) {
          spineRx = -0.18; rShX = -2.84; lShX = -2.72; wPitchR = -0.44; glintOpacity = 0.85;
        } else if (act) {
          targetPelvisY = 0.68; spineRx = 0.52; rShX = -0.50; lShX = -0.56; rElX = -0.08; wPitchR = -0.40; emitTrail = true; trailColor = 0xffce64;
        } else { blendSpeed = 10.0; }
      } else if (m === 'shinobi_thrust') {
        if (t < tm.windEnd) { targetPelvisY = 0.74; spineRx = 0.30; chestRy = -0.78; rShX = -0.42; rElX = -1.28; wPitchR = 0.12; glintOpacity = 0.90; }
        else if (t < tm.actEnd) { targetPelvisY = 0.72; spineRx = 0.44; chestRy = 0.28; rShX = -1.56; rElX = -0.05; wPitchR = 0.0; emitTrail = true; trailColor = 0xff424c; }
        else { blendSpeed = 10.0; }
      } else if (m === 'shinobi_spin_counter') {
        if (t < tm.a1End) { directSpin = true; targetPelvisY = 0.74; rShX = -1.46; rShZ = -0.92; wRollR = -1.28; emitTrail = true; }
        else { blendSpeed = 10.0; }
      } else if (m === 'shinobi_wide_sweep') {
        if (t < tm.wind) {
          targetPelvisY = 0.68; spineRx = 0.36; chestRy = -1.04; rShX = -1.38; rShZ = -1.10; wRollR = -1.30; glintOpacity = 0.90;
        } else if (t < tm.actEnd) {
          targetPelvisY = 0.70; spineRx = 0.34; chestRy = 1.04; rShX = -1.44; rShZ = 0.96; rElX = -0.08; wRollR = 1.28; emitTrail = true; trailColor = 0xff626c;
        } else { blendSpeed = 9.0; targetPelvisY = 0.84; }
      } else if (m === 'vanguard_flurry_7') {
        const idx = b.moveOpts.hitIdx || 0;
        const flip = (idx % 2 === 0) ? 1 : -1;
        if (act) {
          if (idx === 6) {
            targetPelvisY = 0.72; spineRx = 0.54; rShX = -0.44; rShZ = -0.14; wPitchR = 0.44; emitTrail = true; trailColor = 0xffe49e;
          } else {
            poseSlashR(false, true, flip);
          }
        } else if (!b.inRecovery) {
          if (idx === 6) { spineRx = -0.20; rShX = -2.86; wPitchR = -0.34; glintOpacity = 0.90; }
          else poseSlashR(true, false, flip);
        } else { blendSpeed = 8.5; }
      } else if (m === 'vanguard_jump_line') {
        if (t < tm.leap) {
          spineRx = -0.20; rShX = -2.86; rShZ = -0.18; wPitchR = -0.34; glintOpacity = 0.90; emitTrail = true;
        } else if (t < tm.landEnd) {
          targetPelvisY = 0.70; spineRx = 0.56; rShX = -0.42; wPitchR = 0.52; emitTrail = true; trailColor = 0xffb86c;
        } else { blendSpeed = 8.5; }
      } else if (m === 'nobody_multi_dash') {
        glitchBoost = 1.5;
        if (b.isDashing) {
          targetPelvisY = 0.64; spineRx = 0.46; chestRy = 0.82; rShX = -1.46; rShZ = 0.88; lShX = -1.46; lShZ = -0.88;
          emitTrail = true; emitTrailL = true; trailColor = 0x2beaff; trailColorL = 0x62f4ff;
        } else if (!b.inRecovery) {
          targetPelvisY = 0.72; spineRx = 0.36; chestRy = -0.88; rShX = -1.32; rShZ = -0.96; lShX = -1.32; lShZ = 0.96; glintOpacity = 0.88;
        } else { blendSpeed = 10.0; }
      } else if (m === 'crow_tornado_spin' || m === 'crow_aerial_sweep' || m === 'crow_chain_slam' || m === 'crow_shockwave') {
        if (m === 'crow_tornado_spin') {
          if (t < tm.spinEnd) {
            directSpin = true; targetPelvisY = 0.94; spineRx = 0.16; rShX = -1.44; rShZ = -0.88; wRollR = -1.30; emitTrail = true;
          } else { blendSpeed = 9.0; }
        } else if (m === 'crow_aerial_sweep') {
          if (t < tm.sweepStart) {
            targetPelvisY = 0.98; spineRx = -0.14; rShX = -2.42; wPitchR = -0.30; glintOpacity = 0.92;
          } else if (t < tm.sweepEnd) {
            targetPelvisY = 0.86; spineRx = 0.54; chestRy = 0.82; rShX = -1.48; rShZ = 0.88; wRollR = 1.24; emitTrail = true; trailColor = 0xdbe6f2;
          } else { blendSpeed = 9.0; }
        } else if (m === 'crow_chain_slam') {
          if (t < tm.zipEnd) {
            spineRx = t >= tm.castEnd ? 0.54 : 0.24; lShX = -1.58; lShZ = 0.12; rShX = t >= tm.castEnd ? -2.48 : 0.36; emitTrail = t >= tm.castEnd;
          } else if (t < tm.slamEnd) {
            targetPelvisY = 0.74; spineRx = 0.58; rShX = -0.38; wPitchR = 0.54; emitTrail = true; trailColor = 0xffd28a;
          } else { blendSpeed = 9.0; }
        } else if (m === 'crow_shockwave') {
          if (t < tm.wind) {
            spineRx = -0.20; rShX = -2.76; wPitchR = -0.26; glintOpacity = 0.88;
          } else if (t < tm.actEnd) {
            targetPelvisY = 0.74; spineRx = 0.56; rShX = -0.40; wPitchR = 0.54; emitTrail = true; trailColor = 0xdbe6f2;
          } else { blendSpeed = 9.0; }
        }
      } else if (m === 'vanguard_xguard') {
        if (tm.counterStart < 0) {
          // Crossed-Slab X-Guard Counter Stance!
          targetPelvisY = 0.88; spineRx = 0.16; chestRy = 0;
          rShX = -1.24; rShY = 0.38; rShZ = 0.22; rElX = -0.86; wPitchR = -0.42; wRollR = 0.72;
          lShX = -1.24; lShY = -0.38; lShZ = -0.22; lElX = -0.86; wPitchL = -0.42; wRollL = -0.72;
          glintOpacity = b.guardCounterArmed ? 0.75 : 0;
        } else {
          const ct = t - tm.counterStart;
          if (ct < tm.counterWind) {
            rShX = -1.40; rShZ = -1.12; lShX = -1.40; lShZ = 1.12; wPitchR = 0; wPitchL = 0; glintOpacity = 0.95;
          } else if (ct < tm.counterWind + tm.counterAct) {
            spineRx = 0.42; rShX = -1.46; rShZ = 0.78; lShX = -1.46; lShZ = -0.78;
            wPitchR = -0.06; wPitchL = -0.06; emitTrail = true; emitTrailL = true; trailColor = 0xff3b48;
          } else { blendSpeed = 9.0; }
        }
      } else if (m === 'vanguard_chain' || m === 'vanguard_flurry' || m === 'vanguard_bullrush') {
        if (m === 'vanguard_bullrush' && t < tm.runDur) {
          spineRx = 0.34; rShX = -0.52; rShZ = -0.48; lShX = -0.52; lShZ = 0.48;
        } else if (act) {
          const isSlam = (m === 'vanguard_chain' && tm.a4End && t >= tm.w4End) || (m === 'vanguard_flurry' && t >= tm.w3End);
          if (isSlam) {
            targetPelvisY = 0.70; spineRx = 0.54;
            rShX = -0.46; rShZ = -0.18; rElX = -0.08; wPitchR = -0.38;
            lShX = -0.46; lShZ = 0.18; lElX = -0.08; wPitchL = -0.38;
            emitTrail = true; emitTrailL = true; trailColor = 0xffe49e; trailColorL = 0xff3b48;
          } else {
            const flip = (t >= tm.w2End && t < tm.a2End) ? -1 : 1;
            spineRx = 0.28; chestRy = 0.78 * flip;
            rShX = -1.42; rShZ = 0.78 * flip; rElX = -0.10; wPitchR = -0.04; wRollR = 1.15 * flip;
            lShX = -1.42; lShZ = -0.78 * flip; lElX = -0.10; wPitchL = -0.04; wRollL = -1.15 * flip;
            emitTrail = true; emitTrailL = true;
            if (m === 'vanguard_flurry') { trailColor = 0xff3b48; trailColorL = 0xffe49e; }
          }
        } else if (!b.inRecovery) {
          const prepSlam = (m === 'vanguard_chain' && tm.w4End && t >= tm.a3End && t < tm.w4End) || (m === 'vanguard_flurry' && t >= tm.a2End && t < tm.w3End);
          if (prepSlam) {
            spineRx = -0.18; rShX = -2.86; rShZ = -0.22; lShX = -2.86; lShZ = 0.22; wPitchR = -0.36; wPitchL = -0.36; glintOpacity = 0.90;
          } else {
            chestRy = -0.82; rShX = -1.34; rShZ = -0.96; lShX = -1.34; lShZ = 0.96; wPitchR = 0; wPitchL = 0;
          }
        } else { blendSpeed = 8.5; }
      } else if (m === 'nobody_neon_chain' || m === 'nobody_dash_mixup' || m === 'nobody_shuriken_rush') {
        glitchBoost = 1.2;
        const isDashingSlide = (m === 'nobody_dash_mixup' && t < tm.dash2) ||
          (m === 'nobody_neon_chain' && b.moveOpts.doFlankDash && t >= tm.a3End && t < tm.dashEnd) ||
          (m === 'nobody_shuriken_rush' && t >= tm.throwAt + 0.06 && t < tm.dashEnd);
        if (isDashingSlide) {
          targetPelvisY = 0.64; spineRx = 0.46; pelvisRy = -0.32;
          rShX = 0.62; rShZ = -0.44; rElX = -0.22; wPitchR = -0.32;
          lShX = -1.12; lShZ = 0.42; lThighX = -0.80; lKneeX = 0.92; rThighX = 0.72; emitTrail = true;
        } else if (m === 'nobody_shuriken_rush' && t < tm.throwAt + 0.06) {
          chestRy = -0.58; lShX = -1.48; lShZ = 0.84; lElX = -0.10; glintOpacity = 0.85;
        } else if (m === 'nobody_neon_chain' && t >= tm.w4End && t < tm.a4End) {
          directSpin = true; targetPelvisY = 0.72; rShX = -1.46; rShZ = -0.92; wRollR = -1.30; emitTrail = true; trailColor = 0x62f4ff;
        } else if (act) {
          const isHeavy = m === 'nobody_shuriken_rush' || (m === 'nobody_dash_mixup' && b.moveOpts.isGuardBreak);
          if (isHeavy) {
            targetPelvisY = 0.66; spineRx = 0.48; rShX = -0.50; lShX = -0.58; wPitchR = -0.40;
            emitTrail = true; trailColor = b.moveOpts.isGuardBreak ? 0xff3b52 : 0x90faff;
          } else if (m === 'nobody_dash_mixup') {
            targetPelvisY = 0.70; spineRx = 0.44; rShX = -1.56; rElX = -0.04; wPitchR = 0; emitTrail = true; trailColor = 0x80f8ff;
          } else {
            const flip = (t >= tm.w2End && t < tm.a2End) ? -1 : 1;
            poseSlashR(false, true, flip);
          }
        } else if (!b.inRecovery) {
          poseSlashR(true, false, (t >= tm.a1End && t < tm.w2End) ? -1 : 1);
          if (b.moveOpts.isGuardBreak) glintOpacity = 0.90;
        } else { blendSpeed = 12.0; }
      } else if (m === 'crow_spin_plunge' || m === 'crow_polearm_dance' || m === 'crow_swoop_flank' || m === 'crow_chain_snare') {
        if (m === 'crow_spin_plunge' && !b.moveOpts.feintThrust && t >= tm.a1End && t < tm.s2End) {
          directSpin = true; targetPelvisY = 0.84; spineRx = 0.24;
          rShX = -1.44; rShZ = -0.88; rElX = -0.12; wPitchR = -0.06; wRollR = -1.32; emitTrail = true;
        } else if (m === 'crow_spin_plunge' && !b.moveOpts.feintThrust && t >= tm.s2End && t < tm.hopEnd) {
          spineRx = -0.22; rShX = -2.78; lShX = -2.55; wPitchR = -0.26; glintOpacity = 0.85;
        } else if (m === 'crow_chain_snare' && t < tm.zipEnd) {
          spineRx = t >= tm.castEnd ? 0.56 : 0.24;
          lShX = -1.58; lShZ = 0.12; lElX = -0.08;
          rShX = t >= tm.castEnd ? -2.42 : 0.38; rShZ = -0.40;
          emitTrail = t >= tm.castEnd;
        } else if (m === 'crow_swoop_flank' && t < tm.swoopEnd) {
          targetPelvisY = 0.62; pelvisRx = 0.52; spineRx = 0.44; rShX = 0.52; rShZ = -0.62;
        } else if (act) {
          const isSlam = m === 'crow_chain_snare' || (m === 'crow_spin_plunge' && !b.moveOpts.feintThrust && t >= tm.hopEnd);
          if (isSlam) {
            targetPelvisY = 0.76; spineRx = 0.58; rShX = -0.38; lShX = -0.62; wPitchR = 0.54;
            emitTrail = true; trailColor = 0xffd28a;
          } else {
            poseSlashR(false, true, (t >= tm.w2End && t < tm.a2End) ? -1 : 1);
          }
        } else if (!b.inRecovery) {
          poseSlashR(true, false, 1);
          if (b.feintGlintTimer > 0) glintOpacity = 0.90;
        } else { blendSpeed = 10.0; }
      }
    }

    const alpha = snap ? 1 : (1 - Math.exp(-blendSpeed * dt));
    this.pelvisY += (targetPelvisY - this.pelvisY) * alpha;
    rig.pelvis.position.y = this.pelvisY;

    if (directSpin) {
      rig.pelvis.rotation.set(0.14, directSpinAngle, 0);
    } else {
      slerpJoint(rig.pelvis, pelvisRx, pelvisRy, pelvisRz, alpha);
    }
    slerpJoint(rig.spine, spineRx, spineRy, 0, alpha);
    slerpJoint(rig.chest, chestRx, chestRy, 0, alpha);
    if (rig.neck) slerpJoint(rig.neck, 0, headRy, 0, alpha);
    slerpJoint(rig.head, headRx, headRy, 0, alpha);

    slerpJoint(rig.armR.upperArm, rShX, rShY, rShZ, alpha);
    slerpJoint(rig.armR.elbow, rElX, 0, 0, alpha);
    slerpJoint(rig.armL.upperArm, lShX, lShY, lShZ, alpha);
    slerpJoint(rig.armL.elbow, lElX, 0, 0, alpha);

    slerpJoint(rig.rightWeaponPivot || rig.weaponPivot, wPitchR, wYawR, wRollR, alpha);
    if (rig.leftWeaponPivot) slerpJoint(rig.leftWeaponPivot, wPitchL, wYawL, wRollL, alpha);

    slerpJoint(rig.legR.thigh, rThighX, 0, 0, alpha);
    slerpJoint(rig.legR.knee, rKneeX, 0, 0, alpha);
    slerpJoint(rig.legR.ankle, rAnkleX, 0, 0, alpha);
    slerpJoint(rig.legL.thigh, lThighX, 0, 0, alpha);
    slerpJoint(rig.legL.knee, lKneeX, 0, 0, alpha);
    slerpJoint(rig.legL.ankle, lAnkleX, 0, 0, alpha);

    // Secondary springs for each Rival Boss rig!
    if (rig.scarfTails) {
      for (const stail of rig.scarfTails) {
        for (let s = 0; s < stail.chain.length; s++) {
          stail.chain[s].rotation.x = 0.22 + clamp(this.springLagFwd * 0.45, -0.2, 0.8) + Math.sin(time * 8.6 + s + stail.side) * 0.10;
        }
      }
    }
    if (rig.obiTails) {
      for (const otail of rig.obiTails) {
        for (let s = 0; s < otail.chain.length; s++) {
          otail.chain[s].rotation.x = 0.16 + clamp(this.springLagFwd * 0.40, -0.2, 0.78) + Math.sin(time * 7.2 + s + otail.side) * 0.08;
        }
      }
    }
    if (rig.cloakPanels) {
      const baseFlare = clamp(0.14 + speed * 0.055 + (directSpin ? 0.52 : 0) + (!grounded ? 0.40 : 0), 0.12, 0.88);
      for (const cp of rig.cloakPanels) {
        cp.pivot.rotation.x += ((baseFlare + Math.sin(time * 5.0 + cp.idx * 0.85) * 0.045) - cp.pivot.rotation.x) * Math.min(1, (dt || 0.016) * 12);
      }
    }
    if (rig.faceGlyph) {
      const tick = Math.floor(time * 18);
      rig.faceGlyph.position.x = 0.034 + ((tick % 9 === 0) ? Math.sin(tick * 13.7) * 0.014 : 0);
    }
    if (rig.glitchCubes) {
      const count = rig.glitchCount || 20;
      const gDummy = this._glitchDummy;
      for (let i = 0; i < count; i++) {
        const phase = time * (5.5 + (i % 5) * 1.4) + i * 2.13;
        const flicker = Math.sin(phase * 2.1) > (0.35 - glitchBoost * 0.5);
        if (!flicker || st === 'dead') { gDummy.scale.set(0, 0, 0); }
        else {
          const spR = 1.0 + glitchBoost * 0.8;
          gDummy.position.set(Math.sin(phase) * 0.34 * spR, 0.8 + (i % 5) * 0.22, -0.2 - Math.abs(Math.cos(phase)) * 0.4 * spR);
          gDummy.rotation.set(phase * 0.4, phase * 0.7, 0);
          gDummy.scale.setScalar(0.65 + (i % 4) * 0.12);
        }
        gDummy.updateMatrix();
        rig.glitchCubes.setMatrixAt(i, gDummy.matrix);
      }
      rig.glitchCubes.instanceMatrix.needsUpdate = true;
    }

    if (rig.wingsGroup) {
      const showW = st === 'attack' && (m === 'crow_tornado_spin' || m === 'crow_aerial_sweep') && !b.inRecovery;
      rig.wingsGroup.visible = showW;
      if (showW && rig.wingL && rig.wingR) {
        const fl = Math.sin(time * 18) * 0.30;
        rig.wingL.rotation.set(0.18, -0.32, 0.22 + fl);
        rig.wingR.rotation.set(0.18, 0.32, -0.22 - fl);
      }
    }

    if (rig.glintMat) rig.glintMat.opacity = glintOpacity;
    if (rig.leftGlintMat) rig.leftGlintMat.opacity = glintOpacity;
    rig.root.updateMatrixWorld(true);
    if (fType === 'crow' && rig.secondaryGripAnchor && st !== 'dead' && st !== 'stagger' && st !== 'deathblow_victim' && !(m === 'crow_chain_slam' && t < (tm.zipEnd || 0))) {
      attachSecondaryHandToHilt(rig, 0.94);
    }
    if (fType === 'nobody' && rig.leftWeaponPivot) {
      emitTrailL = emitTrail;
      trailColorL = trailColor;
    }
    return { emitTrail, emitTrailL, trailColor, trailColorL, footPlant };
  }
}
