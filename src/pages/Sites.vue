<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings')">返回设置</button>
    <h1>站点</h1>
    <p>登录后才参与搜索</p>
  </header>

  <section v-if="!state.sites.length" class="card empty">
    <strong>还没有站点</strong>
    <p>添加后打开「允许搜索」，它才会进入默认方案。</p>
  </section>

  <router-link v-for="site in state.sites" :key="site.id" class="card menu" :to="`/settings/sites/${site.id}`">
    <div class="row">
      <strong>{{ site.name }}</strong>
      <span class="pill" :class="site.loggedIn ? 'ok' : ''">{{ site.loggedIn ? '已登录' : '未登录' }}</span>
    </div>
    <span>{{ site.allowSearch ? '允许搜索' : '不参与搜索' }} · {{ site.allowDownload ? '允许下载' : '不允许下载' }}</span>
  </router-link>

  <button class="btn" type="button" @click="router.push('/settings/sites/new')">添加站点</button>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { state } from '../store'

const router = useRouter()
</script>
