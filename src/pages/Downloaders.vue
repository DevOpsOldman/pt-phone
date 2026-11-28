<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings')">返回设置</button>
    <h1>下载器</h1>
    <p>和站点分开保存</p>
  </header>

  <section v-if="!state.downloaders.length" class="card empty">
    <strong>还没有下载器</strong>
    <p>添加 qBittorrent 或 Transmission，并指定一个默认下载器。</p>
  </section>

  <router-link v-for="item in state.downloaders" :key="item.id" class="card menu" :to="`/settings/downloaders/${item.id}`">
    <div class="row">
      <strong>{{ item.name }}</strong>
      <span class="pill" :class="item.isDefault ? 'info' : ''">{{ item.isDefault ? '默认' : (item.enabled ? '已启用' : '未启用') }}</span>
    </div>
    <span>{{ item.host }}:{{ item.port }} · {{ item.savePath || '未设路径' }}</span>
  </router-link>

  <div class="note">要用「发送到默认下载器」，必须先指定一个默认下载器。</div>
  <button class="btn" type="button" @click="router.push('/settings/downloaders/new')">添加下载器</button>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { state } from '../store'

const router = useRouter()
</script>
