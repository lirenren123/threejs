<script setup lang="ts">
</script>

<template>
  <main class="home">
    <h1>Three.js 学习项目</h1>
    <p class="subtitle">选择一个 Demo 开始</p>

    <nav class="demo-list">
      <RouterLink to="/windmill" class="demo-card">
        <div class="demo-card__icon">🌬️</div>
        <div class="demo-card__body">
          <h2>风车 Windmill</h2>
          <p>一个旋转的三维风车场景</p>
        </div>
      </RouterLink>

      <RouterLink to="/robot" class="demo-card">
        <div class="demo-card__icon">🤖</div>
        <div class="demo-card__body">
          <h2>机器人聊天 Robot</h2>
          <p>齿轮箱 + 3D 文字聊天面板</p>
        </div>
      </RouterLink>

      <RouterLink to="/patrol" class="demo-card">
        <div class="demo-card__icon">🛡️</div>
        <div class="demo-card__body">
          <h2>巡逻机器人 Patrol</h2>
          <p>巡逻机器人 GLB 动画预览</p>
        </div>
      </RouterLink>

      <RouterLink to="/bearing" class="demo-card">
        <div class="demo-card__icon">⚙️</div>
        <div class="demo-card__body">
          <h2>轴承仿真 Bearing</h2>
          <p>6205 深沟球轴承 · 物理寿命仿真</p>
        </div>
      </RouterLink>
    </nav>
  </main>
</template>

<style scoped lang="less">
.home {
  max-width: 900px;
  margin: 60px auto;
  padding: 0 20px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

h1 {
  color: #42b883;
  margin-bottom: 8px;
}

.subtitle {
  color: #888;
  margin-top: 0;
}

.demo-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
  margin-top: 32px;
}

.demo-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  text-decoration: none;
  color: inherit;
  transition: all 0.2s ease;

  &:hover {
    border-color: #42b883;
    box-shadow: 0 4px 12px rgba(66, 184, 131, 0.15);
    transform: translateY(-2px);
  }

  &__icon {
    font-size: 32px;
  }

  &__body {
    h2 {
      margin: 0 0 4px;
      font-size: 16px;
      color: #e8eef5;
    }

    p {
      margin: 0;
      font-size: 13px;
      color: #8aa0b8;
    }
  }
}
</style>
