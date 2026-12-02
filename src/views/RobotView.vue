<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useStageScale } from '@/composables/useStageScale'

const stageRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

onMounted(() => {
  // TODO: 后续在这里初始化 Three.js 机器人 + 齿轮箱 + 3D 文字聊天
})

onBeforeUnmount(() => {
  // TODO: 后续在这里 dispose Three.js 资源
})
</script>

<template>
  <div class="robot-page">
    <div ref="stageRef" class="robot-stage" style="width: 1920px; height: 1080px">
      <header class="robot-header">
        <RouterLink to="/home" class="back-link">← 返回主页</RouterLink>
        <h1>🤖 机器人聊天 Robot Chat</h1>
      </header>

      <div class="robot-canvas-host">
        <!-- Three.js 画布后续挂载在这里 -->
        <div class="placeholder">
          <p>Three.js 机器人场景待初始化</p>
          <p class="hint">齿轮箱 + 3D 文字聊天面板</p>
        </div>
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

  .placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: #4a6a7a;
    font-size: 16px;

    .hint {
      font-size: 13px;
      margin-top: 8px;
      opacity: 0.6;
    }
  }
}
</style>
