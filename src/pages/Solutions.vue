<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings')">返回设置</button>
    <h1>搜索方案</h1>
    <p>决定搜哪些站，不是关键词</p>
  </header>

  <router-link v-for="item in state.solutions" :key="item.id" class="card menu" :to="`/settings/solutions/${item.id}`">
    <div class="row">
      <strong>{{ item.name }}</strong>
      <span v-if="item.isDefault" class="pill info">默认</span>
    </div>
    <span>{{ names(item) || '还没有可搜索的站点' }}</span>
  </router-link>
  <div class="note">默认方案不能直接改。要改范围，先创建副本。</div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { state } from '../store'

const router = useRouter()

function names(solution) {
  const ids = new Set(solution.siteIds || [])
  return state.sites.filter((site) => ids.has(site.id)).map((site) => site.name).join(' · ')
}
</script>
