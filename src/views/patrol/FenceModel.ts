import * as THREE from "three";

/**
 * 电子围栏（两圈矩形）
 * - 外圈：警告区（黄色）
 * - 内圈：危险区（红色）
 * 园区范围：X ∈ [-16, 16]，Z ∈ [-12.5, 12.5]
 */

export interface FenceModelResult {
  root: THREE.Group;
  update: (t: number) => void;
}

export function buildFence(): FenceModelResult {
  const root = new THREE.Group();

  // ===== 外圈警告区（黄色）=====
  const outerW = 36; // X 方向半宽（比园区 32 大一点）
  const outerD = 29; // Z 方向半深（比园区 25 大一点）

  // ===== 内圈危险区（红色）=====
  const innerW = 30; // 贴近园区边缘
  const innerD = 23;

  // 线框材质（发光边框）—— 在黄色沙土地上要更鲜艳才能看清
  const warnMat = new THREE.LineBasicMaterial({
    color: 0xffcc00,   // 亮金黄（比原来的橙黄更跳）
    transparent: true,
    opacity: 1.0,      // 不透明，避免沙土颜色混掉
  });
  const dangerMat = new THREE.LineBasicMaterial({
    color: 0xff0000,   // 纯大红（比原来的 0xff3333 更饱和）
    transparent: true,
    opacity: 1.0,
  });

  // 半透明填充（让区域边界更明显）—— 提高不透明度，让色块在沙土上能看出来
  const warnFillMat = new THREE.MeshBasicMaterial({
    color: 0xffcc00,
    transparent: true,
    opacity: 0.25,     // 从 0.04 提到 0.25，明显但不遮挡地面
    depthWrite: false,
  });
  const dangerFillMat = new THREE.MeshBasicMaterial({
    color: 0xff0000,
    transparent: true,
    opacity: 0.35,     // 从 0.06 提到 0.35，危险区一眼能看出
    depthWrite: false,
  });

  // ---- 生成矩形线框 ----
  function makeRectLine(w: number, d: number, y: number, mat: THREE.LineBasicMaterial): THREE.LineLoop {
    const points = [
      new THREE.Vector3(-w, y, -d),
      new THREE.Vector3(w, y, -d),
      new THREE.Vector3(w, y, d),
      new THREE.Vector3(-w, y, d),
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    return new THREE.LineLoop(geo, mat);
  }

  // ---- 生成半透明填充平面 ----
  function makeRectFill(w: number, d: number, y: number, mat: THREE.MeshBasicMaterial): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(w * 2, d * 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    return mesh;
  }

  // 外圈（警告）
  const outerLine = makeRectLine(outerW, outerD, 0.18, warnMat);
  const outerFill = makeRectFill(outerW, outerD, 0.16, warnFillMat);
  root.add(outerFill, outerLine);

  // 内圈（危险）
  const innerLine = makeRectLine(innerW, innerD, 0.2, dangerMat);
  const innerFill = makeRectFill(innerW, innerD, 0.18, dangerFillMat);
  root.add(innerFill, innerLine);

  // ---- 四角光柱（增强视觉效果）----
  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0xffcc00,
    transparent: true,
    opacity: 0.6,   // 从 0.3 提到 0.6，和线框颜色呼应
  });
  const pillarGeo = new THREE.CylinderGeometry(0.05, 0.05, 3, 8);

  const corners: [number, number][] = [
    [-outerW, -outerD],
    [outerW, -outerD],
    [outerW, outerD],
    [-outerW, outerD],
  ];

  for (const [x, z] of corners) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat.clone());
    pillar.position.set(x, 1.5, z);
    root.add(pillar);
  }

  // 内圈四角（红色光柱）
  const innerPillarMat = new THREE.MeshBasicMaterial({
    color: 0xff0000,
    transparent: true,
    opacity: 0.7,   // 从 0.4 提到 0.7
  });
  const innerCorners: [number, number][] = [
    [-innerW, -innerD],
    [innerW, -innerD],
    [innerW, innerD],
    [-innerW, innerD],
  ];
  for (const [x, z] of innerCorners) {
    const pillar = new THREE.Mesh(pillarGeo, innerPillarMat.clone());
    pillar.position.set(x, 1.5, z);
    root.add(pillar);
  }

  // ---- 动画更新（闪烁效果）----
  function update(t: number) {
    // 警告线呼吸闪烁（最亮时实心，最暗时 0.6）
    warnMat.opacity = 0.8 + Math.sin(t * 2.5) * 0.2;
    // 危险线快速闪烁（最亮时实心，最暗时 0.7）
    dangerMat.opacity = 0.85 + Math.sin(t * 5) * 0.15;
  }

  return { root, update };
}

/**
 * 检测机器人位置在哪个区域
 * 返回：'outside' | 'warning' | 'danger'
 */
export function checkZone(
  x: number,
  z: number,
  outerW = 36,
  outerD = 29,
  innerW = 30,
  innerD = 23,
): "outside" | "warning" | "danger" {
  // 先判危险区（内圈内部）
  if (Math.abs(x) < innerW && Math.abs(z) < innerD) {
    return "danger";
  }
  // 再判警告区（外圈内部但内圈外部）
  if (Math.abs(x) < outerW && Math.abs(z) < outerD) {
    return "warning";
  }
  return "outside";
}
