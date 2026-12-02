<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createWindTwin, type WindTwinHandle } from './windmill/WindTwin'
import { useStageScale } from '@/composables/useStageScale'
import WindChart from './windmill/WindChart.vue'
import '@/styles/wind-screen.css'

// ======================= 设计稿尺寸 =======================
const DESIGN_WIDTH = 1920
const DESIGN_HEIGHT = 1080

// ======================= 舞台与 Three.js 容器 =======================
const stageRef = ref<HTMLElement | null>(null)
const hostRef = ref<HTMLDivElement | null>(null)
useStageScale(stageRef, DESIGN_WIDTH, DESIGN_HEIGHT)

let twin: WindTwinHandle | null = null

// ======================= 控制按钮状态 =======================
const state = ref({
  running: true,
  wire: false,
  explode: false,
  flow: false,
  auto: false,
  cool: false,
})

function toggle(key: 'running' | 'wire' | 'explode' | 'flow' | 'auto' | 'cool') {
  state.value[key] = !state.value[key]
  const v = state.value[key]
  switch (key) {
    case 'running': twin?.setRunning(v); break
    case 'wire': twin?.setWire(v); break
    case 'explode': twin?.setExplode(v); break
    case 'flow': twin?.setFlow(v); break
    case 'auto': twin?.setAuto(v); break
    case 'cool': twin?.setCool(v); break
  }
}

function resetView() { twin?.reset() }
function productionView() { twin?.production() }

// ======================= 风机数据（demo） =======================
const units = {
  G1029: { name: 'G1029', power: 8, speed: 5.6, direction: 30, temp: 18, day: 12, month: 300, year: 3212, active: 1563, load: 56.8, rpm: 1549 },
  G1030: { name: 'G1030', power: 9.2, speed: 6.3, direction: 42, temp: 17, day: 14, month: 326, year: 3450, active: 1732, load: 62.1, rpm: 1628 },
  G1031: { name: 'G1031', power: 7.5, speed: 5.1, direction: 18, temp: 19, day: 11, month: 285, year: 3078, active: 1421, load: 51.4, rpm: 1486 },
}
const currentUnit = ref<keyof typeof units>('G1029')

function switchUnit() {
  twin?.selectUnit(currentUnit.value)
}

// ======================= 弹窗详情 =======================
const modalTitle = ref('')
const modalContent = ref('')
const modalOpen = ref(false)

const details: Record<string, { title: string; text: string; stats: [string, string][] }> = {
  power: { title: '有功功率 · POWER', text: '实时监测发电机输出与机组负荷。', stats: [['当前有功功率', '1563 kW'], ['理论功率', '1340.42 kW'], ['额定装机容量', '10 MW'], ['运行状态', '并网运行']] },
  speed: { title: '风况监测 · WIND', text: '轮毂高度风速与风向的模拟观测数据。', stats: [['瞬时风速', '5.6 m/s'], ['十分钟平均风速', '5.4 m/s'], ['切入风速', '3.0 m/s'], ['切出风速', '25.0 m/s']] },
  direction: { title: '风向与偏航 · YAW', text: '偏航系统调整机舱与来流方向的夹角。', stats: [['当前风向', '30°'], ['偏航误差', '0.8°'], ['偏航电机', '正常'], ['控制方式', '自动迎风']] },
  temperature: { title: '温度监测 · THERMAL', text: '机组冷却回路持续管理温升。', stats: [['环境温度', '18 ℃'], ['齿轮箱油温', '43.2 ℃'], ['发电机绕组', '52.8 ℃'], ['冷却系统', '正常']] },
  grid: { title: '电网参数 · GRID', text: '三相电网参数与频率均处于正常范围。', stats: [['电网电流', '1338.4 A'], ['电网电压', '393.8 kV'], ['电网频率', '49.99 Hz'], ['并网状态', '正常']] },
}

function showDetail(key: string) {
  const d = details[key] || details.power
  modalTitle.value = d.title
  modalContent.value = d.stats.map(([k, v]) => `<div class="detail-stat"><span>${k}</span><b>${v}</b></div>`).join('')
  modalOpen.value = true
}

function closeDetail() { modalOpen.value = false }

// ======================= 生命周期 =======================
onMounted(() => {
  if (!hostRef.value) return
  try {
    twin = createWindTwin(hostRef.value, (part) => {
      console.log('[Windmill] 点击部件:', part)
    })
  } catch (error) {
    console.error('Three.js 初始化失败', error)
  }
})

onBeforeUnmount(() => {
  twin?.dispose()
  twin = null
})
</script>

<template>
  <!-- 舞台：固定 1920×1080，等比缩放居中 -->
  <section
    ref="stageRef"
    id="wind-screen"
    :style="{ width: DESIGN_WIDTH + 'px', height: DESIGN_HEIGHT + 'px' }"
  >
    <!-- 顶部品牌条 -->
    <div class="top-brand">
      <a href="#" @click.prevent>
        <i>VL</i>
        <b>VIZ / LAB</b>
      </a>
    </div>

    <!-- 仪表盘外框 -->
    <div class="dashboard-frame">
      <div class="frame-line"></div>
      <div class="frame-corners"></div>

      <!-- 标题 -->
      <header class="wind-header">
        <h1><em>VIZLAB</em> 智慧风电监管平台</h1>
        <div class="header-underlines"></div>
        <span class="home-link">⌘ <RouterLink to="/home">大屏展厅</RouterLink></span>
      </header>

      <!-- ============ 左侧：风机基础信息 ============ -->
      <section class="wind-left" aria-label="风机基础信息">
        <h2 class="panel-title"><strong>风机基础信息</strong><span>Basic Information</span></h2>

        <div class="turbine-card">
          <div class="turbine-glyph">
            <svg viewBox="0 0 100 100">
              <defs>
                <linearGradient id="mini-blade">
                  <stop stop-color="#d9efff" />
                  <stop offset="1" stop-color="#4097ac" />
                </linearGradient>
              </defs>
              <circle cx="50" cy="50" r="43" />
              <circle cx="50" cy="50" r="34" />
              <g class="mini-rotor">
                <path d="M49 46C30 29 32 16 38 14L51 41Z" />
                <path d="M54 47C77 38 87 43 86 50L58 54Z" />
                <path d="M48 56C44 81 35 86 29 81L43 54Z" />
                <circle cx="50" cy="50" r="7" />
              </g>
              <path d="M7 8h8M7 8v8m78-8h8v8M7 85v8h8m78-8v8h-8" />
            </svg>
          </div>
          <div class="turbine-basic">
            <div class="little-bars"></div>
            <p>风机名称 <b>{{ units[currentUnit].name }}</b></p>
            <p>运行状态 <strong>{{ state.running ? '并网' : '待机' }}</strong></p>
            <div class="cyan-rule"></div>
          </div>
        </div>

        <div class="metric-list">
          <button class="metric" @click="showDetail('power')">
            <span class="metric-art">
              <svg viewBox="0 0 90 85">
                <path class="base" d="m8 53 36-19 37 19-37 23Z" />
                <path class="base lower" d="m8 60 36 19 37-19v7L44 85 8 67Z" />
                <circle cx="44" cy="33" r="18" />
                <path d="m29 35 8-1 4-12 6 22 6-12h7" />
              </svg>
            </span>
            <span class="metric-data">
              <span>功率 <small>Power</small></span>
              <span>(KW) <b>{{ state.running ? units[currentUnit].power : 0 }}</b></span>
            </span>
          </button>

          <button class="metric" @click="showDetail('speed')">
            <span class="metric-art">
              <svg viewBox="0 0 90 85">
                <path class="base" d="m8 53 36-19 37 19-37 23Z" />
                <path class="base lower" d="m8 60 36 19 37-19v7L44 85 8 67Z" />
                <path d="M22 27h33c15 0 13-21 2-16M19 38h44c15 0 15 19 2 17M28 17h13c10 0 10-13 2-13M25 49h16" />
              </svg>
            </span>
            <span class="metric-data">
              <span>风速 <small>Speed</small></span>
              <span>(m/s) <b>{{ units[currentUnit].speed }}</b></span>
            </span>
          </button>

          <button class="metric" @click="showDetail('direction')">
            <span class="metric-art">
              <svg viewBox="0 0 90 85">
                <path class="base" d="m8 53 36-19 37 19-37 23Z" />
                <path class="base lower" d="m8 60 36 19 37-19v7L44 85 8 67Z" />
                <path d="m24 29 40-17-14 39-8-16Z" />
                <path d="m43 34 21-22" />
              </svg>
            </span>
            <span class="metric-data">
              <span>风向 <small>Direction</small></span>
              <span>(度) <b>{{ units[currentUnit].direction }}</b></span>
            </span>
          </button>

          <button class="metric" @click="showDetail('temperature')">
            <span class="metric-art">
              <svg viewBox="0 0 90 85">
                <path class="base" d="m8 53 36-19 37 19-37 23Z" />
                <path class="base lower" d="m8 60 36 19 37-19v7L44 85 8 67Z" />
                <path d="M37 34V13a7 7 0 0 1 14 0v21a14 14 0 1 1-14 0Z" />
                <path d="M44 17v28m15-27h6m-6 8h9" />
                <circle cx="44" cy="45" r="5" />
              </svg>
            </span>
            <span class="metric-data">
              <span>环境温度 <small>Temperature</small></span>
              <span>(℃) <b>{{ units[currentUnit].temp }}</b></span>
            </span>
          </button>
        </div>

        <div class="identity-block violet">
          <p><i>▸</i>并网时间：<b>2016-07-10 05:55:00</b></p>
          <p><i>▸</i>移交生产日期：<b>2022-03-30 06:30:21</b></p>
        </div>
        <div class="identity-block blue">
          <p><i>▸</i>装机容量：<b>10 MW</b></p>
          <p><i>▸</i>风机类型：<b>海上风力发电机</b></p>
        </div>
        <div class="identity-block teal">
          <p><i>▸</i>生产厂家：<b>VIZLAB 演示机组</b></p>
          <p><i>▸</i>机组型号：<b>GFW20459</b></p>
        </div>
      </section>

      <!-- ============ 中间：三维风机 ============ -->
      <section class="wind-center" aria-label="三维风机数字孪生">
        <div class="unit-selector">
          <label>当前风机：</label>
          <select v-model="currentUnit" @change="switchUnit">
            <option v-for="(u, key) in units" :key="key" :value="key">{{ u.name }}</option>
          </select>
        </div>

        <!-- Three.js 挂载点 -->
        <div id="turbine-host" ref="hostRef"></div>

        <!-- 圆形控制按钮 -->
        <button class="round-control model-reset" @click="resetView" aria-label="复位视角">↶</button>
        <button class="round-control model-orbit" @click="toggle('auto')" :aria-pressed="state.auto" aria-label="自动环绕">⟳</button>

        <div class="side-controls">
          <button class="round-control" @click="toggle('cool')" :aria-pressed="state.cool" aria-label="冷光材质">♨</button>
          <button class="round-control production-mode" @click="productionView" aria-label="生产视角">
            <svg viewBox="0 0 50 50">
              <g fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="25" cy="25" r="4" />
                <path d="M25 21C8 9 17 2 23 9l3 12M29 25c18-8 20 4 11 6l-12-2M23 29C18 49 7 43 13 35l9-9" />
              </g>
            </svg>
          </button>
        </div>

        <div class="model-caption">
          <span>精密透视 · X-RAY</span>
          <p>拖动旋转 <i>·</i> 滚轮缩放 <i>·</i> 点击部件查看详情</p>
        </div>

        <!-- 底部 4 个控制按钮 -->
        <div class="model-toolbar">
          <button @click="toggle('running')" :aria-pressed="state.running">
            风机启停<span>{{ state.running ? '运行中' : '已暂停' }}</span>
          </button>
          <button @click="toggle('wire')" :aria-pressed="state.wire">
            线框模式<span>WIREFRAME</span>
          </button>
          <button @click="toggle('explode')" :aria-pressed="state.explode">
            爆炸效果<span>EXPLODED</span>
          </button>
          <button @click="toggle('flow')" :aria-pressed="state.flow">
            发电工艺<span>ENERGY FLOW</span>
          </button>
        </div>

        <div class="model-bottom-line"></div>
        <div class="live-model">
          <i></i>LIVE DIGITAL TWIN <span>10 MW / {{ units[currentUnit].name }}</span>
        </div>
      </section>

      <!-- ============ 右侧：发电量与参数 ============ -->
      <aside class="wind-right">
        <section class="generation">
          <h2 class="panel-title"><strong>风机发电量</strong><span>Generating Capacity</span></h2>
          <p class="unit-note">单位：万kWh <span>ENERGY OUTPUT</span></p>
          <div class="capacity-dials">
            <button style="--dial: #6ddde1; --angle: 278deg" @click="showDetail('power')">
              <span class="dial"><b>{{ units[currentUnit].day }}</b><small>本日</small></span>
            </button>
            <button style="--dial: #c6b1df; --angle: 318deg" @click="showDetail('power')">
              <span class="dial"><b>{{ units[currentUnit].month }}</b><small>本月</small></span>
            </button>
            <button style="--dial: #cae2be; --angle: 240deg" @click="showDetail('power')">
              <span class="dial"><b>{{ units[currentUnit].year }}</b><small>本年</small></span>
            </button>
          </div>
        </section>

        <section class="power-panel">
          <h2 class="panel-title"><strong>风速-功率曲线</strong><span>Wind Speed Power</span></h2>
          <WindChart :unit-key="currentUnit" />
        </section>

        <section class="parameters">
          <h2 class="panel-title"><strong>主要发电运行参数</strong><span>Parameter</span></h2>

          <div class="parameter-row">
            <button class="parameter-gauge" @click="showDetail('power')"><i></i><span>功率</span></button>
            <div class="parameter-table">
              <div><span>有功功率</span><span>无功功率</span></div>
              <div><b>{{ units[currentUnit].active }} <small>kW</small></b><b>-2.2 <small>kVar</small></b></div>
              <div><span>理论功率</span><span>功率因素</span></div>
              <div><b>1340.42 <small>kW</small></b><b>20</b></div>
            </div>
          </div>

          <div class="parameter-row">
            <button class="parameter-gauge" @click="showDetail('grid')"><i></i><span>电网</span></button>
            <div class="parameter-table">
              <div><span>电网电流</span><span>电网电压</span></div>
              <div><b>1338.4 <small>A</small></b><b>393.8 <small>kV</small></b></div>
              <div><span>电网频率</span><span></span></div>
              <div><b>49.99 <small>Hz</small></b><b></b></div>
            </div>
          </div>

          <div class="parameter-footer">
            <span>负荷率 <b>{{ units[currentUnit].load }} <small>%</small></b></span>
            <span>发电机转速 <b>{{ state.running ? units[currentUnit].rpm : 0 }} <small>rpm</small></b></span>
          </div>
        </section>
      </aside>
    </div>

    <!-- 底部品牌 -->
    <div class="bottom-brand">
      <span>WIND POWER INTELLIGENCE</span>
      <span>三维可视化演示 · 数据为模拟</span>
    </div>

    <!-- 详情弹窗 -->
    <div class="wind-modal-backdrop" :class="{ open: modalOpen }" @click.self="closeDetail">
      <section role="dialog">
        <button id="close-detail" @click="closeDetail" aria-label="关闭">×</button>
        <span class="eyebrow">TURBINE INSIGHT</span>
        <h2>{{ modalTitle }}</h2>
        <div id="detail-content" v-html="modalContent"></div>
        <button class="detail-done" @click="closeDetail">返回监控</button>
      </section>
    </div>
  </section>
</template>
