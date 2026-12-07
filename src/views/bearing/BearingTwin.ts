/* 6205 深沟球轴承 · v3 修正版
 *
 * 修正点：
 *  1. 颜色对齐参考图：青色内外圈、黄色钢球、灰色保持架
 *  2. 保持架改成灰色细环，放在钢球侧面（Z方向），不再从正面套住钢球
 *  3. 默认不转，点运行才转
 *  4. 默认慢速（60 RPM），方便观察
 *
 * 尺寸：GB/T 276 · 6205
 */

import * as THREE from "three";

const MM = 0.001;
const DIM = {
  r1: 12.5 * MM,   // 内圈内孔半径
  r2: 15.5 * MM,   // 内圈外半径（内滚道底，留 1.3mm 间隙避免视觉穿模）
  Rp: 19.47 * MM,  // 钢球中心节圆半径
  r3: 23.5 * MM,   // 外圈内半径（外滚道底，留 1.3mm 间隙避免视觉穿模）
  r4: 26.0 * MM,   // 外圈外半径
  B: 15 * MM,      // 宽度
  ballR: 3.97 * MM,// 钢球半径
  ballCount: 9,
};

export interface BearingTwinHandle {
  setRpm(rpm: number): void;
  setRunning(v: boolean): void;
  setExplode(v: boolean): void;
  setWire(v: boolean): void;
  reset(): void;
  dispose(): void;
}

export function createBearingTwin(
  host: HTMLElement,
): BearingTwinHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);

  const camera = new THREE.PerspectiveCamera(
    40,
    host.clientWidth / host.clientHeight,
    0.001,
    5,
  );
  camera.position.set(0, 0.015, 0.085);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(host.clientWidth, host.clientHeight);
  host.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.0);
  key.position.set(0.05, 0.08, 0.1);
  scene.add(key);

  // ======================= 材质（对齐参考图颜色，双面渲染） =======================
  const cyanMat = new THREE.MeshLambertMaterial({ color: 0x40c4ff, side: THREE.DoubleSide });
  const ballMat = new THREE.MeshLambertMaterial({ color: 0xd4af37, side: THREE.DoubleSide });
  const cageMat = new THREE.MeshLambertMaterial({ color: 0x888888, side: THREE.DoubleSide });

  // ======================= 扁平圆环工具 =======================
  function makeFlatRing(innerR: number, outerR: number, height: number) {
    const profile = [
      new THREE.Vector2(innerR, -height / 2),
      new THREE.Vector2(innerR, height / 2),
      new THREE.Vector2(outerR, height / 2),
      new THREE.Vector2(outerR, -height / 2),
      new THREE.Vector2(innerR, -height / 2),
    ];
    const geo = new THREE.LatheGeometry(profile, 64);
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  // ======================= 内圈（转） =======================
  const innerGeo = makeFlatRing(DIM.r1, DIM.r2, DIM.B);
  const innerRing = new THREE.Mesh(innerGeo, cyanMat);
  scene.add(innerRing);

  // ======================= 外圈（固定） =======================
  const outerGeo = makeFlatRing(DIM.r3, DIM.r4, DIM.B);
  const outerRing = new THREE.Mesh(outerGeo, cyanMat);
  scene.add(outerRing);

  // ======================= 钢球（9 颗，黄色） =======================
  const ballGeo = new THREE.SphereGeometry(DIM.ballR, 24, 24);
  const balls: THREE.Mesh[] = [];
  for (let i = 0; i < DIM.ballCount; i++) {
    const ball = new THREE.Mesh(ballGeo, ballMat);
    balls.push(ball);
    scene.add(ball);
  }

  // ======================= 保持架（灰色细环，在钢球侧面） =======================
  // 用一个 Torus，半径 = Rp，截面很细，放在 Z = ±B/3 处（从正面看是细圆环）
  const cageGeo = new THREE.TorusGeometry(DIM.Rp, 0.0008, 8, 64);
  const cageFront = new THREE.Mesh(cageGeo, cageMat);
  cageFront.position.z = DIM.B / 3;  // 前面
  scene.add(cageFront);
  const cageBack = new THREE.Mesh(cageGeo, cageMat);
  cageBack.position.z = -DIM.B / 3; // 后面
  scene.add(cageBack);

  // ======================= 运动学比例 =======================
  const Dpitch = DIM.Rp * 2;
  const Db = DIM.ballR * 2;
  const k = Db / Dpitch;
  const cageSpeedRatio = (1 - k) / 2;
  const ballSpinRatio = (Dpitch / (2 * Db)) * (1 - k * k);

  // ======================= 状态（默认不转，慢速） =======================
  let running = false;  // ← 默认不转
  let rpm = 60;         // ← 默认 60 RPM，很慢
  let explode = false;

  let innerAngle = 0;
  let cageAngle = 0;
  const ballSpinAngles: number[] = balls.map(() => 0);

  // ======================= 动画 =======================
  const clock = new THREE.Clock();
  let rafId = 0;

  function animate() {
    rafId = requestAnimationFrame(animate);
    const dt = clock.getDelta();

    if (running) {
      const omegaInner = (rpm * Math.PI * 2) / 60;
      innerAngle += omegaInner * dt;
      cageAngle += omegaInner * cageSpeedRatio * dt;
      for (let i = 0; i < balls.length; i++) {
        ballSpinAngles[i] += omegaInner * ballSpinRatio * dt;
      }
    }

    innerRing.rotation.z = innerAngle;
    cageFront.rotation.z = cageAngle;
    cageBack.rotation.z = cageAngle;

    for (let i = 0; i < balls.length; i++) {
      const baseAngle = (i / DIM.ballCount) * Math.PI * 2;
      const a = baseAngle + cageAngle;
      balls[i].position.set(
        Math.cos(a) * DIM.Rp,
        Math.sin(a) * DIM.Rp,
        0,
      );
      balls[i].rotation.z = ballSpinAngles[i];
    }

    const targetZ = explode ? 0.01 : 0;
    innerRing.position.z += (-targetZ - innerRing.position.z) * 0.08;
    outerRing.position.z += (targetZ - outerRing.position.z) * 0.08;

    renderer.render(scene, camera);
  }

  animate();

  // ======================= 视角控制 =======================
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let theta = 0;
  let phi = Math.PI / 2 - 0.15;
  let radius = 0.085;

  function updateCamera() {
    camera.position.x = radius * Math.sin(phi) * Math.sin(theta);
    camera.position.y = radius * Math.cos(phi);
    camera.position.z = radius * Math.sin(phi) * Math.cos(theta);
    camera.lookAt(0, 0, 0);
  }

  function onDown(e: PointerEvent) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  }
  function onMove(e: PointerEvent) {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    theta -= dx * 0.005;
    phi -= dy * 0.005;
    phi = Math.max(0.3, Math.min(Math.PI - 0.3, phi));
    updateCamera();
  }
  function onUp() { dragging = false; }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    radius *= 1 + e.deltaY * 0.001;
    radius = Math.max(0.04, Math.min(0.2, radius));
    updateCamera();
  }

  renderer.domElement.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

  return {
    setRpm(v: number) { rpm = Math.max(0, v); },
    setRunning(v: boolean) { running = v; },
    setExplode(v: boolean) { explode = v; },
    setWire(v: boolean) {
      cyanMat.wireframe = v;
      ballMat.wireframe = v;
      cageMat.wireframe = v;
    },
    reset() {
      theta = 0;
      phi = Math.PI / 2 - 0.15;
      radius = 0.085;
      updateCamera();
    },
    dispose() {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      renderer.dispose();
      innerGeo.dispose();
      outerGeo.dispose();
      ballGeo.dispose();
      cageGeo.dispose();
      cyanMat.dispose();
      ballMat.dispose();
      cageMat.dispose();
    },
  };
}
