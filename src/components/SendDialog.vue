<template>
  <div class="mask" @click.self="closeIfIdle">
    <section class="sheet send-sheet">
      <div class="send-head">
        <strong>发送到下载器</strong>
        <button class="back" type="button" :disabled="sending" @click="closeIfIdle">关闭</button>
      </div>
      <p class="send-meta">已选 {{ count }} 个 · {{ sizeText }}</p>

      <p v-if="!downloaders.length" class="note">没有可用的下载器。先在设置里启用，或检查站点排除。</p>

      <template v-else>
        <div class="send-list">
          <button
            v-for="item in downloaders"
            :key="item.id"
            class="pick-row"
            :class="{ on: pickedId === item.id }"
            type="button"
            :disabled="sending"
            @click="pickedId = item.id"
          >
            <span class="pick-dot" aria-hidden="true" />
            <span class="pick-body">
              <b>{{ item.name }}{{ item.isDefault ? ' · 默认' : '' }}</b>
              <em>{{ item.savePath || '默认路径' }}{{ item.tag ? ` · ${item.tag}` : '' }}</em>
            </span>
          </button>
        </div>

        <div class="field">
          <span>分类</span>
          <div v-if="metaLoading" class="sub tag-hint">正在读取 qB 分类和标签…</div>
          <div v-else-if="remoteCategories.length" class="tag-chips">
            <button
              v-for="item in remoteCategories"
              :key="item.name"
              class="chip"
              :class="{ on: category === item.name }"
              type="button"
              :disabled="sending"
              @click="pickCategory(item)"
            >
              {{ item.name }}
            </button>
          </div>
          <p v-else-if="categoryError" class="sub tag-hint">{{ categoryError }}</p>
        </div>

        <label class="field">
          <span>保存路径</span>
          <input v-model="savePath" :disabled="sending" placeholder="留空则用下载器或分类默认路径" />
        </label>
        <label class="field">
          <span>标签</span>
          <input v-model="tag" :disabled="sending" placeholder="可选，多个用英文逗号分隔" />
        </label>
        <div v-if="remoteTags.length" class="tag-chips">
          <button
            v-for="name in remoteTags"
            :key="name"
            class="chip"
            :class="{ on: selectedTags.has(name) }"
            type="button"
            :disabled="sending"
            @click="toggleTag(name)"
          >
            {{ name }}
          </button>
        </div>
        <p v-else-if="!metaLoading && tagError" class="sub tag-hint">{{ tagError }}</p>
        <div class="row send-pause">
          <span>添加后先暂停</span>
          <button class="switch" :class="{ on: paused }" type="button" :disabled="sending" @click="paused = !paused">
            {{ paused ? '开' : '关' }}
          </button>
        </div>

        <div v-if="sending" class="send-progress">
          <div class="bar"><i :style="{ width: progressPct }" /></div>
          <p class="sub">正在发送 {{ progress }}</p>
        </div>

        <button class="btn" type="button" :disabled="sending || !picked" @click="send">
          {{ sending ? `发送中 ${progress}` : `确认发送 ${count} 个` }}
        </button>
      </template>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { addTorrent, downloadLink, listDownloaderCategories, listDownloaderTags } from '../api'
import { pushBackHandler } from '../back'
import { addHistory, formatSize, state, toast } from '../store'

const props = defineProps({
  items: { type: Array, required: true },
  downloaders: { type: Array, required: true },
})
const emit = defineEmits(['close', 'done'])

let unregisterBack
let metaRequest = 0
onMounted(() => {
  unregisterBack = pushBackHandler(() => {
    if (!sending.value) emit('close')
  })
})
onUnmounted(() => unregisterBack?.())

const sending = ref(false)
const progress = ref('')
const doneCount = ref(0)
const paused = ref(false)
const pickedId = ref(props.downloaders.find((item) => item.isDefault)?.id || props.downloaders[0]?.id || '')
const savePath = ref('')
const category = ref('')
const tag = ref('')
const remoteTags = ref([])
const remoteCategories = ref([])
const metaLoading = ref(false)
const tagError = ref('')
const categoryError = ref('')

const count = computed(() => props.items.length)
const sizeText = computed(() => formatSize(props.items.reduce((sum, item) => sum + (Number(item.size) || 0), 0)))
const picked = computed(() => props.downloaders.find((item) => item.id === pickedId.value))
const progressPct = computed(() => {
  if (!props.items.length) return '0%'
  return `${Math.round((doneCount.value / props.items.length) * 100)}%`
})
const selectedTags = computed(() => new Set(parseTags(tag.value)))

watch(picked, (item) => {
  if (sending.value) return
  savePath.value = item?.savePath || ''
  category.value = ''
  tag.value = item?.tag || ''
  loadMeta(item)
}, { immediate: true })

function parseTags(text) {
  return [...new Set(String(text || '').split(/[,，]/).map((item) => item.trim()).filter(Boolean))]
}

function toggleTag(name) {
  const next = new Set(parseTags(tag.value))
  if (next.has(name)) next.delete(name)
  else next.add(name)
  tag.value = [...next].join(', ')
}

function pickCategory(item) {
  if (category.value === item.name) {
    category.value = ''
    savePath.value = picked.value?.savePath || ''
    return
  }
  category.value = item.name
  if (item.savePath) savePath.value = item.savePath
}

async function loadMeta(downloader) {
  const requestId = ++metaRequest
  remoteTags.value = []
  remoteCategories.value = []
  tagError.value = ''
  categoryError.value = ''
  if (!downloader) return
  if (downloader.type === 'transmission') {
    tagError.value = 'Transmission 暂不支持读取标签'
    categoryError.value = 'Transmission 暂不支持读取分类'
    return
  }
  metaLoading.value = true
  const [tagsBody, categoriesBody] = await Promise.all([
    listDownloaderTags(downloader),
    listDownloaderCategories(downloader),
  ])
  if (requestId !== metaRequest) return
  metaLoading.value = false
  if (!tagsBody.ok) tagError.value = tagsBody.message || '读不到标签'
  else {
    remoteTags.value = tagsBody.tags || []
    if (!remoteTags.value.length) tagError.value = '下载器里还没有标签'
  }
  if (!categoriesBody.ok) categoryError.value = categoriesBody.message || '读不到分类'
  else {
    remoteCategories.value = categoriesBody.categories || []
    if (!remoteCategories.value.length) categoryError.value = '下载器里还没有分类'
  }
}

function closeIfIdle() {
  if (!sending.value) emit('close')
}

function detail(label, hold, categoryName) {
  return [
    categoryName ? `分类 ${categoryName}` : '',
    label ? `标签 ${label}` : '',
    hold ? '添加时暂停' : '',
  ].filter(Boolean).join(' · ')
}

async function send() {
  const downloader = picked.value
  if (!downloader || sending.value) return
  sending.value = true
  doneCount.value = 0
  let okCount = 0
  let failCount = 0
  let lastError = ''
  const path = savePath.value.trim()
  const categoryName = category.value.trim()
  const label = parseTags(tag.value).join(',')
  for (let index = 0; index < props.items.length; index += 1) {
    const item = props.items[index]
    progress.value = `${index + 1}/${props.items.length}`
    const site = state.sites.find((entry) => entry.id === item.siteId)
    try {
      if (!site?.allowDownload) throw new Error('这个站点没有打开允许下载')
      const linked = await downloadLink(site, item.id)
      if (!linked.ok) throw new Error(linked.message || '没有拿到下载链接')
      const added = await addTorrent(downloader, linked.link, {
        savePath: path,
        category: categoryName,
        tag: label,
        paused: paused.value,
      })
      if (!added.ok) throw new Error(added.message || '发送失败')
      okCount += 1
      addHistory({
        title: item.name,
        siteName: item.siteName,
        downloaderName: downloader.name,
        savePath: path,
        status: '下载中',
        message: detail(label, paused.value, categoryName),
      })
    } catch (error) {
      failCount += 1
      lastError = error?.message || '发送失败'
      console.error('[send]', item.name, lastError)
      const note = detail(label, paused.value, categoryName)
      addHistory({
        title: item.name,
        siteName: item.siteName,
        downloaderName: downloader.name,
        savePath: path,
        status: '错误',
        message: note ? `${lastError} · ${note}` : lastError,
      })
    }
    doneCount.value = index + 1
  }
  sending.value = false
  if (okCount && !failCount) toast(`成功发送 ${okCount} 个任务到下载器`)
  else if (okCount) toast(`成功 ${okCount} 个，失败 ${failCount} 个：${lastError}`)
  else toast(`发送失败：${lastError || '未知错误'}`)
  if (okCount) {
    emit('done')
    emit('close')
  }
}
</script>
