<template>
  <header class="head">
    <h1>我的下载器</h1>
    <p>看 NAS 上的进度和路径</p>
  </header>

  <section v-if="!enabled.length" class="card empty">
    <strong>还没有启用的下载器</strong>
    <p>到设置里添加 qBittorrent 或 Transmission，并打开启用。</p>
  </section>

  <template v-else>
    <div class="chips">
      <button
        v-for="item in enabled"
        :key="item.id"
        class="chip"
        :class="{ on: item.id === currentId }"
        type="button"
        @click="currentId = item.id"
      >
        {{ item.name }}
      </button>
    </div>
    <button class="btn" type="button" :disabled="loading" @click="load">{{ loading ? '正在读取' : '刷新任务' }}</button>
    <p v-if="error" class="note">{{ error }}</p>
    <section v-if="!tasks.length && !error" class="card empty">
      <strong>下载器里还没有任务</strong>
      <p>发送成功后，进度会出现在这里。</p>
    </section>
    <article v-for="item in tasks" :key="item.hash" class="card">
      <div class="row">
        <strong class="ellipsis">{{ item.name }}</strong>
        <span class="pill" :class="item.progress >= 1 ? 'ok' : 'info'">{{ item.progress >= 1 ? '已完成' : `${Math.round(item.progress * 100)}%` }}</span>
      </div>
      <div class="bar"><i :style="{ width: `${Math.round(item.progress * 100)}%` }"></i></div>
      <p class="sub">{{ item.savePath || '默认路径' }}</p>
      <p v-if="item.progress < 1" class="sub">{{ formatSpeed(item.speed) }}</p>
    </article>
  </template>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { listTorrents } from '../api'
import { formatSpeed, state } from '../store'

const enabled = computed(() => state.downloaders.filter((item) => item.enabled))
const currentId = ref(enabled.value.find((item) => item.isDefault)?.id || enabled.value[0]?.id || '')
const tasks = ref([])
const error = ref('')
const loading = ref(false)

async function load() {
  const downloader = enabled.value.find((item) => item.id === currentId.value)
  if (!downloader) return
  loading.value = true
  error.value = ''
  const body = await listTorrents(downloader)
  loading.value = false
  if (!body.ok) {
    error.value = body.message || '读不到任务'
    tasks.value = []
    return
  }
  tasks.value = body.items
}

watch(currentId, () => {
  tasks.value = []
  error.value = ''
  load()
})

onMounted(load)
</script>
