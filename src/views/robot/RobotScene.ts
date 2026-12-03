import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/addons/renderers/CSS2DRenderer.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type RobotAnimState = "idle" | "wave" | "talk" | "refuse";

export interface RobotSceneHandle {
  setAnim: (state: RobotAnimState) => void;
  /** 设置头顶气泡文案（空字符串则隐藏） */
  setBubble: (text: string) => void;
  dispose: () => void;
}

/**
 * 几何积木风机器人 + 三个程序化动画
 * - wave: 挥手打招呼（右臂摆动）
 * - talk: 说话（嘴巴开合抖动）
 * - refuse: 拒绝（双臂横抬摇摆 + 摇头）
 */
export function createRobotScene(
  host: HTMLElement,
  onRobotSelect?: (selected: boolean) => void,
  onDeepseekSelect?: () => void,
): RobotSceneHandle {
  // ---------- 基础三件套 ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1020);

  const camera = new THREE.PerspectiveCamera(
    45,
    host.clientWidth / host.clientHeight,
    0.1,
    100,
  );
  camera.position.set(0, 3.2, 9);
  camera.lookAt(0, 2, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);

  // CSS2D 标签渲染器（头顶气泡 DOM 锚定到 3D 坐标）
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(host.clientWidth, host.clientHeight);
  labelRenderer.domElement.style.position = "absolute";
  labelRenderer.domElement.style.inset = "0";
  labelRenderer.domElement.style.pointerEvents = "none";
  host.appendChild(labelRenderer.domElement);

  // 拖拽旋转视角
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI / 2 + 0.2;

  // ---------- 灯光 ----------
  scene.add(new THREE.AmbientLight(0x8899bb, 0.6));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(4, 8, 6);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.8);
  rimLight.position.set(-4, 4, -6);
  scene.add(rimLight);

  // ---------- 材质 ----------
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x9fb4c8,
    metalness: 0.4,
    roughness: 0.4,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x2a3548,
    metalness: 0.5,
    roughness: 0.5,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.8,
  });

  // ---------- 机器人组装 ----------
  const robot = new THREE.Group();
  scene.add(robot);

  // 底座
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.3, 0.3, 32),
    darkMat,
  );
  base.position.y = 0.15;
  robot.add(base);

  // 身体
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.0), bodyMat);
  body.position.y = 1.3;
  robot.add(body);

  // 胸口指示灯
  const chestLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 16),
    accentMat,
  );
  chestLight.position.set(0, 1.4, 0.55);
  robot.add(chestLight);

  // 头部（Group 方便摇头）
  const head = new THREE.Group();
  head.position.y = 2.6;
  robot.add(head);

  const headBox = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.1), bodyMat);
  head.add(headBox);

  // 眼睛（发光）
  const eyeGeo = new THREE.SphereGeometry(0.12, 16, 16);
  const eyeL = new THREE.Mesh(eyeGeo, accentMat);
  eyeL.position.set(-0.3, 0.1, 0.56);
  head.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, accentMat);
  eyeR.position.set(0.3, 0.1, 0.56);
  head.add(eyeR);

  // 嘴巴（用 scale.y 控制开合）
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.05), darkMat);
  mouth.position.set(0, -0.25, 0.56);
  head.add(mouth);

  // 手臂（肩关节 Group，方便旋转）
  function makeArm(side: 1 | -1): THREE.Group {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.95, 1.9, 0);
    robot.add(shoulder);

    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.12, 1.1, 16),
      bodyMat,
    );
    arm.position.y = -0.55;
    shoulder.add(arm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 16),
      darkMat,
    );
    hand.position.y = -1.15;
    shoulder.add(hand);

    return shoulder;
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ---------- 动画状态 ----------
  let animState: RobotAnimState = "idle";

  // ---------- 头顶气泡（CSS2D DOM，随机器人/相机定位） ----------
  const bubbleEl = document.createElement("div");
  bubbleEl.className = "robot-bubble";
  const bubble = new CSS2DObject(bubbleEl);
  bubble.position.set(0, 1.65, 0); // 相对 head 组（head 原点 y=2.6，即头顶上方）
  head.add(bubble);
  bubble.visible = false;

  function setBubble(text: string) {
    if (text) {
      bubbleEl.textContent = text;
      bubble.visible = true;
    } else {
      bubble.visible = false;
    }
  }

  // ---------- 点击机器人判定（Raycaster） ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;

  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
  };
  const onPointerUp = (e: PointerEvent) => {
    // 拖拽旋转视角时不触发（位移超过 6px 视为拖拽）
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    // 先检测 DeepSeek GLB（优先级最高）
    if (deepseekModel && onDeepseekSelect) {
      const deepseekHits = raycaster.intersectObject(deepseekModel, true);
      if (deepseekHits.length > 0) {
        onDeepseekSelect();
        return;
      }
    }

    // 再检测机器人
    if (onRobotSelect) {
      const hits = raycaster.intersectObjects(robot.children, true);
      onRobotSelect(hits.length > 0);
    }
  };
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);

  // 地面（参考）
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(6, 48),
    new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.9 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);

  // ---------- DeepSeek GLB 模型（放在机器人右侧） ----------
  let deepseekModel: THREE.Object3D | null = null;
  let deepseekMixer: THREE.AnimationMixer | null = null;
  let deepseekHovered = false;
  const DEEPSEEK_BASE_Y = 1.2; // 模型原始 Y（比原 1 略高，避免浮动最低点扎地）

  const deepseekLoader = new GLTFLoader();
  deepseekLoader.load("/models/deep_seek.glb", (gltf) => {
    const model = gltf.scene;
    model.position.set(3.2, DEEPSEEK_BASE_Y, 0); // 右侧 x=3.2
    model.scale.setScalar(5); // 整体放大 5 倍
    scene.add(model);
    deepseekModel = model;

    // 播放 GLB 自带的动画（如果有）
    if (gltf.animations.length > 0) {
      deepseekMixer = new THREE.AnimationMixer(model);
      gltf.animations.forEach((clip) => deepseekMixer!.clipAction(clip).play());
    }

    // 聚光灯：以机器人为中心打光，光束同时罩住旁边的 DeepSeek
    const spot = new THREE.SpotLight(0xffffff, 18, 30, Math.PI / 3.5, 0.5, 1.0);
    spot.position.set(0, 8, 5);
    spot.target = robot;
    scene.add(spot);
    scene.add(spot.target);
  });

  // 鼠标悬停检测：指针移到 DeepSeek 上 → deepseekHovered = true
  const hoverRaycaster = new THREE.Raycaster();
  const hoverPointer = new THREE.Vector2();
  const onPointerMove = (e: PointerEvent) => {
    if (!deepseekModel) return;
    const rect = renderer.domElement.getBoundingClientRect();
    hoverPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    hoverPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    hoverRaycaster.setFromCamera(hoverPointer, camera);
    deepseekHovered =
      hoverRaycaster.intersectObject(deepseekModel, true).length > 0;
    renderer.domElement.style.cursor = deepseekHovered ? "pointer" : "default";
  };
  renderer.domElement.addEventListener("pointermove", onPointerMove);

  // ---------- 入场运镜：相机沿 CatmullRom 轨道推进 ----------
  // 起点：远处偏右高角度 → 终点：正面中距离
  const camPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(12, 7, 14), // 远景：右后方高位
    new THREE.Vector3(8, 4.5, 10), // 中景：右前方
    new THREE.Vector3(3.5, 3, 8), // 近景：侧前方
    new THREE.Vector3(0, 3.2, 9), // 终点：正面标准视角
  ]);
  const camTargetPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.5, 0),
    new THREE.Vector3(0, 1.8, 0),
    new THREE.Vector3(0, 2, 0),
  ]);

  const INTRO_DURATION = 3.5; // 秒
  let introTime = 0;
  let introDone = false;
  controls.enabled = false; // 运镜期间禁用手动拖拽

  const clock = new THREE.Clock();
  let rafId = 0;

  function tick() {
    const dt = clock.getDelta();
    const t = clock.getElapsedTime();

    // 入场运镜：按时间比例沿轨道插值
    if (!introDone) {
      introTime += dt;
      const p = Math.min(introTime / INTRO_DURATION, 1);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      camera.position.copy(camPath.getPoint(eased));
      camera.lookAt(camTargetPath.getPoint(eased));
      if (p >= 1) {
        introDone = true;
        controls.enabled = true;
        controls.target.set(0, 2, 0);
      }
    }

    // 呼吸感（idle 时身体轻微起伏）
    if (animState === "idle") {
      body.position.y = 1.3 + Math.sin(t * 2) * 0.03;
      mouth.scale.y = 1;
      armL.rotation.z = 0;
      armR.rotation.z = 0;
      head.rotation.y = 0;
    }

    // 挥手：右臂抬起 + 来回摆动，2 秒一个周期
    if (animState === "wave") {
      const cycle = (t * 1.5) % (Math.PI * 2);
      armR.rotation.z = 2.4 + Math.sin(cycle) * 0.5;
      armL.rotation.z = 0;
      mouth.scale.y = 1;
    }

    // 说话：嘴巴快速抖动
    if (animState === "talk") {
      mouth.scale.y = 1 + Math.abs(Math.sin(t * 12)) * 2.5;
      armL.rotation.z = 0;
      armR.rotation.z = 0;
      head.rotation.y = Math.sin(t * 1.5) * 0.15;
    }

    // 拒绝：双臂横抬 + 左右摇摆 + 摇头
    if (animState === "refuse") {
      armL.rotation.z = Math.PI / 2 + Math.sin(t * 4) * 0.2;
      armR.rotation.z = -Math.PI / 2 - Math.sin(t * 4) * 0.2;
      head.rotation.y = Math.sin(t * 3) * 0.4;
      mouth.scale.y = 1;
    }

    // 胸口灯闪烁
    chestLight.material.emissiveIntensity = 0.6 + Math.sin(t * 3) * 0.3;

    // DeepSeek 悬停浮动：鼠标放上后，上下缓慢浮动 + 自身动画播放
    if (deepseekModel) {
      deepseekMixer?.update(dt);
      if (deepseekHovered) {
        // 平滑过渡到浮动态（用 lerp 避免突然跳变）
        deepseekModel.position.y = DEEPSEEK_BASE_Y + Math.sin(t * 2) * 0.2; // 浮动幅度收到 0.2，最低点也不碰地
        deepseekModel.rotation.y = Math.sin(t * 0.8) * 0.15; // 轻微左右摇摆
      } else {
        // 离开悬停 → 回落到原始位置
        deepseekModel.position.y +=
          (DEEPSEEK_BASE_Y - deepseekModel.position.y) * 0.08;
        deepseekModel.rotation.y += (0 - deepseekModel.rotation.y) * 0.08;
      }
    }

    controls.update();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }
  tick();

  // ---------- 自适应 ----------
  const onResize = () => {
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    labelRenderer.setSize(host.clientWidth, host.clientHeight);
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(host);

  return {
    setAnim(state: RobotAnimState) {
      animState = state;
    },
    setBubble,
    dispose() {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controls.dispose();
      renderer.dispose();
      host.removeChild(renderer.domElement);
      host.removeChild(labelRenderer.domElement);
    },
  };
}
