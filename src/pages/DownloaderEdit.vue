<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings/downloaders')">返回下载器</button>
    <h1>{{ draft.id === 'new' ? '添加下载器' : '编辑下载器' }}</h1>
    <p>预设路径会显示在发送弹框里</p>
  </header>

  <label class="field"><span>名称</span><input v-model="draft.name" placeholder="家里的 qBittorrent" /></label>
  <label class="field">
    <span>类型</span>
    <select v-model="draft.type">
      <option value="qbittorrent">qBittorrent</option>
      <option value="transmission">Transmission</option>
    </select>
  </label>
  <label class="field"><span>主机</span><input v-model="draft.host" placeholder="192.168.1.100 或 http://192.168.1.100:8080" /></label>
  <label class="field"><span>端口</span><input v-model="draft.port" placeholder="8080" /></label>
  <div class="note">主机可写 IP/域名，也可带 http:// 或 https://。端口可单独填，也可写在主机里（如 host:8080）。</div>
  <label class="field"><span>用户名</span><input v-model="draft.username" autocomplete="off" /></label>
  <label class="field"><span>密码</span><input v-model="draft.password" type="password" autocomplete="off" /></label>
  <label class="field"><span>预设路径</span><input v-model="draft.savePath" placeholder="/downloads" /></label>
  <label class="field"><span>标签</span><input v-model="draft.tag" placeholder="movie" /></label>
  <div class="card">
    <div class="row">
      <span>启用</span>
      <button class="switch" :class="{ on: draft.enabled }" type="button" @click="draft.enabled = !draft.enabled">{{ draft.enabled ? '开' : '关' }}</button>
    </div>
    <div class="row">
      <span>设为默认</span>
      <button class="switch" :class="{ on: draft.isDefault }" type="button" @click="draft.isDefault = !draft.isDefault">{{ draft.isDefault ? '开' : '关' }}</button>
    </div>
  </div>
  <div v-if="state.sites.length" class="card">
    <strong>不接收这些站点</strong>
    <label v-for="site in state.sites" :key="site.id" class="row">
      <span>{{ site.name }}</span>
      <button class="switch" :class="{ on: draft.excludedSiteIds.includes(site.id) }" type="button" @click="toggle(site.id)">
        {{ draft.excludedSiteIds.includes(site.id) ? '排除' : '接收' }}
      </button>
    </label>
  </div>
  <div class="note">未启用的下载器不会出现在发送列表。排除后，包含该站点的勾选也不会把它列出来。</div>
  <button class="btn ghost" type="button" :disabled="testing" @click="test">{{ testing ? '正在测试' : '测试连接' }}</button>
  <button class="btn" type="button" @click="save">保存</button>
  <button v-if="draft.id !== 'new'" class="btn link" type="button" @click="remove">删除这个下载器</button>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { testDownloader } from '../api'
import { removeDownloader, saveDownloader, state, toast } from '../store'

const route = useRoute()
const router = useRouter()
const existing = state.downloaders.find((item) => item.id === route.params.id)
const draft = reactive(existing ? { ...existing, excludedSiteIds: [...(existing.excludedSiteIds || [])] } : {
  id: 'new',
  name: '',
  type: 'qbittorrent',
  host: '',
  port: '8080',
  username: '',
  password: '',
  savePath: '',
  tag: '',
  enabled: true,
  isDefault: state.downloaders.length === 0,
  excludedSiteIds: [],
})
const testing = ref(false)

function toggle(id) {
  if (draft.excludedSiteIds.includes(id)) draft.excludedSiteIds = draft.excludedSiteIds.filter((item) => item !== id)
  else draft.excludedSiteIds = [...draft.excludedSiteIds, id]
}

async function test() {
  if (!draft.host) {
    toast('先填写主机')
    return
  }
  testing.value = true
  const body = await testDownloader(draft)
  testing.value = false
  toast(body.ok ? (body.message || `已连接${body.version ? ` ${body.version}` : ''}`) : (body.message || '连接失败'))
}

function save() {
  if (!draft.host) {
    toast('先填写主机')
    return
  }
  saveDownloader(draft)
  toast('下载器已保存')
  router.push('/settings/downloaders')
}

function remove() {
  removeDownloader(draft.id)
  router.push('/settings/downloaders')
}
</script>
