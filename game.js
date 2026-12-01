/* =====================================================================
   STRIKE PROTOCOL  ·  Three.js FPS
   真实资产管线：glTF 骨骼动画角色 · HDRI 环境光照 · PBR · Bloom 后期
   ===================================================================== */
(function () {
'use strict';

const $ = id => document.getElementById(id);

/* ---------------- 配置 ---------------- */
let suppress = 0;              // 玩家被压制的程度 0..1
const _supV = new THREE.Vector3();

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
// 硬边 PCF 在箱体边缘是锯齿状的"剪纸感"，软边才像真实光照
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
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
  // 深色合金甲板：2×2 大板 + 板缝 + 铆钉 + 细斜纹
  ctx.fillStyle = '#171c22'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = i * 256, y = j * 256;
    ctx.fillStyle = (i + j) % 2 ? '#1e242b' : '#232a32';
    ctx.fillRect(x + 3, y + 3, 250, 250);
    ctx.strokeStyle = 'rgba(190,215,240,.045)'; ctx.lineWidth = 1;
    for (let k = 0; k < 14; k++) {
      ctx.beginPath(); ctx.moveTo(x + 10, y + 10 + k * 17); ctx.lineTo(x + 246, y + 10 + k * 17); ctx.stroke();
    }
    for (const [rx, ry] of [[16, 16], [240, 16], [16, 240], [240, 240]]) {
      ctx.fillStyle = '#39434d'; ctx.beginPath(); ctx.arc(x + rx, y + ry, 4, 0, 7); ctx.fill();
    }
  }
  ctx.strokeStyle = '#080b0e'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.moveTo(0, 256); ctx.lineTo(512, 256);
  ctx.strokeRect(0, 0, 512, 512); ctx.stroke();
  for (let i = 0; i < 7000; i++) {
    const g = Math.random() * 45;
    ctx.fillStyle = `rgba(${g},${g + 4},${g + 8},${Math.random() * 0.22})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}, 24, 24, true);

/* 甲板发光接缝（自发光贴图） */
const floorEmissive = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = '#0c5f74'; ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, s - 8, s - 8);
  ctx.beginPath(); ctx.moveTo(256, 4); ctx.lineTo(256, s - 4);
  ctx.moveTo(4, 256); ctx.lineTo(s - 4, 256); ctx.stroke();
  ctx.fillStyle = '#57e8ff';
  for (const [x, y] of [[4, 4], [s - 4, 4], [4, s - 4], [s - 4, s - 4]]) {
    ctx.fillRect(x - 9, y - 9, 18, 18);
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
  ctx.fillStyle = '#2a3540'; ctx.fillRect(0, 0, s, s);
  ctx.globalAlpha = 0.5; ctx.drawImage(metalHeight, 0, 0, s, s); ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(120,190,220,.07)'; ctx.lineWidth = 2;
  for (let y = 0; y < s; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
}, 3, 1, true);
const wallNormal = normalFromHeight(metalHeight, 3.0);
wallNormal.repeat.set(3, 1);

/* ===================== 材质库 ===================== */
const MAT = {
  floor: new THREE.MeshStandardMaterial({
    map: floorMap, normalMap: floorNormal, roughnessMap: floorRough,
    emissive: 0x2fd8ff, emissiveMap: floorEmissive, emissiveIntensity: 0.55,
    roughness: 0.62, metalness: 0.38, normalScale: new THREE.Vector2(0.5, 0.5),
  }),
  alloy: new THREE.MeshStandardMaterial({ color: 0x2c353f, roughness: 0.46, metalness: 0.78 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x1e252c, roughness: 0.80, metalness: 0.18 }),
  panelDark: new THREE.MeshStandardMaterial({ color: 0x141a20, roughness: 0.84, metalness: 0.16 }),
  alloyDark: new THREE.MeshStandardMaterial({ color: 0x171d24, roughness: 0.55, metalness: 0.65 }),
  alloyTrim: new THREE.MeshStandardMaterial({ color: 0x3f4d5a, roughness: 0.32, metalness: 0.9 }),
  holo: new THREE.MeshBasicMaterial({ color: 0x25d5ff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  concrete: new THREE.MeshStandardMaterial({ color: new THREE.Color(0x4a5054).convertSRGBToLinear(), roughness: 0.95, metalness: 0.02 }),
  wall: new THREE.MeshStandardMaterial({ map: wallMap, normalMap: wallNormal, roughness: 0.62, metalness: 0.55,
    emissive: 0x123a4a, emissiveMap: wallMap, emissiveIntensity: 0.5 }),
  rust: new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 0.78, metalness: 0.35 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.55, metalness: 0.7 }),
  // 枪械
  gunMetal: new THREE.MeshStandardMaterial({ color: 0x2b3035, roughness: 0.34, metalness: 0.95 }),
  gunSteel: new THREE.MeshStandardMaterial({ color: 0x6e767e, roughness: 0.22, metalness: 1.0 }),
  gunPoly: new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.72, metalness: 0.15 }),
  gunAccent: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.9 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x0a2a30, roughness: 0.08, metalness: 0.4,
    emissive: 0x1fd8ff, emissiveIntensity: 0.55, side: THREE.DoubleSide }),
  emissiveCyan: new THREE.MeshStandardMaterial({ color: 0x0a2028, emissive: 0x25d5ff, emissiveIntensity: 0.95, roughness: .4 }),
  emissiveWarm: new THREE.MeshStandardMaterial({ color: 0x2a2010, emissive: 0xffb14d, emissiveIntensity: 1.4, roughness: .4 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x25282a, roughness: 0.74, metalness: 0.12 }),
  // 新枪皮「VANGUARD / 先锋」：石墨黑陶瓷 + 冷光条 + 青色阳极件
  skinBody: new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.72, metalness: 0.22 }),
  skinPlate: new THREE.MeshStandardMaterial({ color: 0x232a31, roughness: 0.58, metalness: 0.38 }),
  skinTrim: new THREE.MeshStandardMaterial({ color: 0x0b3a44, roughness: 0.42, metalness: 0.85 }),
  skinGlow: new THREE.MeshStandardMaterial({ color: 0x06222a, emissive: 0x2fd8ff, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.2 }),
  skinGlowWarm: new THREE.MeshStandardMaterial({ color: 0x2a1406, emissive: 0xff7a2e, emissiveIntensity: 1.8, roughness: 0.3, metalness: 0.2 }),
  skinSteel: new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.42, metalness: 0.60 }),
  // 投掷物：哑光军绿壳 + 冷光带
  nadeShell: new THREE.MeshStandardMaterial({ color: 0x46543a, roughness: 0.78, metalness: 0.18 }),
  nadeShellRib: new THREE.MeshStandardMaterial({ color: 0x333f2a, roughness: 0.86, metalness: 0.14 }),
  nadeGlow: new THREE.MeshStandardMaterial({ color: 0x0a2a33, emissive: 0x2fd8ff, emissiveIntensity: 1.15, roughness: 0.3, metalness: 0.2 }),
  // 沙袋：粗帆布
  sandbag: new THREE.MeshStandardMaterial({ color: 0x5d5c46, roughness: 0.97, metalness: 0.02 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x22261f, roughness: 0.96, metalness: 0.02 }),
};

/* r128 无颜色管理：十六进制颜色按线性解读会整体偏白，统一转回线性空间 */
for (const k in MAT) {
  const m = MAT[k];
  if (!m) continue;
  if (m.color) m.color.convertSRGBToLinear();
  // 枪械保留较强反射（金属质感），场景构件大幅收敛 IBL，避免整场发白
  // 棚拍 HDR 计权很亮：场景构件只用它做极弱补光，枪械保留反射以出金属质感
  m.envMapIntensity = k.startsWith('gun') ? 0.35 : (k.startsWith('skin') ? 0.20 : (k === 'lens' ? 0.35 : 0.015));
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
  { id: 'ar', name: 'AR-7 突击步枪', slot: 'primary', magSize: 30, reserve: 120, fireRate: 0.105, auto: true,
    dmgBody: 24, dmgHead: 68, recoil: 0.9, spread: 0.006, adsFov: 52, sfx: 'rifle' },
  { id: 'smg', name: 'SMG-9 冲锋枪', slot: 'primary', magSize: 40, reserve: 160, fireRate: 0.068, auto: true,
    dmgBody: 16, dmgHead: 42, recoil: 0.55, spread: 0.013, adsFov: 58, sfx: 'smg' },
  { id: 'sr', name: 'SR-1 精确步枪', slot: 'primary', magSize: 5, reserve: 25, fireRate: 0.95, auto: false,
    dmgBody: 85, dmgHead: 220, recoil: 2.2, spread: 0.0, adsFov: 26, sfx: 'sniper' },
  /* 副武器：半自动手枪，15 发弹匣，出枪/换弹都快，主武器打空时的保命枪 */
  { id: 'pistol', name: 'P9 手枪', slot: 'secondary', magSize: 15, reserve: 75, fireRate: 0.155, auto: false,
    dmgBody: 21, dmgHead: 58, recoil: 0.8, spread: 0.010, adsFov: 60, sfx: 'pistol' },
];

/* 槽位：0 主武器 / 1 副武器 / 2 投掷武器 */
const SLOT_NAMES = ['主武器', '副武器', '投掷武器'];
const PRIMARY_IDX = [0, 1, 2];       // 主武器可轮的三个型号
const SECONDARY_IDX = 3;             // 副武器索引

/* 投掷物：M67 破片手雷 */
const NADE = {
  name: 'M67 破片手雷', count: 4, max: 4,
  fuse: 2.05,          // 出手后引信时长（秒）
  radius: 8.5,         // 杀伤半径
  dmgMax: 145,         // 圆心伤害
  selfRadius: 6.0,     // 自伤半径
  speed: 21.0,         // 出手初速
  up: 3.4,             // 抛射仰角分量
};

function railTeeth(group, y, zStart, zEnd, count) {
  const step = (zEnd - zStart) / count;
  for (let i = 0; i < count; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.006, step * 0.62), MAT.skinBody);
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
  const lg = new THREE.Group();   // 左手（换弹时整体位移去抓弹匣/拉机柄）
  const rg = new THREE.Group();   // 右手（扣扳机，基本不动）
  g.add(lg); g.add(rg);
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
    grp.add(limbBetween(hand.clone().addScaledVector(dn, 0.028), elbow, 0.030, 0.040, MAT.sleeve));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.026, 16), MAT.dark);
    band.position.copy(hand).addScaledVector(dn, 0.048);
    band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dn);
    grp.add(band);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.040, 12, 10), MAT.dark);
    pad.position.copy(elbow); pad.scale.set(1, 0.82, 1.12);
    grp.add(pad);
    return grp;
  };
  /* 四指 + 拇指：包住枪身 */
  const fingers = (base, side, step, parent) => {
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.036, 0.019), MAT.glove);
      f.position.copy(base).addScaledVector(side, (i - 1.5) * step);
      f.rotation.x = 0.55;
      (parent || g).add(f);
    }
    const th = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.017), MAT.glove);
    th.position.copy(base).addScaledVector(side, 2.1 * step).add(V(0, 0.026, -0.014));
    th.rotation.set(-0.5, 0, 0.4);
    (parent || g).add(th);
  };

  let rh, lh, re, le;
  if (weaponId === 'pistol') {
    // 双手握持：右手在握把，左手包到右手前下方（Weaver 站姿），肘部内收
    rh = V(0.002, -0.112, 0.056); lh = V(-0.034, -0.142, -0.004);
    re = V(0.145, -0.360, 0.375); le = V(-0.175, -0.322, 0.135);
  } else if (weaponId === 'sr') {
    rh = V(0.002, -0.150, 0.080); lh = V(-0.004, -0.070, -0.330);
    re = V(0.150, -0.390, 0.400); le = V(-0.200, -0.330, 0.020);
  } else if (weaponId === 'smg') {
    rh = V(0.002, -0.140, 0.050); lh = V(-0.002, -0.040, -0.210);
    re = V(0.145, -0.375, 0.390); le = V(-0.195, -0.315, 0.090);
  } else {
    rh = V(0.002, -0.145, 0.078); lh = V(-0.002, -0.028, -0.360);
    re = V(0.148, -0.385, 0.400); le = V(-0.205, -0.325, 0.000);
  }

  rg.add(mkHand(rh.clone().add(V(0.004, 0.004, 0.004)), 0.30, 0.05));
  lg.add(mkHand(lh.clone().add(V(-0.004, 0.004, -0.004)), -0.05, -0.05));
  fingers(rh.clone().add(V(0.013, -0.030, 0.004)), V(0, 0, 1), 0.016, rg);
  fingers(lh.clone().add(V(-0.013, -0.032, 0.000)), V(0, 0, 1), 0.016, lg);
  rg.add(arm(rh, re));
  lg.add(arm(lh, le));
  g.userData.leftArm = lg;
  g.userData.rightArm = rg;
  return g;
}

/* 枪皮装饰：机匣两侧冷光条 + 枪口发光环 + 弹匣底板灯，统一在三种枪上调用 */
function skinAccents(g, opt) {
  const o = opt || {};
  const zc = o.zc !== void 0 ? o.zc : -0.10;
  const len = o.len || 0.22;
  const yTop = o.yTop !== void 0 ? o.yTop : 0.030;
  const sx0 = o.sideX !== void 0 ? o.sideX : 0.032;
  // 两侧超薄冷光条
  for (const sx of [-1, 1]) {
    g.add(part(0.004, 0.010, len, 0.001, MAT.skinGlow, sx * sx0, yTop, zc));
    // 侧面能量带
    g.add(part(0.003, 0.020, 0.075, 0.001, MAT.skinGlow, sx * (sx0 - 0.0005), yTop - 0.030, zc + 0.03));
    g.add(part(0.0025, 0.030, 0.022, 0.001, MAT.skinGlowWarm, sx * (sx0 - 0.0005), yTop - 0.008, zc - 0.085));
  }
  // 机匣顶部阳极压片
  if (!o.noTop) g.add(part(0.030, 0.006, len * 0.7, 0.002, MAT.skinTrim, 0, yTop + 0.016, zc + 0.02));
  // 弹匣底板指示灯（挂在弹匣组下方，跟着弹匣一起动）
  if (g.userData.mag) {
    const plate = part(o.magW || 0.05, 0.008, 0.062, 0.002, MAT.skinGlowWarm, 0, o.magBottomY || -0.30, -0.04);
    g.userData.mag.add(plate);
    plate.position.sub(g.userData.mag.position);
  }
  // 枪口光环
  if (o.muzzle) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.004, 8, 20), MAT.skinGlow);
    ring.position.copy(o.muzzle);
    ring.position.z += 0.02;
    g.add(ring);
  }
  return g;
}

function buildAR() {
  const g = new THREE.Group();
  // 上机匣
  g.add(part(0.062, 0.082, 0.30, 0.008, MAT.skinBody, 0, 0, -0.10));
  // 下机匣
  g.add(part(0.058, 0.062, 0.24, 0.008, MAT.skinPlate, 0, -0.062, -0.06));
  // 护木
  g.add(part(0.055, 0.062, 0.30, 0.008, MAT.skinBody, 0, 0.004, -0.40));
  // 护木散热孔
  for (let i = 0; i < 5; i++) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.012, 0.022), MAT.dark);
    h.position.set(0, 0.004, -0.30 - i * 0.052);
    g.add(h);
  }
  // 枪管
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.26, 20), MAT.skinSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.012, -0.66); barrel.castShadow = true;
  g.add(barrel);
  // 消焰器
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.018, 0.075, 16), MAT.skinSteel);
  brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.012, -0.80);
  g.add(brake);
  // 弹匣（微弯，用两段）；独立成组，换弹时要能掉出去
  const magG = new THREE.Group();
  magG.position.set(0, -0.15, -0.055);
  const m1 = part(0.045, 0.13, 0.075, 0.006, MAT.skinBody, 0, 0, 0);
  m1.rotation.x = -0.11; magG.add(m1);
  const m2 = part(0.042, 0.10, 0.070, 0.006, MAT.skinBody, 0, -0.095, 0.020);
  m2.rotation.x = -0.22; magG.add(m2);
  g.add(magG);
  g.userData.mag = magG;
  // 拉机柄（换弹末尾拉动上膛）
  const boltH = part(0.020, 0.016, 0.042, 0.003, MAT.skinPlate, 0.038, 0.014, -0.005);
  g.add(boltH); g.userData.bolt = boltH;
  // 握把
  const grip = part(0.042, 0.135, 0.062, 0.008, MAT.gunPoly, 0, -0.145, 0.075);
  grip.rotation.x = 0.32; g.add(grip);
  // 枪托
  g.add(part(0.048, 0.070, 0.18, 0.008, MAT.skinBody, 0, -0.018, 0.18));
  g.add(part(0.054, 0.098, 0.042, 0.008, MAT.skinBody, 0, -0.028, 0.265));
  // 顶部导轨（深色，避免塑料感）
  railTeeth(g, 0.046, -0.28, 0.02, 11);
  // 顶部冷光内嵌条（第一人称主要看得到的面）
  g.add(part(0.009, 0.004, 0.26, 0.001, MAT.skinGlow, -0.017, 0.045, -0.10));
  g.add(part(0.009, 0.004, 0.24, 0.001, MAT.skinGlow, -0.017, 0.037, -0.40));
  for (let i = 0; i < 4; i++) {
    g.add(part(0.030, 0.003, 0.012, 0.0008, MAT.skinGlowWarm, 0, 0.036, -0.33 - i * 0.045));
  }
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

  skinAccents(g, { zc: -0.10, len: 0.24, yTop: 0.041, muzzle: new THREE.Vector3(0, 0.012, -0.80), magBottomY: -0.30, magW: 0.05 });
  g.userData.muzzle = new THREE.Vector3(0, 0.012, -0.84);
  g.userData.hipPos = new THREE.Vector3(0.265, -0.255, -0.55);
  g.userData.adsPos = new THREE.Vector3(0, -0.039, -0.42);
  return g;
}

function buildSMG() {
  const g = new THREE.Group();
  g.add(part(0.058, 0.072, 0.24, 0.008, MAT.skinBody, 0, 0, -0.06));
  g.add(part(0.054, 0.056, 0.16, 0.008, MAT.skinPlate, 0, 0.004, -0.26));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 16), MAT.gunSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.014, -0.38); g.add(barrel);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.05, 14), MAT.gunSteel);
  brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.014, -0.45); g.add(brake);
  // 直弹匣（独立组）
  const magG = new THREE.Group();
  magG.position.set(0, -0.15, -0.10);
  const mag = part(0.040, 0.19, 0.058, 0.006, MAT.skinBody, 0, 0, 0);
  mag.rotation.x = -0.05; magG.add(mag);
  g.add(magG); g.userData.mag = magG;
  const boltH = part(0.018, 0.014, 0.036, 0.003, MAT.skinPlate, 0.034, 0.016, 0.02);
  g.add(boltH); g.userData.bolt = boltH;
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
  skinAccents(g, { zc: -0.06, len: 0.20, yTop: 0.036, muzzle: new THREE.Vector3(0, 0.014, -0.45), magBottomY: -0.25, magW: 0.045 });
  g.userData.muzzle = new THREE.Vector3(0, 0.014, -0.49);
  g.userData.hipPos = new THREE.Vector3(0.275, -0.265, -0.52);
  g.userData.adsPos = new THREE.Vector3(0, -0.034, -0.40);
  return g;
}

function buildSR() {
  const g = new THREE.Group();
  g.add(part(0.058, 0.080, 0.34, 0.008, MAT.skinBody, 0, 0, -0.12));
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
  // 弹匣（独立组）
  const magG = new THREE.Group();
  magG.position.set(0, -0.135, -0.075);
  const mag = part(0.042, 0.10, 0.070, 0.006, MAT.skinBody, 0, 0, 0);
  magG.add(mag); g.add(magG); g.userData.mag = magG;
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

  skinAccents(g, { zc: -0.14, len: 0.26, yTop: 0.040, muzzle: new THREE.Vector3(0, 0.010, -0.95), magBottomY: -0.20, magW: 0.045 });
  g.userData.muzzle = new THREE.Vector3(0, 0.010, -1.00);
  g.userData.hipPos = new THREE.Vector3(0.285, -0.275, -0.60);
  g.userData.adsPos = new THREE.Vector3(0, -0.048, -0.46);
  return g;
}

/* 副武器 P9：紧凑手枪。套筒独立成组，射击时后坐抽动，换弹时左手拉套筒上膛 */
function buildPistol() {
  const g = new THREE.Group();

  // 套筒（含内部枪管），整体可后退
  const slide = new THREE.Group();
  slide.add(part(0.048, 0.050, 0.212, 0.006, MAT.skinBody, 0, 0.010, -0.058));
  slide.add(part(0.038, 0.012, 0.150, 0.004, MAT.skinPlate, 0, 0.032, -0.066));
  // 套筒尾部防滑齿
  for (let i = 0; i < 5; i++) {
    slide.add(part(0.050, 0.026, 0.005, 0.001, MAT.skinSteel, 0, 0.012, 0.012 + i * 0.0155));
  }
  // 准星（前）/ 照门（后）
  slide.add(part(0.007, 0.013, 0.009, 0.001, MAT.skinSteel, 0, 0.042, -0.152));
  slide.add(part(0.024, 0.011, 0.008, 0.001, MAT.skinSteel, 0, 0.042, 0.040));
  // 抛壳口
  slide.add(part(0.013, 0.017, 0.050, 0.002, MAT.dark, 0.026, 0.016, -0.028));
  // VANGUARD 冷光条（套筒两侧）
  for (const sx of [-1, 1]) {
    slide.add(part(0.003, 0.008, 0.105, 0.001, MAT.skinGlow, sx * 0.0248, 0.001, -0.075));
    slide.add(part(0.0025, 0.014, 0.020, 0.001, MAT.skinGlowWarm, sx * 0.0248, 0.020, 0.030));
  }
  g.add(slide);
  g.userData.slide = slide;
  g.userData.bolt = slide;

  // 枪管口
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.070, 18), MAT.skinSteel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.010, -0.188); g.add(barrel);
  // 套筒前端的收窄段，避免整体像一块方砖
  g.add(part(0.040, 0.040, 0.024, 0.006, MAT.skinBody, 0, 0.012, -0.160));

  // 机匣 / 框架
  g.add(part(0.044, 0.042, 0.180, 0.006, MAT.skinPlate, 0, -0.030, -0.042));
  g.add(part(0.050, 0.014, 0.070, 0.004, MAT.skinBody, 0, -0.036, -0.120)); // 防尘盖前段
  // 扳机护圈 + 扳机
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0042, 6, 16), MAT.gunMetal);
  guard.rotation.y = Math.PI / 2; guard.position.set(0, -0.072, -0.008); g.add(guard);
  g.add(part(0.008, 0.024, 0.010, 0.002, MAT.skinSteel, 0, -0.070, -0.014));
  // 握把（比标准弹匣更长，下端露出握拳外，换弹时才看得见弹匣底板）
  const grip = part(0.042, 0.166, 0.066, 0.010, MAT.gunPoly, 0, -0.116, 0.074);
  grip.rotation.x = 0.26; g.add(grip);
  // 握把防滑纹（两侧）
  for (let i = 0; i < 4; i++) {
    const rx = part(0.044, 0.007, 0.050, 0.002, MAT.skinPlate, 0, -0.062 - i * 0.028, 0.070 + i * 0.0074);
    rx.rotation.x = 0.26; g.add(rx);
  }
  // 套筒滑轨（左右两条极薄的亮面）
  for (const sx of [-1, 1]) {
    g.add(part(0.002, 0.006, 0.150, 0.001, MAT.skinTrim, sx * 0.0232, -0.006, -0.055));
  }

  // 枪皮通用装饰（此枪没有导轨，只取侧面光条与枪口光环）
  skinAccents(g, { zc: -0.060, len: 0.150, yTop: 0.036, sideX: 0.0246, noTop: true,
    muzzle: new THREE.Vector3(0, 0.010, -0.210) });

  // 弹匣（独立组：换弹时抽出、掉地、再推入）
  const magG = new THREE.Group();
  magG.position.set(0, -0.152, 0.080);
  const mag = part(0.036, 0.150, 0.054, 0.006, MAT.skinBody, 0, 0, 0);
  mag.rotation.x = 0.26; magG.add(mag);
  const base = part(0.046, 0.012, 0.064, 0.002, MAT.skinPlate, 0, -0.078, 0);
  base.rotation.x = 0.26; magG.add(base);
  // 弹匣底板指示灯
  magG.add(part(0.020, 0.006, 0.026, 0.001, MAT.skinGlowWarm, 0, -0.084, 0.002));
  g.add(magG);
  g.userData.mag = magG;

  g.userData.muzzle = new THREE.Vector3(0, 0.010, -0.222);
  g.userData.hipPos = new THREE.Vector3(0.266, -0.252, -0.532);
  g.userData.adsPos = new THREE.Vector3(0, -0.024, -0.445);
  return g;
}

const weaponBuilders = { ar: buildAR, smg: buildSMG, sr: buildSR, pistol: buildPistol };

/* ===================== 投掷物：手持模型 + 抛出 + 飞行 + 爆炸 ===================== */
/* 手持：右手握雷，含前臂；挥臂动画由 gnadeHand 组的旋转/位移驱动 */
function buildGrenadeVM() {
  const g = new THREE.Group();
  const handG = new THREE.Group();
  g.add(handG);

  const nade = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.046, 18, 14), MAT.nadeShell);
  shell.scale.set(1, 1.15, 1);
  nade.add(shell);
  // 纵向压印槽（让雷体不是一颗光球）
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.052, 0.013), MAT.nadeShellRib);
    rib.position.set(Math.cos(a) * 0.038, -0.006, Math.sin(a) * 0.038);
    rib.rotation.y = -a;
    nade.add(rib);
  }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0048, 8, 20), MAT.skinPlate);
  band.rotation.x = Math.PI / 2; band.position.y = 0.002; nade.add(band);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.025, 0.032, 14), MAT.skinPlate);
  top.position.y = 0.058; nade.add(top);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.018, 12), MAT.skinSteel);
  cap.position.y = 0.078; nade.add(cap);
  // 保险握片
  const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.092, 0.019), MAT.skinSteel);
  spoon.position.set(0.037, 0.022, 0.008); spoon.rotation.z = 0.09; nade.add(spoon);
  // 拉环
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0032, 6, 16), MAT.skinSteel);
  ring.position.set(-0.031, 0.068, 0.004); ring.rotation.y = 0.55; nade.add(ring);
  // 冷光腰环 + 状态灯
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.0425, 0.0038, 6, 22), MAT.nadeGlow);
  glow.rotation.x = Math.PI / 2; glow.position.y = -0.022; nade.add(glow);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 6), MAT.skinGlowWarm);
  led.position.set(0, 0.030, -0.031); nade.add(led);
  nade.position.set(0, 0.072, -0.036);
  nade.rotation.set(0.18, 0.45, 0.12);
  nade.scale.setScalar(1.12);
  handG.add(nade);
  g.userData.nade = nade;
  g.userData.led = led;

  // 右手包住雷体下缘
  const hand = new THREE.Mesh(roundedBoxGeo(0.054, 0.094, 0.070, 0.015), MAT.glove);
  hand.position.set(0.004, -0.004, 0.010); hand.rotation.set(0.26, 0.05, 0);
  handG.add(hand);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.038, 0.019), MAT.glove);
    f.position.set(0.019, 0.026, 0.006 + (i - 1.5) * 0.016);
    f.rotation.set(0.35, 0, 0.30);
    handG.add(f);
  }
  const th = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.034, 0.017), MAT.glove);
  th.position.set(-0.018, 0.014, -0.028); th.rotation.set(-0.35, 0, -0.5);
  handG.add(th);

  // 前臂 + 护腕
  const wrist = new THREE.Vector3(0.004, 0.004, 0.008);
  const elbow = new THREE.Vector3(0.150, -0.360, 0.400);
  const dv = elbow.clone().sub(wrist), dn = dv.clone().normalize();
  handG.add(limbBetween(wrist.clone().addScaledVector(dn, 0.030), elbow, 0.030, 0.040, MAT.sleeve));
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.026, 16), MAT.dark);
  cuff.position.copy(wrist).addScaledVector(dn, 0.050);
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dn);
  handG.add(cuff);

  g.userData.handG = handG;
  handG.scale.setScalar(1.18);
  g.userData.hipPos = new THREE.Vector3(0.285, -0.250, -0.430);
  g.userData.adsPos = new THREE.Vector3(0.285, -0.250, -0.430);
  g.visible = false;
  return g;
}

const liveNades = [];   // 飞行中的手雷
const nadeFX = [];      // 爆炸特效

/* 世界坐标下的手雷弹体（简化版，飞行中可见） */
function buildNadeMesh() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), MAT.nadeShell);
  shell.scale.set(1, 1.15, 1); shell.castShadow = true;
  g.add(shell);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.053, 0.005, 8, 18), MAT.skinPlate);
  band.rotation.x = Math.PI / 2; g.add(band);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.020, 12), MAT.skinSteel);
  cap.position.y = 0.062; g.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.004, 6, 18), MAT.nadeGlow);
  ring.rotation.x = Math.PI / 2; ring.position.y = -0.024; g.add(ring);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x2a1406, emissive: 0xff5a1e, emissiveIntensity: 3.0, roughness: 0.3 }));
  led.position.set(0, 0.050, -0.048); g.add(led);
  g.userData.led = led;
  return g;
}

function throwGrenade() {
  if (throwing || NADE.count <= 0 || !player.alive || dead) return;
  throwing = true; throwT = 0; nadeReleased = false;
  NADE.count--;
  sfxTone(150, 0.10, 0.05, 'sine');
  updateAmmoHUD(); updateLoadoutHUD();
}

/* 挥臂到出手点：生成世界弹体并给初速 */
function releaseNade() {
  if (nadeReleased) return;
  nadeReleased = true;
  const n = nadeVM && nadeVM.userData.nade;
  const wp = new THREE.Vector3();
  if (n) n.getWorldPosition(wp); else wp.copy(camera.position);
  if (n) n.visible = false;

  const mesh = buildNadeMesh();
  mesh.position.copy(wp);
  scene.add(mesh);

  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const vel = dir.multiplyScalar(NADE.speed);
  vel.y += NADE.up;
  // 玩家自身移动惯性
  liveNades.push({
    mesh, vel, fuse: NADE.fuse,
    spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
  });
  sfxTone(520, 0.06, 0.05, 'triangle');
}

function updateThrow(dt) {
  if (!throwing) return;
  throwT += dt;
  if (!nadeReleased && throwT >= 0.26) releaseNade();
  if (throwT > 0.95) {
    throwing = false; throwT = 0;
    // 手里还有雷就重新握好
    if (nadeVM) {
      nadeVM.userData.nade.visible = NADE.count > 0;
      nadeVM.userData.handG.rotation.set(0, 0, 0);
      nadeVM.userData.handG.position.set(0, 0, 0);
    }
  }
}

function updateNades(dt) {
  const B = CFG.world - 0.7;
  for (let i = liveNades.length - 1; i >= 0; i--) {
    const n = liveNades[i], p = n.mesh.position;
    n.vel.y -= CFG.gravity * dt;
    p.addScaledVector(n.vel, dt);

    // 地面弹跳
    if (p.y < 0.07) {
      p.y = 0.07;
      n.vel.y = Math.abs(n.vel.y) * 0.34;
      n.vel.x *= 0.66; n.vel.z *= 0.66;
      if (Math.abs(n.vel.y) < 0.6) n.vel.y = 0;
    }
    // 场地边界
    if (p.x > B) { p.x = B; n.vel.x = -Math.abs(n.vel.x) * 0.45; }
    if (p.x < -B) { p.x = -B; n.vel.x = Math.abs(n.vel.x) * 0.45; }
    if (p.z > B) { p.z = B; n.vel.z = -Math.abs(n.vel.z) * 0.45; }
    if (p.z < -B) { p.z = -B; n.vel.z = Math.abs(n.vel.z) * 0.45; }
    // 掩体：圆-盒推出 + 反弹（只有没飞过箱顶时才挡）
    for (const c of colliders) {
      if (p.y > c.h + 0.05) continue;
      if (p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ) {
        const dxl = p.x - c.minX, dxr = c.maxX - p.x, dzl = p.z - c.minZ, dzr = c.maxZ - p.z;
        const mn = Math.min(dxl, dxr, dzl, dzr);
        if (mn === dxl) { p.x = c.minX - 0.03; n.vel.x = -Math.abs(n.vel.x) * 0.42; }
        else if (mn === dxr) { p.x = c.maxX + 0.03; n.vel.x = Math.abs(n.vel.x) * 0.42; }
        else if (mn === dzl) { p.z = c.minZ - 0.03; n.vel.z = -Math.abs(n.vel.z) * 0.42; }
        else { p.z = c.maxZ + 0.03; n.vel.z = Math.abs(n.vel.z) * 0.42; }
      }
    }
    // 翻滚
    n.mesh.rotation.x += n.spin.x * dt;
    n.mesh.rotation.y += n.spin.y * dt;
    n.mesh.rotation.z += n.spin.z * dt;

    // 引信倒数：灯越闪越快
    n.fuse -= dt;
    const k = 1 - Math.max(0, n.fuse) / NADE.fuse;
    const hz = 5 + k * 22;
    n.mesh.userData.led.material.emissiveIntensity = (Math.sin(n.fuse * hz * Math.PI * 2) > 0) ? 4.5 : 0.15;

    if (n.fuse <= 0) {
      explodeNade(p.clone());
      scene.remove(n.mesh);
      n.mesh.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
      liveNades.splice(i, 1);
    }
  }
}

const boomLight = new THREE.PointLight(0xffa860, 0, 30, 2);
scene.add(boomLight);
let boomLightT = 0;

function explodeNade(pos) {
  const center = pos.clone(); center.y = Math.max(0.35, pos.y);

  // ---- 伤害：距离衰减 + 视线遮挡（躲在掩体后不掉血）----
  let hitCount = 0;
  for (const e of enemies) {
    if (!e.alive) continue;
    const ep = e.pos.clone(); ep.y += 0.95;
    const d = ep.distanceTo(center);
    if (d > NADE.radius) continue;
    const dirV = ep.clone().sub(center).normalize();
    const from = center.clone().addScaledVector(dirV, 0.35);
    if (!hasLOS(from, ep)) continue;
    const fall = 1 - d / NADE.radius;
    e.takeDamage(NADE.dmgMax * Math.pow(fall, 1.15), 'body');
    // 冲击波击退（enemy.update 会把 group 位置同步到 pos）
    e.pos.addScaledVector(dirV, fall * 0.85);
    hitCount++;
  }

  // ---- 自伤 ----
  const selfD = new THREE.Vector3(player.pos.x, 0.9, player.pos.z).distanceTo(center);
  if (selfD < NADE.selfRadius) {
    damagePlayer(Math.max(4, Math.round(52 * Math.pow(1 - selfD / NADE.selfRadius, 1.2))));
  }

  // ---- 震屏 ----
  shakeAmt = Math.min(1.5, 0.5 + 0.75 * Math.max(0, 1 - selfD / 26));
  shakeT = 0.6;

  // ---- 音效 ----
  sfxBoom();

  // ---- 视觉：核心闪光 + 火球 + 地面冲击波 + 碎片 ----
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd79a, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), coreMat);
  core.position.copy(center); scene.add(core);

  const ballMat = new THREE.MeshBasicMaterial({ color: 0xff7a2e, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.60, 16, 12), ballMat);
  ball.position.copy(center); scene.add(ball);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.95, 40), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.set(center.x, 0.08, center.z); scene.add(ring);

  const sparks = [];
  const sparkGeo = new THREE.SphereGeometry(0.03, 5, 4);
  for (let i = 0; i < 22; i++) {
    const s = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.copy(center);
    s.userData.v = new THREE.Vector3(
      (Math.random() - 0.5) * 16, Math.random() * 11 + 2, (Math.random() - 0.5) * 16);
    scene.add(s); sparks.push(s);
  }

  boomLight.position.copy(center); boomLight.intensity = 34; boomLightT = 0.42;

  nadeFX.push({ core, coreMat, ball, ballMat, ring, ringMat, sparks, life: 1.0, hitCount });
}

function updateNadeFX(dt) {
  if (boomLightT > 0) {
    boomLightT -= dt;
    boomLight.intensity = Math.max(0, boomLight.intensity - dt * 130);
  }
  for (let i = nadeFX.length - 1; i >= 0; i--) {
    const f = nadeFX[i];
    f.life -= dt;
    const t = 1 - Math.max(0, f.life);
    const k = Math.min(1, t * 3.2);
    f.core.scale.setScalar(1 + k * 2.6);
    f.coreMat.opacity = Math.max(0, 0.88 - t * 3.4);
    f.ball.scale.setScalar(1 + k * 3.4);
    f.ballMat.opacity = Math.max(0, 0.72 - t * 2.0);
    const rs = 1 + k * NADE.radius * 0.95;
    f.ring.scale.setScalar(rs);
    f.ringMat.opacity = Math.max(0, 0.7 - t * 1.4);
    for (const s of f.sparks) {
      s.userData.v.y -= 16 * dt;
      s.position.addScaledVector(s.userData.v, dt);
      if (s.position.y < 0.05) { s.position.y = 0.05; s.userData.v.set(0, 0, 0); }
      s.material.opacity = Math.max(0, 1 - t * 1.6);
    }
    if (f.life <= 0) {
      scene.remove(f.core); scene.remove(f.ball); scene.remove(f.ring);
      f.core.geometry.dispose(); f.ball.geometry.dispose(); f.ring.geometry.dispose();
      f.coreMat.dispose(); f.ballMat.dispose(); f.ringMat.dispose();
      for (const s of f.sparks) { scene.remove(s); s.material.dispose(); }
      nadeFX.splice(i, 1);
    }
  }
}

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

/* ===================== 集装箱码头（写实战场） ===================== */
/* 码头的真实感来自三样东西：材质的物理正确（锈、沥青、镀锌钢）、
   尺度的参照物（集装箱编号、地锁、缆桩、轮胎印）、以及大气（雾、湿地面反光）。 */

const CONT_L = 6.06, CONT_H = 2.59, CONT_D = 2.44;

function cHex(h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; }
function cSS(v) { return `rgb(${(v[0] * 255) | 0},${(v[1] * 255) | 0},${(v[2] * 255) | 0})`; }

/* 一只集装箱的漫反射贴图：底漆 + 竖向瓦楞明暗 + 锈迹 + 编号 + 磕碰 */
function makeContainerTex(baseHex, code, seed) {
  const W = 1024, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  let s = seed || 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const c0 = cHex(baseHex);
  const base = [c0[0] * 0.50 + 0.128, c0[1] * 0.50 + 0.126, c0[2] * 0.50 + 0.122];

  ctx.fillStyle = cSS(base); ctx.fillRect(0, 0, W, H);

  // 竖向瓦楞：码头集装箱最标志性的视觉特征，必须在贴图里带明暗
  const pitch = 26;
  for (let x = 0; x < W; x += pitch) {
    const g = ctx.createLinearGradient(x, 0, x + pitch, 0);
    g.addColorStop(0.00, 'rgba(0,0,0,.24)');
    g.addColorStop(0.14, 'rgba(0,0,0,.05)');
    g.addColorStop(0.34, 'rgba(255,255,255,.055)');
    g.addColorStop(0.52, 'rgba(255,255,255,.075)');
    g.addColorStop(0.74, 'rgba(0,0,0,.06)');
    g.addColorStop(1.00, 'rgba(0,0,0,.26)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, pitch, H);
  }

  // 顶部/底部横梁与中部加强框
  ctx.fillStyle = 'rgba(0,0,0,.34)';
  ctx.fillRect(0, 0, W, 26); ctx.fillRect(0, H - 22, W, 22);
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  ctx.fillRect(0, 26, W, 3); ctx.fillRect(0, H - 25, W, 3);

  // 锈蚀：从接缝和底部往上爬，码头箱子没有不生锈的
  const rustBand = (x0, y0, w0, h0, n, strong) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * w0, y = y0 + rnd() * h0;
      const r = 6 + rnd() * 46;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = (strong ? 0.42 : 0.20) * (0.4 + rnd() * 0.6);
      g.addColorStop(0, `rgba(96,52,26,${a})`);
      g.addColorStop(0.55, `rgba(122,68,32,${a * 0.55})`);
      g.addColorStop(1, 'rgba(120,66,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  };
  rustBand(0, H - 150, W, 150, 90, true);      // 底部积锈
  rustBand(0, 0, W, 80, 30, false);            // 顶沿
  rustBand(0, 0, W, H, 26, false);             // 零散

  // 锈水垂流
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y0 = rnd() * H * 0.7, len = 40 + rnd() * 150;
    const g = ctx.createLinearGradient(x, y0, x, y0 + len);
    g.addColorStop(0, 'rgba(104,58,28,.30)');
    g.addColorStop(1, 'rgba(104,58,28,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y0, 2 + rnd() * 4, len);
  }

  // 编号：iso 6346 那种，白色粗体，是"这东西是真的"最直接的证据
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = '#e8e6e0';
  ctx.font = 'bold 62px "Courier New", monospace';
  ctx.fillText(code, 58, 130);
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillText('22G1', 58, 176);
  // 角标
  ctx.strokeStyle = 'rgba(232,230,224,.55)'; ctx.lineWidth = 5;
  ctx.strokeRect(560, 76, 120, 74);
  ctx.fillStyle = 'rgba(232,230,224,.62)';
  ctx.font = 'bold 52px "Courier New", monospace';
  ctx.fillText('45', 588, 130);
  ctx.restore();

  // 油泥与水渍：码头箱子常年被吊机液压油、雨水和盐雾泡着
  for (let i = 0; i < 34; i++) {
    const x = rnd() * W, y = H * 0.45 + rnd() * H * 0.55, r = 20 + rnd() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(18,17,15,${0.16 + rnd() * 0.16})`);
    g.addColorStop(1, 'rgba(18,17,15,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  // 磕碰与掉漆
  for (let i = 0; i < 240; i++) {
    const x = rnd() * W, y = rnd() * H, w = 3 + rnd() * 16, h = 2 + rnd() * 7;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(46,44,40,.30)' : 'rgba(196,190,178,.14)';
    ctx.fillRect(x, y, w, h);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.encoding = THREE.sRGBEncoding;
  return t;
}

/* 瓦楞法线 + 粗糙度：一张高度图同时产法线，锈区粗糙度拉满 */
function makeContainerNormal() {
  const W = 1024, H = 512;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H;
  const ctx = hc.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H);
  const pitch = 26;
  for (let x = 0; x < W; x += pitch) {
    const g = ctx.createLinearGradient(x, 0, x + pitch, 0);
    g.addColorStop(0.0, '#4a4a4a');
    g.addColorStop(0.5, '#b4b4b4');
    g.addColorStop(1.0, '#4a4a4a');
    ctx.fillStyle = g; ctx.fillRect(x, 0, pitch, H);
  }
  for (let i = 0; i < 900; i++) {
    const g = 90 + Math.random() * 120;
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.25})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
  const t = normalFromHeight(hc, 1.6);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  return t;
}

/* 门端贴图：真实集装箱门面 = 4 根锁杆 + 中缝 + 铰链，这是辨认度最高的部位 */
function makeContainerDoorTex(baseHex, code, seed) {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  let s = seed || 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const c0 = cHex(baseHex);
  const base = [c0[0] * 0.50 + 0.122, c0[1] * 0.50 + 0.120, c0[2] * 0.50 + 0.116];
  ctx.fillStyle = cSS(base); ctx.fillRect(0, 0, W, H);

  // 门板压筋（门面比侧板平，只有几道横向加强）
  for (const y of [104, 246, 388]) {
    ctx.fillStyle = 'rgba(0,0,0,.17)'; ctx.fillRect(0, y, W, 10);
    ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fillRect(0, y - 5, W, 5);
  }
  // 中缝
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(W / 2 - 3, 10, 6, H - 20);

  // 4 根竖向锁杆：圆柱高光靠渐变模拟，比纯色条立得多
  const rods = [72, 170, 342, 440];
  for (const x of rods) {
    const g = ctx.createLinearGradient(x - 10, 0, x + 10, 0);
    g.addColorStop(0.00, 'rgba(0,0,0,.62)');
    g.addColorStop(0.20, 'rgba(255,255,255,.26)');
    g.addColorStop(0.42, 'rgba(214,212,205,.46)');
    g.addColorStop(0.62, 'rgba(255,255,255,.20)');
    g.addColorStop(0.84, 'rgba(0,0,0,.34)');
    g.addColorStop(1.00, 'rgba(0,0,0,.60)');
    ctx.fillStyle = g; ctx.fillRect(x - 10, 22, 20, H - 44);
    // 锁杆座
    ctx.fillStyle = 'rgba(18,18,20,.66)';
    ctx.fillRect(x - 14, 22, 28, 24); ctx.fillRect(x - 14, H - 46, 28, 24);
    // 中段把手
    ctx.fillStyle = 'rgba(26,26,28,.58)';
    ctx.fillRect(x - 15, H * 0.455, 30, 34);
    ctx.fillStyle = 'rgba(200,196,188,.22)';
    ctx.fillRect(x - 12, H * 0.465, 24, 5);
  }
  // 门轴铰链
  for (const x of [24, W - 48]) for (const y of [70, 196, 326, 428]) {
    ctx.fillStyle = 'rgba(0,0,0,.36)'; ctx.fillRect(x, y, 22, 36);
    ctx.fillStyle = 'rgba(198,196,188,.20)'; ctx.fillRect(x + 3, y + 2, 4, 32);
  }
  // 门口编号
  ctx.save();
  ctx.globalAlpha = 0.72; ctx.fillStyle = '#dedad1';
  ctx.font = 'bold 27px "Courier New", monospace';
  ctx.fillText(code, 44, 306);
  ctx.restore();
  // 锈蚀：门缝、锁杆根部、底边
  for (let i = 0; i < 110; i++) {
    const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 46;
    const a = 0.09 + rnd() * 0.26;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(104,58,28,' + a.toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(104,58,28,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

/* 瓦楞板：真实顶点起伏。集装箱侧板是 2~3cm 深的梯形波纹，
   只在贴图上画明暗，掠射角一照就露馅——必须靠几何才立得住 */
function makeCorrugPanel(w, h, waves, depth) {
  const geo = new THREE.PlaneGeometry(w, h, waves * 2, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) / w + 0.5) * waves;
    const ph = t - Math.floor(t);
    const tri = ph < 0.5 ? ph * 2 : (1 - ph) * 2;   // 0→1→0 三角波
    p.setZ(i, tri * depth - depth * 0.5);
  }
  geo.computeVertexNormals();
  return geo;
}

/* 沥青地面：骨料颗粒 + 裂缝 + 补丁 + 轮迹 */
const asphaltMap = canvasTex(2048, (ctx, s) => {
  ctx.fillStyle = '#232528'; ctx.fillRect(0, 0, s, s);
  // 骨料：沥青是碎石子和沥青胶的混合物，颗粒感是它最本质的特征
  for (let i = 0; i < 190000; i++) {
    const g = 26 + Math.random() * 74;
    ctx.fillStyle = `rgba(${g},${g},${g + 3},${Math.random() * 0.40})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // 补丁块（修补过的路面，颜色深浅不一）
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * s, y = Math.random() * s, w = 70 + Math.random() * 180, h = 50 + Math.random() * 130;
    ctx.fillStyle = `rgba(${16 + Math.random() * 14 | 0},${17 + Math.random() * 14 | 0},${19 + Math.random() * 12 | 0},.42)`;
    ctx.fillRect(x, y, w, h);
  }
  // 裂缝：细、碎、不成图案
  ctx.strokeStyle = 'rgba(10,10,11,.70)';
  for (let i = 0; i < 60; i++) {
    ctx.lineWidth = 0.5 + Math.random() * 1.6;
    ctx.beginPath();
    let x = Math.random() * s, y = Math.random() * s;
    ctx.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      x += (Math.random() - 0.5) * 110; y += (Math.random() - 0.5) * 110;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 轮胎痕：码头堆场被集卡压出的两道深色弧线，是最能"说明这里跑过车"的东西
  for (let i = 0; i < 14; i++) {
    const x0 = Math.random() * s, y0 = Math.random() * s;
    const ang = Math.random() * Math.PI, len = 260 + Math.random() * 700;
    const curve = (Math.random() - 0.5) * 0.9;
    for (const off of [-9, 9]) {
      ctx.strokeStyle = 'rgba(12,12,13,' + (0.10 + Math.random() * 0.12).toFixed(2) + ')';
      ctx.lineWidth = 7 + Math.random() * 5;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.06) {
        const px = x0 + Math.cos(ang) * len * t + Math.cos(ang + Math.PI / 2) * off + Math.sin(t * 6) * curve * 40;
        const py = y0 + Math.sin(ang) * len * t + Math.sin(ang + Math.PI / 2) * off + Math.cos(t * 6) * curve * 30;
        t === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  // 油污：不规则深色淤积，边缘带一点虹彩
  for (let i = 0; i < 24; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 22 + Math.random() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(9,9,11,' + (0.30 + Math.random() * 0.30).toFixed(2) + ')');
    g.addColorStop(0.7, 'rgba(14,14,17,.16)');
    g.addColorStop(1, 'rgba(14,14,17,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.5 + Math.random() * 0.6), Math.random() * 3, 0, 7); ctx.fill();
  }
}, 18, 18, true);

/* 粗糙度：整片沥青都是哑光的，只有零星积水/油膜处才光滑。
   上一版把大片区域画成镜面，结果地面反光成雪原 —— 这个上限必须卡死。 */
const asphaltRough = canvasTex(512, (ctx, s) => {
  ctx.fillStyle = '#e0e0e0'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 10 + Math.random() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(150,150,150,.55)');
    g.addColorStop(0.65, 'rgba(196,196,196,.35)');
    g.addColorStop(1, 'rgba(224,224,224,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 12000; i++) {
    const g = 190 + Math.random() * 65;
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.35})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
}, 6, 6);

const asphaltNormal = (() => {
  const s = 512;
  const hc = document.createElement('canvas'); hc.width = hc.height = s;
  const ctx = hc.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 30000; i++) {
    const g = 66 + Math.random() * 104;
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.55})`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  const t = normalFromHeight(hc, 0.55);
  t.repeat.set(18, 18);
  return t;
})();

MAT.asphalt = new THREE.MeshStandardMaterial({
  map: asphaltMap, normalMap: asphaltNormal, roughnessMap: asphaltRough,
  color: 0xffffff, roughness: 1.0, metalness: 0.04,
  normalScale: new THREE.Vector2(0.58, 0.58),
});
MAT.asphalt.envMapIntensity = 0.10;

MAT.contSteel = new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.52, metalness: 0.85 });
MAT.zinc = new THREE.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.38, metalness: 0.9 });
MAT.rubberDark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.96, metalness: 0.03 });
MAT.hazardY = new THREE.MeshStandardMaterial({ color: 0x7a5c11, roughness: 0.82, metalness: 0.10 });
MAT.hazardK = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.82, metalness: 0.10 });
MAT.ropeSteel = new THREE.MeshStandardMaterial({ color: 0x585650, roughness: 0.62, metalness: 0.72 });
MAT.sodiumLight = new THREE.MeshStandardMaterial({ color: 0x3a2a12, emissive: 0xffb257, emissiveIntensity: 2.4, roughness: 0.4 });
MAT.warningLight = new THREE.MeshStandardMaterial({ color: 0x3a0f0c, emissive: 0xff3b1e, emissiveIntensity: 1.6, roughness: 0.5 });
for (const k of ['contSteel', 'zinc', 'rubberDark', 'hazardY', 'hazardK', 'ropeSteel', 'sodiumLight', 'warningLight']) {
  MAT[k].color.convertSRGBToLinear();
  MAT[k].envMapIntensity = k === 'zinc' ? 0.55 : 0.18;
}

/* 集装箱色板：码头就是靠这些饱和度打仗的，但要在天光下压住 */
const CONT_COLORS = [
  { hex: 0x7a2c26, code: 'TY606 042 2' },   // 暗红
  { hex: 0x233a4e, code: 'COS 771 4' },     // 深蓝
  { hex: 0x6b5626, code: 'MSC 318 9' },     // 土黄
  { hex: 0x2a4436, code: 'EVR 205 7' },     // 墨绿
  { hex: 0x5a5750, code: 'ONE 884 1' },     // 灰白
  { hex: 0x4c3325, code: 'HLX 460 3' },     // 锈棕
];

const contMats = CONT_COLORS.map(cd => {
  const m = new THREE.MeshStandardMaterial({
    map: makeContainerTex(cd.hex, cd.code, (cd.hex % 997) + 13),
    normalMap: makeContainerNormal(),
    roughness: 0.74, metalness: 0.38,
  });
  m.envMapIntensity = 0.24;
  return m;
});

const contGeo = new THREE.BoxGeometry(CONT_L, CONT_H, CONT_D);

/* 门端材质：门面才有锁杆，和侧板必须是两套贴图 */
const contDoorMats = CONT_COLORS.map(cd => {
  const m = new THREE.MeshStandardMaterial({
    map: makeContainerDoorTex(cd.hex, cd.code, (cd.hex % 811) + 29),
    roughness: 0.72, metalness: 0.40,
  });
  m.envMapIntensity = 0.24;
  return m;
});

// 侧板 23 道波（6.06m / 0.26m）、门端平板带压筋、内胆封体积
const contSideGeo = makeCorrugPanel(CONT_L, CONT_H, 23, 0.026);
const contDoorGeo = new THREE.PlaneGeometry(CONT_D, CONT_H, 1, 1);
const contInnerGeo = new THREE.BoxGeometry(CONT_L - 0.05, CONT_H - 0.05, CONT_D - 0.05);
const contInnerMat = new THREE.MeshLambertMaterial({ color: 0x161a1f });

/* 放一只集装箱：4 面真实瓦楞板 + 暗色内胆封体积。
   侧板走瓦楞贴图，门端走带锁杆的门贴图——近看才不是"贴了图的盒子" */
function placeContainer(x, z, ry, layer, colorIdx) {
  const g = new THREE.Group();
  const src = contMats[colorIdx % contMats.length];
  const sideMat = src.clone(); sideMat.map = src.map;
  sideMat.side = THREE.DoubleSide;   // 单面瓦楞板从背面会被剔除，露黑内胆
  const tint = 0.82 + Math.random() * 0.34;
  sideMat.color.setScalar(tint);

  const dsrc = contDoorMats[colorIdx % contDoorMats.length];
  const doorMat = dsrc.clone(); doorMat.map = dsrc.map;
  doorMat.side = THREE.DoubleSide;
  doorMat.color.setScalar(tint);

  // 内胆：封住板缝漏光和顶部缺口
  const inner = new THREE.Mesh(contInnerGeo, contInnerMat);
  inner.castShadow = true; inner.receiveShadow = true;
  g.add(inner);

  // 长边侧板（±Z）
  const pA = new THREE.Mesh(contSideGeo, sideMat);
  pA.position.z = CONT_D / 2; pA.castShadow = true; pA.receiveShadow = true; g.add(pA);
  const pB = new THREE.Mesh(contSideGeo, sideMat);
  pB.position.z = -CONT_D / 2; pB.rotation.y = Math.PI; pB.castShadow = true; pB.receiveShadow = true; g.add(pB);

  // 门端（±X，带 4 根锁杆）
  const pC = new THREE.Mesh(contDoorGeo, doorMat);
  pC.position.x = CONT_L / 2; pC.rotation.y = Math.PI / 2; pC.castShadow = true; pC.receiveShadow = true; g.add(pC);
  const pD = new THREE.Mesh(contDoorGeo, doorMat);
  pD.position.x = -CONT_L / 2; pD.rotation.y = -Math.PI / 2; pD.castShadow = true; pD.receiveShadow = true; g.add(pD);

  g.position.set(x, CONT_H / 2 + layer * CONT_H + 0.02, z);
  g.rotation.y = ry;
  scene.add(g);
  worldMeshes.push(inner);
  return g;
}

function containerStack(x, z, ry, layers, colorIdx) {
  const grp = new THREE.Group();
  const cols = [];
  for (let i = 0; i < layers; i++) cols.push((colorIdx + i) % contMats.length);
  for (let i = 0; i < layers; i++) placeContainer(x, z, ry, i, cols[i]);
  const w = Math.abs(Math.cos(ry)) * CONT_L + Math.abs(Math.sin(ry)) * CONT_D;
  const d = Math.abs(Math.sin(ry)) * CONT_L + Math.abs(Math.cos(ry)) * CONT_D;
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h: CONT_H * layers });
  return new THREE.Vector3(x, 0, z);
}

function buildYard() {
  const W = CFG.world;

  /* ── 地面：湿沥青 ── */
  // 地面只铺到岸线（z = -52），再往外就是水
  const SHORE_Z = -118;
  const floorDepth = W * 3.2;
  const floorLen = W * 4.4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorDepth, floorLen), MAT.asphalt);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = SHORE_Z + floorLen / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  worldMeshes.push(floor);

  /* 海面：岸桥之外就是水。一块低粗糙度的大平面，反射黄昏天空，
     没有这道水线，远处永远是一团雾，看不出这是"码头" */
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x0a1119, roughness: 0.22, metalness: 0.55,
  });
  seaMat.color.convertSRGBToLinear();
  seaMat.envMapIntensity = 0.85;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(W * 9, W * 3.4), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -2.2, SHORE_Z - W * 1.7);
  scene.add(sea);
  worldMeshes.push(sea);

  /* 岸壁：码头边沿的混凝土护岸 + 黄黑警示条 + 系缆桩。
     走到地图边缘能看见水，才立得住"这是海边码头" */
  const quayMat = new THREE.MeshStandardMaterial({ color: 0x3b3d3a, roughness: 0.92, metalness: 0.05 });
  quayMat.color.convertSRGBToLinear();
  const quay = new THREE.Mesh(new THREE.BoxGeometry(W * 4.2, 2.6, 1.6), quayMat);
  quay.position.set(0, -0.62, SHORE_Z - 0.8);
  quay.receiveShadow = true; quay.castShadow = true;
  scene.add(quay); worldMeshes.push(quay);
  // 顶沿黄黑警示带
  for (let x = -W * 2.1; x < W * 2.1; x += 1.9) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.3),
      (Math.round(x / 1.9) % 2) ? MAT.hazardY : MAT.hazardK);
    seg.position.set(x + 0.95, 0.72, SHORE_Z - 0.05);
    scene.add(seg);
  }
  // 系缆桩
  const bollardG = new THREE.CylinderGeometry(0.17, 0.24, 0.62, 10);
  const bollardCap = new THREE.SphereGeometry(0.19, 10, 6);
  for (let x = -W * 2; x <= W * 2; x += 13) {
    const b = new THREE.Mesh(bollardG, MAT.contSteel);
    b.position.set(x, 0.31, SHORE_Z + 1.3);
    b.castShadow = true; scene.add(b); worldMeshes.push(b);
    const cp = new THREE.Mesh(bollardCap, MAT.contSteel);
    cp.position.set(x, 0.62, SHORE_Z + 1.3);
    cp.scale.y = 0.55; scene.add(cp);
  }

  /* 积水：实心面片 + 低粗糙度 + 环境反射。贴图里画的"深色水渍"永远是哑光的，
     只有真的反射天空，才看得出这是一滩水 */
  // 边缘必须羽化，硬边正圆一眼就是"贴了一张圆片"
  const puddleAlpha = canvasTex(256, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.52, 'rgba(255,255,255,.96)');
    g.addColorStop(0.78, 'rgba(255,255,255,.52)');
    g.addColorStop(0.92, 'rgba(255,255,255,.14)');
    g.addColorStop(1.00, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    // 破口：水洼不是完整圆，边缘被沥青咬掉几块
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 7, r = s * (0.34 + Math.random() * 0.18);
      const x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r, rr = 8 + Math.random() * 30;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g2.addColorStop(0, 'rgba(0,0,0,.85)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill();
    }
  });
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x090c11, roughness: 0.13, metalness: 0.16,
    transparent: true, opacity: 0.66, depthWrite: false,
    alphaMap: puddleAlpha,
  });
  puddleMat.envMapIntensity = 0.55;
  const puddleGeo = new THREE.CircleGeometry(1, 22);
  // 水洼要少而小：满地都是会变成镜面地板，真实堆场只有低洼处积水
  const puddles = [
    [2.4, 18.0, 1.5, 0.48], [-5.6, 15.8, 1.1, 0.62], [6.4, 13.2, 1.3, 0.44],
    [-2.4, 9.4, 1.7, 0.52], [10.2, 6.6, 1.2, 0.48], [-11.0, 4.0, 1.4, 0.54],
    [3.8, -3.2, 1.6, 0.44], [-7.6, -8.8, 1.1, 0.58],
  ];
  puddles.forEach(([px, pz, pr, sq], i) => {
    const p = new THREE.Mesh(puddleGeo, puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = i * 1.37;
    p.scale.set(pr, pr * sq, 1);
    p.position.set(px, 0.006, pz);
    scene.add(p);
  });

  /* ── 天空：黄昏阴云 ── */
  const skyTex = canvasTex(1024, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.00, '#4e6274');
    g.addColorStop(0.30, '#71828e');
    g.addColorStop(0.46, '#9ba39f');
    g.addColorStop(0.56, '#c8b294');
    g.addColorStop(0.64, '#dcc39c');
    g.addColorStop(0.74, '#8d8477');
    g.addColorStop(1.00, '#4a4b4c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    // 云团：用重叠的椭圆径向渐变堆出层积云，横条会在球面上变成规整圆环
    for (let i = 0; i < 120; i++) {
      const y = s * (0.02 + Math.random() * 0.58);
      const x = Math.random() * s;
      const rx = 60 + Math.random() * 260, ry = 16 + Math.random() * 54;
      const bright = 0.42 + Math.random() * 0.58;
      const dark = y > s * 0.34;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
      if (dark) {
        gg.addColorStop(0, `rgba(${92 * bright | 0},${96 * bright | 0},${102 * bright | 0},.30)`);
        gg.addColorStop(1, 'rgba(70,74,80,0)');
      } else {
        gg.addColorStop(0, `rgba(${236 * bright | 0},${228 * bright | 0},${214 * bright | 0},.26)`);
        gg.addColorStop(1, 'rgba(150,150,148,0)');
      }
      ctx.save();
      ctx.translate(x, y); ctx.scale(1, ry / Math.max(1, rx));
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(rx, ry), 0, 7); ctx.fill();
      ctx.restore();
    }
    // 落日：低悬在右偏后的位置，给云底一层金边
    const sx2 = s * 0.72, sy2 = s * 0.585;
    const sg = ctx.createRadialGradient(sx2, sy2, 0, sx2, sy2, s * 0.30);
    sg.addColorStop(0, 'rgba(255,214,158,.55)');
    sg.addColorStop(0.12, 'rgba(255,196,132,.28)');
    sg.addColorStop(0.45, 'rgba(255,170,110,.10)');
    sg.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, s, s);
    // 地平线暖光
    const hz = ctx.createLinearGradient(0, s * 0.56, 0, s * 0.74);
    hz.addColorStop(0, 'rgba(255,186,120,0)');
    hz.addColorStop(0.5, 'rgba(255,186,120,.20)');
    hz.addColorStop(1, 'rgba(255,186,120,0)');
    ctx.fillStyle = hz; ctx.fillRect(0, s * 0.56, s, s * 0.18);
  }, 1, 1, true);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(320, 40, 24),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  scene.add(dome);
  scene.background = null;
  scene.fog = new THREE.FogExp2(0x6d6a62, 0.0112);

  /* ── 远景天际线：集装箱堆场 + 门机剪影 + 城市 ── */
  const cityTex = canvasTex(1024, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const base = s * 0.72;
    // 城市楼群
    ctx.fillStyle = 'rgba(58,64,72,.85)';
    for (let x = 0; x < s; x += 8) {
      const h = 18 + Math.random() * 68;
      ctx.fillRect(x, base - h, 8, h);
    }
    // 码头门机剪影
    ctx.fillStyle = 'rgba(44,49,56,.95)';
    for (const cx of [s * 0.18, s * 0.44, s * 0.74]) {
      const bw = 70, bh = 105;
      ctx.fillRect(cx - 5, base - bh, 10, bh);
      ctx.fillRect(cx + bw - 5, base - bh, 10, bh);
      ctx.fillRect(cx - 10, base - bh, bw + 20, 8);
      // 吊臂
      ctx.save(); ctx.translate(cx + bw * 0.5, base - bh); ctx.rotate(-0.22);
      ctx.fillRect(-8, -6, bw * 1.5, 7); ctx.restore();
      ctx.fillRect(cx + bw * 0.5 - 4, base - bh, 8, bh * 0.35);
    }
    // 堆场集装箱色块
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * s, h = 6 + Math.random() * 14;
      const c = ['rgba(120,60,50,.5)', 'rgba(50,72,104,.5)', 'rgba(104,86,40,.5)'][i % 3];
      ctx.fillStyle = c; ctx.fillRect(x, base - h - Math.random() * 22, 8 + Math.random() * 10, h);
    }
    // 地平线雾
    const g2 = ctx.createLinearGradient(0, base - 30, 0, base + 40);
    g2.addColorStop(0, 'rgba(90,96,104,0)');
    g2.addColorStop(1, 'rgba(96,102,110,.95)');
    ctx.fillStyle = g2; ctx.fillRect(0, base - 30, s, 70);
  }, 1, 1, true);
  cityTex.wrapS = THREE.RepeatWrapping;
  cityTex.repeat.set(3, 1);
  // 天际线压远、压淡，只当地平线上一层雾里的影子，不能抢戏
  const cityMat = new THREE.MeshBasicMaterial({ map: cityTex, transparent: true, depthWrite: false, fog: true, opacity: 0.55 });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(420, 60), cityMat);
    p.position.set(0, 14, -230 - i * 55);
    scene.add(p);
  }

  /* ── 岸桥（门机）：码头最有辨识度的轮廓，雾里立三座就够了 ── */
  /* 岸桥：真实 STS 桥吊是一套桁架，不是几个方盒子。
     140 米外看不到细节，但剪影必须对——A 型门架 + 高塔 + 大梁 + 拉杆 */
  const CRANE_STEEL = new THREE.MeshStandardMaterial({ color: 0x3e4a52, roughness: 0.66, metalness: 0.72 });
  CRANE_STEEL.color.convertSRGBToLinear();
  CRANE_STEEL.envMapIntensity = 0.22;
  const CRANE_DARK = new THREE.MeshStandardMaterial({ color: 0x2a333a, roughness: 0.72, metalness: 0.62 });
  CRANE_DARK.color.convertSRGBToLinear();
  CRANE_DARK.envMapIntensity = 0.2;

  // 两点之间架一根方钢（纯局部四元数，不受父级旋转影响）
  const _bA = new THREE.Vector3(), _bB = new THREE.Vector3(), _bD = new THREE.Vector3();
  function chord(parent, ax, ay, az, bx, by, bz, w, h, mat) {
    _bA.set(ax, ay, az); _bB.set(bx, by, bz);
    _bD.subVectors(_bB, _bA);
    const len = _bD.length();
    if (len < 1e-4) return null;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), mat || CRANE_STEEL);
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _bD.normalize());
    parent.add(m);
    return m;
  }

  function buildCrane(cx, cz, rotY, scl) {
    const g = new THREE.Group();
    const GAUGE = 13;       // 轨距半宽（Z）
    const SPAN = 10;        // 单侧腿的 X 跨度半宽
    const LEG_TOP = 30;     // 门架顶标高
    const TOWER_TOP = 44;   // 塔顶

    // 四条腿：每条腿是两根斜柱围成的 A 型，底部张开、顶部收拢
    for (const sx of [-SPAN, SPAN]) {
      for (const sz of [-GAUGE, GAUGE]) {
        for (const lean of [-1, 1]) {
          chord(g,
            sx + lean * 2.1, 0, sz + lean * 0.9,
            sx + lean * 0.55, LEG_TOP, sz + lean * 0.22,
            1.05, 1.05, CRANE_STEEL);
        }
        // 腿脚（行走台车）
        const bogie = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 1.9), CRANE_DARK);
        bogie.position.set(sx, 0.75, sz);
        g.add(bogie);
      }
    }

    // 下横梁：沿 X 把同侧两条腿连起来（水侧 / 陆侧各一根）
    for (const sz of [-GAUGE, GAUGE]) {
      chord(g, -SPAN - 2.4, 3.4, sz, SPAN + 2.4, 3.4, sz, 1.5, 1.9, CRANE_STEEL);
      chord(g, -SPAN - 2.4, LEG_TOP - 1.2, sz, SPAN + 2.4, LEG_TOP - 1.2, sz, 1.3, 1.6, CRANE_STEEL);
      // 侧面 X 斜撑：桁架感全靠它
      chord(g, -SPAN, 3.4, sz, SPAN, LEG_TOP - 1.2, sz, 0.6, 0.6, CRANE_DARK);
      chord(g, SPAN, 3.4, sz, -SPAN, LEG_TOP - 1.2, sz, 0.6, 0.6, CRANE_DARK);
      // 竖向中柱
      chord(g, 0, 3.4, sz, 0, LEG_TOP - 1.2, sz, 0.55, 0.55, CRANE_DARK);
    }
    // 端面横撑（把水侧陆侧焊成整体）
    for (const sx of [-SPAN, SPAN]) {
      chord(g, sx, 3.4, -GAUGE, sx, 3.4, GAUGE, 1.3, 1.5, CRANE_STEEL);
      chord(g, sx, LEG_TOP - 1.2, -GAUGE, sx, LEG_TOP - 1.2, GAUGE, 1.1, 1.3, CRANE_STEEL);
      chord(g, sx, 3.4, -GAUGE, sx, LEG_TOP - 1.2, GAUGE, 0.5, 0.5, CRANE_DARK);
      chord(g, sx, 3.4, GAUGE, sx, LEG_TOP - 1.2, -GAUGE, 0.5, 0.5, CRANE_DARK);
    }

    // 塔架：从门架顶往上收成 A 型，岸桥的骨架就是这个"高帽子"
    for (const sz of [-GAUGE * 0.62, GAUGE * 0.62]) {
      for (const sx of [-SPAN * 0.55, SPAN * 0.55]) {
        chord(g, sx, LEG_TOP, sz, sx * 0.25, TOWER_TOP, sz * 0.45, 0.85, 0.85, CRANE_STEEL);
      }
      // 塔身横撑
      for (let k = 1; k <= 3; k++) {
        const t = k / 4;
        const y = LEG_TOP + (TOWER_TOP - LEG_TOP) * t;
        const half = SPAN * 0.55 * (1 - t * 0.75);
        chord(g, -half, y, sz * (1 - t * 0.55), half, y, sz * (1 - t * 0.55), 0.55, 0.55, CRANE_DARK);
      }
    }
    chord(g, 0, TOWER_TOP, -GAUGE * 0.28, 0, TOWER_TOP, GAUGE * 0.28, 1.6, 1.6, CRANE_STEEL);

    // 大梁：陆侧到海侧一根长梁，截面做成上下弦 + 腹杆
    const BOOM_Y = TOWER_TOP - 4.6, BOOM_BACK = 30, BOOM_FRONT = -64;
    for (const sz of [-1.7, 1.7]) {
      chord(g, BOOM_BACK, BOOM_Y, sz, BOOM_FRONT, BOOM_Y, sz, 1.5, 1.9, CRANE_STEEL);
      chord(g, BOOM_BACK, BOOM_Y - 3.4, sz, BOOM_FRONT, BOOM_Y - 3.0, sz, 0.8, 0.9, CRANE_STEEL);
      // 腹杆
      for (let x = BOOM_FRONT + 4; x < BOOM_BACK; x += 7) {
        chord(g, x, BOOM_Y, sz, x + 3.5, BOOM_Y - 3.2, sz, 0.4, 0.4, CRANE_DARK);
      }
    }
    for (let x = BOOM_FRONT + 3; x < BOOM_BACK; x += 5.5) {
      chord(g, x, BOOM_Y - 0.4, -1.7, x, BOOM_Y - 0.4, 1.7, 0.45, 0.45, CRANE_DARK);
    }

    // 拉杆：前拉 + 后拉，这是岸桥剪影最有辨识度的一笔
    for (const sz of [-0.9, 0.9]) {
      chord(g, 0, TOWER_TOP, sz, BOOM_FRONT + 2, BOOM_Y, sz, 0.55, 0.55, MAT.ropeSteel);
      chord(g, 0, TOWER_TOP, sz, BOOM_BACK - 1, BOOM_Y, sz, 0.55, 0.55, MAT.ropeSteel);
    }

    // 机器房（陆侧后端）
    const house = new THREE.Mesh(new THREE.BoxGeometry(11, 6.2, 9), CRANE_STEEL);
    house.position.set(BOOM_BACK - 3, BOOM_Y + 5.4, 0);
    g.add(house);
    const houseTop = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.6, 9.6), CRANE_DARK);
    houseTop.position.set(BOOM_BACK - 3, BOOM_Y + 8.8, 0);
    g.add(houseTop);

    // 小车 + 吊具（吊在半空，画面里能看出"正在作业"）
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 4.6), MAT.zinc);
    trolley.position.set(-24, BOOM_Y - 2.2, 0);
    g.add(trolley);
    for (const sz of [-1.2, 1.2]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 20, 4), MAT.ropeSteel);
      cable.position.set(-24, BOOM_Y - 12.4, sz);
      g.add(cable);
    }
    const spreader = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, 6.6), MAT.hazardY);
    spreader.position.set(-24, BOOM_Y - 22.6, 0);
    g.add(spreader);

    // 航空障碍灯
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), MAT.warningLight);
    beacon.position.set(0, TOWER_TOP + 1.1, 0);
    g.add(beacon);

    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    g.scale.setScalar(scl || 1);
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    scene.add(g);
    return g;
  }

  // 站在岸线上、boom 伸向海侧：腿脚落在码头前沿的轨道上，不是"浮在水里"
  buildCrane(-72, -106, -Math.PI / 2, 1.0);
  buildCrane(2, -106, -Math.PI / 2 + 0.035, 1.0);
  buildCrane(76, -106, -Math.PI / 2 - 0.035, 1.0);

  /* ── 远景：锚地里的远洋船剪影 + 对岸灯带（关雾，手动压成雾中层次） ── */
  const farMat = new THREE.MeshBasicMaterial({ color: 0x6a6660, fog: false, transparent: true, opacity: 0.42 });
  for (let i = 0; i < 7; i++) {
    const gx = -430 + i * 126 + (Math.random() - 0.5) * 56;
    const gz = -252 - Math.random() * 100;
    const L = 108 + Math.random() * 92;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(L, 9, 22), farMat);
    hull.position.set(gx, 2.4, gz); scene.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(L * 0.86, 3.2, 19), farMat);
    deck.position.set(gx, 8.4, gz); scene.add(deck);
    const house = new THREE.Mesh(new THREE.BoxGeometry(15, 13, 15), farMat);
    house.position.set(gx + L * 0.36, 15, gz); scene.add(house);
    for (const k of [-1, 1]) {
      const cg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 17, 3.6), farMat);
      cg.position.set(gx + k * L * 0.2, 16.5, gz); scene.add(cg);
    }
  }
  {
    const lp = [];
    for (let i = 0; i < 120; i++) {
      lp.push(-520 + Math.random() * 1040, 2 + Math.pow(Math.random(), 1.8) * 13, -336 - Math.random() * 46);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    scene.add(new THREE.Points(lg, new THREE.PointsMaterial({
      color: 0xffc089, size: 2.4, fog: false, transparent: true, opacity: 0.72, sizeAttenuation: true
    })));
  }

  const coverPoints = [];

  /* ── 集装箱堆场：主掩体 ── */
  const stacks = [
    // 近场两侧：三层高，把中间压成一条走廊 —— 码头就是这样，人在箱堆之间穿行
    [-13.5, 9, 0, 3, 0], [-13.5, 0.5, 0, 3, 1], [-13.5, -8, 0, 3, 2],
    [13.5, 7, 0, 3, 3], [13.5, -1.5, 0, 3, 4], [13.5, -10, 0, 3, 5],
    // 二道堆场
    [-30, 14, 0, 3, 2], [-30, 5.5, 0, 2, 3], [-30, -3, 0, 3, 0], [-30, -13.5, 0, 2, 4],
    [30, 12, 0, 3, 1], [30, 3.5, 0, 2, 5], [30, -5, 0, 3, 2], [30, -15, 0, 2, 3],
    // 纵深：横向摆，把地平线彻底挡死
    [-8, -21, Math.PI / 2, 3, 1], [6, -27, Math.PI / 2, 2, 2],
    [-22, -25, 0, 2, 4], [20, -23, 0, 3, 0],
    [-42, 2, 0, 3, 5], [42, -4, 0, 3, 1],
    [-42, -20, 0, 2, 2], [42, -22, 0, 2, 4],
    [-42, 22, 0, 2, 0], [42, 20, 0, 2, 3],
    // 玩家背后也别空着
    [-14, 25, 0, 2, 3], [14, 27, 0, 2, 5],
    [-34, 26, 0, 1, 1], [34, 28, 0, 1, 2],
  ];
  stacks.forEach(([x, z, ry, layers, ci]) => {
    // 真实堆场不是棋盘：随机掉一层、微歪、位置抖一点，留出空位
    let L = layers;
    const r = Math.random();
    if (r < 0.18 && L > 1) L -= 1;
    else if (r > 0.93) L += 1;
    const jx = x + (Math.random() - 0.5) * 0.34;
    const jz = z + (Math.random() - 0.5) * 0.34;
    const jr = ry + (Math.random() - 0.5) * (Math.random() < 0.3 ? 0.045 : 0.012);
    coverPoints.push(containerStack(jx, jz, jr, L, ci));
  });

  /* ── 低矮掩体：托盘堆 / 缆绳盘 / 油桶 / 混凝土块 ── */
  const lowBlocks = [
    [-6, 10, 2.2, 0.9, 1.2], [7, 14, 2.6, 0.85, 1.4], [-9, -4, 1.8, 0.9, 1.6],
    [10, -6, 2.0, 0.9, 1.2], [0, -14, 2.4, 0.95, 1.5], [-20, 18, 2.2, 0.9, 1.3],
    [21, 19, 2.0, 0.9, 1.2], [3, 2, 1.6, 0.8, 1.0],
  ];
  lowBlocks.forEach(([x, z, w, h, d], i) => {
    // 混凝土隔离墩
    const b = addBox(w, h, d, i % 2 ? MAT.concrete : MAT.hazardK, x, h / 2, z, (i % 3) * 0.06);
    coverPoints.push(new THREE.Vector3(x, 0, z));
    // 顶面警示条
    addBox(w * 0.30, 0.04, d * 1.01, MAT.hazardY, x, h + 0.02, z, (i % 3) * 0.06, false);
  });

  /* ── 出生点前景道具：没有近景遮挡，第一眼就会显得空 ── */
  (function foreground() {
    // 油桶贴图：桶身两道凸箍的明暗 + 锈蚀 + 标签残迹，纯色圆柱一眼就是"程序图谱"
    const makeDrumTex = (hex, rust) => canvasTex(512, (ctx, s) => {
      const c0 = cHex(hex);
      ctx.fillStyle = cSS([c0[0] * 0.52, c0[1] * 0.52, c0[2] * 0.52]); ctx.fillRect(0, 0, s, s);
      // 竖向冷轧钢板的轻微条纹
      for (let x = 0; x < s; x += 7) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.012 + Math.random() * 0.020).toFixed(3) + ')';
        ctx.fillRect(x, 0, 3, s);
      }
      // 两道凸箍
      [0.30, 0.70].forEach(py => {
        const y = py * s;
        ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fillRect(0, y - 15, s, 7);
        ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.fillRect(0, y - 7, s, 15);
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, y + 8, s, 5);
      });
      // 上下卷边
      ctx.fillStyle = 'rgba(0,0,0,.40)'; ctx.fillRect(0, 0, s, 12); ctx.fillRect(0, s - 12, s, 12);
      ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(0, 12, s, 3);
      // 锈
      for (let i = 0; i < 150; i++) {
        const x = Math.random() * s, y = Math.random() * s, r = 4 + Math.random() * 34;
        const a = (0.10 + Math.random() * 0.34) * rust;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(108,58,26,' + a.toFixed(3) + ')');
        g.addColorStop(0.6, 'rgba(126,72,34,' + (a * 0.5).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(126,72,34,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      // 锈水垂流
      for (let i = 0; i < 16; i++) {
        const x = Math.random() * s, y0 = Math.random() * s * 0.6, len = 30 + Math.random() * 120;
        const g = ctx.createLinearGradient(x, y0, x, y0 + len);
        g.addColorStop(0, 'rgba(110,60,28,.30)'); g.addColorStop(1, 'rgba(110,60,28,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y0, 1.5 + Math.random() * 3, len);
      }
      // 磕碰掉漆
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(40,40,38,.30)' : 'rgba(206,200,190,.14)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 8, 1 + Math.random() * 4);
      }
    }, 1, 1);

    const drumMat = new THREE.MeshLambertMaterial({ map: makeDrumTex(0x39424a, 1.3), color: new THREE.Color(0xb6bcc2).convertSRGBToLinear() });
    const drumMat2 = new THREE.MeshLambertMaterial({ map: makeDrumTex(0x462c1a, 2.0), color: new THREE.Color(0xb0a496).convertSRGBToLinear() });
    const drumCapMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0x1b2024).convertSRGBToLinear() });
    const dg = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 24);
    [[2.6, 16.2, 0], [3.2, 16.9, 1], [2.5, 17.6, 1], [-3.4, 15.6, 0]].forEach(([x, z, k], i) => {
      const d = new THREE.Mesh(dg, k ? drumMat2 : drumMat);
      d.position.set(x, 0.44, z); d.rotation.y = i * 1.3;
      d.castShadow = true; d.receiveShadow = true; scene.add(d); worldMeshes.push(d);
      // 顶盖：带卷边和两个加注口，近景一眼能认出是钢桶
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.03, 24), drumCapMat);
      cap.position.set(x, 0.885, z); cap.castShadow = true; scene.add(cap);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.014, 5, 20), MAT.zinc);
      rim.rotation.x = Math.PI / 2; rim.position.set(x, 0.90, z); scene.add(rim);
      for (let b = 0; b < 2; b++) {
        const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 8), MAT.zinc);
        bung.position.set(x + (b ? 0.16 : -0.14), 0.905, z + (b ? 0.06 : -0.07));
        scene.add(bung);
      }
      for (let r = 0; r < 2; r++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.297, 0.014, 5, 22), MAT.zinc);
        ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.26 + r * 0.36, z);
        scene.add(ring);
      }
      colliders.push({ x, z, r: 0.34, h: 0.88 });
    });
    // 托盘堆（近景左前）
    // 托盘木纹：顺纹拉丝 + 木节 + 钉孔，纯色板条在近景里"像塑料"
    const woodTex = canvasTex(512, (ctx, s) => {
      ctx.fillStyle = '#4a3a1c'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 260; i++) {
        const y = Math.random() * s;
        ctx.strokeStyle = 'rgba(' + (34 + Math.random() * 44) + ',' + (24 + Math.random() * 30) + ',' + (10 + Math.random() * 16) + ',' + (0.10 + Math.random() * 0.26).toFixed(2) + ')';
        ctx.lineWidth = 0.6 + Math.random() * 2.4;
        ctx.beginPath(); ctx.moveTo(0, y);
        for (let x = 0; x < s; x += 18) ctx.lineTo(x, y + Math.sin(x * 0.045 + y * 0.07) * 2.6 + (Math.random() - 0.5) * 1.6);
        ctx.stroke();
      }
      for (let i = 0; i < 9; i++) {   // 木节
        const x = Math.random() * s, y = Math.random() * s, r = 3 + Math.random() * 7;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
        g.addColorStop(0, 'rgba(28,18,6,.58)'); g.addColorStop(1, 'rgba(28,18,6,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r, 0.2, 0, 7); ctx.fill();
      }
      for (let i = 0; i < 130; i++) {  // 污渍与钉孔
        ctx.fillStyle = Math.random() < 0.6 ? 'rgba(30,24,12,.18)' : 'rgba(16,14,10,.42)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 5, 1 + Math.random() * 3);
      }
    }, 1, 1);
    const palMat = new THREE.MeshLambertMaterial({ map: woodTex, color: new THREE.Color(0x8a7f68).convertSRGBToLinear() });
    for (let i = 0; i < 3; i++) {
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.96), palMat);
      p2.position.set(-4.6, 0.09 + i * 0.16, 17.2); p2.rotation.y = 0.12;
      p2.castShadow = true; p2.receiveShadow = true; scene.add(p2); worldMeshes.push(p2);
      for (let b2 = 0; b2 < 3; b2++) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.96), palMat);
        blk.position.set(-4.6 - 0.48 + b2 * 0.48, 0.05 + i * 0.16, 17.2);
        blk.rotation.y = 0.12; scene.add(blk);
      }
    }
    colliders.push({ x: -4.6, z: 17.2, r: 0.78, h: 0.62 });
  })();

  /* ── 防撞桩（黄黑条纹，码头到处都有） ── */
  const bollardGeo = new THREE.CylinderGeometry(0.19, 0.22, 0.92, 12);
  const bollardPos = [[-11, 20], [-3, 20], [5, 20], [13, 20], [-11, -18], [5, -18], [18, 8], [-18, 8]];
  bollardPos.forEach(([x, z]) => {
    for (let k = 0; k < 3; k++) {
      const seg = new THREE.Mesh(bollardGeo, k % 2 ? MAT.hazardK : MAT.hazardY);
      seg.scale.y = 0.34;
      seg.position.set(x, 0.15 + k * 0.31, z);
      seg.castShadow = true; seg.receiveShadow = true;
      scene.add(seg); worldMeshes.push(seg);
    }
    colliders.push({ minX: x - 0.24, maxX: x + 0.24, minZ: z - 0.24, maxZ: z + 0.24, h: 0.95 });
  });

  /* ── 高杆灯：钠灯暖光，码头夜里的主光源 ── */
  const lampSpots = [[-26, -30], [26, -30], [-26, 30], [26, 30]];
  // 灯杆不能用共享的 contSteel：金属高光在逆光下会过曝成一根白柱
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x353a3d, roughness: 0.88, metalness: 0.18 });
  lampSpots.forEach(([x, z]) => {
    const hgt = 17;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, hgt, 10), lampPoleMat);
    pole.position.set(x, hgt / 2, z); pole.castShadow = true;
    scene.add(pole); worldMeshes.push(pole);
    // 灯盘
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.30, 1.1), lampPoleMat);
    head.position.set(x, hgt, z); scene.add(head);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.95), MAT.sodiumLight);
    panel.position.set(x, hgt - 0.16, z); scene.add(panel);

    const lamp = new THREE.PointLight(0xffb257, 3.4, 46, 2.0);
    lamp.position.set(x, hgt - 0.4, z); scene.add(lamp);
    // 光锥（加性混合 + bloom，出"真在照"的体积感）
    if (!beamTex) {
      beamTex = canvasTex(64, (ctx, s2) => {
        const g = ctx.createLinearGradient(0, 0, 0, s2);
        g.addColorStop(0, 'rgba(255,196,130,.55)');
        g.addColorStop(0.35, 'rgba(255,176,100,.18)');
        g.addColorStop(1, 'rgba(240,150,80,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, s2, s2);
      });
      beamTex.wrapS = beamTex.wrapT = THREE.ClampToEdgeWrapping;
      beamMat = new THREE.MeshBasicMaterial({
        map: beamTex, transparent: true, opacity: 0.10, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      });
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 7.6, hgt * 0.92, 24, 1, true), beamMat);
    beam.position.set(x, hgt * 0.54, z);
    scene.add(beam);
  });

  /* ── 缆桩 + 系泊缆 ── */
  const cleatGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.55, 10);
  for (const [x, z] of [[-34, 34], [34, 34], [-34, -34], [34, -34]]) {
    const c = new THREE.Mesh(cleatGeo, MAT.contSteel);
    c.position.set(x, 0.28, z); c.castShadow = true;
    scene.add(c); worldMeshes.push(c);
  }

  /* ── 地面标线：黄白车道线 + 集装箱位号 ── */
  const lineMatY = new THREE.MeshBasicMaterial({ color: 0x54491f, transparent: true, opacity: 0.34 });
  const lineMatW = new THREE.MeshBasicMaterial({ color: 0xd8d6cf, transparent: true, opacity: 0.30 });
  for (let i = -3; i <= 3; i++) {
    for (let seg = -4; seg <= 4; seg++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 4.2), lineMatY);
      l.rotation.x = -Math.PI / 2;
      l.position.set(i * 9.5, 0.012, seg * 9);
      scene.add(l);
    }
  }
  // 横向车位线
  for (let i = -4; i <= 4; i++) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(76, 0.14), lineMatW);
    l.rotation.x = -Math.PI / 2;
    l.position.set(0, 0.011, i * 9.5);
    scene.add(l);
  }

  /* ── 杂物：托盘 / 油桶 / 轮胎 / 钢缆盘，撑起"这里是干活的地方" ── */
  const palletGeo = new THREE.BoxGeometry(1.2, 0.14, 1.0);
  const palletMat = new THREE.MeshStandardMaterial({ color: 0x3f3018, roughness: 0.95, metalness: 0.02 });
  palletMat.color.convertSRGBToLinear();
  for (const [x, z] of [[-4.2, 6.5], [6.2, -2], [-12, 12.5], [12.5, 11], [2, -8]]) {
    for (let k = 0; k < 3; k++) {
      const p = new THREE.Mesh(palletGeo, palletMat);
      p.position.set(x + (Math.random() - 0.5) * 0.3, 0.08 + k * 0.15, z + (Math.random() - 0.5) * 0.3);
      p.rotation.y = Math.random() * 0.5;
      p.castShadow = true; p.receiveShadow = true;
      scene.add(p); worldMeshes.push(p);
    }
  }
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.15, 18);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3f4a52, roughness: 0.62, metalness: 0.55 });
  barrelMat.color.convertSRGBToLinear();
  for (const [x, z] of [[-8.5, -2], [9.5, 7.5], [-19, -14], [22, -12]]) {
    const b = new THREE.Mesh(barrelGeo, barrelMat);
    b.position.set(x, 0.575, z);
    b.castShadow = true; b.receiveShadow = true;
    scene.add(b); worldMeshes.push(b);
    colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, h: 1.15 });
  }
  // 轮胎
  const tyreGeo = new THREE.TorusGeometry(0.42, 0.17, 8, 18);
  for (const [x, z] of [[5.5, 17], [-13, -22], [24, 4]]) {
    const t = new THREE.Mesh(tyreGeo, MAT.rubberDark);
    t.rotation.x = Math.PI / 2;
    t.position.set(x, 0.18, z);
    t.castShadow = true; scene.add(t); worldMeshes.push(t);
  }

  /* ── 铁丝网围栏（场地边缘） ── */
  const fenceTex = canvasTex(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(150,155,158,.85)'; ctx.lineWidth = 1.6;
    for (let i = -s; i < s * 2; i += 12) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + s, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + s, 0); ctx.lineTo(i, s); ctx.stroke();
    }
  }, 24, 2, true);
  const fenceMat = new THREE.MeshBasicMaterial({ map: fenceTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, opacity: 0.75, depthWrite: false });
  const fy = 2.0;
  [[0, W, W * 2.2, 0], [-W, 0, W * 2.2, Math.PI / 2], [W, 0, W * 2.2, Math.PI / 2]].forEach(([x, z, len, ry]) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(len, fy * 2), fenceMat);
    f.position.set(x, fy, z); f.rotation.y = ry;
    scene.add(f);
    // 立柱
    const n = Math.round(len / 3);
    for (let i = 0; i <= n; i++) {
      const t = i / n - 0.5;
      const px = ry ? x : x + t * len;
      const pz = ry ? z + t * len : z;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, fy * 2, 6), MAT.contSteel);
      post.position.set(px, fy, pz);
      scene.add(post);
    }
  });

  /* ── 靠海一侧不放 4m 铁丝网：改成混凝土防撞矮墙 + 黄黑警示，视线能直接落到码头前沿 ── */
  const seaWallMat = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#6a6a62'; x.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 30000; i++) {
      const g = 88 + Math.random() * 76;
      x.fillStyle = `rgba(${g},${g},${g - 5},${0.2 + Math.random() * 0.45})`;
      const r = 0.6 + Math.random() * 2.0;
      x.fillRect(Math.random() * 1024, Math.random() * 256, r, r);
    }
    // 预制板竖缝（每 2.2m 一道）+ 半高横缝
    for (let i = 0; i <= 4; i++) { x.fillStyle = 'rgba(18,18,16,0.52)'; x.fillRect(i * 256 - 2, 0, 4, 256); }
    x.fillStyle = 'rgba(18,18,16,0.46)'; x.fillRect(0, 126, 1024, 3);
    // 水渍垂流
    for (let i = 0; i < 46; i++) {
      const px = Math.random() * 1024, w = 2 + Math.random() * 11, h = 26 + Math.random() * 150, y0 = Math.random() * 70;
      const g = x.createLinearGradient(0, y0, 0, y0 + h);
      g.addColorStop(0, 'rgba(26,28,26,0.34)'); g.addColorStop(1, 'rgba(26,28,26,0)');
      x.fillStyle = g; x.fillRect(px, y0, w, h);
    }
    // 磕碰露骨料
    for (let i = 0; i < 150; i++) {
      x.fillStyle = `rgba(${150 + Math.random() * 60 | 0},${146 + Math.random() * 58 | 0},${136 + Math.random() * 52 | 0},0.55)`;
      x.beginPath(); x.arc(Math.random() * 1024, Math.random() * 256, 1 + Math.random() * 4.5, 0, 7); x.fill();
    }
    // 底部积灰
    const gg = x.createLinearGradient(0, 190, 0, 256);
    gg.addColorStop(0, 'rgba(30,30,26,0)'); gg.addColorStop(1, 'rgba(30,30,26,0.5)');
    x.fillStyle = gg; x.fillRect(0, 190, 1024, 66);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(24, 1); t.anisotropy = 16;
    return new THREE.MeshStandardMaterial({ map: t, color: 0x9e9e96, roughness: 0.94, metalness: 0.03 });
  })();
  const seaWall = new THREE.Mesh(new THREE.BoxGeometry(W * 2.3, 1.08, 0.36), seaWallMat);
  seaWall.position.set(0, 0.54, -W);
  seaWall.castShadow = true; seaWall.receiveShadow = true;
  scene.add(seaWall);
  const swCap = new THREE.Mesh(new THREE.BoxGeometry(W * 2.3, 0.16, 0.42), MAT.hazardY);
  swCap.position.set(0, 1.14, -W);
  scene.add(swCap);
  for (let i = -Math.floor(W * 2.3 / 3.4); i <= Math.floor(W * 2.3 / 3.4); i++) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.155, 0.43), MAT.hazardK);
    blk.position.set(i * 3.4, 1.145, -W);
    scene.add(blk);
  }
  // 立杆警示灯
  for (let i = -4; i <= 4; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.9, 8), MAT.contSteel);
    pole.position.set(i * 9.5, 1.6, -W);
    scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    lamp.position.set(i * 9.5, 2.08, -W);
    scene.add(lamp);
  }

  /* ── 岸桥运行轨道：两条钢轨 + 枕木带，让"码头前沿"有地面逻辑 ── */
  const railMat = new THREE.MeshStandardMaterial({ color: 0x8d8f8c, roughness: 0.34, metalness: 0.82 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x2b2c29, roughness: 0.95, metalness: 0.03 });
  [-96, -116].forEach((rz) => {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W * 3.2, 0.06, 1.5), tieMat);
    bed.position.set(0, 0.03, rz); bed.receiveShadow = true; scene.add(bed);
    [-0.5, 0.5].forEach((off) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W * 3.2, 0.13, 0.13), railMat);
      rail.position.set(0, 0.1, rz + off); rail.castShadow = true; scene.add(rail);
    });
    // 轨枕
    for (let i = -30; i <= 30; i++) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 1.45), tieMat);
      tie.position.set(i * 2.2, 0.075, rz); scene.add(tie);
    }
  });

  /* ── 悬浮尘埃：换成码头灰，密度更高 ── */
  const dustGeo = new THREE.BufferGeometry();
  const N = 1400, dpos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * CFG.world * 2;
    dpos[i * 3 + 1] = Math.random() * 10;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * CFG.world * 2;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xc9c2b4, size: 0.024, transparent: true, opacity: 0.16,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(dust);
  scene.userData.dust = dust;

  return coverPoints;
}


/* ===================== 科幻化场景填充 ===================== */
let scifiRings = null;
function buildScifi() {
  const W = CFG.world;

  /* ── 天穹：星空 + 星云 + 气态行星 ── */
  const skyTex = canvasTex(1024, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.00, '#03060a');
    g.addColorStop(0.30, '#081120');
    g.addColorStop(0.46, '#12303f');
    g.addColorStop(0.52, '#17414f');
    g.addColorStop(0.60, '#080f13');
    g.addColorStop(1.00, '#04070a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) {
      const x = Math.random() * s, y = Math.random() * s * 0.46;
      const r = 60 + Math.random() * 200;
      const c = ['80,140,255', '120,90,220', '60,200,220'][i % 3];
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, `rgba(${c},.14)`);
      gg.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    // 气态行星
    const px = s * 0.22, py = s * 0.15, pr = s * 0.042;
    const pg = ctx.createRadialGradient(px - pr * 0.45, py - pr * 0.45, pr * 0.08, px, py, pr);
    pg.addColorStop(0, 'rgba(255,214,170,.95)');
    pg.addColorStop(0.55, 'rgba(190,120,84,.80)');
    pg.addColorStop(1, 'rgba(70,52,58,.55)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(px, py); ctx.rotate(-0.40);
    ctx.strokeStyle = 'rgba(255,214,178,.30)'; ctx.lineWidth = pr * 0.11;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.9, pr * 0.40, 0, 0, 7); ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * s, y = Math.random() * s * 0.58;
      const a = 0.12 + Math.random() * 0.88, r = Math.random() < 0.93 ? 1 : 2.2;
      ctx.fillStyle = `rgba(${200 + (Math.random() * 55) | 0},${222 + (Math.random() * 33) | 0},255,${a})`;
      ctx.fillRect(x, y, r, r);
    }
    const hg = ctx.createLinearGradient(0, s * 0.43, 0, s * 0.57);
    hg.addColorStop(0, 'rgba(40,200,255,0)');
    hg.addColorStop(0.5, 'rgba(66,214,255,.34)');
    hg.addColorStop(1, 'rgba(20,90,130,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, s * 0.43, s, s * 0.14);
  }, 1, 1, true);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  scene.add(dome);
  scene.background = null;
  scene.fog = new THREE.FogExp2(0x0c1720, 0.0072);

  /* ── 轨道环巨构 ── */
  scifiRings = new THREE.Group();
  const rMat = new THREE.MeshBasicMaterial({ color: 0x2f7e9d, transparent: true, opacity: 0.30, fog: false });
  const rMat2 = new THREE.MeshBasicMaterial({ color: 0x6fb8d8, transparent: true, opacity: 0.26, fog: false });
  const big = new THREE.Mesh(new THREE.TorusGeometry(238, 3.6, 6, 96), rMat);
  const big2 = new THREE.Mesh(new THREE.TorusGeometry(196, 1.1, 5, 96), rMat2);
  big.rotation.set(1.22, 0.2, 0.34); big2.rotation.set(1.28, 0.2, 0.34);
  scifiRings.add(big); scifiRings.add(big2);
  // 轨道环上的节点舱
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 16), new THREE.MeshBasicMaterial({ color: 0x2b4c5c, fog: false }));
    pod.position.set(Math.cos(a) * 238, Math.sin(a) * 238, 0);
    pod.rotation.z = a;
    const win = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.0, 12), new THREE.MeshBasicMaterial({ color: 0x7fe6ff, fog: false }));
    win.position.copy(pod.position); win.rotation.copy(pod.rotation);
    scifiRings.add(pod); scifiRings.add(win);
  }
  scifiRings.position.set(0, 105, -70);
  scene.add(scifiRings);

  /* ── 中央全息投射台 ── */
  const holo = new THREE.Group();
  const padBase = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 0.32, 40), MAT.alloyDark);
  padBase.position.y = 0.16; padBase.receiveShadow = true; holo.add(padBase);
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.075, 8, 60), MAT.emissiveCyan);
  padRing.rotation.x = Math.PI / 2; padRing.position.y = 0.32; holo.add(padRing);
  const padDisc = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), MAT.holo);
  padDisc.rotation.x = -Math.PI / 2; padDisc.position.y = 0.335; holo.add(padDisc);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 2.9, 7.0, 28, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x2fd8ff, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.y = 3.8; holo.add(beam);
  const haloGeo = new THREE.TorusGeometry(1.5, 0.028, 6, 48);
  for (let i = 0; i < 3; i++) {
    const h = new THREE.Mesh(haloGeo, MAT.holo);
    h.rotation.x = Math.PI / 2 + (i - 1) * 0.30;
    h.position.y = 3.2 + i * 0.55;
    h.userData.spin = 0.35 + i * 0.22;
    holo.add(h);
  }
  scene.add(holo);
  scene.userData.holoRings = holo.children.filter(c => c.userData.spin);

  /* ── 地面能量环与辐射光带 ── */
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(13, 0.075, 6, 96), MAT.holo);
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.y = 0.018; scene.add(floorRing);
  const floorRing2 = new THREE.Mesh(new THREE.TorusGeometry(26, 0.055, 6, 120), MAT.holo);
  floorRing2.rotation.x = -Math.PI / 2; floorRing2.position.y = 0.016; scene.add(floorRing2);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 13), MAT.holo);
    spoke.rotation.x = -Math.PI / 2; spoke.rotation.z = -a;
    spoke.position.set(Math.cos(a) * 6.5, 0.015, Math.sin(a) * 6.5);
    scene.add(spoke);
  }

  /* ── 围墙发光带 + 竖直光柱 ── */
  for (const sx of [-1, 1]) {
    const inZ = sx * (W - 0.78);      // 墙内表面
    const inX = sx * (W - 0.78);
    const gx = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.11, 0.14), MAT.emissiveCyan);
    gx.position.set(0, 3.02, inZ); scene.add(gx);
    const gz = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, W * 2), MAT.emissiveCyan);
    gz.position.set(inX, 3.02, 0); scene.add(gz);
    const gx2 = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.08, 0.12), MAT.holo);
    gx2.position.set(0, 5.40, sx * (W - 0.72)); scene.add(gx2);
    const gz2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, W * 2), MAT.holo);
    gz2.position.set(sx * (W - 0.72), 5.40, 0); scene.add(gz2);
  }
  // 墙角塔
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.44, 11, 8), MAT.alloyTrim);
    t.position.set(sx * (W - 1.2), 5.5, sz * (W - 1.2)); t.castShadow = true; scene.add(t);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 8), MAT.emissiveCyan);
    cap.position.set(sx * (W - 1.2), 11.1, sz * (W - 1.2)); scene.add(cap);
    const gl = new THREE.Sprite(glowMat || new THREE.SpriteMaterial({ color: 0x9fe8ff }));
    if (glowMat) { gl.material = glowMat; }
    gl.scale.set(3.2, 3.2, 1);
    gl.position.set(sx * (W - 1.2), 11.2, sz * (W - 1.2)); scene.add(gl);
  }

  /* ── 墙面全息告示牌 ── */
  const bbTex = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = 'rgba(3,16,24,.94)'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(60,200,240,.22)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 16; i++) {
      const p2 = i * s / 16;
      ctx.beginPath(); ctx.moveTo(p2, 0); ctx.lineTo(p2, s);
      ctx.moveTo(0, p2); ctx.lineTo(s, p2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120,240,255,.8)'; ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, s - 32, s - 32);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8ff2ff'; ctx.font = 'bold 58px monospace';
    ctx.fillText('SECTOR 07', s / 2, 150);
    ctx.fillStyle = '#ff9a3c'; ctx.font = 'bold 26px monospace';
    ctx.fillText('LIVE FIRE ZONE', s / 2, 200);
    ctx.fillStyle = 'rgba(170,238,255,.85)'; ctx.font = '19px monospace';
    ctx.fillText('UNAUTHORIZED UNITS WILL BE', s / 2, 300);
    ctx.fillText('TERMINATED ON SIGHT', s / 2, 330);
    for (let i = 0; i < 26; i++) {
      const w2 = 4 + Math.random() * 16;
      ctx.fillStyle = i % 3 ? 'rgba(120,235,255,.75)' : 'rgba(255,150,60,.8)';
      ctx.fillRect(40 + i * 17, 400, w2 - 4, 40);
    }
    ctx.fillStyle = 'rgba(150,230,255,.55)'; ctx.font = '16px monospace';
    ctx.fillText('// ORBITAL DEFENSE GRID // 00' + (Math.random() * 90 | 0), s / 2, 470);
  }, 1, 1, true);
  const bbMat = new THREE.MeshBasicMaterial({
    map: bbTex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  for (const [x, z, ry] of [[0, -W + 0.78, 0], [0, W - 0.78, Math.PI], [-W + 0.68, 0, Math.PI / 2], [W - 0.68, 0, -Math.PI / 2]]) {
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.0), bbMat);
    bb.position.set(x, 3.85, z); bb.rotation.y = ry; scene.add(bb);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.16, 0.2), MAT.alloyTrim);
    frame.position.set(x, 2.28, z); frame.rotation.y = ry; scene.add(frame);
    const frame2 = frame.clone(); frame2.position.y = 5.42; scene.add(frame2);
  }

  /* ── 反应堆塔（场地地标） ── */
  const reactor = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6.4, 42, 24), MAT.alloyDark);
  core.position.y = 21; reactor.add(core);
  for (let i = 0; i < 7; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(5.6 - i * 0.12, 0.22, 6, 40), MAT.emissiveCyan);
    band.rotation.x = Math.PI / 2; band.position.y = 4 + i * 5.6; reactor.add(band);
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 38, 0.35), MAT.emissiveCyan);
    strip.position.set(Math.cos(a) * 5.9, 21, Math.sin(a) * 5.9); reactor.add(strip);
  }
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.6, 16, 12), MAT.alloyTrim);
  spire.position.y = 50; reactor.add(spire);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), MAT.emissiveCyan);
  tip.position.y = 58; reactor.add(tip);
  reactor.position.set(-16, 0, -96);
  scene.add(reactor);
  const rGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMat ? glowMat.map : null, color: 0x9fe8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  rGlow.scale.set(26, 26, 1); rGlow.position.set(-16, 58, -96); scene.add(rGlow);

  /* ── 场地内能量柱 ── */
  for (const [x, z] of [[-22, -22], [22, -22], [-22, 22], [22, 22]]) {
    const py = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.52, 7.2, 10), MAT.alloyTrim);
    py.position.set(x, 3.6, z); py.castShadow = true; scene.add(py);
    for (let i = 0; i < 3; i++) {
      const rg = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20), MAT.holo);
      rg.rotation.x = Math.PI / 2; rg.position.set(x, 2.4 + i * 1.6, z); scene.add(rg);
    }
    colliders.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, h: 7.2 });
  }

  /* ── 远景浮空平台 ── */
  for (const [x, y, z, s2] of [[-90, 46, -150, 1], [120, 62, -170, 1.4], [-160, 34, 60, 0.9], [80, 52, 150, 1.2]]) {
    const plat = new THREE.Mesh(new THREE.BoxGeometry(26 * s2, 3.2, 26 * s2), new THREE.MeshBasicMaterial({ color: 0x101a22, fog: false }));
    plat.position.set(x, y, z); scene.add(plat);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(26.4 * s2, 0.5, 26.4 * s2), new THREE.MeshBasicMaterial({ color: 0x2a6f88, fog: false }));
    lip.position.set(x, y + 1.7, z); scene.add(lip);
    const lg = new THREE.Mesh(new THREE.BoxGeometry(20 * s2, 0.45, 0.5), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, fog: false }));
    lg.position.set(x, y - 1.8, z + 13 * s2); scene.add(lg);
  }
}

/* 场景动态元素 */
function updateScifi(dt) {
  if (scifiRings) scifiRings.rotation.y += dt * 0.012;
  const hr = scene.userData.holoRings;
  if (hr) for (const h of hr) { h.rotation.z += dt * h.userData.spin; }
}

/* ===================== 灯光 ===================== */
/* 三区分光：低角度黄昏 key（长阴影、暖调） + 天光 fill（冷） + 背侧 rim（勾轮廓）。
   码头是黄昏阴天，太阳压得很低，主光和天光的色温必须拉开，画面才不会平。 */
const sun = new THREE.DirectionalLight(0xffc08a, 2.32);
sun.position.set(46, 28, 44);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 190;
const sc = 62;
sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0x9db6cc, 0x2a251f, 0.58);
scene.add(hemi);

/* 正面补光：只补朝向玩家的那面，避免角色逆光成纯剪影 */
const fill = new THREE.DirectionalLight(0xa8c4dd, 0.24);
fill.position.set(-38, 16, 44);
scene.add(fill);

/* 背侧轮廓光：把集装箱顶沿和角色肩线勾出来 */
const rim = new THREE.DirectionalLight(0xffd9ac, 0.72);
rim.position.set(-24, 22, -78);
scene.add(rim);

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
/* 环境层：海面低涌 + 风 + 远处港口机械。整体压在很低的音量，
   目的是把"静音 Demo"的塑料感去掉——FPS 的一半体感在听觉。 */
let ambStarted = false, stepAcc = 0;
function startAmbient() {
  if (!actx || ambStarted) return;
  ambStarted = true;
  const master = actx.createGain();
  master.gain.value = 0.62;
  master.connect(actx.destination);

  const sea = actx.createBufferSource();
  sea.buffer = noiseBuffer(5); sea.loop = true;
  const seaLp = actx.createBiquadFilter(); seaLp.type = 'lowpass'; seaLp.frequency.value = 460;
  const seaG = actx.createGain(); seaG.gain.value = 0.030;
  const seaLfo = actx.createOscillator(); seaLfo.frequency.value = 0.085;
  const seaLfoG = actx.createGain(); seaLfoG.gain.value = 0.019;
  seaLfo.connect(seaLfoG); seaLfoG.connect(seaG.gain);
  sea.connect(seaLp); seaLp.connect(seaG); seaG.connect(master);
  sea.start(); seaLfo.start();

  const wind = actx.createBufferSource();
  wind.buffer = noiseBuffer(6); wind.loop = true;
  const windBp = actx.createBiquadFilter(); windBp.type = 'bandpass'; windBp.frequency.value = 620; windBp.Q.value = 0.6;
  const windG = actx.createGain(); windG.gain.value = 0.011;
  wind.connect(windBp); windBp.connect(windG); windG.connect(master);
  wind.start();

  // 港口机械：低频闷响偶尔从远处传来
  setInterval(() => {
    if (!actx || actx.state !== 'running') return;
    if (Math.random() > 0.45) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = 112 + Math.random() * 44;
    const t0 = actx.currentTime;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.019, t0 + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0007, t0 + 1.5);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 1.6);
  }, 3200);
}
function sfxStep(run) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 760;
  o.type = 'triangle';
  o.frequency.setValueAtTime((run ? 88 : 70) + Math.random() * 12, actx.currentTime);
  g.gain.setValueAtTime(run ? 0.055 : 0.040, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0005, actx.currentTime + 0.14);
  o.connect(f); f.connect(g); g.connect(actx.destination);
  o.start(); o.stop(actx.currentTime + 0.15);
}

function sfxHit(head) { sfxTone(head ? 1450 : 720, 0.10, 0.16, 'square'); }
function sfxHurt() { sfxTone(150, 0.22, 0.18, 'sawtooth'); }
function sfxClick() { sfxTone(320, 0.05, 0.08, 'square'); }
/* 手雷爆炸：低频冲击 + 噪声爆裂 + 余响 */
function sfxBoom() {
  if (!actx) return;
  const t = actx.currentTime;
  const src = actx.createBufferSource(); src.buffer = noiseBuffer(0.55);
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400, t);
  lp.frequency.exponentialRampToValueAtTime(180, t + 0.5);
  const g = actx.createGain();
  g.gain.setValueAtTime(0.85, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
  src.connect(lp).connect(g).connect(actx.destination);
  src.start(t); src.stop(t + 0.9);
  // 次低频冲击
  const o = actx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(28, t + 0.45);
  const og = actx.createGain();
  og.gain.setValueAtTime(0.7, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
  o.connect(og).connect(actx.destination); o.start(t); o.stop(t + 0.6);
}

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
let nadeMode = false;          // 是否手持投掷物
let nadeVM = null;             // 投掷物视角模型
let throwing = false, throwT = 0, nadeReleased = true;
let primaryIdx = 0;            // 上一次使用的主武器索引
let shakeT = 0, shakeAmt = 0;  // 爆炸震屏
const NADE_IDLE = { recoil: 0, reloading: false, rt: 0, mag: 0, reserve: 0, cd: 0 };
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
    // 掩体节拍：缩回 → 探头开火窗口 → 缩回，让行为可读
    this.suppress = 0;
    this.role = 'bound';
    this.pairT = 3 + Math.random() * 3;
    this.postureT = 0.8 + Math.random() * 1.2;
    this.peeking = false;
    this.crouchV = 0;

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
            // 面罩改成深色镀膜镜片 + 极弱冷光反射，不再是"白色发光鬼脸"
            o.material = o.material.clone();
            o.material.color = new THREE.Color(0x0b1016);
            o.material.emissive = new THREE.Color(0x1b6c86);
            o.material.emissiveIntensity = 0.30;
            o.material.roughness = 0.09;
            o.material.metalness = 0.75;
            o.material.envMapIntensity = 1.1;
          }
        }
      });
      this.group.add(this.model);
      // operator.glb 原生就是 +Z 朝前，与 group 前向一致，不需要翻转
      // （soldier.glb 是 -Z 朝前才需要转 180°，换模型时这行最容易踩坑）
      this.model.rotation.y = 0;
      // 骨骼索引（去掉 mixamorig 前缀）
      this.bones = {};
      this.model.traverse(o => {
        if (o.isBone) this.bones[o.name.replace('mixamorig', '')] = o;
      });
      // 扫描模型的 bind pose 不是零旋转（Hips 自带 -0.33 前倾、四肢是 A-pose），
      // 直接 rotation.set 等于把骨骼按回零位，会缩脖、仰头、僵直。
      // 存下 rest，所有姿态都做成"在 rest 之上叠加增量"。
      this.restQ = {};
      this.model.traverse(o => {
        if (o.isBone) this.restQ[o.name.replace('mixamorig', '')] = o.quaternion.clone();
      });
      // operator.glb 用 Unity Mecanim 命名，与 Mixamo 只差三处，补别名即可复用整套动画层
      (function alias(B) {
        if (B.Spine01 && !B.Spine1) B.Spine1 = B.Spine01;
        if (B.Spine02 && !B.Spine2) B.Spine2 = B.Spine02;
        if (B.neck && !B.Neck) B.Neck = B.neck;
        if (!B.Neck && B.Head) B.Neck = B.Head;
      })(this.bones);
      // 动画：全部改为程序化驱动（步态 IK + 瞄准层），不留 Mixamo 旧 clip
      this.gait = Math.random();
      // 扫描模型自带 walk/run：站姿与步态交给美术调过的 clip，程序化层只负责瞄准与受击
      this.mixer = null;
      if (soldierClips && soldierClips.length) {
        const cw = soldierClips.find(c => c.name === 'Walk') || soldierClips[0];
        const cr = soldierClips.find(c => c.name === 'Run') || cw;
        this.mixer = new THREE.AnimationMixer(this.model);
        this.actW = this.mixer.clipAction(cw); this.actR = this.mixer.clipAction(cr);
        this.actW.play(); this.actR.play();
        this.actW.weight = 1; this.actR.weight = 0;
        this.actW.time = 0.02; this.actR.time = 0;
        this.mixer.update(0);
        this.walkRate = soldierClips.__wr || 1;
      }
      this.vel = new THREE.Vector3();
      this.bobY = 0;
      this.ankleY = 0.135 * s;
      this.actions = {};
      // 手持枪械：直接挂到模型骨骼根上，用模型本地坐标系（前向 -Z，枪口天然朝前）
      const gun = buildEnemyGun();
      // 枪管在 gun 局部是 -Z，模型前向是 +Z，所以整枪转 180° 并挪到身前
      // ADS 抵肩：枪托落在右肩窝（y 抬到锁骨的 1.42），枪身略微内收，
      // 平端戒备的姿势看着像巡逻，抵肩才是"正在交战"
      gun.position.set(0.15, 1.395, 0.335);
      gun.rotation.set(0, Math.PI - 0.075, 0);
      gun.scale.setScalar(1.42);
      this.gun = gun;
      this.group.add(gun);   // 挂在 group 上：跟着身体朝向走，不受骨骼蒙皮影响
      this.gunTip = new THREE.Object3D();
      this.gunTip.position.set(0, 0.012, -0.60);
      gun.add(this.gunTip);
      this.buildGear();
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
    // 命中盒：按 operator.glb 实测体型校准（身高 1.82，肩宽 0.44，胸厚 0.26）
    // 旧值按 Halo 机甲那套宽肩大头盔写，套在写实步兵上会出现"打空了也算中"和"打中头不算头"
    const hbMat = new THREE.MeshBasicMaterial({ visible: false });
    this.headBox = new THREE.Mesh(new THREE.SphereGeometry(0.125 * s, 8, 6), hbMat);
    this.headBox.position.y = 1.585 * s;
    this.headBox.userData = { enemy: this, part: 'head' };
    this.group.add(this.headBox);

    // 躯干：覆盖胯上沿到锁骨（0.82~1.56），宽度收到真实肩宽
    this.bodyBox = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.74 * s, 0.27 * s), hbMat.clone());
    this.bodyBox.position.y = 1.19 * s;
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

  /* 战术装具：光是一个裸机甲壳子会立刻暴露"借来的素材"，
     背包/弹匣袋/护膝/绑带这些配饰才是让人信"这是个兵"的东西。全部挂在模型本地坐标里 */
  buildGear() {
    if (!MAT.gear) {
      // 注意：r128 里 hex 颜色不会自动转线性，配合 sRGB 输出会整体发白，必须手动转
      const lin = (h) => new THREE.Color(h).convertSRGBToLinear();
      MAT.gear = new THREE.MeshLambertMaterial({ color: lin(0x3b3f35) });
      MAT.gearDark = new THREE.MeshLambertMaterial({ color: lin(0x24271f) });
      MAT.strap = new THREE.MeshLambertMaterial({ color: lin(0x1a1c17) });
      MAT.buckle = new THREE.MeshLambertMaterial({ color: lin(0x55585a) });
    }
    const G = new THREE.Group();
    // gear 的坐标是按旧模型（前向 -Z）写的：+Z 当背后。operator.glb 前向 +Z，整组转 180° 对齐
    G.rotation.y = Math.PI;
    const box = (w, h, d, mat, x, y, z, rx, ry, rz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
      m.castShadow = true; G.add(m); return m;
    };
    // —— 背包：主仓 + 顶包 + 侧袋 + 捆扎带
    box(0.30, 0.36, 0.15, MAT.gear, 0, 1.20, 0.175);
    box(0.24, 0.12, 0.13, MAT.gearDark, 0, 1.38, 0.16);
    box(0.075, 0.16, 0.10, MAT.gearDark, -0.185, 1.16, 0.155);
    box(0.075, 0.16, 0.10, MAT.gearDark, 0.185, 1.16, 0.155);
    box(0.315, 0.022, 0.162, MAT.strap, 0, 1.28, 0.176);
    box(0.315, 0.022, 0.162, MAT.strap, 0, 1.11, 0.176);
    // —— 肩带：从肩翻到腋下
    box(0.055, 0.30, 0.028, MAT.strap, -0.115, 1.32, 0.055, 0.22, 0, 0.10);
    box(0.055, 0.30, 0.028, MAT.strap, 0.115, 1.32, 0.055, 0.22, 0, -0.10);
    // —— 头盔后侧配重 + 天线（扫描模型没有这些，靠它补一点剪影）
    box(0.105, 0.05, 0.05, MAT.gearDark, 0.058, 1.655, 0.085);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.19, 6), MAT.strap);
    ant.position.set(0.098, 1.75, 0.09); ant.rotation.z = -0.15; G.add(ant);
    this.model.add(G);
    this.gear = G;
  }


  applyCombatPose(dt) {
    const B = this.bones;
    if (!B || !B.RightArm) return;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    // 步频跟随实际移动速度，否则会滑步；站立时冻结在双脚并拢的中立帧
    if (this.mixer) {
      if (sp < 0.18) {
        this.mixer.setTime(0.02);
      } else {
        const k = THREE.MathUtils.clamp((sp - 1.6) / 2.6, 0, 1);
        this.actW.weight = 1 - k; this.actR.weight = k;
        this.mixer.update(dt * (0.55 + sp * 0.30));
      }
    }
    // 受击抖动与开火后坐：在动画姿态上乘一个增量，不能直接覆写欧拉角
    const rk = this.recoilKick || 0;
    const hit = this.hitT > 0 ? Math.min(1, this.hitT / 0.28) : 0;
    if (rk || hit) {
      const bump = (b, ax, ay, az) => {
        if (!b) return;
        _poseE.set(ax, ay, az, 'XYZ'); _poseQ.setFromEuler(_poseE);
        b.quaternion.multiply(_poseQ);
      };
      bump(B.Spine2, -rk * 0.06 + hit * 0.22, hit * 0.16, 0);
      bump(B.Head, rk * 0.04 - hit * 0.18, -hit * 0.14, 0);
    }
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
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);  // operator.glb 前向是 +Z
    const sr = B.RightArm.getWorldPosition(new THREE.Vector3());
    const sl = B.LeftArm.getWorldPosition(new THREE.Vector3());
    // ADS 的肘位：右肘抬起外张并后收（枪托贴肩），左肘下垂内收托住护木。
    // 用平端的 pole 会让两条手臂都直直压向地面，怎么调枪都像"拎着"
    ikArm(B.RightArm, B.RightForeArm, B.RightHand, grip,
      sr.clone().addScaledVector(right, 0.52).addScaledVector(up, -0.16).addScaledVector(fwd, -0.34));
    ikArm(B.LeftArm, B.LeftForeArm, B.LeftHand, fore,
      sl.clone().addScaledVector(right, -0.28).addScaledVector(up, -0.56).addScaledVector(fwd, -0.08));
    // 抵肩时头往枪身那边沉一点，贴腮才有交战感
    if (B.Head && B.Neck) {
      _poseE.set(0.13, 0.05, 0, 'XYZ'); _poseQ.setFromEuler(_poseE);
      B.Head.quaternion.multiply(_poseQ);
    }
  }

  /* 程序化步态：支撑脚钉在地面不打滑，横移时上半身仍朝目标——这就是 strafe 的效果 */
  solveLegs(dt) {
    const B = this.bones;
    if (!B || !B.LeftUpLeg || !B.RightUpLeg || !B.LeftFoot || !B.RightFoot) return;
    if (this.mixer) { this.model.position.y = 0; return; }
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
    if (Math.random() < acc) { damagePlayer(this.t.dmg * (dist > 18 ? 0.7 : 1)); suppress = Math.min(1, suppress + 0.30); }
    else suppress = Math.min(1, suppress + 0.20);
  }

  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      // 倒地
      this.group.rotation.z = Math.min(Math.PI / 2, this.group.rotation.z + dt * 4.2);
      this.group.position.y = Math.max(-0.25, this.group.position.y - dt * 0.35);
      if (this.deadT > 10 && this.group.visible) { this.group.visible = false; this.gone = true; }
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
    if (this.state !== 'cover') {
      this.state = dist < 30 ? 'chase' : 'patrol';
      this.peeking = false;
      this.crouchV += (0 - this.crouchV) * Math.min(1, dt * 5.0);
    }

    if (this.state === 'cover') {
      const ct = this.coverTarget;
      if (ct) {
        const d = ct.distanceTo(this.pos);
        if (d > 0.7) {
          this.pos.lerp(ct, Math.min(1, this.t.speed * 1.15 * dt / Math.max(d, 0.1)));
          moving = true;
        } else {
          this.postureT -= dt;
          if (this.postureT <= 0) {
            this.peeking = !this.peeking;
            this.postureT = this.peeking ? (0.85 + Math.random() * 0.65) : (1.5 + Math.random() * 1.8 + this.suppress * 2.8);
            if (this.peeking) this.attackCd = 0;
          }
          this.crouchV += ((this.peeking ? 0 : 1) - this.crouchV) * Math.min(1, dt * 6.5);
          this.group.rotation.y = Math.atan2(dir.x, dir.z);
          if (this.peeking && this.attackCd <= 0 && dist < this.t.range) {
            this.fireAtP(dist); this.attackCd = this.t.cd;
          }
          if (this.coverTimer <= 0) { this.state = 'chase'; this.peeking = false; }
        }
      } else this.state = 'chase';
    } else if (this.state === 'chase') {
      // 双人协同：一人原地压制、一人前出占据更近的掩体，几秒后交换
      this.pairT -= dt;
      if (this.pairT <= 0) { this.role = this.role === 'base' ? 'bound' : 'base'; this.pairT = 4.5 + Math.random() * 2.5; }
      const push = this.role === 'bound' ? 1.35 : 0.22;
      if (dist > 12) {
        this.pos.addScaledVector(dir, this.t.speed * push * dt); moving = true;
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

    this.suppress = Math.max(0, this.suppress - dt * 0.52);
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -CFG.world + 2, CFG.world - 2);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -CFG.world + 2, CFG.world - 2);
    // 与掩体/集装箱做圆形碰撞，避免身体插进箱体
    const fixed = resolveBody(this.pos.x, this.pos.z, 0.52);
    this.pos.x = fixed[0]; this.pos.z = fixed[1];
    this.group.position.x = this.pos.x;
    this.group.position.z = this.pos.z;
    this.group.position.y = -0.44 * this.crouchV;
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
  // 敌人枪用哑光版本：共享材质 metalness .95 在夕阳直射下会过曝成白条
  if (!buildEnemyGun._m) {
    const lg = (h) => new THREE.Color(h).convertSRGBToLinear();
    const mm2 = new THREE.MeshLambertMaterial({ color: lg(0x3a3d3a) });
    const ms2 = new THREE.MeshLambertMaterial({ color: lg(0x5a5d5a) });
    const mp2 = new THREE.MeshLambertMaterial({ color: lg(0x2a2e33) });
    buildEnemyGun._m = { metal: mm2, steel: ms2, poly: mp2 };
  }
  const EM = buildEnemyGun._m;
  // 机匣
  g.add(part(0.052, 0.078, 0.30, 0.006, EM.metal, 0, 0, -0.02));
  // 弹匣（向下略前倾）
  const mag = part(0.045, 0.12, 0.062, 0.006, EM.poly, 0, -0.095, -0.03);
  mag.rotation.x = 0.17; g.add(mag);
  // 护木：左手抓这里
  g.add(part(0.046, 0.058, 0.20, 0.007, EM.poly, 0, 0.004, -0.27));
  // 枪管
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 10), EM.steel);
  b.rotation.x = Math.PI / 2; b.position.set(0, 0.012, -0.47); g.add(b);
  // 消焰器
  const mz = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.05, 10), EM.steel);
  mz.rotation.x = Math.PI / 2; mz.position.set(0, 0.012, -0.575); g.add(mz);
  // 枪托
  g.add(part(0.04, 0.062, 0.17, 0.008, EM.poly, 0, -0.012, 0.155));
  // 握把
  const gp = part(0.038, 0.092, 0.05, 0.008, EM.poly, 0, -0.062, 0.075);
  gp.rotation.x = -0.30; g.add(gp);
  // 机械瞄具
  g.add(part(0.026, 0.024, 0.05, 0.004, EM.steel, 0, 0.055, -0.02));
  g.add(part(0.022, 0.03, 0.02, 0.003, EM.steel, 0, 0.045, -0.34));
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
const _poseQ = new THREE.Quaternion();
const _poseE = new THREE.Euler();
const COMBAT_POSE = {
  // operator.glb 的 bind pose 自带 Hips -0.33 / Spine02 +0.40 的前倾，
  // 这里先把它抵消成直立，再叠持枪含胸的增量
  Hips: [0.33, 0, 0],
  Spine2: [-0.36, -0.30, 0],
  Spine1: [0, 0, 0],
  Head: [-0.05, 0.10, 0],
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

  if (move.lengthSq() > 0 && player.onGround) {
    stepAcc += speed * dt;
    if (stepAcc > (sprinting ? 1.72 : (crouching ? 1.35 : 1.12))) { stepAcc = 0; sfxStep(sprinting); }
  }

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

  suppress = Math.max(0, suppress - dt * 0.40);
  const sFx = document.getElementById('suppressFx');
  if (sFx) sFx.style.opacity = (suppress * 0.62).toFixed(3);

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

  // 爆炸震屏
  if (shakeT > 0) {
    shakeT -= dt;
    const a = Math.max(0, shakeT) * shakeAmt * 0.055;
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a;
    camera.position.z += (Math.random() - 0.5) * a * 0.6;
    camera.rotateZ((Math.random() - 0.5) * a * 0.55);
    camera.rotateX((Math.random() - 0.5) * a * 0.35);
  }

  const stanceEl = document.getElementById('stance');
  if (stanceEl) stanceEl.style.opacity = crouching ? '1' : '0';

  // 机瞄 FOV（投掷状态不机瞄）
  const w = WEAPONS[curIdx];
  const targetFov = (ads && !nadeMode) ? w.adsFov : 78;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
  camera.updateProjectionMatrix();

  // 视角模型位置
  const wm = nadeMode ? nadeVM : weaponModels[w.id];
  if (wm) {
    const aiming = ads && !nadeMode;
    const goal = aiming ? wm.userData.adsPos : wm.userData.hipPos;
    const moving = move.lengthSq() > 0;
    bobT += dt * (moving ? (sprinting ? 13 : 8.5) : 1.6);
    const bobAmt = aiming ? 0.0012 : (moving ? 0.011 : 0.0035);
    const st = nadeMode ? NADE_IDLE : wState[curIdx];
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
    // 换弹：整枪下压、收向身体中间，最后抬回
    let reloadDip = 0;
    if (st.reloading) {
      const p = Math.min(1, Math.max(0, 1 - st.rt / (st.rdur || 1)));
      reloadDip = Math.min(1, p * 6) * (1 - Math.max(0, (p - 0.86) / 0.14));
      vmTmp.y += 0.050 * reloadDip;
      vmTmp.x -= 0.040 * reloadDip;
      vmTmp.z += 0.030 * reloadDip;
    }
    vmRoot.position.lerp(vmTmp, Math.min(1, dt * 14));
    vmRoot.rotation.x = st.recoil * 0.11 + Math.sin(bobT * 0.5) * 0.004 + (1 - pull) * 0.10 + reloadDip * 0.09;
    vmRoot.rotation.z = aiming ? 0 : Math.sin(bobT * 0.5) * 0.006;
    // 摆头
    swayX += (-mouseDX * 0.00055 - swayX) * Math.min(1, dt * 9);
    swayY += (mouseDY * 0.00055 - swayY) * Math.min(1, dt * 9);
    vmRoot.rotation.y = swayX * 1.6 + 0.06;   // 基础偏转：枪托甩到画面右下、枪口收向准心

    // 投掷挥臂：后引 → 挥出 → 收回（出手点在 0.26s）
    if (nadeMode && nadeVM) {
      const hg = nadeVM.userData.handG;
      const sm = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
      const t = throwing ? throwT : 0;
      const back = sm(t / 0.24) * (1 - sm((t - 0.26) / 0.16));
      const fwd = sm((t - 0.24) / 0.13) * (1 - sm((t - 0.42) / 0.45));
      hg.position.set(0, -0.020 * back + 0.028 * fwd, 0.032 * back - 0.055 * fwd);
      hg.rotation.set(0.26 * back - 0.42 * fwd, -0.10 * fwd, 0.10 * back);
    }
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
  if (nadeMode) return;
  const st = currentWeaponState(), w = WEAPONS[curIdx];
  if (st.reloading || st.mag >= w.magSize || st.reserve <= 0) return;
  st.rdur = w.id === 'sr' ? 2.6 : w.id === 'smg' ? 1.7 : w.id === 'pistol' ? 1.35 : 2.0;
  st.reloading = true; st.rt = st.rdur;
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
  const spread = (ads ? w.spread * 0.25 : w.spread) * (1 + suppress * 1.5);
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (spread > 0) {
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.normalize();
  }
  raycaster.set(camera.position, dir);
  raycaster.far = 200;
  addSuppressNear(dir, camera.position);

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

function addSuppressNear(dir, origin) {
  for (const e of enemies) {
    if (!e.alive) continue;
    _supV.set(e.pos.x - origin.x, 0, e.pos.z - origin.z);
    const proj = _supV.x * dir.x + _supV.z * dir.z;
    if (proj < 2 || proj > 48) continue;
    const px = _supV.x - dir.x * proj, pz = _supV.z - dir.z * proj;
    const perp = Math.sqrt(px * px + pz * pz);
    if (perp < 1.75) e.suppress = Math.min(1, e.suppress + 0.32 * (1 - perp / 1.75));
  }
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
  const w = WEAPONS[curIdx];
  if (nadeMode) {
    $('ammo-mag').textContent = NADE.count;
    $('ammo-res').textContent = '枚';
    $('weapon-name').textContent = SLOT_NAMES[2] + ' · ' + NADE.name;
    $('reload-hint').textContent = NADE.count > 0 ? '左键投掷' : '手雷已用尽';
    $('reload-hint').style.opacity = 1;
    updateLoadoutHUD();
    return;
  }
  const st = currentWeaponState();
  $('ammo-mag').textContent = st.mag;
  $('ammo-res').textContent = '/' + st.reserve;
  $('weapon-name').textContent = SLOT_NAMES[w.slot === 'secondary' ? 1 : 0] + ' · ' + w.name;
  $('reload-hint').textContent = '按 R 换弹';
  $('reload-hint').style.opacity = (st.mag === 0 && !st.reloading) ? 1 : 0;
  updateLoadoutHUD();
}

/* 右下角三槽位面板：主武器 / 副武器 / 投掷武器 */
function updateLoadoutHUD() {
  const box = $('loadout');
  if (!box) return;
  const cur = nadeMode ? 2 : (WEAPONS[curIdx].slot === 'secondary' ? 1 : 0);
  const rows = box.querySelectorAll('.slot');
  rows.forEach((r, i) => r.classList.toggle('on', i === cur));
  const p = WEAPONS[primaryIdx];
  box.querySelector('[data-txt="0"]').textContent = p.name;
  box.querySelector('[data-txt="1"]').textContent = WEAPONS[SECONDARY_IDX].name;
  box.querySelector('[data-txt="2"]').textContent = NADE.name + ' ×' + NADE.count;
}

function setViewModel(id) {
  Object.values(weaponModels).forEach(m => m.visible = false);
  if (nadeVM) nadeVM.visible = false;
  if (id === 'nade') {
    if (!nadeVM) return;
    nadeVM.visible = true;
    nadeVM.userData.nade.visible = NADE.count > 0;
    return;
  }
  const m = weaponModels[id];
  if (m) m.visible = true;
}

function switchWeapon(i, silent) {
  if (i < 0 || i >= WEAPONS.length) return;
  if (i === curIdx && !nadeMode) return;
  const st = wState[i];
  st.reloading = false;
  const prev = weaponModels[WEAPONS[curIdx].id];
  if (prev) resetReloadPose(prev);
  curIdx = i;
  nadeMode = false;
  if (WEAPONS[i].slot === 'primary') primaryIdx = i;
  setViewModel(WEAPONS[i].id);
  st.cd = Math.max(st.cd, 0.18);
  updateAmmoHUD();
  if (!silent) sfxClick();
}

/* 切槽：0 主武器（重复按在同一槽内轮换型号） / 1 副武器 / 2 投掷武器 */
function selectSlot(slot) {
  if (!started || dead || !player.alive) return;
  if (slot === 0) {
    if (!nadeMode && WEAPONS[curIdx].slot === 'primary') {
      const k = PRIMARY_IDX.indexOf(curIdx);
      switchWeapon(PRIMARY_IDX[(k + 1) % PRIMARY_IDX.length]);
    } else {
      switchWeapon(primaryIdx);
    }
  } else if (slot === 1) {
    switchWeapon(SECONDARY_IDX);
  } else {
    enterNadeMode();
  }
}

function enterNadeMode() {
  if (nadeMode) return;
  if (NADE.count <= 0) { sfxTone(140, 0.09, 0.05, 'square'); updateAmmoHUD(); return; }
  if (throwing) return;
  const st = currentWeaponState();
  st.reloading = false;
  const m = weaponModels[WEAPONS[curIdx].id];
  if (m) resetReloadPose(m);
  nadeMode = true;
  setViewModel('nade');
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
  if (e.code === 'Digit1') selectSlot(0);
  if (e.code === 'Digit2') selectSlot(1);
  if (e.code === 'Digit3') selectSlot(2);
  if (e.code === 'KeyG') selectSlot(2);
  if (e.code === 'KeyQ') selectSlot(nadeMode || WEAPONS[curIdx].slot === 'primary' ? 1 : 0);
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
  const cur = nadeMode ? 2 : (WEAPONS[curIdx].slot === 'secondary' ? 1 : 0);
  const next = (cur + (e.deltaY > 0 ? 1 : -1) + 3) % 3;
  selectSlot(next);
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
  try { startAmbient(); } catch (e) {}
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
    const sky = canvasTex(512, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#14202c');
      g.addColorStop(0.24, '#25384b');
      g.addColorStop(0.40, '#4d5a6a');
      g.addColorStop(0.475, '#94806d');
      g.addColorStop(0.52, '#6b6660');
      g.addColorStop(1, '#3a3630');
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
      // 层积云：越靠地平线越密越暖，水平压扁成层状
      const band = s * 0.47;
      for (let i = 0; i < 260; i++) {
        const y = Math.pow(Math.random(), 1.3) * band;
        const w = 55 + Math.random() * 260;
        const h = 6 + Math.random() * 24;
        const x = Math.random() * s;
        const t = y / band;
        const br = 0.5 + Math.random() * 0.5;
        const r = Math.round(118 + 92 * t * br), gg = Math.round(112 + 66 * t * br), bl = Math.round(112 + 34 * t * br);
        ctx.globalAlpha = 0.12 + Math.random() * 0.19;
        ctx.fillStyle = 'rgb(' + r + ',' + gg + ',' + bl + ')';
        ctx.beginPath();
        ctx.ellipse(x, y, w / 2, Math.max(2, h / 2), 0, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // 地平线暖光带
      const hg = ctx.createLinearGradient(0, s * 0.40, 0, s * 0.52);
      hg.addColorStop(0, 'rgba(255,170,100,0)');
      hg.addColorStop(0.62, 'rgba(255,186,120,0.52)');
      hg.addColorStop(1, 'rgba(255,150,84,0)');
      ctx.fillStyle = hg; ctx.fillRect(0, s * 0.40, s, s * 0.13);
    }, 1, 1, true);
    scene.background = sky;
    scene.fog = new THREE.FogExp2(0x33465a, 0.009);
    pmrem.dispose();
  }, undefined, () => {
    assetsOK = false;
    showWarn('HDRI 环境光照加载失败，使用基础光照。');
  });

  // 士兵模型：换成 grab3d 的 CC0 写实步兵（数字迷彩 / 头盔 / 板载具 / 护膝 / 战术靴，
  // 800k 面 4K 贴图的骨骼绑定版本）。原来是 Halo 风格的白陶瓷机甲，贴图再怎么画也救不回来。
  gltfLoader.load('assets/models/operator.glb', gltf => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    // SkinnedMesh 的 geometry bbox 是绑定前的（0.018 尺度），真实身高要按骨骼最高点算
    let topY = 0;
    root.traverse(o => {
      if (o.isBone) topY = Math.max(topY, o.getWorldPosition(new THREE.Vector3()).y);
    });
    root.scale.setScalar(1.82 / Math.max(0.0001, topY));
    root.traverse(o => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(mm => {
          mm.envMapIntensity = 0.58;
          // baseColorFactor 是乘在贴图上的：压低会把迷彩对比度一起抹平，只做极轻微去黄
          if (mm.color) mm.color.setRGB(0.90, 0.94, 0.86);
          mm.roughness = 0.62;
          mm.metalness = 0.10;
          // 各向异性过滤：默认 1 在斜视角下把 4K 贴图糊成一片，是"粗糙"的主因
          const maxAniso = (renderer && renderer.capabilities) ? renderer.capabilities.getMaxAnisotropy() : 8;
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach(k => {
            if (mm[k]) { mm[k].anisotropy = maxAniso; mm[k].needsUpdate = true; }
          });
          // 法线强度提一点，让口袋、织带、护膝的凹凸在斜光下立起来
          if (mm.normalMap && mm.normalScale) mm.normalScale.set(1.35, 1.35);
          // 菲涅尔边缘光：暗场里靠它把轮廓从集装箱上切出来
          mm.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <output_fragment>',
              [
                'float rimF = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.1);',
                'float rimUp = clamp(normal.y * 0.30 + 0.70, 0.0, 1.0);',
                'outgoingLight += vec3(0.95, 0.58, 0.31) * rimF * rimUp * 1.75;',
                '#include <output_fragment>',
              ].join('\n')
            );
          };
          mm.customProgramCacheKey = () => 'enemy-rim-op3';
          mm.needsUpdate = true;
        });
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    soldierProto = root;
    // 新模型只有 walk/run 两条 clip，且是 Unity Mecanim 命名（Spine01/Spine02/neck）
    const clipMap = {};
    gltf.animations.forEach(c => { clipMap[c.name.toLowerCase()] = c; });
    if (clipMap.walk) clipMap.walk.name = 'Walk';
    if (clipMap.run) clipMap.run.name = 'Run';
    soldierClips = gltf.animations.slice();
    if (clipMap.walk) soldierClips.push(clipMap.walk.clone());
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
let gradePass = null;
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uRes;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      // 镜头色差：越靠边越明显，轻微即可，过头就是手游滤镜
      float ca = r2 * 0.007;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + d * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - d * ca).b;
      // 转角暗角，把注意力压回画面中心
      float vig = smoothstep(1.05, 0.30, length(d));
      col *= mix(0.82, 1.0, vig);
      // 轻度去饱和 + 提对比：保留迷彩和装备本来的颜色层次，不要压成一片灰
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.945);
      col = (col - 0.5) * 1.08 + 0.5;
      // 轻度 USM 锐化：抵消 4 采样双线性和颗粒带来的"糊"，这是清晰度最直接的一刀
      vec2 px = 1.0 / max(uRes, vec2(1.0));
      vec3 n1 = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
      vec3 n2 = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
      vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
      vec3 n4 = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
      vec3 blur = (n1 + n2 + n3 + n4) * 0.25;
      col += (col - blur) * 0.34;
      // 胶片颗粒：比之前轻一半，避免细密噪点吃掉贴图细节
      float n = fract(sin(dot(vUv * uRes + uTime * 31.7, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * 0.016;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

function setupPost() {
  composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  bloomPass = new THREE.UnrealBloomPass(
    new THREE.Vector2(innerWidth, innerHeight), 0.30, 0.55, 1.05);
  composer.addPass(bloomPass);
  gradePass = new THREE.ShaderPass(GradeShader);
  gradePass.uniforms.uRes.value.set(innerWidth, innerHeight);
  composer.addPass(gradePass);
}

/* ===================== 启动 ===================== */
function startGame() {
  if (sceneBuilt) return;   // 防止 manager.onLoad 与手动调用重入
  sceneBuilt = true;
  // 清理场景中原有敌人
  buildWeapons();
  coverPoints = buildYard();
  spawnEnemies();
  setupPost();

  $('loading').classList.add('hide');
  setTimeout(() => $('loading').classList.add('none'), 620);
  updateAmmoHUD();
  updateLoadoutHUD();
  animate();
}

function buildWeapons() {
  WEAPONS.forEach((w, i) => {
    const m = weaponBuilders[w.id]();
    const hands = buildHands(w.id);
    m.userData.leftArm = hands.userData.leftArm;
    m.userData.rightArm = hands.userData.rightArm;
    m.add(hands);
    m.visible = i === 0;
    m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    if (m.userData.mag) m.userData.mag.userData.rest = m.userData.mag.position.clone();
    if (m.userData.bolt) m.userData.bolt.userData.restZ = m.userData.bolt.position.z;
    weaponModels[w.id] = m;
    vmRoot.add(m);
  });

  // 投掷物视角模型（默认隐藏，切到 3 号槽才显示）
  nadeVM = buildGrenadeVM();
  nadeVM.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  vmRoot.add(nadeVM);

  vmRoot.position.copy(weaponModels.ar.userData.hipPos);
  vmRoot.scale.setScalar(0.55);
  camera.add(vmRoot);
  // 第一人称武器专用打光（键盘光 + 冷调补光 + 前向青色轮廓光）
  const vmKey = new THREE.PointLight(0xfff2e0, 0.55, 2.6, 1);
  vmKey.position.set(0.38, 0.30, 0.30); camera.add(vmKey);
  const vmFill = new THREE.PointLight(0xbcd8ff, 0.45, 2.4, 1);
  vmFill.position.set(-0.45, -0.10, 0.20); camera.add(vmFill);
  const vmRim = new THREE.PointLight(0x2fd8ff, 0.7, 2.2, 1);
  vmRim.position.set(-0.20, 0.24, -0.75); camera.add(vmRim);
}

/* 三波递进：数量、构成、活动纵深同时升级。波间 7 秒喘息用来回血和重新选位。 */
const WAVES = [
  { label: '接触战', spots: [[-7, 6, 'rifle'], [8, -1, 'smg'], [-16, -9, 'smg'], [21, -3, 'rifle']] },
  { label: '压制', spots: [[-4, -21, 'rifle'], [15, -14, 'heavy'], [-20, -23, 'smg'], [6, -26, 'rifle'], [30, -8, 'smg']] },
  { label: '纵深清剿', spots: [[2, -34, 'heavy'], [-20, -23, 'heavy'], [6, -33, 'smg'], [-16, -9, 'rifle'], [21, -3, 'smg'], [15, -14, 'rifle']] },
];
let waveIdx = -1, wavePhase = 'idle', waveGap = 0;

function spawnWave(i) {
  const w = WAVES[i];
  enemies.length = 0;
  w.spots.forEach(([x, z, t]) => enemies.push(new Enemy(x, z, t)));
  wavePhase = 'fighting';
  const el = document.getElementById('waveHud');
  if (el) {
    el.style.opacity = 1;
    el.querySelector('.n').textContent = (i + 1) + ' / ' + WAVES.length;
    el.querySelector('.l').textContent = w.label;
  }
}

function spawnEnemies() {
  waveIdx = 0;
  spawnWave(0);
}

function updateWaves(dt) {
  if (wavePhase === 'fighting') {
    if (enemies.length && enemies.every(e => !e.alive)) {
      wavePhase = 'gap'; waveGap = 7;
      const el = document.getElementById('waveHud');
      if (el) { el.querySelector('.l').textContent = '波次肃清 · 补给窗口'; }
      player.hp = Math.min(100, player.hp + 28);
      document.getElementById('hp-num').textContent = Math.round(player.hp);
      document.getElementById('hp-fill').style.width = player.hp + '%';
    }
  } else if (wavePhase === 'gap') {
    waveGap -= dt;
    const el = document.getElementById('waveHud');
    if (el) el.querySelector('.n').textContent = Math.ceil(Math.max(0, waveGap)) + 's';
    if (waveGap <= 0) {
      waveIdx++;
      if (waveIdx >= WAVES.length) victory();
      else spawnWave(waveIdx);
    }
  }
}

function victory() {
  wavePhase = 'won';
  const el = document.getElementById('waveHud');
  if (el) el.style.opacity = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  const p = document.getElementById('panel');
  p.querySelector('h1').innerHTML = 'AREA <em>SECURED</em>';
  p.querySelector('.sub').innerHTML = '三波目标全部肃清<br>击毙 ' + kills + ' · 命中率 ' + hitRate() + '%';
  const k = p.querySelector('.keys'); if (k) k.style.display = 'none';
  document.getElementById('start-btn').textContent = '再来一局';
  p.classList.remove('none');
  document.getElementById('crosshair').style.opacity = 0;
  started = false;
}

function hitRate() {
  return shotsFired ? Math.round(shotsHit / shotsFired * 100) : 0;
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
    updateWaves(dt);
  } else {
    enemies.forEach(e => { if (e.mixer) e.mixer.update(dt * 0.35); });
  }

  updateFX(dt);
  updateNades(dt);
  updateNadeFX(dt);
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

  updateScifi(dt);
  if (gradePass) gradePass.uniforms.uTime.value = performance.now() * 0.001;
  drawMinimap();

  // 敌人持枪姿态最终校正：动画/状态更新之后、渲染之前统一再算一次 IK，
  // 保证蒙皮矩阵拿到的是"手在枪上"的最终姿态（否则会被上一帧的 mixer 结果盖掉）
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e && e.alive && e.bones && e.solveArms) e.solveArms();
  }
  if (composer && !NO_POST) composer.render(dt);
  else renderer.render(scene, camera);
}

/* ── 换弹动画时间轴 ─────────────────────────────────────────────
   0.00-0.12 抬枪压低  | 0.10-0.26 左手上弹匣  | 0.28-0.42 空弹匣掉出
   0.46-0.60 新弹匣送入 | 0.60-0.72 左手拍实  | 0.74-0.88 拉机柄上膛
   0.88-1.00 归位
   ──────────────────────────────────────────────────────────── */
function reloadPose(m, p) {
  if (!m) return;
  const lg = m.userData.leftArm, mg = m.userData.mag, bolt = m.userData.bolt;
  const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const seg = (a, b) => sm((p - a) / (b - a));

  // 枪身：枪口上台 + 向左手侧压枪
  const big = seg(0.00, 0.12) * (1 - seg(0.86, 1.00));
  m.rotation.x = 0.10 * big;
  m.rotation.z = 0.62 * big;    // 侧倾，把弹匣井转向镜头
  m.rotation.y = -0.05 * big;

  // 左手：先到弹匣井，再到拉机柄
  const wMag = seg(0.10, 0.26) * (1 - seg(0.60, 0.72));
  const wBolt = seg(0.70, 0.78) * (1 - seg(0.86, 0.94));
  if (lg) {
    lg.position.set(
      0.035 * wMag + 0.040 * wBolt,
      -0.075 * wMag + 0.088 * wBolt,
      0.265 * wMag + 0.315 * wBolt
    );
    lg.rotation.set(0, -0.40 * wMag - 0.18 * wBolt, 0.10 * wMag);
  }

  // 弹匣：掉出 → 空档 → 新匣推入
  if (mg) {
    const rest = mg.userData.rest || (mg.userData.rest = mg.position.clone());
    const out = seg(0.28, 0.42);
    const inn = seg(0.46, 0.60);
    const dy = -0.30 * out + 0.30 * inn;
    mg.position.set(rest.x + 0.01 * out, rest.y + dy, rest.z + 0.03 * out);
    mg.rotation.x = 0.55 * out - 0.55 * inn;
    mg.visible = !(p >= 0.425 && p < 0.462);
  }

  // 拉机柄
  if (bolt) {
    const r0 = bolt.userData.restZ !== void 0 ? bolt.userData.restZ : (bolt.userData.restZ = bolt.position.z);
    const pull = seg(0.74, 0.80) * (1 - seg(0.82, 0.88));
    bolt.position.z = r0 + 0.055 * pull;
  }
}

function resetReloadPose(m) {
  if (!m) return;
  m.rotation.set(0, 0, 0);
  const lg = m.userData.leftArm, mg = m.userData.mag, bolt = m.userData.bolt;
  if (lg) { lg.position.set(0, 0, 0); lg.rotation.set(0, 0, 0); }
  if (mg) {
    if (mg.userData.rest) mg.position.copy(mg.userData.rest);
    mg.rotation.set(0, 0, 0); mg.visible = true;
  }
  if (bolt && bolt.userData.restZ !== void 0) bolt.position.z = bolt.userData.restZ;
}

function updateWeaponState(dt) {
  updateThrow(dt);

  // 投掷状态：左键出手，右键无效
  if (nadeMode) {
    if (mouseDown && !prevMouseDown) throwGrenade();
    prevMouseDown = mouseDown;
    return;
  }

  const st = currentWeaponState(), w = WEAPONS[curIdx];
  st.cd -= dt;
  st.recoil = Math.max(0, st.recoil - dt * 4.2);

  // 手枪：套筒随后坐抽动（换弹时由时间轴接管）
  if (w.id === 'pistol' && !st.reloading) {
    const sl = weaponModels.pistol && weaponModels.pistol.userData.slide;
    if (sl) {
      const r0 = sl.userData.restZ !== void 0 ? sl.userData.restZ : (sl.userData.restZ = sl.position.z);
      sl.position.z = r0 + st.recoil * 0.042;
    }
  }

  if (st.reloading) {
    st.rt -= dt;
    const m = weaponModels[w.id];
    if (m) reloadPose(m, Math.min(1, Math.max(0, 1 - st.rt / (st.rdur || 1))));
    if (st.rt <= 0) {
      const need = w.magSize - st.mag;
      const take = Math.min(need, st.reserve);
      st.mag += take; st.reserve -= take;
      st.reloading = false;
      resetReloadPose(m);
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
  get soldierClips(){ return soldierClips; }, get soldierProto(){ return soldierProto; },
  get composer(){return composer;}, get bloom(){return bloomPass;}, sun, hemi, MAT,
  player, keys, updatePlayer, damagePlayer, colliders, collideXZ,
  get locked() { return locked; }, set locked(v) { locked = v; },
  updateWaves, get wavePhase() { return wavePhase; }, get waveIdx() { return waveIdx; }, victory,
  get started() { return started; }, set started(v) { started = v; },
  startReload, reloadPose, resetReloadPose, updateWeaponState, wState,
  selectSlot, switchWeapon, throwGrenade, releaseNade, explodeNade, updateNadeFX, updateNades,
  NADE, liveNades, nadeFX, updateAmmoHUD, updateLoadoutHUD,
  get nadeVM() { return nadeVM; },
  get nadeMode() { return nadeMode; }, set nadeMode(v) { nadeMode = v; },
  get throwing() { return throwing; }, set throwing(v) { throwing = v; },
  get throwT() { return throwT; }, set throwT(v) { throwT = v; },
  get curIdx() { return curIdx; } };

})();
