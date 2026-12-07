import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/home'
  },
  {
    path: '/home',
    name: 'Home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: '主页' }
  },
  {
    path: '/windmill',
    name: 'Windmill',
    component: () => import('@/views/WindmillView.vue'),
    meta: { title: '风车 Windmill' }
  },
  {
    path: '/robot',
    name: 'Robot',
    component: () => import('@/views/RobotView.vue'),
    meta: { title: '机器人聊天 Robot' }
  },
  {
    path: '/patrol',
    name: 'Patrol',
    component: () => import('@/views/PatrolView.vue'),
    meta: { title: '巡逻机器人 Patrol' }
  },
  {
    path: '/bearing',
    name: 'Bearing',
    component: () => import('@/views/BearingView.vue'),
    meta: { title: '轴承仿真 Bearing' }
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.afterEach((to) => {
  document.title = (to.meta.title as string) || 'Three.js Vue 学习项目'
})

export default router
