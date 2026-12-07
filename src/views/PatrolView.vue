<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import { useStageScale } from "@/composables/useStageScale";
import {
  createPatrolScene,
  type PatrolSceneHandle,
  type PatrolAnimState,
  type FenceZone,
} from "./patrol/PatrolScene";

const stageRef = ref<HTMLElement | null>(null);
const canvasHostRef = ref<HTMLElement | null>(null);
useStageScale(stageRef, 1920, 1080);

let patrol: PatrolSceneHandle | null = null;
const currentAnim = ref<PatrolAnimState>("Run"); // 默认选中 Run

// 围栏区域状态
const currentZone = ref<FenceZone>("outside");
const showAlert = ref(false);
let alertTimer: ReturnType<typeof setTimeout> | null = null;

// 危险区滞留检测（进入危险区 5 秒后仍未离开 → 倒计时弹窗）
const showCountdown = ref(false);
const countdownNum = ref(3);
let dangerStayTimer: ReturnType<typeof setTimeout> | null = null;
let countdownTimer: ReturnType<typeof setInterval> | null = null;

// GLB 模型加载状态（loading 遮罩）
const sceneReady = ref(false);

const buttons: { label: string; state: PatrolAnimState }[] = [
  { label: "🧍 待机 Idle", state: "Idle" },
  { label: "🚶 走路 Walk", state: "Walk" },
  { label: "🏃 跑步 Run", state: "Run" },
];

function trigger(state: PatrolAnimState) {
  currentAnim.value = state;
  patrol?.setAnim(state);
}

// 开始倒计时
function startCountdown() {
  showCountdown.value = true;
  countdownNum.value = 3;
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    countdownNum.value--;
    if (countdownNum.value <= 0) {
      if (countdownTimer) clearInterval(countdownTimer);
      countdownTimer = null;
      showCountdown.value = false;
      // 倒计时结束 → 触发强制驱离（场景会沿着"原点→机器人"的方向把它推出围栏）
      patrol?.forceEject();
    }
  }, 1000);
}

// 停止所有倒计时相关逻辑
function stopCountdown() {
  showCountdown.value = false;
  if (dangerStayTimer) {
    clearTimeout(dangerStayTimer);
    dangerStayTimer = null;
  }
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

// 区域变化回调
function handleZoneChange(zone: FenceZone) {
  currentZone.value = zone;

  // 回到安全区，弹窗关闭 + 清除滞留检测
  if (zone === "outside") {
    showAlert.value = false;
    stopCountdown();
    if (alertTimer) clearTimeout(alertTimer);
    return;
  }

  // 警告区 / 危险区：弹窗显示（切换内容不重新入场）
  showAlert.value = true;
  if (alertTimer) clearTimeout(alertTimer);
  const duration = zone === "danger" ? 8000 : 5000;
  alertTimer = setTimeout(() => {
    showAlert.value = false;
  }, duration);

  // 进入危险区 → 启动 5 秒滞留检测
  if (zone === "danger") {
    if (dangerStayTimer) clearTimeout(dangerStayTimer);
    dangerStayTimer = setTimeout(() => {
      // 5 秒后还在危险区？开始倒计时
      startCountdown();
    }, 5000);
  } else {
    // 离开危险区（进入警告区）→ 取消滞留检测
    stopCountdown();
  }
}

onMounted(() => {
  if (canvasHostRef.value) {
    patrol = createPatrolScene(canvasHostRef.value, handleZoneChange);
    // 驱离完成 → 关掉所有告警 UI（此时机器人已经在 outside，区域检测也会自然切到 outside）
    patrol.onEjectDone = () => {
      showAlert.value = false;
      showCountdown.value = false;
      if (alertTimer) clearTimeout(alertTimer);
    };
    // GLB 加载完成 → 关闭 loading 遮罩（额外停留 500ms 避免闪屏）
    patrol.onReady = () => {
      setTimeout(() => {
        sceneReady.value = true;
      }, 500);
    };
    patrol.setAnim(currentAnim.value);
  }
});

onBeforeUnmount(() => {
  if (alertTimer) clearTimeout(alertTimer);
  stopCountdown();
  patrol?.dispose();
  patrol = null;
});
</script>

<template>
  <div class="patrol-page">
    <div
      ref="stageRef"
      class="patrol-stage"
      style="width: 1920px; height: 1080px"
    >
      <header class="patrol-header">
        <h1>🛡️ 巡逻机器人 Patrol Robot</h1>
        <RouterLink to="/home" class="back-link">← 返回主页</RouterLink>
      </header>

      <div ref="canvasHostRef" class="patrol-canvas-host"></div>

      <!-- GLB 加载遮罩（模型未加载完成时全屏覆盖） -->
      <transition name="fade">
        <div v-if="!sceneReady" class="loading-mask">
          <div class="loading-box">
            <svg class="loading-spinner" viewBox="0 0 50 50">
              <circle
                class="loading-track"
                cx="25"
                cy="25"
                r="20"
                fill="none"
                stroke-width="4"
              />
              <circle
                class="loading-head"
                cx="25"
                cy="25"
                r="20"
                fill="none"
                stroke-width="4"
              />
            </svg>
            <div class="loading-text">场景正在加载中…</div>
          </div>
        </div>
      </transition>

      <!-- 围栏弹窗（警告/危险共用一个容器） -->
      <transition name="slide-right">
        <div
          v-if="showAlert"
          class="alert-panel"
          :class="currentZone === 'danger' ? 'danger' : 'warn'"
        >
          <div class="alert-header">
            <span class="alert-icon">{{
              currentZone === "danger" ? "🚨" : "⚠️"
            }}</span>
            <span class="alert-title">{{
              currentZone === "danger" ? "危险区域" : "警告区域"
            }}</span>
            <span class="alert-time">2026-12-06</span>
          </div>
          <div class="alert-body">
            <template v-if="currentZone === 'danger'">
              <p>您已进入<span class="highlight-red">核心危险区</span>！</p>
              <p class="alert-desc">此动作十分危险，若继续停留将被强制驱离！</p>
            </template>
            <template v-else>
              <p>
                您已进入农业园区<span class="highlight-yellow">外围警告区</span>
              </p>
              <p class="alert-desc">此区域不允许游览参观，请立即撤回！</p>
            </template>
          </div>
          <div class="alert-footer">
            <span
              class="zone-badge"
              :class="currentZone === 'danger' ? 'danger-badge' : 'warn-badge'"
            >
              {{ currentZone === "danger" ? "危险" : "警告" }}
            </span>
          </div>
        </div>
      </transition>

      <!-- 当前区域状态指示（右上角） -->
      <div class="zone-indicator" :class="currentZone">
        <span class="dot"></span>
        <span>{{
          currentZone === "outside"
            ? "安全区"
            : currentZone === "warning"
              ? "警告区"
              : "危险区"
        }}</span>
      </div>

      <!-- 强制驱离倒计时弹窗（屏幕中心偏上） -->
      <transition name="fade">
        <div v-if="showCountdown" class="countdown-panel">
          <div class="countdown-icon">⚠️</div>
          <div class="countdown-text">
            <p class="countdown-title">警告：您已在危险区域滞留超过 5 秒</p>
            <p class="countdown-desc">
              系统将在
              <span class="countdown-num">{{ countdownNum }}</span>
              秒后强制将您移出此区域
            </p>
          </div>
        </div>
      </transition>

      <!-- 左下角动画切换按钮 -->
      <div class="patrol-controls">
        <div class="ctrl-tip">W A S D / 方向键 控制移动</div>
        <button
          v-for="btn in buttons"
          :key="btn.state"
          class="ctrl-btn"
          :class="{ active: currentAnim === btn.state }"
          @click="trigger(btn.state)"
        >
          {{ btn.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.patrol-page {
  width: 100%;
  height: 100%;
  background: #070b14;
  overflow: hidden;
}

.patrol-stage {
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center center;
  transform: translate(-50%, -50%);
}

.patrol-header {
  position: relative;
  z-index: 10;
  padding: 20px 30px;
  color: #82edf3;

  h1 {
    margin: 0;
    font-size: 22px;
    letter-spacing: 2px;
  }
}

.back-link {
  position: absolute;
  right: 30px;
  top: 24px;
  color: #82edf3;
  text-decoration: none;
  font-size: 13px;

  &:hover {
    text-decoration: underline;
  }
}

.patrol-canvas-host {
  width: 100%;
  height: calc(100% - 80px);
  position: relative;
}

// 左下角按钮（跟 RobotView 风格一致）
.patrol-controls {
  position: absolute;
  left: 30px;
  bottom: 30px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  z-index: 10;

  .ctrl-tip {
    font-size: 12px;
    color: #82edf3;
    opacity: 0.6;
    margin-bottom: 4px;
  }

  .ctrl-btn {
    padding: 10px 20px;
    background: rgba(20, 40, 60, 0.85);
    border: 1px solid #2a4a6a;
    border-radius: 8px;
    color: #82edf3;
    font-size: 14px;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      border-color: #82edf3;
      background: rgba(30, 60, 90, 0.9);
    }

    &.active {
      background: rgba(34, 211, 238, 0.2);
      border-color: #22d3ee;
      box-shadow: 0 0 12px rgba(34, 211, 238, 0.4);
    }
  }
}

// ===== 围栏弹窗（右侧科技感） =====
.alert-panel {
  position: absolute;
  right: 30px;
  top: 100px;
  width: 380px;
  background: rgba(10, 20, 35, 0.92);
  border-radius: 12px;
  z-index: 20;
  overflow: hidden;
  backdrop-filter: blur(10px);

  // 科技感网格背景
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
  background-size: 20px 20px;

  &.warn {
    border: 1px solid rgba(255, 170, 0, 0.5);
    box-shadow: 0 0 30px rgba(255, 170, 0, 0.2);
  }

  &.danger {
    border: 1px solid rgba(255, 51, 51, 0.6);
    box-shadow: 0 0 30px rgba(255, 51, 51, 0.3);
  }
}

.alert-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);

  .alert-icon {
    font-size: 28px;
  }

  .alert-title {
    font-size: 18px;
    font-weight: 600;
    letter-spacing: 1px;
  }

  .alert-time {
    margin-left: auto;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
  }
}

.warn .alert-header {
  color: #ffaa00;
}
.danger .alert-header {
  color: #ff3333;
}

.alert-body {
  padding: 20px;

  p {
    margin: 0 0 12px 0;
    font-size: 16px;
    line-height: 1.6;
    color: #cdf6f9;
  }

  .alert-desc {
    font-size: 13px;
    color: rgba(205, 246, 249, 0.6);
    margin-bottom: 0;
  }

  .highlight-yellow {
    color: #ffaa00;
    font-weight: 600;
  }

  .highlight-red {
    color: #ff3333;
    font-weight: 600;
  }
}

.alert-footer {
  padding: 12px 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  justify-content: flex-end;
}

.zone-badge {
  padding: 4px 12px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 2px;

  &.warn-badge {
    background: rgba(255, 170, 0, 0.2);
    color: #ffaa00;
    border: 1px solid rgba(255, 170, 0, 0.5);
  }

  &.danger-badge {
    background: rgba(255, 51, 51, 0.2);
    color: #ff3333;
    border: 1px solid rgba(255, 51, 51, 0.5);
  }
}

// 右侧滑入动画
.slide-right-enter-active,
.slide-right-leave-active {
  transition: all 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94);
}

.slide-right-enter-from,
.slide-right-leave-to {
  transform: translateX(100%);
  opacity: 0;
}

// 当前区域状态指示（右上角小圆点）
.zone-indicator {
  position: absolute;
  right: 180px;
  top: 30px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: rgba(10, 20, 35, 0.8);
  border: 1px solid #2a4a6a;
  border-radius: 20px;
  z-index: 10;
  font-size: 13px;
  color: #82edf3;

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #22d3ee;
    box-shadow: 0 0 8px #22d3ee;
  }

  &.warning .dot {
    background: #ffaa00;
    box-shadow: 0 0 8px #ffaa00;
  }

  &.danger .dot {
    background: #ff3333;
    box-shadow: 0 0 8px #ff3333;
  }
}

// ===== 强制驱离倒计时弹窗（中心偏上） =====
.countdown-panel {
  position: absolute;
  left: 50%;
  top: 180px; // 中心偏上，不挡视野
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 32px;
  background: rgba(40, 10, 10, 0.9);
  border: 2px solid rgba(255, 51, 51, 0.6);
  border-radius: 12px;
  z-index: 30;
  box-shadow: 0 0 40px rgba(255, 51, 51, 0.4);
  backdrop-filter: blur(10px);

  .countdown-icon {
    font-size: 40px;
    animation: pulse 1s ease-in-out infinite;
  }

  .countdown-text {
    p {
      margin: 0;
      line-height: 1.5;
    }

    .countdown-title {
      font-size: 16px;
      color: #ff6666;
      font-weight: 600;
      margin-bottom: 4px;
    }

    .countdown-desc {
      font-size: 14px;
      color: #ffcccc;
    }

    .countdown-num {
      font-size: 28px;
      font-weight: 700;
      color: #ff3333;
      display: inline-block;
      min-width: 30px;
      text-align: center;
    }
  }
}

// 倒计时数字闪烁动画
@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.15); }
}

// ===== GLB 加载遮罩 =====
.loading-mask {
  position: absolute;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(7, 11, 20, 0.85);
  backdrop-filter: blur(6px);
}

.loading-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 36px 48px;
  background: rgba(10, 20, 35, 0.92);
  border: 1px solid #2a4a6a;
  border-radius: 14px;
  box-shadow: 0 0 30px rgba(34, 211, 238, 0.15);
}

.loading-spinner {
  width: 56px;
  height: 56px;
  animation: rotate 1.2s linear infinite;

  .loading-track {
    stroke: rgba(130, 237, 243, 0.15);
  }

  .loading-head {
    stroke: #22d3ee;
    stroke-linecap: round;
    // 用 dasharray 模拟"部分圆环"的进度感
    stroke-dasharray: 120;
    stroke-dashoffset: 90;
  }
}

.loading-text {
  color: #82edf3;
  font-size: 15px;
  letter-spacing: 2px;
}

@keyframes rotate {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

// 淡入淡出动画
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
