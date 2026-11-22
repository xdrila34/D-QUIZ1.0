/**
 * src/hero-3d-logo.ts
 * Interactive 3D sculptural Quizzard Q-Hat emblem mounted in the homepage hero.
 * Supports front-locked 3D pointer tilt with rubber-band spring return,
 * magnetic cursor look-at, click/tap elastic bounce + wizard-hat tip + sparkle
 * burst, keyboard interaction, theme-aware studio lighting, software-WebGL
 * pacing, and automatic pause when off-screen or unfocused.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface SparkleParticle {
  baseAngle: number;
  baseRadius: number;
  baseY: number;
  orbitSpeed: number;
  phase: number;
  scale: number;
  burstDir: THREE.Vector3;
  burstOffset: THREE.Vector3;
  burstVel: THREE.Vector3;
  isGold: boolean;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width * 0.5;
  const y = -height * 0.5;
  const r = Math.min(radius, width * 0.48, height * 0.48);

  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createRoundedRectPath(width: number, height: number, radius: number): THREE.Path {
  const p = new THREE.Path();
  const x = -width * 0.5;
  const y = -height * 0.5;
  const r = Math.min(radius, width * 0.48, height * 0.48);

  p.moveTo(x + r, y);
  p.lineTo(x + width - r, y);
  p.quadraticCurveTo(x + width, y, x + width, y + r);
  p.lineTo(x + width, y + height - r);
  p.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  p.lineTo(x + r, y + height);
  p.quadraticCurveTo(x, y + height, x, y + height - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

function createFeltBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 2 + rand() * 5;
      const ang = rand() * Math.PI;
      const lum = Math.floor(108 + rand() * 44);
      ctx.strokeStyle = `rgb(${lum},${lum},${lum})`;
      ctx.lineWidth = 0.8 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#848484';
    ctx.fillRect(0, 0, size, size);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < size; y += 2) {
      const lum = Math.floor(114 + rand() * 34);
      ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
      ctx.fillRect(0, y, size, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Builds a thickened, wavy organic wizard-hat brim BufferGeometry
 * matching the lifted left edge, subtle front-right dip, and graceful flare.
 */
function createWizardBrimGeometry(): THREE.BufferGeometry {
  const radialSegs = 64;
  const ringSegs = 12;
  const innerRx = 0.56;
  const innerRz = 0.44;
  const outerRx = 1.24;
  const outerRz = 0.86;

  function sampleMidSurface(u: number, theta: number, target: THREE.Vector3): void {
    const rx = THREE.MathUtils.lerp(innerRx, outerRx, u);
    const rz = THREE.MathUtils.lerp(innerRz, outerRz, u);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Slight natural asymmetry: left side flares nicely, right edge curls softly
    const flare = 1 + 0.06 * u * Math.cos(theta * 2 - 0.5);
    const x = cosT * rx * flare;
    const z = sinT * rz * flare;

    // Classic wizard brim undulation:
    // gentle dome droop outward + wave curl on outer edges
    const droop = -0.14 * u * u;
    const curl = 0.16 * Math.pow(u, 2.1) * Math.sin(theta * 2 + 0.85);
    const leftLift = 0.08 * Math.pow(u, 1.4) * (-cosT);
    const frontDip = -0.05 * Math.pow(u, 1.5) * Math.max(0, sinT);
    const y = droop + curl + leftLift + frontDip;

    target.set(x, y, z);
  }

  // Create a closed cross-section loft around theta (top -> outer lip -> bottom -> inner join)
  const profileCount = ringSegs * 2 + 1; // 0..ringSegs top (inner->outer), ringSegs+1..2*ringSegs bottom (outer->inner)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let i = 0; i <= radialSegs; i++) {
    const theta = (i / radialSegs) * Math.PI * 2;
    const uTex = i / radialSegs;

    for (let j = 0; j < profileCount; j++) {
      let u: number;
      let yOffset: number;
      if (j <= ringSegs) {
        u = j / ringSegs;
        const halfThick = THREE.MathUtils.lerp(0.065, 0.036, u) * Math.sin(Math.min(1, 0.18 + (1 - u) * 0.82) * Math.PI * 0.5);
        yOffset = j === ringSegs ? 0 : halfThick;
      } else {
        const k = j - ringSegs;
        u = 1 - k / ringSegs;
        const halfThick = THREE.MathUtils.lerp(0.065, 0.036, u) * Math.sin(Math.min(1, 0.18 + (1 - u) * 0.82) * Math.PI * 0.5);
        yOffset = -halfThick;
      }

      sampleMidSurface(u, theta, pt);
      positions.push(pt.x, pt.y + yOffset, pt.z);
      uvs.push(uTex * 3, j / (profileCount - 1));
    }
  }

  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < profileCount - 1; j++) {
      const a = i * profileCount + j;
      const b = (i + 1) * profileCount + j;
      const c = (i + 1) * profileCount + (j + 1);
      const d = i * profileCount + (j + 1);
      // Outward-facing winding: T_i (+theta) x T_j (+u on top, -u on bottom)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the curved, drooping wizard hat cone lofted along a smooth 3D spine
 * so the tip curls gracefully to the left just like the Quizzard icon.
 */
function createLoftedConeGeometry(
  curve: THREE.CatmullRomCurve3,
  radiusAtT: (t: number) => number,
  ellipticityZ: number,
  tStart: number,
  tEnd: number,
  lengthSegs: number,
  radialSegs: number,
  capTip: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upRef = new THREE.Vector3(0, 0, 1);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const center = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const frac = i / lengthSegs;
    const t = THREE.MathUtils.lerp(tStart, tEnd, frac);
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent).normalize();

    // Stable frame: binormal close to Z, normal in XY plane
    normal.crossVectors(upRef, tangent);
    if (normal.lengthSq() < 0.0001) {
      normal.set(1, 0, 0);
    } else {
      normal.normalize();
    }
    binormal.crossVectors(tangent, normal).normalize();

    const r = Math.max(0.002, radiusAtT(t));
    // Slight organic pinch near the middle of the hat
    const squashZ = THREE.MathUtils.lerp(ellipticityZ, 0.92, t);

    for (let j = 0; j <= radialSegs; j++) {
      const theta = (j / radialSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Subtle vertical facet folds for hand-crafted hat feel
      const fold = 1 + 0.018 * Math.sin(theta * 5 + t * 2.4) * Math.sin(t * Math.PI);
      const rx = r * fold;
      const rz = r * squashZ * fold;

      const px = center.x + normal.x * (cosT * rx) + binormal.x * (sinT * rz);
      const py = center.y + normal.y * (cosT * rx) + binormal.y * (sinT * rz);
      const pz = center.z + normal.z * (cosT * rx) + binormal.z * (sinT * rz);

      positions.push(px, py, pz);
      uvs.push((j / radialSegs) * 2.5, frac * 2.5);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  if (capTip) {
    const tipCenterIdx = positions.length / 3;
    curve.getPointAt(tEnd, center);
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 1);
    const lastRingStart = lengthSegs * ringStride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(lastRingStart + j, lastRingStart + j + 1, tipCenterIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the composite multi-part Quizzard 3D Emblem Group:
 *  1. Chamfered midnight-indigo squircle plaque + subtle satin bevel rim + rear medallion
 *  2. Sculpted porcelain-white geometric "Q" (ring + diagonal tail) protruding in relief
 *  3. Tilted 3D purple felt wizard hat (wavy brim, drooping curved cone, stitched pleats,
 *     burnished amber-gold band, and brushed metallic gold buckle + clasp pin)
 */
function buildQuizzardEmblem(
  feltBump: THREE.Texture,
  metalBump: THREE.Texture
): {
  root: THREE.Group;
  hatGroup: THREE.Group;
  buckleMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  hitProxies: THREE.Object3D[];
  disposables: Array<{ dispose: () => void }>;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const hitProxies: THREE.Object3D[] = [];
  const root = new THREE.Group();

  // --- Materials (distinct roughness/metalness contrast across adjacent parts) ---
  const plaqueMat = new THREE.MeshPhysicalMaterial({
    color: 0x161229,
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.65,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.05,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c5c,
    roughness: 0.36,
    metalness: 0.62,
    emissive: 0x1b1230,
    emissiveIntensity: 0.35,
    envMapIntensity: 1.15,
  });

  const qMat = new THREE.MeshPhysicalMaterial({
    color: 0xf9f8fd,
    roughness: 0.18,
    metalness: 0.03,
    clearcoat: 0.7,
    clearcoatRoughness: 0.14,
    emissive: 0x1a1526,
    emissiveIntensity: 0.08,
    envMapIntensity: 0.9,
  });

  const hatFeltMat = new THREE.MeshPhysicalMaterial({
    color: 0x62408a,
    roughness: 0.74,
    metalness: 0.04,
    sheen: 0.9,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color(0xa67cd4),
    bumpMap: feltBump,
    bumpScale: 0.015,
    envMapIntensity: 0.72,
  });

  const hatBrimUnderMat = new THREE.MeshStandardMaterial({
    color: 0x351e52,
    roughness: 0.82,
    metalness: 0.04,
    bumpMap: feltBump,
    bumpScale: 0.012,
  });

  const hatStitchMat = new THREE.MeshStandardMaterial({
    color: 0x3c235c,
    roughness: 0.78,
    metalness: 0.05,
  });

  const bandMat = new THREE.MeshPhysicalMaterial({
    color: 0xdf9219,
    roughness: 0.28,
    metalness: 0.78,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    bumpMap: metalBump,
    bumpScale: 0.008,
    envMapIntensity: 1.25,
  });

  const buckleMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbc447,
    roughness: 0.14,
    metalness: 0.96,
    anisotropy: 0.75,
    anisotropyRotation: Math.PI * 0.25,
    emissive: 0x5c3600,
    emissiveIntensity: 0.16,
    bumpMap: metalBump,
    bumpScale: 0.004,
    envMapIntensity: 1.5,
  });

  const backMedallionMat = new THREE.MeshStandardMaterial({
    color: 0x261d3f,
    roughness: 0.35,
    metalness: 0.72,
    envMapIntensity: 1.1,
  });

  disposables.push(
    plaqueMat,
    rimMat,
    qMat,
    hatFeltMat,
    hatBrimUnderMat,
    hatStitchMat,
    bandMat,
    buckleMat,
    backMedallionMat
  );

  // --- 1. Dark Indigo Squircle Plaque ---
  const squircleShape = createRoundedRectShape(2.55, 2.55, 0.64);
  const plaqueGeo = new THREE.ExtrudeGeometry(squircleShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.09,
    bevelSegments: 7,
    curveSegments: 24,
  });
  plaqueGeo.center();
  disposables.push(plaqueGeo);

  const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaqueMesh.castShadow = true;
  plaqueMesh.receiveShadow = true;
  root.add(plaqueMesh);
  hitProxies.push(plaqueMesh);

  // Subtle metallic bevel accent frame hugging the perimeter of the squircle
  const frameOuter = createRoundedRectShape(2.68, 2.68, 0.68);
  frameOuter.holes.push(createRoundedRectPath(2.50, 2.50, 0.62));
  const frameGeo = new THREE.ExtrudeGeometry(frameOuter, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 4,
    curveSegments: 24,
  });
  frameGeo.center();
  disposables.push(frameGeo);

  const frameMesh = new THREE.Mesh(frameGeo, rimMat);
  root.add(frameMesh);

  // Crafted rear backplate medallion so 360-degree spins look finished from behind
  const backRingGeo = new THREE.TorusGeometry(0.68, 0.045, 16, 48);
  const backStarGeo = new THREE.OctahedronGeometry(0.24, 0);
  disposables.push(backRingGeo, backStarGeo);

  const backRing = new THREE.Mesh(backRingGeo, backMedallionMat);
  backRing.position.set(0, 0, -0.245);
  root.add(backRing);

  const backStar = new THREE.Mesh(backStarGeo, buckleMat);
  backStar.scale.set(0.7, 1.0, 0.28);
  backStar.position.set(0, 0, -0.25);
  root.add(backStar);

  // --- 2. Sculptural Porcelain-White Geometric "Q" ---
  const qGroup = new THREE.Group();
  qGroup.position.set(0, -0.24, 0.30);

  const qOuterR = 0.79;
  const qInnerR = 0.44;
  const qRingShape = new THREE.Shape();
  qRingShape.absarc(0, 0, qOuterR, 0, Math.PI * 2, false);
  const qHole = new THREE.Path();
  qHole.absarc(0, 0, qInnerR, 0, Math.PI * 2, true);
  qRingShape.holes.push(qHole);

  const qRingGeo = new THREE.ExtrudeGeometry(qRingShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.036,
    bevelSegments: 5,
    curveSegments: 48,
  });
  qRingGeo.center();
  disposables.push(qRingGeo);

  const qRingMesh = new THREE.Mesh(qRingGeo, qMat);
  qRingMesh.castShadow = true;
  qRingMesh.receiveShadow = true;
  qGroup.add(qRingMesh);
  hitProxies.push(qRingMesh);

  // Geometric Q diagonal tail stroke extending smoothly down-right
  const tailShape = createRoundedRectShape(0.29, 0.94, 0.045);
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.19,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.034,
    bevelSegments: 5,
    curveSegments: 10,
  });
  tailGeo.center();
  disposables.push(tailGeo);

  const qTailMesh = new THREE.Mesh(tailGeo, qMat);
  qTailMesh.position.set(0.41, -0.45, 0.008);
  qTailMesh.rotation.z = Math.PI * 0.235;
  qTailMesh.castShadow = true;
  qTailMesh.receiveShadow = true;
  qGroup.add(qTailMesh);
  hitProxies.push(qTailMesh);

  root.add(qGroup);

  // --- 3. 3D Sculpted Purple Wizard Hat (perched on top of the Q) ---
  const hatGroup = new THREE.Group();
  hatGroup.position.set(-0.04, 0.42, 0.42);
  hatGroup.rotation.set(0.14, -0.05, 0.09);

  // 3a. Wavy Brim
  const brimGeo = createWizardBrimGeometry();
  disposables.push(brimGeo);
  const brimMesh = new THREE.Mesh(brimGeo, hatFeltMat);
  brimMesh.castShadow = true;
  brimMesh.receiveShadow = true;
  hatGroup.add(brimMesh);
  hitProxies.push(brimMesh);

  // Dark underside shadow-lining cap inside the hat opening
  const underCapGeo = new THREE.SphereGeometry(0.54, 24, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  disposables.push(underCapGeo);
  const underCapMesh = new THREE.Mesh(underCapGeo, hatBrimUnderMat);
  underCapMesh.scale.set(1.0, 0.32, 0.78);
  underCapMesh.position.set(0, -0.02, 0);
  hatGroup.add(underCapMesh);

  // 3b. Curved Pointed Wizard Cone with drooping left tip
  const hatSpine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, -0.04, 0.0),
    new THREE.Vector3(-0.02, 0.28, 0.02),
    new THREE.Vector3(-0.08, 0.64, 0.03),
    new THREE.Vector3(-0.22, 0.98, 0.02),
    new THREE.Vector3(-0.46, 1.14, 0.01),
    new THREE.Vector3(-0.62, 0.94, 0.0),
    new THREE.Vector3(-0.56, 0.74, -0.01),
  ]);

  const hatRadiusAtT = (t: number) => {
    if (t < 0.14) {
      return THREE.MathUtils.lerp(0.62, 0.56, t / 0.14);
    }
    const u = (t - 0.14) / 0.86;
    return Math.max(0.022, 0.56 * Math.pow(1 - u, 1.18) + 0.03 * Math.sin(u * Math.PI));
  };

  const coneGeo = createLoftedConeGeometry(hatSpine, hatRadiusAtT, 0.78, 0.0, 1.0, 42, 40, true);
  disposables.push(coneGeo);
  const coneMesh = new THREE.Mesh(coneGeo, hatFeltMat);
  coneMesh.castShadow = true;
  coneMesh.receiveShadow = true;
  hatGroup.add(coneMesh);
  hitProxies.push(coneMesh);

  // 3c. Subtle curved fabric pleat lines around mid-crown (echoing icon details)
  for (const tPleat of [0.33, 0.48]) {
    const pleatGeo = createLoftedConeGeometry(
      hatSpine,
      (t) => hatRadiusAtT(t) + 0.012,
      0.78,
      tPleat - 0.012,
      tPleat + 0.012,
      4,
      36,
      false
    );
    disposables.push(pleatGeo);
    const pleatMesh = new THREE.Mesh(pleatGeo, hatStitchMat);
    hatGroup.add(pleatMesh);
  }

  // 3d. Burnished Golden-Amber Hat Band wrapping the base of the crown
  const bandGeo = createLoftedConeGeometry(
    hatSpine,
    (t) => hatRadiusAtT(t) + 0.032,
    0.79,
    0.03,
    0.20,
    10,
    44,
    false
  );
  disposables.push(bandGeo);
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.castShadow = true;
  bandMesh.receiveShadow = true;
  hatGroup.add(bandMesh);
  hitProxies.push(bandMesh);

  // 3e. Brushed Metallic Gold Rectangular Buckle + Clasp Pin on front of band
  const buckleOuter = createRoundedRectShape(0.32, 0.25, 0.052);
  buckleOuter.holes.push(createRoundedRectPath(0.19, 0.13, 0.028));
  const buckleGeo = new THREE.ExtrudeGeometry(buckleOuter, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 14,
  });
  buckleGeo.center();
  disposables.push(buckleGeo);

  const buckleCenter = hatSpine.getPointAt(0.115);
  const buckleRadiusZ = (hatRadiusAtT(0.115) + 0.032) * 0.79;

  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(buckleCenter.x - 0.01, buckleCenter.y, buckleCenter.z + buckleRadiusZ + 0.018);
  buckleGroup.rotation.set(-0.08, 0.0, 0.02);

  const buckleMesh = new THREE.Mesh(buckleGeo, buckleMat);
  buckleMesh.castShadow = true;
  buckleGroup.add(buckleMesh);
  hitProxies.push(buckleMesh);

  const pinGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.17, 12);
  disposables.push(pinGeo);
  const pinMesh = new THREE.Mesh(pinGeo, buckleMat);
  pinMesh.position.set(-0.01, 0, 0.01);
  pinMesh.rotation.z = Math.PI * 0.5;
  buckleGroup.add(pinMesh);

  hatGroup.add(buckleGroup);
  root.add(hatGroup);

  return { root, hatGroup, buckleMat, rimMat, hitProxies, disposables };
}

function initHero3DLogo(): void {
  const mountRaw = document.getElementById('hero-3d-mount');
  const stageRaw = document.getElementById('hero-3d-stage');
  const hero = document.querySelector<HTMLElement>('section.home-hero');
  if (!mountRaw || !stageRaw) {
    return;
  }
  const mount: HTMLElement = mountRaw;
  const stage: HTMLElement = stageRaw;

  const isSoftwareGl = detectSoftwareWebGL();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    // Keep static fallback image visible if WebGL cannot initialize
    return;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const canvas = renderer.domElement;
  canvas.className = 'hero-3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  // Remove fallback image once WebGL canvas is ready
  mount.textContent = '';
  mount.appendChild(canvas);
  stage.classList.add('is-webgl-ready');

  const scene = new THREE.Scene();

  // Procedural studio environment map for metallic reflections on gold buckle & rim
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0.14, 8.1);
  camera.lookAt(0, 0.08, 0);

  // --- Balanced 3-Point Warm/Cool Studio Lighting ---
  const hemiLight = new THREE.HemisphereLight(0xdad4ff, 0x261a38, 1.05);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
  keyLight.position.set(3.4, 4.8, 5.2);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 2.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLightPurple = new THREE.DirectionalLight(0xc287f5, 1.55);
  rimLightPurple.position.set(-4.2, 2.2, -3.2);
  scene.add(rimLightPurple);

  const rimLightAmber = new THREE.PointLight(0xf59e0b, 3.6, 12, 1.8);
  rimLightAmber.position.set(2.4, -1.6, 2.6);
  scene.add(rimLightAmber);

  // --- Procedural Textures & Composite 3D Quizzard Emblem ---
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const feltBump = createFeltBumpTexture(maxAniso);
  const metalBump = createBrushedMetalTexture(maxAniso);
  const { root: emblemRoot, hatGroup, buckleMat, rimMat, hitProxies, disposables } =
    buildQuizzardEmblem(feltBump, metalBump);

  // Outer pivot holds float + magnetic look-at + drag rotation cleanly
  const pivotGroup = new THREE.Group();
  pivotGroup.add(emblemRoot);
  scene.add(pivotGroup);

  // --- Orbiting Magic Sparkles (InstancedMesh, bursts on click/tap) ---
  const SPARKLE_COUNT = 16;
  const sparkleGeo = new THREE.OctahedronGeometry(0.068, 0);
  const sparkleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.72,
    emissive: 0x6b4510,
    emissiveIntensity: 0.55,
  });
  const sparkleInstanced = new THREE.InstancedMesh(sparkleGeo, sparkleMat, SPARKLE_COUNT);
  sparkleInstanced.frustumCulled = false;

  const goldColor = new THREE.Color(0xfbbf24);
  const violetColor = new THREE.Color(0xc492e8);
  const sparkles: SparkleParticle[] = [];

  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const angle = (i / SPARKLE_COUNT) * Math.PI * 2;
    const isGold = i % 2 === 0;
    const dir = new THREE.Vector3(
      Math.cos(angle) * (0.85 + (i % 3) * 0.25),
      ((i % 5) - 2) * 0.42,
      Math.sin(angle) * 0.65 + 0.35
    ).normalize();

    sparkles.push({
      baseAngle: angle,
      baseRadius: 1.62 + (i % 3) * 0.24,
      baseY: ((i % 4) - 1.5) * 0.52,
      orbitSpeed: (isGold ? 0.34 : -0.28) * (0.85 + (i % 3) * 0.18),
      phase: i * 1.17,
      scale: 0.55 + (i % 4) * 0.2,
      burstDir: dir,
      burstOffset: new THREE.Vector3(),
      burstVel: new THREE.Vector3(),
      isGold,
    });
    sparkleInstanced.setColorAt(i, isGold ? goldColor : violetColor);
  }
  if (sparkleInstanced.instanceColor) {
    sparkleInstanced.instanceColor.needsUpdate = true;
  }
  scene.add(sparkleInstanced);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // --- Theme Adaptation (Light vs Dark) ---
  function syncThemeLighting(): void {
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    if (isDark) {
      hemiLight.intensity = 1.05;
      keyLight.intensity = 2.35;
      rimLightPurple.intensity = 1.65;
      rimLightAmber.intensity = 3.8;
      rimMat.emissiveIntensity = 0.42;
      renderer.toneMappingExposure = 1.14;
    } else {
      hemiLight.intensity = 1.3;
      keyLight.intensity = 2.55;
      rimLightPurple.intensity = 1.25;
      rimLightAmber.intensity = 2.8;
      rimMat.emissiveIntensity = 0.18;
      renderer.toneMappingExposure = 1.08;
    }
  }
  syncThemeLighting();

  // --- Interaction & Kinematic State (pre-allocated, zero GC in render loop) ---
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(99, 99);
  const dummyObj = new THREE.Object3D();

  let isDragging = false;
  let activePointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let totalDragDist = 0;
  let isHovered = false;
  let hasInteracted = false;

  // Front-facing rotational physics (strictly constrained so the emblem never turns around)
  const REST_ROT_X = 0.06;
  const REST_ROT_Y = -0.14;
  const MAX_PITCH = 0.42; // ~24 deg up/down
  const MAX_YAW = 0.56;   // ~32 deg left/right
  let rotX = REST_ROT_X;
  let rotY = REST_ROT_Y;
  let rotZ = 0;
  let velX = 0;
  let velY = 0;
  let velZ = 0;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let targetHoverX = 0;
  let targetHoverY = 0;
  let hoverX = 0;
  let hoverY = 0;

  // Spring pop & hat-tip animation on click/tap
  let scaleCurrent = 1;
  let scaleVel = 0;
  let hatTipCurrent = 0;
  let hatTipVel = 0;
  let burstEnergy = 0;
  let popParity = 1;
  let elapsed = 0;

  // Pause & lifecycle tracking (saves CPU/GPU when off-screen or unfocused)
  let isPageVisible = document.visibilityState !== 'hidden';
  let isWindowFocused = true;
  let isInView = true;
  let isContextLost = false;
  let frameId = 0;
  let lastTimeMs = 0;

  function softClamp(value: number, limit: number): number {
    // Smooth tanh rubber-band curve so dragging feels tactile and never flips past limit
    return Math.tanh(value / limit) * limit;
  }

  function markInteracted(): void {
    if (!hasInteracted) {
      hasInteracted = true;
      stage.classList.add('has-interacted');
    }
  }

  function triggerWizardPop(dir?: number): void {
    markInteracted();
    const tiltDir = dir ?? popParity;
    popParity *= -1;

    // Front-facing celebratory bounce, playful wobble, wizard-hat tip & sparkle burst (no turnaround)
    velY += tiltDir * 3.4;
    velX -= 2.2;
    velZ += tiltDir * 2.1;
    scaleVel += 5.2;
    hatTipVel += 7.8;
    burstEnergy = 1.0;

    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const sp = sparkles[i];
      sp.burstVel.copy(sp.burstDir).multiplyScalar(2.6 + (i % 3) * 0.95);
    }
  }

  function updatePointerHover(clientX: number, clientY: number): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;

    // Gentle magnetic tilt when pointer moves across the stage
    targetHoverY = THREE.MathUtils.clamp(nx, -1, 1) * 0.30;
    targetHoverX = THREE.MathUtils.clamp(-ny, -1, 1) * 0.22;

    pointerNdc.set(nx, ny);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(hitProxies, false);
    const nextHovered = hits.length > 0;
    if (nextHovered !== isHovered) {
      isHovered = nextHovered;
      stage.classList.toggle('is-hovering', isHovered);
    }
  }

  stage.addEventListener('pointerdown', (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    isDragging = true;
    activePointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    dragOffsetX = rotX - REST_ROT_X;
    dragOffsetY = rotY - REST_ROT_Y;
    totalDragDist = 0;
    velX = 0;
    velY = 0;
    velZ = 0;
    stage.classList.add('is-dragging');
    markInteracted();
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
  });

  stage.addEventListener('pointermove', (event: PointerEvent) => {
    if (isDragging && event.pointerId === activePointerId) {
      const dx = event.clientX - lastPointerX;
      const dy = event.clientY - lastPointerY;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      totalDragDist += Math.hypot(dx, dy);

      const sensitivity = 0.0085;
      dragOffsetY = THREE.MathUtils.clamp(dragOffsetY + dx * sensitivity, -MAX_YAW * 1.9, MAX_YAW * 1.9);
      dragOffsetX = THREE.MathUtils.clamp(dragOffsetX + dy * sensitivity, -MAX_PITCH * 1.9, MAX_PITCH * 1.9);

      rotY = REST_ROT_Y + softClamp(dragOffsetY, MAX_YAW);
      rotX = REST_ROT_X + softClamp(dragOffsetX, MAX_PITCH);
      rotZ = THREE.MathUtils.clamp(-dragOffsetY * 0.08, -0.1, 0.1);

      // Modest front-facing spring release velocity (cannot flip around)
      velY = THREE.MathUtils.clamp(dx * 0.14, -3.2, 3.2);
      velX = THREE.MathUtils.clamp(dy * 0.12, -2.4, 2.4);
      return;
    }

    if (event.pointerType === 'mouse') {
      updatePointerHover(event.clientX, event.clientY);
    }
  });

  function finishPointerDrag(event: PointerEvent): void {
    if (!isDragging || event.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    stage.classList.remove('is-dragging');

    try {
      if (stage.hasPointerCapture(event.pointerId)) {
        stage.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const distFromStart = Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY);
    if (totalDragDist < 8 && distFromStart < 8) {
      triggerWizardPop();
    } else {
      // Small tactile hat nod when releasing a drag tilt
      hatTipVel += 2.6;
    }
  }

  stage.addEventListener('pointerup', finishPointerDrag);
  stage.addEventListener('pointercancel', finishPointerDrag);

  stage.addEventListener('pointerleave', () => {
    if (!isDragging) {
      isHovered = false;
      targetHoverX = 0;
      targetHoverY = 0;
      stage.classList.remove('is-hovering');
    }
  });

  stage.addEventListener('dblclick', () => {
    // Double-click fires an extra-lively front-facing pop & sparkle burst
    triggerWizardPop();
  });

  stage.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      triggerWizardPop();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      markInteracted();
      velY += 3.0;
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      markInteracted();
      velY -= 3.0;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      markInteracted();
      velX -= 2.2;
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      markInteracted();
      velX += 2.2;
    }
  });

  // Subtle hero-wide pointer parallax even before hovering directly over the badge
  if (hero) {
    hero.addEventListener(
      'mousemove',
      (event: MouseEvent) => {
        if (isDragging || isHovered) return;
        const rect = hero.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        targetHoverY = THREE.MathUtils.clamp(nx, -1, 1) * 0.22;
        targetHoverX = THREE.MathUtils.clamp(-ny, -1, 1) * 0.14;
      },
      { passive: true }
    );
    hero.addEventListener('mouseleave', () => {
      if (!isDragging) {
        targetHoverX = 0;
        targetHoverY = 0;
      }
    });
  }

  // --- Sizing ---
  function updateSize(): void {
    const rect = mount.getBoundingClientRect();
    const w = Math.max(160, Math.round(rect.width));
    const h = Math.max(160, Math.round(rect.height));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
  }
  updateSize();

  if (typeof window.ResizeObserver === 'function') {
    const ro = new window.ResizeObserver(() => {
      updateSize();
    });
    ro.observe(mount);
  } else {
    window.addEventListener('resize', updateSize);
  }

  // --- Animation Loop with Software-WebGL GPU Fence Pacing ---
  function canRun(): boolean {
    return isPageVisible && isWindowFocused && isInView && !isContextLost;
  }

  function afterDraw(cb: () => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!canRun()) {
        if (sync) gl.deleteSync(sync);
        frameId = 0;
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function stepScene(dt: number): void {
    elapsed += dt;

    // 1. Elastic spring return toward front-facing showcase pose (strictly clamped, never turns around)
    if (!isDragging) {
      const springK = 52;
      const springDamp = 9.2;

      velY += ((REST_ROT_Y - rotY) * springK - velY * springDamp) * dt;
      velX += ((REST_ROT_X - rotX) * springK - velX * springDamp) * dt;
      velZ += ((0 - rotZ) * 64 - velZ * 10.5) * dt;

      rotY = THREE.MathUtils.clamp(rotY + velY * dt, REST_ROT_Y - MAX_YAW, REST_ROT_Y + MAX_YAW);
      rotX = THREE.MathUtils.clamp(rotX + velX * dt, REST_ROT_X - MAX_PITCH, REST_ROT_X + MAX_PITCH);
      rotZ = THREE.MathUtils.clamp(rotZ + velZ * dt, -0.18, 0.18);
    }

    // 2. Smooth magnetic hover look-at
    hoverX = THREE.MathUtils.damp(hoverX, targetHoverX, 6.5, dt);
    hoverY = THREE.MathUtils.damp(hoverY, targetHoverY, 6.5, dt);

    // 3. Second-order spring pop scale
    const targetScale = isDragging ? 0.965 : isHovered ? 1.055 : 1.0;
    const scaleForce = (targetScale - scaleCurrent) * 145 - scaleVel * 14;
    scaleVel += scaleForce * dt;
    scaleCurrent += scaleVel * dt;

    // 4. Wizard hat expressive tip/nod spring
    const hatTarget = isHovered ? 0.12 : 0;
    const hatForce = (hatTarget - hatTipCurrent) * 110 - hatTipVel * 11;
    hatTipVel += hatForce * dt;
    hatTipCurrent += hatTipVel * dt;

    // Subtle organic idle levitation & front-facing breathing sway
    const floatY = Math.sin(elapsed * 1.85) * 0.11;
    const swayZ = Math.sin(elapsed * 1.15) * 0.032;
    const swayY = Math.sin(elapsed * 0.85) * 0.11;

    // Final hard clamp on combined rotation so hover + drag + sway can never expose the back
    const finalRotX = THREE.MathUtils.clamp(rotX + hoverX, -0.52, 0.56);
    const finalRotY = THREE.MathUtils.clamp(rotY + hoverY + (isDragging ? 0 : swayY), -0.68, 0.52);
    const finalRotZ = rotZ + swayZ;

    pivotGroup.position.set(0, floatY, 0);
    pivotGroup.rotation.set(finalRotX, finalRotY, finalRotZ);
    pivotGroup.scale.setScalar(scaleCurrent);

    // Expressive wizard hat micro-motion (nods on hover/click)
    hatGroup.position.y = 0.42 + Math.max(0, hatTipCurrent) * 0.16;
    hatGroup.rotation.x = 0.14 - hatTipCurrent * 0.24;
    hatGroup.rotation.z = 0.09 + Math.sin(elapsed * 1.85 + 0.7) * 0.02 + hatTipCurrent * 0.14;

    // Warm golden buckle shimmer on hover / click burst
    burstEnergy = Math.max(0, burstEnergy - dt * 1.35);
    const targetEmissive = isHovered ? 0.42 : 0.16;
    buckleMat.emissiveIntensity =
      THREE.MathUtils.damp(buckleMat.emissiveIntensity, targetEmissive, 8, dt) + burstEnergy * 0.75;

    // 5. Update orbiting & bursting magic sparkles
    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const sp = sparkles[i];
      sp.burstOffset.addScaledVector(sp.burstVel, dt);
      sp.burstVel.multiplyScalar(Math.exp(-4.5 * dt));
      sp.burstOffset.multiplyScalar(Math.exp(-2.8 * dt));

      const ang = sp.baseAngle + elapsed * sp.orbitSpeed;
      const rad = sp.baseRadius + Math.sin(elapsed * 1.5 + sp.phase) * 0.12;
      const px = Math.cos(ang) * rad + sp.burstOffset.x;
      const py = sp.baseY + Math.sin(elapsed * 2.1 + sp.phase) * 0.18 + floatY + sp.burstOffset.y;
      const pz = Math.sin(ang) * 0.62 - 0.15 + sp.burstOffset.z;

      const twinkle = 0.62 + 0.38 * Math.sin(elapsed * 3.4 + sp.phase);
      const boost = 1 + burstEnergy * 0.85 + (isHovered ? 0.2 : 0);

      dummyObj.position.set(px, py, pz);
      dummyObj.rotation.set(elapsed * 1.4 + sp.phase, elapsed * 1.9 + sp.phase, 0);
      dummyObj.scale.setScalar(sp.scale * twinkle * boost);
      dummyObj.updateMatrix();
      sparkleInstanced.setMatrixAt(i, dummyObj.matrix);
    }
    sparkleInstanced.instanceMatrix.needsUpdate = true;
  }

  function tick(): void {
    frameId = 0;
    if (!canRun()) {
      lastTimeMs = 0;
      return;
    }

    const now = performance.now();
    const dt = lastTimeMs > 0 ? Math.min((now - lastTimeMs) / 1000, 0.05) : 0.016;
    lastTimeMs = now;

    stepScene(dt);
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }

  function startLoop(): void {
    if (frameId !== 0 || !canRun()) return;
    lastTimeMs = performance.now();
    frameId = window.requestAnimationFrame(tick);
  }

  function stopLoop(): void {
    if (frameId !== 0) {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      frameId = 0;
    }
    lastTimeMs = 0;
  }

  function syncRunState(): void {
    if (canRun()) {
      startLoop();
    } else {
      stopLoop();
    }
  }

  // Pause automatically when tab hidden, window blurred, or hero scrolled off-screen
  document.addEventListener('visibilitychange', () => {
    isPageVisible = document.visibilityState !== 'hidden';
    syncRunState();
  });

  window.addEventListener('blur', () => {
    isWindowFocused = false;
    syncRunState();
  });

  window.addEventListener('focus', () => {
    isWindowFocused = true;
    isPageVisible = document.visibilityState !== 'hidden';
    syncRunState();
  });

  window.addEventListener('pagehide', () => {
    isPageVisible = false;
    syncRunState();
  });

  window.addEventListener('pageshow', () => {
    isPageVisible = document.visibilityState !== 'hidden';
    isWindowFocused = true;
    syncRunState();
  });

  if (typeof window.IntersectionObserver === 'function') {
    const viewObserver = new window.IntersectionObserver(
      (entries) => {
        if (!entries || !entries.length) return;
        isInView = Boolean(entries[0].isIntersecting);
        syncRunState();
      },
      { threshold: 0 }
    );
    viewObserver.observe(stage);
  }

  if (typeof window.MutationObserver === 'function' && document.documentElement) {
    const themeObserver = new window.MutationObserver(() => {
      syncThemeLighting();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  }

  // WebGL context loss & recovery safety
  canvas.addEventListener('webglcontextlost', (event: Event) => {
    event.preventDefault();
    isContextLost = true;
    stopLoop();
  });

  canvas.addEventListener('webglcontextrestored', () => {
    isContextLost = false;
    syncRunState();
  });

  // Clean up GPU memory on page unload
  window.addEventListener('beforeunload', () => {
    stopLoop();
    feltBump.dispose();
    metalBump.dispose();
    sparkleGeo.dispose();
    sparkleMat.dispose();
    envTexture.dispose();
    disposables.forEach((d) => d.dispose());
    renderer.dispose();
  });

  // Kick off initial render immediately
  stepScene(0.016);
  renderer.render(scene, camera);
  syncRunState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHero3DLogo);
} else {
  initHero3DLogo();
}
