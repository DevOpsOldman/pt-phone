<template>
  <header class="head">
    <h1>搜索</h1>
    <p>这一步只有搜索，不能推送</p>
  </header>

  <div class="chips">
    <button
      v-for="item in state.solutions"
      :key="item.id"
      class="chip"
      :class="{ on: item.id === state.activeSolutionId }"
      type="button"
      @click="state.activeSolutionId = item.id"
    >
      {{ item.name }}
    </button>
  </div>

  <label class="field">
    <input v-model="keyword" placeholder="片名、IMDb 或豆瓣" @keydown.enter="run" />
  </label>
  <button class="btn" type="button" :disabled="loading" @click="run">{{ loading ? '正在搜索' : '搜索' }}</button>

  <section class="card empty">
    <strong>还没有种子</strong>
    <p>搜完才会出现结果。勾选和发送都在下一页。</p>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { searchSite } from '../api'
import { activeSolution, solutionSites, state, toast } from '../store'

function siteReady(site) {
  if (site.kind === 'nexus') return Boolean(site.origin && site.account && site.password)
  return Boolean(site.apiBase && site.apiKey)
}

function coverUrl(item, site) {
  const list = item.imageList
  const raw = Array.isArray(list) ? list.find((entry) => entry) : list
  const text = String(typeof raw === 'string' ? raw : raw?.url || '').trim()
  if (!text || text.startsWith('data:') || /emptyImg|placeholder|blank/i.test(text)) return ''
  try {
    return new URL(text, site.origin || site.apiBase).toString()
  } catch {
    return ''
  }
}

const router = useRouter()
const keyword = ref(state.search?.keyword || '')
const loading = ref(false)

async function run() {
  const text = keyword.value.trim()
  if (!text) {
    toast('先输入要搜的片名或链接')
    return
  }
  const sites = solutionSites()
  if (!sites.length) {
    toast('请至少添加一个站点，并打开允许搜索')
    return
  }
  const missing = sites.filter((site) => !siteReady(site))
  if (missing.length === sites.length) {
    toast('站点还没有成套填写登录信息')
    return
  }
  loading.value = true
  const settled = await Promise.allSettled(sites.map(async (site) => {
    if (!siteReady(site)) throw new Error('没有成套填写登录信息')
    const body = await searchSite(site, text)
    if (!body.ok) throw new Error(body.message || '搜索失败')
    return body.items.map((item) => ({
      id: String(item.id),
      name: item.name || '未命名',
      smallDescr: item.smallDescr || '',
      size: Number(item.size) || 0,
      seeders: Number(item.status?.seeders) || 0,
      discount: item.discount || item.status?.discount || '',
      cover: coverUrl(item, site),
      siteId: site.id,
      siteName: site.name,
    }))
  }))
  loading.value = false
  const items = settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
  const failed = settled.filter((result) => result.status === 'rejected')
  if (!items.length) {
    toast(failed[0]?.reason?.message || '没有搜到种子')
    return
  }
  if (failed.length) toast(`${failed.length} 个站点没有返回结果`)
  state.search = {
    keyword: text,
    solutionId: activeSolution()?.id,
    solutionName: activeSolution()?.name || '默认方案',
    items,
    selectedIds: [],
  }
  router.push('/results')
}
</script>
