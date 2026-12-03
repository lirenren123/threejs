<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, nextTick } from 'vue'
import { useStageScale } from '@/composables/useStageScale'
import { createRobotScene, type RobotSceneHandle, type RobotAnimState } from './robot/RobotScene'

const stageRef = ref<HTMLElement | null>(null)
const canvasHostRef = ref<HTMLElement | null>(null)
useStageScale(stageRef, 1920, 1080)

// API 地址：dev 走 Vite proxy（相对路径），prod 直接打阿里云服务器
const API_BASE = import.meta.env.PROD ? 'http://59.110.107.214:3777' : ''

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

// 用户点了某个问题 → 气泡显示对应回答 + 机器人开始说话，说完自动关闭（纯本地固定回答）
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

// ---------- DeepSeek GLB 聊天窗 ----------
// 点旁边 DeepSeek 模型 → 弹出自由对话窗（接后端 /api/chat）
const deepseekChatVisible = ref(false)
const deepseekInput = ref('')
const deepseekMessages = ref<{ role: 'user' | 'ai'; text: string }[]>([])
const deepseekLoading = ref(false)
const messagesContainerRef = ref<HTMLElement | null>(null)

// 滚到消息列表最底部
// 双重保险：nextTick 等 Vue 更新 DOM → rAF 等浏览器完成布局计算
// 这样 scrollHeight 拿到的才是新消息渲染完之后的真实高度
async function scrollToBottom() {
  await nextTick()
  requestAnimationFrame(() => {
    const el = messagesContainerRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function openDeepseekChat() {
  // 打开 DeepSeek 聊天窗时，先收起机器人气泡和底部选择框
  if (bubbleTimer) {
    clearTimeout(bubbleTimer)
    bubbleTimer = null
  }
  robot?.setBubble('')
  currentAnim.value = 'idle'
  robot?.setAnim('idle')
  chatPanelVisible.value = false
  deepseekChatVisible.value = true
}

async function sendDeepseekMessage() {
  const text = deepseekInput.value.trim()
  if (!text || deepseekLoading.value) return
  deepseekMessages.value.push({ role: 'user', text })
  deepseekInput.value = ''
  deepseekLoading.value = true
  scrollToBottom()  // 用户消息发出后立即滚到底

  try {
    const res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text }),
    })
    const data = (await res.json()) as { answer?: string; error?: string }
    const answer = data.answer || data.error || '（后端没连上，先假装聊两句）'
    deepseekMessages.value.push({ role: 'ai', text: answer as string })
    scrollToBottom()  // AI 回答出来后立即滚到底
  } catch (err) {
    console.warn('[deepseek] 后端连接失败：', err)
    deepseekMessages.value.push({ role: 'ai', text: '（后端未连接，启动 pnpm dev:server 即可真实对话）' })
    scrollToBottom()
  } finally {
    deepseekLoading.value = false
  }
}

onMounted(() => {
  if (canvasHostRef.value) {
    robot = createRobotScene(canvasHostRef.value, onRobotSelect, openDeepseekChat)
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

      <!-- DeepSeek 自由聊天窗（点旁边 GLB 模型弹出） -->
      <div v-show="deepseekChatVisible" class="deepseek-chat-panel">
        <div class="deepseek-header">
          <span>🧠 DeepSeek 自由对话</span>
          <button class="close-btn" @click="deepseekChatVisible = false">✕</button>
        </div>
        <div ref="messagesContainerRef" class="deepseek-messages">
          <div
            v-for="(m, i) in deepseekMessages"
            :key="i"
            class="msg"
            :class="m.role"
          >
            {{ m.text }}
          </div>
          <div v-if="deepseekLoading" class="msg ai loading">思考中…</div>
        </div>
        <div class="deepseek-input-row">
          <input
            v-model="deepseekInput"
            placeholder="随便问点什么…"
            @keyup.enter="sendDeepseekMessage"
          />
          <button @click="sendDeepseekMessage" :disabled="deepseekLoading">发送</button>
        </div>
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

// DeepSeek 自由聊天窗（浮在右侧）
.deepseek-chat-panel {
  position: absolute;
  right: 30px;
  top: 100px;
  width: 520px;
  max-height: 600px;
  display: flex;
  flex-direction: column;
  background: rgba(10, 20, 35, 0.92);
  border: 1px solid #2a4a6a;
  border-radius: 14px;
  z-index: 20;
  overflow: hidden;

  .deepseek-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px 20px;
    color: #82edf3;
    font-size: 28px;
    border-bottom: 1px solid #1a2a4a;

    .close-btn {
      background: none;
      border: none;
      color: #82edf3;
      cursor: pointer;
      font-size: 24px;
    }
  }

  .deepseek-messages {
    flex: 1;
    overflow-y: auto;
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;

    .msg {
      padding: 12px 18px;
      border-radius: 12px;
      font-size: 26px;
      line-height: 1.5;
      max-width: 90%;

      &.user {
        align-self: flex-end;
        background: rgba(34, 211, 238, 0.2);
        color: #cdf6f9;
      }
      &.ai {
        align-self: flex-start;
        background: rgba(30, 50, 80, 0.8);
        color: #a0c0d8;
        &.loading {
          opacity: 0.6;
        }
      }
    }
  }

  .deepseek-input-row {
    display: flex;
    gap: 10px;
    padding: 14px 16px;
    border-top: 1px solid #1a2a4a;

    input {
      flex: 1;
      padding: 12px 16px;
      background: rgba(20, 40, 60, 0.85);
      border: 1px solid #2a4a6a;
      border-radius: 10px;
      color: #cdf6f9;
      font-size: 24px;
      outline: none;
      &:focus {
        border-color: #22d3ee;
      }
    }

    button {
      padding: 12px 24px;
      background: rgba(34, 211, 238, 0.2);
      border: 1px solid #22d3ee;
      border-radius: 10px;
      color: #82edf3;
      font-size: 24px;
      cursor: pointer;
      &:disabled {
        opacity: 0.5;
      }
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
