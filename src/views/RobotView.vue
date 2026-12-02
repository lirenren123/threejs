<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useStageScale } from '@/composables/useStageScale'
import { createRobotScene, type RobotSceneHandle, type RobotAnimState } from './robot/RobotScene'

const stageRef = ref<HTMLElement | null>(null)
const canvasHostRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

let robot: RobotSceneHandle | null = null
const currentAnim = ref<RobotAnimState>('idle')

// 气泡自动关闭的定时器（回答读完后自动收起）
let bubbleTimer: ReturnType<typeof setTimeout> | null = null

// 底部对话选择框显隐：仅在点中机器人时弹出
const chatPanelVisible = ref(false)
function scheduleBubbleClose(delayMs: number) {
  if (bubbleTimer) clearTimeout(bubbleTimer)
  bubbleTimer = setTimeout(() => {
    robot?.setBubble('')
    currentAnim.value = 'idle'
    robot?.setAnim('idle')
    chatPanelVisible.value = false // 回答说完 → 底部选择框也收起
    bubbleTimer = null
  }, delayMs)
}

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

// ---------- 对话交互 ----------
// 底部可选问题按钮（每题配固定回答，显示在头顶气泡）
const questions = [
  {
    key: 'meaning',
    label: ' 你在这里干什么？',
    answer: '我在这里等你问我问题呀～',
  },
  {
    key: 'project',
    label: ' 这个项目是干什么的？',
    answer:
      '这是作者用来学习数字孪生和三维可视化的项目，代码全部开源，有兴趣你可以直接拿走。作者只是把很多开源的东西做了些整合，一起学习分享嘛～',
  },
  {
    key: 'buddy',
    label: ' 你旁边那个家伙是谁？',
    answer: '旁边那家伙？那是作者要接入的 DeepSeek 大模型。',
  },
] as const
type QuestionKey = (typeof questions)[number]['key']

// 点击机器人 → 头顶气泡出现 + talk 动画 + 底部选择框弹出；点空白 → 全部关掉
function onRobotSelect(selected: boolean) {
  if (bubbleTimer) {
    clearTimeout(bubbleTimer)
    bubbleTimer = null
  }
  chatPanelVisible.value = selected
  if (selected) {
    robot?.setBubble('嗨，我能为你做什么？')
    currentAnim.value = 'talk'
    robot?.setAnim('talk')
  } else {
    robot?.setBubble('')
    currentAnim.value = 'idle'
    robot?.setAnim('idle')
  }
}

// 用户点了某个问题 → 气泡显示对应回答 + 机器人开始说话，说完自动关闭
function askQuestion(key: QuestionKey) {
  const q = questions.find((item) => item.key === key)
  if (!q) return
  robot?.setBubble(q.answer)
  currentAnim.value = 'talk'
  robot?.setAnim('talk')
  // 按回答长度估算展示时长：最少 3.5s，每个字约 0.12s
  const duration = Math.max(3500, q.answer.length * 120)
  scheduleBubbleClose(duration)
}

onMounted(() => {
  if (canvasHostRef.value) {
    robot = createRobotScene(canvasHostRef.value, onRobotSelect)
  }
})

onBeforeUnmount(() => {
  if (bubbleTimer) clearTimeout(bubbleTimer)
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

      <!-- 底部对话选择框（点中机器人才弹出，点空白关闭） -->
      <div v-show="chatPanelVisible" class="robot-chat-panel">
        <div class="chat-title">我能为你做什么？</div>
        <button
          v-for="q in questions"
          :key="q.key"
          class="chat-btn"
          @click="askQuestion(q.key)"
        >
          {{ q.label }}
        </button>
      </div>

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

// 底部对话选择框
.robot-chat-panel {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 20px;
  background: rgba(10, 20, 35, 0.85);
  border: 1px solid #2a4a6a;
  border-radius: 14px;
  z-index: 10;
  min-width: 320px;

  .chat-title {
    font-size: 15px;
    color: #82edf3;
    opacity: 0.8;
    margin-bottom: 2px;
  }

  .chat-btn {
    padding: 10px 16px;
    background: rgba(20, 40, 60, 0.85);
    border: 1px solid #2a4a6a;
    border-radius: 8px;
    color: #cdf6f9;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      border-color: #22d3ee;
      background: rgba(34, 211, 238, 0.15);
    }
  }
}

.robot-controls {
  position: absolute;
  left: 30px;
  bottom: 30px;
  display: flex;
  flex-direction: column;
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
