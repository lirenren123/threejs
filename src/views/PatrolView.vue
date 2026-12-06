<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useStageScale } from '@/composables/useStageScale'
import { createPatrolScene, type PatrolSceneHandle } from './patrol/PatrolScene'

const stageRef = ref<HTMLElement | null>(null)
const canvasHostRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

let patrol: PatrolSceneHandle | null = null

onMounted(() => {
  if (canvasHostRef.value) {
    patrol = createPatrolScene(canvasHostRef.value)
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
        <h1>🤖 巡逻机器人 Patrol Robot</h1>
        <RouterLink to="/home" class="back-link">← 返回主页</RouterLink>
      </header>

      <div ref="canvasHostRef" class="patrol-canvas-host"></div>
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
</style>
