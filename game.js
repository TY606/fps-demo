/* =====================================================================
   STRIKE PROTOCOL  ·  Three.js FPS
   真实资产管线：glTF 骨骼动画角色 · HDRI 环境光照 · PBR · Bloom 后期
   ===================================================================== */
(function () {
'use strict';

const $ = id => document.getElementById(id);

/* ---------------- 配置 ---------------- */
const CFG = {
  world: 46,
  playerHeight: 1.7,
  crouchHeight: 1.0,
  walkSpeed: 5.6,
  sprintSpeed: 9.0,
  jumpVel: 7.2,
  gravity: 20,
  enemyCount: 8,
};

/* ===================== 渲染器 ===================== */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x121a22, 0.011);

const camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.05, 400);
camera.position.set(0, CFG.playerHeight, 20);
scene.add(camera);   // 第一人称武器挂在相机下，相机必须在场景图中才会被渲染

/* ===================== 程序化纹理 ===================== */
function canvasTex(size, draw, repX, repY, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX || 1, repY || 1);
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (srgb) t.encoding = THREE.sRGBEncoding;
  return t;
}

/* 由灰度高度图生成法线贴图 */
function normalFromHeight(heightCanvas, strength) {
  const s = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, s, s).data;
  const out = document.createElement('canvas'); out.width = out.height = s;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(s, s);
  const h = (x, y) => src[((y & (s - 1)) * s + (x & (s - 1))) * 4] / 255;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const nx = -dx, ny = -dy, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * s + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* 混凝土高度图（同时用于颜色明暗） */
const concreteHeight = document.createElement('canvas');
concreteHeight.width = concreteHeight.height = 512;
(function () {
  const s = 512, ctx = concreteHeight.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 26000; i++) {
    const g = Math.random() * 255;
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.16})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  // 大块斑驳
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 20 + Math.random() * 70;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.05 + Math.random() * 0.1;
    grd.addColorStop(0, `rgba(60,60,60,${a})`);
    grd.addColorStop(1, 'rgba(60,60,60,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  // 接缝
  ctx.strokeStyle = 'rgba(40,40,40,.55)'; ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, s, s);
})();

const floorMap = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#5b6159'; ctx.fillRect(0, 0, s, s);
  ctx.globalAlpha = 0.35; ctx.drawImage(concreteHeight, 0, 0, s, s); ctx.globalAlpha = 1;
  for (let i = 0; i < 3000; i++) {
    const g = 60 + Math.random() * 55;
    ctx.fillStyle = `rgba(${g},${g + 3},${g - 2},${Math.random() * 0.3})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
  }
}, 24, 24, true);

const floorNormal = normalFromHeight(concreteHeight, 2.2);
floorNormal.repeat.set(24, 24);

const floorRough = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#c8c8c8'; ctx.fillRect(0, 0, s, s);
  ctx.globalAlpha = 0.5; ctx.drawImage(concreteHeight, 0, 0, s, s); ctx.globalAlpha = 1;
}, 24, 24);

/* 金属墙板 */
const metalHeight = document.createElement('canvas');
metalHeight.width = metalHeight.height = 512;
(function () {
  const s = 512, ctx = metalHeight.getContext('2d');
  ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, s, s);
  // 竖向瓦楞
  for (let x = 0; x < s; x += 32) {
    const g = ctx.createLinearGradient(x, 0, x + 32, 0);
    g.addColorStop(0, 'rgba(50,50,50,.55)');
    g.addColorStop(0.5, 'rgba(200,200,200,.30)');
    g.addColorStop(1, 'rgba(50,50,50,.55)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 32, s);
  }
  for (let i = 0; i < 6000; i++) {
    const g = Math.random() * 255;
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.1})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
})();

const wallMap = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#454f59'; ctx.fillRect(0, 0, s, s);
  ctx.globalAlpha = 0.5; ctx.drawImage(metalHeight, 0, 0, s, s); ctx.globalAlpha = 1;
}, 3, 1, true);
const wallNormal = normalFromHeight(metalHeight, 3.0);
wallNormal.repeat.set(3, 1);

/* ===================== 材质库 ===================== */
const MAT = {
  floor: new THREE.MeshStandardMaterial({
    map: floorMap, normalMap: floorNormal, roughnessMap: floorRough,
    roughness: 0.95, metalness: 0.03, normalScale: new THREE.Vector2(0.5, 0.5),
  }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x8a8f8a, roughness: 0.92, metalness: 0.02 }),
  wall: new THREE.MeshStandardMaterial({ map: wallMap, normalMap: wallNormal, roughness: 0.62, metalness: 0.55 }),
  rust: new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 0.78, metalness: 0.35 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.55, metalness: 0.7 }),
  // 枪械
  gunMetal: new THREE.MeshStandardMaterial({ color: 0x2b3035, roughness: 0.34, metalness: 0.95 }),
  gunSteel: new THREE.MeshStandardMaterial({ color: 0x6e767e, roughness: 0.22, metalness: 1.0 }),
  gunPoly: new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.72, metalness: 0.15 }),
  gunAccent: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.9 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x0a2a30, roughness: 0.08, metalness: 0.4,
    emissive: 0x1fd8ff, emissiveIntensity: 0.55, side: THREE.DoubleSide }),
  emissiveCyan: new THREE.MeshStandardMaterial({ color: 0x0e2a33, emissive: 0x25d5ff, emissiveIntensity: 1.6, roughness: .4 }),
  emissiveWarm: new THREE.MeshStandardMaterial({ color: 0x2a2010, emissive: 0xffb14d, emissiveIntensity: 1.4, roughness: .4 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x2f332e, roughness: 0.82, metalness: 0.08 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x4a5142, roughness: 0.94, metalness: 0.02 }),
};

/* r128 无颜色管理：十六进制颜色按线性解读会整体偏白，统一转回线性空间 */
for (const k in MAT) {
  const m = MAT[k];
  if (!m) continue;
  if (m.color) m.color.convertSRGBToLinear();
  // 枪械保留较强反射（金属质感），场景构件大幅收敛 IBL，避免整场发白
  // 棚拍 HDR 计权很亮：场景构件只用它做极弱补光，枪械保留反射以出金属质感
  m.envMapIntensity = k.startsWith('gun') || k === 'lens' ? 0.35 : 0.015;
}

/* 枪械磨损贴图：拉丝划痕 / 边角积灰 / 油污，用作 roughness+bump，消除"纯色塑料感" */
const gunWearTex = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1300; i++) {
    const y = Math.random() * s, x = Math.random() * s, w = 6 + Math.random() * 70;
    const v = Math.random() < 0.55 ? 220 : 55;
    ctx.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.10 + Math.random() * 0.30).toFixed(2) + ')';
    ctx.lineWidth = 0.5 + Math.random() * 1.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + (Math.random() - 0.5) * 3); ctx.stroke();
  }
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 10 + Math.random() * 54;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, Math.random() < 0.7 ? 'rgba(24,24,24,.55)' : 'rgba(238,238,238,.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 9000; i++) {
    const g2 = Math.random() * 255;
    ctx.fillStyle = 'rgba(' + g2 + ',' + g2 + ',' + g2 + ',0.10)';
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}, 2, 2);

[MAT.gunMetal, MAT.gunSteel, MAT.gunPoly].forEach(m => {
  m.roughnessMap = gunWearTex;
  m.bumpMap = gunWearTex;
  m.bumpScale = 0.0026;
  m.needsUpdate = true;
});
MAT.gunMetal.roughness = 0.62;
MAT.gunSteel.roughness = 0.44;
MAT.gunPoly.roughness = 0.92;

/* 倒角方块（用于枪械/道具，比裸 Box 更接近真实硬表面） */
function roundedBoxGeo(w, h, d, r) {
  r = Math.min(r, w / 2.02, h / 2.02, d / 2.02);
  const shape = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, d - r * 2), bevelEnabled: true,
    bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 3,
  });
  g.translate(0, 0, -(d - r * 2) / 2);
  g.computeVertexNormals();
  return g;
}
function part(w, h, d, r, mat, x, y, z) {
  const m = new THREE.Mesh(roundedBoxGeo(w, h, d, r), mat);
  m.position.set(x || 0, y || 0, z || 0);
  m.castShadow = true;
  return m;
}

/* ===================== 武器模型 ===================== */
/* 统一朝向：枪管指向 -Z */
const WEAPONS = [
  { id: 'ar', name: 'AR-7 突击步枪', magSize: 30, reserve: 120, fireRate: 0.105, auto: true,
    dmgBody: 24, dmgHead: 68, recoil: 0.9, spread: 0.006, adsFov: 52, sfx: 'rifle' },
  { id: 'smg', name: 'SMG-9 冲锋枪', magSize: 40, reserve: 160, fireRate: 0.068, auto: true,
    dmgBody: 16, dmgHead: 42, recoil: 0.55, spread: 0.013, adsFov: 58, sfx: 'smg' },
  { id: 'sr', name: 'SR-1 精确步枪', magSize: 5, reserve: 25, fireRate: 0.95, auto: false,
    dmgBody: 85, dmgHead: 220, recoil: 2.2, spread: 0.0, adsFov: 26, sfx: 'sniper' },
];

function railTeeth(group, y, zStart, zEnd, count) {
  const step = (zEnd - zStart) / count;
  for (let i = 0; i < count; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.006, step * 0.62), MAT.gunMetal);
    t.position.set(0, y, zStart + step * (i + 0.5));
    group.add(t);
  }
}

/* 第一人称双手：护手套 + 手指 + 护腕 + 前臂，让枪械有明确的握持来源 */
function limbBetween(a, b, r1, r2, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 14), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return m;
}

function buildHands(weaponId) {
  const g = new THREE.Group();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const handGeo = roundedBoxGeo(0.054, 0.094, 0.070, 0.015);

  const mkHand = (pos, rx, ry) => {
    const m = new THREE.Mesh(handGeo, MAT.glove);
    m.position.copy(pos); m.rotation.set(rx, ry, 0);
    return m;
  };
  /* 前臂 + 护腕 + 肘垫 */
  const arm = (hand, elbow) => {
    const grp = new THREE.Group();
    const d = elbow.clone().sub(hand), dn = d.clone().normalize();
    grp.add(limbBetween(hand.clone().addScaledVector(dn, 0.030), elbow, 0.041, 0.058, MAT.sleeve));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.030, 16), MAT.dark);
    band.position.copy(hand).addScaledVector(dn, 0.048);
    band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dn);
    grp.add(band);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.060, 12, 10), MAT.dark);
    pad.position.copy(elbow); pad.scale.set(1, 0.82, 1.12);
    grp.add(pad);
    return grp;
  };
  /* 四指 + 拇指：包住枪身 */
  const fingers = (base, side, step) => {
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.036, 0.019), MAT.glove);
      f.position.copy(base).addScaledVector(side, (i - 1.5) * step);
      f.rotation.x = 0.55;
      g.add(f);
    }
    const th = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.017), MAT.glove);
    th.position.copy(base).addScaledVector(side, 2.1 * step).add(V(0, 0.026, -0.014));
    th.rotation.set(-0.5, 0, 0.4);
    g.add(th);
  };

  let rh, lh, re, le;
  if (weaponId === 'sr') {
    rh = V(0.002, -0.150, 0.080); lh = V(-0.004, -0.070, -0.330);
    re = V(0.180, -0.470, 0.470); le = V(-0.240, -0.400, 0.010);
  } else if (weaponId === 'smg') {
    rh = V(0.002, -0.140, 0.050); lh = V(-0.002, -0.040, -0.210);
    re = V(0.175, -0.455, 0.450); le = V(-0.230, -0.375, 0.080);
  } else {
    rh = V(0.002, -0.145, 0.078); lh = V(-0.002, -0.028, -0.360);
    re = V(0.178, -0.465, 0.470); le = V(-0.245, -0.395, -0.010);
  }

  g.add(mkHand(rh.clone().add(V(0.004, 0.004, 0.004)), 0.30, 0.05));
  g.add(mkHand(lh.clone().add(V(-0.004, 0.004, -0.004)), -0.05, -0.05));
  fingers(rh.clone().add(V(0.013, -0.030, 0.004)), V(0, 0, 1), 0.016);
  fingers(lh.clone().add(V(-0.013, -0.032, 0.000)), V(0, 0, 1), 0.016);
  g.add(arm(rh, re));
  g.add(arm(lh, le));
  return g;
}

function buildAR() {
  const g = new THREE.Group();
  // 上机匣
  g.add(part(0.062, 0.082, 0.30, 0.008, MAT.gunMetal, 0, 0, -0.10));
  // 下机匣
  g.add(part(0.058, 0.062, 0.24, 0.008, MAT.gunMetal, 0, -0.062, -0.06));
  // 护木
  g.add(part(0.055, 0.062, 0.30, 0.008, MAT.gunPoly, 0, 0.004, -0.40));
  // 护木散热孔
  for (let i = 0; i < 5; i++) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.012, 0.022), MAT.dark);
    h.position.set(0, 0.004, -0.30 - i * 0.052);
    g.add(h);
  }
  // 枪管
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.26, 20), MAT.gunSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.012, -0.66); barrel.castShadow = true;
  g.add(barrel);
  // 消焰器
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.075, 16), MAT.gunSteel);
  brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.012, -0.80);
  g.add(brake);
  // 弹匣（微弯，用两段）
  const m1 = part(0.045, 0.13, 0.075, 0.006, MAT.gunPoly, 0, -0.15, -0.055);
  m1.rotation.x = -0.11; g.add(m1);
  const m2 = part(0.042, 0.10, 0.070, 0.006, MAT.gunPoly, 0, -0.245, -0.035);
  m2.rotation.x = -0.22; g.add(m2);
  // 握把
  const grip = part(0.042, 0.135, 0.062, 0.008, MAT.gunPoly, 0, -0.145, 0.075);
  grip.rotation.x = 0.32; g.add(grip);
  // 枪托
  g.add(part(0.048, 0.070, 0.20, 0.008, MAT.gunPoly, 0, -0.018, 0.20));
  g.add(part(0.052, 0.100, 0.045, 0.008, MAT.gunPoly, 0, -0.030, 0.30));
  // 顶部导轨
  railTeeth(g, 0.046, -0.28, 0.02, 11);
  // 光学瞄具
  const scopeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.13, 18), MAT.gunMetal);
  scopeBody.rotation.x = Math.PI / 2; scopeBody.position.set(0, 0.070, -0.09);
  g.add(scopeBody);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.018, 18), MAT.lens);
  lens.position.set(0, 0.070, -0.157); g.add(lens);
  g.add(part(0.030, 0.022, 0.026, 0.004, MAT.gunMetal, 0, 0.052, -0.03));
  g.add(part(0.030, 0.022, 0.026, 0.004, MAT.gunMetal, 0, 0.052, -0.15));
  // 准星
  g.add(part(0.006, 0.028, 0.006, 0.001, MAT.gunMetal, 0, 0.062, -0.58));
  // 抛壳口
  g.add(part(0.010, 0.020, 0.048, 0.002, MAT.dark, 0.030, 0.012, -0.05));
  // 扳机护圈
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.004, 6, 14, Math.PI), MAT.gunMetal);
  guard.rotation.x = Math.PI / 2; guard.position.set(0, -0.098, -0.02); g.add(guard);

  g.userData.muzzle = new THREE.Vector3(0, 0.012, -0.84);
  g.userData.hipPos = new THREE.Vector3(0.27, -0.33, -0.50);
  g.userData.adsPos = new THREE.Vector3(0, -0.039, -0.42);
  return g;
}

function buildSMG() {
  const g = new THREE.Group();
  g.add(part(0.058, 0.072, 0.24, 0.008, MAT.gunMetal, 0, 0, -0.06));
  g.add(part(0.054, 0.056, 0.16, 0.008, MAT.gunPoly, 0, 0.004, -0.26));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 16), MAT.gunSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.014, -0.38); g.add(barrel);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.05, 14), MAT.gunSteel);
  brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.014, -0.45); g.add(brake);
  // 直弹匣
  const mag = part(0.040, 0.19, 0.058, 0.006, MAT.gunPoly, 0, -0.15, -0.10);
  mag.rotation.x = -0.05; g.add(mag);
  // 前握把
  g.add(part(0.038, 0.10, 0.048, 0.008, MAT.gunPoly, 0, -0.085, -0.24));
  const grip = part(0.040, 0.125, 0.058, 0.008, MAT.gunPoly, 0, -0.132, 0.055);
  grip.rotation.x = 0.30; g.add(grip);
  // 折叠托
  g.add(part(0.014, 0.016, 0.17, 0.003, MAT.gunSteel, 0, -0.020, 0.19));
  g.add(part(0.045, 0.070, 0.022, 0.006, MAT.gunPoly, 0, -0.030, 0.275));
  railTeeth(g, 0.040, -0.22, 0.02, 9);
  // 红点
  g.add(part(0.030, 0.036, 0.052, 0.005, MAT.gunMetal, 0, 0.062, -0.06));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.011, 16),
    new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9 }));
  dot.position.set(0, 0.062, -0.087); g.add(dot);
  g.userData.muzzle = new THREE.Vector3(0, 0.014, -0.49);
  g.userData.hipPos = new THREE.Vector3(0.28, -0.34, -0.46);
  g.userData.adsPos = new THREE.Vector3(0, -0.034, -0.40);
  return g;
}

function buildSR() {
  const g = new THREE.Group();
  g.add(part(0.058, 0.080, 0.34, 0.008, MAT.gunMetal, 0, 0, -0.12));
  g.add(part(0.056, 0.058, 0.20, 0.008, MAT.gunPoly, 0, -0.066, -0.05));
  // 长护木
  g.add(part(0.052, 0.058, 0.26, 0.008, MAT.gunPoly, 0, 0.002, -0.42));
  // 长枪管
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.42, 20), MAT.gunSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.010, -0.72); g.add(barrel);
  // 制退器
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.019, 0.09, 16), MAT.gunSteel);
  brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.010, -0.95); g.add(brake);
  // 大倍镜
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 20), MAT.gunMetal);
  tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.088, -0.10); g.add(tube);
  const obj = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.024, 0.05, 20), MAT.gunMetal);
  obj.rotation.x = Math.PI / 2; obj.position.set(0, 0.088, -0.215); g.add(obj);
  const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), MAT.lens);
  lensF.position.set(0, 0.088, -0.2405); g.add(lensF);
  const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.020, 20), MAT.lens);
  lensR.rotation.y = Math.PI; lensR.position.set(0, 0.088, 0.0105); g.add(lensR);
  // 镜桥
  g.add(part(0.028, 0.030, 0.020, 0.003, MAT.gunMetal, 0, 0.052, -0.02));
  g.add(part(0.028, 0.030, 0.020, 0.003, MAT.gunMetal, 0, 0.052, -0.18));
  // 拉栓
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 10), MAT.gunSteel);
  bolt.rotation.z = Math.PI / 2.6; bolt.position.set(0.042, 0.014, 0.01); g.add(bolt);
  // 弹匣
  const mag = part(0.042, 0.10, 0.070, 0.006, MAT.gunPoly, 0, -0.135, -0.075);
  g.add(mag);
  // 握把
  const grip = part(0.042, 0.135, 0.060, 0.008, MAT.gunPoly, 0, -0.150, 0.075);
  grip.rotation.x = 0.32; g.add(grip);
  // 枪托 + 颊托
  g.add(part(0.050, 0.072, 0.26, 0.008, MAT.gunPoly, 0, -0.020, 0.24));
  g.add(part(0.048, 0.030, 0.13, 0.008, MAT.gunPoly, 0, 0.020, 0.22));
  g.add(part(0.054, 0.110, 0.040, 0.008, MAT.gunPoly, 0, -0.040, 0.365));
  // 脚架
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 8), MAT.gunSteel);
  legL.position.set(-0.035, -0.08, -0.52); legL.rotation.z = 0.42; g.add(legL);
  const legR = legL.clone(); legR.position.x = 0.035; legR.rotation.z = -0.42; g.add(legR);
  railTeeth(g, 0.042, -0.28, 0.00, 8);

  g.userData.muzzle = new THREE.Vector3(0, 0.010, -1.00);
  g.userData.hipPos = new THREE.Vector3(0.29, -0.35, -0.54);
  g.userData.adsPos = new THREE.Vector3(0, -0.048, -0.46);
  return g;
}

const weaponBuilders = { ar: buildAR, smg: buildSMG, sr: buildSR };

/* ===================== 环境 / 关卡 ===================== */
const colliders = [];   // {minX,maxX,minZ,maxZ,h}
const worldMeshes = []; // 可被子弹命中的场景物体

function addBox(w, h, d, mat, x, y, z, ry, collide) {
  const m = new THREE.Mesh(roundedBoxGeo(w, h, d, Math.min(0.05, w * 0.06)), mat);
  m.position.set(x, y, z);
  if (ry) m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  worldMeshes.push(m);
  if (collide !== false) {
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h: y + h / 2 });
  }
  return m;
}

let beamTex = null, beamMat = null, glowMat = null;

function buildLevel() {
  // 地面
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CFG.world * 2.4, CFG.world * 2.4), MAT.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  worldMeshes.push(floor);

  // 边界（双层集装箱式围墙）
  const W = CFG.world;
  for (let i = -2; i <= 2; i++) {
    addBox(24.5, 3.0, 1.4, MAT.wall, i * 23, 1.5, -W, 0);
    addBox(24.5, 3.0, 1.4, MAT.wall, i * 23, 1.5, W, 0);
    addBox(1.4, 3.0, 24.5, MAT.wall, -W, 1.5, i * 23, 0);
    addBox(1.4, 3.0, 24.5, MAT.wall, W, 1.5, i * 23, 0);
  }
  for (let i = -2; i <= 2; i++) {
    addBox(24.5, 2.4, 1.2, MAT.wall, i * 23, 4.2, -W, 0);
    addBox(24.5, 2.4, 1.2, MAT.wall, i * 23, 4.2, W, 0);
    addBox(1.2, 2.4, 24.5, MAT.wall, -W, 4.2, i * 23, 0);
    addBox(1.2, 2.4, 24.5, MAT.wall, W, 4.2, i * 23, 0);
  }

  // 掩体布局：{x,z,w,d,h}
  const cover = [
    [-14, -6, 4.2, 2.6, 1.35], [13, -12, 5.0, 2.4, 1.45], [-20, 7, 2.4, 5.0, 1.35],
    [19, 5, 4.0, 2.6, 1.35], [0, -20, 6.0, 2.6, 1.55], [-6, 12, 4.0, 2.4, 1.30],
    [9, 16, 2.6, 4.2, 1.35], [-25, -16, 4.0, 4.0, 1.5], [24, -18, 2.8, 5.0, 1.3],
    [5, -3, 2.8, 2.8, 1.2], [-16, 20, 5.0, 2.4, 1.4], [17, 22, 4.0, 2.6, 1.35],
    [-30, 0, 2.4, 6.0, 1.5], [30, 8, 2.4, 5.0, 1.45],
  ];
  const coverPoints = [];
  cover.forEach(([x, z, w, d, h], i) => {
    addBox(w, h, d, i % 3 === 0 ? MAT.concrete : MAT.wall, x, h / 2, z, (i % 4) * 0.04);
    coverPoints.push(new THREE.Vector3(x, 0, z));
    // 顶部压条
    addBox(w * 1.04, 0.10, d * 1.04, MAT.dark, x, h + 0.05, z, 0, false);
  });

  // 集装箱（高掩体）
  [[-9, -14], [11, 6], [-28, -26]].forEach(([x, z], i) => {
    const w = 6.2, h = 2.9, d = 2.6;
    const c = addBox(w, h, d, i === 1 ? MAT.rust : MAT.wall, x, h / 2, z, 0.1 * i);
    // 瓦楞装饰
    for (let k = -2; k <= 2; k++) {
      addBox(0.14, h * 0.94, d * 1.02, MAT.dark, x + k * 1.2, h / 2, z, 0.1 * i, false);
    }
    coverPoints.push(new THREE.Vector3(x, 0, z));
  });

  // 高台 / 平台
  addBox(9, 0.35, 9, MAT.concrete, -33, 2.6, -33, 0, false);
  for (const [sx, sz] of [[-37, -37], [-29, -37], [-37, -29], [-29, -29]]) {
    addBox(0.5, 2.6, 0.5, MAT.dark, sx, 1.3, sz, 0, false);
  }

  // 油桶
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.15, 20);
  [[-7, -17], [17, -5], [-17, 17], [22, 19], [-11, 2], [2, -12]].forEach(([x, z], i) => {
    const b = new THREE.Mesh(barrelGeo, i % 2 ? MAT.rust : MAT.dark);
    b.position.set(x, 0.575, z); b.castShadow = true; b.receiveShadow = true;
    scene.add(b); worldMeshes.push(b);
    colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, h: 1.15 });
    // 桶箍
    [0.3, 0.85].forEach(yy => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.025, 6, 22), MAT.dark);
      r.rotation.x = Math.PI / 2; r.position.set(x, yy, z); scene.add(r);
    });
  });

  // 沙袋堆
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5 - row; i++) {
      const s = new THREE.Mesh(THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.16, 0.30, 4, 8)
        : new THREE.SphereGeometry(0.20, 8, 6), MAT.concrete);
      s.rotation.z = Math.PI / 2;
      s.position.set(-4 + row * 0.02 + i * 0.42 - 0.8, 0.17 + row * 0.25, 26);
      s.castShadow = true; scene.add(s);
    }
  }

  // 灯杆 + 冷光
  [[-20, -20], [20, -20], [-20, 20], [20, 20]].forEach(([x, z]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 6.5, 10), MAT.dark);
    pole.position.set(x, 3.25, z); pole.castShadow = true; scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.5), MAT.emissiveCyan);
    head.position.set(x, 6.5, z); scene.add(head);
    const lamp = new THREE.PointLight(0x66d8ff, 2.6, 22, 2);
    lamp.position.set(x, 6.2, z); scene.add(lamp);

    // 体积光锥（加性混合，配合 Bloom 出光柱）
    if (!beamTex) {
      beamTex = canvasTex(64, (ctx, s2) => {
        const g = ctx.createLinearGradient(0, 0, 0, s2);
        g.addColorStop(0, 'rgba(150,220,255,.60)');
        g.addColorStop(0.30, 'rgba(120,200,255,.22)');
        g.addColorStop(1, 'rgba(80,160,225,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, s2, s2);
      });
      beamTex.wrapS = beamTex.wrapT = THREE.ClampToEdgeWrapping;
      beamMat = new THREE.MeshBasicMaterial({
        map: beamTex, transparent: true, opacity: 0.16, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      });
      const gt = canvasTex(64, (ctx, s2) => {
        const g = ctx.createRadialGradient(s2 / 2, s2 / 2, 0, s2 / 2, s2 / 2, s2 / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.35, 'rgba(180,235,255,.55)');
        g.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, s2, s2);
      });
      glowMat = new THREE.SpriteMaterial({
        map: gt, color: 0xbfeaff, transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 5.6, 6.3, 26, 1, true), beamMat);
    beam.position.set(x, 3.25, z);
    scene.add(beam);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(2.4, 2.4, 1);
    glow.position.set(x, 6.42, z);
    scene.add(glow);
  });

  // 地面贴花：油渍 / 焦痕 / 污斑
  const decalTex = canvasTex(256, (ctx, s2) => {
    ctx.clearRect(0, 0, s2, s2);
    const g = ctx.createRadialGradient(s2 / 2, s2 / 2, 0, s2 / 2, s2 / 2, s2 / 2);
    g.addColorStop(0, 'rgba(20,18,15,.9)');
    g.addColorStop(0.55, 'rgba(26,24,21,.45)');
    g.addColorStop(1, 'rgba(24,24,24,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s2 / 2, s2 / 2, s2 / 2, 0, 7); ctx.fill();
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * 6.28, r = Math.random() * s2 * 0.40, rr = 6 + Math.random() * 28;
      const px2 = s2 / 2 + Math.cos(a) * r, py2 = s2 / 2 + Math.sin(a) * r;
      const g2 = ctx.createRadialGradient(px2, py2, 0, px2, py2, rr);
      g2.addColorStop(0, 'rgba(10,9,8,.6)'); g2.addColorStop(1, 'rgba(10,9,8,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(px2, py2, rr, 0, 7); ctx.fill();
    }
  });
  decalTex.wrapS = decalTex.wrapT = THREE.ClampToEdgeWrapping;
  const decalMat = new THREE.MeshBasicMaterial({
    map: decalTex, transparent: true, opacity: 0.6, color: 0x2b2a26,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: true,
  });
  for (let i = 0; i < 24; i++) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(2 + Math.random() * 5.5, 2 + Math.random() * 5.5), decalMat);
    d.rotation.x = -Math.PI / 2;
    d.rotation.z = Math.random() * 6.28;
    d.position.set((Math.random() - 0.5) * 84, 0.010 + i * 0.0004, (Math.random() - 0.5) * 84);
    scene.add(d);
  }

  // 地面警示条（自发光细条，增加科技感）
  for (let i = -2; i <= 2; i++) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 34), MAT.emissiveWarm);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(i * 11, 0.012, 0);
    scene.add(strip);
  }

  // 悬浮尘埃
  const dustGeo = new THREE.BufferGeometry();
  const N = 900, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * CFG.world * 2;
    pos[i * 3 + 1] = Math.random() * 9;
    pos[i * 3 + 2] = (Math.random() - 0.5) * CFG.world * 2;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0x9fd8ff, size: 0.035, transparent: true, opacity: 0.45,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(dust);
  scene.userData.dust = dust;

  return coverPoints;
}

/* ===================== 灯光 ===================== */
const sun = new THREE.DirectionalLight(0xffe6c2, 1.6);
sun.position.set(28, 42, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 140;
const sc = 52;
sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0x86b7d8, 0x2a2620, 0.22);
scene.add(hemi);

/* ===================== 音频 ===================== */
let actx = null;
function initAudio() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
}
function noiseBuffer(dur) {
  const n = Math.floor(actx.sampleRate * dur);
  const b = actx.createBuffer(1, n, actx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.8);
  return b;
}
function sfxShot(kind) {
  if (!actx) return;
  const t = actx.currentTime;
  const cfg = { rifle: [0.10, 2100, 190, 0.55], smg: [0.07, 2600, 240, 0.38],
    sniper: [0.28, 1500, 95, 0.85], enemy: [0.09, 1700, 170, 0.20] }[kind] || [0.1, 2000, 200, 0.4];
  const [dur, lp, thump, gain] = cfg;
  const src = actx.createBufferSource(); src.buffer = noiseBuffer(dur * 1.6);
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
  const g = actx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(actx.destination);
  src.start(t); src.stop(t + dur * 1.6);
  const o = actx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(thump, t);
  o.frequency.exponentialRampToValueAtTime(thump * 0.35, t + dur * 0.8);
  const og = actx.createGain();
  og.gain.setValueAtTime(gain * 0.7, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.9);
  o.connect(og).connect(actx.destination); o.start(t); o.stop(t + dur);
}
function sfxTone(freq, dur, gain, type) {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator(); o.type = type || 'sine'; o.frequency.value = freq;
  const g = actx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
function sfxHit(head) { sfxTone(head ? 1450 : 720, 0.10, 0.16, 'square'); }
function sfxHurt() { sfxTone(150, 0.22, 0.18, 'sawtooth'); }
function sfxClick() { sfxTone(320, 0.05, 0.08, 'square'); }

/* ===================== 玩家 ===================== */
const player = {
  pos: new THREE.Vector3(0, CFG.playerHeight, 22),
  yaw: Math.PI, pitch: 0,
  vy: 0, onGround: true,
  hp: 100, alive: true,
  crouch: false,
};
let lastHurtT = -999, regenAcc = 0;
const keys = {};
let locked = false, started = false, dead = false;
let kills = 0, score = 0, shotsFired = 0, shotsHit = 0;

/* 视角模型 */
const vmRoot = new THREE.Group();
camera.add(vmRoot);
const weaponModels = {};
let curIdx = 0;
const wState = WEAPONS.map(w => ({ mag: w.magSize, reserve: w.reserve, cd: 0, reloading: false, rt: 0, recoil: 0 }));

/* 枪口火光 */
const muzzleLight = new THREE.PointLight(0xffb347, 0, 9, 2);
scene.add(muzzleLight);
const flashTex = canvasTex(64, (ctx, s) => {
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,235,1)');
  g.addColorStop(0.3, 'rgba(255,200,90,.9)');
  g.addColorStop(0.7, 'rgba(255,140,30,.35)');
  g.addColorStop(1, 'rgba(255,120,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
});
const muzzleSprite = new THREE.Sprite(new THREE.SpriteMaterial({
  map: flashTex, blending: THREE.AdditiveBlending, transparent: true,
  depthWrite: false, opacity: 0,
}));
muzzleSprite.scale.set(0.42, 0.42, 1);
scene.add(muzzleSprite);

/* 敌人枪口火光：复用同一张贴图，单独的 sprite + 灯，避免每个敌人各点一盏灯 */
const eFlash = new THREE.Sprite(new THREE.SpriteMaterial({
  map: flashTex, blending: THREE.AdditiveBlending, transparent: true,
  depthWrite: false, opacity: 0, color: 0xffc072,
}));
eFlash.scale.set(0.5, 0.5, 1);
scene.add(eFlash);
const eFlashLight = new THREE.PointLight(0xffa040, 0, 7, 2);
scene.add(eFlashLight);

/* ===================== 敌人 ===================== */
const enemies = [];
const enemyHitboxes = [];
let soldierProto = null, soldierClips = null;
const TYPES = {
  rifle: { hp: 100, speed: 2.05, dmg: 7, cd: 1.7, range: 24, scale: 1.0, tint: 0xffffff },
  smg: { hp: 75, speed: 2.75, dmg: 4, cd: 1.1, range: 15, scale: 0.94, tint: 0xbfd8ff },
  heavy: { hp: 185, speed: 1.45, dmg: 11, cd: 2.2, range: 22, scale: 1.12, tint: 0xffc2a8 },
};

class Enemy {
  constructor(x, z, typeKey) {
    this.typeKey = typeKey;
    this.t = TYPES[typeKey];
    this.maxHp = this.t.hp; this.hp = this.maxHp;
    this.alive = true; this.deadT = 0; this.lastHead = false;
    this.pos = new THREE.Vector3(x, 0, z);
    this.home = this.pos.clone();
    this.state = 'patrol';
    this.attackCd = Math.random() * 1.2;
    this.patrolDir = Math.random() * Math.PI * 2;
    this.patrolT = Math.random() * 2;
    this.coverTarget = null; this.coverTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 1.5 + Math.random() * 1.5;
    this.fireCd = 0;
    this.hitT = 0; this.recoilKick = 0;

    this.group = new THREE.Group();
    this.group.position.copy(this.pos);
    scene.add(this.group);

    const s = this.t.scale;
    if (soldierProto) {
      this.model = THREE.SkeletonUtils.clone(soldierProto);
      this.model.scale.setScalar(s);
      this.model.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          o.frustumCulled = false;
          if (o.material && o.material.name === 'Vanguard_VisorMat') {
            o.material = o.material.clone();
            o.material.emissive = new THREE.Color(0x35d8ff);
            o.material.emissiveIntensity = 1.4;
          }
        }
      });
      this.group.add(this.model);
      // 模型原生朝向为 -Z，翻转 180° 与 group 的 +Z 前向对齐（否则会倒着跑）
      this.model.rotation.y = Math.PI;
      // 骨骼索引（去掉 mixamorig 前缀）
      this.bones = {};
      this.model.traverse(o => {
        if (o.isBone) this.bones[o.name.replace('mixamorig', '')] = o;
      });
      // 动画：全部改为程序化驱动（步态 IK + 瞄准层），不留 Mixamo 旧 clip
      this.gait = Math.random();
      this.vel = new THREE.Vector3();
      this.bobY = 0;
      this.ankleY = 0.135 * s;
      this.mixer = null;
      this.actions = {};
      // 手持枪械：直接挂到模型骨骼根上，用模型本地坐标系（前向 -Z，枪口天然朝前）
      const gun = buildEnemyGun();
      gun.position.set(0.02, 1.30, -0.235);
      gun.rotation.set(0, 0, 0);
      gun.scale.setScalar(1.08);
      this.gun = gun;
      this.model.add(gun);
      this.gunTip = new THREE.Object3D();
      this.gunTip.position.set(0, 0.012, -0.60);
      gun.add(this.gunTip);
    } else {
      // 回退：胶囊体
      const body = new THREE.Mesh(THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.28, 0.85, 6, 12)
        : new THREE.CylinderGeometry(0.28, 0.28, 1.5, 12),
        new THREE.MeshStandardMaterial({ color: 0x7a3b3b, roughness: 0.7 }));
      body.position.y = 0.95; body.castShadow = true;
      this.group.add(body);
    }

    // 命中盒
    const hbMat = new THREE.MeshBasicMaterial({ visible: false });
    this.headBox = new THREE.Mesh(new THREE.SphereGeometry(0.17 * s, 8, 6), hbMat);
    this.headBox.position.y = 1.66 * s;
    this.headBox.userData = { enemy: this, part: 'head' };
    this.group.add(this.headBox);

    this.bodyBox = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 1.02 * s, 0.34 * s), hbMat.clone());
    this.bodyBox.position.y = 1.02 * s;
    this.bodyBox.userData = { enemy: this, part: 'body' };
    this.group.add(this.bodyBox);

    enemyHitboxes.push(this.headBox, this.bodyBox);

    // 血条
    this.hpTex = makeHpTexture();
    this.hpSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.hpTex.texture, depthTest: false, transparent: true,
    }));
    this.hpSprite.scale.set(0.46, 0.038, 1);
    this.hpSprite.position.y = 2.06 * s;
    this.group.add(this.hpSprite);
    drawHp(this);
  }

  /* 战斗姿态：混音器跑腿部动画，上部躯干每帧覆盖为持枪瞄准姿势 */
  applyCombatPose(dt) {
    const B = this.bones;
    if (!B || !B.RightArm) return;
    const rk = this.recoilKick || 0;
    const hit = this.hitT > 0 ? Math.min(1, this.hitT / 0.28) : 0;
    const set = (b, v, dx, dy, dz) => {
      if (!b) return;
      b.rotation.set(v[0] + (dx || 0), v[1] + (dy || 0), v[2] + (dz || 0));
    };
    set(B.Spine2, COMBAT_POSE.Spine2, -rk * 0.08 + hit * 0.30, hit * 0.24, 0);
    set(B.Spine1, COMBAT_POSE.Spine1, -hit * 0.13, hit * 0.20, 0);
    set(B.Head, COMBAT_POSE.Head, rk * 0.05 - hit * 0.24, -hit * 0.18, 0);
    if (this.hitT > 0) this.hitT -= dt;
    if (this.recoilKick > 0) this.recoilKick = Math.max(0, this.recoilKick - dt * 6);
  }

  /* 每帧把双手 IK 到枪的握把与护木上：姿势由枪决定，手臂跟着走，不会出现扭曲手腕 */
  solveArms() {
    const B = this.bones;
    if (!B || !this.gun || !B.RightHand) return;
    // 枪口俯仰：真正对准玩家胸口，而不是永远水平
    if (this.alive && player.pos) {
      const gw = this.gun.getWorldPosition(_gkA);
      const dx = player.pos.x - gw.x, dz = player.pos.z - gw.z;
      const dy = (player.pos.y - 0.30) - gw.y;
      const pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz) || 1), -0.35, 0.35);
      this.gun.rotation.x += (pitch - this.gun.rotation.x) * 0.25;
    }
    this.model.updateMatrixWorld(true);
    const grip = this.gun.localToWorld(new THREE.Vector3(0, -0.055, 0.075));
    const fore = this.gun.localToWorld(new THREE.Vector3(0, -0.005, -0.20));
    // 身体坐标系：+X 右、+Y 上、-Z 前
    const q = new THREE.Quaternion();
    this.model.getWorldQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const sr = B.RightArm.getWorldPosition(new THREE.Vector3());
    const sl = B.LeftArm.getWorldPosition(new THREE.Vector3());
    ikArm(B.RightArm, B.RightForeArm, B.RightHand, grip,
      sr.clone().addScaledVector(right, 0.40).addScaledVector(up, -0.55).addScaledVector(fwd, 0.10));
    ikArm(B.LeftArm, B.LeftForeArm, B.LeftHand, fore,
      sl.clone().addScaledVector(right, -0.55).addScaledVector(up, -0.45).addScaledVector(fwd, 0.10));
  }

  /* 程序化步态：支撑脚钉在地面不打滑，横移时上半身仍朝目标——这就是 strafe 的效果 */
  solveLegs(dt) {
    const B = this.bones;
    if (!B || !B.LeftUpLeg || !B.RightUpLeg || !B.LeftFoot || !B.RightFoot) return;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const moveK = Math.min(1, sp / 0.28);
    const stride = THREE.MathUtils.clamp(sp * 0.34, 0.18, 0.64);
    const duty = 0.62;
    if (sp > 0.03) this.gait = (this.gait + (sp * duty * dt) / stride) % 1;
    const lift = stride * 0.17;
    const ry = this.group.rotation.y;
    const fwd = _lgFwd.set(sp > 1e-3 ? this.vel.x / sp : Math.sin(ry), 0,
      sp > 1e-3 ? this.vel.z / sp : Math.cos(ry));
    // 双脚肩宽必须沿"身体右向"分开；横移时若沿运动方向垂直分开，两腿会交叉
    const bodyF = _lgBf.set(Math.sin(ry), 0, Math.cos(ry));
    const rgt = _lgRgt.set(-bodyF.z, 0, bodyF.x);
    for (let i = 0; i < 2; i++) {
      const p = (this.gait + i * 0.5) % 1;
      let f, y;
      if (p < duty) { const u = p / duty; f = stride * (0.5 - u); y = 0; }
      else { const u = (p - duty) / (1 - duty); f = stride * (u - 0.5); y = Math.sin(Math.PI * u) * lift; }
      f *= moveK; y *= moveK;
      const side = (i === 0 ? -0.135 : 0.135) * this.t.scale;
      (_tgtLeg[i]).set(
        this.pos.x + fwd.x * f + rgt.x * side,
        this.ankleY + y,
        this.pos.z + fwd.z * f + rgt.z * side);
    }
    // 髋部下沉 + 每步一次起伏（下沉保证腿够得着落脚点，避免直腿僵直）
    const hit = this.hitT > 0 ? Math.min(1, this.hitT / 0.28) : 0;
    this.bobY = -0.048 * moveK - Math.abs(Math.sin(this.gait * Math.PI * 2)) * 0.016 * moveK;
    this.model.position.y = this.bobY - hit * 0.05;
    this.model.updateMatrixWorld(true);
    const faceFwd = _lgFwd2.set(Math.sin(ry), 0, Math.cos(ry));
    const hl = B.LeftUpLeg.getWorldPosition(new THREE.Vector3());
    const hr = B.RightUpLeg.getWorldPosition(new THREE.Vector3());
    ikArm(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, _tgtLeg[0], hl.clone().addScaledVector(faceFwd, 0.75));
    ikArm(B.RightUpLeg, B.RightLeg, B.RightFoot, _tgtLeg[1], hr.clone().addScaledVector(faceFwd, 0.75));
    levelFoot(B.LeftFoot, faceFwd); levelFoot(B.RightFoot, faceFwd);
  }

  nearestCover() {
    let best = null, bd = 1e9;
    for (const p of coverPoints) {
      const d = p.distanceTo(this.pos);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  takeDamage(dmg, part) {
    if (!this.alive) return;
    this.hp -= dmg; this.lastHead = part === 'head';
    this.hitT = 0.28;
    drawHp(this);
    if (this.hp <= 0) { this.die(); return; }
    // 受击后撤退找掩体
    if (this.state !== 'cover' && Math.random() < 0.55) {
      this.state = 'cover';
      this.coverTarget = this.nearestCover();
      this.coverTimer = 2.0 + Math.random() * 1.6;
    }
  }

  die() {
    this.alive = false; this.deadT = 0;
    kills++;
    score += this.lastHead ? Math.round(150 * this.t.hp / 100) : Math.round(100 * this.t.hp / 100);
    $('score-num').textContent = score;
    addKillFeed(this.lastHead ? '爆头击杀' : '击杀');
    enemyHitboxes.filter(h => h.userData.enemy === this).forEach(() => {});
    this.headBox.visible = false; this.bodyBox.visible = false;
    this.hpSprite.visible = false;
    if (this.actions && this.actions.Idle) this.mixer.stopAllAction();
  }

  respawn() {
    this.hp = this.maxHp; this.alive = true; this.deadT = 0;
    this.state = 'patrol'; this.coverTarget = null;
    this.pos.copy(this.home);
    this.group.position.copy(this.pos);
    this.group.rotation.set(0, Math.random() * 6.28, 0);
    this.headBox.visible = true; this.bodyBox.visible = true;
    this.hpSprite.visible = true;
    this.gait = Math.random(); this.vel.set(0, 0, 0);
    drawHp(this);
  }

  fireAtP(dist) {
    const from = this.gunTip ? this.gunTip.getWorldPosition(new THREE.Vector3())
      : this.pos.clone().setY(1.2);
    const to = player.pos.clone();
    // 视线遮挡判定：玩家躲在掩体后不会再被隔墙点名
    if (!hasLOS(from, to)) { this.attackCd = 0.5; return; }
    spawnTracer(from, to, 0xff7a4d);
    sfxShot('enemy');
    // 枪口火光
    eFlash.position.copy(from);
    eFlash.scale.setScalar(0.38 + Math.random() * 0.16);
    eFlash.material.opacity = 0.95;
    eFlash.material.rotation = Math.random() * 6.28;
    eFlashLight.position.copy(from);
    eFlashLight.intensity = 16;
    this.fireCd = 0.1;
    this.recoilKick = 1;
    const acc = Math.max(0.14, 0.52 - dist * 0.014);
    if (Math.random() < acc) damagePlayer(this.t.dmg * (dist > 18 ? 0.7 : 1));
  }

  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      // 倒地
      this.group.rotation.z = Math.min(Math.PI / 2, this.group.rotation.z + dt * 4.2);
      this.group.position.y = Math.max(-0.25, this.group.position.y - dt * 0.35);
      if (this.deadT > 5) this.respawn();
      return;
    }
    const to = new THREE.Vector3().subVectors(player.pos, this.pos);
    to.y = 0;
    const dist = to.length();
    const dir = to.clone().normalize();
    const p0x = this.pos.x, p0z = this.pos.z;
    this.attackCd -= dt;
    this.patrolT -= dt;
    this.coverTimer -= dt;

    let moving = false;
    if (this.state !== 'cover') this.state = dist < 30 ? 'chase' : 'patrol';

    if (this.state === 'cover') {
      const ct = this.coverTarget;
      if (ct) {
        const d = ct.distanceTo(this.pos);
        if (d > 0.7) {
          this.pos.lerp(ct, Math.min(1, this.t.speed * 1.15 * dt / Math.max(d, 0.1)));
          moving = true;
        } else {
          this.group.rotation.y = Math.atan2(dir.x, dir.z);
          if (this.attackCd <= 0 && dist < this.t.range) { this.fireAtP(dist); this.attackCd = this.t.cd; }
          if (this.coverTimer <= 0) this.state = 'chase';
        }
      } else this.state = 'chase';
    } else if (this.state === 'chase') {
      if (dist > 12) {
        this.pos.addScaledVector(dir, this.t.speed * dt); moving = true;
      } else if (dist < 4) {
        this.pos.addScaledVector(dir, -this.t.speed * 0.75 * dt); moving = true;
      } else {
        // 交战距离内做横向绕走（strafe）：上身始终锁定玩家，脚在侧向移动
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeDir = -this.strafeDir;
          this.strafeT = 1.5 + Math.random() * 1.8;
        }
        const perp = _stPerp.set(-dir.z, 0, dir.x);
        this.pos.addScaledVector(perp, this.strafeDir * this.t.speed * 0.9 * dt);
        if (dist > 9.5) this.pos.addScaledVector(dir, this.t.speed * 0.45 * dt);
        else if (dist < 5.5) this.pos.addScaledVector(dir, -this.t.speed * 0.45 * dt);
        moving = true;
      }
      this.group.rotation.y = Math.atan2(dir.x, dir.z);
      if (dist < this.t.range && this.attackCd <= 0 && this.fireCd <= 0) {
        this.fireAtP(dist); this.attackCd = this.t.cd;
      }
    } else {
      if (this.patrolT <= 0) {
        this.patrolDir = Math.random() * Math.PI * 2;
        this.patrolT = 2 + Math.random() * 2.5;
      }
      const px = Math.sin(this.patrolDir), pz = Math.cos(this.patrolDir);
      this.pos.x += px * this.t.speed * 0.85 * dt;
      this.pos.z += pz * this.t.speed * 0.85 * dt;
      if (this.pos.distanceTo(this.home) > 8) this.pos.lerp(this.home, 0.02);
      this.group.rotation.y = Math.atan2(px, pz);
      moving = true;
    }

    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -CFG.world + 2, CFG.world - 2);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -CFG.world + 2, CFG.world - 2);
    // 与掩体/集装箱做圆形碰撞，避免身体插进箱体
    const fixed = resolveBody(this.pos.x, this.pos.z, 0.52);
    this.pos.x = fixed[0]; this.pos.z = fixed[1];
    this.group.position.x = this.pos.x;
    this.group.position.z = this.pos.z;
    this.fireCd -= dt;

    // 动画：程序化驱动
    if (this.bones) {
      this.vel.set((this.pos.x - p0x) / Math.max(dt, 1e-4), 0, (this.pos.z - p0z) / Math.max(dt, 1e-4));
      this.applyCombatPose(dt);
      this.solveLegs(dt);
      this.solveArms();
    }
  }
}

function buildEnemyGun() {
  const g = new THREE.Group();
  // 机匣
  g.add(part(0.052, 0.078, 0.30, 0.006, MAT.gunMetal, 0, 0, -0.02));
  // 弹匣（向下略前倾）
  const mag = part(0.045, 0.12, 0.062, 0.006, MAT.gunPoly, 0, -0.095, -0.03);
  mag.rotation.x = 0.17; g.add(mag);
  // 护木：左手抓这里
  g.add(part(0.046, 0.058, 0.20, 0.007, MAT.gunPoly, 0, 0.004, -0.27));
  // 枪管
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 10), MAT.gunSteel);
  b.rotation.x = Math.PI / 2; b.position.set(0, 0.012, -0.47); g.add(b);
  // 消焰器
  const mz = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.05, 10), MAT.gunSteel);
  mz.rotation.x = Math.PI / 2; mz.position.set(0, 0.012, -0.575); g.add(mz);
  // 枪托
  g.add(part(0.04, 0.062, 0.17, 0.008, MAT.gunPoly, 0, -0.012, 0.155));
  // 握把
  const gp = part(0.038, 0.092, 0.05, 0.008, MAT.gunPoly, 0, -0.062, 0.075);
  gp.rotation.x = -0.30; g.add(gp);
  // 机械瞄具
  g.add(part(0.026, 0.024, 0.05, 0.004, MAT.gunSteel, 0, 0.055, -0.02));
  g.add(part(0.022, 0.03, 0.02, 0.003, MAT.gunSteel, 0, 0.045, -0.34));
  return g;
}

/* 血条贴图 */
function makeHpTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 12;
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return { canvas: c, ctx: c.getContext('2d'), texture: tex };
}
function drawHp(e) {
  const { ctx, texture } = e.hpTex;
  const w = 128, h = 12;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(0, 0, w, h);
  const r = Math.max(0, e.hp / e.maxHp);
  ctx.fillStyle = r > 0.55 ? '#3ef08b' : r > 0.25 ? '#ffb347' : '#ff4d4d';
  ctx.fillRect(1, 1, (w - 2) * r, h - 2);
  texture.needsUpdate = true;
}

/* 持枪时的躯干姿态（手臂交给运行时 IK，见 solveArms） */
const COMBAT_POSE = {
  Spine2: [0.05, -0.30, 0],
  Spine1: [0, 0, 0],
  Head: [-0.03, 0.10, 0],
};

/* 两骨 IK：把一段骨骼链的末端精确摆到世界坐标 target 上，pole 决定肘部朝向 */
const _ikQ = new THREE.Quaternion();
const _ikPw = new THREE.Quaternion();
function rotateBoneWorld(bone, fromDir, toDir, root) {
  const q = new THREE.Quaternion().setFromUnitVectors(
    fromDir.clone().normalize(), toDir.clone().normalize());
  bone.parent.getWorldQuaternion(_ikPw);
  bone.quaternion.premultiply(_ikPw.clone().invert().multiply(q).multiply(_ikPw));
  root.updateMatrixWorld(true);
}
function ikArm(upper, lower, hand, target, pole) {
  const root = upper;
  const S0 = upper.getWorldPosition(new THREE.Vector3());
  const M0 = lower.getWorldPosition(new THREE.Vector3());
  const E0 = hand.getWorldPosition(new THREE.Vector3());
  const L1 = S0.distanceTo(M0), L2 = M0.distanceTo(E0);
  if (L1 < 1e-4 || L2 < 1e-4) return;
  let d = S0.distanceTo(target);
  d = Math.min(d, (L1 + L2) * 0.999);
  const dirTo = target.clone().sub(S0).normalize();
  const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
  const A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const pv = pole.clone().sub(S0);
  pv.addScaledVector(dirTo, -pv.dot(dirTo));
  if (pv.lengthSq() < 1e-6) pv.set(0, -1, 0);
  pv.normalize();
  const axis = new THREE.Vector3().crossVectors(dirTo, pv).normalize();
  const dirU = dirTo.clone().applyAxisAngle(axis, A).normalize();
  rotateBoneWorld(upper, M0.clone().sub(S0), dirU, hand);
  const M2 = lower.getWorldPosition(new THREE.Vector3());
  const E2 = hand.getWorldPosition(new THREE.Vector3());
  rotateBoneWorld(lower, E2.clone().sub(M2), target.clone().sub(M2), hand);
}

/* 脚掌摆平：把脚骨的"脚尖方向"世界朝向对齐到水平前方 */
const _lgFwd = new THREE.Vector3();
const _lgRgt = new THREE.Vector3();
const _lgFwd2 = new THREE.Vector3();
const _lgBf = new THREE.Vector3();
const _stPerp = new THREE.Vector3();
const _tgtLeg = [new THREE.Vector3(), new THREE.Vector3()];
const _gkA = new THREE.Vector3();
function levelFoot(foot, wantDir) {
  if (!foot) return;
  const yAx = new THREE.Vector3(0, 1, 0)
    .applyQuaternion(foot.getWorldQuaternion(new THREE.Quaternion())).normalize();
  if (yAx.dot(wantDir) > 0.999) return;
  rotateBoneWorld(foot, yAx, wantDir, foot);
}

/* 把角色推出掩体方块，消除模型穿模 */
function resolveBody(x, z, radius) {
  for (const c of colliders) {
    if (c.h < 0.45) continue;
    const cx = THREE.MathUtils.clamp(x, c.minX, c.maxX);
    const cz = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > radius * radius) continue;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      x = cx + (dx / d) * radius;
      z = cz + (dz / d) * radius;
    } else {
      const dl = x - c.minX, dr = c.maxX - x, db = z - c.minZ, dt2 = c.maxZ - z;
      const m = Math.min(dl, dr, db, dt2);
      if (m === dl) x = c.minX - radius;
      else if (m === dr) x = c.maxX + radius;
      else if (m === db) z = c.minZ - radius;
      else z = c.maxZ + radius;
    }
  }
  return [x, z];
}

/* 视线检测：枪口 → 玩家，中间被场景遮挡即视为无视线 */
const losRay = new THREE.Raycaster();
function hasLOS(from, to) {
  const dir = to.clone().sub(from);
  const dist = dir.length();
  if (dist < 0.5) return true;
  losRay.set(from, dir.normalize());
  losRay.near = 0.2; losRay.far = dist - 0.35;
  return losRay.intersectObjects(worldMeshes, false).length === 0;
}

/* ===================== 特效 ===================== */
const tracerPool = [];
function spawnTracer(from, to, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({
    color: color || 0xffd27a, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  let life = 0.07;
  tracerPool.push({ line, life, mat });
}

const impactGroup = new THREE.Group();
scene.add(impactGroup);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffcf80, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
function spawnImpact(point, normal) {
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 4), sparkMat);
    s.position.copy(point);
    s.userData.v = new THREE.Vector3(
      (Math.random() - 0.5) * 3, Math.random() * 2.4, (Math.random() - 0.5) * 3);
    s.userData.life = 0.28;
    impactGroup.add(s);
  }
  // 弹孔贴片
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.035, 8),
    new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.85, depthWrite: false }));
  hole.position.copy(point);
  if (normal) hole.lookAt(point.clone().add(normal));
  hole.userData.life = 6;
  impactGroup.add(hole);
}

function updateFX(dt) {
  for (let i = tracerPool.length - 1; i >= 0; i--) {
    const t = tracerPool[i];
    t.life -= dt;
    t.mat.opacity = Math.max(0, t.life / 0.07) * 0.9;
    if (t.life <= 0) { scene.remove(t.line); t.line.geometry.dispose(); t.mat.dispose(); tracerPool.splice(i, 1); }
  }
  for (let i = impactGroup.children.length - 1; i >= 0; i--) {
    const o = impactGroup.children[i];
    o.userData.life -= dt;
    if (o.userData.v) {
      o.userData.v.y -= 12 * dt;
      o.position.addScaledVector(o.userData.v, dt);
    }
    if (o.userData.life <= 0) {
      impactGroup.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== sparkMat) o.material.dispose();
    }
  }
}

/* ===================== 玩家控制 ===================== */
/* 玩家碰撞：按身体半径把角色推到掩体外，和视线高度解耦（蹲下同样挡人） */
function collideXZ(px, pz) {
  const r = 0.38;
  for (const c of colliders) {
    if (c.h < 0.45) continue;
    const cx = THREE.MathUtils.clamp(px, c.minX, c.maxX);
    const cz = THREE.MathUtils.clamp(pz, c.minZ, c.maxZ);
    const dx = px - cx, dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      px = cx + (dx / d) * r;
      pz = cz + (dz / d) * r;
    } else {
      const dl = px - c.minX, dr = c.maxX - px, db = pz - c.minZ, dt2 = c.maxZ - pz;
      const m = Math.min(dl, dr, db, dt2);
      if (m === dl) px = c.minX - r;
      else if (m === dr) px = c.maxX + r;
      else if (m === db) pz = c.minZ - r;
      else pz = c.maxZ + r;
    }
  }
  const W = CFG.world - 1.5;
  px = THREE.MathUtils.clamp(px, -W, W);
  pz = THREE.MathUtils.clamp(pz, -W, W);
  return [px, pz];
}

let swayX = 0, swayY = 0, ads = false;
const vmBase = new THREE.Vector3();

function updatePlayer(dt) {
  if (!player.alive) return;
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const move = new THREE.Vector3();
  if (keys.KeyW) move.add(fwd);
  if (keys.KeyS) move.sub(fwd);
  if (keys.KeyD) move.add(right);
  if (keys.KeyA) move.sub(right);
  const crouching = player.crouch;
  const sprinting = (keys.ShiftLeft || keys.ShiftRight) && !ads && !crouching;
  const speed = crouching ? 2.7 : (ads ? CFG.walkSpeed * 0.55 : sprinting ? CFG.sprintSpeed : CFG.walkSpeed);
  if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed * dt);

  let nx = player.pos.x + move.x, nz = player.pos.z + move.z;
  [nx, nz] = collideXZ(nx, nz);
  player.pos.x = nx; player.pos.z = nz;

  // 重力 + 蹲伏视高（视线高度在站立/蹲下之间平滑过渡）
  const eyeH = crouching ? CFG.crouchHeight : CFG.playerHeight;
  if (keys.Space && player.onGround && !crouching) { player.vy = CFG.jumpVel; player.onGround = false; }
  if (!player.onGround) {
    player.vy -= CFG.gravity * dt;
    player.pos.y += player.vy * dt;
    if (player.pos.y <= eyeH) { player.pos.y = eyeH; player.vy = 0; player.onGround = true; }
  } else {
    player.vy = 0;
    player.pos.y += (eyeH - player.pos.y) * Math.min(1, dt * 11);
  }

  // 脱战回血（6 秒未受伤开始缓慢恢复）
  if (performance.now() - lastHurtT > 6000 && player.hp < 100) {
    player.hp = Math.min(100, player.hp + 9 * dt);
    $('hp-num').textContent = Math.round(player.hp);
    $('hp-fill').style.width = player.hp + '%';
  }

  camera.position.copy(player.pos);
  camera.rotation.set(0, 0, 0);
  camera.rotateY(player.yaw);
  camera.rotateX(player.pitch);

  const stanceEl = document.getElementById('stance');
  if (stanceEl) stanceEl.style.opacity = crouching ? '1' : '0';

  // 机瞄 FOV
  const w = WEAPONS[curIdx];
  const targetFov = ads ? w.adsFov : 78;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
  camera.updateProjectionMatrix();

  // 视角模型位置
  const wm = weaponModels[w.id];
  if (wm) {
    const goal = ads ? wm.userData.adsPos : wm.userData.hipPos;
    const moving = move.lengthSq() > 0;
    bobT += dt * (moving ? (sprinting ? 13 : 8.5) : 1.6);
    const bobAmt = ads ? 0.0012 : (moving ? 0.011 : 0.0035);
    const st = wState[curIdx];
    // 每帧重算目标位置，避免偏移量累加漂移
    vmTmp.copy(goal);
    vmTmp.y += Math.sin(bobT) * bobAmt;
    vmTmp.x += Math.cos(bobT * 0.5) * bobAmt * 0.8;
    vmTmp.z += st.recoil * 0.045;
    // 贴墙收枪：正前方 0.9m 内有墙体就把枪往回收，避免自己的枪管穿进箱体
    camera.getWorldDirection(vmDir);
    vmRay.set(camera.position, vmDir);
    vmRay.far = 0.95;
    const wallHit = vmRay.intersectObjects(worldMeshes, false);
    const wallD = wallHit.length ? wallHit[0].distance : 9;
    const pull = THREE.MathUtils.clamp((wallD - 0.20) / 0.70, 0, 1);
    vmTmp.z *= 0.30 + 0.70 * pull;
    vmTmp.x *= 0.65 + 0.35 * pull;
    vmTmp.y += (1 - pull) * 0.04;
    vmRoot.position.lerp(vmTmp, Math.min(1, dt * 14));
    vmRoot.rotation.x = st.recoil * 0.11 + Math.sin(bobT * 0.5) * 0.004 + (1 - pull) * 0.10;
    vmRoot.rotation.z = ads ? 0 : Math.sin(bobT * 0.5) * 0.006;
    // 摆头
    swayX += (-mouseDX * 0.00055 - swayX) * Math.min(1, dt * 9);
    swayY += (mouseDY * 0.00055 - swayY) * Math.min(1, dt * 9);
    vmRoot.rotation.y = swayX * 1.6;
  }
  mouseDX *= 0.88; mouseDY *= 0.88;
}
const vmTmp = new THREE.Vector3();
const vmDir = new THREE.Vector3();
const vmRay = new THREE.Raycaster(); vmRay.near = 0.04;
let bobT = 0, mouseDX = 0, mouseDY = 0;

/* ===================== 射击 ===================== */
const raycaster = new THREE.Raycaster();
const SCREEN_CENTER = new THREE.Vector2(0, 0);

function currentWeaponState() { return wState[curIdx]; }

function startReload() {
  const st = currentWeaponState(), w = WEAPONS[curIdx];
  if (st.reloading || st.mag >= w.magSize || st.reserve <= 0) return;
  st.reloading = true; st.rt = w.id === 'sr' ? 2.4 : w.id === 'smg' ? 1.5 : 1.8;
  sfxClick();
  if (st.mag === 0) $('reload-hint').style.opacity = 0;
}

function shoot() {
  const st = currentWeaponState(), w = WEAPONS[curIdx];
  if (st.reloading || !player.alive || dead) return;
  if (st.cd > 0) return;
  if (st.mag <= 0) { startReload(); return; }

  st.mag--; st.cd = w.fireRate; st.recoil = Math.min(1.6, st.recoil + 0.55);
  shotsFired++;
  sfxShot(w.sfx);
  updateAmmoHUD();

  // 枪口效应
  const muzzleWorld = new THREE.Vector3();
  const wm = weaponModels[w.id];
  if (wm) {
    muzzleWorld.copy(wm.userData.muzzle).applyMatrix4(wm.matrixWorld);
  } else {
    muzzleWorld.copy(camera.position);
  }
  muzzleSprite.position.copy(muzzleWorld);
  muzzleSprite.material.opacity = 0.95;
  muzzleLight.position.copy(muzzleWorld);
  muzzleLight.intensity = 26;
  setTimeout(() => { muzzleLight.intensity = 0; }, 55);

  // 射线
  const spread = ads ? w.spread * 0.25 : w.spread;
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (spread > 0) {
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.normalize();
  }
  raycaster.set(camera.position, dir);
  raycaster.far = 200;

  const targets = enemyHitboxes.filter(h => h.parent && h.userData.enemy.alive);
  const hits = raycaster.intersectObjects(targets, false);
  let endPoint;

  if (hits.length) {
    const h = hits[0];
    const enemy = h.object.userData.enemy;
    const head = h.object.userData.part === 'head';
    enemy.takeDamage(head ? w.dmgHead : w.dmgBody, h.object.userData.part);
    shotsHit++;
    sfxHit(head);
    showHitmark(head);
    endPoint = h.point.clone();
    spawnImpact(h.point, dir.clone().negate());
  } else {
    const worldHits = raycaster.intersectObjects(worldMeshes, false);
    if (worldHits.length) {
      endPoint = worldHits[0].point.clone();
      spawnImpact(worldHits[0].point, worldHits[0].face ? worldHits[0].face.normal.clone().transformDirection(worldHits[0].object.matrixWorld) : null);
    } else {
      endPoint = camera.position.clone().addScaledVector(dir, 120);
    }
  }
  spawnTracer(muzzleWorld, endPoint, 0xffe0a0);

  // 后坐力施加到视角
  player.pitch += (ads ? 0.004 : 0.010) * w.recoil;
  player.yaw += (Math.random() - 0.5) * 0.004 * w.recoil;
}

let mouseDown = false, prevMouseDown = false;
function showHitmark(head) {
  const hm = $('hitmark');
  hm.style.opacity = 1;
  hm.querySelectorAll('i').forEach(i => {
    i.style.background = head ? '#ffd247' : '#ffffff';
    i.style.height = head ? '12px' : '9px';
  });
  setTimeout(() => { hm.style.opacity = 0; }, head ? 130 : 80);
}

function damagePlayer(d) {
  if (!player.alive) return;
  lastHurtT = performance.now();
  player.hp -= d;
  sfxHurt();
  $('vignette').style.opacity = Math.min(1, 0.35 + d * 0.045);
  setTimeout(() => { $('vignette').style.opacity = 0; }, 190);
  $('hp-num').textContent = Math.max(0, Math.round(player.hp));
  const f = $('hp-fill');
  f.style.width = Math.max(0, player.hp) + '%';
  f.style.background = player.hp > 55 ? 'linear-gradient(90deg,#1fd47f,#63f0b4)'
    : player.hp > 25 ? 'linear-gradient(90deg,#e8a33d,#ffd08a)'
      : 'linear-gradient(90deg,#e33d3d,#ff8a8a)';
  if (player.hp <= 0) playerDie();
}

function playerDie() {
  player.alive = false; dead = true;
  document.exitPointerLock();
  $('d-kills').textContent = kills;
  $('d-score').textContent = score;
  $('d-acc').textContent = (shotsFired ? Math.round(shotsHit / shotsFired * 100) : 0) + '%';
  $('death').classList.remove('none');
}

function addKillFeed(txt) {
  const d = document.createElement('div');
  d.textContent = txt + '  +' + (score);
  $('killfeed').prepend(d);
  setTimeout(() => d.remove(), 2600);
}

/* ===================== UI ===================== */
function updateAmmoHUD() {
  const st = currentWeaponState(), w = WEAPONS[curIdx];
  $('ammo-mag').textContent = st.mag;
  $('ammo-res').textContent = '/' + st.reserve;
  $('weapon-name').textContent = w.name;
  $('reload-hint').style.opacity = (st.mag === 0 && !st.reloading) ? 1 : 0;
}

function switchWeapon(i) {
  if (i === curIdx || i < 0 || i >= WEAPONS.length) return;
  const st = wState[i];
  st.reloading = false;
  Object.values(weaponModels).forEach(m => m.visible = false);
  curIdx = i;
  const m = weaponModels[WEAPONS[i].id];
  m.visible = true;
  st.cd = 0.18;
  updateAmmoHUD();
  sfxClick();
}

/* 小地图 */
const mmCanvas = $('minimap');
const mmCtx = mmCanvas.getContext('2d');
function drawMinimap() {
  const w = mmCanvas.width, h = mmCanvas.height;
  mmCtx.clearRect(0, 0, w, h);
  const R = CFG.world;
  const sx = w / (R * 2), sy = h / (R * 2);
  const mx = x => (x + R) * sx, mz = z => (z + R) * sy;

  // 网格
  mmCtx.strokeStyle = 'rgba(90,170,210,.14)';
  mmCtx.lineWidth = 0.5;
  for (let i = 0; i <= 8; i++) {
    mmCtx.beginPath(); mmCtx.moveTo(i * w / 8, 0); mmCtx.lineTo(i * w / 8, h); mmCtx.stroke();
    mmCtx.beginPath(); mmCtx.moveTo(0, i * h / 8); mmCtx.lineTo(w, i * h / 8); mmCtx.stroke();
  }
  // 边界
  mmCtx.strokeStyle = 'rgba(99,240,180,.3)';
  mmCtx.lineWidth = 1;
  mmCtx.strokeRect(1, 1, w - 2, h - 2);
  // 掩体
  mmCtx.fillStyle = 'rgba(150,180,200,.32)';
  for (const c of colliders) {
    const cw = (c.maxX - c.minX), cd = (c.maxZ - c.minZ);
    if (cw > 16 || cd > 16) continue; // 跳过外墙长条
    mmCtx.fillRect(mx(c.minX), mz(c.minZ), cw * sx, cd * sy);
  }
  // 敌人
  for (const e of enemies) {
    if (!e.alive) continue;
    mmCtx.fillStyle = e.typeKey === 'heavy' ? '#ff9a4d' : e.typeKey === 'smg' ? '#7fd0ff' : '#ff5252';
    mmCtx.beginPath();
    mmCtx.arc(mx(e.pos.x), mz(e.pos.z), e.typeKey === 'heavy' ? 3.2 : 2.6, 0, 6.283);
    mmCtx.fill();
  }
  // 玩家
  const px = mx(player.pos.x), py = mz(player.pos.z);
  mmCtx.save();
  mmCtx.translate(px, py);
  mmCtx.rotate(-player.yaw);
  mmCtx.fillStyle = '#ffffff';
  mmCtx.beginPath();
  mmCtx.moveTo(0, -5.5); mmCtx.lineTo(3.6, 4.5); mmCtx.lineTo(0, 2.6); mmCtx.lineTo(-3.6, 4.5);
  mmCtx.closePath(); mmCtx.fill();
  // 视野扇形
  mmCtx.globalAlpha = 0.16;
  mmCtx.fillStyle = '#63f0b4';
  mmCtx.beginPath(); mmCtx.moveTo(0, 0);
  mmCtx.arc(0, 0, 26, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
  mmCtx.closePath(); mmCtx.fill();
  mmCtx.restore();
}

/* ===================== 输入 ===================== */
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyC' && started && !dead && player.alive) { player.crouch = !player.crouch; e.preventDefault(); }
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit3') switchWeapon(2);
  if (e.code === 'Escape' && started && !dead) pause();
});
addEventListener('keyup', e => { keys[e.code] = false; });

addEventListener('mousemove', e => {
  if (!locked) return;
  const s = ads ? 0.0011 : 0.0021;
  player.yaw -= e.movementX * s;
  player.pitch -= e.movementY * s;
  player.pitch = THREE.MathUtils.clamp(player.pitch, -1.45, 1.45);
  mouseDX += e.movementX;
  mouseDY += e.movementY;
});

addEventListener('mousedown', e => {
  if (!locked) return;
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) { ads = true; }
});
addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) ads = false;
});
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => {
  if (!locked) return;
  switchWeapon((curIdx + (e.deltaY > 0 ? 1 : -1) + WEAPONS.length) % WEAPONS.length);
}, { passive: true });

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    $('panel').classList.add('none');
    $('crosshair').style.opacity = 1;
    started = true;
  } else if (started && !dead) {
    $('panel').classList.remove('none');
    $('start-btn').textContent = '继续战斗';
    $('crosshair').style.opacity = 0;
  }
});

function pause() {
  if (document.pointerLockElement) document.exitPointerLock();
}

$('start-btn').addEventListener('click', () => {
  initAudio();
  renderer.domElement.requestPointerLock();
});
$('retry-btn').addEventListener('click', () => location.reload());

/* ===================== 加载 ===================== */
const manager = new THREE.LoadingManager();
manager.onProgress = (url, loaded, total) => {
  const p = Math.round(loaded / total * 100);
  $('load-fill').style.width = p + '%';
  $('load-pct').textContent = p + '%';
};
manager.onLoad = () => { startGame(); };
manager.onError = (url) => { console.warn('load error', url); };

let coverPoints = [];
let sceneBuilt = false;
let assetsOK = true;

function loadAssets() {
  const gltfLoader = new THREE.GLTFLoader(manager);
  const rgbe = new THREE.RGBELoader(manager);

  // HDRI 环境光照
  rgbe.load('assets/studio_1k.hdr', tex => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    // 注意：RGBELoader 返回 half-float(Uint16) 数据，不能直接乘系数压暗，
    // 环境强度改为按材质 envMapIntensity 控制
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(tex);
    scene.environment = envRT.texture;
    // 棚拍 HDR 只用于金属反射，不做可见背景（否则天空是一片白墙）
    const sky = canvasTex(64, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#1b2a3a');
      g.addColorStop(0.55, '#33465a');
      g.addColorStop(1, '#6b7684');
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    }, 1, 1, true);
    scene.background = sky;
    scene.fog = new THREE.FogExp2(0x33465a, 0.009);
    pmrem.dispose();
  }, undefined, () => {
    assetsOK = false;
    showWarn('HDRI 环境光照加载失败，使用基础光照。');
  });

  // 士兵模型
  gltfLoader.load('assets/models/soldier.glb', gltf => {
    const root = gltf.scene;
    // 归一化到 1.8m 高
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3(); box.getSize(size);
    const s = 1.8 / Math.max(0.001, size.y);
    root.scale.setScalar(s);
    root.traverse(o => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(mm => {
          mm.envMapIntensity = 0.42;
          if (mm.color) mm.color.multiplyScalar(0.72);
          mm.needsUpdate = true;
        });
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    soldierProto = root;
    soldierClips = gltf.animations;
  }, undefined, () => {
    assetsOK = false;
    soldierProto = null;
    showWarn('角色模型加载失败（多为 file:// 跨域限制）。请用本地服务器或在线地址打开以获得完整画质。');
  });
}

function showWarn(msg) {
  const el = $('load-warn');
  el.style.display = 'block';
  el.textContent += (el.textContent ? '  ' : '') + msg;
}

/* ===================== 后处理 ===================== */
let composer = null, bloomPass = null;
function setupPost() {
  composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  bloomPass = new THREE.UnrealBloomPass(
    new THREE.Vector2(innerWidth, innerHeight), 0.38, 0.5, 1.15);
  composer.addPass(bloomPass);
}

/* ===================== 启动 ===================== */
function startGame() {
  if (sceneBuilt) return;   // 防止 manager.onLoad 与手动调用重入
  sceneBuilt = true;
  // 清理场景中原有敌人
  buildWeapons();
  coverPoints = buildLevel();
  spawnEnemies();
  setupPost();

  $('loading').classList.add('hide');
  setTimeout(() => $('loading').classList.add('none'), 620);
  updateAmmoHUD();
  animate();
}

function buildWeapons() {
  WEAPONS.forEach((w, i) => {
    const m = weaponBuilders[w.id]();
    m.add(buildHands(w.id));
    m.visible = i === 0;
    m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    weaponModels[w.id] = m;
    vmRoot.add(m);
  });
  vmRoot.scale.setScalar(0.56);
  vmRoot.position.copy(weaponModels.ar.userData.hipPos);
  camera.add(vmRoot);
}

function spawnEnemies() {
  const spots = [
    [-16, -10, 'rifle'], [15, -18, 'smg'], [-24, 4, 'rifle'], [21, 0, 'heavy'],
    [-8, -26, 'smg'], [12, 12, 'rifle'], [-14, 20, 'heavy'], [27, -8, 'smg'],
  ];
  spots.forEach(([x, z, t]) => enemies.push(new Enemy(x, z, t)));
}

const NO_POST = /[?&]nopost=1/.test(location.search);
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (locked && started && !dead && player.alive) {
    updatePlayer(dt);
    updateWeaponState(dt);
    enemies.forEach(e => e.update(dt));
  } else {
    enemies.forEach(e => { if (e.mixer) e.mixer.update(dt * 0.35); });
  }

  updateFX(dt);
  // 枪口火焰衰减
  if (muzzleSprite.material.opacity > 0) {
    muzzleSprite.material.opacity = Math.max(0, muzzleSprite.material.opacity - dt * 18);
  }
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 420);
  if (eFlash.material.opacity > 0) eFlash.material.opacity = Math.max(0, eFlash.material.opacity - dt * 20);
  eFlashLight.intensity = Math.max(0, eFlashLight.intensity - dt * 320);

  // 尘埃
  const dust = scene.userData.dust;
  if (dust) {
    const p = dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      let y = p.getY(i);
      y += dt * 0.18;
      if (y > 9) y = 0;
      p.setY(i, y);
    }
    p.needsUpdate = true;
  }

  drawMinimap();

  if (composer && !NO_POST) composer.render(dt);
  else renderer.render(scene, camera);
}

function updateWeaponState(dt) {
  const st = currentWeaponState(), w = WEAPONS[curIdx];
  st.cd -= dt;
  st.recoil = Math.max(0, st.recoil - dt * 4.2);

  if (st.reloading) {
    st.rt -= dt;
    const m = weaponModels[w.id];
    if (m) m.rotation.x = -0.5 * Math.sin(Math.min(1, (1 - st.rt / 1.8)) * Math.PI);
    if (st.rt <= 0) {
      const need = w.magSize - st.mag;
      const take = Math.min(need, st.reserve);
      st.mag += take; st.reserve -= take;
      st.reloading = false;
      if (m) m.rotation.x = 0;
      updateAmmoHUD();
    }
  }

  if (w.auto) { if (mouseDown) shoot(); }
  else { if (mouseDown && !prevMouseDown) shoot(); }
  prevMouseDown = mouseDown;
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
});

/* 启动加载 */
loadAssets();

// 调试挂载（便于自动化截图/性能排查，不影响玩法）
window.__SP = { THREE, scene, camera, renderer, enemies, weaponModels, vmRoot, startGame,
  get composer(){return composer;}, get bloom(){return bloomPass;}, sun, hemi, MAT,
  player, keys, updatePlayer, damagePlayer, colliders, collideXZ,
  get locked() { return locked; }, set locked(v) { locked = v; },
  get started() { return started; }, set started(v) { started = v; } };

})();
