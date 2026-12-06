import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export interface PatrolSceneHandle {
  dispose: () => void;
}

/**
 * 巡逻机器人展示场景（极简版）
 *
 * 目标：
 * - 只加载 patrol_robot.glb 到场景
 * - 自动播放 GLB 内所有动画，方便用户确认有哪些动画可用
 * - 不做结构化拆分、不做操作面板、不做 UI 联动
 */
export function createPatrolScene(
  host: HTMLElement,
): PatrolSceneHandle {
  // ---------- 基础三件套 ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1020);

  const camera = new THREE.PerspectiveCamera(
    45,
    host.clientWidth / host.clientHeight,
    0.1,
    200,
  );
  camera.position.set(0, 2.5, 7);
  camera.lookAt(0, 1, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);

  // 拖拽旋转视角
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 30;

  // ---------- 灯光（基础打光，够看动画就行） ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(5, 8, 5);
  scene.add(keyLight);

  // ---------- 地面（简单网格，仅定位参考） ----------
  const grid = new THREE.GridHelper(20, 20, 0x2a4a6a, 0x1a2a3a);
  grid.position.y = 0;
  scene.add(grid);

  // ---------- 加载巡逻机器人 GLB ----------
  const loader = new GLTFLoader();
  let mixer: THREE.AnimationMixer | null = null;
  const clock = new THREE.Clock();

  loader.load("/models/patrol_robot.glb", (gltf) => {
    const model = gltf.scene;
    // 自适应尺寸：让模型大概 2 米高（先按默认尺寸，用户看到不对再调）
    model.position.set(0, 0, 0);
    scene.add(model);

    // 列出所有动画，方便用户确认
    console.log(
      "[patrol] GLB 内动画列表：",
      gltf.animations.map((a) => ({ name: a.name, duration: a.duration })),
    );

    // 自动播放所有动画（同时叠播）
    if (gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      gltf.animations.forEach((clip) => {
        mixer!.clipAction(clip).play();
      });
    } else {
      console.warn("[patrol] GLB 内没有动画 clips，只有静态模型");
    }
  });

  // ---------- 渲染循环 ----------
  let rafId = 0;
  function tick() {
    rafId = requestAnimationFrame(tick);
    const dt = clock.getDelta();
    if (mixer) mixer.update(dt);
    controls.update();
    renderer.render(scene, camera);
  }
  tick();

  // ---------- 自适应 ----------
  function onResize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener("resize", onResize);

  // ---------- 清理 ----------
  function dispose() {
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", onResize);
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === host) {
      host.removeChild(renderer.domElement);
    }
  }

  return { dispose };
}
