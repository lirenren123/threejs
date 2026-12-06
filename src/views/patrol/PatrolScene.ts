import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { buildCampus } from "./CampusModel";
import { buildFence, checkZone } from "./FenceModel";

export type PatrolAnimState = "Idle" | "Walk" | "Run";
export type FenceZone = "outside" | "warning" | "danger";

export interface PatrolSceneHandle {
  /** 切换默认动画（Idle / Walk / Run） */
  setAnim: (state: PatrolAnimState) => void;
  /** 围栏区域变化回调 */
  onZoneChange?: (zone: FenceZone) => void;
  dispose: () => void;
}

/**
 * 巡逻机器人场景
 *
 * - WASD / 方向键控制移动
 * - 移动时播放选中的动画（默认 Run）
 * - 松开按键自动回 Idle
 * - 模型自动转向面对移动方向
 * - 第三人称相机平滑跟随（OrbitControls 仍可拖拽旋转视角）
 */
export function createPatrolScene(
  host: HTMLElement,
  onZoneChange?: (zone: FenceZone) => void,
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
  camera.position.set(0, 2.5, 5); // 相机初始位置：离模型更近（Z=5）

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);

  // 第三人称相机跟随（OrbitControls 还能旋转）
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 20;
  controls.maxPolarAngle = Math.PI / 2.2; // 不让钻到地下

  // ---------- 灯光 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(5, 8, 5);
  scene.add(keyLight);

  // ---------- 地面网格 ----------
  const grid = new THREE.GridHelper(80, 80, 0x2a4a6a, 0x1a2a3a);
  scene.add(grid);

  // ---------- 农业园区（手写几何，不用 GLB） ----------
  const campus = buildCampus();
  scene.add(campus.root);

  // ---------- 电子围栏 ----------
  const fence = buildFence();
  scene.add(fence.root);

  // 区域检测状态
  let currentZone: FenceZone = "outside";

  // ---------- 加载 GLB ----------
  const loader = new GLTFLoader();
  let mixer: THREE.AnimationMixer | null = null;
  let model: THREE.Group | null = null;
  const clock = new THREE.Clock();

  // 所有动画 clip（按名字索引）
  const clips: Record<string, THREE.AnimationClip> = {};
  // 当前播放的 action
  let currentAction: THREE.AnimationAction | null = null;
  // 用户选的默认动画（Idle / Walk / Run）
  let selectedAnim: PatrolAnimState = "Run";

  // 移动相关状态
  const keys = new Set<string>();
  const MOVE_SPEED: Record<PatrolAnimState, number> = {
    Idle: 0,
    Walk: 2.5,
    Run: 5,
  };

  loader.load(
    "/models/Soldier.glb",
    (gltf) => {
      model = gltf.scene;
      scene.add(model);

      // 自适应相机对准模型
      // Box3：三维轴对齐包围盒，相当于一个刚好包住整个模型的"看不见的长方体"
      // setFromObject(model)：递归遍历模型所有 Mesh，算出这个盒子的 min/max 坐标
      // 目的：不管 GLB 模型原点在哪、尺寸多大，都能自动算出中心点，把相机对准它
      const bbox = new THREE.Box3().setFromObject(model);
      // Vector3：三维向量 (x, y, z)，用来接收计算结果
      const size = new THREE.Vector3();   // 接收模型宽/高/深
      const center = new THREE.Vector3(); // 接收模型中心点坐标
      bbox.getSize(size);    // 算出盒子的长宽高，存进 size
      bbox.getCenter(center); // 算出盒子的中心点 (min+max)/2，存进 center
      // 把模型脚底对齐 y=0（地面）：如果脚底不在 y=0 就往下挪
      const footY = bbox.min.y;
      if (Math.abs(footY) > 0.01) {
        model.position.y -= footY;
        // 脚底对齐后要重新算一次 center，否则相机对偏了
        bbox.setFromObject(model);
        bbox.getCenter(center);
      }
      // controls.target = OrbitControls 的"视角中心"
      // 把它设为模型中心，相机初始就会对准模型，而不是空无一物的原点
      controls.target.copy(center);

      // 缓存所有动画 clip
      gltf.animations.forEach((clip) => {
        clips[clip.name] = clip;
      });
      console.log("[patrol] 可用动画：", Object.keys(clips));

      // 初始化 mixer，默认播放选中的动画
      mixer = new THREE.AnimationMixer(model);
      playAnim(selectedAnim);
    },
    undefined,
    (err) => console.error("[patrol] GLB 加载失败：", err),
  );

  /** 切换动画（带淡入淡出混合） */
  function playAnim(name: PatrolAnimState) {
    if (!mixer || !clips[name]) return;
    const next = mixer.clipAction(clips[name]);
    if (currentAction === next) return;

    next.reset().fadeIn(0.2).play();
    if (currentAction) currentAction.fadeOut(0.2);
    currentAction = next;
  }

  // ---------- 键盘监听 ----------
  function onKeyDown(e: KeyboardEvent) {
    keys.add(e.code);
  }
  function onKeyUp(e: KeyboardEvent) {
    keys.delete(e.code);
  }
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  /** 计算本帧移动方向（基于相机朝向） */
  function getMoveDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3();
    // 相机前方（水平投影）
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    camForward.normalize();
    // 相机右方
    const camRight = new THREE.Vector3().crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();

    if (keys.has("KeyW") || keys.has("ArrowUp")) dir.add(camForward);
    if (keys.has("KeyS") || keys.has("ArrowDown")) dir.sub(camForward);
    if (keys.has("KeyD") || keys.has("ArrowRight")) dir.add(camRight);
    if (keys.has("KeyA") || keys.has("ArrowLeft")) dir.sub(camRight);

    if (dir.length() > 0) dir.normalize();
    return dir;
  }

  // ---------- 渲染循环 ----------
  let rafId = 0;
  function tick() {
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05); // 防止切 tab 后 dt 过大
    const t = clock.elapsedTime;

    // 园区动画更新（水面、风机、无人机）
    campus.update(t);

    // 围栏动画更新（闪烁）
    fence.update(t);

    if (model) {
      // 检测机器人当前所在区域
      const zone = checkZone(model.position.x, model.position.z);
      if (zone !== currentZone) {
        currentZone = zone;
        onZoneChange?.(zone);
      }
    }

    if (model && mixer) {
      const moveDir = getMoveDirection();
      const isMoving = moveDir.lengthSq() > 0;

      if (isMoving) {
        // 按当前选中动画的速度移动
        const speed = MOVE_SPEED[selectedAnim];
        model.position.add(moveDir.clone().multiplyScalar(speed * dt));

        // 平滑转向面对移动方向（Soldier 默认朝 -Z，加 PI 补偿让它正面朝前）
        const targetAngle = Math.atan2(moveDir.x, moveDir.z) + Math.PI;
        const currentAngle = model.rotation.y;
        let diff = targetAngle - currentAngle;
        // 归一化到 [-PI, PI]
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        model.rotation.y = currentAngle + diff * Math.min(1, dt * 10);

        // 移动时播放选中的动画
        playAnim(selectedAnim);
      } else {
        // 没按键 → 回 Idle
        playAnim("Idle");
      }

      mixer.update(dt);

      // 相机跟随：target 对准模型，相机同步平移（距离永远不变）
      // 核心思路：算出 target 要移动的量，相机也移动同样的量 → 相对偏移不变
      const dx = model.position.x - controls.target.x;
      const dz = model.position.z - controls.target.z;
      controls.target.x = model.position.x;
      controls.target.z = model.position.z;
      // 相机也平移同样的量（保持旋转视角，但距离不变）
      camera.position.x += dx;
      camera.position.z += dz;
    }

    controls.update();
    renderer.render(scene, camera);
  }
  tick();

  // ---------- 自适应 ----------
  function onResize() {
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
  }
  window.addEventListener("resize", onResize);

  // ---------- 清理 ----------
  function dispose() {
    cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", onResize);
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === host) {
      host.removeChild(renderer.domElement);
    }
  }

  return {
    setAnim(state: PatrolAnimState) {
      selectedAnim = state;
      // 如果不在移动，立即切换
      if (!model || getMoveDirection().lengthSq() === 0) {
        playAnim(state);
      }
    },
    dispose,
  };
}
