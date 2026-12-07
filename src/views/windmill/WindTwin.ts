/* 风力发电机数字孪生（Procedural wind turbine digital twin）
 * Three.js r160，自定义玻璃/能量流 Shader
 * 从 three-screen-lab/model.js 迁移而来，把 T 别名换成完整 THREE 命名空间
 *
 * ===== 整机物理原理（简化）=====
 *
 *  风 → 【三片叶片】→【轮毂】→【低速主轴】→【齿轮箱】→【联轴器】→【发电机】→【变流器】→ 电网
 *       (空气动力)   (旋转)    (~15 RPM)     (升速100x)                (电磁感应)  (整流)
 *
 *  能量流路径：空气 → 叶片 → 旋转机械能 → 电能 → 稳定电流
 *
 * ===== 代码内的主要 group 对应关系 =====
 *  rotor       叶轮总成（三片叶片 + 轮毂）
 *  shaft       低速主轴（扭矩大、转速低）
 *  gearbox     齿轮箱（把 15 RPM 升到 1500 RPM）
 *  coupling    联轴器（连接齿轮箱和发电机，缓冲振动）
 *  gen         发电机（电磁感应，机械能 → 电能）
 *  rear        变流器（把不稳定的交流电整流成稳定电流）
 *  casing      机舱外壳（透明玻璃，保护内部）
 *  tower       塔筒（支撑整个机舱）
 *  yaw         偏航轴承（让机舱随风向旋转对风）
 *  flowGroup   能量流可视化（发光粒子，模拟"电流"在内部流动）
 */
import * as THREE from "three";

const TAU = Math.PI * 2; // 圆周率的两倍，用于旋转角度

export interface WindTwinHandle {
  setRunning(v: boolean): void;
  setWire(v: boolean): void;
  setExplode(v: boolean): void;
  setFlow(v: boolean): void;
  setCool(v: boolean): void;
  setAuto(v: boolean): void;
  reset(): void;
  production(): void;
  selectUnit(id: string): void;
  dispose(): void;
}

export function createWindTwin(
  host: HTMLElement,
  onPart?: (part: string) => void,
): WindTwinHandle {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 150);
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.23;
  const canvas = renderer.domElement;
  canvas.id = "wind-3d-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    "三维风机模型：拖动旋转，滚轮缩放，点击部件查看详情",
  );
  host.replaceChildren(canvas);

  // ---- environment studio gradient  环境工作室渐变 ----
  const studio = document.createElement("canvas");
  studio.width = 512;
  studio.height = 256;
  const sx = studio.getContext("2d")!;
  const sg = sx.createLinearGradient(0, 0, 0, 256);
  sg.addColorStop(0, "#b8c9e5");
  sg.addColorStop(0.28, "#3d526b");
  sg.addColorStop(0.48, "#1c293c");
  sg.addColorStop(0.7, "#17212e");
  sg.addColorStop(1, "#263746");
  sx.fillStyle = sg;
  sx.fillRect(0, 0, 512, 256);
  sx.fillStyle = "#dce7ef";
  sx.fillRect(90, 30, 30, 100);
  sx.fillStyle = "#819cae";
  sx.fillRect(350, 45, 45, 85);
  const envTex = new THREE.CanvasTexture(studio);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(envTex);
  scene.environment = envTarget.texture;
  envTex.dispose();
  pmrem.dispose();

  // ---- lights  灯光 ----
  scene.add(new THREE.HemisphereLight(0xdceeff, 0x24314a, 2));
  const key = new THREE.DirectionalLight(0xf4f5ff, 3.7);
  key.position.set(-9, 12, 10);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x7fbed0, 2.5);
  fill.position.set(4, 2, -9);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xaaa5d5, 1.8);
  rim.position.set(9, 9, 3);
  scene.add(rim);

  // ---- groups  组 ----
  const root = new THREE.Group();
  scene.add(root);
  const casing = new THREE.Group();
  const internals = new THREE.Group();
  const rotor = new THREE.Group();
  const tower = new THREE.Group();
  const flowGroup = new THREE.Group();
  const technical = new THREE.Group();
  root.add(casing, internals, rotor, tower, flowGroup, technical);
  rotor.position.x = -3.15;

  // ---- materials  材质 ----
  const materials = {
    alloy: new THREE.MeshStandardMaterial({
      color: 0xb5c2ca,
      metalness: 0.8,
      roughness: 0.3,
    }),
    silver: new THREE.MeshStandardMaterial({
      color: 0xd6e1df,
      metalness: 0.6,
      roughness: 0.26,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: 0x304351,
      metalness: 0.78,
      roughness: 0.38,
    }),
    black: new THREE.MeshStandardMaterial({
      color: 0x17232e,
      metalness: 0.55,
      roughness: 0.48,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: 0xb1a98a,
      metalness: 0.74,
      roughness: 0.34,
    }),
    teal: new THREE.MeshStandardMaterial({
      color: 0x61c4cd,
      metalness: 0.58,
      roughness: 0.3,
      emissive: 0x0c343c,
      emissiveIntensity: 0.5,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: 0xc2d6df,
      metalness: 0.34,
      roughness: 0.38,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xc38960,
      metalness: 0.8,
      roughness: 0.3,
    }),
  };

  // ---- glass shader  玻璃着色器 ----
  const glassUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.25 },
    uWire: { value: 0 },
    uCool: { value: 0 },
  };
  const glass = new THREE.ShaderMaterial({
    uniforms: glassUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // 顶点着色器
    vertexShader: `varying vec3 vN,vV,vP;varying vec2 vUv;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-p.xyz;vP=position;gl_Position=projectionMatrix*p;}`,
    // 片元着色器
    fragmentShader: `uniform float uTime,uOpacity,uWire,uCool;varying vec3 vN,vV,vP;varying vec2 vUv;
float line(vec2 q){vec2 d=abs(fract(q+.5)-.5)/max(fwidth(q),vec2(.0001));return 1.-smoothstep(0.,.65,min(d.x,d.y));}
void main(){vec3 N=normalize(vN),V=normalize(vV);float f=pow(1.-abs(dot(N,V)),2.6);float grid=line(vUv*vec2(22.,14.));float stripe=pow(max(0.,dot(N,normalize(vec3(-.2,.9,.4)))),14.);float angle=dot(N,V);vec3 tint=mix(vec3(.47,.57,.68),vec3(.45,.29,.72),uCool);vec3 c=tint*.48+vec3(.79,.9,1.)*f*.9+vec3(.54,.66,.77)*grid*.28+stripe*.32;float a=uOpacity+f*.43+grid*.09+stripe*.12;float wireAlpha=grid*.4+f*.35;c=mix(c,vec3(.61,.55,1.)*(grid+f),uWire);a=mix(a,wireAlpha,uWire);gl_FragColor=vec4(c,a);}`,
  });
  const bladeGlass = glass.clone();
  bladeGlass.uniforms = { ...glassUniforms, uOpacity: { value: 0.16 } };
  const wireMaterial = new THREE.LineBasicMaterial({
    color: 0x9b8cff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const outlineMat = new THREE.LineBasicMaterial({
    color: 0xcbe6ee,
    transparent: true,
    opacity: 0.54,
  });

  const partMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Group[] = [];
  const exploded: {
    o: THREE.Group;
    base: THREE.Vector3;
    offset: THREE.Vector3;
  }[] = [];

  let running = true;
  let wire = false;
  let explodeTarget = 0;
  let explosion = 0;
  let energy = false;
  let auto = false;
  let paused = false;
  let frame = 0;
  let disposed = false;

  function mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
    part?: string,
  ): THREE.Mesh {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    parent.add(o);
    if (part) {
      o.userData.part = part;
      partMeshes.push(o);
    }
    return o;
  }

  const geometryCache = new Map<string, THREE.BufferGeometry>();
  function sharedGeometry(key: string, create: () => THREE.BufferGeometry) {
    if (!geometryCache.has(key)) geometryCache.set(key, create());
    return geometryCache.get(key)!;
  }

  function box(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material = materials.alloy,
    parent: THREE.Object3D = internals,
    part?: string,
  ) {
    const o = mesh(
      sharedGeometry("box", () => new THREE.BoxGeometry(1, 1, 1)),
      mat,
      parent,
      x,
      y,
      z,
      part,
    );
    o.scale.set(sx, sy, sz);
    return o;
  }

  function cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
    mat: THREE.Material = materials.alloy,
    parent: THREE.Object3D = internals,
    part?: string,
    segments = 56,
  ) {
    const o = mesh(
      sharedGeometry(
        "cylinder:" + segments,
        () => new THREE.CylinderGeometry(1, 1, 1, segments, 1),
      ),
      mat,
      parent,
      x,
      y,
      z,
      part,
    );
    o.scale.set(r, len, r);
    o.rotation.z = Math.PI / 2;
    return o;
  }

  function ring(
    x: number,
    y: number,
    z: number,
    r: number,
    tube: number,
    mat: THREE.Material = materials.silver,
    parent: THREE.Object3D = internals,
    part?: string,
  ) {
    const o = mesh(
      sharedGeometry(
        `torus:${r}:${tube}`,
        () => new THREE.TorusGeometry(r, tube, 8, 80),
      ),
      mat,
      parent,
      x,
      y,
      z,
      part,
    );
    o.rotation.y = Math.PI / 2;
    return o;
  }

  function link(
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    mat: THREE.Material = materials.silver,
    parent: THREE.Object3D = internals,
  ) {
    const av = new THREE.Vector3(...a);
    const bv = new THREE.Vector3(...b);
    const d = bv.clone().sub(av);
    const o = mesh(
      new THREE.CylinderGeometry(r, r, d.length(), 10),
      mat,
      parent,
    );
    o.position.copy(av.add(bv).multiplyScalar(0.5));
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return o;
  }

  function tube(
    points: [number, number, number][],
    r: number,
    mat: THREE.Material,
    parent: THREE.Object3D = internals,
  ) {
    return mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
        40,
        r,
        7,
        false,
      ),
      mat,
      parent,
    );
  }

  function outline(o: THREE.Mesh, mat: THREE.LineBasicMaterial = outlineMat) {
    const l = new THREE.LineSegments(
      new THREE.EdgesGeometry(o.geometry, 25),
      mat,
    );
    o.add(l);
    return l;
  }

  function bolts(
    x: number,
    r: number,
    count: number,
    parent: THREE.Object3D = internals,
  ) {
    const geo = sharedGeometry(
      "bolt",
      () => new THREE.CylinderGeometry(0.045, 0.045, 0.07, 6),
    );
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count;
      const b = mesh(
        geo,
        materials.dark,
        parent,
        x,
        Math.cos(a) * r,
        Math.sin(a) * r,
      );
      b.rotation.z = Math.PI / 2;
    }
  }

  function groupPart(name: string, offset: [number, number, number]) {
    const g = new THREE.Group();
    g.userData.part = name;
    internals.add(g);
    exploded.push({
      o: g,
      base: g.position.clone(),
      offset: new THREE.Vector3(...offset),
    });
    return g;
  }

  // ===== 底座、支撑滑轨、纵向传动链 =====
  // 物理上：所有部件都装在这块"床板"上，像台架试验台
  const bed = groupPart("bedplate", [0, -1.1, 0]);
  box(1.7, -1.15, 0, 8.5, 0.27, 2.22, materials.dark, bed, "bedplate");
  for (const z of [-0.94, 0.94]) {
    box(1.55, -0.92, z, 8.3, 0.22, 0.17, materials.alloy, bed);
    for (let x = -2; x < 6; x += 0.72)
      box(x, -0.73, z, 0.16, 0.25, 0.26, materials.silver, bed);
  }

  // 低速主轴：直接连接叶轮，转速 ~15 RPM，扭矩很大
  // 上面套三个"轴承座"（cyl + ring + bolts），把主轴架起来
  const shaft = groupPart("shaft", [-1.2, 0, 0]);
  cyl(-1.9, 0, 0, 0.43, 2.6, materials.alloy, shaft, "shaft");
  for (const x of [-2.6, -1.85, -0.87]) {
    cyl(x, 0, 0, 0.75, 0.27, materials.silver, shaft, "shaft");
    ring(x - 0.14, 0, 0, 0.64, 0.07, materials.bronze, shaft); // 铜套 = 轴承内衬
    bolts(x - 0.16, 0.62, 16, shaft); // 16 颗螺栓固定
    box(x, -0.68, 0, 0.42, 0.62, 1.45, materials.dark, shaft); // 轴承座下壳
  }

  // 齿轮箱：把低速主轴的 ~15 RPM 升到发电机需要的 ~1500 RPM
  // gearRotor 是齿轮箱内部的旋转部件（一圈小齿 = 行星齿轮）
  const gear = groupPart("gearbox", [0, 0, 1.2]);
  cyl(0.25, 0, 0, 1.06, 1.7, materials.alloy, gear, "gearbox");
  cyl(-0.65, 0, 0, 1.16, 0.17, materials.silver, gear, "gearbox");
  cyl(1.13, 0, 0, 0.9, 0.15, materials.dark, gear, "gearbox");
  bolts(-0.75, 0.98, 28, gear);
  for (let x = -0.48; x < 1.1; x += 0.12)
    ring(x, 0, 0, 1.065, 0.025, materials.dark, gear);
  const gearRotor = new THREE.Group();
  gear.add(gearRotor);
  spinParts.push(gearRotor); // 加入旋转部件列表，animate 时跟着转
  cyl(-0.81, 0, 0, 0.45, 0.12, materials.bronze, gearRotor);
  // 48 颗小齿 = 齿轮外圈（模拟真实齿轮的一圈齿）
  for (let i = 0; i < 48; i++) {
    const a = (TAU * i) / 48;
    const t = box(
      -0.84,
      Math.cos(a) * 0.58,
      Math.sin(a) * 0.58,
      0.1,
      0.13,
      0.1,
      materials.silver,
      gearRotor,
    );
    t.rotation.x = -a;
  }
  // 3 个行星齿轮：绕中心轴旋转（真实齿轮箱的行星架结构）
  for (let a = 0; a < TAU; a += TAU / 3) {
    const y = Math.cos(a) * 0.72;
    const z = Math.sin(a) * 0.72;
    cyl(-0.88, y, z, 0.27, 0.15, materials.bronze, gearRotor);
    ring(-0.99, y, z, 0.2, 0.025, materials.silver, gearRotor);
  }
  for (const z of [-0.9, 0.9])
    box(0.25, -0.86, z, 1.8, 0.46, 0.38, materials.dark, gear);

  // 联轴器：连接齿轮箱输出和发电机输入，缓冲振动、补偿对中误差
  const coupling = groupPart("coupling", [0.8, 0, 0]);
  cyl(1.55, 0, 0, 0.3, 1.4, materials.dark, coupling, "coupling");
  for (const x of [1.15, 1.4, 1.65, 1.9]) {
    cyl(x, 0, 0, 0.48, 0.12, materials.silver, coupling);
    ring(x, 0, 0, 0.47, 0.025, materials.teal, coupling); // 青色环 = 弹性联轴节
  }

  // 发电机：电磁感应，把旋转机械能变成交流电
  // 外壳 52 条散热筋（i%5==0 用深色 = 检修口）
  const gen = groupPart("generator", [2.0, 0, 0]);
  cyl(3.45, 0, 0, 0.86, 2.85, materials.alloy, gen, "generator");
  cyl(2.02, 0, 0, 0.94, 0.18, materials.dark, gen, "generator");
  cyl(4.9, 0, 0, 0.89, 0.16, materials.silver, gen, "generator");
  bolts(2.13, 0.76, 22, gen);
  bolts(5, 0.73, 22, gen);
  for (let i = 0; i < 52; i++) {
    const a = (TAU * i) / 52;
    const o = box(
      3.5,
      Math.cos(a) * 0.88,
      Math.sin(a) * 0.88,
      2.5,
      0.075,
      0.055,
      i % 5 === 0 ? materials.dark : materials.alloy,
      gen,
    );
    o.rotation.x = a;
  }
  for (const x of [2.35, 4.65]) ring(x, 0, 0, 0.9, 0.07, materials.dark, gen);
  box(3.6, 0.98, -0.15, 1.4, 0.42, 1.0, materials.silver, gen, "generator");
  outline(box(3.6, 1.2, -0.15, 1.42, 0.06, 1.02, materials.ceramic, gen));
  for (const z of [-0.65, 0.65]) {
    box(3.4, -0.9, z, 2.1, 0.32, 0.31, materials.dark, gen);
    link([2.9, -1, z], [2.8, -0.55, z], 0.09, materials.alloy, gen);
  }
  // 24 个铜环 = 发电机输出接线端子（电流从这里出去）
  for (let i = 0; i < 24; i++) {
    const a = (TAU * i) / 24;
    ring(
      4.99,
      Math.cos(a) * 0.54,
      Math.sin(a) * 0.54,
      0.105,
      0.026,
      materials.copper,
      gen,
    );
  }

  // 变流器（converter）：把发电机出来的不稳定交流电，整流成稳定直流，再逆变回符合电网标准的交流电
  // 两侧黑色面板 = 功率模块散热片，银色顶盖 = 冷却风罩
  const rear = groupPart("converter", [1.8, 0, -1.2]);
  box(5.5, 0.2, 0, 1.0, 1.7, 1.9, materials.alloy, rear, "converter");
  for (const z of [-0.97, 0.97]) {
    const face = box(5.5, 0.2, z, 1.02, 1.65, 0.03, materials.dark, rear);
    outline(face);
    for (let y = -0.37; y < 0.8; y += 0.13)
      box(5.52, y, z * 1.01, 0.68, 0.035, 0.024, materials.alloy, rear);
  }
  box(5.56, 1.13, 0, 1.2, 0.22, 2.0, materials.silver, rear);
  // 青色和黑色的弯曲管道 = 油冷/水冷管路（带走变流器和发电机的热量）
  for (const z of [-1.05, 1.05]) {
    tube(
      [
        [-1.2, -0.55, z],
        [-0.8, -0.9, z],
        [2, -0.9, z],
        [3.8, -0.6, z],
        [5.2, -0.55, z],
      ],
      0.045,
      materials.teal,
    );
    tube(
      [
        [-1, -0.65, z],
        [0, -0.65, z],
        [1.3, -0.8, z],
        [5, -0.8, z],
      ],
      0.035,
      materials.black,
    );
  }
  // 两侧支撑柱（深色 + 斜拉合金杆）
  for (const x of [-1.3, 0.2, 1.7, 3.2, 4.7])
    for (const z of [-1.15, 1.15]) {
      link([x, -1, z], [x, 1.2, z], 0.026, materials.dark);
      link([x, -1, z], [x + 0.65, 1.2, z], 0.015, materials.alloy);
    }

  // ===== 偏航轴承 + 透明塔筒颈部 =====
  // 偏航轴承（yaw bearing）：让整个机舱能绕垂直轴旋转，从而始终对准风向
  // 塔筒是半透明的（towerShell 用 bladeGlass 材质），可以看到内部
  mesh(
    new THREE.CylinderGeometry(0.95, 1.02, 0.42, 96),
    materials.dark,
    tower,
    1.7,
    -1.52,
    0,
    "yaw",
  );
  for (const y of [-1.4, -1.64]) {
    const r = mesh(
      new THREE.TorusGeometry(0.96, 0.06, 8, 80),
      materials.silver,
      tower,
      1.7,
      y,
      0,
    );
    r.rotation.x = Math.PI / 2;
  }
  // 透明塔筒外壳：上细下粗的圆锥筒（真实塔筒就是这样，底部粗稳、顶部细省材料）
  const towerShell = mesh(
    new THREE.CylinderGeometry(0.81, 1.08, 6.5, 64, 12, true),
    bladeGlass,
    tower,
    1.7,
    -5.0,
    0,
    "yaw",
  );
  outline(
    towerShell,
    new THREE.LineBasicMaterial({
      color: 0x789aaf,
      transparent: true,
      opacity: 0.1,
    }),
  );
  // 6 道蓝色环 = 塔筒的分段焊缝/加强筋
  for (let i = 0; i < 6; i++) {
    const y = -2 - i;
    const o = mesh(
      new THREE.TorusGeometry(0.86 + i * 0.04, 0.016, 5, 64),
      wireMaterial,
      tower,
      1.7,
      y,
      0,
    );
    o.rotation.x = Math.PI / 2;
  }

  // ===== 机舱外壳（圆角锥形壳体放样） =====
  // 用 44 个纵向截面 × 80 个圆周点 参数化生成
  // 前端（t=0）圆润饱满（nose 凸起），后端（t=1）逐渐收窄（tail 收缩）
  // 物理意义：机舱外壳是流线型的，减小风阻
  const shellPositions: number[] = [];
  const shellUvs: number[] = [];
  const shellIndices: number[] = [];
  const sections = 44;
  const sides = 80;
  function shellPoint(t: number, a: number): [number, number, number] {
    // t ∈ [0,1]：从机头到机尾；a ∈ [0,TAU]：圆周角度
    const x = -2.6 + t * 9.05; // 机头在 x=-2.6，机尾在 x=6.45
    // nose：前端 16% 长度内用正弦曲线鼓出，模拟"猪头状"的叶轮底座
    const nose = 0.72 + 0.28 * Math.sin((Math.min(t / 0.16, 1) * Math.PI) / 2);
    // tail：后端 5 次幂快速收缩（t^5），让机尾收得更窄
    const tail = 1 - 0.16 * Math.pow(t, 5);
    const h = 1.46 * nose * tail; // 半高
    const w = 1.3 * nose * tail; // 半宽
    const sn = Math.sin(a);
    const cs = Math.cos(a);
    // 用 sign(cs) * |cs|^0.54 让上下方向比左右方向更鼓，形成椭圆形截面
    return [
      x,
      0.15 + Math.sign(cs) * Math.pow(Math.abs(cs), 0.54) * h,
      Math.sign(sn) * Math.pow(Math.abs(sn), 0.54) * w,
    ];
  }
  for (let i = 0; i <= sections; i++)
    for (let j = 0; j <= sides; j++) {
      const t = i / sections;
      const a = (j / sides) * TAU;
      shellPositions.push(...shellPoint(t, a));
      shellUvs.push(t, j / sides);
      if (i < sections && j < sides) {
        const n = i * (sides + 1) + j;
        shellIndices.push(
          n,
          n + sides + 1,
          n + 1,
          n + 1,
          n + sides + 1,
          n + sides + 2,
        );
      }
    }
  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(shellPositions, 3),
  );
  shellGeo.setAttribute("uv", new THREE.Float32BufferAttribute(shellUvs, 2));
  shellGeo.setIndex(shellIndices);
  shellGeo.computeVertexNormals();
  const shell = mesh(shellGeo, glass, casing, 0, 0, 0, "casing");
  shell.renderOrder = 4;
  for (const t of [0, 0.15, 0.4, 0.68, 1]) {
    const points: THREE.Vector3[] = [];
    for (let j = 0; j <= 80; j++)
      points.push(new THREE.Vector3(...shellPoint(t, (j / 80) * TAU)));
    const l = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      t === 0 || t === 1 ? outlineMat : wireMaterial,
    );
    casing.add(l);
  }
  for (const a of [
    Math.PI * 0.22,
    Math.PI * 0.78,
    Math.PI * 1.22,
    Math.PI * 1.78,
  ]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 44; i++)
      pts.push(new THREE.Vector3(...shellPoint(i / 44, a)));
    casing.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        wireMaterial,
      ),
    );
  }
  // V/L monogram
  const vlA = box(
    1.2,
    -0.05,
    1.315,
    0.075,
    0.76,
    0.045,
    materials.teal,
    casing,
  );
  vlA.rotation.z = 0.28;
  const vlB = box(
    1.45,
    -0.05,
    1.315,
    0.075,
    0.76,
    0.045,
    materials.teal,
    casing,
  );
  vlB.rotation.z = -0.28;
  box(1.95, -0.05, 1.315, 0.075, 0.76, 0.045, materials.teal, casing);
  box(2.18, -0.4, 1.315, 0.52, 0.075, 0.045, materials.teal, casing);

  // Rear service hood
  const hoodGeo = new THREE.PlaneGeometry(2.9, 2.68, 16, 18);
  const hp = hoodGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i);
    const y = hp.getY(i);
    hp.setXYZ(i, x + 4.4, 2.0 + Math.sin((x / 2.9 + 0.5) * Math.PI) * 0.5, y);
  }
  hoodGeo.computeVertexNormals();
  const hood = mesh(hoodGeo, glass, casing, 0, 0, 0, "casing");
  hood.renderOrder = 5;
  outline(hood);
  for (const z of [-1.3, 1.3])
    link([5.9, 1.25, z], [5.9, 2.15, z], 0.026, materials.silver, casing);

  // ===== 中空轮毂、变桨轴承、三片叶片 =====
  // 轮毂：连接低速主轴和三片叶片的"球头"
  const rotorFrame = new THREE.Group();
  rotor.add(rotorFrame);
  // 半透明半球罩住轮毂（能看到内部结构）
  mesh(
    new THREE.SphereGeometry(1.13, 48, 24, 0, TAU, 0, Math.PI),
    glass,
    rotorFrame,
    -0.28,
    0,
    0,
    "rotor",
  );
  const hubShell = rotorFrame.children[
    rotorFrame.children.length - 1
  ] as THREE.Mesh;
  hubShell.scale.set(1.15, 1, 1);
  hubShell.renderOrder = 4;
  // 轮毂内部的主轴连接
  cyl(0, 0, 0, 0.56, 1.3, materials.silver, rotorFrame, "rotor");
  cyl(-0.7, 0, 0, 0.42, 0.14, materials.dark, rotorFrame, "rotor");
  ring(-1.05, 0, 0, 0.56, 0.035, materials.silver, rotorFrame);

  // 三片叶片：每隔 120° 一片，绕 X 轴旋转分布
  for (let a = 0; a < TAU; a += TAU / 3) {
    const arm = new THREE.Group();
    arm.rotation.x = a;
    rotorFrame.add(arm); // arm 是每片叶片的"根部基座"

    // 变桨轴承（pitch bearing）：让叶片绕自身轴线旋转，改变攻角
    // 物理意义：风大时减小攻角（顺桨）保护风机，风小时增大攻角提效
    mesh(
      new THREE.CylinderGeometry(0.57, 0.57, 0.23, 64),
      materials.silver,
      arm,
      -0.1,
      0.93,
      0,
      "pitch",
    );
    for (const yy of [0.84, 1.04]) {
      const r = mesh(
        new THREE.TorusGeometry(0.54, 0.045, 8, 64),
        materials.bronze,
        arm,
        -0.1,
        yy,
        0,
      );
      r.rotation.x = Math.PI / 2;
    }
    // 18 颗螺栓固定变桨轴承
    for (let j = 0; j < 18; j++) {
      const b = (TAU * j) / 18;
      mesh(
        sharedGeometry(
          "pitch-bolt",
          () => new THREE.CylinderGeometry(0.028, 0.028, 0.07, 6),
        ),
        materials.dark,
        arm,
        -0.1 + Math.cos(b) * 0.47,
        1.08,
        Math.sin(b) * 0.47,
      );
    }
    // 三根液压杆 = 变桨驱动器（推动叶片旋转变桨）
    link([-0.65, 0.05, 0.1], [-0.1, 0.95, 0.2], 0.06, materials.alloy, arm);
    link([-0.7, 0.2, -0.08], [0.25, 0.87, -0.2], 0.045, materials.bronze, arm);
    link([-0.6, 0.4, 0.3], [0.12, 0.92, 0.3], 0.034, materials.silver, arm);
    box(-0.48, 0.45, 0.1, 0.38, 0.22, 0.32, materials.ceramic, arm);

    // ===== 叶片本体：参数化翼型生成（不是简单圆柱！） =====
    // nr=50 个径向截面（从根部到尖部），nc=22 个圆周点
    // 翼型 = 上下弧面不对称，前端厚后端薄，模拟真实风力叶片的气动外形
    const bp: number[] = [];
    const bu: number[] = [];
    const bi: number[] = [];
    const nr = 50;
    const nc = 22;
    for (let i = 0; i <= nr; i++) {
      const t = i / nr; // t ∈ [0,1]：从叶片根部到尖部
      // 叶片长度：从 r=1.06 到 r=8.76（总长约 7.7 米）
      const r = 1.06 + t * 7.7;
      // chord（弦长）：根部粗（1.0），中段最宽（~2.95），尖部收窄到 0.2
      // 用 sin(t^0.55 * π) 模拟"叶根宽、叶尖窄"的翼型分布
      const chord =
        (1.0 + 1.95 * Math.sin(Math.pow(t, 0.55) * Math.PI)) *
        (1 - 0.93 * Math.pow(t, 2.5));
      // twist（扭转角）：根部 30°，尖部 -5°（扭转角让叶片每一段都能有效迎风吹）
      const twist = 0.4 * (1 - t) - 0.1;
      for (let j = 0; j <= nc; j++) {
        const u = j / nc; // u ∈ [0,1]：圆周一圈
        const theta = u * TAU;
        const zz = Math.cos(theta) * chord * 0.5; // 翼型半宽
        // thickness（厚度）：根部厚（0.12），尖部薄（0.015），用 sin(theta) 让上下不对称
        const thickness = (0.12 * (1 - t) + 0.015) * Math.sin(theta);
        const xx =
          -0.1 +
          Math.sin(theta) * chord * 0.11 +
          Math.sin(twist) * zz -
          0.45 * Math.pow(t, 2);
        bp.push(xx, r, Math.cos(twist) * zz + thickness);
        bu.push(t, u);
        if (i < nr && j < nc) {
          const n = i * (nc + 1) + j;
          bi.push(n, n + 1, n + nc + 1, n + 1, n + nc + 2, n + nc + 1);
        }
      }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3));
    bg.setAttribute("uv", new THREE.Float32BufferAttribute(bu, 2));
    bg.setIndex(bi);
    bg.computeVertexNormals();
    const b = mesh(bg, bladeGlass, arm, 0, 0, 0, "blade");
    b.renderOrder = 3;
    // 叶片前缘轮廓线（高亮显示气动外形）
    const contour: THREE.Vector3[] = [];
    for (let i = 0; i <= nr; i++) {
      const v = i * (nc + 1) * 3;
      contour.push(new THREE.Vector3(bp[v], bp[v + 1], bp[v + 2]));
    }
    for (let i = nr; i >= 0; i--) {
      const v = (i * (nc + 1) + nc / 2) * 3;
      contour.push(new THREE.Vector3(bp[v], bp[v + 1], bp[v + 2]));
    }
    arm.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(contour),
        new THREE.LineBasicMaterial({
          color: 0xb3ccdb,
          transparent: true,
          opacity: 0.37,
        }),
      ),
    );
  }
  rotor.rotation.x = -0.25; // 叶轮整体略微前倾，避开塔筒

  // ===== 能量流可视化（Energy flow shader path） =====
  // 这条发光管道 = 模拟"电能"在风机内部的流动路径
  // 路径：叶轮(-3.5) → 齿轮箱 → 发电机(4.6) → 变流器(5.4) → 塔筒底部(1.7,-6) → 电网
  // 配合 90 个发光粒子(sparkle)沿路径运动，直观展示能量传递
  const flowUniforms = { uTime: { value: 0 }, uOn: { value: 0 } };
  const flowMat = new THREE.ShaderMaterial({
    uniforms: flowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "uniform float uTime,uOn;varying vec2 vUv;void main(){float d=fract(vUv.x*9.-uTime*.65);float pulse=pow(max(0.,1.-d),8.);gl_FragColor=vec4(vec3(.13,.9,1.)*(.25+pulse),(.18+pulse*.8)*uOn);}",
  });
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.5, 0, 0),
    new THREE.Vector3(-1.4, 0, 0),
    new THREE.Vector3(1.8, 0, 0),
    new THREE.Vector3(4.6, 0, 0),
    new THREE.Vector3(5.4, -0.6, 0),
    new THREE.Vector3(2, -1.6, 0),
    new THREE.Vector3(1.7, -6, 0),
  ]);
  mesh(new THREE.TubeGeometry(path, 150, 0.065, 10, false), flowMat, flowGroup);
  const sparkleMat = new THREE.PointsMaterial({
    color: 0x7be9ee,
    size: 0.05,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkPos = new Float32Array(90 * 3);
  const sparks = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(sparkPos, 3),
    ),
    sparkleMat,
  );
  flowGroup.add(sparks);

  // ===== Wireframe overlay =====
  const wireGroup = new THREE.Group();
  const wireLinks: { source: THREE.Mesh; line: THREE.LineSegments }[] = [];
  root.add(wireGroup);
  internals.updateMatrixWorld(true);
  internals.traverse((o) => {
    const mo = o as THREE.Mesh;
    if (!mo.isMesh || mo.geometry.type === "TubeGeometry") return;
    const w = new THREE.LineSegments(
      new THREE.EdgesGeometry(mo.geometry, 28),
      new THREE.LineBasicMaterial({
        color: 0x9b8cff,
        transparent: true,
        opacity: 0.48,
      }),
    );
    w.matrixAutoUpdate = false;
    w.matrix.copy(mo.matrixWorld);
    wireGroup.add(w);
    wireLinks.push({ source: mo, line: w });
  });
  wireGroup.visible = false;

  // ===== Instanced mesh batching =====
  let instancedParts = 0;
  let instanceBatches = 0;
  const parents: THREE.Group[] = [];
  root.traverse((o) => {
    if ((o as THREE.Group).isGroup) parents.push(o as THREE.Group);
  });
  for (const parent of parents) {
    const batches = new Map<string, THREE.Mesh[]>();
    for (const o of parent.children) {
      const mo = o as THREE.Mesh;
      const mat = mo.material as THREE.Material & {
        transparent?: boolean;
        isShaderMaterial?: boolean;
      };
      if (
        !mo.isMesh ||
        mo.userData.part ||
        mo.children.length ||
        !mo.visible ||
        mat.transparent ||
        mat.isShaderMaterial
      )
        continue;
      const key = mo.geometry.uuid + ":" + (mo.material as THREE.Material).uuid;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(mo);
    }
    for (const objects of batches.values()) {
      if (objects.length < 3) continue;
      const first = objects[0];
      const batch = new THREE.InstancedMesh(
        first.geometry,
        first.material,
        objects.length,
      );
      objects.forEach((o, i) => {
        o.updateMatrix();
        batch.setMatrixAt(i, o.matrix);
        o.visible = false;
      });
      batch.computeBoundingSphere();
      parent.add(batch);
      instancedParts += objects.length;
      instanceBatches++;
    }
  }
  canvas.dataset.instancedParts = String(instancedParts);
  canvas.dataset.instanceBatches = String(instanceBatches);

  // ===== Orbit interaction =====
  let yawAngle = -0.72;
  let elevation = 0.41;
  let distance = 19.8;
  let drag: { x: number; y: number; startX: number; startY: number } | null =
    null;
  const target = new THREE.Vector3(0.1, -0.35, 0);
  const pointer = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();

  let last = performance.now();
  let clock = 0;

  function updateCamera() {
    camera.position.set(
      target.x + Math.sin(yawAngle) * Math.cos(elevation) * distance,
      target.y + Math.sin(elevation) * distance,
      target.z + Math.cos(yawAngle) * Math.cos(elevation) * distance,
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
    canvas.dataset.yaw = yawAngle.toFixed(3);
    canvas.dataset.zoom = distance.toFixed(2);
  }

  function pick(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - b.left) / b.width) * 2 - 1,
      (-(e.clientY - b.top) / b.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const h = raycaster
      .intersectObjects(partMeshes, false)
      .filter(
        (x) => !["casing", "blade"].includes(x.object.userData.part as string),
      );
    return h[0]?.object.userData.part as string | undefined;
  }

  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    yawAngle -= (e.clientX - drag.x) * 0.006;
    elevation = THREE.MathUtils.clamp(
      elevation + (e.clientY - drag.y) * 0.004,
      -0.45,
      0.85,
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
    updateCamera();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (
      drag &&
      Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5
    ) {
      const p = pick(e);
      if (p) onPart?.(p);
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.012, 15, 37);
      updateCamera();
    },
    { passive: false },
  );
  canvas.addEventListener("dblclick", reset);
  canvas.addEventListener("keydown", (e) => {
    let handled = true;
    if (e.key === "ArrowLeft") yawAngle -= 0.1;
    else if (e.key === "ArrowRight") yawAngle += 0.1;
    else if (e.key === "ArrowUp") elevation = Math.min(0.85, elevation + 0.07);
    else if (e.key === "ArrowDown")
      elevation = Math.max(-0.45, elevation - 0.07);
    else if (e.key === "+" || e.key === "=")
      distance = Math.max(15, distance - 1);
    else if (e.key === "-") distance = Math.min(37, distance + 1);
    else if (e.key.toLowerCase() === "r") reset();
    else handled = false;
    if (handled) {
      e.preventDefault();
      updateCamera();
    }
  });

  function reset() {
    yawAngle = -0.72;
    elevation = 0.41;
    distance = 19.8;
    target.set(0.1, -0.35, 0);
    updateCamera();
  }

  function resize() {
    const b = host.getBoundingClientRect();
    const w = Math.max(1, b.width);
    const h = Math.max(1, b.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  function visibilityChanged() {
    paused = document.hidden;
    last = performance.now();
  }
  document.addEventListener("visibilitychange", visibilityChanged);

  let sampleStart = performance.now();
  let sampleFrames = 0;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  function animate(now: number) {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    const dt = Math.min((now - last) / 1000, 0.045);
    last = now;
    if (paused) return;
    clock += dt;
    glassUniforms.uTime.value = clock;
    flowUniforms.uTime.value = clock;
    if (running && !reduceMotion) {
      rotor.rotation.x += dt * 0.36;
      spinParts.forEach((o) => (o.rotation.x += dt * 0.36));
    }
    if (auto && !drag) {
      yawAngle += dt * 0.055;
      updateCamera();
    }
    explosion = THREE.MathUtils.damp(explosion, explodeTarget, 3.5, dt);
    exploded.forEach(({ o, base, offset }) =>
      o.position.copy(base).addScaledVector(offset, explosion * 1.8),
    );
    casing.position.y = explosion * 2.3 * 1.6;
    rotor.position.x = -3.15 - explosion * 0.9 * 1.6;
    wireGroup.visible = wire;
    if (wire)
      wireLinks.forEach(({ source, line }) => {
        source.updateWorldMatrix(true, false);
        line.matrix.copy(source.matrixWorld);
      });
    flowUniforms.uOn.value = THREE.MathUtils.damp(
      flowUniforms.uOn.value,
      energy && running ? 1 : 0,
      4,
      dt,
    );
    sparkleMat.opacity = flowUniforms.uOn.value * 0.8;
    if (energy) {
      for (let i = 0; i < 90; i++) {
        const p = path.getPoint((i / 90 + clock * 0.055) % 1);
        sparkPos[i * 3] = p.x;
        sparkPos[i * 3 + 1] = p.y;
        sparkPos[i * 3 + 2] = p.z;
      }
      (
        sparks.geometry.attributes.position as THREE.BufferAttribute
      ).needsUpdate = true;
    }
    canvas.dataset.exploded =
      explosion > 0.97 ? "true" : explosion < 0.03 ? "false" : "transition";
    canvas.dataset.running = String(running);
    canvas.dataset.wire = String(wire);
    canvas.dataset.flow = String(energy);
    renderer.render(scene, camera);
    canvas.dataset.ready = "true";
    canvas.dataset.triangles = String(renderer.info.render.triangles);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.geometries = String(renderer.info.memory.geometries);
    sampleFrames++;
    if (now - sampleStart >= 1000) {
      canvas.dataset.fps = (
        (sampleFrames * 1000) /
        (now - sampleStart)
      ).toFixed(1);
      sampleStart = now;
      sampleFrames = 0;
    }
  }

  resize();
  updateCamera();
  frame = requestAnimationFrame(animate);

  return {
    setRunning(v: boolean) {
      running = v;
    },
    setWire(v: boolean) {
      wire = v;
      glassUniforms.uWire.value = v ? 1 : 0;
      internals.visible = !v;
    },
    setExplode(v: boolean) {
      explodeTarget = v ? 1 : 0;
    },
    setFlow(v: boolean) {
      energy = v;
    },
    setCool(v: boolean) {
      glassUniforms.uCool.value = v ? 1 : 0;
      key.color.set(v ? 0x83d1ff : 0xf4f5ff);
    },
    setAuto(v: boolean) {
      auto = v;
    },
    reset,
    production() {
      yawAngle = -0.13;
      elevation = 0.12;
      distance = 30;
      target.set(1, -1.4, 0);
      updateCamera();
    },
    selectUnit(id: string) {
      reset();
      rotor.rotation.x = id === "G1031" ? 0.15 : id === "G1030" ? 0 : -0.25;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
      const geometries = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((o) => {
        const mo = o as THREE.Mesh;
        if (mo.geometry) geometries.add(mo.geometry);
        if (mo.material)
          (Array.isArray(mo.material) ? mo.material : [mo.material]).forEach(
            (m) => mats.add(m),
          );
      });
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
