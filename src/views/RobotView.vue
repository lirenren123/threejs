<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useStageScale } from '@/composables/useStageScale'
import { createRobotScene, type RobotSceneHandle, type RobotAnimState } from './robot/RobotScene'

const stageRef = ref<HTMLElement | null>(null)
const canvasHostRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

let robot: RobotSceneHandle | null = null
const currentAnim = ref<RobotAnimState>('idle')

const buttons: { label: string; state: RobotAnimState }[] = [
  { label: '👋 打招呼', state: 'wave' },
  { label: '🗣️ 说话', state: 'talk' },
  { label: '🙅 拒绝', state: 'refuse' },
  { label: '😐 待机', state: 'idle' },
]

function trigger(state: RobotAnimState) {
  currentAnim.value = state
  robot?.setAnim(state)
}

onMounted(() => {
  if (canvasHostRef.value) {
    robot = createRobotScene(canvasHostRef.value)
  }
})

onBeforeUnmount(() => {
  robot?.dispose()
  robot = null
})
</script>

<template>
  <div class="robot-page">
    <div ref="stageRef" class="robot-stage" style="width: 1920px; height: 1080px">
      <header class="robot-header">
        <h1>🤖 机器人聊天 Robot Chat</h1>
        <RouterLink to="/home" class="back-link">← 返回主页</RouterLink>
      </header>

      <div ref="canvasHostRef" class="robot-canvas-host"></div>

      <div class="robot-controls">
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
.robot-page {
  width: 100%;
  height: 100%;
  background: #070b14;
  overflow: hidden;
}

.robot-stage {
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center center;
  transform: translate(-50%, -50%);
}

.robot-header {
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

.robot-canvas-host {
  width: 100%;
  height: calc(100% - 80px);
  position: relative;
}

.robot-controls {
  position: absolute;
  bottom: 30px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 12px;
  z-index: 10;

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
