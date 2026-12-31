/* ==========================================================================
   Soul Rush 3D — Dark Souls II Late-Afternoon Ash-Mist Buddhist Courtyard
   - Simple, readable panoramic Buddhist pagoda/temple silhouette
   - Cool slate-blue fog (#9AA4AE) + warm low amber directional sun casting
     2048×2048 (HIGH) / 1024×1024 (LOW) non-deprecated PCFShadowMap shadows
   - Wet-edged Sobel normal-mapped flagstones, 3 drifting ground-mist planes,
     2 subtle diagonal volumetric sun-shaft cones, flickering lantern light &
     HDR lantern flame cores, torii-free entrance gate, and 14 red maple trees.
   ========================================================================== */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { getTextures } from './textures.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeTaperedBranchGeo(points, rStart, rEnd, tubularSegs = 8, radialSegs = 6) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const stride = radialSegs + 1;
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / stride);
    const frac = Math.min(1, ring / tubularSegs);
    const scale = 1 - frac * (1 - rEnd / rStart);
    const center = curve.getPoint(frac);
    v.fromBufferAttribute(pos, i).sub(center).multiplyScalar(scale).add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Shared static geometries for stone lanterns (6 lanterns -> 10 shared buffers instead of 60!)
let _lanternGeos = null;
function getLanternGeos() {
  if (_lanternGeos) return _lanternGeos;
  _lanternGeos = {
    base1: new THREE.CylinderGeometry(0.46, 0.54, 0.22, 6),
    base2: new THREE.CylinderGeometry(0.32, 0.42, 0.16, 6),
    shaft: new THREE.CylinderGeometry(0.16, 0.20, 1.05, 8),
    mid: new THREE.CylinderGeometry(0.42, 0.24, 0.18, 6),
    paper: new THREE.CylinderGeometry(0.22, 0.22, 0.38, 6),
    post: new THREE.BoxGeometry(0.055, 0.46, 0.055),
    capLower: new THREE.CylinderGeometry(0.26, 0.62, 0.22, 6),
    capTop: new THREE.ConeGeometry(0.28, 0.22, 6),
    jewel: new THREE.SphereGeometry(0.085, 8, 8)
  };
  return _lanternGeos;
}

// Detailed carved stone lantern (tōrō) with HDR flickering warm flame core
function createStoneLantern(matStone, matStoneDark, matFlame, glowTex) {
  const g = new THREE.Group();
  const lg = getLanternGeos();

  const base1 = new THREE.Mesh(lg.base1, matStoneDark);
  base1.position.y = 0.11;
  base1.castShadow = true;
  base1.receiveShadow = true;
  g.add(base1);

  const base2 = new THREE.Mesh(lg.base2, matStone);
  base2.position.y = 0.30;
  g.add(base2);

  const shaft = new THREE.Mesh(lg.shaft, matStone);
  shaft.position.y = 0.90;
  shaft.castShadow = true;
  g.add(shaft);

  const mid = new THREE.Mesh(lg.mid, matStoneDark);
  mid.position.y = 1.50;
  g.add(mid);

  // Warm HDR glowing firebox paper core (exceeds bloom threshold 0.88 cleanly!)
  const paper = new THREE.Mesh(lg.paper, matFlame);
  paper.position.y = 1.80;
  g.add(paper);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const post = new THREE.Mesh(lg.post, matStoneDark);
    post.position.set(Math.sin(a) * 0.27, 1.80, Math.cos(a) * 0.27);
    g.add(post);
  }

  const capLower = new THREE.Mesh(lg.capLower, matStoneDark);
  capLower.position.y = 2.13;
  capLower.castShadow = true;
  g.add(capLower);

  const capTop = new THREE.Mesh(lg.capTop, matStone);
  capTop.position.y = 2.34;
  g.add(capTop);

  const jewel = new THREE.Mesh(lg.jewel, matStone);
  jewel.position.y = 2.48;
  g.add(jewel);

  // Soft additive warm flame halo sprite
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color(1.9, 1.25, 0.55),
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.y = 1.80;
  glow.scale.set(1.55, 1.55, 1);
  g.add(glow);

  return { group: g, glowMat };
}

// Ornate torii-free Buddhist temple entrance gate (Sanmon) & weathered stone steps at -Z
function createTempleEntranceGate(matWood, matWoodDark, matRoof, matStone, matStoneDark) {
  const g = new THREE.Group();
  g.position.set(0, 0, -12.75);

  for (let s = 0; s < 4; s++) {
    const w = 6.2 - s * 0.35;
    const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.20, 0.68), s % 2 === 0 ? matStone : matStoneDark);
    step.position.set(0, 0.10 + s * 0.18, 0.9 - s * 0.62);
    step.receiveShadow = true;
    step.castShadow = true;
    g.add(step);
  }

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.85, 2.55), matStoneDark);
    cheek.position.set(side * 3.1, 0.42, 0.0);
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    g.add(cheek);
  }

  for (const cx of [-2.45, -1.65, 1.65, 2.45]) {
    const isInner = Math.abs(cx) < 2.0;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.32, 8), matStoneDark);
    plinth.position.set(cx, 0.16, -0.35);
    g.add(plinth);

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(isInner ? 0.18 : 0.14, isInner ? 0.21 : 0.16, isInner ? 4.3 : 3.9, 10),
      matWood
    );
    col.position.set(cx, isInner ? 2.30 : 2.10, -0.35);
    col.castShadow = true;
    g.add(col);
  }

  const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.34, 0.56), matWoodDark);
  mainBeam.position.set(0, 4.18, -0.35);
  mainBeam.castShadow = true;
  g.add(mainBeam);

  const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.24, 0.72), matWood);
  upperBeam.position.set(0, 4.54, -0.35);
  g.add(upperBeam);

  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.96, 0.10), matWoodDark);
  plaque.position.set(0, 3.65, -0.04);
  g.add(plaque);

  const roofLower = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.28, 2.55), matRoof);
  roofLower.position.set(0, 4.82, -0.35);
  roofLower.castShadow = true;
  g.add(roofLower);

  const slopeFront = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 1.55), matRoof);
  slopeFront.position.set(0, 5.26, 0.22);
  slopeFront.rotation.x = 0.48;
  g.add(slopeFront);

  const slopeBack = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 1.55), matRoof);
  slopeBack.position.set(0, 5.26, -0.92);
  slopeBack.rotation.x = -0.48;
  g.add(slopeBack);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.28, 0.34), matRoof);
  ridge.position.set(0, 5.66, -0.35);
  g.add(ridge);

  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.30), matRoof);
    finial.position.set(side * 3.25, 5.88, -0.35);
    finial.rotation.z = side * -0.22;
    g.add(finial);
  }
  return g;
}

export function createArena(scene) {
  const tex = getTextures();
  const rng = createRng(108452);

  // --- Theme Groups for Instant Zero-Stutter Switching (Temple / Gothic / Cyberpunk Rooftop / Sun's Realm) ---
  const templeGroup = new THREE.Group();
  scene.add(templeGroup);
  const sanctuaryGroup = new THREE.Group();
  sanctuaryGroup.visible = false;
  scene.add(sanctuaryGroup);
  const rooftopGroup = new THREE.Group();
  rooftopGroup.visible = false;
  scene.add(rooftopGroup);
  const sunRealmGroup = new THREE.Group();
  sunRealmGroup.visible = false;
  scene.add(sunRealmGroup);
  let currentTheme = 'temple';

  // --- Dark Souls II Overcast Late-Afternoon Ash-Mist Fog (#9AA4AE) ---
  scene.background = new THREE.Color(CONFIG.ARENA.fogColor);
  scene.fog = new THREE.FogExp2(CONFIG.ARENA.fogColor, CONFIG.ARENA.fogDensity);

  // --- DS2 Lighting: Hemisphere (#8EA0B5 / #4A3932) + Warm Low Amber Sun + Cool Rim + Lantern PointLight ---
  const hemiLight = new THREE.HemisphereLight(0x8ea0b5, 0x4a3932, 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffd7a4, 2.35);
  sunLight.position.set(13.5, 13.0, 8.5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(CONFIG.GFX_PRESETS.HIGH.shadowMapSize, CONFIG.GFX_PRESETS.HIGH.shadowMapSize);
  sunLight.shadow.camera.left = -14;
  sunLight.shadow.camera.right = 14;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.camera.near = 3;
  sunLight.shadow.camera.far = 38;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.4;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x9ab4d4, 0.72);
  rimLight.position.set(-10, 7.5, -13);
  rimLight.castShadow = false;
  scene.add(rimLight);

  // Secondary non-shadowed magenta rim light used on Arena #3 (Neon Skyline Rooftop)
  const rimLight2 = new THREE.DirectionalLight(0xff2e78, 0.0);
  rimLight2.position.set(13, 6.0, -10);
  rimLight2.castShadow = false;
  scene.add(rimLight2);

  // Subtle warm flickering lantern point light bathing the temple gate stone steps
  const gateLanternLight = new THREE.PointLight(0xffaa4c, 3.2, 11.5, 2.0);
  gateLanternLight.position.set(0, 2.1, -11.4);
  gateLanternLight.castShadow = false;
  scene.add(gateLanternLight);

  // --- Materials (Sobel Normal Maps & Roughness Maps) ---
  const matStone = new THREE.MeshStandardMaterial({
    map: tex.stoneProp.map,
    normalMap: tex.stoneProp.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86,
    metalness: 0.05
  });
  const matStoneDark = new THREE.MeshStandardMaterial({
    color: 0x454b52,
    normalMap: tex.stoneProp.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.88,
    metalness: 0.06
  });
  const matWood = new THREE.MeshStandardMaterial({
    map: tex.templeWood.map,
    normalMap: tex.templeWood.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
    metalness: 0.04
  });
  const matWoodDark = new THREE.MeshStandardMaterial({
    color: 0x291f1d,
    roughness: 0.86,
    metalness: 0.05
  });
  const matRoof = new THREE.MeshStandardMaterial({
    color: 0x2d333b,
    roughness: 0.68,
    metalness: 0.18
  });
  const matBark = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    normalMap: tex.bark.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.92,
    metalness: 0.02
  });
  // HDR amber lantern flame core (> 1.0 brightness so selective UnrealBloomPass gives gentle glow!)
  const matLanternFlame = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.45, 0.58),
    toneMapped: false
  });

  // --- 1. Wet-Edged Carved Flagstone Courtyard (r = 11.5 m) ---
  const matFloor = new THREE.MeshStandardMaterial({
    map: tex.courtyard.map,
    normalMap: tex.courtyard.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.courtyard.roughnessMap,
    roughness: 0.84,
    metalness: 0.08
  });
  const floorDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(CONFIG.ARENA.radius, CONFIG.ARENA.radius + 0.35, 0.36, 56),
    matFloor
  );
  floorDisk.position.y = -0.18;
  floorDisk.receiveShadow = true;
  templeGroup.add(floorDisk);

  const outerGround = new THREE.Mesh(
    new THREE.RingGeometry(CONFIG.ARENA.radius - 0.1, CONFIG.ARENA.panoramaRadius + 2, 48),
    new THREE.MeshStandardMaterial({ color: 0x50565c, roughness: 0.94, metalness: 0.02 })
  );
  outerGround.rotation.x = -Math.PI * 0.5;
  outerGround.position.y = -0.12;
  outerGround.receiveShadow = true;
  templeGroup.add(outerGround);

  const curb = new THREE.Mesh(new THREE.TorusGeometry(CONFIG.ARENA.balustradeRadius, 0.24, 8, 56), matStoneDark);
  curb.rotation.x = Math.PI * 0.5;
  curb.position.y = 0.08;
  curb.receiveShadow = true;
  templeGroup.add(curb);

  // --- 2. Clean Simple Compressed Painted Panorama Dome (r = 30 m, h = 24 m) ---
  const panorama = new THREE.Mesh(
    new THREE.CylinderGeometry(CONFIG.ARENA.panoramaRadius, CONFIG.ARENA.panoramaRadius, CONFIG.ARENA.panoramaHeight, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: tex.panorama, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  panorama.position.y = 7.6;
  templeGroup.add(panorama);

  const skyCap = new THREE.Mesh(
    new THREE.CircleGeometry(CONFIG.ARENA.panoramaRadius + 1, 32),
    new THREE.MeshBasicMaterial({ color: 0x788492, fog: false, depthWrite: false })
  );
  skyCap.rotation.x = Math.PI * 0.5;
  skyCap.position.y = 19.4;
  templeGroup.add(skyCap);

  // --- 3. 3 Slow-Drifting Low Ground-Mist Planes + 2 Subtle Volumetric Sun-Shaft Cones ---
  const fogRings = [];
  const fogDefs = [
    { y: 0.65, r: 21, opacity: 0.24, speed: 0.028 },
    { y: 1.55, r: 23, opacity: 0.22, speed: -0.020 },
    { y: 2.65, r: 25, opacity: 0.16, speed: 0.014 }
  ];
  for (const fd of fogDefs) {
    const fMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(fd.r * 2, fd.r * 2),
      new THREE.MeshBasicMaterial({
        map: tex.fogRing,
        transparent: true,
        opacity: fd.opacity,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    fMesh.rotation.x = -Math.PI * 0.5;
    fMesh.position.y = fd.y;
    scene.add(fMesh);
    fogRings.push({ mesh: fMesh, speed: fd.speed });
  }

  // 2 subtle diagonal late-afternoon volumetric sun-shaft cones slanting past the maples
  const shaftMat = new THREE.MeshBasicMaterial({
    map: tex.sunShaft,
    color: 0xffd79e,
    transparent: true,
    opacity: 0.075,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const sunShafts = [];
  const shaftDefs = [
    { x: 6.2, y: 5.5, z: -4.2, sx: 4.8, sy: 14.5, rz: 0.52, ry: -0.35 },
    { x: 9.2, y: 5.8, z: 2.2,  sx: 4.2, sy: 14.0, rz: 0.50, ry: -0.55 }
  ];
  for (const sd of shaftDefs) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sd.sx, sd.sy), shaftMat);
    mesh.position.set(sd.x, sd.y, sd.z);
    mesh.rotation.set(0, sd.ry, sd.rz);
    templeGroup.add(mesh);
    sunShafts.push(mesh);
  }

  // --- 4. Instanced Low Wooden Buddhist Balustrade ---
  const postAngles = [];
  for (let i = 0; i < 32; i++) {
    const ang = (i / 32) * Math.PI * 2;
    const distFromGate = Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI)));
    if (distFromGate < 0.25) continue;
    postAngles.push(ang);
  }

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.96, 0.18), matWood, postAngles.length);
  const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.08, 0.24), matWoodDark, postAngles.length);
  postInst.castShadow = true;
  postInst.receiveShadow = true;

  const railSegments = [];
  for (let i = 0; i < postAngles.length; i++) {
    const a = postAngles[i];
    const px = Math.sin(a) * CONFIG.ARENA.balustradeRadius;
    const pz = Math.cos(a) * CONFIG.ARENA.balustradeRadius;
    dummy.position.set(px, 0.48, pz);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 0.99, pz);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);

    const nextA = postAngles[(i + 1) % postAngles.length];
    const diff = Math.abs(Math.atan2(Math.sin(nextA - a), Math.cos(nextA - a)));
    if (diff < 0.35) {
      const nx = Math.sin(nextA) * CONFIG.ARENA.balustradeRadius;
      const nz = Math.cos(nextA) * CONFIG.ARENA.balustradeRadius;
      railSegments.push({
        mx: (px + nx) * 0.5,
        mz: (pz + nz) * 0.5,
        len: Math.hypot(nx - px, nz - pz),
        rotY: Math.atan2(nx - px, nz - pz)
      });
    }
  }
  postInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  templeGroup.add(postInst, capInst);

  const topRailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.11, 1.0), matWoodDark, railSegments.length);
  const midRailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 1.0), matWood, railSegments.length);
  for (let i = 0; i < railSegments.length; i++) {
    const seg = railSegments[i];
    dummy.rotation.set(0, seg.rotY, 0);
    dummy.scale.set(1, 1, seg.len);
    dummy.position.set(seg.mx, 0.86, seg.mz);
    dummy.updateMatrix();
    topRailInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(seg.mx, 0.48, seg.mz);
    dummy.updateMatrix();
    midRailInst.setMatrixAt(i, dummy.matrix);
  }
  topRailInst.instanceMatrix.needsUpdate = true;
  midRailInst.instanceMatrix.needsUpdate = true;
  templeGroup.add(topRailInst, midRailInst);

  // --- 5. Ornate Buddhist Temple Entrance Gate & 6 Flickering Stone Lanterns ---
  templeGroup.add(createTempleEntranceGate(matWood, matWoodDark, matRoof, matStone, matStoneDark));

  const lanternAngles = [Math.PI - 0.34, Math.PI + 0.34, Math.PI * 0.52, -Math.PI * 0.52, 0.48, -0.48];
  const lanterns = [];
  for (let i = 0; i < lanternAngles.length; i++) {
    const a = lanternAngles[i];
    const l = createStoneLantern(matStone, matStoneDark, matLanternFlame, tex.softGlow);
    l.group.position.set(Math.sin(a) * 12.15, 0, Math.cos(a) * 12.15);
    l.group.rotation.y = a + Math.PI;
    templeGroup.add(l.group);
    lanterns.push({ glowMat: l.glowMat, phase: i * 1.43 });
  }

  // --- 6. 14 Stylized Japanese Maple Trees + Instanced Swaying Leaf-Cluster Cards ---
  const foliageCards = [];
  const mapleColors = [
    new THREE.Color('#7c1820'),
    new THREE.Color('#bc2f25'),
    new THREE.Color('#cb5f23'),
    new THREE.Color('#d29236')
  ];

  for (let i = 0; i < 14; i++) {
    const baseAng = (i / 14) * Math.PI * 2 + 0.22;
    const distFromGate = Math.abs(Math.atan2(Math.sin(baseAng - Math.PI), Math.cos(baseAng - Math.PI)));
    if (distFromGate < 0.24) continue;

    const r = 13.0 + rng() * 2.5;
    const tx = Math.sin(baseAng) * r;
    const tz = Math.cos(baseAng) * r;
    const scale = 0.88 + rng() * 0.42;

    const treeGroup = new THREE.Group();
    treeGroup.position.set(tx, -0.08, tz);
    treeGroup.rotation.y = Math.atan2(-tx, -tz) + (rng() - 0.5) * 0.55;

    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3((rng() - 0.5) * 0.35, 1.5 * scale, 0.25 * scale),
      new THREE.Vector3((rng() - 0.5) * 0.45, 3.0 * scale, 0.65 * scale),
      new THREE.Vector3((rng() - 0.5) * 0.35, 4.3 * scale, 0.95 * scale)
    ];
    const trunk = new THREE.Mesh(makeTaperedBranchGeo(trunkPts, 0.32 * scale, 0.11 * scale, 9, 7), matBark);
    trunk.castShadow = true;
    treeGroup.add(trunk);

    const boughTips = [];
    for (let b = 0; b < 4; b++) {
      const bAng = (b / 4) * Math.PI * 2 + rng() * 0.7;
      const startY = (2.1 + b * 0.48) * scale;
      const len = (2.1 + rng() * 1.1) * scale;
      const tipX = Math.sin(bAng) * len * 0.85;
      const tipZ = 0.75 * scale + Math.cos(bAng) * len * 0.85;
      const tipY = startY + (0.75 + rng() * 0.95) * scale;
      const bMesh = new THREE.Mesh(
        makeTaperedBranchGeo([
          new THREE.Vector3(0, startY, 0.45 * scale),
          new THREE.Vector3(tipX * 0.52, startY + 0.55 * scale, (0.45 * scale + tipZ) * 0.52),
          new THREE.Vector3(tipX, tipY, tipZ)
        ], 0.12 * scale, 0.035 * scale, 6, 5),
        matBark
      );
      treeGroup.add(bMesh);
      boughTips.push(new THREE.Vector3(tipX, tipY, tipZ));
    }
    boughTips.push(new THREE.Vector3(0, 4.45 * scale, 0.95 * scale));
    templeGroup.add(treeGroup);
    treeGroup.updateMatrixWorld(true);

    for (const tip of boughTips) {
      const worldTip = tip.clone().applyMatrix4(treeGroup.matrixWorld);
      for (let c = 0; c < 4; c++) {
        const off = new THREE.Vector3((rng() - 0.5) * 1.65, (rng() - 0.4) * 1.05, (rng() - 0.5) * 1.65);
        const colRoll = rng();
        const col = colRoll < 0.32 ? mapleColors[0] : (colRoll < 0.70 ? mapleColors[1] : (colRoll < 0.90 ? mapleColors[2] : mapleColors[3]));
        foliageCards.push({
          basePos: worldTip.clone().add(off),
          rotY: rng() * Math.PI,
          rotX: (rng() - 0.5) * 0.65,
          rotZ: (rng() - 0.5) * 0.5,
          scale: (1.95 + rng() * 1.1) * scale,
          phase: rng() * Math.PI * 2,
          color: col
        });
      }
    }
  }

  const canopyMat = new THREE.MeshStandardMaterial({
    map: tex.mapleCluster,
    alphaTest: 0.42,
    roughness: 0.86,
    metalness: 0.0,
    side: THREE.DoubleSide
  });
  const canopyInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), canopyMat, foliageCards.length);
  for (let i = 0; i < foliageCards.length; i++) canopyInst.setColorAt(i, foliageCards[i].color);
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  templeGroup.add(canopyInst);

  /* ========================================================================
     Arena #2: Gothic Church & Tall Dark Forest (r = 14.0 m Forecourt)
     - Weathered cathedral slate & damp cobblestone flagstones w/ nave inlay
     - Broken pointed wrought-iron Gothic fencing + 8 flickering Gothic lanterns
     - Articulated 3D Gothic Cathedral (twin bell spires, recessed triple lancet
       portal & heavy oak double doors, flying buttresses, glowing stained-glass
       rose window, arched side windows) at z = -17.5..-22 m
     - Towering 14 m - 25 m dark conifer/cypress & gnarled ancient oak forest
       encircling r = 15 - 27 m + stormy moonlit night panorama!
     ======================================================================== */
  const sTheme = CONFIG.ARENA_THEMES.sanctuary;
  const matSlateFloor = new THREE.MeshStandardMaterial({
    map: tex.sanctuaryFloor.map,
    normalMap: tex.sanctuaryFloor.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.sanctuaryFloor.roughnessMap,
    roughness: 0.78,
    metalness: 0.10
  });
  const sFloorDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(sTheme.radius, sTheme.radius + 0.45, 0.36, 64),
    matSlateFloor
  );
  sFloorDisk.position.y = -0.18;
  sFloorDisk.receiveShadow = true;
  sanctuaryGroup.add(sFloorDisk);

  const sOuterGround = new THREE.Mesh(
    new THREE.RingGeometry(sTheme.radius - 0.1, 38, 48),
    new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.94, metalness: 0.04 })
  );
  sOuterGround.rotation.x = -Math.PI * 0.5;
  sOuterGround.position.y = -0.12;
  sOuterGround.receiveShadow = true;
  sanctuaryGroup.add(sOuterGround);

  const matAshlar = new THREE.MeshStandardMaterial({
    map: tex.cathedralAshlar.map,
    normalMap: tex.cathedralAshlar.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.86,
    metalness: 0.06
  });
  const matAshlarDark = new THREE.MeshStandardMaterial({
    color: 0x2a303b,
    normalMap: tex.cathedralAshlar.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.88,
    metalness: 0.08
  });
  const matCathedralRoof = new THREE.MeshStandardMaterial({
    color: 0x1d232e,
    roughness: 0.72,
    metalness: 0.18
  });
  const matOakDoor = new THREE.MeshStandardMaterial({
    color: 0x261a14,
    roughness: 0.84,
    metalness: 0.08
  });
  const matWroughtIron = new THREE.MeshStandardMaterial({
    color: 0x1b1e25,
    roughness: 0.42,
    metalness: 0.84
  });
  // Glowing HDR Gothic stained-glass rose window & side lancet glow (selective bloom!)
  const matRoseGlass = new THREE.MeshBasicMaterial({
    map: tex.roseWindow,
    color: new THREE.Color(1.42, 1.32, 1.48),
    transparent: true,
    toneMapped: false
  });
  const matLancetGlass = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 0.72, 0.42).multiplyScalar(1.38),
    toneMapped: false
  });

  // Low weathered stone curb around 14.0 m forecourt
  const sCurb = new THREE.Mesh(new THREE.TorusGeometry(sTheme.radius + 0.18, 0.25, 8, 64), matAshlarDark);
  sCurb.rotation.x = Math.PI * 0.5;
  sCurb.position.y = 0.08;
  sCurb.receiveShadow = true;
  sanctuaryGroup.add(sCurb);

  // Stormy moonlit night sky & dark forest panorama dome (r = 34 m so 27 m forest fits cleanly inside!)
  const sPanorama = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 34, 32, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: tex.sanctuaryPanorama, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  sPanorama.position.y = 11.2;
  sanctuaryGroup.add(sPanorama);

  const sSkyCap = new THREE.Mesh(
    new THREE.CircleGeometry(35, 32),
    new THREE.MeshBasicMaterial({ color: sTheme.skyTop, fog: false, depthWrite: false })
  );
  sSkyCap.rotation.x = Math.PI * 0.5;
  sSkyCap.position.y = 27.0;
  sanctuaryGroup.add(sSkyCap);

  // --- Broken Pointed Wrought-Iron Gothic Fencing Lining Perimeter Edge ---
  const fenceR = sTheme.radius + 0.25;
  const fencePickets = [];
  const fencePiers = [];
  for (let seg = 0; seg < 24; seg++) {
    const a0 = (seg / 24) * Math.PI * 2;
    const distFromChurch = Math.abs(Math.atan2(Math.sin(a0 - Math.PI), Math.cos(a0 - Math.PI)));
    if (distFromChurch < 0.36) continue; // open grand cathedral approach!
    if (seg % 6 === 3) continue;         // broken ruined fence gap
    fencePiers.push(a0);
    const subCount = 5;
    for (let k = 1; k < subCount; k++) {
      const ak = a0 + (k / subCount) * ((Math.PI * 2) / 24);
      const tilt = (seg % 4 === 1 && k === 2) ? 0.24 : 0;
      fencePickets.push({ a: ak, tilt, h: 1.55 + (k % 2) * 0.14 });
    }
  }
  const pierInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 1.85, 0.46), matAshlarDark, fencePiers.length);
  for (let i = 0; i < fencePiers.length; i++) {
    const a = fencePiers[i];
    dummy.position.set(Math.sin(a) * fenceR, 0.92, Math.cos(a) * fenceR);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierInst.setMatrixAt(i, dummy.matrix);
  }
  pierInst.castShadow = true;
  pierInst.instanceMatrix.needsUpdate = true;
  sanctuaryGroup.add(pierInst);

  const picketInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.032, 1.65, 5), matWroughtIron, fencePickets.length);
  for (let i = 0; i < fencePickets.length; i++) {
    const fp = fencePickets[i];
    dummy.position.set(Math.sin(fp.a) * fenceR, fp.h * 0.5, Math.cos(fp.a) * fenceR);
    dummy.rotation.set(fp.tilt, fp.a, fp.tilt * 0.5);
    dummy.scale.set(1, fp.h / 1.65, 1);
    dummy.updateMatrix();
    picketInst.setMatrixAt(i, dummy.matrix);
  }
  picketInst.instanceMatrix.needsUpdate = true;
  sanctuaryGroup.add(picketInst);

  // --- Hero Landmark: Grand Articulated 3D Gothic Church (framed cleanly w/ twin spires + rose window + moon!) ---
  const church = new THREE.Group();
  church.position.set(0, 0, -20.2);
  church.scale.set(0.92, 0.64, 0.90);

  // Approach stone stairs leading up to cathedral doors
  for (let st = 0; st < 5; st++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(9.6 - st * 0.55, 0.24, 0.9), st % 2 === 0 ? matAshlar : matAshlarDark);
    step.position.set(0, 0.12 + st * 0.22, 4.4 - st * 0.72);
    step.receiveShadow = true;
    step.castShadow = true;
    church.add(step);
  }

  // Central Gothic Nave Facade Body + Steep Slate Gable Roof
  const naveBody = new THREE.Mesh(new THREE.BoxGeometry(10.6, 13.6, 7.6), matAshlar);
  naveBody.position.set(0, 6.8, -1.6);
  naveBody.castShadow = true;
  naveBody.receiveShadow = true;
  church.add(naveBody);

  // Steep pitched central gable pediment
  const gableGeo = new THREE.ConeGeometry(7.2, 6.8, 4);
  gableGeo.rotateY(Math.PI * 0.25);
  const gable = new THREE.Mesh(gableGeo, matCathedralRoof);
  gable.scale.set(1.06, 1.0, 0.78);
  gable.position.set(0, 16.9, -1.6);
  gable.castShadow = true;
  church.add(gable);

  // Central gothic ridge cross finial
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), matWroughtIron);
  crossV.position.set(0, 20.8, 1.8);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.18), matWroughtIron);
  crossH.position.set(0, 21.3, 1.8);
  church.add(crossV, crossH);

  // Deep Recessed Triple Pointed Lancet Portal & Heavy Oak Double Doors!
  const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 6.2, 1.4), matAshlarDark);
  portalFrame.position.set(0, 3.3, 2.25);
  church.add(portalFrame);

  for (const [dx, dw, dh] of [[0, 2.5, 4.4], [-2.15, 1.25, 3.4], [2.15, 1.25, 3.4]]) {
    const recess = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.55), matOakDoor);
    recess.position.set(dx, dh * 0.5 + 0.5, 2.76);
    church.add(recess);
    const archPeak = new THREE.Mesh(new THREE.ConeGeometry(dw * 0.72, 1.4, 4), matAshlar);
    archPeak.rotation.y = Math.PI * 0.25;
    archPeak.scale.set(1.0, 1.0, 0.35);
    archPeak.position.set(dx, dh + 1.05, 2.95);
    church.add(archPeak);
  }
  // Ribbed stone portal surround & subtle iron door bands
  const doorDivider = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.3, 0.25), matWroughtIron);
  doorDivider.position.set(0, 2.65, 3.02);
  church.add(doorDivider);

  // Intricate Glowing Circular Stained-Glass Rose Window centered high on facade!
  const roseStoneRim = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.28, 10, 28), matAshlarDark);
  roseStoneRim.position.set(0, 9.6, 2.30);
  church.add(roseStoneRim);
  const roseGlassMesh = new THREE.Mesh(new THREE.CircleGeometry(2.55, 32), matRoseGlass);
  roseGlassMesh.position.set(0, 9.6, 2.34);
  church.add(roseGlassMesh);

  // Massive Twin Pointed Bell Spires + Tall Arched Side Lancet Windows + Flanking Flying Buttresses!
  for (const side of [-1, 1]) {
    const tx = side * 6.9;
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 17.5, 5.2), matAshlar);
    towerBase.position.set(tx, 8.75, -0.4);
    towerBase.castShadow = true;
    towerBase.receiveShadow = true;
    church.add(towerBase);

    // Sculpted tower cornices
    for (const cy of [6.4, 12.6, 17.4]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.45, 5.7), matAshlarDark);
      cornice.position.set(tx, cy, -0.4);
      church.add(cornice);
    }

    // Towering pointed Gothic stone bell spire (reaches ~26.5 m into the stormy moonlit sky!)
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.75, 9.6, 4), matCathedralRoof);
    spire.rotation.y = Math.PI * 0.25;
    spire.position.set(tx, 22.3, -0.4);
    spire.castShadow = true;
    church.add(spire);

    const spireCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), matWroughtIron);
    spireCrossV.position.set(tx, 27.6, -0.4);
    const spireCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.14), matWroughtIron);
    spireCrossH.position.set(tx, 28.0, -0.4);
    church.add(spireCrossV, spireCrossH);

    // Tall arched stained-glass side lancet windows glowing faintly from within
    for (const wy of [4.2, 9.8, 14.8]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.8), matLancetGlass);
      win.position.set(tx, wy, 2.24);
      church.add(win);
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 0.12), matAshlarDark);
      mullion.position.set(tx, wy, 2.27);
      church.add(mullion);
    }

    // Flanking Flying Buttresses stepping cleanly outward to outer stone piers!
    const outerPier = new THREE.Mesh(new THREE.BoxGeometry(1.65, 11.2, 2.6), matAshlarDark);
    outerPier.position.set(side * 11.6, 5.6, -0.6);
    outerPier.castShadow = true;
    church.add(outerPier);
    const pierPinnacle = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 4), matAshlar);
    pierPinnacle.rotation.y = Math.PI * 0.25;
    pierPinnacle.position.set(side * 11.6, 12.8, -0.6);
    church.add(pierPinnacle);

    for (const by of [6.4, 10.6]) {
      const flyer = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.65, 1.05), matAshlar);
      flyer.position.set(side * 9.6, by, -0.6);
      flyer.rotation.z = side * -0.44;
      flyer.castShadow = true;
      church.add(flyer);
    }
  }
  sanctuaryGroup.add(church);

  // --- Tall Dark Forest Encircling the Arena (r = 15.0 m - 27.0 m, Height 14 m - 25 m!) ---
  const matDarkBark = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.94, metalness: 0.02 });
  const matConifer = new THREE.MeshStandardMaterial({
    map: tex.coniferTier,
    alphaTest: 0.36,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const matDarkOak = new THREE.MeshStandardMaterial({
    map: tex.darkOakCanopy,
    alphaTest: 0.38,
    roughness: 0.90,
    metalness: 0.02,
    side: THREE.DoubleSide
  });

  const coniferSpecs = [];
  const oakCanopyCards = [];
  const forestTrunks = [];

  for (let i = 0; i < 64; i++) {
    const baseA = (i / 64) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const distFromChurch = Math.abs(Math.atan2(Math.sin(baseA - Math.PI), Math.cos(baseA - Math.PI)));
    // Keep front Gothic cathedral facade & flying buttresses unobstructed!
    if (distFromChurch < 0.44) continue;

    const ringLayer = i % 3; // 3 staggered forest depth rows from 15.5 m -> 26.5 m!
    const rad = 15.4 + ringLayer * 3.8 + rng() * 2.6;
    const tx = Math.sin(baseA) * rad;
    const tz = Math.cos(baseA) * rad;
    const isOak = (ringLayer === 0 && i % 4 === 0);

    if (isOak) {
      // Gnarled ancient dark oak curving dramatically near arena rim (height 14-18 m)
      const h = 14.0 + rng() * 4.5;
      forestTrunks.push({ x: tx, z: tz, rBot: 0.55, rTop: 0.22, h, leanX: -Math.sin(baseA) * 0.14, leanZ: -Math.cos(baseA) * 0.14 });
      for (let c = 0; c < 4; c++) {
        oakCanopyCards.push({
          x: tx - Math.sin(baseA) * (1.2 + c * 0.5) + (rng() - 0.5) * 3.2,
          y: h * (0.68 + c * 0.09),
          z: tz - Math.cos(baseA) * (1.2 + c * 0.5) + (rng() - 0.5) * 3.2,
          scale: 5.5 + rng() * 2.8,
          rotY: rng() * Math.PI
        });
      }
    } else {
      // Towering dark Gothic cypress/pine conifer (14 m - 25 m tall!)
      const h = 14.5 + rng() * 10.5;
      const w = 3.8 + (h / 25) * 3.4;
      forestTrunks.push({ x: tx, z: tz, rBot: 0.34, rTop: 0.08, h: h * 0.72, leanX: 0, leanZ: 0 });
      coniferSpecs.push({ x: tx, z: tz, h, w, rotY: rng() * Math.PI });
    }
  }

  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.42, 1.0, 6), matDarkBark, forestTrunks.length);
  for (let i = 0; i < forestTrunks.length; i++) {
    const t = forestTrunks[i];
    dummy.position.set(t.x, t.h * 0.5 - 0.2, t.z);
    dummy.rotation.set(t.leanZ, 0, -t.leanX);
    dummy.scale.set(t.rBot / 0.42, t.h, t.rBot / 0.42);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  sanctuaryGroup.add(trunkInst);

  // 2 crossed layered vertical planes per conifer so every 14-25 m dark pine reads volumetric from any orbit angle!
  const coniferInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), matConifer, coniferSpecs.length * 2);
  for (let i = 0; i < coniferSpecs.length; i++) {
    const c = coniferSpecs[i];
    for (let p = 0; p < 2; p++) {
      dummy.position.set(c.x, c.h * 0.5 + 0.5, c.z);
      dummy.rotation.set(0, c.rotY + p * Math.PI * 0.5, 0);
      dummy.scale.set(c.w, c.h, 1);
      dummy.updateMatrix();
      coniferInst.setMatrixAt(i * 2 + p, dummy.matrix);
    }
  }
  coniferInst.instanceMatrix.needsUpdate = true;
  sanctuaryGroup.add(coniferInst);

  if (oakCanopyCards.length > 0) {
    const oakInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), matDarkOak, oakCanopyCards.length);
    for (let i = 0; i < oakCanopyCards.length; i++) {
      const o = oakCanopyCards[i];
      dummy.position.set(o.x, o.y, o.z);
      dummy.rotation.set((rng() - 0.5) * 0.35, o.rotY, 0);
      dummy.scale.set(o.scale, o.scale, 1);
      dummy.updateMatrix();
      oakInst.setMatrixAt(i, dummy.matrix);
    }
    oakInst.instanceMatrix.needsUpdate = true;
    sanctuaryGroup.add(oakInst);
  }

  // --- 8 Flickering Wrought-Iron Gothic Path Lanterns / Braziers (shared unit geometries!) ---
  const brazierPositions = [
    [-4.4, -14.2], [4.4, -14.2],       // flanking cathedral entrance stairs!
    [-8.6, -11.4], [8.6, -11.4],       // forecourt flanks
    [-13.8, -1.5], [13.8, -1.5],       // mid-perimeter
    [-8.4, 11.4],  [8.4, 11.4]         // rear forest edge
  ];
  const brazierGeos = {
    base: new THREE.CylinderGeometry(0.24, 0.38, 0.22, 6),
    pole: new THREE.CylinderGeometry(0.055, 0.085, 2.35, 6),
    cage: new THREE.CylinderGeometry(0.24, 0.18, 0.46, 6),
    cap: new THREE.ConeGeometry(0.32, 0.42, 6)
  };
  const brazierGlows = [];
  for (let i = 0; i < brazierPositions.length; i++) {
    const [bx, bz] = brazierPositions[i];
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);

    const base = new THREE.Mesh(brazierGeos.base, matAshlarDark);
    base.position.y = 0.11;
    bg.add(base);
    const pole = new THREE.Mesh(brazierGeos.pole, matWroughtIron);
    pole.position.y = 1.38;
    pole.castShadow = true;
    bg.add(pole);
    // Pointed Gothic wrought-iron lantern cage + cap
    const cage = new THREE.Mesh(brazierGeos.cage, matLanternFlame);
    cage.position.y = 2.68;
    bg.add(cage);
    const cap = new THREE.Mesh(brazierGeos.cap, matWroughtIron);
    cap.position.y = 3.12;
    bg.add(cap);

    const glowMat = new THREE.SpriteMaterial({
      map: tex.softGlow,
      color: new THREE.Color(2.15, 1.32, 0.58), // warm #E89B4C amber accent contrasting cold night!
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = 2.68;
    glow.scale.set(2.15, 2.15, 1);
    bg.add(glow);

    sanctuaryGroup.add(bg);
    brazierGlows.push({ glowMat, phase: i * 1.17 });
  }

  /* ========================================================================
     Arena #3: Cyberpunk Skyscraper Rooftop at Night (r = 13.5 m Pad)
     - Rain-slicked concrete pad + bolted drainage grates + tactical markings
     - Steel truss/lattice railings + 12 magenta/cyan/crimson floodlights
     - Exterior rooftop HVAC units, comms antennae & steel scaffold towers
     - 16 surrounding 3D glass skyscrapers (neon kanji signs, glowing windows,
       holographic rotating ring billboards, blinking red aviation beacons)
     - Compressed 2048x512 stormy cyberpunk night panorama (r = 75 m)
     ======================================================================== */
  const rTheme = CONFIG.ARENA_THEMES.rooftop;
  const matRooftopFloor = new THREE.MeshStandardMaterial({
    map: tex.rooftopFloor.map,
    normalMap: tex.rooftopFloor.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.rooftopFloor.roughnessMap,
    roughness: 0.85,
    metalness: 0.24,
    envMapIntensity: 0.95
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x242a38,
    roughness: 0.42,
    metalness: 0.82
  });
  const matSteelDark = new THREE.MeshStandardMaterial({
    color: 0x161b26,
    roughness: 0.56,
    metalness: 0.72
  });

  const rFloorDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(rTheme.radius, rTheme.radius + 0.55, 0.65, 64),
    matRooftopFloor
  );
  rFloorDisk.position.y = -0.325;
  rFloorDisk.receiveShadow = true;
  rooftopGroup.add(rFloorDisk);

  const rBuildingShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(rTheme.radius + 0.65, rTheme.radius + 1.4, 28, 32),
    matSteelDark
  );
  rBuildingShaft.position.y = -14.65;
  rooftopGroup.add(rBuildingShaft);

  const rCurb = new THREE.Mesh(new THREE.TorusGeometry(rTheme.radius + 0.14, 0.18, 8, 64), matSteel);
  rCurb.rotation.x = Math.PI * 0.5;
  rCurb.position.y = 0.08;
  rCurb.receiveShadow = true;
  rooftopGroup.add(rCurb);

  const rPanorama = new THREE.Mesh(
    new THREE.CylinderGeometry(75, 75, 64, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: tex.cyberPanorama, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  rPanorama.position.y = 18.0;
  rooftopGroup.add(rPanorama);

  const rSkyCap = new THREE.Mesh(
    new THREE.CircleGeometry(76, 32),
    new THREE.MeshBasicMaterial({ color: rTheme.skyTop, fog: false, depthWrite: false })
  );
  rSkyCap.rotation.x = Math.PI * 0.5;
  rSkyCap.position.y = 49.5;
  rooftopGroup.add(rSkyCap);

  // Low Industrial Steel Truss / Lattice Safety Railings ringing r = 13.6 m
  const railR = rTheme.radius + 0.12;
  const railSegs = 36;
  const postInstR = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 1.12, 0.11), matSteel, railSegs);
  const crossInstR = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 1.05, 0.05), matSteelDark, railSegs);
  for (let i = 0; i < railSegs; i++) {
    const a = (i / railSegs) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * railR, 0.56, Math.cos(a) * railR);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInstR.setMatrixAt(i, dummy.matrix);

    const am = ((i + 0.5) / railSegs) * Math.PI * 2;
    dummy.position.set(Math.sin(am) * railR, 0.55, Math.cos(am) * railR);
    dummy.rotation.set(0, am, 0.62);
    dummy.scale.set(1, 1.5, 1);
    dummy.updateMatrix();
    crossInstR.setMatrixAt(i, dummy.matrix);
  }
  postInstR.instanceMatrix.needsUpdate = true;
  crossInstR.instanceMatrix.needsUpdate = true;
  rooftopGroup.add(postInstR, crossInstR);

  const topRail = new THREE.Mesh(new THREE.TorusGeometry(railR, 0.052, 8, 64), matSteel);
  topRail.rotation.x = Math.PI * 0.5;
  topRail.position.y = 1.08;
  const midRail = new THREE.Mesh(new THREE.TorusGeometry(railR, 0.036, 6, 64), matSteelDark);
  midRail.rotation.x = Math.PI * 0.5;
  midRail.position.y = 0.54;
  rooftopGroup.add(topRail, midRail);

  // 12 Upward-Angled Perimeter Neon Floodlights (shared geometries & 3 bulb materials!)
  const floodColors = [0x2beaff, 0xff2e88, 0xff2442];
  const floodHousingGeo = new THREE.BoxGeometry(0.68, 0.20, 0.34);
  const floodBulbGeo = new THREE.PlaneGeometry(0.58, 0.14);
  const floodBulbMats = floodColors.map(c => new THREE.MeshBasicMaterial({
    color: new THREE.Color(c).multiplyScalar(1.85),
    toneMapped: false
  }));
  const floodGlows = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const fx = Math.sin(a) * (rTheme.radius - 0.15);
    const fz = Math.cos(a) * (rTheme.radius - 0.15);
    const colHex = floodColors[i % 3];
    const fg = new THREE.Group();
    fg.position.set(fx, 0, fz);
    fg.rotation.y = a;

    const housing = new THREE.Mesh(floodHousingGeo, matSteelDark);
    housing.position.set(0, 0.12, 0);
    fg.add(housing);

    const bulb = new THREE.Mesh(floodBulbGeo, floodBulbMats[i % 3]);
    bulb.rotation.x = -Math.PI * 0.35;
    bulb.position.set(0, 0.23, -0.04);
    fg.add(bulb);

    const washMat = new THREE.SpriteMaterial({
      map: tex.softGlow,
      color: new THREE.Color(colHex).multiplyScalar(1.45),
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const wash = new THREE.Sprite(washMat);
    wash.position.set(0, 0.85, -0.10);
    wash.scale.set(2.8, 2.2, 1);
    fg.add(wash);

    rooftopGroup.add(fg);
    floodGlows.push({ washMat, phase: i * 0.82 });
  }

  // Exterior Rooftop Machinery & 16 Surrounding 3D Cyberpunk Glass Skyscrapers (shared unit geometries!)
  const sharedUnitBox = new THREE.BoxGeometry(1, 1, 1);
  const sharedUnitSpire = new THREE.CylinderGeometry(0.08, 0.25, 1, 6);
  const sharedBeaconGeo = new THREE.SphereGeometry(0.32, 6, 6);
  const sharedHvacFanGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.25, 12);
  const sharedHoloGeo = new THREE.TorusGeometry(1.0, 0.045, 6, 24);
  const beaconMats = [];
  const hvacAngles = [0.78, -0.78, Math.PI - 0.86, Math.PI + 0.86];
  for (let i = 0; i < hvacAngles.length; i++) {
    const a = hvacAngles[i];
    const rx = Math.sin(a) * 15.6;
    const rz = Math.cos(a) * 15.6;
    const unit = new THREE.Group();
    unit.position.set(rx, -0.35, rz);
    unit.rotation.y = a;

    const box = new THREE.Mesh(sharedUnitBox, matSteelDark);
    box.scale.set(2.6, 1.8, 2.0);
    box.position.y = 0.9;
    unit.add(box);
    const fan = new THREE.Mesh(sharedHvacFanGeo, matSteel);
    fan.position.set(0, 1.9, 0);
    unit.add(fan);

    if (i >= 2) {
      const mast = new THREE.Mesh(sharedUnitSpire, matSteel);
      mast.scale.set(1, 11.5, 1);
      mast.position.set(0, 6.2, -0.3);
      unit.add(mast);
      for (const cy of [4.2, 7.6]) {
        const dish = new THREE.Mesh(sharedUnitBox, matSteel);
        dish.scale.set(1.8, 0.12, 0.12);
        dish.position.set(0, cy, -0.3);
        unit.add(dish);
      }
      const bMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.22, 0.35), toneMapped: false });
      const beacon = new THREE.Mesh(sharedBeaconGeo, bMat);
      beacon.scale.setScalar(0.56);
      beacon.position.set(0, 12.1, -0.3);
      unit.add(beacon);
      beaconMats.push({ mat: bMat, phase: i * 1.4 });
    }
    rooftopGroup.add(unit);
  }

  // 16 Surrounding 3D Cyberpunk Glass Skyscrapers (r = 24 m - 54 m, heights 30 m - 68 m!)
  const towerMats = [tex.cyberTower0, tex.cyberTower1, tex.cyberTower2].map(m => new THREE.MeshBasicMaterial({ map: m }));
  const holoMatCyan = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x2beaff).multiplyScalar(1.65),
    transparent: true, opacity: 0.72, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const holoMatMag = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff2e88).multiplyScalar(1.65),
    transparent: true, opacity: 0.72, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const holoRings = [];
  const rRng = createRng(991042);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (rRng() - 0.5) * 0.14;
    const dist = 24.0 + (i % 3) * 9.5 + rRng() * 5.0;
    const tx = Math.sin(a) * dist;
    const tz = Math.cos(a) * dist;
    const tw = 6.2 + rRng() * 5.8;
    const td = 6.0 + rRng() * 5.2;
    const th = 30.0 + rRng() * 38.0;

    const tg = new THREE.Group();
    tg.position.set(tx, -20.0, tz);
    tg.rotation.y = a + (rRng() - 0.5) * 0.4;

    const matT = towerMats[i % 3];
    const mainBody = new THREE.Mesh(sharedUnitBox, matT);
    mainBody.scale.set(tw, th, td);
    mainBody.position.y = th * 0.5;
    tg.add(mainBody);

    const crownH = 5.0 + rRng() * 7.0;
    const crown = new THREE.Mesh(sharedUnitBox, matSteelDark);
    crown.scale.set(tw * 0.68, crownH, td * 0.68);
    crown.position.y = th + crownH * 0.5;
    tg.add(crown);

    const spireH = 6.0 + rRng() * 8.0;
    const spire = new THREE.Mesh(sharedUnitSpire, matSteel);
    spire.scale.set(1, spireH, 1);
    spire.position.y = th + crownH + spireH * 0.5;
    tg.add(spire);

    const bMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.2, 0.35), toneMapped: false });
    const beacon = new THREE.Mesh(sharedBeaconGeo, bMat);
    beacon.position.y = th + crownH + spireH + 0.2;
    tg.add(beacon);
    beaconMats.push({ mat: bMat, phase: i * 0.77 });

    if (i % 3 === 0) {
      const ring = new THREE.Mesh(sharedHoloGeo, i % 2 === 0 ? holoMatCyan : holoMatMag);
      ring.scale.setScalar(tw * 0.55);
      ring.position.set(0, th * 0.74, td * 0.58 + 0.8);
      tg.add(ring);
      holoRings.push({ mesh: ring, speed: (i % 2 === 0 ? 0.6 : -0.5) });
    }

    rooftopGroup.add(tg);
  }

  /* ========================================================================
     Arena #4: "The Sun's Realm" — Floating Gothic Sky Platform (r = 14.5 m)
     - Dark charcoal-obsidian Gothic rose-window gold-inlaid stone floor
     - Sculpted floating underside cornices + 24 instanced Gothic drop-arches
     - Low open wrought-iron Gothic filigree fence (unobstructed camera!)
     - 6 detached dark-bronze Gothic spires crowned with concentric sun halos
     - Distant monumental counter-rotating golden sun-halo rings behind spawn
     - 3 drifting golden-amber cloud-shelf rings below y = -2.5 m
     - Compressed 2048x512 multi-grade bright yellow sky panorama (strictly LDR)
     ======================================================================== */
  const sunTheme = CONFIG.ARENA_THEMES.sun_realm;
  const matSunFloor = new THREE.MeshStandardMaterial({
    map: tex.sunRealmFloor.map,
    normalMap: tex.sunRealmFloor.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: tex.sunRealmFloor.roughnessMap,
    roughness: 0.86,
    metalness: 0.14,
    envMapIntensity: 0.90
  });
  const matSunStone = new THREE.MeshStandardMaterial({
    color: 0x2f2923,
    normalMap: tex.stoneProp.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    metalness: 0.08
  });
  const matSunBronze = new THREE.MeshStandardMaterial({
    color: 0x3b2c1d,
    roughness: 0.48,
    metalness: 0.68
  });
  const matSunGold = new THREE.MeshStandardMaterial({
    color: 0xd4a94a,
    roughness: 0.34,
    metalness: 0.78
  });
  const matSunIron = new THREE.MeshStandardMaterial({
    color: 0x201c19,
    roughness: 0.52,
    metalness: 0.74
  });

  // Main Floating Circular Gothic Slab (r = 14.5 m)
  const sunFloorDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(sunTheme.radius, sunTheme.radius - 0.35, 0.72, 64),
    matSunFloor
  );
  sunFloorDisk.position.y = -0.36;
  sunFloorDisk.receiveShadow = true;
  sunRealmGroup.add(sunFloorDisk);

  // Carved Outer Stepped Cornice Rim & Floating Tapered Underside Plinth
  const sOuterCornice = new THREE.Mesh(
    new THREE.TorusGeometry(sunTheme.radius + 0.04, 0.24, 8, 64),
    matSunStone
  );
  sOuterCornice.rotation.x = Math.PI * 0.5;
  sOuterCornice.position.y = -0.06;
  sOuterCornice.receiveShadow = true;
  sunRealmGroup.add(sOuterCornice);

  const sGoldTrimRing = new THREE.Mesh(
    new THREE.TorusGeometry(sunTheme.radius - 0.08, 0.055, 6, 64),
    matSunGold
  );
  sGoldTrimRing.rotation.x = Math.PI * 0.5;
  sGoldTrimRing.position.y = 0.03;
  sunRealmGroup.add(sGoldTrimRing);

  const sUndersideUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(sunTheme.radius - 0.45, sunTheme.radius * 0.66, 2.35, 32),
    matSunStone
  );
  sUndersideUpper.position.y = -1.88;
  sunRealmGroup.add(sUndersideUpper);

  const sUndersideKeel = new THREE.Mesh(
    new THREE.CylinderGeometry(sunTheme.radius * 0.64, 2.8, 3.6, 24),
    matSunBronze
  );
  sUndersideKeel.position.y = -4.80;
  sunRealmGroup.add(sUndersideKeel);

  // 24 Pointed Gothic Drop-Arches sculpted beneath the floating ledge (InstancedMesh!)
  const dropArchGeo = new THREE.ConeGeometry(0.62, 2.45, 4);
  const dropArchInst = new THREE.InstancedMesh(dropArchGeo, matSunStone, 24);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * (sunTheme.radius - 0.55), -1.72, Math.cos(a) * (sunTheme.radius - 0.55));
    dummy.rotation.set(Math.PI, a + Math.PI * 0.25, 0);
    dummy.scale.set(1.0, 1.0, 0.75);
    dummy.updateMatrix();
    dropArchInst.setMatrixAt(i, dummy.matrix);
  }
  dropArchInst.instanceMatrix.needsUpdate = true;
  sunRealmGroup.add(dropArchInst);

  // Low Open Wrought-Iron Gothic Filigree Fence (r = 14.38 m, h = 0.82 m — unobstructed camera!)
  const sFenceR = sunTheme.radius - 0.12;
  const sFenceCount = 36;
  const sPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.032, 0.045, 0.78, 6), matSunIron, sFenceCount);
  const sFinialInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.068, 0.22, 4), matSunGold, sFenceCount);
  for (let i = 0; i < sFenceCount; i++) {
    const a = (i / sFenceCount) * Math.PI * 2;
    const fx = Math.sin(a) * sFenceR;
    const fz = Math.cos(a) * sFenceR;
    dummy.position.set(fx, 0.39, fz);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sPostInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fx, 0.88, fz);
    dummy.rotation.set(0, a + Math.PI * 0.25, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sFinialInst.setMatrixAt(i, dummy.matrix);
  }
  sPostInst.instanceMatrix.needsUpdate = true;
  sFinialInst.instanceMatrix.needsUpdate = true;
  sunRealmGroup.add(sPostInst, sFinialInst);

  const sRailTop = new THREE.Mesh(new THREE.TorusGeometry(sFenceR, 0.032, 6, 64), matSunIron);
  sRailTop.rotation.x = Math.PI * 0.5;
  sRailTop.position.y = 0.72;
  const sRailMid = new THREE.Mesh(new THREE.TorusGeometry(sFenceR, 0.022, 6, 64), matSunBronze);
  sRailMid.rotation.x = Math.PI * 0.5;
  sRailMid.position.y = 0.36;
  sunRealmGroup.add(sRailTop, sRailMid);

  // 6 Detached Silhouetted Dark-Bronze Gothic Spires Crowned with Concentric Sun-Halo Archways!
  const spireSpecs = [
    { a: Math.PI - 0.42, r: 21.0, h: 21.5, w: 1.55, haloR: 2.3 },
    { a: Math.PI + 0.42, r: 21.0, h: 21.5, w: 1.55, haloR: 2.3 },
    { a: Math.PI - 1.12, r: 23.0, h: 17.5, w: 1.35, haloR: 1.9 },
    { a: Math.PI + 1.12, r: 23.0, h: 17.5, w: 1.35, haloR: 1.9 },
    { a: 0.68,           r: 22.5, h: 16.0, w: 1.25, haloR: 1.75 },
    { a: -0.68,          r: 22.5, h: 16.0, w: 1.25, haloR: 1.75 }
  ];
  const spireColGeo = new THREE.CylinderGeometry(0.55, 1.0, 1.0, 6);
  const spireTipGeo = new THREE.ConeGeometry(0.68, 1.0, 6);
  const spireHaloGeo = new THREE.TorusGeometry(1.0, 0.055, 6, 32);
  const sunSpireHalos = [];
  for (let i = 0; i < spireSpecs.length; i++) {
    const sp = spireSpecs[i];
    const sg = new THREE.Group();
    sg.position.set(Math.sin(sp.a) * sp.r, -14.0, Math.cos(sp.a) * sp.r);
    sg.rotation.y = sp.a + Math.PI;

    const towerH = sp.h + 10.0;
    const shaft = new THREE.Mesh(spireColGeo, matSunBronze);
    shaft.scale.set(sp.w, towerH, sp.w);
    shaft.position.y = towerH * 0.5;
    sg.add(shaft);

    const tipH = 7.2;
    const tip = new THREE.Mesh(spireTipGeo, matSunIron);
    tip.scale.set(sp.w * 0.88, tipH, sp.w * 0.88);
    tip.position.y = towerH + tipH * 0.5;
    sg.add(tip);

    // Concentric circular sun-halo archway crowning the spire!
    const haloOuter = new THREE.Mesh(spireHaloGeo, matSunGold);
    haloOuter.scale.setScalar(sp.haloR);
    haloOuter.position.y = towerH + tipH * 0.22;
    sg.add(haloOuter);

    const haloInner = new THREE.Mesh(spireHaloGeo, matSunBronze);
    haloInner.scale.setScalar(sp.haloR * 0.72);
    haloInner.position.y = towerH + tipH * 0.22;
    sg.add(haloInner);

    sunSpireHalos.push({ outer: haloOuter, inner: haloInner, speed: (i % 2 === 0 ? 0.14 : -0.14) });
    sunRealmGroup.add(sg);
  }

  // Distant Giant Concentric Golden Sun-Halo Monument Rings behind The Sun King's spawn (-Z)
  const sunMonumentOuter = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.22, 8, 64), matSunGold);
  sunMonumentOuter.position.set(0, 11.2, -36.0);
  const sunMonumentInner = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.14, 8, 48), matSunGold);
  sunMonumentInner.position.set(0, 11.2, -35.8);
  sunRealmGroup.add(sunMonumentOuter, sunMonumentInner);

  // 3 Slow-Drifting Translucent Golden-Amber Cloud-Shelf Rings below the floating platform (y < -2.5 m)
  const sunCloudRings = [];
  const cloudRingSpecs = [
    { y: -3.2, rIn: 14.2, rOut: 44.0, col: 0xebb238, op: 0.28, speed: 0.018 },
    { y: -6.0, rIn: 10.5, rOut: 56.0, col: 0xc9801c, op: 0.34, speed: -0.013 },
    { y: -9.5, rIn: 6.0,  rOut: 68.0, col: 0x8a4b0f, op: 0.42, speed: 0.009 }
  ];
  for (const cr of cloudRingSpecs) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(cr.rIn, cr.rOut, 48),
      new THREE.MeshBasicMaterial({
        map: tex.fogRing,
        color: cr.col,
        transparent: true,
        opacity: cr.op,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    m.rotation.x = -Math.PI * 0.5;
    m.position.y = cr.y;
    sunRealmGroup.add(m);
    sunCloudRings.push({ mesh: m, speed: cr.speed });
  }

  // Multi-Grade Bright Yellow Sky Panorama Cylinder (r = 78 m, strictly toneMapped LDR!)
  const sunPanorama = new THREE.Mesh(
    new THREE.CylinderGeometry(78, 78, 68, 48, 1, true),
    new THREE.MeshBasicMaterial({
      map: tex.sunRealmPanorama,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      toneMapped: true
    })
  );
  sunPanorama.position.y = 14.0;
  sunRealmGroup.add(sunPanorama);

  const sunSkyCap = new THREE.Mesh(
    new THREE.CircleGeometry(79, 32),
    new THREE.MeshBasicMaterial({ color: 0xf8dc6c, fog: false, depthWrite: false, toneMapped: true })
  );
  sunSkyCap.rotation.x = Math.PI * 0.5;
  sunSkyCap.position.y = 47.5;
  sunRealmGroup.add(sunSkyCap);

  const sunAbyssCap = new THREE.Mesh(
    new THREE.CircleGeometry(79, 32),
    new THREE.MeshBasicMaterial({ color: 0x5a2f09, fog: false, depthWrite: false, toneMapped: true })
  );
  sunAbyssCap.rotation.x = -Math.PI * 0.5;
  sunAbyssCap.position.y = -19.5;
  sunRealmGroup.add(sunAbyssCap);

  let stormBlend = 0;
  let stormTarget = 0;
  const fogDay = new THREE.Color(CONFIG.ARENA_THEMES.temple.fogColor);
  const fogStorm = new THREE.Color(CONFIG.ARENA_THEMES.temple.fogStormColor);
  const fogSanctuary = new THREE.Color(CONFIG.ARENA_THEMES.sanctuary.fogColor);
  const fogRooftop = new THREE.Color(CONFIG.ARENA_THEMES.rooftop.fogColor);
  const fogRooftopP2 = new THREE.Color(CONFIG.ARENA_THEMES.rooftop.fogStormColor);
  const fogSunRealm = new THREE.Color(CONFIG.ARENA_THEMES.sun_realm.fogColor);
  const fogSunFrenzy = new THREE.Color(CONFIG.ARENA_THEMES.sun_realm.fogStormColor);
  const fogWork = new THREE.Color();

  function updateCanopies(time, windX, windZ) {
    const gx = windX * 0.045;
    const gz = windZ * 0.045;
    for (let i = 0; i < foliageCards.length; i++) {
      const fc = foliageCards[i];
      const sway = Math.sin(time * 1.25 + fc.phase) * 0.11;
      dummy.position.set(fc.basePos.x + sway + gx, fc.basePos.y, fc.basePos.z + sway * 0.6 + gz);
      dummy.rotation.set(fc.rotX, fc.rotY + sway * 0.35, fc.rotZ + sway * 0.25);
      dummy.scale.set(fc.scale, fc.scale, 1);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);
    }
    canopyInst.instanceMatrix.needsUpdate = true;
  }

  updateCanopies(0, 0, 0);

  return {
    sunLight,
    hemiLight,
    rimLight,
    rimLight2,
    gateLanternLight,
    getThemeGroups() { return [templeGroup, sanctuaryGroup, rooftopGroup, sunRealmGroup]; },
    setTheme(themeName) {
      const nextTheme = (themeName === 'sanctuary' || themeName === 'rooftop' || themeName === 'sun_realm') ? themeName : 'temple';
      currentTheme = nextTheme;
      templeGroup.visible = currentTheme === 'temple';
      sanctuaryGroup.visible = currentTheme === 'sanctuary';
      rooftopGroup.visible = currentTheme === 'rooftop';
      sunRealmGroup.visible = currentTheme === 'sun_realm';

      const tCfg = CONFIG.ARENA_THEMES[currentTheme];
      CONFIG.ARENA.activeRadius = tCfg.radius;
      CONFIG.ARENA.activeWalkRadius = tCfg.walkRadius;

      stormBlend = 0;
      stormTarget = 0;
      scene.fog.density = tCfg.fogDensity;
      scene.fog.color.setHex(tCfg.fogColor);
      scene.background.setHex(tCfg.fogColor);

      const sBound = currentTheme === 'temple' ? 14.0 : 17.0;
      sunLight.shadow.camera.left = -sBound;
      sunLight.shadow.camera.right = sBound;
      sunLight.shadow.camera.top = sBound;
      sunLight.shadow.camera.bottom = -sBound;
      sunLight.shadow.camera.updateProjectionMatrix();

      if (currentTheme === 'sun_realm') {
        hemiLight.color.setHex(0xffe79e);
        hemiLight.groundColor.setHex(0x52351a);
        hemiLight.intensity = 1.15;
        sunLight.color.setHex(0xfff0c2);
        sunLight.intensity = 2.10;
        sunLight.position.set(8.5, 19.0, -14.0);
        rimLight.color.setHex(0xffe1a6);
        rimLight.intensity = 0.95;
        rimLight.position.set(-12.0, 8.0, 12.0);
        rimLight2.color.setHex(0xffb454);
        rimLight2.intensity = 0.55;
        rimLight2.position.set(12.0, 6.5, -11.0);
        gateLanternLight.color.setHex(0xffcc66);
        gateLanternLight.position.set(0, 3.8, -12.8);
        gateLanternLight.distance = 22.0;
        gateLanternLight.intensity = 3.2;
      } else if (currentTheme === 'rooftop') {
        hemiLight.color.setHex(0x4c6ca8);
        hemiLight.groundColor.setHex(0x3a1a36);
        hemiLight.intensity = 1.25;
        sunLight.color.setHex(0x8fb8ff);
        sunLight.intensity = 1.85;
        sunLight.position.set(10.5, 17.0, 12.0);
        rimLight.color.setHex(0x38e8ff);
        rimLight.intensity = 1.15;
        rimLight.position.set(-13, 6.5, -11);
        rimLight2.color.setHex(0xff2e78);
        rimLight2.intensity = 1.05;
        rimLight2.position.set(13, 6.0, -10);
        gateLanternLight.color.setHex(0x38e8ff);
        gateLanternLight.position.set(0, 3.0, -12.5);
        gateLanternLight.distance = 18.0;
        gateLanternLight.intensity = 2.8;
      } else if (currentTheme === 'sanctuary') {
        hemiLight.color.setHex(0x6c7fa0);
        hemiLight.groundColor.setHex(0x2d2934);
        hemiLight.intensity = 1.02;
        sunLight.color.setHex(0xaec0dc);
        sunLight.intensity = 1.78;
        sunLight.position.set(11.0, 16.5, 11.5);
        rimLight.color.setHex(0x88a6d0);
        rimLight.intensity = 0.80;
        rimLight.position.set(-10, 7.5, -13);
        rimLight2.intensity = 0.0;
        gateLanternLight.color.setHex(0xe89b4c);
        gateLanternLight.position.set(0, 3.2, -13.6);
        gateLanternLight.distance = 16.0;
      } else {
        hemiLight.color.setHex(0x8ea0b5);
        hemiLight.groundColor.setHex(0x4a3932);
        hemiLight.intensity = 0.92;
        sunLight.color.setHex(0xffd7a4);
        sunLight.intensity = 2.35;
        sunLight.position.set(13.5, 13.0, 8.5);
        rimLight.color.setHex(0x9ab4d4);
        rimLight.intensity = 0.72;
        rimLight.position.set(-10, 7.5, -13);
        rimLight2.intensity = 0.0;
        gateLanternLight.color.setHex(0xffaa4c);
        gateLanternLight.position.set(0, 2.1, -11.4);
        gateLanternLight.distance = 11.5;
      }
    },
    setShadowMapSize(size, radius) {
      if (radius !== undefined) sunLight.shadow.radius = radius;
      if (sunLight.shadow.mapSize.width === size) return;
      sunLight.shadow.mapSize.set(size, size);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    },
    setStormMode(active) {
      stormTarget = ((currentTheme === 'temple' || currentTheme === 'rooftop' || currentTheme === 'sun_realm') && active) ? 1 : 0;
    },
    update(dt, time, windX = 0, windZ = 0) {
      if (currentTheme === 'sun_realm') {
        stormBlend += (stormTarget - stormBlend) * Math.min(1, dt * 1.4);
        fogWork.copy(fogSunRealm).lerp(fogSunFrenzy, stormBlend * 0.65);
        scene.fog.color.copy(fogWork);
        scene.background.copy(fogWork);
        for (const cr of sunCloudRings) cr.mesh.rotation.z += cr.speed * dt;
        for (const sh of sunSpireHalos) {
          sh.outer.rotation.z += sh.speed * dt;
          sh.inner.rotation.z -= sh.speed * 1.4 * dt;
        }
        sunMonumentOuter.rotation.z += 0.035 * dt;
        sunMonumentInner.rotation.z -= 0.055 * dt;
        gateLanternLight.intensity = 3.0 + stormBlend * 1.2 + Math.sin(time * 4.5) * 0.25;
        return;
      }

      if (currentTheme === 'rooftop') {
        stormBlend += (stormTarget - stormBlend) * Math.min(1, dt * 1.4);
        fogWork.copy(fogRooftop).lerp(fogRooftopP2, stormBlend * 0.85);
        scene.fog.color.copy(fogWork);
        scene.background.copy(fogWork);
        for (const hr of holoRings) hr.mesh.rotation.z += hr.speed * dt;
        for (const bm of beaconMats) {
          const on = Math.sin(time * 2.8 + bm.phase) > 0.25;
          bm.mat.color.setRGB(on ? 2.8 : 0.35, on ? 0.18 : 0.04, on ? 0.30 : 0.08);
        }
        for (const fg of floodGlows) {
          fg.washMat.opacity = 0.38 + Math.sin(time * 2.4 + fg.phase) * 0.08;
        }
        return;
      }

      if (currentTheme === 'sanctuary') {
        scene.fog.color.copy(fogSanctuary);
        scene.background.copy(fogSanctuary);
        for (const fr of fogRings) fr.mesh.rotation.z += fr.speed * dt;
        gateLanternLight.intensity = 4.2 + Math.sin(time * 6.5) * 0.45;
        for (const bg of brazierGlows) {
          bg.glowMat.opacity = 0.56 + Math.sin(time * 5.0 + bg.phase) * 0.12;
        }
        return;
      }

      stormBlend += (stormTarget - stormBlend) * Math.min(1, dt * 1.4);
      fogWork.copy(fogDay).lerp(fogStorm, stormBlend * 0.85);
      scene.fog.color.copy(fogWork);
      scene.background.copy(fogWork);
      shaftMat.opacity = 0.075 * (1 - stormBlend * 0.6);

      for (const fr of fogRings) fr.mesh.rotation.z += fr.speed * dt;

      // Subtle organic lantern flame flicker
      gateLanternLight.intensity = 3.0 + Math.sin(time * 7.2) * 0.35 + Math.sin(time * 13.7) * 0.18;
      for (const l of lanterns) {
        l.glowMat.opacity = 0.48 + Math.sin(time * 4.2 + l.phase) * 0.10;
      }

      updateCanopies(time, windX, windZ);
    }
  };
}
