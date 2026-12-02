<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { createWindTwin, type WindTwinHandle } from "./windmill/WindTwin";

// 容器 DOM —— 用 Vue ref 拿
const hostRef = ref<HTMLDivElement | null>(null);

// three 句柄用普通变量（不进 ref / 不进 Pinia，避免响应式代理劫持）
let twin: WindTwinHandle | null = null;

onMounted(() => {
  if (!hostRef.value) return;
  try {
    twin = createWindTwin(hostRef.value, (part) => {
      // 原项目这里是弹详情弹窗，迁移后先 console，后续再做个性化 UI
      console.log("[Windmill] 点击部件:", part);
    });
  } catch (error) {
    console.error("Three.js 初始化失败", error);
    if (hostRef.value) {
      hostRef.value.innerHTML =
        '<div style="padding:40px;color:#fff">当前浏览器无法启动 WebGL，请使用支持硬件加速的桌面浏览器。</div>';
    }
  }
});

onBeforeUnmount(() => {
  twin?.dispose();
  twin = null;
});
</script>

<template>
  <main class="windmill">
    <!-- Three.js 挂载容器，宽高由 CSS 控制，原模块内部用 ResizeObserver 自适应 -->
    <div ref="hostRef" class="canvas-host"></div>
  </main>
</template>

<style scoped lang="less">
.windmill {
  max-width: 1200px;
  margin: 30px auto;
  padding: 0 20px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.canvas-host {
  width: 100%;
  height: 640px;
  border-radius: 8px;
  overflow: hidden;
  background: #1a2332; // 跟原项目深色背景呼应，透明渲染器下能看到渐变环境
}
</style>
