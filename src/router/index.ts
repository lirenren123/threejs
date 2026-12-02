import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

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
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.afterEach((to) => {
  document.title = (to.meta.title as string) || 'Three.js Vue 学习项目'
})

export default router
