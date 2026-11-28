<template>
  <header class="head">
    <h1>下载历史</h1>
    <p>确认有没有发到下载器</p>
  </header>

  <section v-if="!state.history.length" class="card empty">
    <strong>还没有发送记录</strong>
    <p>从搜索结果里勾选种子，再用弹框发送。</p>
  </section>

  <article v-for="item in state.history" :key="item.id" class="card">
    <div class="row">
      <strong class="ellipsis">{{ item.title }}</strong>
      <span class="pill" :class="pill(item.status)">{{ item.status }}</span>
    </div>
    <p class="sub">{{ item.downloaderName }}{{ item.siteName ? ` · ${item.siteName}` : '' }}</p>
    <p class="sub">{{ item.savePath || '默认路径' }}</p>
    <p v-if="item.message" class="sub">{{ item.message }}</p>
  </article>

  <div class="note">复制链接或下载到本地，不会记在这里。设了下载间隔时，会先显示等待中。</div>
</template>

<script setup>
import { state } from '../store'

function pill(status) {
  if (status === '已完成' || status === '下载中') return status === '已完成' ? 'ok' : 'warn'
  if (status === '错误') return ''
  return 'info'
}
</script>
