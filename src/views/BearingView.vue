<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createBearingTwin, type BearingTwinHandle } from './bearing/BearingTwin'

// ======================= 3D 容器 =======================
const hostRef = ref<HTMLDivElement | null>(null)
let twin: BearingTwinHandle | null = null

// ======================= 控制面板参数 =======================
// 这些参数会喂给物理模型（当前先绑转速，其余后续接入 ISO 281 公式）
const params = ref({
  rpm: 60,            // 内圈转速 RPM（默认慢速，方便观察）
  radialLoad: 5000,   // 径向载荷 N
  ambientTemp: 25,    // 环境温度 °C
  humidity: 50,       // 湿度 %（影响污染系数）
  simSpeed: 1,        // 仿真倍率 1x = 实时
})

const state = ref({
  running: false,   // ← 默认不转，点运行才转
  explode: false,
  wire: false,
})

function toggle(key: 'running' | 'explode' | 'wire') {
  state.value[key] = !state.value[key]
  const v = state.value[key]
  switch (key) {
    case 'running': twin?.setRunning(v); break
    case 'explode': twin?.setExplode(v); break
    case 'wire': twin?.setWire(v); break
  }
}

function applyRpm() {
  twin?.setRpm(params.value.rpm)
}

// ======================= 生命周期 =======================
onMounted(() => {
  if (!hostRef.value) return
  twin = createBearingTwin(hostRef.value)
})

onBeforeUnmount(() => {
  twin?.dispose()
  twin = null
})
</script>

<template>
  <main class="bearing-page">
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
              @change="applyRpm"
            />
          </label>

          <label class="bp-row">
            <span>径向载荷 (N)</span>
            <input type="number" v-model.number="params.radialLoad" min="0" />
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
            <span>仿真倍率</span>
            <select v-model.number="params.simSpeed">
              <option :value="1">1× 实时</option>
              <option :value="60">60×（1 分钟 = 1 小时）</option>
              <option :value="360">360×（10 秒 = 1 小时）</option>
              <option :value="1440">1440×（24 小时快进）</option>
            </select>
          </label>
        </section>

        <!-- 实时输出（先放占位，后面接物理公式） -->
        <section class="bp-card">
          <h2>实时输出 <small>Outputs</small></h2>
          <div class="bp-output">
            <div>
              <span>当前温度</span>
              <b>--.- °C</b>
            </div>
            <div>
              <span>已运行</span>
              <b>00:00:00</b>
            </div>
            <div>
              <span>剩余寿命</span>
              <b>--%</b>
            </div>
            <div>
              <span>状态</span>
              <b class="bp-ok">待接入物理模型</b>
            </div>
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
          </div>
        </section>
      </aside>
    </div>
  </main>
</template>

<style scoped lang="less">
.bearing-page {
  min-height: 100vh;
  padding: 24px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background: #0f172a;
  color: #e2e8f0;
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
  height: calc(100vh - 110px);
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
