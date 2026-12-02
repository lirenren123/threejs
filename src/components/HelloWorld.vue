<script setup lang="ts">
defineProps<{ msg: string }>()
</script>

<template>
  <main class="hello">
    <h1>{{ msg }}</h1>
    <p>
      技术栈：Vite + Vue3 + TypeScript + Less + Pinia + Three.js
    </p>
    <p class="tip">
      运行 <code>pnpm dev</code> 启动开发服务器
    </p>
  </main>
</template>

<style scoped lang="less">
.hello {
  max-width: 800px;
  margin: 60px auto;
  text-align: center;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;

  h1 {
    color: #42b883;
  }

  .tip {
    color: #666;

    code {
      background: #f4f4f4;
      padding: 2px 6px;
      border-radius: 4px;
    }
  }
}
</style>
