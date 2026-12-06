<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useStageScale } from '@/composables/useStageScale'
import { createPatrolScene, type PatrolSceneHandle, type PatrolAnimState } from './patrol/PatrolScene'

const stageRef = ref<HTMLElement | null>(null)
const canvasHostRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

let patrol: PatrolSceneHandle | null = null
const currentAnim = ref<PatrolAnimState>('Run') // 默认选中 Run

const buttons: { label: string; state: PatrolAnimState }[] = [
  { label: '🧍 待机 Idle', state: 'Idle' },
  { label: '🚶 走路 Walk', state: 'Walk' },
  { label: '🏃 跑步 Run', state: 'Run' },
]

function trigger(state: PatrolAnimState) {
  currentAnim.value = state
  patrol?.setAnim(state)
}

onMounted(() => {
  if (canvasHostRef.value) {
    patrol = createPatrolScene(canvasHostRef.value)
    patrol.setAnim(currentAnim.value)
  }
})

onBeforeUnmount(() => {
  patrol?.dispose()
  patrol = null
})
</script>

<template>
  <div class="patrol-page">
    <div ref="stageRef" class="patrol-stage" style="width: 1920px; height: 1080px">
      <header class="patrol-header">
        <h1>🛡️ 巡逻机器人 Patrol Robot</h1>
        <RouterLink to="/home" class="back-link">← 返回主页</RouterLink>
      </header>

      <div ref="canvasHostRef" class="patrol-canvas-host"></div>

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
</style>
