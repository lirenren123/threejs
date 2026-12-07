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
  /**
   * 强制驱离：从机器人当前位置沿"原点→机器人"的水平方向直线推出围栏，
   * 直到 checkZone 返回 outside 才停止。驱离期间禁用 WASD，强制播放 Run。
   */
  forceEject: () => void;
  /** 驱离完成（机器人已被推出到 outside）回调 */
  onEjectDone?: () => void;
  /** GLB 模型加载完成回调（用于关闭 loading 遮罩） */
  onReady?: () => void;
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
  // 外部可注入的回调（在 handle 上赋值）
  let userZoneChange: ((zone: FenceZone) => void) | undefined = onZoneChange;
  let ejectDoneCb: (() => void) | undefined;
  let readyCb: (() => void) | undefined;

  // ---------- 基础三件套 ----------
  const scene = new THREE.Scene();
  // 晴朗天空：天蓝色背景（不需要素材，纯色即可）
  scene.background = new THREE.Color(0x87ceeb);
  // 加一点雾，远处自然淡入到天空色，增强"晴朗开阔"的感觉
  scene.fog = new THREE.Fog(0x87ceeb, 60, 150);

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

  // ---------- 灯光（晴朗白天） ----------
  // 环境光：把整个场景打亮，避免暗部死黑
  scene.add(new THREE.AmbientLight(0xffffff, 1.0));
  // 半球光：模拟天空反射（上蓝下棕），让地面明暗更自然
  const hemiLight = new THREE.HemisphereLight(0xb0e0ff, 0x8a7a5a, 0.6);
  scene.add(hemiLight);
  // 平行光（太阳）：从斜上方打下来
  const keyLight = new THREE.DirectionalLight(0xfff5e0, 1.8);
  keyLight.position.set(15, 25, 10);
  scene.add(keyLight);

  // ---------- 地面（沙石土地贴图，替换原来的 GridHelper） ----------
  // 100 米 × 100 米，和 GridHelper 同尺寸；贴图 Repeat 平铺，避免糊成一片
  const texLoader = new THREE.TextureLoader();
  const groundTex = texLoader.load("/images/Ground109_1K-JPG_Color.jpg");
  // RepeatWrapping：超出 UV 范围时重复贴图
  groundTex.wrapS = THREE.RepeatWrapping;
  groundTex.wrapT = THREE.RepeatWrapping;
  // 假设原图 1 张代表 10 米 × 10 米 → 100 米地面就 Repeat 10×10 次
  // 沙土地纹理本身比较密，Repeat 设大一点更像"实地"
  groundTex.repeat.set(20, 20);
  // 防止贴图在极端角度下变形失真（ anisotropy 越高锯齿越少）
  groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const groundGeo = new THREE.PlaneGeometry(100, 100);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.95,   // 沙土几乎没有反光
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;  // 躺平
  ground.position.y = -0.01;          // 比 GridHelper 略低一点，避免 z-fighting
  scene.add(ground);

  // 保留 GridHelper 作为辅助参考线（淡一点，不抢戏）
  const grid = new THREE.GridHelper(100, 10, 0x2a4a6a, 0x1a2a3a);
  (grid.material as THREE.LineBasicMaterial).transparent = true;
  (grid.material as THREE.LineBasicMaterial).opacity = 0.3;
  grid.position.y = 0.01;             // 比地面略高，避免和贴图重叠闪烁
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

  // ---------- 强制驱离状态 ----------
  // 起点 = 机器人当前位置；方向 = 原点→机器人 的水平投影（归一化）
  // 流程：算出最终落点（越过外圈后再多推 EJECT_EXTRA_DISTANCE 米）→ 直接瞬移 → 一帧完成
  // 不播放 Run 动画，保持原动画（通常是 Idle）
  const OUTER_W = 36;   // 与 FenceModel.ts 保持一致
  const OUTER_D = 29;
  const EJECT_EXTRA_DISTANCE = 10; // 越过外圈后再多推 10 米才停
  let ejectActive = false; // 用于 startEject 内部去重（同一帧内重复触发时忽略）

  function startEject() {
    if (!model || ejectActive) return;
    ejectActive = true;
    keys.clear(); // 清掉按键，避免玩家同时干扰

    const sx = model.position.x;
    const sz = model.position.z;
    const norm = Math.hypot(sx, sz);

    // 方向向量（水平投影）
    let dirX: number;
    let dirZ: number;
    if (norm < 1e-6) {
      // 极端情况：机器人刚好在原点，随便选 +X
      dirX = 1;
      dirZ = 0;
    } else {
      dirX = sx / norm;
      dirZ = sz / norm;
    }

    // 沿方向走到外圈边界需要的距离
    // 当 |x|=OUTER_W 或 |z|=OUTER_D 任一满足 → checkZone 返回 outside
    // 用 Math.max(0, ...) 钳制：如果起点已经 outside（理论上不会触发），
    // 也保证至少往外推 EJECT_EXTRA_DISTANCE 米，不会越推越近
    let tX = Infinity;
    if (Math.abs(dirX) > 1e-6) {
      tX = (OUTER_W - Math.abs(sx)) / Math.abs(dirX);
    }
    let tZ = Infinity;
    if (Math.abs(dirZ) > 1e-6) {
      tZ = (OUTER_D - Math.abs(sz)) / Math.abs(dirZ);
    }
    const distToOutside = Math.max(0, Math.min(tX, tZ));
    const totalDist = distToOutside + EJECT_EXTRA_DISTANCE;

    // 直接瞬移到最终落点（不改 Y）
    model.position.x = sx + dirX * totalDist;
    model.position.z = sz + dirZ * totalDist;

    // 朝向顺着推出方向（Soldier 默认朝 -Z，加 PI 补偿）
    model.rotation.y = Math.atan2(dirX, dirZ) + Math.PI;

    // 一帧完成，立刻通知外部；ejectActive 保持 true 直到机器人走回 outside
    // （通过 tick 里 checkZone 自动重置，避免倒计时期间 Vue 重复触发）
    ejectDoneCb?.();
  }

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

      // ----- 初始位置：不在原点，放到外圈外 5~6 米的随机方向 -----
      // 思路：随机选一个象限方向 (±, ±)，再沿该方向走到 |x|>OUTER_W 或 |z|>OUTER_D
      //      再随机加 5~6 米外推距离，确保落在 outside 区域
      function spawnOutsideFence() {
        const margin = 5 + Math.random(); // 5~6 米
        const signX = Math.random() < 0.5 ? -1 : 1;
        const signZ = Math.random() < 0.5 ? -1 : 1;
        // 优先把机器人沿 X 方向推出（这样 X 距离 = OUTER_W + margin，Z 随机一个小值）
        // 也可以偶尔沿 Z 推，让方向更多样
        const pushAlongX = Math.random() < 0.5;
        if (pushAlongX) {
          return {
            x: signX * (OUTER_W + margin),
            z: signZ * (Math.random() * OUTER_D * 0.6), // Z 方向留在 ±OUTER_D*0.6 内，避免太靠边
          };
        } else {
          return {
            x: signX * (Math.random() * OUTER_W * 0.6),
            z: signZ * (OUTER_D + margin),
          };
        }
      }
      const spawn = spawnOutsideFence();
      model.position.x = spawn.x;
      model.position.z = spawn.z;
      // 摆好位置后重算一次 center（相机对准用）
      bbox.setFromObject(model);
      bbox.getCenter(center);
      console.log(`[patrol] 出生点：(x=${spawn.x.toFixed(1)}, z=${spawn.z.toFixed(1)})`);

      // controls.target = OrbitControls 的"视角中心"
      // 把它设为模型中心，相机初始就会对准模型，而不是空无一物的原点
      controls.target.copy(center);

      // 立刻把相机也摆到机器人附近（而不是从原点慢慢飞过去）
      // 保持"相机在机器人后方、高一点"的相对关系，和 tick 里的跟随逻辑一致
      // 机器人脚下在 y=0，相机高度 2.5，后方 Z 偏移 4（比之前的 5 略近一点）
      camera.position.set(
        model.position.x,
        2.5,
        model.position.z + 4,
      );
      // 让相机看向机器人中心（target 已设置为 center，这里直接 lookAt 一次保险）
      camera.lookAt(center);

      // 缓存所有动画 clip
      gltf.animations.forEach((clip) => {
        clips[clip.name] = clip;
      });
      console.log("[patrol] 可用动画：", Object.keys(clips));

      // 初始化 mixer，默认播放选中的动画
      mixer = new THREE.AnimationMixer(model);
      playAnim(selectedAnim);

      // 通知外部：GLB 已加载完成，可以关闭 loading 遮罩
      readyCb?.();
    },
    undefined,
    (err) => {
      console.error("[patrol] GLB 加载失败：", err);
      // 加载失败也通知外部，避免 loading 永远转下去
      readyCb?.();
    },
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
        userZoneChange?.(zone);
      }
      // 机器人回到 outside 时解锁 ejectActive，允许下次再次触发驱离
      if (zone === "outside" && ejectActive) {
        ejectActive = false;
      }
    }

    if (model && mixer) {
      // 驱离是一帧内完成的瞬移，这里只需处理玩家 WASD 移动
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

  // handle 用 getter/setter 暴露，保证外部赋值会同步到闭包内变量
  const handle: PatrolSceneHandle = {
    setAnim(state: PatrolAnimState) {
      selectedAnim = state;
      // 如果不在移动，立即切换
      if (!model || getMoveDirection().lengthSq() === 0) {
        playAnim(state);
      }
    },
    forceEject() {
      startEject();
    },
    dispose,
    get onZoneChange() {
      return userZoneChange;
    },
    set onZoneChange(cb) {
      userZoneChange = cb;
    },
    get onEjectDone() {
      return ejectDoneCb;
    },
    set onEjectDone(cb) {
      ejectDoneCb = cb;
    },
    get onReady() {
      return readyCb;
    },
    set onReady(cb) {
      readyCb = cb;
    },
  };

  return handle;
}
