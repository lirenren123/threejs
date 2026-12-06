import { onBeforeUnmount, onMounted, type Ref } from "vue";

/**
 * 大屏等比缩放 composable（移植自 three-screen-lab 的 VizLabRuntime.mountStage）
 *
 * 原理：舞台固定为设计稿尺寸（默认 1920×1080），通过 transform 居中 + 等比缩放，
 * 保证任何窗口尺寸下设计稿不变形，两侧/上下自动留白。
 *
 * 用法：
 *   const stageRef = ref<HTMLElement>()
 *   useStageScale(stageRef, 1920, 1080)
 */
export function useStageScale(
  stageRef: Ref<HTMLElement | null>,
  designWidth = 1920,
  designHeight = 1080,
  onResize?: (scale: number) => void,
) {
  let cleanup: (() => void) | null = null;

  const fit = () => {
    const el = stageRef.value;
    if (!el) return;
    const scale = Math.min(
      window.innerWidth / designWidth,
      window.innerHeight / designHeight,
    );
    el.style.transform = `translate(-50%, -50%) scale(${scale})`;
    onResize?.(scale);
  };

  onMounted(() => {
    if (!stageRef.value) return;
    window.addEventListener("resize", fit, {
      passive: true, // 避免阻塞渲染
    });
    fit();
    cleanup = () => window.removeEventListener("resize", fit);
  });

  onBeforeUnmount(() => {
    cleanup?.();
    cleanup = null;
  });
}
