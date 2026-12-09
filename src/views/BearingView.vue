<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount, watch } from 'vue'
import { createBearingTwin, type BearingTwinHandle } from './bearing/BearingTwin'
import {
  BearingPhysicsSim,
  formatDuration,
  ISO_VG,
  type BearingState,
} from './bearing/BearingPhysics'
import { useStageScale } from '@/composables/useStageScale'

// ======================= 设计稿尺寸 =======================
const DESIGN_WIDTH = 1440
const DESIGN_HEIGHT = 900

// ======================= 舞台与 Three.js 容器 =======================
const stageRef = ref<HTMLElement | null>(null)
const hostRef = ref<HTMLDivElement | null>(null)
useStageScale(stageRef, DESIGN_WIDTH, DESIGN_HEIGHT)
let twin: BearingTwinHandle | null = null

// ======================= 控制面板参数 =======================
// 默认值 = 典型中小型工业电机工况（合理、健康、寿命长）
const params = reactive({
  rpm: 1500,            // 电机同步转速 4 极，最常见
  radialLoad: 2000,     // 轻中载（约为 C 的 14%）
  axialLoad: 200,       // 皮带/齿轮少量轴向分量
  ambientTemp: 25,      // 室温
  humidity: 50,         // 中性湿度（演示用，不参与核心仿真）
  simSpeed: 60,         // 1 分钟 = 1 小时，方便看趋势
  lubricant: 'VG46' as keyof typeof ISO_VG,  // 通用矿物油
})

const state = ref({
  running: false,
  explode: false,
  wire: false,
})

// ======================= 物理仿真器 =======================
let sim: BearingPhysicsSim | null = null

// 实时输出给页面
const output = reactive<BearingState>({
  simTimeSec: 0,
  bearingTemp: params.ambientTemp,
  remainingLifePct: 100,
  l10LifeHours: 0,
  status: 'normal',
  heatPower: 0,
  coolPower: 0,
  kappa: 1,
  nuActual: ISO_VG[params.lubricant],
})

// RPM 输入变化时，3D 转动速度实时同步
watch(
  () => params.rpm,
  (v) => twin?.setRpm(v),
)

let rafId = 0
let lastRealTime = 0

function loop(t: number) {
  rafId = requestAnimationFrame(loop)
  if (!sim) return
  const realDt = lastRealTime ? (t - lastRealTime) / 1000 : 0
  lastRealTime = t

  if (state.value.running) {
    sim.updateInputs({ ...params })
    sim.step(realDt)
    const s = sim.getState()
    Object.assign(output, s)
  }
}

function toggle(key: 'running' | 'explode' | 'wire') {
  state.value[key] = !state.value[key]
  const v = state.value[key]
  switch (key) {
    case 'running':
      twin?.setRunning(v)
      break
    case 'explode':
      twin?.setExplode(v)
      break
    case 'wire':
      twin?.setWire(v)
      break
  }
}

function resetSim() {
  sim?.reset()
  twin?.setRpm(params.rpm)
  const s = sim?.getState()
  if (s) Object.assign(output, s)
}

// ======================= 状态文案 =======================
const statusText: Record<BearingState['status'], string> = {
  normal: '正常',
  wear: '磨损加剧',
  critical: '接近失效',
  failed: '已失效',
}
const statusColor: Record<BearingState['status'], string> = {
  normal: '#4ade80',
  wear: '#fbbf24',
  critical: '#fb923c',
  failed: '#ef4444',
}

// ======================= 生命周期 =======================
onMounted(() => {
  if (!hostRef.value) return
  twin = createBearingTwin(hostRef.value)
  twin.setRpm(params.rpm)  // 3D 初始转速与物理参数同步
  sim = new BearingPhysicsSim({ ...params })
  // 显示初始稳态预测（未运行时也能看到 L10 等）
  const s = sim.getState()
  if (s) Object.assign(output, s)
  rafId = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  twin?.dispose()
  twin = null
  sim = null
})
</script>

<template>
  <!-- 舞台：固定 1440×900，等比缩放居中（跟风车同款适配） -->
  <main
    ref="stageRef"
    class="bearing-page"
    :style="{ width: DESIGN_WIDTH + 'px', height: DESIGN_HEIGHT + 'px' }"
  >
    <!-- 顶部标题 -->
    <header class="bp-header">
      <div>
        <h1>⚙️ 6205 深沟球轴承 · 物理仿真</h1>
        <p class="bp-subtitle">
          运动学基于赫兹接触理论 · 尺寸依据 GB/T 276 · 后续接入 ISO 281 寿命公式
        </p>
      </div>
      <RouterLink to="/home" class="bp-back">← 返回展厅</RouterLink>
    </header>

    <div class="bp-grid">
      <!-- 左：3D 视口 -->
      <section class="bp-viewport">
        <div ref="hostRef" class="bp-canvas"></div>
        <div class="bp-caption">
          <span>拖动旋转 · 滚轮缩放 · 爆炸视图看内部</span>
        </div>
      </section>

      <!-- 右：参数面板 -->
      <aside class="bp-panel">
        <!-- 参数输入 -->
        <section class="bp-card">
          <h2>运行参数 <small>Inputs</small></h2>

          <label class="bp-row">
            <span>内圈转速 (RPM)</span>
            <input
              type="number"
              v-model.number="params.rpm"
              min="0"
              max="10000"
              @change="twin?.setRpm(params.rpm)"
            />
          </label>

          <label class="bp-row">
            <span>径向载荷 (N)</span>
            <input type="number" v-model.number="params.radialLoad" min="0" />
          </label>

          <label class="bp-row">
            <span>轴向载荷 (N)</span>
            <input type="number" v-model.number="params.axialLoad" min="0" />
          </label>

          <label class="bp-row">
            <span>环境温度 (°C)</span>
            <input type="number" v-model.number="params.ambientTemp" />
          </label>

          <label class="bp-row">
            <span>湿度 (%)</span>
            <input
              type="number"
              v-model.number="params.humidity"
              min="0"
              max="100"
            />
          </label>

          <label class="bp-row">
            <span>润滑等级</span>
            <select v-model="params.lubricant">
              <option v-for="(v, k) in ISO_VG" :key="k" :value="k">{{ k }}（{{ v }} cSt）</option>
            </select>
          </label>

          <label class="bp-row">
            <span>仿真倍率</span>
            <select v-model.number="params.simSpeed">
              <option :value="1">1× 实时</option>
              <option :value="60">60×（1 分钟 = 1 小时）</option>
              <option :value="360">360×（10 秒 = 1 小时）</option>
              <option :value="1440">1440×（24 小时快进）</option>
            </select>
          </label>
        </section>

        <!-- 实时输出 -->
        <section class="bp-card">
          <h2>实时输出 <small>Outputs</small></h2>
          <div class="bp-output">
            <div>
              <span>当前温度</span>
              <b>{{ output.bearingTemp.toFixed(1) }} °C</b>
            </div>
            <div>
              <span>已运行</span>
              <b>{{ formatDuration(output.simTimeSec) }}</b>
            </div>
            <div>
              <span>剩余寿命</span>
              <b>{{ output.remainingLifePct.toFixed(1) }} %</b>
            </div>
            <div>
              <span>L10 预测</span>
              <b>{{ output.l10LifeHours.toFixed(0) }} h</b>
            </div>
            <div>
              <span>粘度比 κ</span>
              <b>{{ output.kappa.toFixed(2) }}</b>
            </div>
            <div>
              <span>实际粘度</span>
              <b>{{ output.nuActual.toFixed(1) }} cSt</b>
            </div>
            <div>
              <span>状态</span>
              <b :style="{ color: statusColor[output.status] }">
                {{ statusText[output.status] }}
              </b>
            </div>
          </div>
          <div class="bp-power">
            <span>生热 {{ output.heatPower.toFixed(2) }} W</span>
            <span>散热 {{ output.coolPower.toFixed(2) }} W</span>
          </div>
        </section>

        <!-- 控制按钮 -->
        <section class="bp-card">
          <h2>控制 <small>Controls</small></h2>
          <div class="bp-buttons">
            <button @click="toggle('running')" :aria-pressed="state.running">
              {{ state.running ? '暂停' : '运行' }}
            </button>
            <button @click="toggle('explode')" :aria-pressed="state.explode">
              爆炸视图
            </button>
            <button @click="toggle('wire')" :aria-pressed="state.wire">
              线框模式
            </button>
            <button @click="resetSim" style="background:#64748b">
              重置
            </button>
          </div>
        </section>
      </aside>
    </div>
  </main>
</template>

<style scoped lang="less">
.bearing-page {
  /* 舞台定位：固定设计稿尺寸，由 useStageScale 等比缩放居中 */
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center;
  overflow: hidden;

  padding: 24px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background: #0f172a;
  color: #e2e8f0;
  box-sizing: border-box;
}

.bp-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;

  h1 {
    margin: 0;
    font-size: 20px;
    color: #7dd3fc;
  }

  .bp-subtitle {
    margin: 4px 0 0;
    font-size: 12px;
    color: #94a3b8;
  }

  .bp-back {
    color: #7dd3fc;
    text-decoration: none;
    font-size: 13px;

    &:hover {
      text-decoration: underline;
    }
  }
}

.bp-grid {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 16px;
  height: calc(100% - 70px);  // 减去 header 高度，填满舞台剩余空间
}

.bp-viewport {
  position: relative;
  background: #0b1220;
  border-radius: 12px;
  overflow: hidden;

  .bp-canvas {
    width: 100%;
    height: 100%;
  }

  .bp-caption {
    position: absolute;
    bottom: 12px;
    left: 0;
    right: 0;
    text-align: center;
    font-size: 12px;
    color: #64748b;
    pointer-events: none;
  }
}

.bp-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
}

.bp-card {
  background: #1e293b;
  border-radius: 10px;
  padding: 14px;

  h2 {
    margin: 0 0 12px;
    font-size: 14px;
    color: #e2e8f0;

    small {
      margin-left: 6px;
      font-weight: normal;
      color: #64748b;
      font-size: 11px;
    }
  }
}

.bp-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  font-size: 13px;

  span {
    color: #94a3b8;
  }

  input,
  select {
    width: 140px;
    padding: 6px 8px;
    background: #0f172a;
    border: 1px solid #334155;
    border-radius: 6px;
    color: #e2e8f0;
    font-size: 13px;
  }
}

.bp-output {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;

  div {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;

    span {
      color: #64748b;
    }

    b {
      color: #e2e8f0;
      font-size: 16px;
    }
  }

  .bp-ok {
    color: #fbbf24;
  }
}

.bp-power {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #334155;
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #64748b;
}

.bp-buttons {
  display: flex;
  gap: 8px;

  button {
    flex: 1;
    padding: 8px;
    background: #0ea5e9;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;

    &[aria-pressed='false'] {
      background: #334155;
    }

    &:hover {
      filter: brightness(1.1);
    }
  }
}
</style>
