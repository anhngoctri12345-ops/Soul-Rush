/* ==========================================================================
   Soul Rush 3D — Organic Sculpted Humanoid & Samurai Armor 3D Rigs
   - Full anatomical joint hierarchy on BOTH fighters:
       root -> pelvis -> spine -> chest -> neck -> head
       chest -> clavicleL/R -> upperArm -> elbow -> forearm -> wrist -> hand (+ weaponPivot)
       pelvis -> thighL/R -> knee -> shin -> ankle -> foot
   - Smooth LatheGeometry / TubeGeometry / ExtrudeGeometry sculpted parts with
     rounded joint caps at every bend (ZERO boxy primitives, ZERO flat pasted X!).
   - Both rigs face local +Z (yaw = Math.atan2(dx, dz)).
   ========================================================================== */
import * as THREE from 'three';
import { getTextures } from './textures.js';

function lerp(a, b, t) { return a + (b - a) * t; }

// Smooth anatomical profile via LatheGeometry (points: [[radius, y], ...])
function makeLathe(pts, segs = 14) {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(vecs, segs);
  geo.computeVertexNormals();
  return geo;
}

// Curved thick armor / cloth shell (arc segment extruded along height)
function makeCurvedShell(radius, arcAngle, height, thickness, curveSegs = 10) {
  const shape = new THREE.Shape();
  const half = arcAngle * 0.5;
  const rOut = radius + thickness * 0.5;
  const rIn = Math.max(0.01, radius - thickness * 0.5);

  for (let i = 0; i <= curveSegs; i++) {
    const a = -half + (i / curveSegs) * arcAngle;
    const x = Math.sin(a) * rOut;
    const y = Math.cos(a) * rOut - radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = curveSegs; i >= 0; i--) {
    const a = -half + (i / curveSegs) * arcAngle;
    const x = Math.sin(a) * rIn;
    const y = Math.cos(a) * rIn - radius;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: Math.min(0.006, thickness * 0.25),
    bevelSize: Math.min(0.005, thickness * 0.2),
    bevelSegments: 2
  });
  // Extrude builds along +Z; rotate so height runs downward (-Y) and curve faces +Z!
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

// Tapered TubeGeometry along a 3D CatmullRomCurve3
function makeTaperedTube(points, rStart, rEnd, tubularSegs = 14, radialSegs = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const stride = radialSegs + 1;
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / stride);
    const f = Math.min(1, ring / tubularSegs);
    const scale = lerp(1, rEnd / rStart, f);
    const c = curve.getPoint(f);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(scale).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sculpted curved beveled katana / ōdachi blade prism (extends along +Y; mounted rotated PI along forearm -Y)
function createBeveledBladeGeo(length, widthBase, widthTip, curveBack) {
  const segs = 16;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const y = f * length;
    const zCurve = -Math.pow(f, 1.85) * curveBack;
    const tipTaper = i === segs ? 0.08 : (i === segs - 1 ? 0.72 : 1.0);
    const w = lerp(widthBase, widthTip, Math.pow(f, 0.72)) * tipTaper;
    const thick = lerp(0.015, 0.0045, f);

    const spineZ = zCurve - w * 0.45;
    const ridgeZ = zCurve - w * 0.06;
    const edgeZ = zCurve + w * 0.55;

    // 6-vertex diamond/hex katana cross-section (flat mune spine + shinogi bevel + razor ha edge!)
    positions.push(
      -thick * 0.5, y, spineZ,
      thick * 0.5, y, spineZ,
      thick, y, ridgeZ,
      0, y, edgeZ,
      -thick, y, ridgeZ
    );

    if (i < segs) {
      const r0 = i * 5;
      const r1 = r0 + 5;
      for (let k = 0; k < 5; k++) {
        const kn = (k + 1) % 5;
        indices.push(r0 + k, r1 + k, r0 + kn);
        indices.push(r0 + kn, r1 + k, r1 + kn);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted gripping hand with thumb & curled finger cluster
function buildGrippingHand(matSkin, matWrap, isArmored = false) {
  const hand = new THREE.Group();
  const mat = isArmored ? matWrap : matSkin;
  const palm = new THREE.Mesh(
    makeLathe([[0.01, -0.055], [0.036, -0.038], [0.042, 0.0], [0.036, 0.034], [0.01, 0.045]], 10),
    mat
  );
  palm.scale.set(0.86, 1.0, 1.15);
  palm.castShadow = true;
  hand.add(palm);

  // Curled finger mass wrapping around weapon hilt
  const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.045, 5, 8), mat);
  fingers.position.set(0, -0.026, 0.034);
  fingers.rotation.z = Math.PI * 0.5;
  hand.add(fingers);

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.032, 4, 6), mat);
  thumb.position.set(0.026, -0.005, 0.028);
  thumb.rotation.set(0.6, 0, -0.5);
  hand.add(thumb);
  return hand;
}

/* ==========================================================================
   1. Player #1 — Shadow Shinobi (1.74 m, All-Black Outfit + Woven Palm-Leaf Hat)
      Preserves exact export name (createRoninModel) & combat markers
      (weaponPivot, bladeBase, bladeTip, glintSprite, gourdMesh, dropShadow).
   ========================================================================== */
export function createRoninModel(scene) {
  const tex = getTextures();

  // --- Three Contrasting Dark Shinobi Material Tiers (Zero Flat #000000 Blobs) ---
  // Tier 1: Matte Black Heavy Cotton (#111317, roughness 0.92, woven normal map)
  const matCotton = new THREE.MeshStandardMaterial({
    map: tex.shinobiCotton.map,
    normalMap: tex.shinobiCotton.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.shinobiCotton.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide
  });

  // Tier 2: Charcoal-Slate Ribbed Cloth Wraps (#1D2026, roughness 0.80, metalness 0.04)
  const matWrap = new THREE.MeshStandardMaterial({
    map: tex.shinobiWrap.map,
    normalMap: tex.shinobiWrap.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: tex.shinobiWrap.roughnessMap,
    roughness: 0.80,
    metalness: 0.04,
    side: THREE.DoubleSide
  });

  // Tier 3: Dark Worn Leather & Brushed Gunmetal (#1E2128, roughness 0.44, metalness 0.56)
  const matGunmetal = new THREE.MeshStandardMaterial({
    map: tex.shinobiGunmetal.map,
    normalMap: tex.shinobiGunmetal.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: tex.shinobiGunmetal.roughnessMap,
    roughness: 0.45,
    metalness: 0.56
  });

  const matLeatherDark = new THREE.MeshStandardMaterial({
    map: tex.shinobiGunmetal.map,
    normalMap: tex.shinobiGunmetal.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x20232b,
    roughness: 0.50,
    metalness: 0.34
  });

  // Deeply shadowed eye-slit skin band (ONLY visible tucked inside the fukumen mask eye opening from front!)
  const matEyeShadowSkin = new THREE.MeshStandardMaterial({
    color: 0x6b5342,
    roughness: 0.84,
    metalness: 0.0
  });
  const matEyeDark = new THREE.MeshStandardMaterial({
    color: 0x0b0c10,
    roughness: 0.25,
    metalness: 0.15
  });

  // --- Woven Palm-Leaf Conical Hat Materials (Nón Lá / Kasa) ---
  const matHatOuter = new THREE.MeshStandardMaterial({
    map: tex.shinobiHatOuter.map,
    normalMap: tex.shinobiHatOuter.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.shinobiHatOuter.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.FrontSide
  });
  const matHatInner = new THREE.MeshStandardMaterial({
    map: tex.shinobiHatInner.map,
    normalMap: tex.shinobiHatInner.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: tex.shinobiHatInner.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.BackSide
  });
  const matBambooRim = new THREE.MeshStandardMaterial({
    color: 0x8f7344,
    normalMap: tex.shinobiHatOuter.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.84,
    metalness: 0.02
  });

  // --- Black Ninja Katana & Matte Lacquered Saya ---
  const matSayaBlack = new THREE.MeshStandardMaterial({
    color: 0x15171d,
    normalMap: tex.shinobiGunmetal.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.36,
    metalness: 0.26
  });
  const matBladeDark = new THREE.MeshStandardMaterial({
    color: 0xa2aebf,
    roughness: 0.20,
    metalness: 0.92
  });
  const matBladeEdge = new THREE.MeshStandardMaterial({
    color: 0xdfe8f5,
    roughness: 0.14,
    metalness: 0.96
  });
  const matGourd = new THREE.MeshStandardMaterial({
    color: 0xc25b32,
    roughness: 0.32,
    metalness: 0.12,
    emissive: 0x5c1a06,
    emissiveIntensity: 0.75
  });

  const flashMaterials = [matCotton, matWrap, matGunmetal];

  // --- Root -> Pelvis ---
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.85;
  root.add(pelvis);

  // Layered wide charcoal-slate waist sash (obi) + gunmetal front clasp + rear knot
  const obiMesh = new THREE.Mesh(
    makeLathe([[0.154, -0.095], [0.184, -0.02], [0.180, 0.06], [0.162, 0.11]], 18),
    matWrap
  );
  obiMesh.scale.set(1.06, 1, 0.80);
  obiMesh.castShadow = true;
  pelvis.add(obiMesh);

  // Slim dark gunmetal belt strap & front clasp accents catching rim light
  const beltCord = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.011, 7, 22), matLeatherDark);
  beltCord.rotation.x = Math.PI * 0.5;
  beltCord.scale.set(1.05, 0.80, 1);
  beltCord.position.y = 0.01;
  pelvis.add(beltCord);

  const frontClasp = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.036, 0.024), matGunmetal);
  frontClasp.position.set(0, 0.012, 0.144);
  pelvis.add(frontClasp);

  // Sculpted rear obi knot
  const obiKnot = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), matWrap);
  obiKnot.scale.set(1.35, 0.82, 0.75);
  obiKnot.position.set(0, 0.005, -0.148);
  obiKnot.castShadow = true;
  pelvis.add(obiKnot);

  // 2 multi-segment flowing black obi sash tails trailing smoothly behind the hips!
  const obiTails = [];
  for (const side of [-1, 1]) {
    const chain = [];
    let parent = pelvis;
    const segLens = [0.18, 0.17, 0.16];
    const segWidths = [0.068, 0.060, 0.044];
    for (let s = 0; s < 3; s++) {
      const seg = new THREE.Group();
      seg.position.set(
        s === 0 ? side * 0.046 : 0,
        s === 0 ? -0.01 : -segLens[s - 1] * 0.94,
        s === 0 ? -0.156 : -0.006
      );
      const clothGeo = new THREE.PlaneGeometry(segWidths[s], segLens[s], 2, 2);
      clothGeo.translate(0, -segLens[s] * 0.5, 0);
      const mesh = new THREE.Mesh(clothGeo, matWrap);
      mesh.castShadow = true;
      seg.add(mesh);
      parent.add(seg);
      chain.push(seg);
      parent = seg;
    }
    obiTails.push({ side, chain });
  }

  // 4 subtle matte-black lower tunic flaps smoothly draping over upper thighs
  const haoriFlaps = [];
  const flapAngles = [0.52, -0.52, Math.PI - 0.44, Math.PI + 0.44];
  for (let i = 0; i < flapAngles.length; i++) {
    const a = flapAngles[i];
    const fp = new THREE.Group();
    fp.position.set(Math.sin(a) * 0.172, -0.025, Math.cos(a) * 0.142);
    fp.rotation.y = a;
    const flapMesh = new THREE.Mesh(makeCurvedShell(0.175, 0.68, 0.22, 0.012, 8), matCotton);
    flapMesh.castShadow = true;
    fp.add(flapMesh);
    pelvis.add(fp);
    haoriFlaps.push(fp);
  }

  // Sleek matte-black lacquered hip scabbard (saya) angled cleanly along left hip (+X, zero hat/thigh clip!)
  const sayaGroup = new THREE.Group();
  sayaGroup.position.set(0.205, -0.045, -0.025);
  sayaGroup.rotation.set(-0.22, 0.16, 0.14);
  const sayaPts = [
    new THREE.Vector3(0, 0, 0.14),
    new THREE.Vector3(0, -0.012, -0.25),
    new THREE.Vector3(0, -0.032, -0.78)
  ];
  const sayaMesh = new THREE.Mesh(makeTaperedTube(sayaPts, 0.022, 0.016, 12, 8), matSayaBlack);
  sayaMesh.castShadow = true;
  sayaGroup.add(sayaMesh);
  const sageoWrap = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.008, 6, 12), matWrap);
  sageoWrap.position.set(0, -0.005, -0.04);
  sayaGroup.add(sageoWrap);
  const kojiriCap = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), matGunmetal);
  kojiriCap.position.set(0, -0.032, -0.78);
  sayaGroup.add(kojiriCap);
  pelvis.add(sayaGroup);

  // --- Spine -> Chest (Fitted Overlapping V-Collar Shinobi Tunic Uwagi + Wrapped Neck Scarf) ---
  const spine = new THREE.Group();
  spine.position.y = 0.08;
  pelvis.add(spine);

  const lowerTorso = new THREE.Mesh(
    makeLathe([[0.156, -0.02], [0.152, 0.08], [0.174, 0.20]], 16),
    matCotton
  );
  lowerTorso.scale.set(1.06, 1, 0.76);
  lowerTorso.castShadow = true;
  spine.add(lowerTorso);

  const chest = new THREE.Group();
  chest.position.y = 0.20;
  spine.add(chest);

  const upperTorso = new THREE.Mesh(
    makeLathe([[0.172, -0.02], [0.202, 0.10], [0.212, 0.21], [0.162, 0.27], [0.072, 0.29]], 16),
    matCotton
  );
  upperTorso.scale.set(1.10, 1, 0.74);
  upperTorso.castShadow = true;
  upperTorso.receiveShadow = true;
  chest.add(upperTorso);

  // Fitted overlapping V-collar shinobi tunic lapels (ribbed charcoal trim for clear front/chest folds)
  for (const side of [-1, 1]) {
    const lapelPts = [
      new THREE.Vector3(side * 0.076, 0.26, 0.02),
      new THREE.Vector3(side * 0.064, 0.18, 0.146),
      new THREE.Vector3(side * 0.014, 0.06, 0.154),
      new THREE.Vector3(-side * 0.036, -0.14, 0.134)
    ];
    const lapel = new THREE.Mesh(makeTaperedTube(lapelPts, 0.021, 0.017, 10, 6), matWrap);
    lapel.scale.set(1.0, 1.0, 0.55);
    chest.add(lapel);
  }

  // Wrapped charcoal-slate neck scarf encircling collar + 2 short dynamic rear tails emerging below hat rim!
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.034, 10, 22), matWrap);
  scarfCollar.rotation.x = Math.PI * 0.5 + 0.12;
  scarfCollar.scale.set(1.14, 0.96, 1.05);
  scarfCollar.position.set(0, 0.272, 0.008);
  scarfCollar.castShadow = true;
  chest.add(scarfCollar);

  const scarfKnot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), matWrap);
  scarfKnot.scale.set(1.25, 0.85, 0.85);
  scarfKnot.position.set(0, 0.258, -0.112);
  chest.add(scarfKnot);

  const scarfTails = [];
  for (const side of [-1, 1]) {
    const chain = [];
    let parent = chest;
    const segLens = [0.16, 0.15, 0.14];
    const segWidths = [0.062, 0.054, 0.036];
    for (let s = 0; s < 3; s++) {
      const seg = new THREE.Group();
      seg.position.set(
        s === 0 ? side * 0.038 : 0,
        s === 0 ? 0.250 : -segLens[s - 1] * 0.92,
        s === 0 ? -0.132 : -0.010
      );
      const geo = new THREE.BoxGeometry(segWidths[s], segLens[s], 0.010);
      geo.translate(0, -segLens[s] * 0.5, 0);
      const mesh = new THREE.Mesh(geo, matWrap);
      mesh.castShadow = true;
      seg.add(mesh);
      parent.add(seg);
      chain.push(seg);
      parent = seg;
    }
    scarfTails.push({ side, chain });
  }

  // --- Neck -> Wrapped Head Cowl (Zukin), Face Mask (Fukumen) & Woven Palm-Leaf Conical Hat ---
  const neck = new THREE.Group();
  neck.position.y = 0.28;
  chest.add(neck);

  // Fully wrapped matte-black neck cowl (zero bare neck skin!)
  const neckMesh = new THREE.Mesh(
    makeLathe([[0.068, -0.02], [0.058, 0.05], [0.062, 0.115]], 14),
    matCotton
  );
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.13;
  neck.add(head);

  // Full wrapped matte-black head cowl & sculpted jaw/cheek profile (zukin + fukumen)
  const cowlSkull = new THREE.Mesh(
    makeLathe([
      [0.001, -0.088],
      [0.054, -0.072],
      [0.088, -0.028],
      [0.108, 0.026],
      [0.112, 0.086],
      [0.096, 0.140],
      [0.048, 0.168],
      [0.001, 0.174]
    ], 18),
    matCotton
  );
  cowlSkull.scale.set(0.94, 1.0, 1.05);
  cowlSkull.castShadow = true;
  head.add(cowlSkull);

  // Contoured lower face mask (fukumen) wrapping cleanly over nose bridge, cheeks & jaw
  const fukumenMask = new THREE.Mesh(
    makeLathe([
      [0.046, -0.078],
      [0.088, -0.032],
      [0.110, 0.026],
      [0.096, 0.038]
    ], 16),
    matWrap
  );
  fukumenMask.scale.set(0.96, 1.0, 1.08);
  fukumenMask.castShadow = true;
  head.add(fukumenMask);

  // Subtle recessed eye slit visible ONLY when orbiting free camera to the front under the hat brim
  const eyeSlitBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.104, 0.106, 0.026, 16, 1, true, -0.58, 1.16),
    matEyeShadowSkin
  );
  eyeSlitBand.position.set(0, 0.048, 0.014);
  head.add(eyeSlitBand);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), matEyeDark);
    eye.scale.set(1.3, 0.72, 0.6);
    eye.position.set(side * 0.034, 0.049, 0.112);
    head.add(eye);
  }

  // Wrapped brow cowl band overhanging the eye slit cleanly
  const browWrap = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.018, 8, 22), matCotton);
  browWrap.rotation.x = Math.PI * 0.5 + 0.06;
  browWrap.scale.set(0.96, 1.07, 1.18);
  browWrap.position.set(0, 0.074, 0.004);
  head.add(browWrap);

  // --- WOVEN PALM-LEAF CONICAL HAT (Nón Lá / Kasa) — Seated snugly down over brow via hatPivot ---
  const hatPivot = new THREE.Group();
  hatPivot.position.set(0, 0.072, -0.002);
  head.add(hatPivot);

  // Smooth slightly convex cone profile (radius 0.33m, height 0.192m — NOT a sharp flat triangle!)
  const hatOuterPts = [
    [0.330, 0.000],
    [0.296, 0.029],
    [0.248, 0.065],
    [0.188, 0.105],
    [0.122, 0.144],
    [0.056, 0.176],
    [0.014, 0.190],
    [0.001, 0.192]
  ];
  const hatOuterMesh = new THREE.Mesh(makeLathe(hatOuterPts, 32), matHatOuter);
  hatOuterMesh.castShadow = true;
  hatOuterMesh.receiveShadow = true;
  hatPivot.add(hatOuterMesh);

  // Offset shaded inner underside shell (visible cleanly from low angles & mid-air jumps!)
  const hatInnerPts = [
    [0.326, 0.001],
    [0.292, 0.027],
    [0.244, 0.062],
    [0.184, 0.100],
    [0.118, 0.139],
    [0.052, 0.170],
    [0.012, 0.184],
    [0.001, 0.186]
  ];
  const hatInnerMesh = new THREE.Mesh(makeLathe(hatInnerPts, 32), matHatInner);
  hatPivot.add(hatInnerMesh);

  // Slender outer woven bamboo rim ring sealing the brim edge cleanly
  const bambooRim = new THREE.Mesh(new THREE.TorusGeometry(0.329, 0.009, 8, 36), matBambooRim);
  bambooRim.rotation.x = Math.PI * 0.5;
  bambooRim.position.y = 0.001;
  bambooRim.castShadow = true;
  hatPivot.add(bambooRim);

  // Small woven straw crown finial cap at apex
  const hatApex = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), matBambooRim);
  hatApex.scale.set(1.2, 0.55, 1.2);
  hatApex.position.y = 0.192;
  hatPivot.add(hatApex);

  // Interior woven bamboo head-ring cradle seated snugly around the wrapped skull (ZERO floating gap!)
  const headCradle = new THREE.Mesh(new THREE.TorusGeometry(0.113, 0.012, 8, 24), matBambooRim);
  headCradle.rotation.x = Math.PI * 0.5;
  headCradle.position.set(0, 0.046, 0.004);
  hatPivot.add(headCradle);

  // 4 slender interior bamboo support struts tying the crown cradle cleanly to the inner cone wall
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const strut = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(Math.cos(a) * 0.112, 0.048, Math.sin(a) * 0.112),
        new THREE.Vector3(Math.cos(a) * 0.235, 0.062, Math.sin(a) * 0.235)
      ], 0.006, 0.005, 5, 5),
      matBambooRim
    );
    hatPivot.add(strut);
  }

  // Symmetrical curved dark chin cords anchoring from interior cradle frame beneath the masked jaw
  for (const side of [-1, 1]) {
    const cordPts = [
      new THREE.Vector3(side * 0.112, 0.042, 0.018),
      new THREE.Vector3(side * 0.106, -0.036, 0.046),
      new THREE.Vector3(side * 0.064, -0.116, 0.050),
      new THREE.Vector3(0, -0.152, 0.034)
    ];
    const cordMesh = new THREE.Mesh(makeTaperedTube(cordPts, 0.0055, 0.005, 10, 6), matLeatherDark);
    hatPivot.add(cordMesh);
  }
  const chinKnot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), matLeatherDark);
  chinKnot.position.set(0, -0.152, 0.034);
  hatPivot.add(chinKnot);

  // Short dynamic rear tie-cord dangling from back of cradle under the brim
  const chinCordTail = new THREE.Group();
  chinCordTail.position.set(0, 0.036, -0.114);
  const rearCordMesh = new THREE.Mesh(
    makeTaperedTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.11, -0.025)], 0.005, 0.0035, 6, 5),
    matLeatherDark
  );
  chinCordTail.add(rearCordMesh);
  hatPivot.add(chinCordTail);

  // --- Clavicle -> UpperArm -> Elbow -> Forearm -> Wrist -> Hand (100% Wrapped Black/Charcoal + Bracers) ---
  function buildShinobiArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.10, 0.22, 0);
    chest.add(clavicle);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.132, -0.015, 0);
    clavicle.add(upperArm);

    // Sculpted shoulder dome + fitted matte-black shinobi upper sleeve
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), matCotton);
    shoulderCap.scale.set(1.04, 0.96, 1.0);
    shoulderCap.castShadow = true;
    upperArm.add(shoulderCap);

    const sleeve = new THREE.Mesh(
      makeLathe([[0.066, 0.0], [0.068, -0.10], [0.062, -0.22], [0.056, -0.27]], 12),
      matCotton
    );
    sleeve.castShadow = true;
    upperArm.add(sleeve);

    // Charcoal cuff tie binding sleeve cleanly into forearm wraps
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.009, 6, 14), matWrap);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.y = -0.26;
    upperArm.add(cuff);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    upperArm.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), matWrap);
    elbow.add(elbowCap);

    // Tight criss-crossed charcoal forearm wraps + slim contoured gunmetal bracer plate (kote)!
    const forearm = new THREE.Group();
    elbow.add(forearm);
    const forearmMesh = new THREE.Mesh(
      makeLathe([[0.052, 0.0], [0.056, -0.06], [0.047, -0.17], [0.037, -0.25]], 12),
      matWrap
    );
    forearmMesh.castShadow = true;
    forearm.add(forearmMesh);

    // Contoured brushed-gunmetal bracer plate along outer forearm catching subtle rim light
    const kotePlate = new THREE.Mesh(makeCurvedShell(0.056, 1.65, 0.19, 0.009, 8), matGunmetal);
    kotePlate.position.set(0, -0.04, 0);
    kotePlate.rotation.y = sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    kotePlate.castShadow = true;
    forearm.add(kotePlate);

    for (const ty of [-0.07, -0.19]) {
      const bracerTie = new THREE.Mesh(new THREE.TorusGeometry(ty === -0.07 ? 0.055 : 0.046, 0.0055, 5, 12), matLeatherDark);
      bracerTie.rotation.x = Math.PI * 0.5;
      bracerTie.position.y = ty;
      forearm.add(bracerTie);
    }

    const wrist = new THREE.Group();
    wrist.position.y = -0.255;
    forearm.add(wrist);
    // Fully wrapped dark wrist & gripping hand (ZERO bare skin!)
    const wristCap = new THREE.Mesh(new THREE.SphereGeometry(0.037, 8, 8), matWrap);
    wrist.add(wristCap);

    const hand = buildGrippingHand(matWrap, matLeatherDark, true);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildShinobiArm(true);
  const armL = buildShinobiArm(false);

  // Healing gourd held in left hand while drinking (preserved untouched)
  const gourdMesh = new THREE.Group();
  const gourdBody = new THREE.Mesh(
    makeLathe([[0.001, -0.075], [0.062, -0.04], [0.052, 0.01], [0.025, 0.042], [0.042, 0.078], [0.016, 0.115], [0.001, 0.12]], 12),
    matGourd
  );
  gourdMesh.add(gourdBody);
  gourdMesh.position.set(0, -0.02, 0.065);
  gourdMesh.visible = false;
  armL.hand.add(gourdMesh);

  // --- Black Ninja Katana (EXACT weaponPivot, bladeBase, bladeTip preserved for hitboxes & trails!) ---
  const weaponPivot = new THREE.Group();
  armR.hand.add(weaponPivot);

  const katanaMount = new THREE.Group();
  katanaMount.rotation.x = Math.PI; // blade extends seamlessly along forearm -Y
  weaponPivot.add(katanaMount);

  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.27, 10), matLeatherDark);
  hilt.position.y = -0.09;
  katanaMount.add(hilt);
  // Black diamond-wrapped tsuka-ito cord rings
  for (let w = 0; w < 6; w++) {
    const wr = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.0045, 5, 10), matWrap);
    wr.rotation.x = Math.PI * 0.5;
    wr.position.y = -0.20 + w * 0.042;
    katanaMount.add(wr);
  }
  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.019, 0.022, 10), matGunmetal);
  pommel.position.y = -0.228;
  katanaMount.add(pommel);

  // Dark gunmetal square/oval shinobi tsuba guard
  const tsuba = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.012, 0.092), matGunmetal);
  tsuba.position.y = 0.048;
  katanaMount.add(tsuba);

  // Honed dark-tempered steel katana blade + crisp catching edge highlight
  const bladeMesh = new THREE.Mesh(createBeveledBladeGeo(0.88, 0.036, 0.024, 0.036), matBladeDark);
  bladeMesh.position.y = 0.055;
  bladeMesh.castShadow = true;
  katanaMount.add(bladeMesh);

  const edgeStrip = new THREE.Mesh(createBeveledBladeGeo(0.86, 0.010, 0.006, 0.036), matBladeEdge);
  edgeStrip.position.set(0, 0.062, 0.013);
  katanaMount.add(edgeStrip);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  katanaMount.add(weaponHilt);
  const bladeBase = new THREE.Object3D();
  bladeBase.position.set(0, 0.10, 0);
  katanaMount.add(bladeBase);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 0.94, -0.036);
  katanaMount.add(bladeTip);

  // HDR additive hilt glint sprite (preserved untouched)
  const glintMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(2.2, 1.65, 0.65),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glintSprite = new THREE.Sprite(glintMat);
  glintSprite.position.set(0, 0.16, 0);
  glintSprite.scale.set(0.75, 0.75, 1);
  katanaMount.add(glintSprite);

  // --- Articulated Legs: Matte-Black Tattsuke-Bakama, Kyahan Calf Wraps, Shin Plates & Jikatabi Boots ---
  const hakamaPanels = [];
  function buildShinobiLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.115, -0.04, 0);
    pelvis.add(thigh);

    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.104, 10, 8), matCotton);
    thigh.add(hipCap);

    // Wide pleated upper shinobi trousers (tattsuke-bakama) tapering neatly into knee wraps
    const thighCore = new THREE.Mesh(
      makeLathe([[0.108, 0.0], [0.128, -0.16], [0.132, -0.34], [0.074, -0.43]], 12),
      matCotton
    );
    thighCore.castShadow = true;
    thighCore.receiveShadow = true;
    thigh.add(thighCore);

    const panelAngles = [0, sign * 1.15, Math.PI];
    for (const pa of panelAngles) {
      const pp = new THREE.Group();
      pp.position.set(Math.sin(pa) * 0.042, -0.02, Math.cos(pa) * 0.042);
      pp.rotation.y = pa;
      const pMesh = new THREE.Mesh(makeCurvedShell(0.126, 1.32, 0.39, 0.014, 8), matCotton);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      pp.add(pMesh);
      thigh.add(pp);
      hakamaPanels.push(pp);
    }

    const knee = new THREE.Group();
    knee.position.y = -0.43;
    thigh.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), matWrap);
    knee.add(kneeCap);

    // Tight charcoal-slate calf wraps (kyahan) + subtle brushed-gunmetal shin accent plate (suneate)!
    const shin = new THREE.Group();
    knee.add(shin);
    const calfMesh = new THREE.Mesh(
      makeLathe([[0.064, 0.0], [0.072, -0.09], [0.062, -0.22], [0.045, -0.35], [0.043, -0.38]], 12),
      matWrap
    );
    calfMesh.castShadow = true;
    shin.add(calfMesh);

    const shinPlate = new THREE.Mesh(makeCurvedShell(0.066, 1.25, 0.24, 0.008, 8), matGunmetal);
    shinPlate.position.set(0, -0.06, 0.006);
    shinPlate.castShadow = true;
    shin.add(shinPlate);

    for (const ty of [-0.05, -0.17, -0.29]) {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(ty === -0.29 ? 0.051 : 0.066, 0.006, 5, 12), matLeatherDark);
      tie.rotation.x = Math.PI * 0.5;
      tie.position.y = ty;
      shin.add(tie);
    }

    const ankle = new THREE.Group();
    ankle.position.y = -0.38;
    shin.add(ankle);
    // Fully covered dark ankle (zero bare ankle skin!)
    const ankleCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), matLeatherDark);
    ankle.add(ankleCap);

    const foot = new THREE.Group();
    ankle.add(foot);

    // Sleek all-black split-toe shinobi boots (jikatabi) with reinforced sole & gunmetal ankle clasp
    const bootMid = new THREE.Mesh(
      makeLathe([[0.01, -0.048], [0.050, -0.040], [0.050, -0.018], [0.042, 0.002], [0.01, 0.008]], 10),
      matLeatherDark
    );
    bootMid.scale.set(0.92, 0.90, 1.65);
    bootMid.position.set(0, -0.012, 0.024);
    bootMid.castShadow = true;
    foot.add(bootMid);

    // Sculpted split-toe front lobes (distinctive tabi silhouette!)
    const bigToe = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.036, 4, 6), matLeatherDark);
    bigToe.rotation.x = Math.PI * 0.5;
    bigToe.position.set(-sign * 0.021, -0.034, 0.118);
    foot.add(bigToe);

    const outerToes = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.038, 4, 6), matLeatherDark);
    outerToes.rotation.x = Math.PI * 0.5;
    outerToes.position.set(sign * 0.019, -0.034, 0.112);
    foot.add(outerToes);

    const ankleClasp = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.007, 6, 12), matGunmetal);
    ankleClasp.rotation.x = Math.PI * 0.5;
    ankleClasp.position.set(0, 0.002, 0);
    foot.add(ankleClasp);

    return { thigh, knee, shin, ankle, foot };
  }

  const legR = buildShinobiLeg(true);
  const legL = buildShinobiLeg(false);

  scene.add(root);

  // Grounded drop-shadow disc pinned directly at y = 0.022 while airborne (preserved untouched)
  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.65, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'shinobi',
    gripMode: '1h',
    root, pelvis, spine, chest, neck, head, hatPivot,
    armR, armL, legR, legL,
    weaponPivot, weaponHilt, bladeBase, bladeTip,
    glintSprite, glintMat, gourdMesh,
    scarfTails, obiTails, chinCordTail,
    haoriFlaps, hakamaPanels, dropShadow,
    flashMaterials
  };
}

/* ==========================================================================
   2. Boss #1 — The Horned Gale, Kuroda (2.45 m, Imposing Sculpted Samurai)
   ========================================================================== */
export function createKurodaModel(scene) {
  const tex = getTextures();

  const matIron = new THREE.MeshStandardMaterial({
    map: tex.kurodaArmor.map,
    normalMap: tex.kurodaArmor.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.kurodaArmor.roughnessMap,
    metalness: 0.78,
    roughness: 0.36
  });
  const matIronDark = new THREE.MeshStandardMaterial({
    color: 0x161920,
    normalMap: tex.kurodaArmor.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    metalness: 0.72,
    roughness: 0.44
  });
  const matCrimson = new THREE.MeshStandardMaterial({
    color: 0x9b1c22,
    normalMap: tex.shinobiCotton.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    metalness: 0.24,
    roughness: 0.36
  });
  const matGold = new THREE.MeshStandardMaterial({
    map: tex.kurodaGold.map,
    normalMap: tex.kurodaGold.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.kurodaGold.roughnessMap,
    metalness: 0.88,
    roughness: 0.24
  });
  const matBlade = new THREE.MeshStandardMaterial({
    color: 0xe2eaf4,
    metalness: 0.94,
    roughness: 0.16
  });
  // HDR eye slits (blooms subtly in Phase 2 when brightness > 1.0!)
  const matEye = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.85, 0.94, 1.05),
    toneMapped: false
  });

  const flashMaterials = [matIron, matCrimson];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 1.18;
  root.add(pelvis);

  // Sculpted armored waist + crimson obi wrap
  const waistMesh = new THREE.Mesh(
    makeLathe([[0.25, -0.10], [0.29, -0.02], [0.28, 0.08], [0.26, 0.12]], 16),
    matCrimson
  );
  waistMesh.scale.set(1.12, 1, 0.82);
  waistMesh.castShadow = true;
  pelvis.add(waistMesh);

  // 6 Articulated Crimson-Laced Kusazuri Skirt Tassets (curved overlapping shells!)
  const kusazuriTassets = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(ang) * 0.27, -0.05, Math.cos(ang) * 0.22);
    pivot.rotation.y = ang;

    // 3 overlapping lamellar tiers per tasset panel
    for (let tier = 0; tier < 3; tier++) {
      const shell = new THREE.Mesh(makeCurvedShell(0.26 + tier * 0.015, 0.90, 0.155, 0.026, 8), matIron);
      shell.position.set(0, -tier * 0.145, tier * 0.012);
      shell.castShadow = true;
      pivot.add(shell);

      const lace = new THREE.Mesh(makeCurvedShell(0.265 + tier * 0.015, 0.91, 0.032, 0.028, 8), matCrimson);
      lace.position.set(0, -tier * 0.145 - 0.13, tier * 0.014);
      pivot.add(lace);
    }
    pelvis.add(pivot);
    kusazuriTassets.push({ pivot, baseAngle: ang });
  }

  // Twin dynamic crimson waist obi tassels
  const obiTassels = [];
  for (const side of [-1, 1]) {
    const tp = new THREE.Group();
    tp.position.set(side * 0.13, -0.04, 0.24);
    const cord = new THREE.Mesh(
      makeTaperedTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(side * 0.03, -0.24, 0.02), new THREE.Vector3(side * 0.01, -0.48, 0.0)], 0.026, 0.018, 8, 6),
      matCrimson
    );
    tp.add(cord);
    pelvis.add(tp);
    obiTassels.push(tp);
  }

  // --- Long Hip-Mounted Black-and-Red Lacquered Saya Scabbard (+X left hip) ---
  const sayaGroup = new THREE.Group();
  sayaGroup.position.set(0.35, -0.02, 0.06);
  sayaGroup.rotation.set(-0.20, 0.16, 0.12);
  const sayaPts = [
    new THREE.Vector3(0, 0, 0.20),
    new THREE.Vector3(0, -0.03, -0.95),
    new THREE.Vector3(0, -0.14, -2.18)
  ];
  const sayaMesh = new THREE.Mesh(makeTaperedTube(sayaPts, 0.036, 0.026, 14, 10), matIronDark);
  sayaMesh.castShadow = true;
  sayaGroup.add(sayaMesh);

  const sayaBand = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.24, 12), matCrimson);
  sayaBand.rotation.x = Math.PI * 0.5;
  sayaBand.position.z = -0.08;
  sayaGroup.add(sayaBand);
  const sayaMouth = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.011, 8, 14), matGold);
  sayaMouth.position.z = 0.20;
  sayaGroup.add(sayaMouth);

  // Sheathed ōdachi hilt visible during Lightning Iai Draw crouch
  const sheathedHiltGroup = new THREE.Group();
  sheathedHiltGroup.position.set(0, 0, 0.24);
  const shTsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.020, 16), matGold);
  shTsuba.rotation.x = Math.PI * 0.5;
  sheathedHiltGroup.add(shTsuba);
  const shGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.023, 0.56, 10), matCrimson);
  shGrip.rotation.x = Math.PI * 0.5;
  shGrip.position.z = 0.29;
  sheathedHiltGroup.add(shGrip);
  sheathedHiltGroup.visible = false;
  sayaGroup.add(sheathedHiltGroup);

  // World-space lightning anchor points on scabbard
  const sayaStart = new THREE.Object3D();
  sayaStart.position.set(0, 0, 0.22);
  sayaGroup.add(sayaStart);
  const sayaEnd = new THREE.Object3D();
  sayaEnd.position.set(0, -0.14, -2.12);
  sayaGroup.add(sayaEnd);

  // HDR white-gold cross-flash at scabbard mouth (exact 0.24s pre-launch Iai flash!)
  const hiltFlashMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(2.8, 2.4, 1.35),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const hiltFlashSprite = new THREE.Sprite(hiltFlashMat);
  hiltFlashSprite.position.set(0, 0, 0.26);
  hiltFlashSprite.scale.set(1.8, 1.8, 1);
  sayaGroup.add(hiltFlashSprite);
  pelvis.add(sayaGroup);

  // --- Spine -> Sculpted Broad Dō Cuirass Chest ---
  const spine = new THREE.Group();
  spine.position.y = 0.10;
  pelvis.add(spine);

  const lowerAb = new THREE.Mesh(
    makeLathe([[0.255, -0.02], [0.25, 0.12], [0.28, 0.24]], 16),
    matIron
  );
  lowerAb.scale.set(1.12, 1, 0.80);
  lowerAb.castShadow = true;
  spine.add(lowerAb);

  const chest = new THREE.Group();
  chest.position.y = 0.24;
  spine.add(chest);

  // Sculpted anatomically tapered samurai dō cuirass
  const cuirass = new THREE.Mesh(
    makeLathe([
      [0.278, -0.02],
      [0.325, 0.14],
      [0.355, 0.29],
      [0.315, 0.39],
      [0.14, 0.43]
    ], 18),
    matIron
  );
  cuirass.scale.set(1.16, 1, 0.78);
  cuirass.castShadow = true;
  cuirass.receiveShadow = true;
  chest.add(cuirass);

  // Sculpted crimson shoulder/chest lacing cords
  const chestCord = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 20), matCrimson);
  chestCord.rotation.x = Math.PI * 0.5;
  chestCord.scale.set(1.16, 0.80, 1);
  chestCord.position.y = 0.24;
  chest.add(chestCord);

  const chestTarget = new THREE.Object3D();
  chestTarget.position.set(0, 0.16, 0.30);
  chest.add(chestTarget);

  // --- Neck -> Detailed Kabuto Helmet, Layered Shikoro, Fanged Menpo Mask & Sweeping Kuwagata Horns ---
  const neck = new THREE.Group();
  neck.position.y = 0.42;
  chest.add(neck);

  const gorget = new THREE.Mesh(
    makeLathe([[0.17, -0.02], [0.14, 0.06], [0.125, 0.13]], 14),
    matIronDark
  );
  neck.add(gorget);

  const head = new THREE.Group();
  head.position.y = 0.18;
  neck.add(head);

  // Sculpted fanged iron Menpo face mask
  const menpo = new THREE.Mesh(
    makeLathe([
      [0.01, -0.105],
      [0.095, -0.085],
      [0.135, -0.02],
      [0.145, 0.05],
      [0.132, 0.10]
    ], 14),
    matIronDark
  );
  menpo.scale.set(0.94, 1, 1.06);
  menpo.castShadow = true;
  head.add(menpo);

  // Sculpted crimson menpo jaw rim & fangs
  const jawRim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.016, 6, 16, Math.PI), matCrimson);
  jawRim.rotation.x = Math.PI * 0.5 + 0.18;
  jawRim.position.set(0, -0.055, 0.02);
  head.add(jawRim);
  for (const side of [-1, 1]) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.036, 5), matGold);
    fang.position.set(side * 0.048, -0.035, 0.145);
    fang.rotation.x = 0.2;
    head.add(fang);
  }

  // Recessed glowing HDR slanted eye slits
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.022), matEye);
  eyeL.position.set(0.050, 0.030, 0.148);
  eyeL.rotation.z = 0.24;
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.022), matEye);
  eyeR.position.set(-0.050, 0.030, 0.148);
  eyeR.rotation.z = -0.24;
  head.add(eyeL, eyeR);

  // Sculpted domed Kabuto helmet (LatheGeometry + embossed ridge ribs)
  const kabutoDome = new THREE.Mesh(
    makeLathe([
      [0.188, 0.052],
      [0.184, 0.115],
      [0.152, 0.182],
      [0.088, 0.228],
      [0.024, 0.242],
      [0.001, 0.244]
    ], 18),
    matIron
  );
  kabutoDome.scale.set(1.02, 1.0, 1.08);
  kabutoDome.castShadow = true;
  head.add(kabutoDome);

  // Crimson-trimmed curved visor (mabizashi)
  const visor = new THREE.Mesh(makeCurvedShell(0.19, 1.65, 0.055, 0.022, 12), matCrimson);
  visor.position.set(0, 0.088, 0.025);
  visor.rotation.x = -0.35;
  head.add(visor);

  // Layered flared armored shikoro neck guard (3 overlapping curved shells!)
  for (let tier = 0; tier < 3; tier++) {
    const sh = new THREE.Mesh(
      makeCurvedShell(0.195 + tier * 0.034, 3.65, 0.075, 0.022, 14),
      tier === 2 ? matCrimson : matIron
    );
    sh.rotation.y = Math.PI;
    sh.position.set(0, 0.055 - tier * 0.068, -0.015 - tier * 0.012);
    sh.castShadow = true;
    head.add(sh);
  }

  // Ornate gold helmet emblem (maedate) + Sleek Sweeping Kuwagata Gold Horns (tapered TubeGeometry!)
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 1), matGold);
  crest.scale.set(1, 1.35, 0.45);
  crest.position.set(0, 0.125, 0.188);
  head.add(crest);

  for (const side of [-1, 1]) {
    const hornPts = [
      new THREE.Vector3(side * 0.048, 0.12, 0.182),
      new THREE.Vector3(side * 0.21, 0.22, 0.235),
      new THREE.Vector3(side * 0.34, 0.42, 0.155),
      new THREE.Vector3(side * 0.26, 0.64, 0.035),
      new THREE.Vector3(side * 0.18, 0.72, -0.02)
    ];
    const hornMesh = new THREE.Mesh(makeTaperedTube(hornPts, 0.032, 0.005, 18, 9), matGold);
    hornMesh.castShadow = true;
    head.add(hornMesh);
  }

  // --- Clavicle -> Independently Hinged Ō-Sode -> UpperArm -> Elbow -> Forearm -> Wrist -> Hand ---
  const oSode = [];
  function buildKurodaArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.16, 0.34, 0);
    chest.add(clavicle);

    // Independently hinged multi-lame curved Ō-Sode shoulder plate (bounces when sword lifts!)
    const sodePivot = new THREE.Group();
    sodePivot.position.set(sign * 0.26, 0.05, 0);
    sodePivot.rotation.y = sign * Math.PI * 0.5;
    for (let tier = 0; tier < 4; tier++) {
      const lame = new THREE.Mesh(
        makeCurvedShell(0.24 + tier * 0.012, 1.15, 0.11, 0.028, 9),
        matIron
      );
      lame.position.set(0, -tier * 0.098, tier * 0.014);
      lame.castShadow = true;
      sodePivot.add(lame);
      if (tier === 3 || tier === 1) {
        const cord = new THREE.Mesh(makeCurvedShell(0.246 + tier * 0.012, 1.16, 0.024, 0.028, 9), matCrimson);
        cord.position.set(0, -tier * 0.098 - 0.088, tier * 0.016);
        sodePivot.add(cord);
      }
    }
    clavicle.add(sodePivot);
    oSode.push({ pivot: sodePivot, sign });

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.25, -0.03, 0);
    clavicle.add(upperArm);

    const shSphere = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), matIronDark);
    upperArm.add(shSphere);

    const bicep = new THREE.Mesh(
      makeLathe([[0.098, 0.0], [0.104, -0.14], [0.090, -0.34], [0.078, -0.41]], 12),
      matIronDark
    );
    bicep.castShadow = true;
    upperArm.add(bicep);

    const elbow = new THREE.Group();
    elbow.position.y = -0.41;
    upperArm.add(elbow);

    const elbowGuard = new THREE.Mesh(new THREE.SphereGeometry(0.086, 10, 8), matIron);
    elbow.add(elbowGuard);

    // Sculpted armored gauntlet (kote)
    const forearm = new THREE.Group();
    elbow.add(forearm);
    const kote = new THREE.Mesh(
      makeLathe([[0.086, 0.0], [0.092, -0.10], [0.076, -0.28], [0.064, -0.39]], 12),
      matIron
    );
    kote.castShadow = true;
    forearm.add(kote);
    const koteTrim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 12), matCrimson);
    koteTrim.rotation.x = Math.PI * 0.5;
    koteTrim.position.y = -0.29;
    forearm.add(koteTrim);

    const wrist = new THREE.Group();
    wrist.position.y = -0.40;
    forearm.add(wrist);

    const hand = buildGrippingHand(matIronDark, matIron, true);
    hand.scale.setScalar(1.38);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildKurodaArm(true);
  const armL = buildKurodaArm(false);

  // --- Massive Curved Beveled Ōdachi (~2.8 m total!) ---
  const weaponPivot = new THREE.Group();
  armR.hand.add(weaponPivot);

  const odachiGroup = new THREE.Group();
  odachiGroup.rotation.x = Math.PI; // blade extends seamlessly along forearm -Y
  weaponPivot.add(odachiGroup);

  const oHilt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.56, 10), matIronDark);
  oHilt.position.y = -0.17;
  odachiGroup.add(oHilt);
  for (let w = 0; w < 6; w++) {
    const wr = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 5, 10), matCrimson);
    wr.rotation.x = Math.PI * 0.5;
    wr.position.y = -0.40 + w * 0.095;
    odachiGroup.add(wr);
  }
  const oTsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.018, 16), matGold);
  oTsuba.position.y = 0.11;
  odachiGroup.add(oTsuba);
  const oPommel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.045, 10), matGold);
  oPommel.position.y = -0.46;
  odachiGroup.add(oPommel);

  // 2.24 m curved beveled blade (~2.80 m overall with 0.56 m hilt)
  const oBlade = new THREE.Mesh(createBeveledBladeGeo(2.24, 0.070, 0.044, 0.145), matBlade);
  oBlade.position.y = 0.12;
  oBlade.castShadow = true;
  odachiGroup.add(oBlade);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  odachiGroup.add(weaponHilt);
  const bladeBase = new THREE.Object3D();
  bladeBase.position.set(0, 0.24, 0);
  odachiGroup.add(bladeBase);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 2.34, -0.145);
  odachiGroup.add(bladeTip);
  const secondaryGripAnchor = new THREE.Object3D();
  secondaryGripAnchor.position.set(0, -0.32, 0);
  odachiGroup.add(secondaryGripAnchor);
  odachiGroup.userData.offHandGrip = secondaryGripAnchor;

  // HDR blade telegraph glint sprite (blooms cleanly on wind-ups & perilous red thrusts!)
  const glintMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(2.4, 2.4, 2.5),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glintSprite = new THREE.Sprite(glintMat);
  glintSprite.position.set(0, 1.05, 0);
  glintSprite.scale.set(1.35, 1.35, 1);
  odachiGroup.add(glintSprite);

  // --- Articulated Armored Legs (Sculpted Thighs, Poleyn Knee Cops, Suneate Greaves, Iron Sandals) ---
  function buildKurodaLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.18, -0.05, 0);
    pelvis.add(thigh);

    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), matIronDark);
    thigh.add(hipCap);

    const thighMesh = new THREE.Mesh(
      makeLathe([[0.145, 0.0], [0.175, -0.22], [0.165, -0.46], [0.122, -0.56]], 12),
      matIronDark
    );
    thighMesh.castShadow = true;
    thigh.add(thighMesh);

    const knee = new THREE.Group();
    knee.position.y = -0.56;
    thigh.add(knee);

    // Sculpted iron knee cop (poleyn)
    const kneeCop = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), matIron);
    kneeCop.scale.set(0.95, 1.15, 1.1);
    kneeCop.position.z = 0.035;
    kneeCop.castShadow = true;
    knee.add(kneeCop);

    // Sculpted anatomical armored greave (suneate)
    const shin = new THREE.Group();
    knee.add(shin);
    const greave = new THREE.Mesh(
      makeLathe([[0.105, 0.0], [0.118, -0.14], [0.098, -0.34], [0.076, -0.51], [0.072, -0.54]], 12),
      matIron
    );
    greave.castShadow = true;
    shin.add(greave);

    const ankle = new THREE.Group();
    ankle.position.y = -0.54;
    shin.add(ankle);

    const foot = new THREE.Group();
    ankle.add(foot);
    const ironSandal = new THREE.Mesh(
      makeLathe([[0.01, -0.07], [0.08, -0.06], [0.085, -0.035], [0.072, -0.015], [0.01, -0.01]], 10),
      matIronDark
    );
    ironSandal.scale.set(0.95, 0.95, 2.15);
    ironSandal.position.set(0, -0.012, 0.07);
    ironSandal.castShadow = true;
    foot.add(ironSandal);

    return { thigh, knee, shin, ankle, foot };
  }

  const legR = buildKurodaLeg(true);
  const legL = buildKurodaLeg(false);

  scene.add(root);

  // Grounded tracking drop-shadow disc pinned at y = 0.022 beneath Kuroda during parabolic leaps!
  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.85),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.72, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'kuroda',
    gripMode: '2h',
    root, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot, weaponMount: odachiGroup, odachiGroup, weaponHilt, bladeBase, bladeTip, secondaryGripAnchor,
    sheathedHiltGroup, sayaStart, sayaEnd,
    hiltFlashSprite, hiltFlashMat,
    glintSprite, glintMat, matEye,
    oSode, kusazuriTassets, obiTassels, chestTarget,
    dropShadow,
    flashMaterials,
    setSheathed(sheathed) {
      odachiGroup.visible = !sheathed;
      sheathedHiltGroup.visible = !!sheathed;
    }
  };
}

/* ==========================================================================
   3. Boss #2 — White Snake (2.35 m, Dark Metal Mask, Ivory Hood & Cloak,
      Gold-Silver Embroidery, Filigree Belt & 3.1 m Dark-Magic Great Scythe)
   ========================================================================== */
export function createWhiteSnakeModel(scene) {
  const tex = getTextures();

  // Weathered ash-ivory linen (controlled luminance so white cloak NEVER clips bloom!)
  const matLinen = new THREE.MeshStandardMaterial({
    color: 0xcac6bc,
    map: tex.whiteSnakeLinen.map,
    normalMap: tex.whiteSnakeLinen.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.whiteSnakeLinen.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.42,
    side: THREE.DoubleSide
  });
  const matLinenShadow = new THREE.MeshStandardMaterial({
    color: 0xa6a29a,
    normalMap: tex.whiteSnakeLinen.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.36,
    side: THREE.DoubleSide
  });
  const matTrim = new THREE.MeshStandardMaterial({
    map: tex.whiteSnakeTrim.map,
    normalMap: tex.whiteSnakeTrim.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.62,
    metalness: 0.28,
    side: THREE.DoubleSide
  });
  // Oxidized dark gunmetal-iron face mask & ornate waist filigree belt
  const matMask = new THREE.MeshStandardMaterial({
    map: tex.whiteSnakeMask.map,
    normalMap: tex.whiteSnakeMask.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: tex.whiteSnakeMask.roughnessMap,
    roughness: 0.34,
    metalness: 0.86
  });
  const matFiligree = new THREE.MeshStandardMaterial({
    color: 0x32363f,
    normalMap: tex.whiteSnakeMask.normalMap,
    roughness: 0.36,
    metalness: 0.88
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xa89258,
    roughness: 0.34,
    metalness: 0.82
  });
  const matSocketBlack = new THREE.MeshBasicMaterial({ color: 0x05030a });
  // Tiny HDR pinpoint pale violet-white glint flickering ONLY during dark-magic telegraphs!
  const matEye = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.0, 0.0, 0.0),
    transparent: true,
    opacity: 0.0,
    toneMapped: false
  });
  const matBoot = new THREE.MeshStandardMaterial({
    color: 0x1e2026,
    roughness: 0.65,
    metalness: 0.22
  });
  // Scythe shaft & obsidian-steel crescent blade with dark-violet inner bevel emissive!
  const matShaft = new THREE.MeshStandardMaterial({
    color: 0x1c1d24,
    roughness: 0.42,
    metalness: 0.72
  });
  const matGrip = new THREE.MeshStandardMaterial({
    color: 0x262028,
    roughness: 0.82,
    metalness: 0.08
  });
  const matScytheCore = new THREE.MeshStandardMaterial({
    color: 0x12061e,
    roughness: 0.18,
    metalness: 0.92,
    emissive: 0x2a0f4d,
    emissiveIntensity: 0.45
  });
  const scytheGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x7a3bff).multiplyScalar(1.35),
    transparent: true,
    opacity: 0.82,
    toneMapped: false,
    side: THREE.DoubleSide
  });
  // Phase II Articulated Serpent Tail Materials (bone-ivory dorsal #DCDAD3 -> obsidian-violet ventral #241E2E)
  const matSerpentScale = new THREE.MeshStandardMaterial({
    map: tex.serpentScale.map,
    normalMap: tex.serpentScale.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.serpentScale.roughnessMap,
    roughness: 0.56,
    metalness: 0.16,
    envMapIntensity: 0.55
  });
  const matSerpentFin = new THREE.MeshStandardMaterial({
    color: 0x261d36,
    roughness: 0.42,
    metalness: 0.48,
    emissive: 0x1a0b2e,
    emissiveIntensity: 0.35
  });
  const matBoneHorn = new THREE.MeshStandardMaterial({
    color: 0xd8d3c6,
    roughness: 0.62,
    metalness: 0.08
  });

  const flashMaterials = [matLinen, matLinenShadow, matMask, matSerpentScale];

  const root = new THREE.Group();
  // Dynamic towering scale: Phase 1 = 2.95 m (1.255x) -> Phase 2 = 3.65 m (1.553x, ~4.8 m scythe!)
  const rigScaleGroup = new THREE.Group();
  rigScaleGroup.scale.setScalar(2.95 / 2.35);
  root.add(rigScaleGroup);

  const pelvis = new THREE.Group();
  pelvis.position.y = 1.15;
  rigScaleGroup.add(pelvis);

  // Legs + inner skirt wrapped in legsGroup so Phase II smoothly parts/hides them into the snake body!
  const legsGroup = new THREE.Group();
  pelvis.add(legsGroup);

  // Inner dark tunic skirt cylinder beneath flowing ivory panels
  const underRobe = new THREE.Mesh(
    makeLathe([[0.19, -0.02], [0.24, -0.35], [0.30, -0.82]], 16),
    matLinenShadow
  );
  underRobe.scale.set(1.04, 1, 0.88);
  underRobe.castShadow = true;
  legsGroup.add(underRobe);

  // Ornate dark-metal filigree waist belt + front medallion clasp
  const belt = new THREE.Mesh(
    makeLathe([[0.185, -0.055], [0.212, 0.0], [0.205, 0.075], [0.184, 0.105]], 20),
    matFiligree
  );
  belt.scale.set(1.08, 1, 0.84);
  belt.castShadow = true;
  pelvis.add(belt);

  const beltMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.024, 8), matBrass);
  beltMedallion.rotation.x = Math.PI * 0.5;
  beltMedallion.position.set(0, 0.02, 0.178);
  pelvis.add(beltMedallion);

  const medallionCore = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), matFiligree);
  medallionCore.position.set(0, 0.02, 0.190);
  pelvis.add(medallionCore);

  // 8 articulated ivory-white lower cloak panels swirling dynamically on 720° spins & glides!
  const cloakPanels = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * 0.205, -0.02, Math.cos(a) * 0.165);
    pivot.rotation.y = a;
    const len = (i === 4 ? 1.12 : (i === 3 || i === 5 ? 1.06 : 0.96));
    const panel = new THREE.Mesh(
      makeCurvedShell(0.22, 0.72, len, 0.016, 8),
      i === 0 ? matTrim : matLinen
    );
    panel.castShadow = true;
    panel.receiveShadow = true;
    pivot.add(panel);
    pelvis.add(pivot);
    cloakPanels.push({ pivot, baseAngle: a, idx: i });
  }

  // Spine -> Chest (Slender-yet-regal draped robe + gold/silver embroidered chest panel)
  const spine = new THREE.Group();
  spine.position.y = 0.09;
  pelvis.add(spine);

  const lowerTorso = new THREE.Mesh(
    makeLathe([[0.175, -0.02], [0.168, 0.12], [0.196, 0.28]], 16),
    matLinen
  );
  lowerTorso.scale.set(1.06, 1, 0.80);
  lowerTorso.castShadow = true;
  spine.add(lowerTorso);

  const chest = new THREE.Group();
  chest.position.y = 0.27;
  spine.add(chest);

  const upperTorso = new THREE.Mesh(
    makeLathe([[0.194, -0.02], [0.236, 0.14], [0.248, 0.26], [0.178, 0.34], [0.088, 0.36]], 18),
    matLinen
  );
  upperTorso.scale.set(1.12, 1, 0.80);
  upperTorso.castShadow = true;
  upperTorso.receiveShadow = true;
  chest.add(upperTorso);

  // Solemn pale-gold / antique-silver embroidered chest panel (stole)
  const chestPanel = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.62, 0.026), matTrim);
  chestPanel.position.set(0, 0.02, 0.192);
  chestPanel.rotation.x = -0.05;
  chest.add(chestPanel);

  // Draped ivory shoulder mantle hugging upper chest & flowing cleanly down back
  const mantle = new THREE.Mesh(
    makeCurvedShell(0.265, Math.PI * 1.02, 0.34, 0.022, 14),
    matLinen
  );
  mantle.position.set(0, 0.30, -0.02);
  mantle.rotation.y = Math.PI;
  mantle.castShadow = true;
  chest.add(mantle);

  // Neck -> Sculpted Calm Dark Metal Face Mask & Deep Overhanging Ivory Draped Hood
  const neck = new THREE.Group();
  neck.position.y = 0.35;
  chest.add(neck);

  const neckCollar = new THREE.Mesh(
    makeLathe([[0.095, -0.02], [0.072, 0.06], [0.078, 0.13]], 14),
    matLinenShadow
  );
  neck.add(neckCollar);

  const head = new THREE.Group();
  head.position.y = 0.15;
  neck.add(head);

  // Shadowed inner head core inside hood
  const skullCore = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), matSocketBlack);
  skullCore.scale.set(0.92, 1.12, 0.96);
  head.add(skullCore);

  // Sculpted calm humanoid oxidized dark gunmetal-iron face mask (#3A3F47)
  const maskBase = new THREE.Mesh(
    makeLathe([
      [0.001, -0.105],
      [0.048, -0.088],
      [0.082, -0.042],
      [0.098, 0.022],
      [0.096, 0.086],
      [0.068, 0.128],
      [0.001, 0.136]
    ], 18),
    matMask
  );
  maskBase.scale.set(0.86, 1.0, 0.72);
  maskBase.position.set(0, -0.002, 0.068);
  maskBase.castShadow = true;
  head.add(maskBase);

  // Defined calm brow ridge, straight smooth nose bridge & serene neutral lips
  const browRidge = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.020, 0.036), matMask);
  browRidge.position.set(0, 0.046, 0.128);
  head.add(browRidge);

  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.014, 0.066, 6), matMask);
  noseBridge.position.set(0, 0.008, 0.144);
  noseBridge.rotation.x = 0.18;
  head.add(noseBridge);

  const lipLine = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.008, 0.014), matFiligree);
  lipLine.position.set(0, -0.044, 0.134);
  head.add(lipLine);

  // Deep hollow recessed eye sockets + tiny pinpoint pale violet-white glint (magic telegraphs ONLY!)
  const eyeGlowMeshes = [];
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), matSocketBlack);
    socket.scale.set(1.3, 0.78, 0.55);
    socket.position.set(side * 0.032, 0.026, 0.130);
    head.add(socket);

    const pinpoint = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 6, 6), matEye);
    pinpoint.position.set(side * 0.032, 0.026, 0.139);
    head.add(pinpoint);
    eyeGlowMeshes.push(pinpoint);
  }

  // Deep overhanging ivory-white draped hood framing the dark metal mask cleanly!
  const hoodOuter = new THREE.Mesh(
    makeLathe([
      [0.215, -0.14],
      [0.205, -0.02],
      [0.195, 0.10],
      [0.168, 0.19],
      [0.102, 0.25],
      [0.032, 0.29],
      [0.001, 0.30]
    ], 22, 0),
    matLinen
  );
  // Carve front opening by placing thick sculpted arched cowl shell slightly behind/around face
  hoodOuter.visible = false;
  // Smooth draped cowl hugging sides & back of head (eliminates boxy side flaps!)
  const hoodShell = new THREE.Mesh(
    makeCurvedShell(0.168, Math.PI * 1.20, 0.31, 0.024, 18),
    matLinen
  );
  hoodShell.position.set(0, 0.20, -0.025);
  hoodShell.rotation.y = Math.PI;
  hoodShell.castShadow = true;
  head.add(hoodShell);

  const hoodCrown = new THREE.Mesh(
    makeLathe([
      [0.184, 0.00],
      [0.178, 0.06],
      [0.136, 0.14],
      [0.060, 0.20],
      [0.001, 0.23]
    ], 20),
    matLinen
  );
  hoodCrown.scale.set(0.98, 1.0, 1.18);
  hoodCrown.position.set(0, 0.105, -0.03);
  hoodCrown.castShadow = true;
  head.add(hoodCrown);

  // Subtle pointed back drape tail hanging down behind the hood
  const hoodPeak = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, 0.28, -0.06),
      new THREE.Vector3(0, 0.19, -0.22),
      new THREE.Vector3(0, 0.03, -0.27)
    ], 0.088, 0.018, 8, 8),
    matLinen
  );
  hoodPeak.castShadow = true;
  head.add(hoodPeak);

  // Smooth rounded cowl arch framing the oxidized dark metal face mask cleanly
  const hoodBrow = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.030, 10, 22, Math.PI * 1.26), matLinen);
  hoodBrow.position.set(0, 0.055, 0.065);
  hoodBrow.rotation.z = -Math.PI * 0.13;
  hoodBrow.rotation.x = 0.24;
  hoodBrow.castShadow = true;
  head.add(hoodBrow);

  // Gold embroidered border along front hood edge
  const hoodTrim = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.008, 6, 20, Math.PI * 1.15), matBrass);
  hoodTrim.position.set(0, 0.078, 0.106);
  hoodTrim.rotation.z = -Math.PI * 0.075;
  hoodTrim.rotation.x = 0.28;
  head.add(hoodTrim);

  // Arms with wide billowing ivory sleeves & dark oxidized gauntleted hands
  function buildSnakeArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.13, 0.26, 0);
    chest.add(clavicle);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.145, -0.02, 0);
    clavicle.add(upperArm);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), matLinen);
    shoulder.castShadow = true;
    upperArm.add(shoulder);

    const upperSleeve = new THREE.Mesh(
      makeLathe([[0.084, 0.0], [0.098, -0.14], [0.118, -0.34]], 12),
      matLinen
    );
    upperSleeve.castShadow = true;
    upperArm.add(upperSleeve);

    const elbow = new THREE.Group();
    elbow.position.y = -0.34;
    upperArm.add(elbow);

    const forearm = new THREE.Group();
    elbow.add(forearm);
    // Wide billowing robe sleeve cuff
    const lowerSleeve = new THREE.Mesh(
      makeLathe([[0.116, 0.0], [0.136, -0.14], [0.140, -0.32]], 12),
      matLinen
    );
    lowerSleeve.castShadow = true;
    forearm.add(lowerSleeve);
    const cuffTrim = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.011, 6, 16), matBrass);
    cuffTrim.rotation.x = Math.PI * 0.5;
    cuffTrim.position.y = -0.312;
    forearm.add(cuffTrim);

    const wrist = new THREE.Group();
    wrist.position.y = -0.32;
    forearm.add(wrist);
    const hand = buildGrippingHand(matMask, matFiligree, true);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildSnakeArm(true);
  const armL = buildSnakeArm(false);

  // --- Dark-Magic Great Scythe (+20% lengthened twisted blackened-iron shaft + glowing obsidian crescent blade!) ---
  const weaponPivot = new THREE.Group();
  armR.hand.add(weaponPivot);

  const scytheGroup = new THREE.Group();
  scytheGroup.scale.setScalar(1.20); // +20% lengthened 2H great scythe!
  weaponPivot.add(scytheGroup);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  scytheGroup.add(weaponHilt);
  const secondaryGripAnchor = new THREE.Object3D();
  secondaryGripAnchor.position.set(0, -0.46, 0);
  scytheGroup.add(secondaryGripAnchor);
  scytheGroup.userData.offHandGrip = secondaryGripAnchor;

  // Twisted blackened-iron shaft (~2.85 m total: -0.95 -> +1.90 along local Y)
  const shaftPts = [
    new THREE.Vector3(0.0, -0.95, 0.0),
    new THREE.Vector3(0.024, -0.25, 0.018),
    new THREE.Vector3(-0.022, 0.55, -0.020),
    new THREE.Vector3(0.018, 1.32, 0.016),
    new THREE.Vector3(0.0, 1.92, 0.0)
  ];
  const shaftMesh = new THREE.Mesh(makeTaperedTube(shaftPts, 0.024, 0.029, 20, 8), matShaft);
  shaftMesh.castShadow = true;
  scytheGroup.add(shaftMesh);

  // Two wrapped leather grip sections & antique brass collar mount at head
  for (const gy of [-0.15, 0.72]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10), matGrip);
    grip.position.y = gy;
    scytheGroup.add(grip);
  }
  const brassButt = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.16, 8), matBrass);
  brassButt.rotation.x = Math.PI;
  brassButt.position.y = -1.03;
  scytheGroup.add(brassButt);

  const brassCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.040, 0.24, 10), matBrass);
  brassCollar.position.y = 1.92;
  scytheGroup.add(brassCollar);

  // Large curved crescent obsidian-steel scythe blade (~1.18 m sweeping arc)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0.08);
  bladeShape.quadraticCurveTo(0.42, 0.26, 0.92, -0.06);
  bladeShape.quadraticCurveTo(1.20, -0.26, 1.32, -0.62); // razor crescent tip!
  bladeShape.quadraticCurveTo(1.06, -0.26, 0.72, -0.10);
  bladeShape.quadraticCurveTo(0.32, 0.05, 0, -0.06);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  bladeGeo.translate(0, 0, -0.011);
  bladeGeo.computeVertexNormals();

  const scytheBlade = new THREE.Mesh(bladeGeo, matScytheCore);
  scytheBlade.position.set(0, 1.94, 0);
  scytheBlade.rotation.y = -Math.PI * 0.5; // sends +X crescent blade onto +Z aligned w/ scytheVein & trail markers!
  scytheBlade.castShadow = true;
  scytheGroup.add(scytheBlade);

  // Glowing dark-violet / abyssal-purple (#7A3BFF) inner bevel vein strip along crescent cutting edge!
  const veinPts = [
    new THREE.Vector3(0, 1.91, 0.06),
    new THREE.Vector3(0, 1.98, 0.36),
    new THREE.Vector3(0, 1.88, 0.74),
    new THREE.Vector3(0, 1.66, 1.06),
    new THREE.Vector3(0, 1.34, 1.30)
  ];
  const scytheVein = new THREE.Mesh(makeTaperedTube(veinPts, 0.016, 0.005, 16, 6), scytheGlowMat);
  scytheGroup.add(scytheVein);

  // Exact bladeBase / bladeTip world markers for live volumetric slash ribbon trails
  const bladeBase = new THREE.Object3D();
  bladeBase.position.set(0, 1.96, 0.14);
  scytheGroup.add(bladeBase);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 1.34, 1.32);
  scytheGroup.add(bladeTip);

  // HDR blade magic glint sprite
  const glintMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(1.9, 1.15, 3.2),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glintSprite = new THREE.Sprite(glintMat);
  glintSprite.position.set(0, 1.78, 0.85);
  glintSprite.scale.set(1.3, 1.3, 1);
  scytheGroup.add(glintSprite);

  // Slender legs hidden mostly under swirling cloak panels (hidden cleanly in Phase II when serpent tail grows!)
  function buildSnakeLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.14, -0.05, 0);
    legsGroup.add(thigh);
    const thighMesh = new THREE.Mesh(makeLathe([[0.095, 0], [0.092, -0.45], [0.072, -0.52]], 10), matBoot);
    thigh.add(thighMesh);
    const knee = new THREE.Group();
    knee.position.y = -0.52;
    thigh.add(knee);
    const shin = new THREE.Group();
    knee.add(shin);
    const shinMesh = new THREE.Mesh(makeLathe([[0.07, 0], [0.068, -0.35], [0.052, -0.52]], 10), matBoot);
    shin.add(shinMesh);
    const ankle = new THREE.Group();
    ankle.position.y = -0.52;
    shin.add(ankle);
    const foot = new THREE.Group();
    ankle.add(foot);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.24), matBoot);
    boot.position.set(0, -0.03, 0.06);
    foot.add(boot);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildSnakeLeg(true);
  const legL = buildSnakeLeg(false);

  // --- Phase II: 12-Segment Articulated Pale Serpent Tail (~5.5 m world length in Phase II!) ---
  // Attached directly to rigScaleGroup so tail sweeps cleanly flush on flagstones even during 720° pelvis spins!
  const serpentTailGroup = new THREE.Group();
  serpentTailGroup.visible = false;
  rigScaleGroup.add(serpentTailGroup);

  const TAIL_SEGMENTS = 12;
  const SEG_LEN = 0.305; // 12 * 0.305 = 3.66 m local * 1.553 (P2 scale) = ~5.68 m world length!
  const tailSegments = [];

  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    const f0 = i / TAIL_SEGMENTS;
    const f1 = (i + 1) / TAIL_SEGMENTS;
    const rFront = 0.248 * Math.pow(1 - f0 * 0.80, 0.82);
    const rBack = 0.248 * Math.pow(1 - f1 * 0.80, 0.82);
    const rMid = (rFront + rBack) * 0.53;

    const segGroup = new THREE.Group();
    // Rounded overlapping capsule segment rotated +PI/2 on X:
    // +Y dorsal bone-ivory scales (#DCDAD3), -Y ventral obsidian-violet belly scutes (#241E2E), trails along -Z!
    const segMesh = new THREE.Mesh(
      makeLathe([
        [0.01, 0.04],
        [rFront * 0.96, 0.02],
        [rFront, -SEG_LEN * 0.08],
        [rMid, -SEG_LEN * 0.55],
        [rBack * 0.98, -SEG_LEN * 1.06],
        [rBack * 0.72, -SEG_LEN * 1.16],
        [0.01, -SEG_LEN * 1.18]
      ], 14),
      matSerpentScale
    );
    segMesh.rotation.x = Math.PI * 0.5;
    segMesh.scale.set(1.06, 0.92, 1.0); // subtle muscular oval snake cross-section
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    segGroup.add(segMesh);

    // Swept obsidian dorsal ridge fin crests along segments 0..9
    if (i < 10) {
      const finH = 0.13 * (1 - f0 * 0.65);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(rMid * 0.24, finH, 4), matSerpentFin);
      fin.scale.set(0.45, 1.0, 1.85);
      fin.rotation.x = -0.52;
      fin.position.set(0, rMid * 0.94, -SEG_LEN * 0.52);
      segGroup.add(fin);
    }

    // Horned pale-bone rattle / blade tail tip on final segment 11!
    if (i === TAIL_SEGMENTS - 1) {
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.44, 5), matBoneHorn);
      spear.scale.set(0.48, 1.0, 1.15);
      spear.rotation.x = -Math.PI * 0.5;
      spear.position.set(0, 0.01, -SEG_LEN * 1.12 - 0.18);
      segGroup.add(spear);

      for (const side of [-1, 1]) {
        const barb = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.22, 4), matBoneHorn);
        barb.rotation.x = -Math.PI * 0.42;
        barb.rotation.z = side * -0.58;
        barb.position.set(side * 0.048, 0.035, -SEG_LEN * 0.86);
        segGroup.add(barb);
      }
      const tipEdge = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.30, 4), scytheGlowMat);
      tipEdge.scale.set(0.35, 1.0, 1.0);
      tipEdge.rotation.x = -Math.PI * 0.5;
      tipEdge.position.set(0, 0.035, -SEG_LEN * 1.15 - 0.14);
      segGroup.add(tipEdge);
    }

    serpentTailGroup.add(segGroup);
    tailSegments.push({ group: segGroup, radius: rMid * 0.92, segLen: SEG_LEN, idx: i });
  }

  // World-space tail tip marker for Phase II dark ash wisps
  const tailTip = new THREE.Object3D();
  tailTip.position.set(0, 0.02, -SEG_LEN * 1.45);
  tailSegments[TAIL_SEGMENTS - 1].group.add(tailTip);

  const chestTarget = new THREE.Object3D();
  chestTarget.position.set(0, 0.16, 0.08);
  chest.add(chestTarget);

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.45, 2.45),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.72, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'white_snake',
    gripMode: '2h',
    root, rigScaleGroup, pelvis, spine, chest, neck, head,
    legsGroup, serpentTailGroup, tailSegments, tailTip,
    armR, armL, legR, legL,
    weaponPivot, weaponMount: scytheGroup, scytheGroup, weaponHilt, bladeBase, bladeTip, secondaryGripAnchor,
    glintSprite, glintMat, matEye, scytheGlowMat,
    cloakPanels, chestTarget, dropShadow,
    flashMaterials,
    setSheathed() {}
  };
}

/* ==========================================================================
   4. Fighter #2 — Scarred Vanguard (1.90 m, Smooth Contoured Dark Iron Armor,
      Refined Scarred Face & Layered Swept-Back Hair, 7-Panel Dark-Red Cloak,
      Dual-Wield Twin 2.25 m Beveled Ultra Greatswords!)
   ========================================================================== */
export function createVanguardModel(scene) {
  const tex = getTextures();

  // Smooth satin-brushed dark iron plate armor (zero noisy bloom sparkle pixels!)
  const matPlate = new THREE.MeshStandardMaterial({
    map: tex.vanguardPlate.map,
    normalMap: tex.vanguardPlate.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: tex.vanguardPlate.roughnessMap,
    roughness: 0.48,
    metalness: 0.66,
    envMapIntensity: 0.62
  });
  const matIronDark = new THREE.MeshStandardMaterial({
    color: 0x1a1d24,
    roughness: 0.56,
    metalness: 0.54,
    envMapIntensity: 0.55
  });
  const matLeather = new THREE.MeshStandardMaterial({
    color: 0x261a17,
    roughness: 0.78,
    metalness: 0.08
  });
  // Weathered dark-red cloak (#61141B deep crimson, #34090D folds, matte linen)
  const matCloak = new THREE.MeshStandardMaterial({
    map: tex.vanguardCloak.map,
    normalMap: tex.vanguardCloak.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex.vanguardCloak.roughnessMap,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.45,
    side: THREE.DoubleSide
  });
  const matSkin = new THREE.MeshStandardMaterial({
    color: 0xc4957a,
    roughness: 0.72,
    metalness: 0.0
  });
  const matScar = new THREE.MeshStandardMaterial({
    color: 0x995854,
    roughness: 0.65,
    metalness: 0.0
  });
  const matHair = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.62,
    metalness: 0.08
  });
  const matEyeWhite = new THREE.MeshBasicMaterial({ color: 0xe6e8ee });
  const matIris = new THREE.MeshBasicMaterial({ color: 0x627286 }); // steel-gray eyes
  const matBladeSlab = new THREE.MeshStandardMaterial({
    map: tex.vanguardBlade.map,
    normalMap: tex.vanguardBlade.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: tex.vanguardBlade.roughnessMap,
    roughness: 0.44,
    metalness: 0.72,
    envMapIntensity: 0.58
  });
  const matGourd = new THREE.MeshStandardMaterial({
    color: 0xc25b32,
    roughness: 0.32,
    metalness: 0.12,
    emissive: 0x5c1a06,
    emissiveIntensity: 0.75
  });

  const flashMaterials = [matPlate, matCloak];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  root.add(pelvis);

  // Smooth contoured leather & iron waist harness (zero boxy edges!)
  const belt = new THREE.Mesh(
    makeLathe([[0.172, -0.085], [0.194, -0.015], [0.188, 0.068], [0.174, 0.115]], 22),
    matLeather
  );
  belt.scale.set(1.10, 1, 0.82);
  belt.castShadow = true;
  pelvis.add(belt);

  const beltTrim = new THREE.Mesh(new THREE.TorusGeometry(0.188, 0.012, 8, 24), matPlate);
  beltTrim.rotation.x = Math.PI * 0.5;
  beltTrim.scale.set(1.10, 0.82, 1);
  beltTrim.position.y = 0.015;
  pelvis.add(beltTrim);

  const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.018, 10), matPlate);
  buckle.rotation.x = Math.PI * 0.5;
  buckle.position.set(0, 0.015, 0.164);
  pelvis.add(buckle);

  // Sleek curved articulated waist faulds/tassets hugging hips smoothly
  for (const a of [0.58, -0.58, Math.PI - 0.54, Math.PI + 0.54]) {
    const tasset = new THREE.Mesh(makeCurvedShell(0.196, 0.74, 0.24, 0.014, 10), matPlate);
    tasset.position.set(Math.sin(a) * 0.025, -0.025, Math.cos(a) * 0.025);
    tasset.rotation.y = a;
    tasset.castShadow = true;
    pelvis.add(tasset);
  }

  // Spine -> Chest (Smooth tapered fitted athletic dark-iron breastplate)
  const spine = new THREE.Group();
  spine.position.y = 0.10;
  pelvis.add(spine);

  const abdomen = new THREE.Mesh(
    makeLathe([[0.172, -0.02], [0.168, 0.07], [0.184, 0.17], [0.208, 0.25]], 22),
    matIronDark
  );
  abdomen.scale.set(1.10, 1, 0.78);
  abdomen.castShadow = true;
  spine.add(abdomen);

  const chest = new THREE.Group();
  chest.position.y = 0.23;
  spine.add(chest);

  const cuirass = new THREE.Mesh(
    makeLathe([
      [0.206, -0.02],
      [0.242, 0.09],
      [0.258, 0.19],
      [0.242, 0.28],
      [0.186, 0.33],
      [0.088, 0.35]
    ], 24),
    matPlate
  );
  cuirass.scale.set(1.14, 1, 0.78);
  cuirass.castShadow = true;
  cuirass.receiveShadow = true;
  chest.add(cuirass);

  // Smooth rounded armored gorget + high dark leather arming collar framing the neck
  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.026, 10, 22), matPlate);
  gorget.rotation.x = Math.PI * 0.5;
  gorget.position.set(0, 0.338, 0.004);
  chest.add(gorget);

  const collarWrap = new THREE.Mesh(
    makeLathe([[0.106, 0.325], [0.092, 0.370], [0.082, 0.402]], 16),
    matLeather
  );
  chest.add(collarWrap);

  // Smooth rounded dark-red rear shoulder mantle (clean rear wrap, zero detached chest strips!)
  const mantle = new THREE.Mesh(
    makeCurvedShell(0.244, Math.PI * 0.72, 0.22, 0.018, 16),
    matCloak
  );
  mantle.position.set(0, 0.308, -0.022);
  mantle.rotation.y = Math.PI;
  mantle.castShadow = true;
  chest.add(mantle);

  // Flush sculpted collarbone cloak band + smooth iron clasp medallion
  const collarStrap = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(-0.14, 0.282, 0.11),
      new THREE.Vector3(-0.04, 0.268, 0.188),
      new THREE.Vector3(0.075, 0.278, 0.182),
      new THREE.Vector3(0.15, 0.292, 0.10)
    ], 0.016, 0.016, 12, 8),
    matCloak
  );
  chest.add(collarStrap);

  const ironClasp = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.028, 0.016, 12), matPlate);
  ironClasp.rotation.x = Math.PI * 0.5;
  ironClasp.position.set(0.072, 0.276, 0.194);
  ironClasp.castShadow = true;
  chest.add(ironClasp);

  // 7 overlapping contoured dark-red cloak panels flowing smoothly with spring lag!
  const cloakPanels = [];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.125;
    const pivot = new THREE.Group();
    pivot.position.set(spread * 0.68, 0.285, -0.188 - Math.abs(spread) * 0.03);
    pivot.rotation.y = Math.PI + spread * 0.48;
    const len = 1.10 + (1 - Math.abs(i - 3) / 3.4) * 0.20;
    const pMesh = new THREE.Mesh(makeCurvedShell(0.24, 0.46, len, 0.012, 8), matCloak);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pivot.add(pMesh);
    chest.add(pivot);
    cloakPanels.push({ pivot, idx: i });
  }

  // --- Neck -> Refined Sculpted Face & Layered Swept-Back Short Black Hair ---
  const neck = new THREE.Group();
  neck.position.y = 0.34;
  chest.add(neck);

  const neckMesh = new THREE.Mesh(
    makeLathe([[0.074, -0.02], [0.064, 0.05], [0.066, 0.12]], 16),
    matSkin
  );
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.14;
  neck.add(head);

  // Smooth tapered athletic male head profile (refined jawline & chin)
  const headMesh = new THREE.Mesh(
    makeLathe([
      [0.001, -0.098],
      [0.044, -0.088],
      [0.076, -0.052],
      [0.098, 0.005],
      [0.104, 0.068],
      [0.090, 0.126],
      [0.042, 0.154],
      [0.001, 0.158]
    ], 22),
    matSkin
  );
  headMesh.scale.set(0.92, 1.0, 1.02);
  headMesh.castShadow = true;
  head.add(headMesh);

  const nose = new THREE.Mesh(
    makeTaperedTube([new THREE.Vector3(0, 0.042, 0.096), new THREE.Vector3(0, 0.002, 0.112)], 0.009, 0.014, 6, 8),
    matSkin
  );
  head.add(nose);

  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.032, 4, 6), new THREE.MeshBasicMaterial({ color: 0x6e433c }));
  mouth.rotation.z = Math.PI * 0.5;
  mouth.position.set(0, -0.038, 0.094);
  head.add(mouth);

  // Subtle refined scars (chin vertical scar, nose-bridge scar, cheekbone scar)
  const chinScar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0028, 0.018, 4, 6), matScar);
  chinScar.position.set(0, -0.064, 0.086);
  head.add(chinScar);
  const noseScar = new THREE.Mesh(new THREE.CapsuleGeometry(0.003, 0.034, 4, 6), matScar);
  noseScar.rotation.z = Math.PI * 0.5 - 0.18;
  noseScar.position.set(0.002, 0.022, 0.107);
  head.add(noseScar);
  const cheekScar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0025, 0.026, 4, 6), matScar);
  cheekScar.rotation.z = Math.PI * 0.5 + 0.28;
  cheekScar.position.set(-0.042, -0.005, 0.089);
  head.add(cheekScar);

  // Stern brows & intense steel-gray eyes
  for (const side of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), matEyeWhite);
    sclera.scale.set(1.28, side < 0 ? 0.58 : 0.72, 0.5);
    sclera.position.set(side * 0.031, 0.038, 0.093);
    head.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 6), matIris);
    iris.position.set(side * 0.031, 0.038, 0.099);
    head.add(iris);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, 0.030, 4, 8), matHair);
    brow.rotation.z = Math.PI * 0.5 + (side < 0 ? 0.15 : -0.14);
    brow.position.set(side * 0.032, side < 0 ? 0.053 : 0.057, 0.096);
    head.add(brow);
  }

  // Smooth layered swept-back short black hair + sleek curved forehead locks (ZERO jagged wedges!)
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.110, 20, 14), matHair);
  hairCap.scale.set(0.95, 0.96, 1.08);
  hairCap.position.set(0, 0.072, -0.015);
  hairCap.castShadow = true;
  head.add(hairCap);

  const sweptLocks = [
    [new THREE.Vector3(0, 0.14, 0.04), new THREE.Vector3(0, 0.175, -0.03), new THREE.Vector3(0, 0.135, -0.135)],
    [new THREE.Vector3(-0.045, 0.13, 0.03), new THREE.Vector3(-0.062, 0.16, -0.035), new THREE.Vector3(-0.066, 0.11, -0.125)],
    [new THREE.Vector3(0.045, 0.13, 0.03), new THREE.Vector3(0.062, 0.16, -0.035), new THREE.Vector3(0.066, 0.11, -0.125)],
    [new THREE.Vector3(-0.082, 0.095, 0.01), new THREE.Vector3(-0.098, 0.105, -0.055), new THREE.Vector3(-0.082, 0.055, -0.115)],
    [new THREE.Vector3(0.082, 0.095, 0.01), new THREE.Vector3(0.098, 0.105, -0.055), new THREE.Vector3(0.082, 0.055, -0.115)],
    [new THREE.Vector3(0, 0.09, -0.075), new THREE.Vector3(0, 0.06, -0.125), new THREE.Vector3(0, 0.005, -0.118)]
  ];
  for (const pts of sweptLocks) {
    const lock = new THREE.Mesh(makeTaperedTube(pts, 0.034, 0.009, 10, 8), matHair);
    lock.castShadow = true;
    head.add(lock);
  }
  const bangCurves = [
    [new THREE.Vector3(-0.070, 0.118, 0.045), new THREE.Vector3(-0.058, 0.088, 0.095), new THREE.Vector3(-0.046, 0.052, 0.099)],
    [new THREE.Vector3(-0.024, 0.128, 0.048), new THREE.Vector3(-0.014, 0.094, 0.104), new THREE.Vector3(-0.004, 0.054, 0.103)],
    [new THREE.Vector3(0.026, 0.124, 0.048),  new THREE.Vector3(0.038, 0.092, 0.101),  new THREE.Vector3(0.048, 0.054, 0.100)],
    [new THREE.Vector3(0.068, 0.112, 0.035),  new THREE.Vector3(0.076, 0.080, 0.078),  new THREE.Vector3(0.072, 0.042, 0.082)]
  ];
  for (const pts of bangCurves) {
    head.add(new THREE.Mesh(makeTaperedTube(pts, 0.024, 0.006, 8, 8), matHair));
  }

  // --- Smooth Contoured Armored Arms w/ Nested Spherical Joint Caps & Sleek Layered Pauldrons ---
  const pauldrons = [];
  function buildVanguardArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.13, 0.255, 0);
    chest.add(clavicle);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.152, -0.015, 0);
    clavicle.add(upperArm);

    // Nested rounded shoulder joint cap (prevents ANY gap when swinging overhead!)
    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 10), matIronDark);
    upperArm.add(shoulderJoint);

    // Sleek contoured sloped layered pauldron angled down the shoulder
    const pauldronPivot = new THREE.Group();
    const pUpper = new THREE.Mesh(new THREE.SphereGeometry(0.114, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), matPlate);
    pUpper.scale.set(1.06, 0.88, 1.04);
    pUpper.position.set(sign * 0.018, 0.025, 0);
    pUpper.rotation.z = sign * -0.34;
    pUpper.castShadow = true;
    pauldronPivot.add(pUpper);
    const pLower = new THREE.Mesh(makeCurvedShell(0.104, Math.PI * 0.78, 0.095, 0.012, 10), matPlate);
    pLower.position.set(sign * 0.032, -0.028, 0);
    pLower.rotation.y = sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    pLower.castShadow = true;
    pauldronPivot.add(pLower);
    upperArm.add(pauldronPivot);
    pauldrons.push({ pivot: pauldronPivot, sign });

    const rerebrace = new THREE.Mesh(makeLathe([[0.078, 0], [0.076, -0.14], [0.064, -0.29]], 16), matPlate);
    rerebrace.castShadow = true;
    upperArm.add(rerebrace);

    const elbow = new THREE.Group();
    elbow.position.y = -0.30;
    upperArm.add(elbow);

    const couter = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), matPlate);
    elbow.add(couter);

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const gauntlet = new THREE.Mesh(makeLathe([[0.065, 0], [0.068, -0.08], [0.054, -0.22], [0.045, -0.29]], 16), matPlate);
    gauntlet.castShadow = true;
    forearm.add(gauntlet);

    const wrist = new THREE.Group();
    wrist.position.y = -0.29;
    forearm.add(wrist);
    const wristCap = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), matIronDark);
    wrist.add(wristCap);
    const hand = buildGrippingHand(matPlate, matIronDark, true);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildVanguardArm(true);
  const armL = buildVanguardArm(false);

  const gourdMesh = new THREE.Group();
  gourdMesh.add(new THREE.Mesh(
    makeLathe([[0.001, -0.075], [0.062, -0.04], [0.052, 0.01], [0.025, 0.042], [0.042, 0.078], [0.016, 0.115], [0.001, 0.12]], 12),
    matGourd
  ));
  gourdMesh.position.set(0, -0.02, 0.065);
  gourdMesh.visible = false;
  armL.hand.add(gourdMesh);

  // --- Shared Builder for Twin Sleek Beveled 2.25 m Ultra Greatswords (~0.19 m broad!) ---
  const slabShape = new THREE.Shape();
  slabShape.moveTo(-0.095, 0.0);
  slabShape.lineTo(0.095, 0.0);
  slabShape.lineTo(0.088, 1.44);
  slabShape.lineTo(0.0, 1.76);
  slabShape.lineTo(-0.088, 1.44);
  slabShape.closePath();

  const slabGeo = new THREE.ExtrudeGeometry(slabShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.010,
    bevelSegments: 2
  });
  slabGeo.translate(0, 0, -0.014);
  slabGeo.computeVertexNormals();
  const uv = slabGeo.attributes.uv;
  const pos = slabGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + 0.105) / 0.21, pos.getY(i) / 1.76);
  uv.needsUpdate = true;

  function buildUltraGreatsword() {
    const pivot = new THREE.Group();
    const mount = new THREE.Group();
    mount.rotation.x = Math.PI; // extends seamlessly along forearm -Y
    pivot.add(mount);

    // Long leather-wrapped hilt (0.48 m) + sculpted iron pommel
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.019, 0.48, 12), matLeather);
    hilt.position.y = -0.14;
    mount.add(hilt);
    for (let w = 0; w < 5; w++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 6, 12), matIronDark);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = -0.32 + w * 0.075;
      mount.add(ring);
    }
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matPlate);
    pommel.scale.set(1.0, 0.85, 1.0);
    pommel.position.y = -0.39;
    mount.add(pommel);

    // Sculpted beveled iron crossguard (0.31 m wide)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.054, 0.068), matPlate);
    guard.position.y = 0.11;
    guard.castShadow = true;
    mount.add(guard);

    const blade = new THREE.Mesh(slabGeo, matBladeSlab);
    blade.position.y = 0.14;
    blade.castShadow = true;
    mount.add(blade);

    const wHilt = new THREE.Object3D();
    wHilt.position.set(0, 0, 0);
    mount.add(wHilt);
    const bBase = new THREE.Object3D();
    bBase.position.set(0, 0.22, 0);
    mount.add(bBase);
    const bTip = new THREE.Object3D();
    bTip.position.set(0, 1.88, 0);
    mount.add(bTip);

    const gMat = new THREE.SpriteMaterial({
      map: tex.starGlint,
      color: new THREE.Color(2.4, 1.65, 0.65),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const gSprite = new THREE.Sprite(gMat);
    gSprite.position.set(0, 0.50, 0);
    gSprite.scale.set(1.0, 1.0, 1);
    mount.add(gSprite);

    return { pivot, mount, weaponHilt: wHilt, bladeBase: bBase, bladeTip: bTip, glintSprite: gSprite, glintMat: gMat };
  }

  // Single Colossal 1H Ultra Greatsword (+22% bigger & wider, carried strictly in RIGHT hand!)
  const swordR = buildUltraGreatsword();
  swordR.mount.scale.set(1.22, 1.22, 1.15);
  armR.hand.add(swordR.pivot);

  // --- Smooth Contoured Armored Legs (Nested Hip/Knee/Ankle Caps + Sleek Sabatons!) ---
  function buildVanguardLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.132, -0.045, 0);
    pelvis.add(thigh);
    const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.112, 12, 10), matIronDark);
    thigh.add(hipCap);
    const cuisse = new THREE.Mesh(makeLathe([[0.114, 0], [0.120, -0.22], [0.094, -0.45]], 16), matIronDark);
    cuisse.castShadow = true;
    thigh.add(cuisse);

    const knee = new THREE.Group();
    knee.position.y = -0.45;
    thigh.add(knee);
    const kneeCop = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 10), matPlate);
    kneeCop.scale.set(0.95, 1.12, 1.08);
    kneeCop.position.z = 0.025;
    kneeCop.castShadow = true;
    knee.add(kneeCop);

    const shin = new THREE.Group();
    knee.add(shin);
    const greave = new THREE.Mesh(makeLathe([[0.086, 0], [0.092, -0.14], [0.074, -0.34], [0.062, -0.44]], 16), matPlate);
    greave.castShadow = true;
    shin.add(greave);

    const ankle = new THREE.Group();
    ankle.position.y = -0.44;
    shin.add(ankle);
    const ankleCap = new THREE.Mesh(new THREE.SphereGeometry(0.060, 10, 8), matIronDark);
    ankle.add(ankleCap);

    const foot = new THREE.Group();
    ankle.add(foot);
    // Sleek sculpted rounded armored sabaton (ZERO boxy cubes!)
    const sabaton = new THREE.Mesh(
      makeLathe([[0.01, -0.055], [0.066, -0.048], [0.070, -0.024], [0.056, -0.005], [0.01, 0.002]], 12),
      matPlate
    );
    sabaton.scale.set(0.95, 1.0, 2.25);
    sabaton.position.set(0, -0.022, 0.068);
    sabaton.castShadow = true;
    foot.add(sabaton);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildVanguardLeg(true);
  const legL = buildVanguardLeg(false);

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 1.62),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.72, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'vanguard',
    gripMode: '1h',
    root, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot: swordR.pivot,
    rightWeaponPivot: swordR.pivot,
    leftWeaponPivot: null,
    gsMount: swordR.mount,
    weaponHilt: swordR.weaponHilt,
    bladeBase: swordR.bladeBase,
    bladeTip: swordR.bladeTip,
    rightBladeBase: swordR.bladeBase,
    rightBladeTip: swordR.bladeTip,
    leftBladeBase: null,
    leftBladeTip: null,
    glintSprite: swordR.glintSprite,
    glintMat: swordR.glintMat,
    leftGlintSprite: null,
    leftGlintMat: null,
    gourdMesh,
    pauldrons, cloakPanels,
    dropShadow, flashMaterials
  };
}

/* ==========================================================================
   5. Fighter #3 — "The Nobody" (Cyberninja, 1.78 m)
   - Segmented brushed silver-ivory armor (#D4D7DC) over matte black carbon
     undersuit (#14171D) + crimson Ø chest emblem
   - Blank ovoid dark/silver cyber-helmet w/ slanted white-cyan glowing optic
     eye + hovering jittering neon-red Ø glitch glyph
   - 20 pooled instanced digital glitch pixel shards + 1.22 m blue plasma katana
   ========================================================================== */
export function createNobodyModel(scene) {
  const tex = getTextures();

  const matUndersuit = new THREE.MeshStandardMaterial({
    map: tex.nobodyUndersuit.map,
    normalMap: tex.nobodyUndersuit.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.78,
    metalness: 0.08
  });
  const matArmor = new THREE.MeshStandardMaterial({
    color: 0xd0d4dc,
    roughness: 0.34,
    metalness: 0.66,
    envMapIntensity: 0.72
  });
  const matHelmetDark = new THREE.MeshStandardMaterial({
    color: 0x1a1e28,
    roughness: 0.34,
    metalness: 0.58,
    envMapIntensity: 0.80
  });
  const matGunmetal = new THREE.MeshStandardMaterial({
    color: 0x262c38,
    roughness: 0.38,
    metalness: 0.76
  });
  const matCyanGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x2beaff).multiplyScalar(1.85),
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const matCyanCore = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xf2ffff).multiplyScalar(2.35),
    toneMapped: false
  });
  const matEyeCyan = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 2.45, 2.75),
    toneMapped: false
  });
  const matGlyphRed = new THREE.MeshBasicMaterial({
    map: tex.nobodyGlyph,
    color: new THREE.Color(2.4, 1.45, 1.55),
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const matStim = new THREE.MeshStandardMaterial({
    color: 0x2beaff,
    emissive: 0x1ca8c8,
    emissiveIntensity: 1.2,
    roughness: 0.25,
    metalness: 0.4
  });

  const flashMaterials = [matArmor, matUndersuit];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  root.add(pelvis);

  // Sleek tactical waist belt + matte carbon pelvis + side hip armor guards
  const pelvisCore = new THREE.Mesh(
    makeLathe([[0.145, -0.075], [0.168, -0.01], [0.162, 0.065], [0.148, 0.105]], 18),
    matUndersuit
  );
  pelvisCore.scale.set(1.08, 1, 0.80);
  pelvisCore.castShadow = true;
  pelvis.add(pelvisCore);

  const beltRing = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.014, 8, 22), matGunmetal);
  beltRing.rotation.x = Math.PI * 0.5;
  beltRing.scale.set(1.08, 0.82, 1);
  beltRing.position.y = 0.02;
  pelvis.add(beltRing);

  for (const side of [-1, 1]) {
    const hipPlate = new THREE.Mesh(makeCurvedShell(0.174, 0.62, 0.16, 0.012, 8), matArmor);
    hipPlate.position.set(side * 0.015, 0.0, 0);
    hipPlate.rotation.y = side * Math.PI * 0.5;
    hipPlate.castShadow = true;
    pelvis.add(hipPlate);
  }

  // Spine -> Chest (Ribbed silver ab plates + contoured silver pectoral chest armor + tiny crimson Ø emblem!)
  const spine = new THREE.Group();
  spine.position.y = 0.095;
  pelvis.add(spine);

  const abCore = new THREE.Mesh(
    makeLathe([[0.146, -0.01], [0.142, 0.08], [0.158, 0.18], [0.178, 0.24]], 18),
    matUndersuit
  );
  abCore.scale.set(1.06, 1, 0.78);
  abCore.castShadow = true;
  spine.add(abCore);

  for (let r = 0; r < 3; r++) {
    const rib = new THREE.Mesh(makeCurvedShell(0.154 + r * 0.008, 1.15, 0.044, 0.012, 10), matArmor);
    rib.position.set(0, 0.055 + r * 0.056, 0.01);
    rib.castShadow = true;
    spine.add(rib);
  }

  const chest = new THREE.Group();
  chest.position.y = 0.22;
  spine.add(chest);

  const chestCore = new THREE.Mesh(
    makeLathe([[0.176, -0.02], [0.214, 0.10], [0.224, 0.20], [0.194, 0.28], [0.082, 0.32]], 20),
    matUndersuit
  );
  chestCore.scale.set(1.12, 1, 0.78);
  chestCore.castShadow = true;
  chest.add(chestCore);

  // Segmented brushed silver pectoral plates + dorsal spine armor
  const pecFront = new THREE.Mesh(makeCurvedShell(0.224, 1.65, 0.22, 0.018, 14), matArmor);
  pecFront.position.set(0, 0.255, 0.018);
  pecFront.scale.set(1.13, 1, 0.84);
  pecFront.castShadow = true;
  chest.add(pecFront);

  const backPlate = new THREE.Mesh(makeCurvedShell(0.222, 1.56, 0.25, 0.018, 12), matArmor);
  backPlate.position.set(0, 0.265, -0.014);
  backPlate.rotation.y = Math.PI;
  backPlate.scale.set(1.13, 1, 0.84);
  backPlate.castShadow = true;
  chest.add(backPlate);

  // Crisp crimson Ø slashed-zero emblem right on upper chest!
  const chestGlyph = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.115), matGlyphRed);
  chestGlyph.position.set(0, 0.17, 0.214);
  chest.add(chestGlyph);

  // Subtle glowing cyan spinal neural node on upper back (reads awesome from 3rd-person rear view!)
  const spineLed = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.17, 0.020), matCyanGlow);
  spineLed.position.set(0, 0.16, -0.204);
  chest.add(spineLed);

  // --- Neck -> Blank Ovoid Cyber-Helmet + Glowing White-Cyan Right Optic + Hovering Red Ø Glitch Glyph! ---
  const neck = new THREE.Group();
  neck.position.y = 0.31;
  chest.add(neck);

  const neckCol = new THREE.Mesh(makeLathe([[0.068, -0.02], [0.056, 0.05], [0.058, 0.11]], 14), matUndersuit);
  neck.add(neckCol);

  const head = new THREE.Group();
  head.position.y = 0.135;
  neck.add(head);

  // Smooth aerodynamic ovoid dark cyber-helmet shell
  const helmetCore = new THREE.Mesh(
    makeLathe([
      [0.001, -0.088],
      [0.054, -0.075],
      [0.088, -0.025],
      [0.104, 0.042],
      [0.098, 0.104],
      [0.064, 0.148],
      [0.001, 0.162]
    ], 22),
    matHelmetDark
  );
  helmetCore.scale.set(0.92, 1.0, 1.08);
  helmetCore.castShadow = true;
  head.add(helmetCore);

  // Curved pale-silver flanking cranial & jaw carapace shells
  for (const side of [-1, 1]) {
    const craniumPlate = new THREE.Mesh(makeCurvedShell(0.108, 0.96, 0.17, 0.012, 10), matArmor);
    craniumPlate.position.set(side * 0.004, 0.125, -0.005);
    craniumPlate.rotation.y = side * (Math.PI * 0.56);
    craniumPlate.castShadow = true;
    head.add(craniumPlate);
  }
  const crownCrest = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.020, 0.17), matArmor);
  crownCrest.position.set(0, 0.152, -0.012);
  head.add(crownCrest);

  // Glowing slanted white-cyan optic lens on the RIGHT eye side (-X in local +Z forward!)
  const opticLens = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.013, 0.014), matEyeCyan);
  opticLens.position.set(-0.036, 0.032, 0.106);
  opticLens.rotation.z = -0.22;
  head.add(opticLens);

  // Hovering neon-red Ø slashed-zero glitch face glyph floating 0.024 m ahead of left visor (+X)!
  const faceGlyph = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.145), matGlyphRed);
  faceGlyph.position.set(0.034, 0.028, 0.132);
  head.add(faceGlyph);

  // Sculpted Layered White Hair (#EDEFF4 matte tapered swept/spiky strands framing back & sides of helmet!)
  const matWhiteHair = new THREE.MeshStandardMaterial({
    color: 0xedeff4, roughness: 0.72, metalness: 0.08,
    emissive: 0x0b1c26, emissiveIntensity: 0.35
  });
  flashMaterials.push(matWhiteHair);
  const hairGroup = new THREE.Group();
  head.add(hairGroup);
  const hairStrands = [
    { p: [0, 0.155, -0.02], r: [0.55, 0, 0], s: [0.048, 0.20, 0.028] },
    { p: [-0.055, 0.148, -0.015], r: [0.48, -0.28, 0.26], s: [0.042, 0.19, 0.026] },
    { p: [0.055, 0.148, -0.015], r: [0.48, 0.28, -0.26], s: [0.042, 0.19, 0.026] },
    { p: [0, 0.095, -0.105], r: [0.92, 0, 0], s: [0.056, 0.24, 0.030] },
    { p: [-0.068, 0.085, -0.092], r: [0.85, -0.35, 0.34], s: [0.048, 0.22, 0.026] },
    { p: [0.068, 0.085, -0.092], r: [0.85, 0.35, -0.34], s: [0.048, 0.22, 0.026] },
    { p: [-0.108, 0.045, -0.025], r: [0.35, -0.22, 0.42], s: [0.036, 0.18, 0.022] },
    { p: [0.108, 0.045, -0.025], r: [0.35, 0.22, -0.42], s: [0.036, 0.18, 0.022] },
    { p: [-0.095, 0.015, -0.085], r: [0.76, -0.42, 0.36], s: [0.042, 0.20, 0.024] },
    { p: [0.095, 0.015, -0.085], r: [0.76, 0.42, -0.36], s: [0.042, 0.20, 0.024] },
    { p: [0, 0.010, -0.115], r: [0.98, 0, 0], s: [0.050, 0.22, 0.026] }
  ];
  const strandGeo = new THREE.ConeGeometry(1.0, 1.0, 5);
  strandGeo.translate(0, 0.5, 0);
  for (const hs of hairStrands) {
    const m = new THREE.Mesh(strandGeo, matWhiteHair);
    m.position.set(hs.p[0], hs.p[1], hs.p[2]);
    m.rotation.set(hs.r[0], hs.r[1], hs.r[2]);
    m.scale.set(hs.s[0], hs.s[1], hs.s[2]);
    m.castShadow = true;
    hairGroup.add(m);
  }

  // --- Athletic Cyberninja Arms (Rounded Caps, Curved Silver Pauldrons & Forearm Armor) ---
  function buildNobodyArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.115, 0.245, 0);
    chest.add(clavicle);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.132, -0.01, 0);
    clavicle.add(upperArm);

    upperArm.add(new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), matUndersuit));

    // Curved sleek silver pauldron
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.094, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), matArmor);
    pauldron.scale.set(1.06, 0.86, 1.04);
    pauldron.position.set(sign * 0.014, 0.020, 0);
    pauldron.rotation.z = sign * -0.34;
    pauldron.castShadow = true;
    upperArm.add(pauldron);

    const bicep = new THREE.Mesh(makeLathe([[0.064, 0], [0.062, -0.14], [0.052, -0.27]], 14), matUndersuit);
    bicep.castShadow = true;
    upperArm.add(bicep);

    const bicepPlate = new THREE.Mesh(makeCurvedShell(0.068, 1.35, 0.14, 0.010, 8), matArmor);
    bicepPlate.position.set(0, -0.08, 0);
    bicepPlate.rotation.y = sign * Math.PI * 0.5;
    upperArm.add(bicepPlate);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    upperArm.add(elbow);
    elbow.add(new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), matGunmetal));

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const fBase = new THREE.Mesh(makeLathe([[0.052, 0], [0.054, -0.10], [0.042, -0.26]], 14), matUndersuit);
    fBase.castShadow = true;
    forearm.add(fBase);
    const bracer = new THREE.Mesh(makeCurvedShell(0.058, 1.55, 0.19, 0.011, 10), matArmor);
    bracer.position.set(0, -0.04, 0);
    bracer.rotation.y = sign * Math.PI * 0.5;
    bracer.castShadow = true;
    forearm.add(bracer);

    const wrist = new THREE.Group();
    wrist.position.y = -0.27;
    forearm.add(wrist);
    const hand = buildGrippingHand(matUndersuit, matGunmetal, true);
    wrist.add(hand);
    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildNobodyArm(true);
  const armL = buildNobodyArm(false);

  // Nano-Stim canister on left hand during R heal
  const gourdMesh = new THREE.Group();
  gourdMesh.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), matStim));
  gourdMesh.position.set(0, -0.02, 0.06);
  gourdMesh.visible = false;
  armL.hand.add(gourdMesh);

  // --- Dual Electric Cyan-Blue Neon Plasma Blades (~1.22 m each, Right + Left hands!) ---
  function buildCyanPlasmaKatana() {
    const pivot = new THREE.Group();
    const grp = new THREE.Group();
    grp.rotation.x = Math.PI; // extends along forearm -Y
    pivot.add(grp);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.015, 0.30, 10), matHelmetDark);
    hilt.position.y = -0.07;
    grp.add(hilt);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.018, 0.046), matArmor);
    guard.position.y = 0.085;
    grp.add(guard);

    const bladeCore = new THREE.Mesh(new THREE.BoxGeometry(0.014, 1.22, 0.032), matCyanCore);
    bladeCore.position.y = 0.70;
    grp.add(bladeCore);
    const bladeSheath = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1.25, 0.074), matCyanGlow);
    bladeSheath.position.y = 0.70;
    grp.add(bladeSheath);

    const wHilt = new THREE.Object3D();
    wHilt.position.set(0, 0, 0);
    grp.add(wHilt);
    const bBase = new THREE.Object3D();
    bBase.position.set(0, 0.12, 0);
    grp.add(bBase);
    const bTip = new THREE.Object3D();
    bTip.position.set(0, 1.32, 0);
    grp.add(bTip);

    const gMat = new THREE.SpriteMaterial({
      map: tex.starGlint,
      color: new THREE.Color(0.55, 2.5, 3.2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const gSprite = new THREE.Sprite(gMat);
    gSprite.position.set(0, 0.48, 0);
    gSprite.scale.set(0.95, 0.95, 1);
    grp.add(gSprite);

    return { pivot, grp, weaponHilt: wHilt, bladeBase: bBase, bladeTip: bTip, glintSprite: gSprite, glintMat: gMat };
  }

  const bladeR = buildCyanPlasmaKatana();
  const bladeL = buildCyanPlasmaKatana();
  armR.hand.add(bladeR.pivot);
  armL.hand.add(bladeL.pivot);
  const weaponPivot = bladeR.pivot;
  const bladeBase = bladeR.bladeBase;
  const bladeTip = bladeR.bladeTip;
  const glintSprite = bladeR.glintSprite;
  const glintMat = bladeR.glintMat;

  // --- Athletic Legs w/ Matte Carbon Thighs & Sharp Angled Silver Shin Greaves ---
  function buildNobodyLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.108, -0.04, 0);
    pelvis.add(thigh);
    thigh.add(new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), matUndersuit));
    const thMesh = new THREE.Mesh(makeLathe([[0.090, 0], [0.094, -0.20], [0.072, -0.43]], 14), matUndersuit);
    thMesh.castShadow = true;
    thigh.add(thMesh);
    const thPlate = new THREE.Mesh(makeCurvedShell(0.096, 1.25, 0.24, 0.011, 8), matArmor);
    thPlate.position.set(0, -0.06, 0.006);
    thigh.add(thPlate);

    const knee = new THREE.Group();
    knee.position.y = -0.43;
    thigh.add(knee);
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), matArmor);
    kneeCap.scale.set(0.92, 1.15, 1.05);
    kneeCap.position.z = 0.022;
    knee.add(kneeCap);

    const shin = new THREE.Group();
    knee.add(shin);
    const shBase = new THREE.Mesh(makeLathe([[0.068, 0], [0.072, -0.14], [0.052, -0.41]], 14), matUndersuit);
    shBase.castShadow = true;
    shin.add(shBase);
    const greave = new THREE.Mesh(makeCurvedShell(0.074, 1.55, 0.34, 0.013, 10), matArmor);
    greave.position.set(0, -0.03, 0.012);
    greave.castShadow = true;
    shin.add(greave);

    const ankle = new THREE.Group();
    ankle.position.y = -0.41;
    shin.add(ankle);
    const foot = new THREE.Group();
    ankle.add(foot);
    const boot = new THREE.Mesh(
      makeLathe([[0.01, -0.05], [0.054, -0.042], [0.056, -0.02], [0.046, -0.004], [0.01, 0.004]], 10),
      matHelmetDark
    );
    boot.scale.set(0.92, 0.96, 2.05);
    boot.position.set(0, -0.016, 0.058);
    boot.castShadow = true;
    foot.add(boot);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildNobodyLeg(true);
  const legL = buildNobodyLeg(false);

  // 20 Pooled Digital Glitch Dispersion Shards (tiny flickering cyan & black pixel cubes!)
  const GLITCH_COUNT = 20;
  const glitchCubes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.042, 0.042, 0.042),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    GLITCH_COUNT
  );
  const cCyan = new THREE.Color(0x2beaff).multiplyScalar(1.85);
  const cBlack = new THREE.Color(0x06080d);
  for (let i = 0; i < GLITCH_COUNT; i++) {
    glitchCubes.setColorAt(i, i % 3 === 0 ? cBlack : cCyan);
  }
  if (glitchCubes.instanceColor) glitchCubes.instanceColor.needsUpdate = true;
  glitchCubes.frustumCulled = false;
  root.add(glitchCubes);

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.22, 1.22),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.65, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'nobody',
    gripMode: 'dual',
    root, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot, rightWeaponPivot: bladeR.pivot, leftWeaponPivot: bladeL.pivot,
    weaponHilt: bladeR.weaponHilt, leftWeaponHilt: bladeL.weaponHilt,
    bladeBase, bladeTip,
    leftBladeBase: bladeL.bladeBase, leftBladeTip: bladeL.bladeTip,
    glintSprite, glintMat, leftGlintSprite: bladeL.glintSprite, leftGlintMat: bladeL.glintMat,
    gourdMesh, hairGroup,
    faceGlyph, glitchCubes, glitchCount: GLITCH_COUNT,
    dropShadow, flashMaterials
  };
}

/* ==========================================================================
   6. Boss #3 — "Vardar" (Dual-Form Rig:
      Phase I:  2.55 m Dark Cloaked Plasma Lord w/ 7-Panel Matte Cloak, Flared
                Glossy Black Helmet/Respirator, Chest/Belt LEDs & 2.45 m Red Sword
      Phase II: 3.45 m Towering Scale-Armored Sentinel Mech w/ Glowing Chest
                Rib Vents, Slit Head, 3.85 m Colossal Sword & Left Scale Shield
      + 5 Orbiting Hexagonal Crimson Aura Shields!)
   ========================================================================== */
export function createVardarModel(scene) {
  const tex = getTextures();

  // Phase I Dark Lord Materials (raised charcoal-steel rim contrast so limbs separate cleanly from cloak & skyline even on GFX: LOW!)
  const matGlossHelmet = new THREE.MeshStandardMaterial({
    color: 0x1b212e,
    roughness: 0.19,
    metalness: 0.84,
    envMapIntensity: 1.20
  });
  const matDarkChrome = new THREE.MeshStandardMaterial({
    color: 0x28303e,
    roughness: 0.32,
    metalness: 0.78,
    envMapIntensity: 1.18
  });
  const matArmorTrim = new THREE.MeshStandardMaterial({
    color: 0x485368,
    roughness: 0.28,
    metalness: 0.86,
    envMapIntensity: 1.25
  });
  const matCrimsonTrim = new THREE.MeshStandardMaterial({
    color: 0x9e2036,
    roughness: 0.36,
    metalness: 0.45
  });
  const matQuiltedBlack = new THREE.MeshStandardMaterial({
    map: tex.nobodyUndersuit.map,
    normalMap: tex.nobodyUndersuit.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    color: 0x222632,
    roughness: 0.66,
    metalness: 0.16
  });
  const matBlackCloak = new THREE.MeshStandardMaterial({
    color: 0x0b0d13,
    normalMap: tex.shinobiCotton.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide
  });

  // Phase II Sentinel Mech High-Metallic Scale-Armor Materials!
  const matSentinelScale = new THREE.MeshStandardMaterial({
    map: tex.sentinelScale.map,
    normalMap: tex.sentinelScale.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: tex.sentinelScale.roughnessMap,
    roughness: 0.28,
    metalness: 0.90,
    envMapIntensity: 1.0
  });
  const matSentinelDark = new THREE.MeshStandardMaterial({
    color: 0x171b24,
    roughness: 0.32,
    metalness: 0.88
  });

  // Glowing LEDs, Plasma Blades & Sentinel Chest Vents (HDR selective bloom!)
  const matRedCore = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xfff4f6).multiplyScalar(2.3),
    toneMapped: false
  });
  const matRedGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff1c32).multiplyScalar(1.85),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const matVent = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 1.85, 2.25), // ice-white normally -> flares blinding #FF3B24 on Laser charge!
    toneMapped: false
  });
  const matSentinelEye = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.9, 1.2),
    toneMapped: false
  });
  const matLedRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.2, 0.3), toneMapped: false });
  const matLedBlue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 2.6), toneMapped: false });
  const matLedGreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.3, 0.65), toneMapped: false });
  const matLedWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 2.1, 2.3), toneMapped: false });

  const flashMaterials = [matDarkChrome, matQuiltedBlack, matBlackCloak, matSentinelScale];

  const root = new THREE.Group();
  // Smoothly scales 2.55/2.45 (P1: 2.55 m) -> 3.45/2.45 (P2: 3.45 m towering Sentinel colossus!)
  const rigScaleGroup = new THREE.Group();
  rigScaleGroup.scale.setScalar(2.55 / 2.45);
  root.add(rigScaleGroup);

  const p1Parts = [];
  const p2Parts = [];
  const tagP1 = (obj) => { p1Parts.push(obj); return obj; };
  const tagP2 = (obj) => { obj.visible = false; p2Parts.push(obj); return obj; };

  const pelvis = new THREE.Group();
  pelvis.position.y = 1.18;
  rigScaleGroup.add(pelvis);

  // --- Pelvis: Phase I Utility Belt w/ Green Micro-LEDs vs Phase II Sentinel Waist ---
  const p1Belt = tagP1(new THREE.Group());
  const beltCyl = new THREE.Mesh(makeLathe([[0.23, -0.09], [0.255, 0], [0.248, 0.08], [0.23, 0.11]], 18), matQuiltedBlack);
  beltCyl.scale.set(1.12, 1, 0.84);
  p1Belt.add(beltCyl);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.05), matDarkChrome);
  buckle.position.set(0, 0.01, 0.22);
  p1Belt.add(buckle);
  for (const side of [-1, 1]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.07), matDarkChrome);
    box.position.set(side * 0.18, 0.01, 0.185);
    p1Belt.add(box);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.014), matLedGreen);
    led.position.set(side * 0.18, 0.025, 0.224);
    p1Belt.add(led);
  }
  pelvis.add(p1Belt);

  const p2Pelvis = tagP2(new THREE.Mesh(
    makeLathe([[0.21, -0.10], [0.24, -0.02], [0.215, 0.09]], 14),
    matSentinelScale
  ));
  p2Pelvis.scale.set(1.08, 1, 0.84);
  p2Pelvis.castShadow = true;
  pelvis.add(p2Pelvis);

  // --- Spine & Chest ---
  const spine = new THREE.Group();
  spine.position.y = 0.10;
  pelvis.add(spine);

  const p1Ab = tagP1(new THREE.Mesh(makeLathe([[0.23, -0.01], [0.225, 0.12], [0.255, 0.24]], 16), matQuiltedBlack));
  p1Ab.scale.set(1.10, 1, 0.82);
  spine.add(p1Ab);

  // Narrow-waisted predatory Sentinel abdomen
  const p2Ab = tagP2(new THREE.Mesh(makeLathe([[0.20, -0.01], [0.185, 0.12], [0.245, 0.25]], 14), matSentinelScale));
  p2Ab.scale.set(1.08, 1, 0.78);
  p2Ab.castShadow = true;
  spine.add(p2Ab);

  const chest = new THREE.Group();
  chest.position.y = 0.24;
  spine.add(chest);

  // Phase I Chest: Quilted undersuit, dark-chrome shoulder carapace, chest life-support box w/ micro-LEDs & 7-panel matte-black cloak!
  const p1Chest = tagP1(new THREE.Group());
  const p1Torso = new THREE.Mesh(
    makeLathe([[0.255, -0.02], [0.305, 0.14], [0.335, 0.28], [0.295, 0.38], [0.13, 0.42]], 18),
    matQuiltedBlack
  );
  p1Torso.scale.set(1.16, 1, 0.80);
  p1Torso.castShadow = true;
  p1Chest.add(p1Torso);

  const p1Carapace = new THREE.Mesh(makeCurvedShell(0.355, Math.PI * 1.15, 0.20, 0.026, 16), matDarkChrome);
  p1Carapace.position.set(0, 0.41, 0.0);
  p1Carapace.scale.set(1.16, 1, 0.84);
  p1Carapace.castShadow = true;
  p1Chest.add(p1Carapace);

  // Chest life-support control box w/ crisp red/blue/white micro-LEDs!
  const lifeBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.065), matDarkChrome);
  lifeBox.position.set(0, 0.19, 0.28);
  p1Chest.add(lifeBox);
  const ledSpec = [
    [-0.06, 0.24, matLedRed], [0.0, 0.24, matLedBlue], [0.06, 0.24, matLedWhite],
    [-0.06, 0.17, matLedBlue], [0.0, 0.17, matLedRed], [0.06, 0.17, matLedRed],
    [-0.04, 0.11, matLedWhite], [0.04, 0.11, matLedBlue]
  ];
  for (const [lx, ly, lm] of ledSpec) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.015), lm);
    led.position.set(lx, ly, 0.318);
    p1Chest.add(led);
  }

  // 7-panel matte-black cloak anchored STRICTLY behind the back (cohesive flowing cape, never wraps across sword arm!)
  const cloakPanels = [];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.11;
    const pivot = new THREE.Group();
    pivot.position.set(spread * 0.64, 0.36, -0.27 - Math.abs(spread) * 0.06);
    pivot.rotation.y = Math.PI + spread * 0.22;
    const len = 1.62 + (1 - Math.abs(i - 3) / 3.5) * 0.16;
    const pMesh = new THREE.Mesh(makeCurvedShell(0.28, 0.48, len, 0.014, 8), matBlackCloak);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pivot.add(pMesh);
    p1Chest.add(pivot);
    cloakPanels.push({ pivot, idx: i, baseRotY: Math.PI + spread * 0.22 });
  }
  chest.add(p1Chest);

  // Phase II Sentinel Chest: Broad predatory dark-titanium scale torso + 6 glowing ribbed chest/side vent fins!
  const p2Chest = tagP2(new THREE.Group());
  const p2Torso = new THREE.Mesh(
    makeLathe([[0.24, -0.02], [0.33, 0.14], [0.39, 0.30], [0.34, 0.42], [0.15, 0.46]], 14),
    matSentinelScale
  );
  p2Torso.scale.set(1.22, 1, 0.84);
  p2Torso.castShadow = true;
  p2Chest.add(p2Torso);

  // Raised angular Sentinel collar ridge + 6 glowing ribbed chest/side vent fins!
  for (let v = 0; v < 3; v++) {
    const vy = 0.12 + v * 0.095;
    const vw = 0.24 + v * 0.06;
    const ventF = new THREE.Mesh(new THREE.BoxGeometry(vw, 0.036, 0.05), matVent);
    ventF.position.set(0, vy, 0.315 + v * 0.012);
    p2Chest.add(ventF);
    for (const side of [-1, 1]) {
      const ventS = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.16), matVent);
      ventS.position.set(side * (0.31 + v * 0.04), vy, 0.08);
      ventS.rotation.y = side * 0.35;
      p2Chest.add(ventS);
    }
  }
  chest.add(p2Chest);

  const chestTarget = new THREE.Object3D();
  chestTarget.position.set(0, 0.18, 0.30);
  chest.add(chestTarget);

  const laserOrigin = new THREE.Object3D();
  laserOrigin.position.set(0, 0.24, 0.38);
  chest.add(laserOrigin);

  // --- Neck -> Head: Phase I Glossy Flared Black Helmet/Respirator vs Phase II Slit Robotic Sentinel Head ---
  const neck = new THREE.Group();
  neck.position.y = 0.42;
  chest.add(neck);

  // Armored dark robotic / dark-lord neck column connecting torso seamlessly to head (ZERO gap!)
  const neckCol = new THREE.Mesh(
    makeLathe([[0.125, -0.04], [0.098, 0.06], [0.102, 0.16]], 14),
    matSentinelDark
  );
  neck.add(neckCol);
  const p2NeckRing = tagP2(new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.026, 8, 16), matSentinelScale));
  p2NeckRing.rotation.x = Math.PI * 0.5;
  p2NeckRing.position.y = 0.03;
  neck.add(p2NeckRing);

  const head = new THREE.Group();
  head.position.y = 0.16;
  neck.add(head);

  const p1Head = tagP1(new THREE.Group());
  // Glossy flared obsidian-black Vader-style sweeping helmet dome
  const p1Dome = new THREE.Mesh(
    makeLathe([
      [0.245, -0.10],
      [0.215, -0.02],
      [0.182, 0.08],
      [0.168, 0.16],
      [0.118, 0.23],
      [0.042, 0.26],
      [0.001, 0.265]
    ], 22),
    matGlossHelmet
  );
  p1Dome.scale.set(1.04, 1.0, 1.12);
  p1Dome.castShadow = true;
  p1Head.add(p1Dome);

  // Faceted triangular respirator grill + brow ridge + glossy dark lenses
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.10), matGlossHelmet);
  brow.position.set(0, 0.082, 0.155);
  brow.rotation.x = 0.24;
  p1Head.add(brow);
  const resp = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.17, 4), matDarkChrome);
  resp.rotation.y = Math.PI * 0.25;
  resp.position.set(0, -0.032, 0.162);
  p1Head.add(resp);
  for (let g = 0; g < 3; g++) {
    const grill = new THREE.Mesh(new THREE.BoxGeometry(0.11 - g * 0.025, 0.014, 0.04), matSentinelDark);
    grill.position.set(0, -0.072 + g * 0.032, 0.215 - g * 0.01);
    p1Head.add(grill);
  }
  head.add(p1Head);

  // Phase II Vertical-Slit Robotic Sentinel Head!
  const p2Head = tagP2(new THREE.Group());
  const p2Skull = new THREE.Mesh(
    makeLathe([
      [0.001, -0.10],
      [0.095, -0.07],
      [0.138, 0.02],
      [0.148, 0.12],
      [0.112, 0.21],
      [0.001, 0.25]
    ], 16),
    matSentinelScale
  );
  p2Skull.scale.set(0.95, 1.05, 1.12);
  p2Skull.castShadow = true;
  p2Head.add(p2Skull);

  // Narrow center vertical head seam + sharp slanted glowing eye slits!
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.26, 0.05), matSentinelDark);
  seam.position.set(0, 0.06, 0.146);
  p2Head.add(seam);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.022), matSentinelEye);
    eye.position.set(side * 0.052, 0.052, 0.152);
    eye.rotation.z = side * 0.24;
    p2Head.add(eye);
  }
  head.add(p2Head);

  // --- Seamless Nested Articulated Arms (ZERO detached shoulder/elbow spheres!) ---
  function buildVardarArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.15, 0.33, 0);
    chest.add(clavicle);

    // Sculpted shoulder-bridge connector inside clavicle so chest -> deltoid never separates on overhead raises!
    const p1Bridge = tagP1(new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.098, 0.22, 10), matDarkChrome));
    p1Bridge.rotation.z = sign * Math.PI * 0.5;
    p1Bridge.position.set(sign * 0.09, -0.01, 0);
    clavicle.add(p1Bridge);
    const p2Bridge = tagP2(new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.112, 0.24, 10), matSentinelScale));
    p2Bridge.rotation.z = sign * Math.PI * 0.5;
    p2Bridge.position.set(sign * 0.10, -0.01, 0);
    clavicle.add(p2Bridge);

    // Tucked snugly inside torso shoulder socket (0.15 + 0.18 = 0.33 m, flush with chest shell!)
    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.18, -0.02, 0);
    clavicle.add(upperArm);

    const p1Up = tagP1(new THREE.Group());
    // Snug shoulder cap matching upper-arm diameter (0.088 m) + curved deltoid pauldron w/ steel rim!
    p1Up.add(new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), matDarkChrome));
    const p1Pauldron = new THREE.Mesh(makeCurvedShell(0.115, Math.PI * 0.85, 0.14, 0.016, 10), matDarkChrome);
    p1Pauldron.rotation.y = sign * Math.PI * 0.5;
    p1Pauldron.position.set(0, 0.055, 0);
    p1Pauldron.castShadow = true;
    p1Up.add(p1Pauldron);
    const p1PauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 6, 12), matArmorTrim);
    p1PauldronRim.rotation.x = Math.PI * 0.5;
    p1PauldronRim.position.set(0, -0.065, 0);
    p1Up.add(p1PauldronRim);
    const p1Bi = new THREE.Mesh(makeLathe([[0.088, 0.02], [0.086, -0.18], [0.072, -0.40]], 12), matQuiltedBlack);
    p1Bi.castShadow = true;
    p1Up.add(p1Bi);
    upperArm.add(p1Up);

    const p2Up = tagP2(new THREE.Group());
    p2Up.add(new THREE.Mesh(new THREE.SphereGeometry(0.098, 12, 10), matSentinelDark));
    const p2Pauldron = new THREE.Mesh(new THREE.ConeGeometry(0.185, 0.30, 6), matSentinelScale);
    p2Pauldron.rotation.z = sign * -0.52;
    p2Pauldron.position.set(sign * 0.04, 0.045, 0);
    p2Pauldron.castShadow = true;
    p2Up.add(p2Pauldron);
    const p2Bi = new THREE.Mesh(makeLathe([[0.098, 0.02], [0.106, -0.18], [0.082, -0.40]], 12), matSentinelScale);
    p2Bi.castShadow = true;
    p2Up.add(p2Bi);
    upperArm.add(p2Up);

    // Snug overlapping elbow joint (y = -0.39 -> embeds 0.01 m inside upperArm with ZERO gaps!)
    const elbow = new THREE.Group();
    elbow.position.y = -0.39;
    upperArm.add(elbow);
    const p1ElCap = tagP1(new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), matArmorTrim));
    const p2ElCap = tagP2(new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), matSentinelDark));
    elbow.add(p1ElCap, p2ElCap);

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const p1Gaunt = tagP1(new THREE.Mesh(makeLathe([[0.074, 0.015], [0.078, -0.14], [0.062, -0.38]], 12), matDarkChrome));
    p1Gaunt.castShadow = true;
    forearm.add(p1Gaunt);
    // High-contrast steel/crimson forearm cuffs so weapon arm & swing path pop cleanly on GFX: LOW!
    const p1Cuff = tagP1(new THREE.Mesh(new THREE.TorusGeometry(0.067, 0.011, 6, 12), isRight ? matCrimsonTrim : matArmorTrim));
    p1Cuff.rotation.x = Math.PI * 0.5;
    p1Cuff.position.y = -0.30;
    forearm.add(p1Cuff);
    const p1ForeBand = tagP1(new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.009, 6, 12), matArmorTrim));
    p1ForeBand.rotation.x = Math.PI * 0.5;
    p1ForeBand.position.y = -0.12;
    forearm.add(p1ForeBand);

    const p2Gaunt = tagP2(new THREE.Mesh(makeLathe([[0.084, 0.015], [0.096, -0.14], [0.072, -0.38]], 12), matSentinelScale));
    p2Gaunt.castShadow = true;
    forearm.add(p2Gaunt);

    const wrist = new THREE.Group();
    wrist.position.y = -0.38;
    forearm.add(wrist);
    const hand = buildGrippingHand(matDarkChrome, matArmorTrim, true);
    hand.scale.setScalar(1.32);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildVardarArm(true);
  const armL = buildVardarArm(false);

  // --- Phase II Outer Left-Forearm Scale Bracer-Buckler (mounted cleanly on outer forearm so left hand grips 2nd plasma sword!) ---
  const sentinelShieldGroup = tagP2(new THREE.Group());
  sentinelShieldGroup.position.set(0.16, -0.18, 0.04);
  sentinelShieldGroup.scale.setScalar(0.84);
  sentinelShieldGroup.rotation.set(Math.PI * 0.44, 0.42, -0.22);
  const shShape = new THREE.Shape();
  shShape.moveTo(0, 0.54);
  shShape.lineTo(0.36, 0.32);
  shShape.lineTo(0.32, -0.32);
  shShape.lineTo(0, -0.54);
  shShape.lineTo(-0.32, -0.32);
  shShape.lineTo(-0.36, 0.32);
  shShape.closePath();
  const shGeo = new THREE.ExtrudeGeometry(shShape, {
    depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2
  });
  shGeo.translate(0, 0, -0.03);
  const shMesh = new THREE.Mesh(shGeo, matSentinelScale);
  shMesh.castShadow = true;
  sentinelShieldGroup.add(shMesh);

  // Glowing crimson geometric inner seams on the Sentinel Shield!
  for (const ang of [0, Math.PI * 0.33, -Math.PI * 0.33]) {
    const seamLine = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.68, 0.08), matRedGlow);
    seamLine.rotation.z = ang;
    seamLine.position.z = 0.015;
    sentinelShieldGroup.add(seamLine);
  }
  armL.forearm.add(sentinelShieldGroup);

  // --- Dual Weapons: TWO Matching Crimson-Red Neon Plasma Swords (P1 & P2 Sentinel lengths, Right + Left hands!) ---
  function buildVardarPlasmaSword() {
    const pivot = new THREE.Group();
    const mount = new THREE.Group();
    mount.rotation.x = Math.PI;
    pivot.add(mount);

    const p1Grp = tagP1(new THREE.Group());
    const p1Hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.44, 12), matDarkChrome);
    p1Hilt.position.y = -0.10;
    p1Grp.add(p1Hilt);
    const p1Emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.09, 12), matGlossHelmet);
    p1Emitter.position.y = 0.14;
    p1Grp.add(p1Emitter);
    const p1Core = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.023, 1.98, 10), matRedCore);
    p1Core.position.y = 1.15;
    p1Grp.add(p1Core);
    const p1Sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 2.02, 12), matRedGlow);
    p1Sheath.position.y = 1.15;
    p1Grp.add(p1Sheath);
    mount.add(p1Grp);

    const p2Grp = tagP2(new THREE.Group());
    const p2Hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.56, 10), matSentinelDark);
    p2Hilt.position.y = -0.16;
    p2Grp.add(p2Hilt);
    const p2Guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.10), matSentinelScale);
    p2Guard.position.y = 0.14;
    p2Grp.add(p2Guard);
    const p2Slab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.18, 0.042), matSentinelScale);
    p2Slab.position.y = 1.28;
    p2Slab.castShadow = true;
    p2Grp.add(p2Slab);
    const p2TipCone = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.44, 4), matSentinelScale);
    p2TipCone.rotation.y = Math.PI * 0.25;
    p2TipCone.scale.set(1.0, 1.0, 0.35);
    p2TipCone.position.y = 2.58;
    p2Grp.add(p2TipCone);
    for (const side of [-1, 1]) {
      const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.034, 2.38, 0.056), matRedGlow);
      edgeGlow.position.set(side * 0.092, 1.36, 0);
      p2Grp.add(edgeGlow);
      const edgeCore = new THREE.Mesh(new THREE.BoxGeometry(0.012, 2.36, 0.032), matRedCore);
      edgeCore.position.set(side * 0.096, 1.36, 0);
      p2Grp.add(edgeCore);
    }
    mount.add(p2Grp);

    const wHilt = new THREE.Object3D();
    wHilt.position.set(0, 0, 0);
    mount.add(wHilt);
    const bBase = new THREE.Object3D();
    bBase.position.set(0, 0.16, 0);
    mount.add(bBase);
    const bTip = new THREE.Object3D();
    bTip.position.set(0, 2.16, 0); // dynamically extended to 2.78 in Phase II!
    mount.add(bTip);

    const gMat = new THREE.SpriteMaterial({
      map: tex.starGlint,
      color: new THREE.Color(2.2, 0.52, 0.58),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false
    });
    const gSprite = new THREE.Sprite(gMat);
    gSprite.position.set(0, 0.18, 0);
    gSprite.scale.set(0.42, 0.42, 1);
    mount.add(gSprite);

    return { pivot, mount, weaponHilt: wHilt, bladeBase: bBase, bladeTip: bTip, glintSprite: gSprite, glintMat: gMat };
  }

  const vSwordR = buildVardarPlasmaSword();
  const vSwordL = buildVardarPlasmaSword();
  armR.hand.add(vSwordR.pivot);
  armL.hand.add(vSwordL.pivot);
  const weaponPivot = vSwordR.pivot;
  const swordMount = vSwordR.mount;
  const bladeBase = vSwordR.bladeBase;
  const bladeTip = vSwordR.bladeTip;
  const glintSprite = vSwordR.glintSprite;
  const glintMat = vSwordR.glintMat;

  // --- Articulated Armored Legs (Phase I Greaves + Phase II Tall Scale Sentinel Legs) ---
  function buildVardarLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.17, -0.05, 0);
    pelvis.add(thigh);
    const p1Th = tagP1(new THREE.Mesh(makeLathe([[0.135, 0], [0.155, -0.24], [0.118, -0.55]], 12), matQuiltedBlack));
    p1Th.castShadow = true;
    thigh.add(p1Th);
    const p2Th = tagP2(new THREE.Mesh(makeLathe([[0.145, 0], [0.168, -0.22], [0.112, -0.55]], 12), matSentinelScale));
    p2Th.castShadow = true;
    thigh.add(p2Th);

    const knee = new THREE.Group();
    knee.position.y = -0.55;
    thigh.add(knee);
    knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.102, 12, 8), matDarkChrome));

    const shin = new THREE.Group();
    knee.add(shin);
    const p1Sh = tagP1(new THREE.Mesh(makeLathe([[0.102, 0], [0.112, -0.16], [0.078, -0.54]], 12), matDarkChrome));
    p1Sh.castShadow = true;
    shin.add(p1Sh);
    const p2Sh = tagP2(new THREE.Mesh(makeLathe([[0.110, 0], [0.125, -0.16], [0.074, -0.54]], 12), matSentinelScale));
    p2Sh.castShadow = true;
    shin.add(p2Sh);

    const ankle = new THREE.Group();
    ankle.position.y = -0.54;
    shin.add(ankle);
    const foot = new THREE.Group();
    ankle.add(foot);
    const boot = new THREE.Mesh(
      makeLathe([[0.01, -0.07], [0.082, -0.058], [0.086, -0.03], [0.072, -0.01], [0.01, -0.005]], 10),
      matDarkChrome
    );
    boot.scale.set(0.96, 1.0, 2.2);
    boot.position.set(0, -0.012, 0.075);
    boot.castShadow = true;
    foot.add(boot);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildVardarLeg(true);
  const legL = buildVardarLeg(false);

  // --- 5 Orbiting Hexagonal Crimson Aura Shields (attached to root around r = 2.2 m!) ---
  const auraShieldsGroup = new THREE.Group();
  auraShieldsGroup.visible = false;
  root.add(auraShieldsGroup);

  const auraShieldMat = new THREE.MeshBasicMaterial({
    map: tex.hexShield,
    color: new THREE.Color(1.9, 0.45, 0.72),
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const auraShieldPanels = [];
  for (let i = 0; i < 5; i++) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), auraShieldMat);
    auraShieldsGroup.add(panel);
    auraShieldPanels.push(panel);
  }

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 2.15),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.72, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'vardar',
    gripMode: 'dual',
    root, rigScaleGroup, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot, swordMount, rightSwordMount: vSwordR.mount,
    leftWeaponPivot: vSwordL.pivot, leftSwordMount: vSwordL.mount,
    weaponHilt: vSwordR.weaponHilt, leftWeaponHilt: vSwordL.weaponHilt,
    bladeBase, bladeTip,
    leftBladeBase: vSwordL.bladeBase, leftBladeTip: vSwordL.bladeTip,
    glintSprite, glintMat, leftGlintSprite: vSwordL.glintSprite, leftGlintMat: vSwordL.glintMat,
    p1Parts, p2Parts, cloakPanels,
    matVent, matSentinelEye,
    auraShieldsGroup, auraShieldPanels, auraShieldMat,
    chestTarget, laserOrigin, dropShadow, flashMaterials,
    setSheathed() {}
  };
}

/* ==========================================================================
   7. Boss #4 — "The Sun King" (2.85 m, Gwyn-Inspired White-Robed Fire Monarch)
      - Tall 9-prong jagged antique-bronze/gold crown, pale-ash king face with
        piercing pale-gold ember eyes, flowing silver-white hair & parted beard
      - High-contrast ivory-white gold-brocade royal robes, feathered champagne
        shoulder mantle, gold medallion belt & 7 articulated spring-damped panels
      - ~3.1 m blazing fire greatsword with tight layered flame sheath (NO orb!)
   ========================================================================== */
export function createSunKingModel(scene) {
  const tex = getTextures();

  const matRobe = new THREE.MeshStandardMaterial({
    map: tex.sunKingRobe.map,
    normalMap: tex.sunKingRobe.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.sunKingRobe.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.65,
    side: THREE.DoubleSide
  });
  const matRobeInner = new THREE.MeshStandardMaterial({
    color: 0xddd6c6,
    normalMap: tex.sunKingRobe.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.90,
    metalness: 0.02
  });
  const matPlume = new THREE.MeshStandardMaterial({
    color: 0xe4d7ba,
    roughness: 0.82,
    metalness: 0.06,
    side: THREE.DoubleSide
  });
  const matPlumeDark = new THREE.MeshStandardMaterial({
    color: 0xcbb688,
    roughness: 0.80,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  const matGold = new THREE.MeshStandardMaterial({
    map: tex.kurodaGold.map,
    normalMap: tex.kurodaGold.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0xd9ad4a,
    roughness: 0.30,
    metalness: 0.84,
    envMapIntensity: 1.05
  });
  const matBronze = new THREE.MeshStandardMaterial({
    color: 0x7c5a2c,
    roughness: 0.42,
    metalness: 0.76
  });
  const matAshSkin = new THREE.MeshStandardMaterial({
    color: 0xc7bbb0,
    roughness: 0.78,
    metalness: 0.02
  });
  const matWhiteHair = new THREE.MeshStandardMaterial({
    color: 0xedeae2,
    roughness: 0.76,
    metalness: 0.04
  });
  const matEmberEye = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.85, 0.78),
    toneMapped: false
  });
  const matBladeSteel = new THREE.MeshStandardMaterial({
    color: 0x302a26,
    roughness: 0.34,
    metalness: 0.86
  });
  // Sleek controlled flame sheath (dark steel blade stays clearly readable — NO blinding white saber blowout!)
  const matFlameInner = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.75, 1.28, 0.42),
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const matFlameOuter = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 0.52, 0.08),
    transparent: true,
    opacity: 0.44,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const matWrap = new THREE.MeshStandardMaterial({
    color: 0x9b8e7a,
    roughness: 0.88,
    metalness: 0.02
  });
  const matSocketDark = new THREE.MeshBasicMaterial({ color: 0x161210 });

  const flashMaterials = [matRobe, matGold, matPlume];

  const root = new THREE.Group();
  const rigScaleGroup = new THREE.Group();
  rigScaleGroup.scale.setScalar(1.16); // ~2.85 m towering Gwyn-inspired monarch!
  root.add(rigScaleGroup);

  const pelvis = new THREE.Group();
  pelvis.position.y = 1.16;
  rigScaleGroup.add(pelvis);

  // Ornate Gold-Linked Waist Medallion Belt
  const waistCore = new THREE.Mesh(
    makeLathe([[0.195, -0.09], [0.220, 0.0], [0.205, 0.11]], 18),
    matRobeInner
  );
  waistCore.scale.set(1.08, 1.0, 0.86);
  pelvis.add(waistCore);

  const beltRing = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.024, 8, 24), matGold);
  beltRing.rotation.x = Math.PI * 0.5;
  beltRing.scale.set(1.08, 0.88, 1);
  beltRing.position.y = 0.03;
  pelvis.add(beltRing);

  for (let m = 0; m < 8; m++) {
    const a = (m / 8) * Math.PI * 2;
    const med = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.018, 10), matGold);
    med.rotation.x = Math.PI * 0.5;
    med.rotation.z = -a;
    med.position.set(Math.sin(a) * 0.232, 0.03, Math.cos(a) * 0.194);
    pelvis.add(med);
  }

  // 7 Articulated Tattered White-Gold Lower Robe Panels driven by spring/inertia physics
  const cloakPanels = [];
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.85 + (i / 6) * Math.PI * 1.70 + Math.PI;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * 0.21, 0.02, Math.cos(a) * 0.18);
    pivot.rotation.y = a;
    const len = 1.06 + (i % 2) * 0.08;
    const pMesh = new THREE.Mesh(makeCurvedShell(0.23, 0.62, len, 0.014, 8), matRobe);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pivot.add(pMesh);
    pelvis.add(pivot);
    cloakPanels.push({ pivot, idx: i });
  }

  // Spine -> Chest (Regal White Royal Robes + Gold Brocade Stole + Feathered Shoulder Mantle)
  const spine = new THREE.Group();
  spine.position.y = 0.12;
  pelvis.add(spine);

  const lowerTorso = new THREE.Mesh(
    makeLathe([[0.196, -0.02], [0.205, 0.12], [0.242, 0.28]], 18),
    matRobe
  );
  lowerTorso.scale.set(1.08, 1.0, 0.82);
  lowerTorso.castShadow = true;
  spine.add(lowerTorso);

  const chest = new THREE.Group();
  chest.position.y = 0.26;
  spine.add(chest);

  const upperTorso = new THREE.Mesh(
    makeLathe([
      [0.240, -0.02],
      [0.288, 0.14],
      [0.304, 0.28],
      [0.260, 0.38],
      [0.145, 0.42]
    ], 20),
    matRobe
  );
  upperTorso.scale.set(1.12, 1.0, 0.82);
  upperTorso.castShadow = true;
  chest.add(upperTorso);

  // Embossed gold chest stole & collar trim
  const chestStole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.022), matGold);
  chestStole.position.set(0, 0.10, 0.238);
  chestStole.rotation.x = -0.06;
  chest.add(chestStole);

  const chestMedallion = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 8, 16), matGold);
  chestMedallion.position.set(0, 0.27, 0.246);
  chest.add(chestMedallion);

  // Layered Plumed / Feathered Shoulder Mantle draped cleanly downward across the back & shoulders!
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.72 + (i / 9) * Math.PI * 1.44 + Math.PI;
    const feather = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -0.16, 0.12),
        new THREE.Vector3(0, -0.38, 0.16)
      ], 0.056, 0.010, 8, 6),
      i % 2 === 0 ? matPlume : matPlumeDark
    );
    feather.position.set(Math.sin(a) * 0.20, 0.37, Math.cos(a) * 0.16);
    feather.rotation.y = a;
    feather.castShadow = true;
    chest.add(feather);
  }

  // --- Neck -> Ancient King Head, Wild White Hair, Parted Beard & 9-Prong Jagged Gold Crown ---
  const neck = new THREE.Group();
  neck.position.y = 0.42;
  chest.add(neck);

  const neckCol = new THREE.Mesh(
    makeLathe([[0.098, -0.03], [0.082, 0.06], [0.084, 0.15]], 14),
    matAshSkin
  );
  neck.add(neckCol);

  const head = new THREE.Group();
  head.position.y = 0.16;
  neck.add(head);

  // Gaunt weathered ancient monarch skull & face
  const faceMesh = new THREE.Mesh(
    makeLathe([
      [0.001, -0.11],
      [0.056, -0.095],
      [0.094, -0.045],
      [0.116, 0.025],
      [0.120, 0.095],
      [0.098, 0.152],
      [0.001, 0.185]
    ], 18),
    matAshSkin
  );
  faceMesh.scale.set(0.92, 1.02, 1.02);
  faceMesh.castShadow = true;
  head.add(faceMesh);

  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.016, 0.072, 6), matAshSkin);
  nose.position.set(0, 0.012, 0.122);
  nose.rotation.x = 0.20;
  head.add(nose);

  const browRidge = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.024, 0.045), matAshSkin);
  browRidge.position.set(0, 0.058, 0.108);
  head.add(browRidge);

  // Recessed shadowed sockets + piercing pale-gold ember eyes!
  for (const side of [-1, 1]) {
    const sock = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 6), matSocketDark);
    sock.scale.set(1.3, 0.72, 0.55);
    sock.position.set(side * 0.038, 0.034, 0.108);
    head.add(sock);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), matEmberEye);
    eye.position.set(side * 0.038, 0.034, 0.118);
    head.add(eye);
  }

  // Sweeping Layered Parted Silver-White Beard & Mustache!
  for (const side of [-1, 1]) {
    const beardLock = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(side * 0.032, -0.045, 0.108),
        new THREE.Vector3(side * 0.068, -0.18, 0.142),
        new THREE.Vector3(side * 0.095, -0.34, 0.122),
        new THREE.Vector3(side * 0.072, -0.46, 0.092)
      ], 0.044, 0.010, 10, 8),
      matWhiteHair
    );
    beardLock.castShadow = true;
    head.add(beardLock);

    const stache = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(0, -0.026, 0.122),
        new THREE.Vector3(side * 0.058, -0.042, 0.120),
        new THREE.Vector3(side * 0.102, -0.095, 0.096)
      ], 0.018, 0.006, 8, 6),
      matWhiteHair
    );
    head.add(stache);
  }
  const centerBeard = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, -0.065, 0.105),
      new THREE.Vector3(0, -0.22, 0.132),
      new THREE.Vector3(0, -0.40, 0.105)
    ], 0.046, 0.012, 8, 8),
    matWhiteHair
  );
  head.add(centerBeard);

  // Wild Flowing Silver-White Mane cascading cleanly down temples & behind shoulders (NO stray upward spikes!)
  for (let h = 0; h < 7; h++) {
    const a = -Math.PI * 0.65 + (h / 6) * Math.PI * 1.30 + Math.PI;
    const lock = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(Math.sin(a) * 0.102, 0.09, Math.cos(a) * 0.102),
        new THREE.Vector3(Math.sin(a) * 0.150, -0.08, Math.cos(a) * 0.145),
        new THREE.Vector3(Math.sin(a) * 0.175, -0.30, Math.cos(a) * 0.165)
      ], 0.032, 0.008, 8, 6),
      matWhiteHair
    );
    lock.castShadow = true;
    head.add(lock);
  }

  // Tall Spiky 9-Prong Antique-Bronze/Gold Gwyn Crown!
  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.122, 0.072, 18, 1, true), matGold);
  crownBand.position.y = 0.145;
  crownBand.castShadow = true;
  head.add(crownBand);
  const crownRim = new THREE.Mesh(new THREE.TorusGeometry(0.126, 0.014, 8, 20), matBronze);
  crownRim.rotation.x = Math.PI * 0.5;
  crownRim.position.y = 0.114;
  head.add(crownRim);

  for (let p = 0; p < 9; p++) {
    const a = (p / 9) * Math.PI * 2;
    const frontBias = Math.max(0, Math.cos(a)); // tallest jagged prongs at front brow!
    const prongH = 0.14 + frontBias * 0.15 + ((p % 2) * 0.045);
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.022, prongH, 4), p % 2 === 0 ? matGold : matBronze);
    prong.position.set(Math.sin(a) * 0.128, 0.175 + prongH * 0.48, Math.cos(a) * 0.128);
    prong.rotation.z = -Math.sin(a) * 0.16;
    prong.rotation.x = Math.cos(a) * 0.16;
    prong.castShadow = true;
    head.add(prong);
  }

  // Subtle Solar Frenzy crown ember halo (hidden until <= 50% HP Frenzy!)
  const crownFrenzyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.35, 0.35),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const crownFrenzyRing = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.016, 6, 24), crownFrenzyMat);
  crownFrenzyRing.rotation.x = Math.PI * 0.5;
  crownFrenzyRing.position.y = 0.23;
  head.add(crownFrenzyRing);

  // --- Seamless Nested Articulated Arms (ZERO detached spheres!) ---
  function buildKingArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.15, 0.33, 0);
    chest.add(clavicle);

    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.21, 10), matRobeInner);
    bridge.rotation.z = sign * Math.PI * 0.5;
    bridge.position.set(sign * 0.085, -0.01, 0);
    clavicle.add(bridge);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.175, -0.02, 0);
    clavicle.add(upperArm);

    upperArm.add(new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), matRobe));
    const upperSleeve = new THREE.Mesh(makeLathe([[0.092, 0.02], [0.106, -0.18], [0.090, -0.40]], 12), matRobe);
    upperSleeve.castShadow = true;
    upperArm.add(upperSleeve);

    const elbow = new THREE.Group();
    elbow.position.y = -0.39;
    upperArm.add(elbow);
    elbow.add(new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), matRobeInner));

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const foreSleeve = new THREE.Mesh(makeLathe([[0.080, 0.015], [0.082, -0.14], [0.068, -0.38]], 12), matWrap);
    foreSleeve.castShadow = true;
    forearm.add(foreSleeve);
    // Gilded antique-gold wrist bracers
    const bracer = new THREE.Mesh(makeLathe([[0.076, -0.14], [0.072, -0.35]], 12), matGold);
    forearm.add(bracer);

    const wrist = new THREE.Group();
    wrist.position.y = -0.38;
    forearm.add(wrist);
    const hand = buildGrippingHand(matAshSkin, matGold, true);
    hand.scale.setScalar(1.26);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }

  const armR = buildKingArm(true);
  const armL = buildKingArm(false);

  // --- Blazing Fire Greatsword (~3.1 m world length, sleek tight flame ribbon — ZERO glare ball!) ---
  const weaponPivot = new THREE.Group();
  armR.hand.add(weaponPivot);

  const swordMount = new THREE.Group();
  swordMount.rotation.x = Math.PI;
  weaponPivot.add(swordMount);

  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.50, 10), matWrap);
  hilt.position.y = -0.10;
  swordMount.add(hilt);
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), matGold);
  pommel.position.y = -0.38;
  swordMount.add(pommel);
  const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.052, 0.075), matGold);
  crossguard.position.y = 0.16;
  swordMount.add(crossguard);
  for (const side of [-1, 1]) {
    const quillon = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 4), matGold);
    quillon.rotation.z = side * -Math.PI * 0.5;
    quillon.position.set(side * 0.25, 0.16, 0);
    swordMount.add(quillon);
  }

  // Sculpted notched dark-steel greatsword blade (2.20 m local * 1.16 = 2.55 m blade!)
  const bladeSlab = new THREE.Mesh(new THREE.BoxGeometry(0.115, 1.92, 0.030), matBladeSteel);
  bladeSlab.position.y = 1.14;
  bladeSlab.castShadow = true;
  swordMount.add(bladeSlab);
  const bladeTipCone = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.36, 4), matBladeSteel);
  bladeTipCone.rotation.y = Math.PI * 0.25;
  bladeTipCone.scale.set(1.0, 1.0, 0.36);
  bladeTipCone.position.y = 2.28;
  swordMount.add(bladeTipCone);

  // Tightly hugged layered flame sheath (cross-planes tapering along blade — crisp silhouette!)
  const flameGroup = new THREE.Group();
  for (const rotY of [0, Math.PI * 0.5]) {
    const innerF = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 2.24), matFlameInner);
    innerF.position.y = 1.28;
    innerF.rotation.y = rotY;
    flameGroup.add(innerF);

    const outerF = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 2.34), matFlameOuter);
    outerF.position.y = 1.32;
    outerF.rotation.y = rotY + 0.28;
    flameGroup.add(outerF);
  }
  swordMount.add(flameGroup);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  swordMount.add(weaponHilt);
  const bladeBase = new THREE.Object3D();
  bladeBase.position.set(0, 0.20, 0);
  swordMount.add(bladeBase);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 2.42, 0);
  swordMount.add(bladeTip);
  const secondaryGripAnchor = new THREE.Object3D();
  secondaryGripAnchor.position.set(0, -0.26, 0);
  swordMount.add(secondaryGripAnchor);
  swordMount.userData.offHandGrip = secondaryGripAnchor;

  const glintMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(2.4, 1.55, 0.52),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glintSprite = new THREE.Sprite(glintMat);
  glintSprite.position.set(0, 0.20, 0);
  glintSprite.scale.set(0.48, 0.48, 1);
  swordMount.add(glintSprite);

  // --- Articulated Legs & Wrapped Sandals ---
  function buildKingLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.16, -0.05, 0);
    pelvis.add(thigh);
    const thMesh = new THREE.Mesh(makeLathe([[0.12, 0], [0.128, -0.24], [0.098, -0.54]], 12), matRobeInner);
    thMesh.castShadow = true;
    thigh.add(thMesh);

    const knee = new THREE.Group();
    knee.position.y = -0.54;
    thigh.add(knee);
    knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), matWrap));

    const shin = new THREE.Group();
    knee.add(shin);
    const shMesh = new THREE.Mesh(makeLathe([[0.090, 0], [0.092, -0.22], [0.068, -0.54]], 12), matWrap);
    shMesh.castShadow = true;
    shin.add(shMesh);
    const shinBand = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.012, 6, 12), matGold);
    shinBand.rotation.x = Math.PI * 0.5;
    shinBand.position.y = -0.14;
    shin.add(shinBand);

    const ankle = new THREE.Group();
    ankle.position.y = -0.54;
    shin.add(ankle);
    const foot = new THREE.Group();
    ankle.add(foot);
    const sandal = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.28), matBronze);
    sandal.position.set(0, -0.03, 0.07);
    sandal.castShadow = true;
    foot.add(sandal);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildKingLeg(true);
  const legL = buildKingLeg(false);

  const chestTarget = new THREE.Object3D();
  chestTarget.position.set(0, 0.20, 0.14);
  chest.add(chestTarget);

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.35, 2.35),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.72, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'sun_king',
    gripMode: '2h',
    root, rigScaleGroup, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot, weaponMount: swordMount, swordMount, weaponHilt, bladeBase, bladeTip, secondaryGripAnchor,
    glintSprite, glintMat,
    cloakPanels, flameGroup, matFlameInner, matFlameOuter,
    matEmberEye, crownFrenzyRing, crownFrenzyMat,
    chestTarget, dropShadow, flashMaterials,
    setSheathed() {}
  };
}

/* ==========================================================================
   8. Fighter #4 — "The Crow" (1.80 m, Black-Cloaked Crow-Masked Halberdier)
      - Sculpted matte obsidian crow-beak skull mask + faint pale-silver eyes
      - Layered black feather-ruff cowl, 7-panel flowing matte obsidian cloak
      - Left-gauntlet coiled iron chain cuff (`chainOrigin`) for V Chain-Hook
      - ~2.75 m forged Halberd (crescent axe + needle spear tip + rear hook)
   ========================================================================== */
export function createCrowModel(scene) {
  const tex = getTextures();

  const matCloak = new THREE.MeshStandardMaterial({
    map: tex.crowCloak.map,
    normalMap: tex.crowCloak.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.crowCloak.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.60,
    side: THREE.DoubleSide
  });
  const matMask = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    roughness: 0.40,
    metalness: 0.30,
    envMapIntensity: 0.90
  });
  const matLeather = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.64,
    metalness: 0.14
  });
  const matSilver = new THREE.MeshStandardMaterial({
    color: 0x626c7c,
    roughness: 0.34,
    metalness: 0.84
  });
  const matEyeSlit = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 1.58, 1.80),
    toneMapped: false
  });
  const matShaft = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    roughness: 0.52,
    metalness: 0.52
  });
  const matBlade = new THREE.MeshStandardMaterial({
    color: 0x7e8898,
    roughness: 0.26,
    metalness: 0.88
  });
  const matGourd = new THREE.MeshStandardMaterial({
    color: 0xc25b32,
    roughness: 0.32,
    metalness: 0.12,
    emissive: 0x5c1a06,
    emissiveIntensity: 0.75
  });

  const flashMaterials = [matCloak, matMask, matLeather];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.94;
  root.add(pelvis);

  const waist = new THREE.Mesh(
    makeLathe([[0.150, -0.075], [0.165, 0.0], [0.156, 0.095]], 18),
    matLeather
  );
  waist.scale.set(1.06, 1.0, 0.82);
  waist.castShadow = true;
  pelvis.add(waist);

  const beltTrim = new THREE.Mesh(new THREE.TorusGeometry(0.164, 0.011, 6, 20), matSilver);
  beltTrim.rotation.x = Math.PI * 0.5;
  beltTrim.scale.set(1.06, 0.84, 1);
  beltTrim.position.y = 0.015;
  pelvis.add(beltTrim);

  // Spine -> Chest (Fitted Black Hunter Coat + Antique-Silver Clasp + 7-Panel Obsidian Cloak)
  const spine = new THREE.Group();
  spine.position.y = 0.09;
  pelvis.add(spine);

  const abdomen = new THREE.Mesh(
    makeLathe([[0.150, -0.02], [0.154, 0.10], [0.180, 0.23]], 18),
    matCloak
  );
  abdomen.scale.set(1.08, 1.0, 0.80);
  abdomen.castShadow = true;
  spine.add(abdomen);

  const chest = new THREE.Group();
  chest.position.y = 0.22;
  spine.add(chest);

  const torso = new THREE.Mesh(
    makeLathe([
      [0.180, -0.02],
      [0.214, 0.10],
      [0.224, 0.21],
      [0.195, 0.30],
      [0.105, 0.33]
    ], 18),
    matCloak
  );
  torso.scale.set(1.10, 1.0, 0.78);
  torso.castShadow = true;
  chest.add(torso);

  // Diagonal leather hunter harness & antique-silver crow-crest clasp
  const harness = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(-0.14, 0.28, 0.12),
      new THREE.Vector3(-0.02, 0.15, 0.175),
      new THREE.Vector3(0.14, 0.02, 0.14)
    ], 0.016, 0.016, 10, 6),
    matLeather
  );
  chest.add(harness);
  const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), matSilver);
  clasp.scale.set(1.0, 1.2, 0.45);
  clasp.position.set(0, 0.255, 0.178);
  chest.add(clasp);

  // Layered Black Feather-Ruff Cowl sloping gracefully downward over shoulders (NO vertical spikes!)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const plume = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -0.07, 0.08),
        new THREE.Vector3(0, -0.18, 0.12)
      ], 0.032, 0.006, 6, 5),
      i % 2 === 0 ? matCloak : matMask
    );
    plume.position.set(Math.sin(a) * 0.125, 0.315, Math.cos(a) * 0.115);
    plume.rotation.y = a;
    plume.castShadow = true;
    chest.add(plume);
  }

  // Draped Rear Shoulder Mantle + 7 Full-Length Flowing Obsidian Cloak Panels (behind back!)
  const mantle = new THREE.Mesh(makeCurvedShell(0.225, Math.PI * 0.80, 0.24, 0.016, 14), matCloak);
  mantle.position.set(0, 0.30, -0.02);
  mantle.rotation.y = Math.PI;
  mantle.castShadow = true;
  chest.add(mantle);

  const cloakPanels = [];
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.135;
    const pivot = new THREE.Group();
    pivot.position.set(spread * 0.65, 0.28, -0.175 - Math.abs(spread) * 0.03);
    pivot.rotation.y = Math.PI + spread * 0.52;
    const len = 1.14 + (1 - Math.abs(i - 3) / 3.4) * 0.18;
    const pMesh = new THREE.Mesh(makeCurvedShell(0.22, 0.45, len, 0.012, 8), matCloak);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pivot.add(pMesh);
    chest.add(pivot);
    cloakPanels.push({ pivot, idx: i });
  }

  // --- Neck -> Sculpted Matte Crow Beak Skull Mask & Faint Pale-Silver Eye Slits ---
  const neck = new THREE.Group();
  neck.position.y = 0.33;
  chest.add(neck);

  const neckWrap = new THREE.Mesh(makeLathe([[0.072, -0.02], [0.062, 0.05], [0.064, 0.12]], 12), matCloak);
  neck.add(neckWrap);

  const head = new THREE.Group();
  head.position.y = 0.135;
  neck.add(head);

  // Sleek cowled obsidian cranium
  const hoodCap = new THREE.Mesh(
    makeLathe([
      [0.001, -0.088],
      [0.082, -0.068],
      [0.104, 0.008],
      [0.108, 0.076],
      [0.086, 0.135],
      [0.001, 0.162]
    ], 18),
    matCloak
  );
  hoodCap.scale.set(0.95, 1.0, 1.08);
  hoodCap.castShadow = true;
  head.add(hoodCap);

  // Sculpted matte-lacquer Crow Skull Faceplate
  const skullFace = new THREE.Mesh(
    makeLathe([
      [0.001, -0.078],
      [0.062, -0.052],
      [0.088, 0.015],
      [0.088, 0.082],
      [0.052, 0.125],
      [0.001, 0.134]
    ], 16),
    matMask
  );
  skullFace.scale.set(0.92, 0.98, 0.78);
  skullFace.position.set(0, 0.004, 0.052);
  skullFace.castShadow = true;
  head.add(skullFace);

  // Iconic Curved Predatory Crow Beak extending cleanly forward (+Z)!
  const upperBeak = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, 0.024, 0.095),
      new THREE.Vector3(0, 0.014, 0.185),
      new THREE.Vector3(0, -0.024, 0.258)
    ], 0.036, 0.005, 12, 8),
    matMask
  );
  upperBeak.scale.set(0.84, 1.15, 1.0);
  upperBeak.castShadow = true;
  head.add(upperBeak);

  const lowerBeak = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, -0.022, 0.095),
      new THREE.Vector3(0, -0.030, 0.165),
      new THREE.Vector3(0, -0.038, 0.220)
    ], 0.024, 0.004, 8, 6),
    matLeather
  );
  head.add(lowerBeak);

  // Silver dorsal beak ridge inlay + sharp recessed pale-silver eye slits
  const beakCrest = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, 0.048, 0.105),
      new THREE.Vector3(0, 0.034, 0.175),
      new THREE.Vector3(0, 0.002, 0.238)
    ], 0.006, 0.002, 8, 5),
    matSilver
  );
  head.add(beakCrest);

  for (const side of [-1, 1]) {
    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0085, 0.014), matEyeSlit);
    eyeSlit.position.set(side * 0.040, 0.042, 0.114);
    eyeSlit.rotation.y = side * 0.34;
    eyeSlit.rotation.z = side * 0.16;
    head.add(eyeSlit);
  }

  // --- Seamless Nested Articulated Arms ---
  function buildCrowArm(isRight) {
    const sign = isRight ? -1 : 1;
    const clavicle = new THREE.Group();
    clavicle.position.set(sign * 0.11, 0.27, 0);
    chest.add(clavicle);

    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.16, 10), matCloak);
    bridge.rotation.z = sign * Math.PI * 0.5;
    bridge.position.set(sign * 0.06, -0.008, 0);
    clavicle.add(bridge);

    const upperArm = new THREE.Group();
    upperArm.position.set(sign * 0.125, -0.015, 0);
    clavicle.add(upperArm);

    upperArm.add(new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), matCloak));
    const upMesh = new THREE.Mesh(makeLathe([[0.064, 0.015], [0.062, -0.14], [0.052, -0.30]], 12), matCloak);
    upMesh.castShadow = true;
    upperArm.add(upMesh);

    const elbow = new THREE.Group();
    elbow.position.y = -0.295;
    upperArm.add(elbow);
    elbow.add(new THREE.Mesh(new THREE.SphereGeometry(0.050, 10, 8), matLeather));

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const gaunt = new THREE.Mesh(makeLathe([[0.052, 0.01], [0.054, -0.12], [0.044, -0.28]], 12), matLeather);
    gaunt.castShadow = true;
    forearm.add(gaunt);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.049, 0.007, 6, 12), matSilver);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.y = -0.22;
    forearm.add(cuff);

    const wrist = new THREE.Group();
    wrist.position.y = -0.28;
    forearm.add(wrist);
    const hand = buildGrippingHand(matLeather, matMask, true);
    wrist.add(hand);

    return { clavicle, upperArm, elbow, forearm, wrist, hand };
  }
  const armR = buildCrowArm(true);
  const armL = buildCrowArm(false);

  // Coiled Dark-Iron Chain Cuff + chainOrigin Marker on Left Gauntlet (V Chain-Hook source!)
  const chainCuff = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.012, 6, 14), matSilver);
  chainCuff.rotation.x = Math.PI * 0.5;
  chainCuff.position.y = -0.25;
  armL.forearm.add(chainCuff);
  const chainOrigin = new THREE.Object3D();
  chainOrigin.position.set(0, -0.02, 0.05);
  armL.hand.add(chainOrigin);

  // Healing Gourd in Left Hand (hidden unless drinking)
  const gourdMesh = new THREE.Group();
  const gBot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), matGourd);
  const gTop = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), matGourd);
  gTop.position.y = 0.074;
  gourdMesh.add(gBot, gTop);
  gourdMesh.position.set(0.02, -0.02, 0.04);
  gourdMesh.visible = false;
  armL.hand.add(gourdMesh);

  // --- Long Forged Halberd (+20% lengthened 2H Gothic Polearm!) ---
  const weaponPivot = new THREE.Group();
  armR.hand.add(weaponPivot);

  const halberdGroup = new THREE.Group();
  halberdGroup.rotation.x = Math.PI;
  halberdGroup.scale.setScalar(1.20); // +20% lengthened 2H halberd!
  weaponPivot.add(halberdGroup);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  halberdGroup.add(weaponHilt);
  const secondaryGripAnchor = new THREE.Object3D();
  secondaryGripAnchor.position.set(0, -0.45, 0);
  halberdGroup.add(secondaryGripAnchor);
  halberdGroup.userData.offHandGrip = secondaryGripAnchor;

  // Long dark-ash/gunmetal polearm shaft (-0.85 m -> +1.58 m)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 2.42, 10), matShaft);
  shaft.position.y = 0.36;
  shaft.castShadow = true;
  halberdGroup.add(shaft);

  const buttCap = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.14, 6), matSilver);
  buttCap.rotation.x = Math.PI;
  buttCap.position.y = -0.92;
  halberdGroup.add(buttCap);

  const headCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.028, 0.22, 10), matSilver);
  headCollar.position.y = 1.48;
  halberdGroup.add(headCollar);

  // Straight Razor Needle-Spear Tip extending up +Y (sleek Gothic polearm proportions!)
  const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.38, 4), matBlade);
  spearTip.scale.set(0.42, 1.0, 1.0);
  spearTip.position.y = 1.76;
  spearTip.castShadow = true;
  halberdGroup.add(spearTip);

  // Sleek Curved Crescent Forged Axe Blade projecting along +Z (graceful Gothic silhouette, NOT oversized!)
  const axeShape = new THREE.Shape();
  axeShape.moveTo(0.01, 0.12);
  axeShape.quadraticCurveTo(0.11, 0.18, 0.20, 0.13);
  axeShape.quadraticCurveTo(0.24, 0.0, 0.18, -0.17);
  axeShape.quadraticCurveTo(0.09, -0.16, 0.01, -0.09);
  axeShape.closePath();
  const axeGeo = new THREE.ExtrudeGeometry(axeShape, {
    depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2
  });
  axeGeo.translate(0, 0, -0.006);
  axeGeo.rotateY(-Math.PI * 0.5); // sends +X axe blade onto +Z cutting front!
  axeGeo.computeVertexNormals();
  const axeMesh = new THREE.Mesh(axeGeo, matBlade);
  axeMesh.position.set(0, 1.44, 0);
  axeMesh.castShadow = true;
  halberdGroup.add(axeMesh);

  // Wicked Curved Rear Fluke Hook projecting along -Z
  const rearHook = new THREE.Mesh(
    makeTaperedTube([
      new THREE.Vector3(0, 1.48, -0.02),
      new THREE.Vector3(0, 1.49, -0.11),
      new THREE.Vector3(0, 1.38, -0.19)
    ], 0.018, 0.004, 8, 6),
    matBlade
  );
  rearHook.castShadow = true;
  halberdGroup.add(rearHook);

  const bladeBase = new THREE.Object3D();
  bladeBase.position.set(0, 1.24, 0.02);
  halberdGroup.add(bladeBase);
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 1.94, 0.20);
  halberdGroup.add(bladeTip);

  // Pre-allocated Hidden Articulated Black Feathered Wings (unfurls cleanly on Q Raven's Descent!)
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(0, 0.24, -0.14);
  wingsGroup.visible = false;
  chest.add(wingsGroup);
  const wingFeatherGeo = new THREE.ConeGeometry(0.11, 1.05, 4);
  wingFeatherGeo.scale(0.28, 1.0, 1.0);
  wingFeatherGeo.translate(0, -0.52, 0);
  const buildCrowWing = (side) => {
    const wp = new THREE.Group();
    wp.position.set(side * 0.08, 0, 0);
    const spar = new THREE.Mesh(
      makeTaperedTube([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.55, 0.36, -0.18),
        new THREE.Vector3(side * 1.28, 0.42, -0.34),
        new THREE.Vector3(side * 1.78, 0.14, -0.22)
      ], 0.042, 0.012, 10, 6),
      matCloak
    );
    wp.add(spar);
    for (let f = 0; f < 7; f++) {
      const u = f / 6;
      const fm = new THREE.Mesh(wingFeatherGeo, f % 2 === 0 ? matCloak : matLeather);
      fm.position.set(side * (0.24 + u * 1.44), 0.16 + Math.sin(u * Math.PI) * 0.24, -0.12 - u * 0.18);
      fm.rotation.set(0.22, side * 0.18, side * (0.22 + u * 0.85));
      fm.scale.setScalar(0.75 + Math.sin(u * Math.PI * 0.85) * 0.48);
      wp.add(fm);
    }
    wingsGroup.add(wp);
    return wp;
  };
  const wingL = buildCrowWing(1);
  const wingR = buildCrowWing(-1);

  const glintMat = new THREE.SpriteMaterial({
    map: tex.starGlint,
    color: new THREE.Color(2.0, 2.1, 2.35),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const glintSprite = new THREE.Sprite(glintMat);
  glintSprite.position.set(0, 1.48, 0.16);
  glintSprite.scale.set(0.85, 0.85, 1);
  halberdGroup.add(glintSprite);

  // --- Articulated Hunter Legs & Strapped Boots ---
  function buildCrowLeg(isRight) {
    const sign = isRight ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sign * 0.105, -0.04, 0);
    pelvis.add(thigh);
    thigh.add(new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), matCloak));
    const thMesh = new THREE.Mesh(makeLathe([[0.084, 0], [0.086, -0.20], [0.068, -0.43]], 12), matCloak);
    thMesh.castShadow = true;
    thigh.add(thMesh);

    const knee = new THREE.Group();
    knee.position.y = -0.43;
    thigh.add(knee);
    knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), matLeather));

    const shin = new THREE.Group();
    knee.add(shin);
    const bootShaft = new THREE.Mesh(makeLathe([[0.066, 0.01], [0.068, -0.16], [0.052, -0.44]], 12), matLeather);
    bootShaft.castShadow = true;
    shin.add(bootShaft);
    for (const sy of [-0.10, -0.26]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.060, 0.0055, 6, 12), matSilver);
      strap.rotation.x = Math.PI * 0.5;
      strap.position.y = sy;
      shin.add(strap);
    }

    const ankle = new THREE.Group();
    ankle.position.y = -0.42;
    shin.add(ankle);
    // Snug rounded ankle joint cap connecting shin shaft seamlessly into strapped boot (ZERO ankle gap!)
    ankle.add(new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), matLeather));
    const foot = new THREE.Group();
    ankle.add(foot);
    const boot = new THREE.Mesh(
      makeLathe([[0.01, -0.055], [0.054, -0.046], [0.058, -0.015], [0.052, 0.012], [0.01, 0.018]], 10),
      matLeather
    );
    boot.scale.set(0.94, 1.04, 2.05);
    boot.position.set(0, -0.012, 0.052);
    boot.castShadow = true;
    foot.add(boot);
    return { thigh, knee, shin, ankle, foot };
  }
  const legR = buildCrowLeg(true);
  const legL = buildCrowLeg(false);

  scene.add(root);

  const dropShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.26, 1.26),
    new THREE.MeshBasicMaterial({ map: tex.dropShadow, transparent: true, opacity: 0.65, depthWrite: false })
  );
  dropShadow.rotation.x = -Math.PI * 0.5;
  dropShadow.position.y = 0.022;
  scene.add(dropShadow);

  return {
    type: 'crow',
    gripMode: '2h',
    root, pelvis, spine, chest, neck, head,
    armR, armL, legR, legL,
    weaponPivot, weaponMount: halberdGroup, halberdGroup, weaponHilt, bladeBase, bladeTip, secondaryGripAnchor,
    wingsGroup, wingL, wingR,
    glintSprite, glintMat, gourdMesh,
    cloakPanels, chainOrigin, dropShadow, flashMaterials
  };
}
