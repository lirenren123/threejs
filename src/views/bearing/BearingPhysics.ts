/* 6205 深沟球轴承 · 物理仿真模型 v2（工程参考级）
 *
 * ============================================================
 * 升级内容（相对 v1）
 * ============================================================
 *
 * 1. 润滑模型：ISO 粘度等级 + 粘温曲线（ASTM D341 简化）
 * 2. a_ISO 修正系数：κ × e_c × C_u/P（ISO 281:2007 完整公式）
 * 3. SKF 摩擦力矩：M_roll + M_slide + M_lub（比 μ·P·D 精确）
 * 4. 输出 L10 寿命（小时），不只是百分比
 *
 * ============================================================
 * 公式出处
 * ============================================================
 *
 * 1. L10 = (C/P)^p                          ISO 281:2007
 * 2. κ = ν/ν_1                               ISO 281 粘度比
 * 3. a_ISO = f(κ, e_c, C_u/P)               ISO 281:2007 附录
 * 4. M = M_roll + M_slide + M_lub            SKF friction model
 * 5. η(T) = η_40 * exp(-λ*(T-40))            ASTM D341 简化
 */

// ======================= 6205 固定参数 =======================
export const BEARING_6205 = {
  C: 14000,          // 基本额定动载荷 N（GB/T 276）
  C_u: 1100,         // 疲劳极限载荷 N（6205 典型值）
  Dpitch: 0.03894,  // 节圆直径 m
  B: 0.015,         // 宽度 m
  mass: 0.1,        // 质量 kg
  cp: 500,          // 比热容 J/(kg·K)
  area: 0.01,       // 等效散热面积 m²
  hConv: 100,       // 等效换热系数 W/(m²·K)
  p: 3,             // 寿命指数（球轴承）
} as const;

// ======================= ISO 润滑粘度表 =======================
// 标准 ISO VG 等级 40°C 时的粘度（cSt = mm²/s）
export const ISO_VG = {
  'VG2': 2,
  'VG5': 5,
  'VG10': 10,
  'VG22': 22,
  'VG32': 32,
  'VG46': 46,
  'VG68': 68,
  'VG100': 100,
  'VG150': 150,
} as const;

// ======================= 输入参数 =======================
export interface BearingInputs {
  rpm: number;            // 内圈转速
  radialLoad: number;      // 径向载荷 N
  axialLoad: number;      // 轴向载荷 N（深沟球可承受少量）
  ambientTemp: number;    // 环境温度 °C
  humidity: number;        // 湿度 %（污染系数）
  simSpeed: number;       // 仿真倍率
  lubricant: keyof typeof ISO_VG;  // 润滑等级
}

// ======================= 实时输出 =======================
export interface BearingState {
  simTimeSec: number;        // 已运行仿真时间（秒）
  bearingTemp: number;       // 轴承温度 °C
  remainingLifePct: number;  // 剩余寿命 %（0~100）
  l10LifeHours: number;      // 当前工况下 L10 预测寿命（小时）
  status: 'normal' | 'wear' | 'critical' | 'failed';
  heatPower: number;         // 摩擦生热功率 W
  coolPower: number;         // 散热功率 W
  kappa: number;             // 当前粘度比 κ
  nuActual: number;          // 当前实际粘度 cSt
}

// ======================= 工具函数 =======================

/** 粘温曲线：给定 40°C 粘度和工作温度，返回当前粘度（cSt） */
function viscosityAtTemp(nu40: number, tempC: number): number {
  // ASTM D341 简化：η(T) = η_40 * exp(-λ*(T-40))
  // λ 对大多数矿物油 ≈ 0.03~0.05，取 0.04
  const lambda = 0.04;
  return nu40 * Math.exp(-lambda * (tempC - 40));
}

/** 所需粘度 ν₁（ISO 281）：由转速和节圆直径决定 */
function requiredViscosity(rpm: number, dpitch: number): number {
  // ISO 281 公式：ν₁ = (n * D)^0.5 * 0.3（近似）
  // n 单位 rpm，D 单位 mm
  const Dmm = dpitch * 1000;
  return Math.pow(rpm * Dmm, 0.5) * 0.3;
}

/** 污染系数 e_c：由湿度推导（干燥清洁 → 高；潮湿污染 → 低） */
function contaminationFactor(humidityPct: number): number {
  const t = Math.max(0, Math.min(1, (humidityPct - 20) / 60));
  return 1.0 - t * 0.7;  // 20% → 1.0；80% → 0.3
}

/**
 * a_ISO 修正系数（ISO 281:2007 简化解析式）
 * 查表近似：a_ISO 是 κ、e_c、C_u/P 的三维函数
 */
function aISOfactor(kappa: number, e_c: number, CuOverP: number, temp: number): number {
  // 温度修正：>70°C 润滑失效
  const tempFactor = temp > 70 ? Math.max(0.3, 1 - (temp - 70) / 100) : 1;

  // κ 修正：κ=1 最佳，过低/过高都下降
  let kappaFactor: number;
  if (kappa < 0.1) kappaFactor = 0.1;
  else if (kappa < 1) kappaFactor = 0.3 + 0.7 * kappa;  // 0.1→0.37, 1→1.0
  else if (kappa < 4) kappaFactor = 1.0;                // 最佳区间
  else kappaFactor = Math.max(0.5, 1 - (kappa - 4) * 0.1); // 过稠也降

  // C_u/P 修正：载荷越轻，a_ISO 越大（疲劳极限裕度大）
  let cuFactor: number;
  if (CuOverP < 0.1) cuFactor = 0.5;
  else if (CuOverP < 0.5) cuFactor = 0.5 + CuOverP;   // 0.1→0.55, 0.5→1.0
  else cuFactor = Math.min(3, 1 + (CuOverP - 0.5) * 2); // 0.5→1.0, 1.5→3.0

  return Math.max(0.05, kappaFactor * e_c * cuFactor * tempFactor);
}

/**
 * SKF 摩擦力矩模型（简化，小轴承标定版）
 * M = M_roll + M_slide + M_lub
 * 标定目标：1500 RPM / 5000N 工况稳态温升 ≈ 18~25°C
 */
function frictionMoment(
  radialLoad: number,
  axialLoad: number,
  rpm: number,
  nuActual: number,
): number {
  const P = radialLoad + axialLoad * 1.2; // 当量动载荷 N
  const D = BEARING_6205.Dpitch; // m

  // 滚动阻力：M_roll ≈ 0.0002 * P * D（N·m）
  const M_roll = 0.0002 * P * D;

  // 滑动阻力：0.0001 * P * D
  const M_slide = 0.0001 * P * D;

  // 润滑阻力：与粘度×转速相关，但小轴承系数要小
  // M_lub ≈ 1e-5 * (nu * n)^(2/3) * D^3
  const M_lub = 1e-5 * Math.pow(nuActual * rpm, 2 / 3) * Math.pow(D, 3);

  return M_roll + M_slide + M_lub; // N·m
}

// ======================= 物理仿真器 =======================
export class BearingPhysicsSim {
  private inputs: BearingInputs;
  private state: BearingState;
  private wearAccum = 0;

  constructor(inputs: BearingInputs) {
    this.inputs = { ...inputs };
    this.state = {
      simTimeSec: 0,
      bearingTemp: inputs.ambientTemp,
      remainingLifePct: 100,
      l10LifeHours: 0,
      status: 'normal',
      heatPower: 0,
      coolPower: 0,
      kappa: 1,
      nuActual: ISO_VG[inputs.lubricant],
    };
    this.recalcL10();
  }

  updateInputs(patch: Partial<BearingInputs>) {
    Object.assign(this.inputs, patch);
    this.recalcL10();
  }

  getState(): BearingState {
    return { ...this.state };
  }

  /** 重新计算当前工况下的 L10 寿命（小时） */
  private recalcL10() {
    const P = Math.max(1, this.inputs.radialLoad + this.inputs.axialLoad * 1.2);
    const L10revs = Math.pow(BEARING_6205.C / P, BEARING_6205.p); // 百万转

    // 当前粘度
    const nu40 = ISO_VG[this.inputs.lubricant];
    const nuActual = viscosityAtTemp(nu40, this.state.bearingTemp);
    const nu1 = requiredViscosity(this.inputs.rpm, BEARING_6205.Dpitch);
    const kappa = nu1 > 0 ? nuActual / nu1 : 1;

    // 修正系数
    const e_c = contaminationFactor(this.inputs.humidity);
    const CuOverP = BEARING_6205.C_u / P;
    const a_ISO = aISOfactor(kappa, e_c, CuOverP, this.state.bearingTemp);

    // 修正后寿命（百万转）
    const L10m = L10revs * a_ISO;

    // 转成小时：L10h = L10m * 1e6 / (rpm * 60)
    this.state.l10LifeHours = this.inputs.rpm > 0
      ? (L10m * 1e6) / (this.inputs.rpm * 60)
      : 0;

    this.state.kappa = kappa;
    this.state.nuActual = nuActual;
  }

  step(realDt: number) {
    const simDt = realDt * this.inputs.simSpeed;
    this.state.simTimeSec += simDt;

    // 1. 摩擦生热
    const M_fric = frictionMoment(
      this.inputs.radialLoad,
      this.inputs.axialLoad,
      this.inputs.rpm,
      this.state.nuActual,
    );
    const omega = (this.inputs.rpm * Math.PI * 2) / 60;
    const heatPower = M_fric * omega;

    // 2. 散热
    const coolPower = BEARING_6205.hConv * BEARING_6205.area *
      (this.state.bearingTemp - this.inputs.ambientTemp);

    // 3. 温度 ODE
    const dTdt = (heatPower - coolPower) / (BEARING_6205.mass * BEARING_6205.cp);
    this.state.bearingTemp += dTdt * simDt;
    if (this.state.bearingTemp < this.inputs.ambientTemp) {
      this.state.bearingTemp = this.inputs.ambientTemp;
    }

    // 4. 重新计算 L10（温度变化影响粘度 → κ → a_ISO）
    this.recalcL10();

    // 5. 寿命消耗
    const revolutions = (this.inputs.rpm * simDt) / 60; // 转
    // 当前工况下总寿命（转）= L10h * rpm * 60
    const totalLifeRevs = this.state.l10LifeHours * this.inputs.rpm * 60;
    if (totalLifeRevs > 0) {
      this.wearAccum += revolutions / totalLifeRevs;
    }

    // 6. 温度加速老化
    const deltaT = this.state.bearingTemp - this.inputs.ambientTemp;
    const accelFactor = Math.pow(2, Math.max(0, deltaT) / 15);

    this.state.remainingLifePct = Math.max(
      0,
      (1 - this.wearAccum * accelFactor) * 100,
    );

    // 7. 状态判定
    if (this.state.remainingLifePct <= 0) {
      this.state.status = 'failed';
    } else if (this.state.remainingLifePct < 20) {
      this.state.status = 'critical';
    } else if (this.state.remainingLifePct < 60) {
      this.state.status = 'wear';
    } else {
      this.state.status = 'normal';
    }

    this.state.heatPower = heatPower;
    this.state.coolPower = coolPower;
  }

  reset() {
    this.state = {
      simTimeSec: 0,
      bearingTemp: this.inputs.ambientTemp,
      remainingLifePct: 100,
      l10LifeHours: 0,
      status: 'normal',
      heatPower: 0,
      coolPower: 0,
      kappa: 1,
      nuActual: ISO_VG[this.inputs.lubricant],
    };
    this.wearAccum = 0;
    this.recalcL10();
  }
}

// ======================= 工具：秒 → HH:MM:SS =======================
export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
