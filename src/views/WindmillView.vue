<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createWindTwin, type WindTwinHandle } from './windmill/WindTwin'
import { useStageScale } from '@/composables/useStageScale'

// 设计稿尺寸（跟原大屏项目一致）
const DESIGN_WIDTH = 1920
const DESIGN_HEIGHT = 1080

// 舞台元素 —— 1920×1080 固定尺寸，通过 transform 等比缩放居中
const stageRef = ref<HTMLElement | null>(null)

// Three.js 挂载容器（占满整个舞台）
const hostRef = ref<HTMLDivElement | null>(null)

// 应用等比缩放
useStageScale(stageRef, DESIGN_WIDTH, DESIGN_HEIGHT)

// three 句柄用普通变量（不进 ref / 不进 Pinia）
let twin: WindTwinHandle | null = null

onMounted(() => {
  if (!hostRef.value) return
  try {
    twin = createWindTwin(hostRef.value, (part) => {
      console.log('[Windmill] 点击部件:', part)
    })
  } catch (error) {
    console.error('Three.js 初始化失败', error)
    if (hostRef.value) {
      hostRef.value.innerHTML =
        '<div style="padding:40px;color:#fff">当前浏览器无法启动 WebGL。</div>'
    }
  }
})

onBeforeUnmount(() => {
  twin?.dispose()
  twin = null
})
</script>

<template>
  <!-- 舞台：固定设计稿尺寸，由 useStageScale 负责等比缩放居中 -->
  <section
    ref="stageRef"
    class="stage"
    :style="{ width: DESIGN_WIDTH + 'px', height: DESIGN_HEIGHT + 'px' }"
  >
    <!-- 顶部标题条（以后可叠加其他浮动 UI） -->
    <header class="stage-header">
      <RouterLink to="/home" class="back">← 返回主页</RouterLink>
      <h1>三维数字孪生风机</h1>
      <span class="hint">拖动旋转 · 滚轮缩放 · 双击复位</span>
    </header>

    <!-- Three.js 画布容器：占满舞台剩余空间 -->
    <div ref="hostRef" class="canvas-host"></div>
  </section>
</template>

<style scoped lang="less">
.stage {
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center center;
  overflow: hidden;
  background: #070b14; // 科技黑
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: #dce7ef;
}

.stage-header {
  position: relative;
  height: 60px;
  padding: 0 30px;
  display: flex;
  align-items: center;
  gap: 20px;
  z-index: 10; // 浮在 canvas 上层

  .back {
    color: #6ddde1;
    text-decoration: none;
    font-size: 14px;

    &:hover {
      text-decoration: underline;
    }
  }

  h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 500;
    color: #e8f4f8;
  }

  .hint {
    margin-left: auto;
    font-size: 12px;
    color: #617e95;
  }
}

.canvas-host {
  width: 100%;
  height: calc(100% - 60px); // 减去 header
}
</style>
