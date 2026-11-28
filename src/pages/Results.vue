<template>
  <header class="results-head">
    <div class="head-top">
      <button class="back" type="button" @click="router.push('/search')">返回</button>
      <p class="results-summary">{{ summary }}<span v-if="picked.length"> · 已选 {{ picked.length }}</span></p>
      <button
        v-if="items.length"
        class="btn head-send"
        type="button"
        :disabled="!picked.length"
        @click="open = true"
      >
        发送{{ picked.length ? ` (${picked.length})` : '' }}
      </button>
    </div>
    <div v-if="items.length" class="chips">
      <button class="chip" :class="{ on: filter === 'all' }" type="button" @click="filter = 'all'">全部</button>
      <button
        v-for="name in siteNames"
        :key="name"
        class="chip"
        :class="{ on: filter === name }"
        type="button"
        @click="filter = name"
      >
        {{ name }}
      </button>
    </div>
  </header>

  <section v-if="!items.length" class="card empty">
    <strong>还没有种子</strong>
    <p>先在搜索页发起一次搜索。</p>
  </section>

  <article v-for="item in visible" :key="item.key" class="card result">
    <button
      class="check"
      :class="{ on: selected.has(item.key) }"
      type="button"
      :aria-label="selected.has(item.key) ? '取消勾选' : '勾选'"
      @click="toggle(item.key)"
    >
      {{ selected.has(item.key) ? '✓' : '' }}
    </button>
    <div class="result-media">
      <img
        v-if="item.cover && !hiddenCovers.has(item.key)"
        class="cover"
        :src="item.cover"
        alt=""
        loading="lazy"
        @error="hiddenCovers.add(item.key)"
      />
      <div v-else class="cover cover-empty" aria-hidden="true" />
      <span v-if="promoLabel(item)" class="promo">{{ promoLabel(item) }}</span>
    </div>
    <div class="grow">
      <strong class="result-title">{{ resultTitle(item) }}</strong>
      <p v-if="releaseName(item)" class="sub ellipsis">{{ releaseName(item) }}</p>
      <p class="sub">{{ formatSize(item.size) }} · 做种 {{ item.seeders }} · {{ item.siteName }}</p>
    </div>
  </article>

  <SendDialog
    v-if="open"
    :items="picked"
    :downloaders="downloaders"
    @close="open = false"
    @done="clearPicked"
  />
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import SendDialog from '../components/SendDialog.vue'
import { decodeHtml } from '../nexus'
import { candidateDownloaders, formatSize, promoLabel, state } from '../store'

const router = useRouter()
const filter = ref('all')
const open = ref(false)
const hiddenCovers = reactive(new Set())
const selected = reactive(new Set(state.search?.selectedIds || []))

const items = computed(() => (state.search?.items || []).map((item) => ({
  ...item,
  key: `${item.siteId}:${item.id}`,
})))
const siteNames = computed(() => [...new Set(items.value.map((item) => item.siteName))])
const visible = computed(() => items.value.filter((item) => filter.value === 'all' || item.siteName === filter.value))
const picked = computed(() => items.value.filter((item) => selected.has(item.key)))
const summary = computed(() => {
  if (!state.search) return '还没有搜索'
  const name = state.search.solutionName || '方案'
  const keyword = state.search.keyword || ''
  return `${name} · ${keyword} · ${items.value.length} 条`
})
const downloaders = computed(() => candidateDownloaders([...new Set(picked.value.map((item) => item.siteId))]))

function resultTitle(item) {
  return decodeHtml(item.smallDescr) || item.name
}

function releaseName(item) {
  const title = resultTitle(item)
  return item.name && item.name !== title ? item.name : ''
}

function sync() {
  if (state.search) state.search.selectedIds = [...selected]
}

function toggle(key) {
  if (selected.has(key)) selected.delete(key)
  else selected.add(key)
  sync()
}

function clearPicked() {
  selected.clear()
  sync()
}
</script>
