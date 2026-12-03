---
name: threejs-glb-hover-float
description: 在 Vue + Three.js 项目中加载 public/models 下的 GLB 模型，实现鼠标悬停检测、上下正弦浮动、lerp 平滑回落、播放 GLB 自带动画、SpotLight 单点打光。Use when the user asks to place a GLB next to an existing scene, add hover float animation, or tune a spotlight that targets a robot / character in this repo. Do not use for plain geometry, FBX, or non-Vite projects.
---

# Three.js GLB 悬停浮动 + SpotLight 打光

适用于本仓库 Vue3 + Vite + Three.js 项目（`src/views/*/XxxScene.ts`）。

## 关键约定

- GLB 资源放在 `public/models/xxx.glb`，加载路径写 `/models/xxx.glb`（Vite 绝对路径，不带 `public` 前缀）
- 模型加载回调里把 `model`、`mixer`、`hovered` 三个变量提到外层闭包，tick 循环里才能访问
- Raycaster 悬停检测走 `pointermove` 事件（不要复用 `pointerdown/up`），命中判断用 `intersectObject(model, true).length > 0`
- 光标反馈：`renderer.domElement.style.cursor = hovered ? "pointer" : "default"`
- dispose 必须解绑 `pointermove`，否则组件销毁后内存泄漏

## 标准代码骨架

```ts
// ---------- GLB 模型加载 ----------
let glbModel: THREE.Object3D | null = null;
let glbMixer: THREE.AnimationMixer | null = null;
let glbHovered = false;
const BASE_Y = 1.2; // 基准 Y：比 1 略高，避免浮动最低点扎地

new GLTFLoader().load("/models/xxx.glb", (gltf) => {
  const model = gltf.scene;
  model.position.set(3.2, BASE_Y, 0);
  model.scale.setScalar(5);
  scene.add(model);
  glbModel = model;

  // 播放 GLB 自带动画（如果有）
  if (gltf.animations.length > 0) {
    glbMixer = new THREE.AnimationMixer(model);
    gltf.animations.forEach((clip) => glbMixer!.clipAction(clip).play());
  }

  // 以机器人为中心的 SpotLight
  const spot = new THREE.SpotLight(0xffffff, 18, 30, Math.PI / 3.5, 0.5, 1.0);
  spot.position.set(0, 8, 5);
  spot.target = robot; // 对准机器人总装组，而不是 GLB
  scene.add(spot);
  scene.add(spot.target);
});

// ---------- 悬停检测 ----------
const hoverRaycaster = new THREE.Raycaster();
const hoverPointer = new THREE.Vector2();
const onPointerMove = (e: PointerEvent) => {
  if (!glbModel) return;
  const rect = renderer.domElement.getBoundingClientRect();
  hoverPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  hoverPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  hoverRaycaster.setFromCamera(hoverPointer, camera);
  glbHovered = hoverRaycaster.intersectObject(glbModel, true).length > 0;
  renderer.domElement.style.cursor = glbHovered ? "pointer" : "default";
};
renderer.domElement.addEventListener("pointermove", onPointerMove);
```

tick 循环里（在 `controls.update()` 之前）：

```ts
if (glbModel) {
  glbMixer?.update(dt);
  if (glbHovered) {
    // 悬停：正弦上下浮动 + 轻微摇摆
    glbModel.position.y = BASE_Y + Math.sin(t * 2) * 0.2;
    glbModel.rotation.y = Math.sin(t * 0.8) * 0.15;
  } else {
    // 离开：lerp 平滑回落，避免突兀跳变
    glbModel.position.y += (BASE_Y - glbModel.position.y) * 0.08;
    glbModel.rotation.y += (0 - glbModel.rotation.y) * 0.08;
  }
}
```

dispose 里：

```ts
renderer.domElement.removeEventListener("pointermove", onPointerMove);
```

## 调参速查

| 现象 | 改哪里 |
|---|---|
| 浮动最低点扎进地面 | `BASE_Y` 调大（1.0 → 1.2）或幅度 `0.2` 调小 |
| 浮动太快/太慢 | `Math.sin(t * 2)` 里的 `2` 速度 |
| 浮动幅度太大 | `* 0.2` 改成 `0.1` |
| 摇摆太明显 | `* 0.15` 改成 `0.05` |
| 离开时回落生硬 | `* 0.08` 调小（如 0.04）更柔 |
| SpotLight 太亮 | `SpotLight` 第二个参数（强度）调小 |
| SpotLight 光圈太小 | 第四个参数 `Math.PI / 3.5` 调大（最大 π/2） |
| GLB 没动画但想加 | tick 里加 `model.rotation.y = t * 0.5` 之类 |

## 易错点

- 不要把 `model` / `mixer` 写在 `load` 回调内部局部变量——tick 里访问不到
- `spot.target` 必须 `scene.add(spot.target)`，否则光锥方向不更新
- GLB 加载是异步的，tick 里必须判 `if (glbModel)` 防空
- 悬停检测和点击检测用的是两个不同 Raycaster，不要共用 `pointer` 向量
