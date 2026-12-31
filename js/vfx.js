/* ==========================================================================
   Soul Rush 3D — Real Alpha-Mapped Procedural VFX System
   - Real multi-lobed veined Japanese maple leaves (InstancedMesh, NO rectangles!)
   - Phase 2 rising crimson/gold ash embers (HDR selective bloom)
   - Curved volumetric 3D sword slash ribbons sampling world bladeBase/bladeTip
   - Billowing smoke/dust sprite puffs, floor-bouncing velocity-stretched sparks,
     expanding glint rings, charred ground fissure scorch decals, and
     true branching 3D lightning bolt ribbons rebuilt every 2–3 frames.
   ========================================================================== */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { getTextures } from './textures.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/* ==========================================================================
   1. Curved Volumetric 3D Sword Slash Ribbon (Directional Alpha Streak)
   ========================================================================== */
export class SlashRibbon {
  constructor(scene, segments = 18, colorHex = 0xeaf4ff) {
    this.segments = segments;
    this.sampleCount = 0;
    this.samples = [];
    for (let i = 0; i < segments; i++) {
      this.samples.push({ base: new THREE.Vector3(), tip: new THREE.Vector3() });
    }
    this.fade = 0;

    const tex = getTextures().slashRibbon;
    const vertCount = segments * 2;
    this.positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1);
      uvs[i * 4 + 0] = u; uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u; uvs[i * 4 + 3] = 1;
      if (i < segments - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);

    this.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.35),
      map: tex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    scene.add(this.mesh);

    this._base = new THREE.Vector3();
    this._tip = new THREE.Vector3();
  }

  setColor(hex, hdrBoost = 1.35) {
    this.material.color.setHex(hex).multiplyScalar(hdrBoost);
  }

  clear() {
    this.sampleCount = 0;
    this.fade = 0;
    this.material.opacity = 0;
    this.mesh.visible = false;
  }

  updateFromObjects(baseObj, tipObj, emit, dt) {
    if (emit) {
      baseObj.getWorldPosition(this._base);
      tipObj.getWorldPosition(this._tip);
      if (
        Number.isFinite(this._base.x) && Number.isFinite(this._base.y) && Number.isFinite(this._base.z) &&
        Number.isFinite(this._tip.x) && Number.isFinite(this._tip.y) && Number.isFinite(this._tip.z)
      ) {
        const lastIdx = Math.min(this.sampleCount, this.segments - 1);
        for (let i = lastIdx; i > 0; i--) {
          this.samples[i].base.copy(this.samples[i - 1].base);
          this.samples[i].tip.copy(this.samples[i - 1].tip);
        }
        this.samples[0].base.copy(this._base);
        this.samples[0].tip.copy(this._tip);
        if (this.sampleCount < this.segments) this.sampleCount++;
        this.fade = 1.0;
      }
    } else {
      this.fade = Math.max(0, this.fade - dt * 8.2);
      if (this.fade <= 0.01) this.sampleCount = 0;
    }

    if (this.sampleCount < 2 || this.fade <= 0.01) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    this.material.opacity = this.fade * 0.92;
    const last = this.samples[this.sampleCount - 1];
    for (let i = 0; i < this.segments; i++) {
      const s = i < this.sampleCount ? this.samples[i] : last;
      const p = i * 6;
      this.positions[p + 0] = s.base.x; this.positions[p + 1] = s.base.y; this.positions[p + 2] = s.base.z;
      this.positions[p + 3] = s.tip.x;  this.positions[p + 4] = s.tip.y;  this.positions[p + 5] = s.tip.z;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

/* ==========================================================================
   2. True Branching 3D Lightning Ribbon Mesh (Rebuilt every 2–3 frames, HDR)
   ========================================================================== */
export class BranchingLightning {
  constructor(scene, maxSegments = 48, thickness = 0.055) {
    this.maxSegments = maxSegments;
    this.thickness = thickness;
    this.frameSkip = 0;

    // Each segment is 2 crossed quads (4 triangles = 12 indices, 8 verts) so it reads thick from ANY camera angle!
    const maxVerts = maxSegments * 8;
    this.positions = new Float32Array(maxVerts * 3);
    const indices = [];
    for (let i = 0; i < maxSegments; i++) {
      const b = i * 8;
      // Quad A (0,1,2,3) & Quad B (4,5,6,7)
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      indices.push(b + 4, b + 5, b + 6, b + 5, b + 7, b + 6);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.05, 1.05), // HDR pale-gold blooming cleanly!
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
    this.mesh.visible = false;
    scene.add(this.mesh);

    this._dir = new THREE.Vector3();
    this._u = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._alt = new THREE.Vector3(1, 0, 0);
    this._bDir = new THREE.Vector3();
    this._cur = new THREE.Vector3();
    this._next = new THREE.Vector3();
    this._pts = [];
    for (let i = 0; i <= 8; i++) this._pts.push(new THREE.Vector3());
    this._segA = [];
    this._segB = [];
    this._segW = new Float32Array(maxSegments);
    for (let i = 0; i < maxSegments; i++) {
      this._segA.push(new THREE.Vector3());
      this._segB.push(new THREE.Vector3());
    }
  }

  hide() {
    this.mesh.visible = false;
    this.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }

  // Rebuilds jagged main arc + forked branches between start & end every 2–3 frames (zero allocations, NaN-safe)
  updateBolt(start, end, jitter = 0.22, branches = 2, opacity = 0.95, forceRebuild = false) {
    if (
      !Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(start.z) ||
      !Number.isFinite(end.x) || !Number.isFinite(end.y) || !Number.isFinite(end.z)
    ) {
      this.hide();
      return;
    }
    this.mesh.visible = true;
    this.material.opacity = opacity;
    this.frameSkip = (this.frameSkip + 1) % 3;
    if (!forceRebuild && this.frameSkip !== 1) return;

    const mainSteps = 8;
    const pts = this._pts;
    pts[0].copy(start);
    for (let i = 1; i < mainSteps; i++) {
      const f = i / mainSteps;
      const p = pts[i];
      p.lerpVectors(start, end, f);
      p.x += (Math.random() - 0.5) * jitter * 2;
      p.y += (Math.random() - 0.5) * jitter * 1.6;
      p.z += (Math.random() - 0.5) * jitter * 2;
    }
    pts[mainSteps].copy(end);

    let segCount = 0;
    for (let i = 0; i < mainSteps && segCount < this.maxSegments; i++) {
      this._segA[segCount].copy(pts[i]);
      this._segB[segCount].copy(pts[i + 1]);
      this._segW[segCount] = this.thickness;
      segCount++;
    }

    // Add forked side branches sprouting off random main nodes
    for (let b = 0; b < branches && segCount < this.maxSegments; b++) {
      const idx = 1 + Math.floor(Math.random() * (mainSteps - 1));
      this._cur.copy(pts[idx]);
      this._bDir.set(
        (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.3) * 1.1,
        (Math.random() - 0.5) * 1.4
      );
      if (this._bDir.lengthSq() <= 1e-6) this._bDir.set(0, 1, 0);
      else this._bDir.normalize();
      for (let s = 0; s < 3 && segCount < this.maxSegments; s++) {
        this._next.copy(this._cur).addScaledVector(this._bDir, 0.28 + Math.random() * 0.24);
        this._next.x += (Math.random() - 0.5) * jitter;
        this._next.y += (Math.random() - 0.5) * jitter;
        this._next.z += (Math.random() - 0.5) * jitter;
        this._segA[segCount].copy(this._cur);
        this._segB[segCount].copy(this._next);
        this._segW[segCount] = this.thickness * (0.55 - s * 0.12);
        segCount++;
        this._cur.copy(this._next);
      }
    }

    let written = 0;
    for (let i = 0; i < segCount; i++) {
      const a = this._segA[i];
      const b = this._segB[i];
      const w = this._segW[i];
      this._dir.subVectors(b, a);
      if (this._dir.lengthSq() <= 1e-6) continue;
      this._dir.normalize();
      const ref = Math.abs(this._dir.y) > 0.9 ? this._alt : this._up;
      this._u.crossVectors(this._dir, ref);
      if (this._u.lengthSq() <= 1e-6) this._u.crossVectors(this._dir, this._alt);
      if (this._u.lengthSq() <= 1e-6) continue;
      this._u.normalize().multiplyScalar(w);
      this._v.crossVectors(this._dir, this._u);
      if (this._v.lengthSq() <= 1e-6) continue;
      this._v.normalize().multiplyScalar(w);

      const base = written * 24;
      // Quad A along _u
      this.positions[base + 0] = a.x - this._u.x; this.positions[base + 1] = a.y - this._u.y; this.positions[base + 2] = a.z - this._u.z;
      this.positions[base + 3] = a.x + this._u.x; this.positions[base + 4] = a.y + this._u.y; this.positions[base + 5] = a.z + this._u.z;
      this.positions[base + 6] = b.x - this._u.x; this.positions[base + 7] = b.y - this._u.y; this.positions[base + 8] = b.z - this._u.z;
      this.positions[base + 9] = b.x + this._u.x; this.positions[base + 10] = b.y + this._u.y; this.positions[base + 11] = b.z + this._u.z;
      // Quad B along _v (crossed perpendicular so bolt stays volumetric at every angle)
      this.positions[base + 12] = a.x - this._v.x; this.positions[base + 13] = a.y - this._v.y; this.positions[base + 14] = a.z - this._v.z;
      this.positions[base + 15] = a.x + this._v.x; this.positions[base + 16] = a.y + this._v.y; this.positions[base + 17] = a.z + this._v.z;
      this.positions[base + 18] = b.x - this._v.x; this.positions[base + 19] = b.y - this._v.y; this.positions[base + 20] = b.z - this._v.z;
      this.positions[base + 21] = b.x + this._v.x; this.positions[base + 22] = b.y + this._v.y; this.positions[base + 23] = b.z + this._v.z;
      written++;
    }

    this.geometry.setDrawRange(0, written * 12);
    this.geometry.attributes.position.needsUpdate = true;
  }
}

/* ==========================================================================
   3. Complete Unified VFX Manager (Maple Leaves, Embers, Smoke, Sparks, Decals, Lightning)
   ========================================================================== */
export function createVfxManager(scene) {
  const tex = getTextures();
  const dummy = new THREE.Object3D();
  let gfxScale = 1.0;

  // --- A. Real Veined 5-Lobed Japanese Maple Leaves (InstancedMesh, NO rectangles!) ---
  const maxLeaves = CONFIG.GFX_PRESETS.HIGH.leaves;
  const leafGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const leafMat = new THREE.MeshStandardMaterial({
    map: tex.singleLeaf,
    alphaTest: 0.45,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide
  });
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, maxLeaves);
  leafInst.frustumCulled = false;
  const leafPalette = [
    new THREE.Color('#8c1a22'), // crimson
    new THREE.Color('#c83228'), // vermilion
    new THREE.Color('#d26224'), // burnt orange
    new THREE.Color('#cc8a2e')  // dark amber
  ];
  const leaves = [];
  for (let i = 0; i < maxLeaves; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 14.5;
    leafInst.setColorAt(i, leafPalette[i % leafPalette.length]);
    leaves.push({
      x: Math.sin(a) * rad,
      y: 0.35 + Math.random() * 7.8,
      z: Math.cos(a) * rad,
      vx: -0.42 - Math.random() * 0.44,
      vy: -0.55 - Math.random() * 0.44,
      vz: 0.26 + Math.random() * 0.40,
      bankPhase: Math.random() * Math.PI * 2,
      bankFreq: 2.2 + Math.random() * 1.8,
      rotY: Math.random() * Math.PI * 2,
      spinY: (Math.random() - 0.5) * 2.4,
      scale: 0.78 + Math.random() * 0.65
    });
  }
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  scene.add(leafInst);

  // --- A2. Crisp Falling Neon Cyber-Rain Streaks (InstancedMesh, Rooftop Arena ONLY!) ---
  const maxRain = CONFIG.GFX_PRESETS.HIGH.rainDrops || 160;
  const rainGeo = new THREE.BoxGeometry(0.012, 0.78, 0.012);
  const rainMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 0.88, 1.15),
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, maxRain);
  rainInst.frustumCulled = false;
  rainInst.visible = false;
  const rainDrops = [];
  for (let i = 0; i < maxRain; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 16.5;
    rainDrops.push({
      x: Math.sin(a) * rad,
      y: Math.random() * 14.0,
      z: Math.cos(a) * rad,
      vy: -17.0 - Math.random() * 6.0,
      vx: -1.6,
      vz: 0.9,
      scaleY: 0.75 + Math.random() * 0.65
    });
  }
  scene.add(rainInst);

  // --- A3. Cyber Dash Holographic Cyan Silhouette Afterimages (8 pooled, shared geometries!) ---
  const afTorsoGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.56, 8);
  const afHeadGeo = new THREE.SphereGeometry(0.115, 8, 8);
  const afLeg1Geo = new THREE.CylinderGeometry(0.06, 0.045, 0.62, 6);
  const afLeg2Geo = new THREE.CylinderGeometry(0.06, 0.045, 0.64, 6);
  const afBladeGeo = new THREE.BoxGeometry(0.028, 0.036, 1.18);
  const afterimagePool = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x2beaff).multiplyScalar(1.65),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const torso = new THREE.Mesh(afTorsoGeo, mat);
    torso.position.set(0, 0.94, 0.08);
    torso.rotation.x = 0.52;
    const hd = new THREE.Mesh(afHeadGeo, mat);
    hd.position.set(0, 1.24, 0.24);
    const leg1 = new THREE.Mesh(afLeg1Geo, mat);
    leg1.position.set(0.11, 0.44, 0.14);
    leg1.rotation.x = -0.45;
    const leg2 = new THREE.Mesh(afLeg2Geo, mat);
    leg2.position.set(-0.11, 0.40, -0.18);
    leg2.rotation.x = 0.72;
    const blade = new THREE.Mesh(afBladeGeo, mat);
    blade.position.set(-0.24, 0.84, -0.46);
    blade.rotation.y = 0.12;
    g.add(torso, hd, leg1, leg2, blade);
    g.visible = false;
    scene.add(g);
    afterimagePool.push({ active: false, group: g, mat, life: 0, maxLife: 0.36 });
  }
  let afterimageCursor = 0;

  // --- A4. Spinning 4-Blade Glowing Cyan Energy Shuriken Visuals ---
  const shurikenVisuals = new Map();
  const shurikenStarShape = new THREE.Shape();
  for (let i = 0; i < 4; i++) {
    const a0 = (i * Math.PI) / 2;
    const aMid = a0 + Math.PI / 4;
    if (i === 0) shurikenStarShape.moveTo(Math.cos(a0) * 0.24, Math.sin(a0) * 0.24);
    else shurikenStarShape.lineTo(Math.cos(a0) * 0.24, Math.sin(a0) * 0.24);
    shurikenStarShape.lineTo(Math.cos(aMid) * 0.065, Math.sin(aMid) * 0.065);
  }
  shurikenStarShape.closePath();
  const shurikenGeo = new THREE.ExtrudeGeometry(shurikenStarShape, { depth: 0.018, bevelEnabled: false });
  shurikenGeo.translate(0, 0, -0.009);
  shurikenGeo.rotateX(-Math.PI * 0.5);
  const shurikenMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x52f2ff).multiplyScalar(2.4),
    toneMapped: false
  });
  const shurikenTrailGeo = new THREE.PlaneGeometry(0.24, 1.35);
  shurikenTrailGeo.rotateX(-Math.PI * 0.5);
  const shurikenTrailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x2beaff).multiplyScalar(1.8),
    map: tex.slashRibbon,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });

  // --- B. Phase 2 Rising Crimson/Gold Ash Embers (HDR selective bloom!) ---
  const maxEmbers = CONFIG.GFX_PRESETS.HIGH.embers;
  const emberGeo = new THREE.PlaneGeometry(0.085, 0.085);
  const emberMat = new THREE.MeshBasicMaterial({
    map: tex.softGlow,
    color: new THREE.Color(2.4, 1.25, 0.45),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const emberInst = new THREE.InstancedMesh(emberGeo, emberMat, maxEmbers);
  emberInst.frustumCulled = false;
  emberInst.visible = false;
  const embers = [];
  for (let i = 0; i < maxEmbers; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 12.5;
    embers.push({
      x: Math.sin(a) * rad,
      y: Math.random() * 5.5,
      z: Math.cos(a) * rad,
      vy: 0.8 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      scale: 0.65 + Math.random() * 0.9
    });
  }
  scene.add(emberInst);
  let emberIntensity = 0;
  let emberTarget = 0;

  // --- C. Velocity-Stretched Floor-Bouncing HDR Metallic Sparks (InstancedMesh, 128) ---
  const maxSparks = 128;
  const sparkGeo = new THREE.BoxGeometry(0.026, 0.026, 0.34);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, maxSparks);
  sparkInst.frustumCulled = false;
  const sparks = [];
  for (let i = 0; i < maxSparks; i++) {
    sparks.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, scale: 1 });
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    sparkInst.setMatrixAt(i, dummy.matrix);
    sparkInst.setColorAt(i, new THREE.Color(2.4, 1.9, 0.9));
  }
  sparkInst.instanceMatrix.needsUpdate = true;
  if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
  scene.add(sparkInst);
  let sparkCursor = 0;

  // --- D. Billowing Soft Smoke / Dust Sprite Clouds (Sprite pool, 44 slots) ---
  const smokePool = [];
  for (let i = 0; i < 44; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex.smoke,
      color: 0xc2c8ce,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    scene.add(sp);
    smokePool.push({ active: false, sprite: sp, mat, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.6, s0: 0.4, s1: 1.6, baseAlpha: 0.42 });
  }
  let smokeCursor = 0;

  // --- E. Expanding Additive Shockwave / Glint Distortion Rings (8 pooled) ---
  const ringPool = [];
  const ringGeo = new THREE.RingGeometry(0.74, 1.0, 32);
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.0, 1.1),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    ringPool.push({ active: false, mesh, mat, life: 0, maxLife: 0.24, r0: 0.2, r1: 2.0 });
  }

  // --- F. Ground Stone Crack & Charred Fissure Scorch Decals (fading over 4.5s - 7s) ---
  const decalPool = [];
  const decalGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex.crackDecal,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(decalGeo, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.visible = false;
    scene.add(mesh);
    decalPool.push({ active: false, mesh, mat, life: 0, maxLife: 4.5 });
  }
  let decalCursor = 0;

  // --- G. Curved Volumetric Slash Ribbons + Shared Unit Geometry Bank + Pooled Lightning ---
  const roninRibbon = new SlashRibbon(scene, 18, 0xeaf4ff);
  const vanguardOffRibbon = new SlashRibbon(scene, 18, 0xd63c48);
  const kurodaRibbon = new SlashRibbon(scene, 20, 0xffe4e4);
  const bossOffRibbon = new SlashRibbon(scene, 20, 0x2beaff);
  const kurodaBladeBolt = new BranchingLightning(scene, 36, 0.042);
  const kurodaSayaBolt = new BranchingLightning(scene, 36, 0.048);
  const hazardVisuals = new Map();

  // Configure shared chevron texture wrapping ONCE (never clone GPU textures per attack!)
  if (tex.laserChevron) {
    tex.laserChevron.wrapS = THREE.RepeatWrapping;
    tex.laserChevron.wrapT = THREE.RepeatWrapping;
  }

  // Shared unit geometries reused across ALL hazards (ZERO per-attack geometry allocations!)
  const shockGeo = new THREE.BoxGeometry(1.5, 0.55, 0.45);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const aoeWallGeo = new THREE.CylinderGeometry(1, 1, 1, 36, 1, true);
  const aoeRingGeo = new THREE.RingGeometry(0.84, 1.0, 40);
  const lowRippleGeo = new THREE.CylinderGeometry(1, 1, 0.52, 36, 1, true);
  const unitTetherGeo = new THREE.CylinderGeometry(0.10, 0.26, 1, 10, 1, true);
  const unitCylOpen48 = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true);
  const unitRing90_48 = new THREE.RingGeometry(0.90, 1.0, 48);
  const unitRing95_48 = new THREE.RingGeometry(0.95, 1.0, 48);
  const unitCylClosed8 = new THREE.CylinderGeometry(1, 1, 1, 8);
  const unitCylClosed14 = new THREE.CylinderGeometry(1, 1, 1, 14);
  const unitCylOpen18 = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);
  const unitSphere14 = new THREE.SphereGeometry(1, 14, 12);
  const unitCrescentGeo = new THREE.RingGeometry(0.75, 1.48, 18, 1, -Math.PI * 0.42, Math.PI * 0.84);

  // Fixed pool of 20 BranchingLightning bolts shared across AOE walls & lightning scars (ZERO leaks!)
  const boltPool = [];
  for (let i = 0; i < 20; i++) {
    boltPool.push({ inUse: false, bolt: new BranchingLightning(scene, 28, 0.065) });
  }
  function acquireBolt(thickness = 0.065) {
    for (let i = 0; i < boltPool.length; i++) {
      if (!boltPool[i].inUse) {
        boltPool[i].inUse = true;
        boltPool[i].bolt.thickness = thickness;
        boltPool[i].bolt.frameSkip = 0;
        return boltPool[i].bolt;
      }
    }
    return null;
  }
  function releaseBolt(blt) {
    if (!blt) return;
    blt.hide();
    for (let i = 0; i < boltPool.length; i++) {
      if (boltPool[i].bolt === blt) {
        boltPool[i].inUse = false;
        return;
      }
    }
  }
  function disposeHazardVisual(vis) {
    if (!vis) return;
    if (vis.group) scene.remove(vis.group);
    if (vis.bolts) {
      for (const blt of vis.bolts) releaseBolt(blt);
      vis.bolts.length = 0;
    }
    if (vis.ownedMaterials) {
      for (const m of vis.ownedMaterials) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
      vis.ownedMaterials.length = 0;
    }
  }

  // Reusable converging double-ring AOE ground telegraph sigil
  const sigilGroup = new THREE.Group();
  sigilGroup.visible = false;
  const sigilOuterMat = new THREE.MeshBasicMaterial({
    map: tex.aoeSigil,
    color: new THREE.Color(1.9, 0.65, 0.45),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const sigilOuter = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sigilOuterMat);
  sigilOuter.rotation.x = -Math.PI * 0.5;
  sigilOuter.position.y = 0.035;

  const sigilInnerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.85, 0.48),
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const sigilInner = new THREE.Mesh(new THREE.RingGeometry(0.90, 1.0, 40), sigilInnerMat);
  sigilInner.rotation.x = -Math.PI * 0.5;
  sigilInner.position.y = 0.042;
  sigilGroup.add(sigilOuter, sigilInner);
  scene.add(sigilGroup);

  // Reusable Pooled Straight Dash Corridor Rail (Vardar Sudden Dash — ZERO runtime allocations!)
  const dashCorridorGroup = new THREE.Group();
  dashCorridorGroup.visible = false;
  const dashFillMat = new THREE.MeshBasicMaterial({
    color: 0x7c0c1e,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const dashRailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.55, 0.65),
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const dashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xc41432,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const dashChevMat = new THREE.MeshBasicMaterial({
    map: tex.laserChevron,
    color: new THREE.Color(2.3, 0.65, 0.72),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const dashFill = new THREE.Mesh(unitPlaneGeo, dashFillMat);
  dashFill.rotation.x = -Math.PI * 0.5;
  dashFill.position.y = 0.036;
  const dashRailL = new THREE.Mesh(unitPlaneGeo, dashRailMat);
  dashRailL.rotation.x = -Math.PI * 0.5;
  dashRailL.position.y = 0.043;
  const dashRailR = new THREE.Mesh(unitPlaneGeo, dashRailMat);
  dashRailR.rotation.x = -Math.PI * 0.5;
  dashRailR.position.y = 0.043;
  const dashProg = new THREE.Mesh(unitPlaneGeo, dashCoreMat);
  dashProg.rotation.x = -Math.PI * 0.5;
  dashProg.position.y = 0.039;
  const dashChev = new THREE.Mesh(unitPlaneGeo, dashChevMat);
  dashChev.rotation.set(-Math.PI * 0.5, 0, Math.PI * 0.5);
  dashChev.position.y = 0.045;
  dashCorridorGroup.add(dashFill, dashRailL, dashRailR, dashProg, dashChev);
  scene.add(dashCorridorGroup);

  // Reusable Pooled Sweep-Arc & Vertical-Cleave Ground/Air Preview (Peak Coil Hold Tell — ZERO allocations!)
  const sweepPreviewGroup = new THREE.Group();
  sweepPreviewGroup.visible = false;
  const sweepFillGeo = new THREE.RingGeometry(0.28, 1.0, 28, 1, -Math.PI, Math.PI);
  sweepFillGeo.rotateX(-Math.PI * 0.5);
  const sweepRimGeo = new THREE.RingGeometry(0.92, 1.0, 28, 1, -Math.PI, Math.PI);
  sweepRimGeo.rotateX(-Math.PI * 0.5);
  const sweepFillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 0.22, 0.34),
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const sweepRimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.72, 0.78),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const sweepArcFill = new THREE.Mesh(sweepFillGeo, sweepFillMat);
  sweepArcFill.position.y = 0.038;
  const sweepArcRim = new THREE.Mesh(sweepRimGeo, sweepRimMat);
  sweepArcRim.position.y = 0.044;
  // Directional edge-glint ray sweeping across the preview arc to show R->L vs L->R cut direction!
  const sweepDirPivot = new THREE.Group();
  const sweepDirRay = new THREE.Mesh(unitPlaneGeo, sweepRimMat);
  sweepDirRay.rotation.x = -Math.PI * 0.5;
  sweepDirRay.position.set(0, 0.048, 0.5);
  sweepDirRay.scale.set(0.14, 1.0, 1);
  sweepDirPivot.add(sweepDirRay);
  // Narrow vertical cleave ground line shown for overhead cleaves!
  const cleaveLine = new THREE.Mesh(unitPlaneGeo, sweepRimMat);
  cleaveLine.rotation.x = -Math.PI * 0.5;
  cleaveLine.position.y = 0.044;
  const cleaveFill = new THREE.Mesh(unitPlaneGeo, sweepFillMat);
  cleaveFill.rotation.x = -Math.PI * 0.5;
  cleaveFill.position.y = 0.038;
  sweepPreviewGroup.add(sweepArcFill, sweepArcRim, sweepDirPivot, cleaveLine, cleaveFill);
  scene.add(sweepPreviewGroup);

  // Reusable 12-Circle Pool for Phase II Vardar "Orbital Laser Circles Slam" (ZERO runtime GPU allocations!)
  // Strictly capped at 0.78 m flat-topped plasma pillar discs so jumping (F, 1.47 m apex) reads 100% honest!
  const orbitalPoolGroup = new THREE.Group();
  orbitalPoolGroup.visible = false;
  const orbCircleGeo = new THREE.CircleGeometry(1, 32);
  orbCircleGeo.rotateX(-Math.PI * 0.5);
  const orbOuterRingGeo = new THREE.RingGeometry(0.88, 1.0, 32);
  orbOuterRingGeo.rotateX(-Math.PI * 0.5);
  const orbPulseRingGeo = new THREE.RingGeometry(0.80, 0.90, 24);
  orbPulseRingGeo.rotateX(-Math.PI * 0.5);

  const orbOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 0.62, 0.72),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const orbFillMat = new THREE.MeshBasicMaterial({
    color: 0xa61028,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const orbPulseMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.55, 1.70),
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const orbPillarMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.24, 0.42),
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const orbCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.3, 2.05, 2.12),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });

  const orbitalSlots = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    g.visible = false;

    const outerRing = new THREE.Mesh(orbOuterRingGeo, orbOuterMat);
    outerRing.position.y = 0.044;
    const innerFill = new THREE.Mesh(orbCircleGeo, orbFillMat);
    innerFill.position.y = 0.036;
    const pulseRing = new THREE.Mesh(orbPulseRingGeo, orbPulseMat);
    pulseRing.position.y = 0.14;

    const pillarWall = new THREE.Mesh(unitCylOpen48, orbPillarMat);
    pillarWall.visible = false;
    const coreWall = new THREE.Mesh(unitCylOpen18, orbCoreMat);
    coreWall.visible = false;
    const topCap = new THREE.Mesh(orbCircleGeo, orbCoreMat);
    topCap.visible = false;
    const topRim = new THREE.Mesh(orbOuterRingGeo, orbOuterMat);
    topRim.visible = false;

    g.add(outerRing, innerFill, pulseRing, pillarWall, coreWall, topCap, topRim);
    orbitalPoolGroup.add(g);
    orbitalSlots.push({ group: g, outerRing, innerFill, pulseRing, pillarWall, coreWall, topCap, topRim });
  }
  scene.add(orbitalPoolGroup);

  /* ========================================================================
     Arena #4 Fixed Zero-Allocation Pools:
     - 8 Conjured Fire Swords + Trajectory Aim Lines (Blade of Dawn)
     - 12 Pillars of Cinder Fire Columns (r = 1.45 m, h = 8.5 m)
     - 1 Sunfall Arena-Wide Fire Line (30 m x 1.10 m, STRICT h <= 0.78 m!)
     - 1 Solar Flare Blazing Dome (r = 6.2 m, h = 6.0 m)
     - 18 Iron Chain Links + Barbed Hook + Torso Wrap Coil (The Crow V Chain!)
     - 32 Pooled Tumbling Obsidian Crow Feathers (InstancedMesh!)
     ======================================================================== */
  // 1. Solar Flare Dome + Expanding Ground Ring (controlled fire glow — ZERO bloom whiteout!)
  const solarFlareGroup = new THREE.Group();
  solarFlareGroup.visible = false;
  const sfRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.75, 0.68, 0.14),
    transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const sfFillMat = new THREE.MeshBasicMaterial({
    color: 0xa6340c, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide
  });
  const sfDomeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.35, 0.48, 0.08),
    transparent: true, opacity: 0.42, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false
  });
  const sfDomeCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 1.05, 0.34),
    transparent: true, opacity: 0.34, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false
  });
  const sfOuterRing = new THREE.Mesh(orbOuterRingGeo, sfRingMat);
  sfOuterRing.position.y = 0.045;
  const sfInnerFill = new THREE.Mesh(orbCircleGeo, sfFillMat);
  sfInnerFill.position.y = 0.036;
  const sfPulseRing = new THREE.Mesh(orbPulseRingGeo, sfRingMat);
  sfPulseRing.position.y = 0.052;
  const sfDomeGeo = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const sfDome = new THREE.Mesh(sfDomeGeo, sfDomeMat);
  sfDome.visible = false;
  const sfDomeCore = new THREE.Mesh(sfDomeGeo, sfDomeCoreMat);
  sfDomeCore.visible = false;
  solarFlareGroup.add(sfOuterRing, sfInnerFill, sfPulseRing, sfDome, sfDomeCore);
  scene.add(solarFlareGroup);

  // 2. 8 Pooled Conjured Fire Swords + Aim Lines (Blade of Dawn)
  const sunSwordsPoolGroup = new THREE.Group();
  const ssBladeGeo = new THREE.BoxGeometry(0.11, 0.04, 1.85);
  const ssGuardGeo = new THREE.BoxGeometry(0.46, 0.05, 0.07);
  const ssAuraGeo = new THREE.BoxGeometry(0.24, 0.14, 2.02);
  const ssCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.75, 1.38, 0.56), toneMapped: false
  });
  const ssAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 0.58, 0.12),
    transparent: true, opacity: 0.52, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false
  });
  const ssAimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 1.02, 0.30),
    transparent: true, opacity: 0.46, blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const sunSwordSlots = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    g.visible = false;
    const blade = new THREE.Mesh(ssBladeGeo, ssCoreMat);
    const guard = new THREE.Mesh(ssGuardGeo, ssCoreMat);
    guard.position.z = -0.68;
    const aura = new THREE.Mesh(ssAuraGeo, ssAuraMat);
    const aimLine = new THREE.Mesh(unitPlaneGeo, ssAimMat);
    aimLine.rotation.x = -Math.PI * 0.5;
    aimLine.visible = false;
    g.add(blade, guard, aura, aimLine);
    sunSwordsPoolGroup.add(g);
    sunSwordSlots.push({ group: g, aimLine });
  }
  scene.add(sunSwordsPoolGroup);

  // 3. Sunfall Arena-Wide Fire Line (30 m x 1.10 m, strictly capped h <= 0.78 m — crisp orange-gold flame, ZERO whiteout!)
  const sunFireLineGroup = new THREE.Group();
  sunFireLineGroup.visible = false;
  const sflRailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.85, 1.08, 0.28),
    transparent: true, opacity: 0.90, blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const sflFloorMat = new THREE.MeshBasicMaterial({
    color: 0xb2360e, transparent: true, opacity: 0.40, depthWrite: false, side: THREE.DoubleSide
  });
  const sflWallMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.48, 0.48, 0.08),
    transparent: true, opacity: 0.72, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false
  });
  const sflCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.82, 1.32, 0.44),
    transparent: true, opacity: 0.84, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false
  });
  const sflFloor = new THREE.Mesh(unitPlaneGeo, sflFloorMat);
  sflFloor.rotation.x = -Math.PI * 0.5;
  sflFloor.position.y = 0.038;
  const sflRailL = new THREE.Mesh(unitPlaneGeo, sflRailMat);
  sflRailL.rotation.x = -Math.PI * 0.5;
  sflRailL.position.y = 0.046;
  const sflRailR = new THREE.Mesh(unitPlaneGeo, sflRailMat);
  sflRailR.rotation.x = -Math.PI * 0.5;
  sflRailR.position.y = 0.046;
  const sflWallGeo = new THREE.BoxGeometry(1, 1, 1);
  const sflWall = new THREE.Mesh(sflWallGeo, sflWallMat);
  sflWall.visible = false;
  const sflCore = new THREE.Mesh(sflWallGeo, sflCoreMat);
  sflCore.visible = false;
  sunFireLineGroup.add(sflFloor, sflRailL, sflRailR, sflWall, sflCore);
  scene.add(sunFireLineGroup);

  // 4. 12 Pooled Pillars of Cinder Fire Columns (r = 1.45 m, h = 8.5 m — toneMapped fiery orange-gold, ZERO bloom halo!)
  const cinderPoolGroup = new THREE.Group();
  cinderPoolGroup.visible = false;
  const cinRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.15, 0.52, 0.14),
    transparent: true, opacity: 0.92, blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: true
  });
  const cinFillMat = new THREE.MeshBasicMaterial({
    color: 0xa8320e, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide
  });
  const cinColMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 0.34, 0.06),
    transparent: true, opacity: 0.58, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: true
  });
  const cinCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.08, 0.82, 0.28),
    transparent: true, opacity: 0.78, blending: THREE.NormalBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: true
  });
  const cinderSlots = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group();
    g.visible = false;
    const outerRing = new THREE.Mesh(orbOuterRingGeo, cinRingMat);
    outerRing.position.y = 0.044;
    const innerFill = new THREE.Mesh(orbCircleGeo, cinFillMat);
    innerFill.position.y = 0.036;
    const pulseRing = new THREE.Mesh(orbPulseRingGeo, cinRingMat);
    pulseRing.position.y = 0.052;
    const colWall = new THREE.Mesh(unitCylOpen48, cinColMat);
    colWall.visible = false;
    const colCore = new THREE.Mesh(unitCylOpen18, cinCoreMat);
    colCore.visible = false;
    g.add(outerRing, innerFill, pulseRing, colWall, colCore);
    cinderPoolGroup.add(g);
    cinderSlots.push({ group: g, outerRing, innerFill, pulseRing, colWall, colCore });
  }
  scene.add(cinderPoolGroup);

  // 5. 18 Pooled Interlocking Iron Chain Links + Barbed Hook + Torso Wrap Coil (The Crow's V Chain-Hook!)
  const crowChainGroup = new THREE.Group();
  crowChainGroup.visible = false;
  // Rotate TorusGeometry onto YZ plane so links run LENGTHWISE along +Z and physically interlock end-to-end!
  const chainLinkGeo = new THREE.TorusGeometry(0.10, 0.022, 6, 14);
  chainLinkGeo.rotateY(Math.PI * 0.5);
  const chainIronMat = new THREE.MeshStandardMaterial({
    color: 0x5c6676, roughness: 0.34, metalness: 0.86, envMapIntensity: 1.0
  });
  const chainClawGeo = new THREE.ConeGeometry(0.078, 0.28, 4);
  chainClawGeo.rotateX(Math.PI * 0.5);
  const chainLinks = [];
  for (let i = 0; i < 18; i++) {
    const lk = new THREE.Mesh(chainLinkGeo, chainIronMat);
    crowChainGroup.add(lk);
    chainLinks.push(lk);
  }
  const chainHookMesh = new THREE.Mesh(chainClawGeo, chainIronMat);
  crowChainGroup.add(chainHookMesh);
  const chainWrapGroup = new THREE.Group();
  chainWrapGroup.visible = false;
  const wrapRingGeo = new THREE.TorusGeometry(0.68, 0.036, 7, 24);
  for (let w = 0; w < 3; w++) {
    const wr = new THREE.Mesh(wrapRingGeo, chainIronMat);
    wr.rotation.x = Math.PI * 0.5 + (w - 1) * 0.24;
    wr.rotation.z = (w - 1) * 0.18;
    wr.position.y = (w - 1) * 0.22;
    chainWrapGroup.add(wr);
  }
  crowChainGroup.add(chainWrapGroup);
  scene.add(crowChainGroup);

  // 6. 32 Pooled Obsidian Crow Feathers (InstancedMesh — ZERO runtime allocations!)
  const MAX_FEATHERS = 32;
  const featherMat = new THREE.MeshBasicMaterial({
    map: tex.crowFeather,
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const featherInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 0.42), featherMat, MAX_FEATHERS);
  featherInst.frustumCulled = false;
  const feathers = [];
  let featherCursor = 0;
  for (let i = 0; i < MAX_FEATHERS; i++) {
    feathers.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, spin: 0, life: 0, maxLife: 0.8, scale: 1 });
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    featherInst.setMatrixAt(i, dummy.matrix);
  }
  featherInst.instanceMatrix.needsUpdate = true;
  scene.add(featherInst);

  let ambientTheme = 'leaves';
  let currentPreset = CONFIG.GFX_PRESETS.HIGH;
  const ashPalette = [
    new THREE.Color('#eef0f4'),
    new THREE.Color('#d2d6de'),
    new THREE.Color('#b8bec8')
  ];
  const sunMotePalette = [
    new THREE.Color('#fff5c2'),
    new THREE.Color('#ffd45e'),
    new THREE.Color('#f2a829')
  ];
  const _vA = new THREE.Vector3();
  const _vB = new THREE.Vector3();
  const _vMid = new THREE.Vector3();
  const windGust = new THREE.Vector2(0, 0);

  function setAmbientTheme(theme) {
    ambientTheme = (theme === 'ash' || theme === 'rain' || theme === 'sun_motes') ? theme : 'leaves';
    if (ambientTheme === 'rain') {
      leafInst.visible = false;
      rainInst.visible = true;
      rainInst.count = Math.min(maxRain, currentPreset.rainDrops || 160);
    } else if (ambientTheme === 'sun_motes') {
      leafInst.visible = true;
      rainInst.visible = false;
      leafMat.map = tex.sunMote;
      leafMat.alphaTest = 0.08;
      for (let i = 0; i < maxLeaves; i++) {
        leafInst.setColorAt(i, sunMotePalette[i % sunMotePalette.length]);
      }
      leafInst.count = Math.min(maxLeaves, currentPreset.sunMotes || 130);
      leafMat.needsUpdate = true;
      if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    } else if (ambientTheme === 'ash') {
      leafInst.visible = true;
      rainInst.visible = false;
      leafMat.map = tex.ashFlake;
      leafMat.alphaTest = 0.35;
      for (let i = 0; i < maxLeaves; i++) {
        leafInst.setColorAt(i, ashPalette[i % ashPalette.length]);
      }
      leafInst.count = Math.min(maxLeaves, currentPreset.ashFlakes || 120);
      leafMat.needsUpdate = true;
      if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    } else {
      leafInst.visible = true;
      rainInst.visible = false;
      leafMat.map = tex.singleLeaf;
      leafMat.alphaTest = 0.45;
      for (let i = 0; i < maxLeaves; i++) {
        leafInst.setColorAt(i, leafPalette[i % leafPalette.length]);
      }
      leafInst.count = Math.min(maxLeaves, currentPreset.leaves);
      leafMat.needsUpdate = true;
      if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    }
  }

  function spawnFeathers(x, y, z, count = 8, spread = 0.65) {
    const n = Math.max(2, Math.round(count * gfxScale));
    for (let i = 0; i < n; i++) {
      const f = feathers[featherCursor];
      featherCursor = (featherCursor + 1) % MAX_FEATHERS;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.6;
      f.active = true;
      f.x = x + (Math.random() - 0.5) * spread;
      f.y = Math.max(0.25, y + (Math.random() - 0.5) * 0.6);
      f.z = z + (Math.random() - 0.5) * spread;
      f.vx = Math.cos(a) * spd;
      f.vy = 1.4 + Math.random() * 2.6;
      f.vz = Math.sin(a) * spd;
      f.rx = Math.random() * Math.PI;
      f.ry = Math.random() * Math.PI * 2;
      f.rz = Math.random() * Math.PI;
      f.spin = (Math.random() - 0.5) * 7.5;
      f.life = 0;
      f.maxLife = 0.65 + Math.random() * 0.55;
      f.scale = 0.72 + Math.random() * 0.55;
    }
  }

  function syncSolarFlare(flare, time) {
    if (!flare) { solarFlareGroup.visible = false; return; }
    solarFlareGroup.visible = true;
    solarFlareGroup.position.set(flare.x, 0, flare.z);
    const r = flare.radius || 6.2;
    const h = flare.height || 6.0;
    const p = clamp(flare.progress || 0, 0.02, 1);

    sfOuterRing.scale.set(r, r, 1);
    sfInnerFill.scale.set(r * p, r * p, 1);

    if (flare.phase === 'windup') {
      sfDome.visible = false;
      sfDomeCore.visible = false;
      sfPulseRing.visible = true;
      sfPulseRing.scale.set(r * (1.0 - p * 0.85), r * (1.0 - p * 0.85), 1);
      if (flare.flashActive) {
        sfRingMat.color.setRGB(3.6, 3.0, 2.2);
        sfRingMat.opacity = 1.0;
        sfFillMat.opacity = 0.48;
      } else {
        const pul = 0.85 + Math.sin(time * 32) * 0.15;
        sfRingMat.color.setRGB(2.6 * pul, 0.96 * pul, 0.24);
        sfRingMat.opacity = 0.75 + p * 0.20;
        sfFillMat.opacity = 0.22 + p * 0.18;
      }
    } else {
      sfPulseRing.visible = false;
      sfDome.visible = true;
      sfDomeCore.visible = true;
      const expand = Math.min(1.0, p * 4.2);
      const fade = clamp(1.0 - Math.max(0, p - 0.35) / 0.65, 0, 1);
      sfDome.scale.set(r * expand, h * expand, r * expand);
      sfDomeCore.scale.set(r * expand * 0.82, h * expand * 0.88, r * expand * 0.82);
      sfDomeMat.opacity = 0.46 * fade;
      sfDomeCoreMat.opacity = 0.38 * fade;
      sfRingMat.opacity = 0.90 * fade;
      sfFillMat.opacity = 0.32 * fade;
    }
  }

  function syncSunSwords(swords, time) {
    const count = swords ? Math.min(sunSwordSlots.length, swords.length) : 0;
    for (let i = 0; i < sunSwordSlots.length; i++) {
      const slot = sunSwordSlots[i];
      if (i >= count) {
        slot.group.visible = false;
        continue;
      }
      const sw = swords[i];
      slot.group.visible = true;
      slot.group.position.set(sw.x, sw.y, sw.z);
      slot.group.rotation.set(sw.pitch || 0, sw.yaw || 0, 0, 'YXZ');
      if (sw.phase === 'aim') {
        slot.aimLine.visible = true;
        slot.aimLine.position.set(0, 0, 9.5);
        slot.aimLine.scale.set(0.065, 19.0, 1);
        ssAimMat.opacity = 0.42 + Math.sin(time * 40) * 0.14;
      } else {
        slot.aimLine.visible = false;
      }
    }
  }

  function syncSunFireLine(lineObj, time) {
    if (!lineObj) { sunFireLineGroup.visible = false; return; }
    sunFireLineGroup.visible = true;
    sunFireLineGroup.position.set(lineObj.ox, 0, lineObj.oz);
    sunFireLineGroup.rotation.y = lineObj.yaw;

    const len = lineObj.length || 30.0;
    const w = lineObj.width || 1.10;
    const hw = w * 0.5;
    const vh = Math.min(0.78, lineObj.visualHeight || 0.78); // strictly <= 0.78 m so F Jump reads honest!
    const p = clamp(lineObj.progress || 0, 0, 1);

    sflFloor.position.z = len * 0.5;
    sflFloor.scale.set(w, len, 1);
    sflRailL.position.set(-hw, 0.046, len * 0.5);
    sflRailL.scale.set(0.11, len, 1);
    sflRailR.position.set(hw, 0.046, len * 0.5);
    sflRailR.scale.set(0.11, len, 1);

    if (lineObj.phase === 'preview') {
      sflWall.visible = false;
      sflCore.visible = false;
      const pul = 0.86 + Math.sin(time * 42) * 0.14;
      sflRailMat.color.setRGB(1.85 * pul, 1.15 * pul, 0.32);
      sflRailMat.opacity = 0.92;
      sflFloorMat.opacity = 0.30 + p * 0.24;
    } else {
      const frontClamped = Math.min(len, lineObj.frontDist || 0);
      const tailClamped = Math.max(0, Math.min(len, (lineObj.frontDist || 0) - 10.5));
      const segLen = Math.max(0.05, frontClamped - tailClamped);
      const segMid = (frontClamped + tailClamped) * 0.5;
      const fade = clamp(1.0 - Math.max(0, p - 0.72) / 0.28, 0, 1);
      const curH = vh * (0.86 + Math.sin(time * 36) * 0.12) * Math.min(1, p * 8.0);
      const showWall = segLen > 0.2;
      sflWall.visible = showWall;
      sflCore.visible = showWall;
      sflWall.position.set(0, curH * 0.5, segMid);
      sflWall.scale.set(w, curH, segLen);
      sflCore.position.set(0, curH * 0.44, segMid);
      sflCore.scale.set(w * 0.44, curH * 0.74, segLen);
      sflWallMat.opacity = 0.72 * fade;
      sflCoreMat.opacity = 0.82 * fade;
      sflRailMat.opacity = 0.84 * fade;
      sflFloorMat.opacity = 0.40 * fade;
    }
  }

  function syncCinderPillars(wave, time) {
    if (!wave || !wave.pillars || wave.pillars.length === 0) {
      cinderPoolGroup.visible = false;
      return;
    }
    cinderPoolGroup.visible = true;
    const isErupt = wave.phase === 'erupt';
    const p = clamp(wave.progress || 0, 0.02, 1);
    const vh = wave.visualHeight || 8.5;

    if (!isErupt) {
      if (wave.flashActive) {
        cinRingMat.color.setRGB(2.0, 1.55, 0.78);
        cinRingMat.opacity = 0.98;
        cinFillMat.opacity = 0.50;
      } else {
        const pul = 0.85 + Math.sin(time * 32) * 0.15;
        cinRingMat.color.setRGB(1.75 * pul, 0.78 * pul, 0.18);
        cinRingMat.opacity = 0.78 + p * 0.20;
        cinFillMat.opacity = 0.22 + p * 0.20;
      }
    } else {
      const fade = clamp(1.0 - Math.max(0, p - 0.50) / 0.50, 0, 1);
      cinColMat.opacity = 0.58 * fade;
      cinCoreMat.opacity = 0.78 * fade;
      cinRingMat.opacity = 0.88 * fade;
      cinFillMat.opacity = 0.34 * fade;
    }

    for (let i = 0; i < cinderSlots.length; i++) {
      const slot = cinderSlots[i];
      if (i >= wave.pillars.length) {
        slot.group.visible = false;
        continue;
      }
      const c = wave.pillars[i];
      const r = c.radius || 1.45;
      slot.group.visible = true;
      slot.group.position.set(c.x, 0, c.z);
      slot.outerRing.scale.set(r, r, 1);
      slot.innerFill.scale.set(r * (isErupt ? 1.0 : p), r * (isErupt ? 1.0 : p), 1);

      if (!isErupt) {
        slot.pulseRing.visible = true;
        slot.pulseRing.scale.set(r * p, r * p, 1);
        slot.colWall.visible = false;
        slot.colCore.visible = false;
      } else {
        slot.pulseRing.visible = false;
        const riseH = vh * Math.min(1.0, p * 7.5);
        slot.colWall.visible = true;
        slot.colCore.visible = true;
        slot.colWall.position.y = riseH * 0.5;
        slot.colWall.scale.set(r, riseH, r);
        slot.colCore.position.y = riseH * 0.5;
        slot.colCore.scale.set(r * 0.54, riseH, r * 0.54);
      }
    }
  }

  function syncCrowChain(chainState, time) {
    if (!chainState || !chainState.active) {
      crowChainGroup.visible = false;
      return;
    }
    crowChainGroup.visible = true;
    const ox = chainState.ox, oy = chainState.oy, oz = chainState.oz;
    const tx = chainState.tx, ty = chainState.ty, tz = chainState.tz;
    const dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const dist = Math.max(0.05, Math.hypot(dx, dy, dz));
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(-dy, Math.max(0.01, Math.hypot(dx, dz)));
    const isThrow = chainState.phase === 'throw';
    const sagAmp = isThrow ? Math.min(0.28, dist * 0.04) : 0.02;

    const linkStretchZ = Math.max(1.2, (dist / chainLinks.length) / 0.145);
    for (let i = 0; i < chainLinks.length; i++) {
      const f = (i + 0.5) / chainLinks.length;
      const sag = Math.sin(f * Math.PI) * sagAmp;
      const wave = isThrow ? Math.sin(f * Math.PI * 3 - time * 26) * sag * 0.45 : 0;
      const lk = chainLinks[i];
      lk.position.set(
        ox + dx * f + Math.cos(yaw) * wave,
        oy + dy * f - sag,
        oz + dz * f - Math.sin(yaw) * wave
      );
      lk.rotation.set(pitch, yaw, (i % 2) * Math.PI * 0.5, 'YXZ');
      lk.scale.set(0.62, 0.62, linkStretchZ);
    }

    chainHookMesh.position.set(tx, ty, tz);
    chainHookMesh.rotation.set(pitch, yaw, 0, 'YXZ');

    if (chainState.phase === 'wrap' || chainState.phase === 'zip') {
      chainWrapGroup.visible = true;
      chainWrapGroup.position.set(tx, ty, tz);
      chainWrapGroup.rotation.y = time * 2.2;
      const wrScale = chainState.bossRadius ? Math.max(0.85, chainState.bossRadius * 1.15) : 1.05;
      chainWrapGroup.scale.setScalar(wrScale);
    } else {
      chainWrapGroup.visible = false;
    }
  }

  // === OVERHAUL ZERO-ALLOCATION POOLED VFX SYSTEMS ===
  // A. Vardar Q: Orbiting Thrown Red Plasma Sword + Crimson Spark Wheel
  const thrownBladeGroup = new THREE.Group();
  thrownBladeGroup.visible = false;
  const tbMatCore = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 2.5), toneMapped: false });
  const tbMatGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.42), transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const tbCore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.05, 8), tbMatCore);
  tbCore.rotation.z = Math.PI * 0.5;
  const tbGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 2.12, 8), tbMatGlow);
  tbGlow.rotation.z = Math.PI * 0.5;
  const tbWheel = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.12, 24), new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.30, 0.52), transparent: true, opacity: 0.58,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  }));
  tbWheel.rotation.x = -Math.PI * 0.5;
  thrownBladeGroup.add(tbCore, tbGlow, tbWheel);
  scene.add(thrownBladeGroup);

  function syncThrownBlade(state, time) {
    if (!state || !state.active) { thrownBladeGroup.visible = false; return; }
    thrownBladeGroup.visible = true;
    thrownBladeGroup.position.set(state.x, state.y, state.z);
    thrownBladeGroup.rotation.y = time * 24.0;
    tbWheel.visible = state.phase === 'spin';
  }

  // B. The Nobody Q: Cyan Stasis Glitch Aura Cage around Frozen Boss
  const stasisCageGroup = new THREE.Group();
  stasisCageGroup.visible = false;
  const stasisMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 2.5, 3.2), transparent: true, opacity: 0.42,
    wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const stasisCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.8, 12, 3, true), stasisMat);
  stasisCyl.position.y = 1.4;
  const stasisRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.28, 24), new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.65, 2.8, 3.4), transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  }));
  stasisRing.rotation.x = -Math.PI * 0.5;
  stasisRing.position.y = 0.06;
  stasisCageGroup.add(stasisCyl, stasisRing);
  scene.add(stasisCageGroup);

  function syncStasisCage(state, time) {
    if (!state || !state.active) { stasisCageGroup.visible = false; return; }
    stasisCageGroup.visible = true;
    stasisCageGroup.position.set(state.x, 0, state.z);
    const sc = Math.max(0.85, (state.radius || 0.85) * 1.32);
    stasisCyl.scale.set(sc, 1, sc);
    stasisCyl.rotation.y = time * 1.6;
    stasisRing.scale.set(sc, sc, 1);
    stasisMat.opacity = 0.34 + Math.sin(time * 28) * 0.14;
  }

  // C. The Sun King Q: Three Blazing Orbiting Suns around Staggered Boss
  const threeSunsGroup = new THREE.Group();
  threeSunsGroup.visible = false;
  const sunOrbGeo = new THREE.SphereGeometry(0.46, 14, 12);
  const sunOrbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.65, 0.52), toneMapped: false });
  const sunCoronaMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 0.95, 0.24), transparent: true, opacity: 0.65,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const sunOrbSlots = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const orb = new THREE.Mesh(sunOrbGeo, sunOrbMat);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.84, 18), sunCoronaMat);
    g.add(orb, halo);
    threeSunsGroup.add(g);
    sunOrbSlots.push({ g, halo });
  }
  scene.add(threeSunsGroup);

  function syncThreeSuns(state, time, cam) {
    if (!state || !state.active) { threeSunsGroup.visible = false; return; }
    threeSunsGroup.visible = true;
    const r = state.orbitRadius || 1.75;
    const sc = state.scale || 1.0;
    for (let i = 0; i < 3; i++) {
      const ang = (state.angle || 0) + (i / 3) * Math.PI * 2;
      const slot = sunOrbSlots[i];
      slot.g.position.set(
        state.x + Math.sin(ang) * r,
        1.55 + Math.sin(time * 5.0 + i * 2.1) * 0.22,
        state.z + Math.cos(ang) * r
      );
      slot.g.scale.setScalar(sc);
      if (cam) slot.halo.lookAt(cam.position);
    }
  }

  // D. Boss VIII The Crow: 3 Pooled Dark-Feather Homing Tornadoes
  const tornadoGroup = new THREE.Group();
  tornadoGroup.visible = false;
  const tornConeGeo = new THREE.CylinderGeometry(0.76, 0.24, 3.2, 14, 1, true);
  const tornOuterMat = new THREE.MeshBasicMaterial({
    color: 0x161922, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false
  });
  const tornSwirlMat = new THREE.MeshBasicMaterial({
    color: 0xc8d4e6, transparent: true, opacity: 0.52, wireframe: true, depthWrite: false
  });
  const tornadoSlots = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    g.visible = false;
    const cone = new THREE.Mesh(tornConeGeo, tornOuterMat);
    cone.position.y = 1.6;
    const swirl = new THREE.Mesh(tornConeGeo, tornSwirlMat);
    swirl.position.y = 1.6;
    swirl.scale.set(1.12, 1.02, 1.12);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.92, 18), new THREE.MeshBasicMaterial({
      color: 0xaab8cc, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false
    }));
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.06;
    g.add(cone, swirl, ring);
    tornadoGroup.add(g);
    tornadoSlots.push({ g, cone, swirl });
  }
  scene.add(tornadoGroup);

  function syncFeatherTornadoes(list, time) {
    if (!list || list.length === 0) { tornadoGroup.visible = false; return; }
    tornadoGroup.visible = true;
    for (let i = 0; i < tornadoSlots.length; i++) {
      const slot = tornadoSlots[i];
      if (i >= list.length) { slot.g.visible = false; continue; }
      const tn = list[i];
      slot.g.visible = true;
      slot.g.position.set(tn.x, 0, tn.z);
      slot.cone.rotation.y = time * 12.0 + i * 2.1;
      slot.swirl.rotation.y = -time * 16.0 - i * 1.4;
    }
  }

  // E. Pooled 6-Line Sharp Black-and-White / Lightning / Stone Void Slice Rails (White Snake V/Q, Kuroda Q, Vanguard Q!)
  const playerLinesGroup = new THREE.Group();
  playerLinesGroup.visible = false;
  const plLineSlots = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.visible = false;
    const railMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const wallMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0e, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide });
    const rail = new THREE.Mesh(unitPlaneGeo, railMat);
    rail.rotation.x = -Math.PI * 0.5;
    rail.position.y = 0.048;
    const wall = new THREE.Mesh(unitBoxGeo, wallMat);
    g.add(rail, wall);
    playerLinesGroup.add(g);
    plLineSlots.push({ g, rail, wall, railMat, wallMat });
  }
  scene.add(playerLinesGroup);

  function syncPlayerLines(lines, time) {
    if (!lines || lines.length === 0) { playerLinesGroup.visible = false; return; }
    playerLinesGroup.visible = true;
    for (let i = 0; i < plLineSlots.length; i++) {
      const slot = plLineSlots[i];
      if (i >= lines.length) { slot.g.visible = false; continue; }
      const ln = lines[i];
      slot.g.visible = true;
      slot.g.position.set(ln.cx, 0, ln.cz);
      slot.g.rotation.y = Math.atan2(ln.dirX, ln.dirZ);
      const len = ln.length || 20.0;
      const w = (ln.halfWidth || 0.45) * 2.0;
      slot.rail.scale.set(w, len, 1);
      slot.railMat.color.setHex(ln.railColor !== undefined ? ln.railColor : 0xf4f4ff);
      slot.railMat.opacity = ln.erupting ? 0.95 : (0.55 + Math.sin(time * 36) * 0.25);
      slot.wall.visible = !!ln.erupting;
      if (ln.erupting) {
        const h = ln.visualHeight || 1.45;
        slot.wall.position.y = h * 0.5;
        slot.wall.scale.set(w * 0.72, h, len);
        slot.wallMat.color.setHex(ln.wallColor !== undefined ? ln.wallColor : 0x09090d);
        slot.wallMat.opacity = ln.opacity !== undefined ? ln.opacity : 0.88;
      }
    }
  }

  // F. Optional ?debugHitbox=1 Pooled Swept Wireframe Visualizer (ZERO allocations per frame!)
  // Shows prev->cur swept blade capsules (dim yellow idle/active, BRIGHT RED flash on confirmed player overlap!)
  const debugHitboxGroup = new THREE.Group();
  debugHitboxGroup.visible = false;
  const dbgBladeHitMat = new THREE.MeshBasicMaterial({ color: 0xff1a24, wireframe: true, transparent: true, opacity: 1.0, depthTest: false });
  const dbgBladeActiveMat = new THREE.MeshBasicMaterial({ color: 0xffb830, wireframe: true, transparent: true, opacity: 0.85, depthTest: false });
  const dbgBladeIdleMat = new THREE.MeshBasicMaterial({ color: 0xffe45e, wireframe: true, transparent: true, opacity: 0.36, depthTest: false });
  const dbgPlayerMat = new THREE.MeshBasicMaterial({ color: 0x32ff7e, wireframe: true, transparent: true, opacity: 0.82, depthTest: false });
  const dbgPlayerHitMat = new THREE.MeshBasicMaterial({ color: 0xff2838, wireframe: true, transparent: true, opacity: 0.96, depthTest: false });
  const dbgAoeMat = new THREE.MeshBasicMaterial({ color: 0xff8822, wireframe: true, transparent: true, opacity: 0.70, depthTest: false });

  const dbgCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  // Up to 4 blade capsules: curR, prevR (swept), curL, prevL (swept)
  const dbgBladeSlots = [
    new THREE.Mesh(dbgCylGeo, dbgBladeIdleMat),
    new THREE.Mesh(dbgCylGeo, dbgBladeIdleMat),
    new THREE.Mesh(dbgCylGeo, dbgBladeIdleMat),
    new THREE.Mesh(dbgCylGeo, dbgBladeIdleMat)
  ];
  const dbgPlayerCyl = new THREE.Mesh(dbgCylGeo, dbgPlayerMat);
  const dbgAoeSlots = [
    new THREE.Mesh(dbgCylGeo, dbgAoeMat),
    new THREE.Mesh(dbgCylGeo, dbgAoeMat),
    new THREE.Mesh(dbgCylGeo, dbgAoeMat),
    new THREE.Mesh(dbgCylGeo, dbgAoeMat)
  ];
  debugHitboxGroup.add(...dbgBladeSlots, dbgPlayerCyl, ...dbgAoeSlots);
  scene.add(debugHitboxGroup);

  const _dbgMid = new THREE.Vector3();
  const _dbgDiff = new THREE.Vector3();
  const _dbgUp = new THREE.Vector3(0, 1, 0);
  const _dbgQ = new THREE.Quaternion();

  function syncHitboxDebug(data) {
    if (!data || !data.enabled) { debugHitboxGroup.visible = false; return; }
    debugHitboxGroup.visible = true;

    const pr = data.playerRadius || 0.44;
    const pMinY = data.playerMinY !== undefined ? data.playerMinY : 0.10;
    const pMaxY = data.playerMaxY !== undefined ? data.playerMaxY : 1.85;
    const ph = Math.max(0.2, pMaxY - pMinY);
    dbgPlayerCyl.material = data.playerOverlap ? dbgPlayerHitMat : dbgPlayerMat;
    dbgPlayerCyl.position.set(data.px, (data.py || 0) + pMinY + ph * 0.5, data.pz);
    dbgPlayerCyl.scale.set(pr, ph, pr);

    const segs = data.bladeSegments || [];
    for (let i = 0; i < dbgBladeSlots.length; i++) {
      const m = dbgBladeSlots[i];
      if (i >= segs.length) { m.visible = false; continue; }
      const s = segs[i];
      _dbgDiff.set(s.x2 - s.x1, s.y2 - s.y1, s.z2 - s.z1);
      const len = _dbgDiff.length();
      if (len < 0.02) { m.visible = false; continue; }
      m.visible = true;
      m.material = s.overlap ? dbgBladeHitMat : (s.active ? dbgBladeActiveMat : dbgBladeIdleMat);
      _dbgMid.set((s.x1 + s.x2) * 0.5, (s.y1 + s.y2) * 0.5, (s.z1 + s.z2) * 0.5);
      m.position.copy(_dbgMid);
      _dbgQ.setFromUnitVectors(_dbgUp, _dbgDiff.multiplyScalar(1 / len));
      m.quaternion.copy(_dbgQ);
      const pad = s.pad || 0.12;
      m.scale.set(pad, len, pad);
    }

    const aoes = data.aoes || [];
    for (let i = 0; i < dbgAoeSlots.length; i++) {
      const m = dbgAoeSlots[i];
      if (i >= aoes.length) { m.visible = false; continue; }
      const a = aoes[i];
      m.visible = true;
      const h = a.height || 0.80;
      m.position.set(a.x, h * 0.5, a.z);
      m.scale.set(a.radius || 1.0, h, a.radius || 1.0);
    }
  }

  // G. Playable The Sun King V: Pooled 6 Radiant Pale-Gold Light Arrows (ZERO runtime allocations!)
  const lightArrowsGroup = new THREE.Group();
  lightArrowsGroup.visible = false;
  const arrowShaftGeo = new THREE.CylinderGeometry(0.022, 0.014, 1.38, 8);
  arrowShaftGeo.rotateX(Math.PI * 0.5); // points along +Z
  const arrowHeadGeo = new THREE.ConeGeometry(0.068, 0.28, 4);
  arrowHeadGeo.rotateX(Math.PI * 0.5);
  const arrowFletchGeo = new THREE.PlaneGeometry(0.18, 0.34);
  const arrowTrailGeo = new THREE.PlaneGeometry(0.16, 1.65);
  arrowTrailGeo.rotateX(-Math.PI * 0.5);
  const arrowCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 2.55, 1.35), toneMapped: false });
  const arrowGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.65, 0.45), transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const arrowTrailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.5, 1.85, 0.62), transparent: true, opacity: 0.56,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  const lightArrowSlots = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.visible = false;
    const shaft = new THREE.Mesh(arrowShaftGeo, arrowCoreMat);
    const head = new THREE.Mesh(arrowHeadGeo, arrowCoreMat);
    head.position.z = 0.78;
    const aura = new THREE.Mesh(arrowShaftGeo, arrowGlowMat);
    aura.scale.set(2.1, 2.1, 1.05);
    const f1 = new THREE.Mesh(arrowFletchGeo, arrowGlowMat);
    f1.position.z = -0.58; f1.rotation.x = Math.PI * 0.5;
    const f2 = new THREE.Mesh(arrowFletchGeo, arrowGlowMat);
    f2.position.z = -0.58; f2.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
    const trail = new THREE.Mesh(arrowTrailGeo, arrowTrailMat);
    trail.position.z = -1.35;
    g.add(shaft, head, aura, f1, f2, trail);
    lightArrowsGroup.add(g);
    lightArrowSlots.push({ g, trail });
  }
  scene.add(lightArrowsGroup);

  function syncPlayerLightArrows(list, time) {
    if (!list || list.length === 0) { lightArrowsGroup.visible = false; return; }
    lightArrowsGroup.visible = true;
    const pulse = 0.92 + Math.sin(time * 32) * 0.08;
    for (let i = 0; i < lightArrowSlots.length; i++) {
      const slot = lightArrowSlots[i];
      if (i >= list.length) { slot.g.visible = false; continue; }
      const ar = list[i];
      slot.g.visible = true;
      slot.g.position.set(ar.x, ar.y, ar.z);
      slot.g.rotation.set(ar.pitch || 0, ar.yaw || 0, 0, 'YXZ');
      const sc = ar.scale !== undefined ? ar.scale : 1.0;
      slot.g.scale.setScalar(sc * pulse);
      slot.trail.visible = ar.phase === 'fly';
    }
  }

  function spawnDashAfterimage(x, y, z, yaw, colorHex = 0x2beaff, scale = 1.0) {
    const slot = afterimagePool[afterimageCursor];
    afterimageCursor = (afterimageCursor + 1) % afterimagePool.length;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.36;
    slot.baseScale = scale;
    slot.group.position.set(x, y || 0, z);
    slot.group.rotation.y = yaw;
    slot.group.scale.setScalar(scale);
    slot.mat.color.setHex(colorHex).multiplyScalar(1.65);
    slot.mat.opacity = 0.62;
    slot.group.visible = true;
  }

  function syncShurikens(list, dt) {
    const live = new Set();
    for (const sh of list) {
      live.add(sh.id);
      let vis = shurikenVisuals.get(sh.id);
      if (!vis) {
        const grp = new THREE.Group();
        const star = new THREE.Mesh(shurikenGeo, shurikenMat);
        const trail = new THREE.Mesh(shurikenTrailGeo, shurikenTrailMat);
        trail.position.z = -0.68;
        grp.add(star, trail);
        scene.add(grp);
        vis = { group: grp, star };
        shurikenVisuals.set(sh.id, vis);
      }
      vis.group.position.set(sh.x, sh.y, sh.z);
      vis.group.rotation.y = sh.yaw;
      vis.star.rotation.y += (dt || 0.016) * 28.0;
    }
    for (const [id, vis] of shurikenVisuals.entries()) {
      if (!live.has(id)) {
        scene.remove(vis.group);
        shurikenVisuals.delete(id);
      }
    }
  }

  function spawnExhaleMist(x, y, z) {
    const s = smokePool[smokeCursor];
    smokeCursor = (smokeCursor + 1) % smokePool.length;
    s.active = true;
    s.x = x + (Math.random() - 0.5) * 0.25;
    s.y = y;
    s.z = z + (Math.random() - 0.5) * 0.25;
    s.vx = (Math.random() - 0.5) * 0.4;
    s.vy = 0.55;
    s.vz = (Math.random() - 0.5) * 0.4;
    s.life = 0;
    s.maxLife = 0.65;
    s.s0 = 0.28;
    s.s1 = 0.85;
    s.baseAlpha = 0.42;
    s.mat.color.setHex(0xe8ecf2);
    s.sprite.position.set(s.x, s.y, s.z);
    s.sprite.visible = true;
  }

  function spawnSparks(x, y, z, count, colorHex, speedMin = 4.5, speedMax = 12.0, hdrMult = 2.1) {
    const n = Math.max(2, Math.round(count * gfxScale));
    const col = new THREE.Color(colorHex).multiplyScalar(hdrMult);
    for (let i = 0; i < n; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % maxSparks;
      const s = sparks[idx];
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.18) * Math.PI * 0.85;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      s.active = true;
      s.x = x; s.y = y; s.z = z;
      s.vx = Math.cos(theta) * Math.cos(phi) * spd;
      s.vy = Math.sin(phi) * spd + 2.6;
      s.vz = Math.sin(theta) * Math.cos(phi) * spd;
      s.life = 0;
      s.maxLife = 0.24 + Math.random() * 0.28;
      s.scale = 0.72 + Math.random() * 0.95;
      sparkInst.setColorAt(idx, col);
    }
    if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
  }

  function spawnSmoke(x, z, count, spread = 0.55, scaleMult = 1.0, tintHex = 0xc2c8ce) {
    const n = Math.max(1, Math.round(count * gfxScale));
    for (let i = 0; i < n; i++) {
      const s = smokePool[smokeCursor];
      smokeCursor = (smokeCursor + 1) % smokePool.length;
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 2.1;
      s.active = true;
      s.x = x + (Math.random() - 0.5) * spread;
      s.y = 0.16 + Math.random() * 0.18;
      s.z = z + (Math.random() - 0.5) * spread;
      s.vx = Math.cos(ang) * spd;
      s.vy = 0.45 + Math.random() * 0.85;
      s.vz = Math.sin(ang) * spd;
      s.life = 0;
      s.maxLife = 0.45 + Math.random() * 0.35;
      s.s0 = (0.48 + Math.random() * 0.36) * scaleMult;
      s.s1 = s.s0 * 2.55;
      s.baseAlpha = 0.38;
      s.mat.color.setHex(tintHex);
      s.mat.rotation = Math.random() * Math.PI * 2;
      s.sprite.position.set(s.x, s.y, s.z);
      s.sprite.scale.set(s.s0, s.s0, 1);
      s.sprite.visible = true;
    }
  }

  function spawnRing(x, y, z, r0, r1, colorHex, maxLife = 0.24, horizontal = false, lookAtPos = null) {
    const r = ringPool.find(item => !item.active) || ringPool[0];
    r.active = true;
    r.life = 0;
    r.maxLife = maxLife;
    r.r0 = r0;
    r.r1 = r1;
    r.mat.color.setHex(colorHex).multiplyScalar(2.1);
    r.mat.opacity = 0.95;
    r.mesh.position.set(x, y, z);
    if (horizontal) r.mesh.rotation.set(-Math.PI * 0.5, 0, 0);
    else if (lookAtPos) r.mesh.lookAt(lookAtPos);
    else r.mesh.rotation.set(0, 0, 0);
    r.mesh.scale.set(r0, r0, 1);
    r.mesh.visible = true;
  }

  function spawnCrackDecal(x, z, size = 2.1, charred = false) {
    const d = decalPool[decalCursor];
    decalCursor = (decalCursor + 1) % decalPool.length;
    d.active = true;
    d.life = 0;
    d.maxLife = charred ? 4.5 : 6.5;
    d.mat.map = charred ? tex.scorchCrack : tex.crackDecal;
    d.mat.opacity = 0.90;
    d.mesh.position.set(x, 0.016, z);
    d.mesh.rotation.set(-Math.PI * 0.5, 0, Math.random() * Math.PI * 2);
    d.mesh.scale.set(size, size, 1);
    d.mesh.visible = true;
  }

  function spawnFissureScorch(x1, z1, x2, z2, width = 1.6) {
    const d = decalPool[decalCursor];
    decalCursor = (decalCursor + 1) % decalPool.length;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.max(1.8, Math.hypot(dx, dz));
    d.active = true;
    d.life = 0;
    d.maxLife = 4.5; // exact 4.5s fading fissure scorch decal!
    d.mat.map = tex.fissureScorch;
    d.mat.opacity = 0.92;
    d.mesh.position.set((x1 + x2) * 0.5, 0.018, (z1 + z2) * 0.5);
    d.mesh.rotation.set(-Math.PI * 0.5, 0, Math.atan2(dx, dz) - Math.PI * 0.5);
    d.mesh.scale.set(len, width * 1.15, 1);
    d.mesh.visible = true;
  }

  function spawnInwardSparks(cx, cy, cz, radius, count, colorHex = 0xff8a54) {
    const n = Math.max(1, Math.round(count * gfxScale));
    const col = new THREE.Color(colorHex).multiplyScalar(2.3);
    for (let i = 0; i < n; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % maxSparks;
      const s = sparks[idx];
      const ang = Math.random() * Math.PI * 2;
      const r = radius * (0.55 + Math.random() * 0.48);
      const sx = cx + Math.cos(ang) * r;
      const sz = cz + Math.sin(ang) * r;
      const sy = 0.12 + Math.random() * 0.65;
      const spd = 7.5 + Math.random() * 5.0;
      s.active = true;
      s.x = sx; s.y = sy; s.z = sz;
      s.vx = -Math.cos(ang) * spd;
      s.vy = (cy - sy) * 2.8;
      s.vz = -Math.sin(ang) * spd;
      s.life = 0;
      s.maxLife = 0.28 + Math.random() * 0.16;
      s.scale = 0.78 + Math.random() * 0.65;
      sparkInst.setColorAt(idx, col);
    }
    if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
  }

  function spawnGuardBreakBurst(x, y, z, camPos) {
    spawnSparks(x, y, z, 24, 0xff4636, 5.5, 13.5, 2.8);
    spawnRing(x, y, z, 0.20, 2.2, 0xff5238, 0.28, false, camPos);
    spawnRing(x, 0.15, z, 0.25, 2.4, 0xffb852, 0.30, true);
  }

  function syncAoeTelegraph(telegraph, time) {
    if (!telegraph) {
      sigilGroup.visible = false;
      return;
    }
    sigilGroup.visible = true;
    sigilGroup.position.set(telegraph.x, 0, telegraph.z);
    const r = telegraph.radius;
    sigilOuter.scale.set(r, r, 1);
    sigilOuter.rotation.z = time * (telegraph.kind === 'eclipse' ? 0.35 : 0.22);

    if (telegraph.kind === 'crimson_nova') sigilOuterMat.map = tex.lotusSeal;
    else if (telegraph.kind === 'eclipse') sigilOuterMat.map = tex.eclipseWeb;
    else if (telegraph.kind === 'aura_burst') sigilOuterMat.map = tex.hexShield;
    else sigilOuterMat.map = tex.aoeSigil;

    const flash = !!telegraph.flashActive;
    const p = clamp(telegraph.progress || 0, 0.04, 1);
    if (flash) {
      sigilOuterMat.color.setRGB(3.4, 2.3, 1.8);
      sigilInnerMat.color.setRGB(3.8, 2.8, 2.0);
      sigilOuterMat.opacity = 1.0;
      sigilInnerMat.opacity = 1.0;
    } else if (telegraph.kind === 'skyfall_target') {
      sigilOuterMat.color.setRGB(1.8, 1.35, 0.65);
      sigilInnerMat.color.setRGB(2.2, 1.65, 0.80);
      sigilOuterMat.opacity = 0.55 + p * 0.35;
      sigilInnerMat.opacity = 0.65;
    } else {
      sigilOuterMat.color.setRGB(2.1, 0.52 + p * 0.45, 0.38);
      sigilInnerMat.color.setRGB(2.6, 1.35, 0.55);
      sigilOuterMat.opacity = 0.50 + p * 0.45 + Math.sin(time * 24) * 0.08;
      sigilInnerMat.opacity = 0.80;
    }

    // Inner converging timing gauge ring expands smoothly from center -> exact blast rim!
    const innerR = Math.max(0.2, r * p);
    sigilInner.scale.set(innerR, innerR, 1);
  }

  function syncDashCorridor(corridor, time) {
    if (!corridor) {
      dashCorridorGroup.visible = false;
      return;
    }
    dashCorridorGroup.visible = true;
    dashCorridorGroup.position.set(corridor.x, 0, corridor.z);
    dashCorridorGroup.rotation.y = corridor.yaw;

    const len = Math.max(1.0, corridor.length || 9.0);
    const hw = Math.max(0.4, corridor.halfWidth || 1.15);
    const fullW = hw * 2;
    const p = clamp(corridor.progress || 0, 0.04, 1);
    const railW = corridor.locked ? 0.12 : 0.08;

    dashFill.position.z = len * 0.5;
    dashFill.scale.set(fullW, len, 1);
    dashRailL.position.set(-(hw - railW * 0.5), 0.043, len * 0.5);
    dashRailL.scale.set(railW, len, 1);
    dashRailR.position.set(hw - railW * 0.5, 0.043, len * 0.5);
    dashRailR.scale.set(railW, len, 1);
    dashProg.position.z = len * 0.5;
    dashProg.scale.set(fullW * p, len, 1);
    dashChev.position.z = len * 0.5;
    dashChev.scale.set(len, Math.min(1.35, fullW * 0.72), 1);

    if (tex.laserChevron) tex.laserChevron.offset.x = (tex.laserChevron.offset.x - 0.055) % 1;

    if (corridor.locked) {
      // Stark crisp white-crimson rail lock pulse over deep translucent crimson lane (never washes out white!)
      const pulse = 0.88 + Math.sin(time * 48) * 0.12;
      dashRailMat.color.setRGB(3.6 * pulse, 2.85 * pulse, 2.95 * pulse);
      dashRailMat.opacity = 1.0;
      dashFillMat.color.setHex(0x8e0e22);
      dashFillMat.opacity = 0.38;
      dashCoreMat.color.setHex(0xd81838);
      dashCoreMat.opacity = 0.42;
      dashChevMat.color.setRGB(3.2 * pulse, 2.2 * pulse, 2.3 * pulse);
      dashChevMat.opacity = 0.92;
    } else {
      dashRailMat.color.setRGB(2.4, 0.42, 0.52);
      dashRailMat.opacity = 0.78 + p * 0.18;
      dashFillMat.color.setHex(0x640a18);
      dashFillMat.opacity = 0.24 + p * 0.12;
      dashCoreMat.color.setHex(0xa8122a);
      dashCoreMat.opacity = 0.26 + p * 0.16;
      dashChevMat.color.setRGB(2.2, 0.48, 0.58);
      dashChevMat.opacity = 0.68;
    }
  }

  function syncSweepPreview(preview, time) {
    if (!preview) {
      sweepPreviewGroup.visible = false;
      return;
    }
    sweepPreviewGroup.visible = true;
    sweepPreviewGroup.position.set(preview.x, 0, preview.z);
    sweepPreviewGroup.rotation.y = preview.yaw;

    const r = Math.max(1.5, preview.radius || 4.8);
    const p = clamp(preview.progress || 0, 0, 1);
    const isCleave = preview.kind === 'cleave';
    const isPeril = !!preview.isPerilous;

    sweepArcFill.visible = !isCleave;
    sweepArcRim.visible = !isCleave;
    sweepDirPivot.visible = !isCleave;
    cleaveLine.visible = isCleave;
    cleaveFill.visible = isCleave;

    const pulse = 0.84 + Math.sin(time * 36) * 0.16;
    if (isPeril) {
      sweepFillMat.color.setRGB(2.0, 0.22, 0.28);
      sweepRimMat.color.setRGB(3.2 * pulse, 1.35 * pulse, 0.75 * pulse);
    } else {
      sweepFillMat.color.setRGB(1.45, 0.20, 0.32);
      sweepRimMat.color.setRGB(2.6 * pulse, 0.88 * pulse, 0.96 * pulse);
    }
    sweepFillMat.opacity = (0.18 + p * 0.16);
    sweepRimMat.opacity = (0.64 + p * 0.32);

    if (isCleave) {
      const w = preview.width || 1.25;
      cleaveFill.position.z = r * 0.5;
      cleaveFill.scale.set(w, r, 1);
      cleaveLine.position.z = r * 0.5;
      cleaveLine.scale.set(0.14 + p * 0.12, r, 1);
    } else {
      sweepArcFill.scale.set(r, 1, r);
      sweepArcRim.scale.set(r, 1, r);
      // Sweep radial indicator from start side -> finish side showing exact R->L or L->R direction!
      const dir = preview.dir || 1;
      const halfA = Math.min(Math.PI * 0.5, preview.halfAngle || 1.45);
      sweepDirPivot.rotation.y = dir * (-halfA + p * halfA * 2.0);
      sweepDirPivot.scale.set(1, 1, r);
    }
  }

  function syncOrbitalCircles(wave, time) {
    if (!wave || !wave.circles || wave.circles.length === 0) {
      orbitalPoolGroup.visible = false;
      return;
    }
    orbitalPoolGroup.visible = true;
    const circles = wave.circles;
    const isErupt = wave.phase === 'erupt';
    const maxH = wave.visualHeight || 0.78;
    const prog = clamp(wave.progress || 0, 0, 1);

    if (!isErupt) {
      // Preview phase: crisp 1:1 white-crimson outer ring + inner plasma gauge expanding 0 -> r + upward jumpable ring pulse!
      const flash = !!wave.flashActive;
      const pulse = 0.86 + Math.sin(time * 44) * 0.14;
      if (flash) {
        orbOuterMat.color.setRGB(3.6 * pulse, 3.0 * pulse, 3.1 * pulse);
        orbOuterMat.opacity = 1.0;
        orbFillMat.color.setHex(0xe02244);
        orbFillMat.opacity = 0.50;
        orbPulseMat.color.setRGB(3.2, 2.5, 2.7);
        orbPulseMat.opacity = 0.85;
      } else {
        orbOuterMat.color.setRGB(2.5, 0.56, 0.68);
        orbOuterMat.opacity = 0.86 + prog * 0.12;
        orbFillMat.color.setHex(0x980e24);
        orbFillMat.opacity = 0.24 + prog * 0.18;
        orbPulseMat.color.setRGB(2.1, 1.35, 1.55);
        orbPulseMat.opacity = 0.55;
      }
      const liftFrac = ((time * 2.1) % 1);
      const liftY = 0.08 + liftFrac * 0.46; // subtle low upward ring pulse strictly <= 0.54 m!
      const liftScale = 0.82 - liftFrac * 0.18;

      for (let i = 0; i < orbitalSlots.length; i++) {
        const slot = orbitalSlots[i];
        if (i >= circles.length) {
          slot.group.visible = false;
          continue;
        }
        const c = circles[i];
        const r = c.radius || 1.55;
        slot.group.visible = true;
        slot.group.position.set(c.x, 0, c.z);

        slot.outerRing.visible = true;
        slot.outerRing.scale.set(r, 1, r);
        slot.innerFill.visible = true;
        const fillR = Math.max(0.08, r * prog);
        slot.innerFill.scale.set(fillR, 1, fillR);
        slot.pulseRing.visible = true;
        slot.pulseRing.position.y = liftY;
        slot.pulseRing.scale.set(r * liftScale, 1, r * liftScale);

        slot.pillarWall.visible = false;
        slot.coreWall.visible = false;
        slot.topCap.visible = false;
        slot.topRim.visible = false;
      }
    } else {
      // Eruption phase: flat-topped crimson-white plasma pillar discs strictly capped at height = 0.78 m!
      const rise = prog < 0.14 ? (prog / 0.14) : (prog > 0.80 ? Math.max(0.05, (1 - prog) / 0.20) : 1.0);
      const curH = maxH * rise;
      const fade = prog > 0.80 ? clamp((1 - prog) / 0.20, 0, 1) : 1.0;

      orbOuterMat.color.setRGB(3.2, 1.65, 1.85);
      orbOuterMat.opacity = 0.96 * fade;
      orbFillMat.color.setHex(0xc81432);
      orbFillMat.opacity = 0.48 * fade;
      orbPillarMat.color.setRGB(2.2, 0.12, 0.28);
      orbPillarMat.opacity = 0.74 * fade;
      orbCoreMat.color.setRGB(2.05, 1.65, 1.80);
      orbCoreMat.opacity = 0.82 * fade;

      for (let i = 0; i < orbitalSlots.length; i++) {
        const slot = orbitalSlots[i];
        if (i >= circles.length) {
          slot.group.visible = false;
          continue;
        }
        const c = circles[i];
        const r = c.radius || 1.55;
        slot.group.visible = true;
        slot.group.position.set(c.x, 0, c.z);

        slot.outerRing.visible = true;
        slot.outerRing.scale.set(r, 1, r);
        slot.innerFill.visible = true;
        slot.innerFill.scale.set(r, 1, r);
        slot.pulseRing.visible = false;

        slot.pillarWall.visible = true;
        slot.pillarWall.position.y = curH * 0.5;
        slot.pillarWall.scale.set(r, curH, r);

        slot.coreWall.visible = true;
        slot.coreWall.position.y = curH * 0.5;
        slot.coreWall.scale.set(r * 0.58, curH, r * 0.58);

        slot.topCap.visible = true;
        slot.topCap.position.y = curH + 0.01;
        slot.topCap.scale.set(r * 0.88, 1, r * 0.88);

        slot.topRim.visible = true;
        slot.topRim.position.y = curH + 0.018;
        slot.topRim.scale.set(r, 1, r);
      }

      // Low crackling embers strictly below 0.72 m so jump clearance reads unmistakably!
      if (circles.length > 0 && Math.random() < 0.55 * gfxScale) {
        const c = circles[Math.floor(Math.random() * circles.length)];
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * (c.radius || 1.55);
        spawnSparks(c.x + Math.cos(ang) * rad, 0.14 + Math.random() * 0.45, c.z + Math.sin(ang) * rad, 2, 0xff4668, 2.0, 5.2, 2.2);
      }
    }
  }

  function syncBossHazards(hazards) {
    const live = new Set();
    for (const h of hazards) {
      live.add(h.swingId);
      let vis = hazardVisuals.get(h.swingId);
      if (!vis) {
        if (h.type === 'shockwave_line') {
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(h.isCrimson ? 0xff2848 : (h.isLightning ? 0xffe48e : 0xe4ebf2)).multiplyScalar(h.isCrimson ? 2.1 : (h.isLightning ? 1.8 : 1.1)),
            transparent: true,
            opacity: 0.80,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
          });
          const mesh = new THREE.Mesh(shockGeo, mat);
          if (h.isVertical) mesh.scale.set(0.32, 3.6, 1.45);
          scene.add(mesh);
          vis = { type: h.type, group: mesh, mat, ownedMaterials: [mat] };
        } else if (h.type === 'force_tether') {
          // Vardar Crimson Force Pull Gravity Tractor Beam + Target Pull Ring (shared geometries!)
          const group = new THREE.Group();
          const beamMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.4, 0.25, 0.56),
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
          });
          const beam = new THREE.Mesh(unitTetherGeo, beamMat);
          beam.rotation.x = Math.PI * 0.5;
          const ring = new THREE.Mesh(aoeRingGeo, beamMat);
          ring.rotation.x = -Math.PI * 0.5;
          group.add(beam, ring);
          scene.add(group);
          vis = { type: h.type, group, beam, ring, beamMat, ownedMaterials: [beamMat] };
        } else if (h.type === 'aoe_ring_wall' || h.type === 'aoe_pillar') {
          // Tall unjumpable (6.0-8.0m) crimson-gold AOE blast wall / dome column (pooled bolts!)
          const group = new THREE.Group();
          const wallCol = h.kind === 'eclipse'
            ? new THREE.Color(2.6, 0.58, 0.42)
            : (h.kind === 'nova' ? new THREE.Color(2.5, 0.52, 0.52) : new THREE.Color(2.4, 1.65, 0.72));
          const wallMat = new THREE.MeshBasicMaterial({
            color: wallCol,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const wall = new THREE.Mesh(aoeWallGeo, wallMat);
          const innerMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(3.0, 2.2, 1.4),
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const innerWall = new THREE.Mesh(aoeWallGeo, innerMat);
          const rimMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.8, 1.8, 0.85),
            transparent: true,
            opacity: 0.88,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const rim = new THREE.Mesh(aoeRingGeo, rimMat);
          rim.rotation.x = -Math.PI * 0.5;
          rim.position.y = 0.06;
          group.add(wall, innerWall, rim);
          scene.add(group);
          const bolts = [];
          for (let b = 0; b < 3; b++) {
            const blt = acquireBolt(0.065);
            if (blt) bolts.push(blt);
          }
          vis = { type: h.type, group, wall, wallMat, innerWall, innerMat, rim, rimMat, bolts, ownedMaterials: [wallMat, innerMat, rimMat] };
        } else if (h.type === 'low_ripple') {
          // Low jumpable ground-hugging ripple (visual height 0.52m, hitMaxY = 0.80m!)
          const group = new THREE.Group();
          const mat = new THREE.MeshBasicMaterial({
            color: h.isCrimson ? new THREE.Color(2.4, 0.38, 0.52) : new THREE.Color(2.0, 1.75, 1.15),
            transparent: true,
            opacity: 0.80,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const cyl = new THREE.Mesh(lowRippleGeo, mat);
          cyl.position.y = 0.26;
          const ring = new THREE.Mesh(aoeRingGeo, mat);
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.y = 0.05;
          group.add(cyl, ring);
          scene.add(group);
          vis = { type: h.type, group, cyl, ring, mat, ownedMaterials: [mat] };
        } else if (h.type === 'rooftop_shockwave') {
          // Vardar Whole-Arena 0.72 m High-Contrast Crimson-White Jumpable Ground Shockwave Ring (shared unit geos!)
          const group = new THREE.Group();
          const wallMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(1.9, 0.24, 0.42),
            transparent: true,
            opacity: 0.80,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const topMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.2, 0.95, 1.15),
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const hgt = h.visualHeight || 0.72;
          const cyl = new THREE.Mesh(unitCylOpen48, wallMat);
          cyl.position.y = hgt * 0.5;
          const floorRing = new THREE.Mesh(unitRing90_48, wallMat);
          floorRing.rotation.x = -Math.PI * 0.5;
          floorRing.position.y = 0.04;
          const topCrest = new THREE.Mesh(unitRing95_48, topMat);
          topCrest.rotation.x = -Math.PI * 0.5;
          topCrest.position.y = hgt;
          group.add(cyl, floorRing, topCrest);
          scene.add(group);
          vis = { type: h.type, group, cyl, floorRing, topCrest, wallMat, topMat, hgt, ownedMaterials: [wallMat, topMat] };
        } else if (h.type === 'aura_burst_wave') {
          // Vardar Unparryable/Unjumpable Crimson-Magenta Hexagonal Force Burst Dome (shared unit geo!)
          const group = new THREE.Group();
          const domeMat = new THREE.MeshBasicMaterial({
            map: tex.hexShield,
            color: new THREE.Color(2.6, 0.36, 0.78),
            transparent: true,
            opacity: 0.86,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const hgt = h.hitMaxY || 5.5;
          const dome = new THREE.Mesh(aoeWallGeo, domeMat);
          dome.position.y = hgt * 0.5;
          const baseRing = new THREE.Mesh(aoeRingGeo, domeMat);
          baseRing.rotation.x = -Math.PI * 0.5;
          baseRing.position.y = 0.06;
          group.add(dome, baseRing);
          scene.add(group);
          vis = { type: h.type, group, dome, baseRing, domeMat, hgt, ownedMaterials: [domeMat] };
        } else if (h.type === 'laser_preview') {
          // Phase II Hyperion Beam Sightline Preview + Shared Chevron Texture (ZERO texture clone!)
          const group = new THREE.Group();
          const lineMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.6, 0.45, 0.58),
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
          });
          const len = h.length || 30.0;
          const beamLine = new THREE.Mesh(unitCylClosed8, lineMat);
          beamLine.rotation.x = Math.PI * 0.5;
          beamLine.scale.set(0.06, len, 0.06);
          beamLine.position.set(0, h.originY || 1.68, len * 0.5);
          const floorLine = new THREE.Mesh(unitPlaneGeo, lineMat);
          floorLine.rotation.x = -Math.PI * 0.5;
          floorLine.scale.set(0.28, len, 1);
          floorLine.position.set(0, 0.045, len * 0.5);

          const chevMat = new THREE.MeshBasicMaterial({
            map: tex.laserChevron,
            color: new THREE.Color(2.4, 0.42, 0.55),
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          for (let c = 0; c < 3; c++) {
            const distR = 4.2 + c * 3.4;
            const stp = new THREE.Mesh(unitPlaneGeo, chevMat);
            stp.rotation.x = -Math.PI * 0.5;
            stp.position.set((h.sweepDir || 1) * 2.4, 0.052, distR);
            stp.scale.set((h.sweepDir || 1) < 0 ? -3.8 : 3.8, 0.95, 1);
            group.add(stp);
          }

          group.add(beamLine, floorLine);
          scene.add(group);
          vis = { type: h.type, group, lineMat, chevMat, ownedMaterials: [lineMat, chevMat] };
        } else if (h.type === 'laser_beam') {
          // Phase II Colossal HYPERION BEAM Continuous Sweeping Cylinder (shared unit geos!)
          const group = new THREE.Group();
          const len = h.length || 30.0;
          const rad = h.radius || 0.62;
          const coreMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.3, 2.15, 2.2),
            transparent: true,
            opacity: 0.98,
            toneMapped: false
          });
          const jacketMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.2, 0.18, 0.30),
            transparent: true,
            opacity: 0.58,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const coreCyl = new THREE.Mesh(unitCylClosed14, coreMat);
          coreCyl.rotation.x = Math.PI * 0.5;
          coreCyl.scale.set(rad * 0.45, len, rad * 0.45);
          coreCyl.position.set(0, h.originY || 1.68, len * 0.5);
          const jacketCyl = new THREE.Mesh(unitCylOpen18, jacketMat);
          jacketCyl.rotation.x = Math.PI * 0.5;
          jacketCyl.scale.set(rad, len, rad);
          jacketCyl.position.set(0, h.originY || 1.68, len * 0.5);
          const muzzle = new THREE.Mesh(unitSphere14, jacketMat);
          muzzle.scale.setScalar(rad * 1.15);
          muzzle.position.set(0, h.originY || 1.68, 0.2);
          const floorScorch = new THREE.Mesh(unitPlaneGeo, jacketMat);
          floorScorch.rotation.x = -Math.PI * 0.5;
          floorScorch.scale.set(rad * 2.0, len, 1);
          floorScorch.position.set(0, 0.045, len * 0.5);
          group.add(coreCyl, jacketCyl, muzzle, floorScorch);
          scene.add(group);
          vis = { type: h.type, group, coreMat, jacketMat, jacketCyl, baseRad: rad, baseLen: len, ownedMaterials: [coreMat, jacketMat] };
        } else if (h.type === 'rift_preview') {
          // 1:1 Black Abyssal-Ink Floor Preview Strips (shared unitPlaneGeo — ZERO geometry allocations!)
          const group = new THREE.Group();
          const lines = [];
          const hLines = h.lines || [];
          const railW = 0.055;

          const fillMat = new THREE.MeshBasicMaterial({
            color: 0x050508,
            transparent: true,
            opacity: 0.54,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const railMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(1.08, 1.10, 1.15),
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });
          const coreMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(0.06, 0.06, 0.09),
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
            side: THREE.DoubleSide
          });

          for (let i = 0; i < hLines.length; i++) {
            const L = hLines[i];
            const hw = L.halfWidth || (h.thickness * 0.5);
            const fullW = hw * 2;
            const len = L.length || h.length;

            const lg = new THREE.Group();
            const fill = new THREE.Mesh(unitPlaneGeo, fillMat);
            fill.rotation.x = -Math.PI * 0.5;
            fill.scale.set(fullW, len, 1);
            fill.position.y = 0.035;
            fill.renderOrder = 5;

            const railL = new THREE.Mesh(unitPlaneGeo, railMat);
            railL.rotation.x = -Math.PI * 0.5;
            railL.scale.set(railW, len, 1);
            railL.position.set(-(hw - railW * 0.5), 0.038, 0);
            railL.renderOrder = 6;

            const railR = new THREE.Mesh(unitPlaneGeo, railMat);
            railR.rotation.x = -Math.PI * 0.5;
            railR.scale.set(railW, len, 1);
            railR.position.set(hw - railW * 0.5, 0.038, 0);
            railR.renderOrder = 6;

            const core = new THREE.Mesh(unitPlaneGeo, coreMat);
            core.rotation.x = -Math.PI * 0.5;
            core.position.y = 0.037;
            core.scale.set(0.01, len, 1);
            core.renderOrder = 5;

            lg.add(fill, railL, railR, core);
            group.add(lg);
            lines.push({ group: lg, core, fullW });
          }
          scene.add(group);
          vis = { type: h.type, group, lines, fillMat, railMat, coreMat, ownedMaterials: [fillMat, railMat, coreMat] };
        } else if (h.type === 'rift_wall' || h.type === 'rift_cleave') {
          // Low-Profile Pitch-Black Void Slashes (shared unitBoxGeo / unitPlaneGeo / unitCrescentGeo!)
          const group = new THREE.Group();
          const wallItems = [];
          const hLines = h.lines || [];
          const coreMat = new THREE.MeshBasicMaterial({
            color: 0x020204,
            transparent: true,
            opacity: 0.84,
            depthWrite: false
          });
          const edgeMat = new THREE.MeshBasicMaterial({
            map: tex.riftWall,
            color: h.type === 'rift_cleave' ? 0xd8dce4 : 0xb8bec8,
            transparent: true,
            opacity: 0.96,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const topBladeMat = new THREE.MeshBasicMaterial({
            color: 0xd0d5df,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const floorRailMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(1.35, 1.38, 1.45),
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false
          });

          const ownedMaterials = [coreMat, edgeMat, topBladeMat, floorRailMat];
          let crescentMesh = null;
          let crescentMat = null;

          for (let i = 0; i < hLines.length; i++) {
            const L = hLines[i];
            const hw = L.halfWidth || (h.thickness * 0.5);
            const fullW = hw * 2;
            const len = L.length || h.length;
            const visH = L.visualHeight || h.visualHeight || (h.type === 'rift_cleave' ? 0.82 : 0.62);

            const wg = new THREE.Group();
            const core = new THREE.Mesh(unitBoxGeo, coreMat);
            core.scale.set(fullW * 0.92, visH, len);
            core.position.y = visH * 0.5;

            const sideA = new THREE.Mesh(unitPlaneGeo, edgeMat);
            sideA.scale.set(len, visH, 1);
            sideA.position.set(hw, visH * 0.5, 0);
            sideA.rotation.y = Math.PI * 0.5;
            const sideB = new THREE.Mesh(unitPlaneGeo, edgeMat);
            sideB.scale.set(len, visH, 1);
            sideB.position.set(-hw, visH * 0.5, 0);
            sideB.rotation.y = Math.PI * 0.5;

            const topRim = new THREE.Mesh(unitPlaneGeo, topBladeMat);
            topRim.scale.set(0.08, len, 1);
            topRim.rotation.x = -Math.PI * 0.5;
            topRim.position.set(0, visH + 0.01, 0);

            const rL = new THREE.Mesh(unitPlaneGeo, floorRailMat);
            rL.scale.set(0.055, len, 1);
            rL.rotation.x = -Math.PI * 0.5;
            rL.position.set(-hw + 0.028, 0.04, 0);
            const rR = new THREE.Mesh(unitPlaneGeo, floorRailMat);
            rR.scale.set(0.055, len, 1);
            rR.rotation.x = -Math.PI * 0.5;
            rR.position.set(hw - 0.028, 0.04, 0);

            wg.add(core, sideA, sideB, topRim, rL, rR);
            group.add(wg);
            wallItems.push(wg);
          }

          if (h.type === 'rift_cleave') {
            crescentMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(1.85, 1.90, 2.02),
              transparent: true,
              opacity: 0.92,
              depthWrite: false,
              side: THREE.DoubleSide,
              toneMapped: false
            });
            ownedMaterials.push(crescentMat);
            crescentMesh = new THREE.Mesh(unitCrescentGeo, crescentMat);
            crescentMesh.scale.set(0.28, 1.05, 1.0);
            crescentMesh.rotation.y = Math.PI * 0.5;
            group.add(crescentMesh);
          }

          scene.add(group);
          vis = { type: h.type, group, wallItems, coreMat, edgeMat, crescentMesh, crescentMat, ownedMaterials };
        } else {
          // Ground fissure scar / stationary Cross-Cut Echo wind seam + pooled 3D bolts!
          const group = new THREE.Group();
          const scarCol = h.isWind ? new THREE.Color(1.75, 2.20, 2.65) : new THREE.Color(2.2, 1.85, 0.95);
          const scarMat = new THREE.MeshBasicMaterial({
            map: tex.fissureScorch,
            color: scarCol,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
          });
          const scar = new THREE.Mesh(unitPlaneGeo, scarMat);
          scar.rotation.x = -Math.PI * 0.5;
          scar.position.y = 0.032;
          group.add(scar);
          scene.add(group);

          const bolts = [];
          for (let b = 0; b < 4; b++) {
            const blt = acquireBolt(h.isWind ? 0.055 : 0.07);
            if (blt) bolts.push(blt);
          }
          vis = { type: h.type, group, scar, scarMat, bolts, scorchPlanted: false, ownedMaterials: [scarMat] };
        }
        hazardVisuals.set(h.swingId, vis);
      }

      if (h.type === 'shockwave_line') {
        vis.group.position.set(h.x, h.isVertical ? 1.15 : 0.28, h.z);
        vis.group.rotation.y = h.yaw;
        vis.mat.opacity = 0.84 * clamp(1 - (h.traveled / h.maxDist) * 0.58, 0.25, 1);
      } else if (h.type === 'force_tether') {
        const dx = h.tx - h.ox;
        const dz = h.tz - h.oz;
        const len = Math.max(0.5, Math.hypot(dx, dz));
        vis.beam.position.set((h.ox + h.tx) * 0.5, 1.35, (h.oz + h.tz) * 0.5);
        vis.beam.rotation.set(0, Math.atan2(dx, dz), 0);
        vis.beam.rotation.order = 'YXZ';
        vis.beam.rotation.x = Math.PI * 0.5;
        vis.beam.scale.set(1, len, 1);
        const shrink = clamp(1 - (h.timer / Math.max(0.05, h.duration)) * 0.75, 0.25, 1.0);
        vis.ring.position.set(h.tx, 0.08, h.tz);
        vis.ring.scale.set(1.65 * shrink, 1.65 * shrink, 1);
        vis.beamMat.opacity = h.flash ? 1.0 : (0.55 + Math.sin(h.timer * 32) * 0.22);
      } else if (h.type === 'aoe_ring_wall') {
        const hgt = h.hitMaxY || 6.0;
        const r = Math.max(0.4, h.currentRadius);
        const fade = clamp(1 - (r / h.maxRadius) * 0.45, 0.3, 1);
        vis.group.position.set(h.x, 0, h.z);
        vis.wall.position.y = hgt * 0.5;
        vis.wall.scale.set(r, hgt, r);
        vis.innerWall.position.y = hgt * 0.45;
        vis.innerWall.scale.set(Math.max(0.2, r - (h.bandThickness || 1.5) * 0.7), hgt * 0.9, Math.max(0.2, r - (h.bandThickness || 1.5) * 0.7));
        vis.rim.scale.set(r, r, 1);
        vis.wallMat.opacity = 0.62 * fade;
        vis.innerMat.opacity = 0.36 * fade;
        vis.rimMat.opacity = 0.92 * fade;
        for (let b = 0; b < vis.bolts.length; b++) {
          const ang = (b / Math.max(1, vis.bolts.length)) * Math.PI * 2 + r * 0.7;
          const bx = h.x + Math.cos(ang) * r;
          const bz = h.z + Math.sin(ang) * r;
          _vA.set(bx, 0.08, bz);
          _vB.set(bx, hgt * 0.95, bz);
          vis.bolts[b].updateBolt(_vA, _vB, 0.36, 2, fade);
        }
      } else if (h.type === 'aoe_pillar') {
        const hgt = h.hitMaxY || 7.0;
        const fade = clamp(1 - (h.timer / h.duration) * 0.8, 0.15, 1);
        vis.group.position.set(h.x, 0, h.z);
        vis.wall.position.y = hgt * 0.5;
        vis.wall.scale.set(h.outerRadius, hgt, h.outerRadius);
        const inR = Math.max(0.35, h.innerRadius);
        vis.innerWall.position.y = hgt * 0.5;
        vis.innerWall.scale.set(inR, hgt, inR);
        vis.rim.scale.set(h.outerRadius, h.outerRadius, 1);
        vis.wallMat.opacity = 0.72 * fade;
        vis.innerMat.opacity = 0.48 * fade;
        vis.rimMat.opacity = 0.95 * fade;
        for (let b = 0; b < vis.bolts.length; b++) {
          const ang = (b / Math.max(1, vis.bolts.length)) * Math.PI * 2 + h.timer * 4;
          const rad = (h.innerRadius + h.outerRadius) * 0.5;
          const bx = h.x + Math.cos(ang) * rad;
          const bz = h.z + Math.sin(ang) * rad;
          _vA.set(bx, 0.08, bz);
          _vB.set(bx, hgt, bz);
          vis.bolts[b].updateBolt(_vA, _vB, 0.40, 2, fade);
        }
      } else if (h.type === 'low_ripple') {
        const r = Math.max(0.5, h.currentRadius);
        const fade = clamp(1 - (r / h.maxRadius) * 0.6, 0.25, 1);
        vis.group.position.set(h.x, 0, h.z);
        vis.cyl.scale.set(r, 1, r);
        vis.ring.scale.set(r, r, 1);
        vis.mat.opacity = 0.82 * fade;
      } else if (h.type === 'rooftop_shockwave') {
        const r = Math.max(0.6, h.currentRadius);
        const fade = clamp(1 - (r / h.maxRadius) * 0.40, 0.42, 1);
        vis.group.position.set(h.x, 0, h.z);
        vis.cyl.scale.set(r, vis.hgt, r);
        vis.floorRing.scale.set(r, r, 1);
        vis.topCrest.scale.set(r, r, 1);
        vis.wallMat.opacity = 0.86 * fade;
        vis.topMat.opacity = 0.96 * fade;
      } else if (h.type === 'aura_burst_wave') {
        const frac = clamp(h.timer / Math.max(0.05, h.duration), 0, 1);
        const r = h.radius * (0.28 + 0.72 * Math.min(1, frac * 3.2));
        vis.group.position.set(h.x, 0, h.z);
        vis.dome.scale.set(r, vis.hgt, r);
        vis.baseRing.scale.set(r, r, 1);
        vis.domeMat.opacity = (1 - frac) * 0.92;
      } else if (h.type === 'laser_preview') {
        vis.group.position.set(h.originX, 0, h.originZ);
        vis.group.rotation.y = h.yaw;
        if (tex.laserChevron) tex.laserChevron.offset.x = (tex.laserChevron.offset.x - 0.045) % 1;
        if (h.flash) {
          vis.lineMat.color.setRGB(3.8, 2.9, 3.0);
          vis.lineMat.opacity = 1.0;
          vis.chevMat.color.setRGB(3.6, 1.8, 2.0);
        } else {
          vis.lineMat.color.setRGB(2.6, 0.42, 0.56);
          vis.lineMat.opacity = 0.72 + Math.sin(h.timer * 24) * 0.22;
          vis.chevMat.color.setRGB(2.4, 0.42, 0.58);
        }
      } else if (h.type === 'laser_beam') {
        vis.group.position.set(h.originX, 0, h.originZ);
        vis.group.rotation.y = h.yaw;
        const pulse = 0.94 + Math.sin(h.timer * 55) * 0.08;
        vis.jacketCyl.scale.set(vis.baseRad * pulse, vis.baseLen, vis.baseRad * pulse);
        if (Math.random() < 0.75 * gfxScale) {
          const distAlong = 2.5 + Math.random() * 11.5;
          spawnSparks(
            h.originX + h.dirX * distAlong,
            0.14,
            h.originZ + h.dirZ * distAlong,
            2, 0xff4632, 3.0, 9.5, 2.6
          );
        }
      } else if (h.type === 'rift_preview') {
        const prog = clamp(h.timer / Math.max(0.01, h.duration), 0.02, 1.0);
        const hLines = h.lines || [];
        for (let i = 0; i < hLines.length && i < vis.lines.length; i++) {
          const L = hLines[i];
          const item = vis.lines[i];
          item.group.position.set(L.cx, 0, L.cz);
          item.group.rotation.y = Math.atan2(L.dirX, L.dirZ);
          item.core.scale.x = item.fullW * prog;
        }
        if (h.flash) {
          vis.railMat.color.setRGB(2.45, 2.48, 2.55);
          vis.coreMat.color.setRGB(0.22, 0.24, 0.28);
          vis.coreMat.opacity = 0.94;
          vis.fillMat.opacity = 0.78;
        } else {
          vis.railMat.color.setRGB(1.08, 1.10, 1.15);
          vis.coreMat.color.setRGB(0.05, 0.05, 0.07);
          vis.coreMat.opacity = 0.65 + prog * 0.28;
          vis.fillMat.opacity = 0.54;
        }
      } else if (h.type === 'rift_wall' || h.type === 'rift_cleave') {
        const popScale = h.timer < 0.045 ? clamp(h.timer / 0.045, 0.25, 1) : 1;
        const hLines = h.lines || [];
        for (let i = 0; i < hLines.length && i < vis.wallItems.length; i++) {
          const L = hLines[i];
          const wg = vis.wallItems[i];
          wg.position.set(L.cx, 0, L.cz);
          wg.rotation.y = Math.atan2(L.dirX, L.dirZ);
          wg.scale.set(1, popScale, 1);
        }
        if (vis.crescentMesh && hLines[0]) {
          const L = hLines[0];
          const f = clamp(h.timer / Math.max(0.05, h.activeDuration), 0, 1);
          const distAlong = f * (h.length || 32.0);
          vis.crescentMesh.position.set(
            (h.originX || 0) + L.dirX * distAlong,
            0.55,
            (h.originZ || 0) + L.dirZ * distAlong
          );
          vis.crescentMesh.rotation.y = Math.atan2(L.dirX, L.dirZ) + Math.PI * 0.5;
          vis.crescentMat.opacity = 1.0 - f * 0.45;
        }
        if (hLines.length > 0 && Math.random() < 0.30 * gfxScale) {
          const L = hLines[Math.floor(Math.random() * hLines.length)];
          const along = (Math.random() - 0.5) * Math.min(20.0, L.length * 0.7);
          spawnSparks(
            L.cx + L.dirX * along,
            0.2 + Math.random() * 1.15,
            L.cz + L.dirZ * along,
            1, 0x262932, 1.0, 3.2, 1.9
          );
        }
      } else if (h.type === 'lightning_scar') {
        const dx = h.x2 - h.x1;
        const dz = h.z2 - h.z1;
        const len = Math.max(1.5, Math.hypot(dx, dz));
        vis.group.position.set((h.x1 + h.x2) * 0.5, 0, (h.z1 + h.z2) * 0.5);
        vis.group.rotation.y = Math.atan2(dx, dz);
        vis.scar.scale.set(h.width * 1.05, len, 1);
        vis.scar.rotation.z = Math.PI * 0.5;

        if (h.timer < h.delay) {
          const p = h.timer / h.delay;
          vis.scarMat.opacity = 0.45 + p * 0.55;
          _vA.set(h.x1, 0.14, h.z1);
          _vB.set(h.x2, 0.14, h.z2);
          if (vis.bolts[0]) vis.bolts[0].updateBolt(_vA, _vB, 0.20, 2, 0.78);
          for (let b = 1; b < vis.bolts.length; b++) vis.bolts[b].hide();
        } else {
          if (!vis.scorchPlanted) {
            vis.scorchPlanted = true;
            spawnFissureScorch(h.x1, h.z1, h.x2, h.z2, h.width);
            for (let k = 0; k < 4; k++) {
              const f = (k + 0.5) / 4;
              spawnSmoke(h.x1 + dx * f, h.z1 + dz * f, 2, 0.5, 1.2, 0x8e939a);
            }
          }
          const post = h.timer - h.delay;
          const active = post <= h.activeDuration;
          const fade = active ? 1.0 : clamp(1 - (post - h.activeDuration) / 0.18, 0, 1);
          vis.scarMat.opacity = 0.9 * fade;

          for (let b = 0; b < vis.bolts.length; b++) {
            const f = (b + 0.5) / Math.max(1, vis.bolts.length);
            const bx = h.x1 + dx * f;
            const bz = h.z1 + dz * f;
            _vA.set(bx, 0.06, bz);
            _vB.set(bx + (Math.random() - 0.5) * 0.4, 3.6 + Math.random() * 0.8, bz + (Math.random() - 0.5) * 0.4);
            vis.bolts[b].updateBolt(_vA, _vB, 0.34, 2, fade);
          }
        }
      }
    }

    for (const [id, vis] of hazardVisuals.entries()) {
      if (!live.has(id)) {
        disposeHazardVisual(vis);
        hazardVisuals.delete(id);
      }
    }
  }

  function updateCharacterLightning(kurodaRig, boss) {
    if (!boss || boss.id !== 'kuroda' || boss.state === 'dead') {
      kurodaBladeBolt.hide();
      kurodaSayaBolt.hide();
      return;
    }
    const showBlade = (boss.phase === 2 || boss.telegraphType === 'lightning') && !boss.swordSheathed;
    if (showBlade) {
      kurodaRig.bladeBase.getWorldPosition(_vA);
      kurodaRig.bladeTip.getWorldPosition(_vB);
      kurodaBladeBolt.updateBolt(_vA, _vB, 0.14, 1, 0.88);
    } else {
      kurodaBladeBolt.hide();
    }

    const showSaya = boss.swordSheathed && boss.telegraphType === 'lightning';
    if (showSaya) {
      kurodaRig.sayaStart.getWorldPosition(_vA);
      kurodaRig.sayaEnd.getWorldPosition(_vB);
      kurodaSayaBolt.updateBolt(_vA, _vB, 0.18, 2, 0.95);
    } else {
      kurodaSayaBolt.hide();
    }
  }

  function update(dt, time, camera) {
    // Wind gust decay
    windGust.multiplyScalar(Math.pow(0.10, dt));

    // Update real veined maple leaves / ash flakes OR neon cyber-rain streaks!
    if (ambientTheme === 'rain') {
      const activeRain = rainInst.count;
      for (let i = 0; i < activeRain; i++) {
        const rd = rainDrops[i];
        rd.x += rd.vx * dt;
        rd.y += rd.vy * dt;
        rd.z += rd.vz * dt;
        if (rd.y < 0.05) {
          const a = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * 16.5;
          rd.x = Math.sin(a) * rad;
          rd.y = 11.5 + Math.random() * 4.0;
          rd.z = Math.cos(a) * rad;
        }
        dummy.position.set(rd.x, rd.y, rd.z);
        dummy.rotation.set(0.05, 0, -0.09);
        dummy.scale.set(1, rd.scaleY, 1);
        dummy.updateMatrix();
        rainInst.setMatrixAt(i, dummy.matrix);
      }
      rainInst.instanceMatrix.needsUpdate = true;
    } else if (ambientTheme === 'sun_motes') {
      // Gently rising golden sunlit dust/ember motes across The Sun's Realm!
      const activeMotes = leafInst.count;
      for (let i = 0; i < activeMotes; i++) {
        const lf = leaves[i];
        lf.bankPhase += lf.bankFreq * 0.8 * dt;
        lf.x += (Math.sin(lf.bankPhase) * 0.42 + windGust.x * 0.35) * dt;
        lf.y += (0.55 + Math.abs(lf.vy) * 0.35) * dt;
        lf.z += (Math.cos(lf.bankPhase * 0.9) * 0.42 + windGust.y * 0.35) * dt;
        if (lf.y > 8.6 || lf.x * lf.x + lf.z * lf.z > 250) {
          const a = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * 14.0;
          lf.x = Math.sin(a) * rad;
          lf.y = 0.12 + Math.random() * 1.4;
          lf.z = Math.cos(a) * rad;
        }
        dummy.position.set(lf.x, lf.y, lf.z);
        if (camera) dummy.quaternion.copy(camera.quaternion);
        const ms = lf.scale * 0.58 * (0.8 + Math.sin(lf.bankPhase * 2) * 0.25);
        dummy.scale.set(ms, ms, 1);
        dummy.updateMatrix();
        leafInst.setMatrixAt(i, dummy.matrix);
      }
      leafInst.instanceMatrix.needsUpdate = true;
    } else {
      const stormBoost = emberIntensity * -1.35;
      const activeLeaves = leafInst.count;
      for (let i = 0; i < activeLeaves; i++) {
        const lf = leaves[i];
        lf.bankPhase += lf.bankFreq * dt;
        const sway = Math.sin(lf.bankPhase) * 0.72;
        lf.x += (lf.vx + sway + windGust.x * 0.55 + stormBoost) * dt;
        lf.y += (lf.vy + Math.cos(lf.bankPhase * 1.4) * 0.14) * dt;
        lf.z += (lf.vz + Math.cos(lf.bankPhase * 0.8) * 0.48 + windGust.y * 0.55) * dt;
        lf.rotY += lf.spinY * dt;

        if (lf.y < 0.06 || lf.x * lf.x + lf.z * lf.z > 245) {
          const a = Math.random() * Math.PI * 2;
          const rad = 1.6 + Math.random() * 12.6;
          lf.x = Math.sin(a) * rad;
          lf.y = 5.6 + Math.random() * 3.8;
          lf.z = Math.cos(a) * rad;
        }

        dummy.position.set(lf.x, lf.y, lf.z);
        dummy.rotation.set(
          Math.sin(lf.bankPhase) * 0.85,
          lf.rotY,
          Math.cos(lf.bankPhase * 0.9) * 0.75
        );
        dummy.scale.set(lf.scale, lf.scale, 1);
        dummy.updateMatrix();
        leafInst.setMatrixAt(i, dummy.matrix);
      }
      leafInst.instanceMatrix.needsUpdate = true;
    }

    // Update Cyber Dash Holographic Cyan Silhouette Afterimages
    for (const af of afterimagePool) {
      if (!af.active) continue;
      af.life += dt;
      if (af.life >= af.maxLife) {
        af.active = false;
        af.group.visible = false;
        continue;
      }
      const f = af.life / af.maxLife;
      af.mat.opacity = 0.62 * (1 - f) * (1 - f);
      af.group.scale.setScalar((af.baseScale || 1.0) * (1.0 + f * 0.06));
    }

    // Update Phase 2 rising crimson/gold ash embers
    emberIntensity += (emberTarget - emberIntensity) * Math.min(1, dt * 1.5);
    if (emberIntensity > 0.02) {
      emberInst.visible = true;
      emberMat.opacity = emberIntensity * 0.85;
      const activeEmbers = emberInst.count;
      for (let i = 0; i < activeEmbers; i++) {
        const e = embers[i];
        e.phase += 2.6 * dt;
        e.y += e.vy * dt;
        e.x += (Math.sin(e.phase) * 0.45 + windGust.x * 0.35) * dt;
        e.z += (Math.cos(e.phase * 0.8) * 0.45 + windGust.y * 0.35) * dt;
        if (e.y > 6.4) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * 11.5;
          e.x = Math.sin(a) * r;
          e.y = 0.08;
          e.z = Math.cos(a) * r;
        }
        dummy.position.set(e.x, e.y, e.z);
        if (camera) dummy.quaternion.copy(camera.quaternion);
        const s = e.scale * (0.75 + Math.sin(e.phase * 2) * 0.25);
        dummy.scale.set(s, s, 1);
        dummy.updateMatrix();
        emberInst.setMatrixAt(i, dummy.matrix);
      }
      emberInst.instanceMatrix.needsUpdate = true;
    } else {
      emberInst.visible = false;
    }

    // Update velocity-stretched floor-bouncing HDR sparks
    let anySpark = false;
    for (let i = 0; i < maxSparks; i++) {
      const s = sparks[i];
      if (!s.active) continue;
      anySpark = true;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        sparkInst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      s.vy -= 19.5 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      // Floor bounce off stone flagstones!
      if (s.y < 0.025) {
        s.y = 0.025;
        s.vy = Math.abs(s.vy) * 0.42;
        s.vx *= 0.68;
        s.vz *= 0.68;
      }
      const frac = s.life / s.maxLife;
      const spd = Math.hypot(s.vx, s.vy, s.vz);
      const sc = s.scale * (1 - frac * 0.72);
      dummy.position.set(s.x, s.y, s.z);
      if (spd > 1e-4) {
        dummy.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      }
      dummy.scale.set(sc, sc, sc * clamp(spd * 0.16, 0.5, 2.2));
      dummy.updateMatrix();
      sparkInst.setMatrixAt(i, dummy.matrix);
    }
    if (anySpark) sparkInst.instanceMatrix.needsUpdate = true;

    // Update billowing smoke/dust sprite puffs
    for (const sm of smokePool) {
      if (!sm.active) continue;
      sm.life += dt;
      if (sm.life >= sm.maxLife) {
        sm.active = false;
        sm.sprite.visible = false;
        continue;
      }
      sm.vx *= Math.pow(0.08, dt);
      sm.vz *= Math.pow(0.08, dt);
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.z += sm.vz * dt;
      const f = sm.life / sm.maxLife;
      const sc = sm.s0 + (sm.s1 - sm.s0) * (1 - Math.pow(1 - f, 2));
      sm.sprite.position.set(sm.x, sm.y, sm.z);
      sm.sprite.scale.set(sc, sc * 0.85, 1);
      sm.mat.opacity = sm.baseAlpha * Math.sin(Math.min(1, f * 3.5) * Math.PI * 0.5) * (1 - f);
      sm.mat.rotation += dt * 0.6;
    }

    // Update expanding glint/shockwave rings
    for (const r of ringPool) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const f = r.life / r.maxLife;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - f, 2));
      r.mesh.scale.set(rad, rad, 1);
      r.mat.opacity = (1 - f) * 0.95;
    }

    // Update tumbling obsidian Crow Feather bursts
    let anyFeather = false;
    for (let i = 0; i < MAX_FEATHERS; i++) {
      const f = feathers[i];
      if (!f.active) continue;
      anyFeather = true;
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        featherInst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      f.vx *= Math.pow(0.18, dt);
      f.vz *= Math.pow(0.18, dt);
      f.vy -= 4.2 * dt;
      f.x += (f.vx + Math.sin(f.life * 8 + i) * 0.55) * dt;
      f.y = Math.max(0.06, f.y + f.vy * dt);
      f.z += (f.vz + Math.cos(f.life * 7 + i) * 0.55) * dt;
      f.rx += f.spin * 0.6 * dt;
      f.ry += f.spin * dt;
      const frac = f.life / f.maxLife;
      const sc = f.scale * (1 - Math.max(0, frac - 0.55) / 0.45);
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(f.rx, f.ry, f.rz);
      dummy.scale.set(sc, sc, 1);
      dummy.updateMatrix();
      featherInst.setMatrixAt(i, dummy.matrix);
    }
    if (anyFeather) featherInst.instanceMatrix.needsUpdate = true;

    // Update fading ground crack & charred fissure scorch decals
    for (const d of decalPool) {
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
      } else if (d.life > d.maxLife - 1.5) {
        d.mat.opacity = 0.9 * ((d.maxLife - d.life) / 1.5);
      }
    }
  }

  return {
    roninRibbon,
    vanguardOffRibbon,
    kurodaRibbon,
    bossOffRibbon,
    leafInst,
    getActiveLeafCount() { return ambientTheme === 'rain' ? rainInst.count : leafInst.count; },
    getWind() { return windGust; },
    setGfxPreset(preset) {
      currentPreset = preset;
      gfxScale = preset.vfxScale;
      if (ambientTheme === 'rain') {
        rainInst.count = Math.min(maxRain, preset.rainDrops || 160);
      } else {
        leafInst.count = Math.min(
          maxLeaves,
          ambientTheme === 'ash' ? (preset.ashFlakes || 120)
            : (ambientTheme === 'sun_motes' ? (preset.sunMotes || 130) : preset.leaves)
        );
      }
      emberInst.count = Math.min(maxEmbers, preset.embers);
    },
    setAmbientTheme,
    spawnDashAfterimage,
    syncShurikens,
    spawnExhaleMist,
    setPhase2Embers(active) { emberTarget = active ? 1 : 0; },
    triggerWindGust(dx, dz, strength = 6.5) {
      windGust.x = clamp(windGust.x + dx * strength, -11, 11);
      windGust.y = clamp(windGust.y + dz * strength, -11, 11);
    },
    spawnSparks,
    spawnInwardSparks,
    spawnGuardBreakBurst,
    spawnSmoke,
    spawnRing,
    spawnCrackDecal,
    spawnFissureScorch,
    syncAoeTelegraph,
    syncDashCorridor,
    syncSweepPreview,
    syncOrbitalCircles,
    syncSolarFlare,
    syncSunSwords,
    syncSunFireLine,
    syncCinderPillars,
    syncCrowChain,
    syncThrownBlade,
    syncStasisCage,
    syncThreeSuns,
    syncFeatherTornadoes,
    syncPlayerLines,
    syncHitboxDebug,
    syncPlayerLightArrows,
    spawnFeathers,
    syncBossHazards,
    updateCharacterLightning,
    update,
    getStats() {
      let activeBolts = 0;
      for (let i = 0; i < boltPool.length; i++) if (boltPool[i].inUse) activeBolts++;
      return {
        activeHazards: hazardVisuals.size,
        activeShurikens: shurikenVisuals.size,
        activeBolts
      };
    },
    clear() {
      sigilGroup.visible = false;
      dashCorridorGroup.visible = false;
      sweepPreviewGroup.visible = false;
      orbitalPoolGroup.visible = false;
      solarFlareGroup.visible = false;
      sunFireLineGroup.visible = false;
      cinderPoolGroup.visible = false;
      crowChainGroup.visible = false;
      thrownBladeGroup.visible = false;
      stasisCageGroup.visible = false;
      threeSunsGroup.visible = false;
      tornadoGroup.visible = false;
      playerLinesGroup.visible = false;
      debugHitboxGroup.visible = false;
      lightArrowsGroup.visible = false;
      for (const s of sunSwordSlots) s.group.visible = false;
      for (let i = 0; i < MAX_FEATHERS; i++) {
        feathers[i].active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        featherInst.setMatrixAt(i, dummy.matrix);
      }
      featherInst.instanceMatrix.needsUpdate = true;
      roninRibbon.clear();
      vanguardOffRibbon.clear();
      kurodaRibbon.clear();
      bossOffRibbon.clear();
      kurodaBladeBolt.hide();
      kurodaSayaBolt.hide();
      emberTarget = 0;
      emberIntensity = 0;
      emberInst.visible = false;
      for (let i = 0; i < maxSparks; i++) {
        sparks[i].active = false;
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        sparkInst.setMatrixAt(i, dummy.matrix);
      }
      sparkInst.instanceMatrix.needsUpdate = true;
      for (const sm of smokePool) { sm.active = false; sm.sprite.visible = false; }
      for (const r of ringPool) { r.active = false; r.mesh.visible = false; }
      for (const d of decalPool) { d.active = false; d.mesh.visible = false; }
      for (const af of afterimagePool) { af.active = false; af.group.visible = false; }
      for (const [, vis] of shurikenVisuals.entries()) scene.remove(vis.group);
      shurikenVisuals.clear();
      for (const [, vis] of hazardVisuals.entries()) {
        disposeHazardVisual(vis);
      }
      hazardVisuals.clear();
    }
  };
}
