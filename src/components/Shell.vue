<template>
  <div class="stage">
    <div class="phone">
      <div class="status">{{ time }}</div>
      <main class="main">
        <slot />
      </main>
      <nav class="tabs">
        <router-link to="/search" :class="{ on: isSearch }">搜索</router-link>
        <router-link to="/history" :class="{ on: path.startsWith('/history') }">历史</router-link>
        <router-link to="/tasks" :class="{ on: path.startsWith('/tasks') }">任务</router-link>
        <router-link to="/settings" :class="{ on: path.startsWith('/settings') }">设置</router-link>
      </nav>
      <div v-if="ui.toast" class="toast">{{ ui.toast }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ui } from '../store'

const route = useRoute()
const path = computed(() => route.path)
const isSearch = computed(() => path.value === '/search' || path.value === '/results')
const time = ref('21:24')
let timer

function tick() {
  time.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

onMounted(() => {
  tick()
  timer = setInterval(tick, 10000)
})
onUnmounted(() => clearInterval(timer))
</script>
