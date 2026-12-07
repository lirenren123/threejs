/* 6205 深沟球轴承 · 物理仿真模型
 *
 * ============================================================
 * 公式来源（全部有工业标准/教科书依据，非拍脑袋）
 * ============================================================
 *
 * 1. 基本额定寿命（ISO 281:2007 核心公式）
 *    L10 = (C / P)^p
 *      L10 : 基本额定寿命，单位：百万转
 *      C   : 基本额定动载荷（6205 标准值 = 14.0 kN）
 *      P   : 当量动载荷（径向 Fr 起主导时 P ≈ Fr）
 *      p   : 寿命指数，球轴承 = 3
 *
 * 2. 修正后的额定寿命（ISO 281:2007 完整公式）
 *    Lnm = a1 * a_ISO * L10
 *      a1     : 可靠度系数（90% 可靠度 → a1 = 1）
 *      a_ISO  : 考虑润滑/污染/疲劳极限的修正系数
 *               简化模型：a_ISO 随 κ（粘度比）和 e_c（污染系数）变化
 *
 * 3. 摩擦生热（SKF 摩擦力矩模型简化版）
 *    M = M_roll + M_slide + M_seal
 *    对深沟球轴承、中等转速，简化为：
 *    M_fric ≈ μ_fric * P * Dpitch / 2
 *      μ_fric : 摩擦系数（球轴承 ≈ 0.0015~0.002，取 0.0018）
 *      P      : 当量动载荷 N
 *      Dpitch : 节圆直径 m
 *
 * 4. 热平衡方程（一阶 ODE）
 *    dT/dt = (M_fric * ω - h * A * (T - T_amb)) / (m * c)
 *      M_fric * ω : 摩擦生热功率 W
 *      h * A      : 散热系数 × 表面积
 *      m * c      : 热容量（质量 × 比热容）
 *
 * 5. Arrhenius 温度老化加速（简化）
 *    经验法则：轴承温度每升高 15°C，润滑/材料老化速率约 ×2
 *    用于修正寿命消耗速率
 *
 * ============================================================
 * 6205 真实参数（GB/T 276 / ISO 15）
 * ============================================================
 *  C  = 14000 N   基本额定动载荷
 *  Dpitch ≈ 0.03894 m  节圆直径
 *  B  = 0.015 m    宽度
 *  m  ≈ 0.018 kg   轴承质量（钢密度 ≈ 7800 kg/m³，体积估算）
 *  c  ≈ 500 J/(kg·K)  钢比热容
 *  A  ≈ 0.008 m²   估算散热表面积
 *  h  ≈ 15 W/(m²·K) 自然对流换热系数
 */

// ======================= 6205 固定参数 =======================
export const BEARING_6205 = {
  C: 14000,          // 基本额定动载荷 N（GB/T 276）
  Dpitch: 0.03894,  // 节圆直径 m
  B: 0.015,         // 宽度 m
  mass: 0.1,        // 质量 kg（6205 实际约 0.1 kg）
  cp: 500,          // 比热容 J/(kg·K)
  area: 0.01,       // 等效散热面积 m²
  // 轴承装在金属机座上，等效换热系数远大于空气自然对流
  // h*A ≈ 1 W/K，这样 1500RPM/5000N 工况稳态温升 ≈ 18°C（合理）
  hConv: 100,       // 等效换热系数 W/(m²·K)（含机座传导）
  muFric: 0.0012,   // 摩擦系数（SKF 球轴承模型）
  p: 3,             // 寿命指数（球轴承）
} as const;

// ======================= 输入参数 =======================
export interface BearingInputs {
  rpm: number;          // 内圈转速
  radialLoad: number;   // 径向载荷 N
  ambientTemp: number;  // 环境温度 °C
  humidity: number;     // 湿度 %（用于推导污染系数）
  simSpeed: number;     // 仿真倍率（1 = 实时）
}

// ======================= 实时输出 =======================
export interface BearingState {
  simTimeSec: number;   // 已运行仿真时间（秒）
  bearingTemp: number;  // 轴承当前温度 °C
  remainingLifePct: number;  // 剩余寿命 %（0~100）
  status: 'normal' | 'wear' | 'critical' | 'failed';
  heatPower: number;    // 摩擦生热功率 W
  coolPower: number;    // 散热功率 W
}

// ======================= 工具：污染系数 e_c（由湿度推导） =======================
// 经验：干燥清洁 e_c ≈ 1.2；潮湿污染 e_c ≈ 0.3
function contaminationFactor(humidityPct: number): number {
  // 湿度 20% → 1.0；湿度 80% → 0.3，线性插值
  const t = Math.max(0, Math.min(1, (humidityPct - 20) / 60));
  return 1.0 - t * 0.7;
}

// ======================= 工具：a_ISO 修正系数（简化模型） =======================
// ISO 281:2007 给出的 a_ISO 是一张大表/曲线，这里用解析式近似
// 假设润滑良好（κ ≈ 1），主要靠污染系数折减
function aISOfactor(e_c: number, temp: number): number {
  // 温度修正：温度过高时润滑失效，a_ISO 下降
  const tempFactor = temp > 70 ? Math.max(0.3, 1 - (temp - 70) / 100) : 1;
  // 污染折减：e_c 在 0.3 ~ 1.2 之间
  return Math.max(0.1, e_c * tempFactor);
}

// ======================= 物理仿真器 =======================
export class BearingPhysicsSim {
  private inputs: BearingInputs;
  private state: BearingState;

  // 累计磨损消耗（单位：百万转的消耗份额）
  private wearAccum = 0;

  constructor(inputs: BearingInputs) {
    this.inputs = { ...inputs };
    this.state = {
      simTimeSec: 0,
      bearingTemp: inputs.ambientTemp,
      remainingLifePct: 100,
      status: 'normal',
      heatPower: 0,
      coolPower: 0,
    };
  }

  updateInputs(patch: Partial<BearingInputs>) {
    Object.assign(this.inputs, patch);
  }

  getState(): BearingState {
    return { ...this.state };
  }

  /**
   * 推进仿真
   * @param realDt 真实时间增量（秒）
   */
  step(realDt: number) {
    // 1. 仿真时间增量
    const simDt = realDt * this.inputs.simSpeed;
    this.state.simTimeSec += simDt;

    // 2. 计算当前工况下的 L10 寿命（百万转）
    const P = Math.max(1, this.inputs.radialLoad); // 当量动载荷 ≈ 径向载荷
    const L10 = Math.pow(BEARING_6205.C / P, BEARING_6205.p); // 百万转

    // 3. 修正系数
    const e_c = contaminationFactor(this.inputs.humidity);
    const a_ISO = aISOfactor(e_c, this.state.bearingTemp);
    const L10m = L10 * a_ISO; // 修正后寿命 百万转

    // 4. 摩擦生热功率
    const omega = (this.inputs.rpm * Math.PI * 2) / 60; // rad/s
    const M_fric = BEARING_6205.muFric * P * BEARING_6205.Dpitch / 2; // N·m
    const heatPower = M_fric * omega; // W

    // 5. 散热功率
    const coolPower = BEARING_6205.hConv * BEARING_6205.area *
      (this.state.bearingTemp - this.inputs.ambientTemp);

    // 6. 温度 ODE 一阶欧拉积分
    // dT/dt = (heatPower - coolPower) / (m * c)
    const dTdt = (heatPower - coolPower) / (BEARING_6205.mass * BEARING_6205.cp);
    this.state.bearingTemp += dTdt * simDt;
    // 温度不会低于环境温度
    if (this.state.bearingTemp < this.inputs.ambientTemp) {
      this.state.bearingTemp = this.inputs.ambientTemp;
    }

    // 7. 寿命消耗
    // 仿真时间内转过的总转数 = rpm * simDt(秒) / 60
    const revolutions = (this.inputs.rpm * simDt) / 60;
    // 消耗份额 = 转数 / (L10m * 1e6)
    const consume = revolutions / (L10m * 1e6);
    this.wearAccum += consume;

    // 8. 温度加速老化修正（Arrhenius 简化）
    // 温度每超环境 15°C，额外加速 1 倍
    const deltaT = this.state.bearingTemp - this.inputs.ambientTemp;
    const accelFactor = Math.pow(2, Math.max(0, deltaT) / 15);

    // 剩余寿命 % = (1 - wearAccum) * 100
    // 用 accelFactor 修正后：实际有效消耗会更大
    this.state.remainingLifePct = Math.max(
      0,
      (1 - this.wearAccum * accelFactor) * 100,
    );

    // 9. 状态判定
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
      status: 'normal',
      heatPower: 0,
      coolPower: 0,
    };
    this.wearAccum = 0;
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
