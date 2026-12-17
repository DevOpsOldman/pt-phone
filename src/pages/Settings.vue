<template>
  <header class="head">
    <h1>设置</h1>
    <p>先把站点和下载器分开配好</p>
  </header>
  <router-link class="card menu" to="/settings/sites">
    <strong>站点</strong>
    <span>登录后才参与搜索。接口地址和 API Key 成套保存。</span>
  </router-link>
  <router-link class="card menu" to="/settings/downloaders">
    <strong>下载器</strong>
    <span>指定默认下载器和预设路径。未启用的不会出现在发送列表。</span>
  </router-link>
  <router-link class="card menu" to="/settings/solutions">
    <strong>搜索方案</strong>
    <span>方案决定搜哪些站，不管关键词。</span>
  </router-link>
  <router-link class="card menu" to="/settings/help">
    <strong>使用说明</strong>
    <span>站点、下载器、搜索和发送的完整步骤。</span>
  </router-link>

  <section class="card">
    <div class="row">
      <div>
        <strong>当前版本</strong>
        <p class="sub">{{ versionLabel }}</p>
      </div>
      <span class="pill info">{{ version }}</span>
    </div>
    <p v-if="resultText" class="sub">{{ resultText }}</p>
    <button class="btn ghost" type="button" :disabled="checking || updating" @click="check">
      {{ checking ? '正在检查' : '检查更新' }}
    </button>
    <button
      v-if="result?.status === 'update' && result?.apkUrl"
      class="btn"
      type="button"
      :disabled="updating"
      @click="installUpdate"
    >
      {{ updating ? '正在下载安装包' : `下载并安装 ${result.latest}` }}
    </button>
    <button
      v-else-if="result?.status === 'update'"
      class="btn"
      type="button"
      @click="openUpdate"
    >
      查看更新说明
    </button>
    <button
      v-if="result?.status === 'update' && result?.apkUrl"
      class="btn ghost"
      type="button"
      :disabled="updating"
      @click="openUpdate"
    >
      打开下载页
    </button>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { toast } from '../store'
import { checkForUpdate, currentAppVersion, downloadAndInstallApk, openExternal } from '../update'
import { APP_VERSION } from '../version'

const version = ref(APP_VERSION)
const checking = ref(false)
const updating = ref(false)
const result = ref(null)

const versionLabel = computed(() => `PT下载 ${version.value}`)
const resultText = computed(() => result.value?.message || '')

onMounted(async () => {
  version.value = await currentAppVersion()
})

async function check() {
  checking.value = true
  result.value = null
  const body = await checkForUpdate()
  checking.value = false
  result.value = body
  if (body.current) version.value = body.current
  toast(body.message)
}

function openUpdate() {
  const url = result.value?.apkUrl || result.value?.releaseUrl
  if (!url) {
    toast('没有可用的更新链接')
    return
  }
  openExternal(url)
}

async function installUpdate() {
  const url = result.value?.apkUrl
  if (!url) {
    toast('没有可用的更新链接')
    return
  }
  updating.value = true
  toast('开始下载更新包…')
  const body = await downloadAndInstallApk(url)
  updating.value = false
  toast(body.message)
  if (body.status === 'need_permission') {
    result.value = {
      ...result.value,
      message: `${result.value.message}。允许安装后请再点一次「下载并安装」。`,
    }
  }
}
</script>
