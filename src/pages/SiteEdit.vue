<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings/sites')">返回站点</button>
    <h1>{{ draft.id === 'new' ? '添加站点' : '编辑站点' }}</h1>
    <p>{{ draft.kind === 'nexus' ? '站点地址、用户名和密码一起保存' : '接口地址和 API Key 一起保存' }}</p>
  </header>

  <label class="field"><span>名称</span><input v-model="draft.name" placeholder="M-Team" /></label>
  <label class="field">
    <span>类型</span>
    <select v-model="draft.kind">
      <option value="mteam">M-Team 接口</option>
      <option value="nexus">网站账号</option>
    </select>
  </label>

  <template v-if="draft.kind === 'nexus'">
    <label class="field"><span>站点地址</span><input v-model="draft.origin" placeholder="https://pt.example.com" /></label>
    <label class="field"><span>用户名</span><input v-model="draft.account" autocomplete="off" /></label>
    <label class="field"><span>密码</span><input v-model="draft.password" type="password" autocomplete="off" /></label>
    <div v-if="captchaImage" class="captcha">
      <img :src="captchaImage" alt="验证码" />
      <button class="btn ghost" type="button" @click="refreshCaptcha">换一张</button>
    </div>
    <label v-if="captchaImage" class="field"><span>验证码</span><input v-model="captcha" autocomplete="off" /></label>
  </template>
  <template v-else>
    <label class="field"><span>接口地址</span><input v-model="draft.apiBase" placeholder="https://api.m-team.io" /></label>
    <label class="field"><span>站点地址</span><input v-model="draft.origin" placeholder="https://zp.m-team.io" /></label>
    <label class="field"><span>API Key</span><input v-model="draft.apiKey" type="password" autocomplete="off" placeholder="只保存在这台手机里" /></label>
  </template>

  <div class="card">
    <div class="row">
      <span>允许搜索</span>
      <button class="switch" :class="{ on: draft.allowSearch }" type="button" @click="draft.allowSearch = !draft.allowSearch">{{ draft.allowSearch ? '开' : '关' }}</button>
    </div>
    <div class="row">
      <span>允许下载</span>
      <button class="switch" :class="{ on: draft.allowDownload }" type="button" @click="draft.allowDownload = !draft.allowDownload">{{ draft.allowDownload ? '开' : '关' }}</button>
    </div>
  </div>
  <div class="note">关掉「允许搜索」的站点，不会出现在结果里。</div>
  <button class="btn ghost" type="button" :disabled="testing" @click="test">{{ testing ? '正在测试' : '测试登录' }}</button>
  <button class="btn" type="button" @click="save">保存</button>
  <button v-if="draft.id !== 'new'" class="btn link" type="button" @click="remove">删除这个站点</button>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { testSite } from '../api'
import { removeSite, saveSite, state, toast } from '../store'

const route = useRoute()
const router = useRouter()
const existing = state.sites.find((site) => site.id === route.params.id)
const draft = reactive(existing ? { ...existing, kind: existing.kind || 'mteam' } : {
  id: 'new',
  name: '',
  kind: 'mteam',
  apiBase: 'https://api.m-team.io',
  origin: 'https://zp.m-team.io',
  apiKey: '',
  account: '',
  password: '',
  allowSearch: true,
  allowDownload: true,
  loggedIn: false,
  username: '',
})
const testing = ref(false)
const captcha = ref('')
const captchaImage = ref('')
const imagehash = ref('')

watch(() => draft.kind, (kind) => {
  if (draft.id !== 'new') return
  if (kind === 'nexus' && (!draft.origin || draft.origin === 'https://zp.m-team.io')) {
    draft.origin = ''
    draft.apiBase = ''
  }
  if (kind === 'mteam' && !draft.origin) {
    draft.origin = 'https://zp.m-team.io'
    draft.apiBase = draft.apiBase || 'https://api.m-team.io'
  }
})

function validOrigin(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

async function refreshCaptcha() {
  captcha.value = ''
  imagehash.value = ''
  testing.value = true
  const body = await testSite({ ...draft, captcha: '', imagehash: '' })
  testing.value = false
  if (body.needCaptcha) {
    captchaImage.value = body.image || ''
    imagehash.value = body.imagehash || ''
    toast('请填写验证码')
    return
  }
  toast(body.message || '验证码没有取到')
}

async function test() {
  if (draft.kind === 'nexus') {
    if (!draft.origin || !draft.account || !draft.password) {
      toast('站点地址、用户名和密码要一起填写')
      return
    }
    if (!validOrigin(draft.origin)) {
      toast('站点地址要以 http 或 https 开头')
      return
    }
    if (!captcha.value || !imagehash.value) {
      await refreshCaptcha()
      return
    }
  } else if (!draft.apiBase || !draft.apiKey) {
    toast('接口地址和 API Key 要一起填写')
    return
  }
  testing.value = true
  const body = await testSite({ ...draft, captcha: captcha.value, imagehash: imagehash.value })
  testing.value = false
  if (body.needCaptcha) {
    captchaImage.value = body.image || ''
    imagehash.value = body.imagehash || ''
    captcha.value = ''
    toast(body.message || '请填写验证码')
    return
  }
  draft.loggedIn = Boolean(body.ok)
  draft.username = body.username || ''
  toast(body.ok ? `已登录${body.username ? `：${body.username}` : ''}` : (body.message || '登录失败'))
}

function save() {
  if (draft.kind === 'nexus') {
    if (!draft.origin || !draft.account || !draft.password) {
      toast('站点地址、用户名和密码要一起填写')
      return
    }
    if (!validOrigin(draft.origin)) {
      toast('站点地址要以 http 或 https 开头')
      return
    }
  } else {
    if (!draft.apiBase || !draft.apiKey) {
      toast('接口地址和 API Key 要一起填写')
      return
    }
    if (!validOrigin(draft.apiBase)) {
      toast('接口地址要以 http 或 https 开头')
      return
    }
  }
  saveSite(draft)
  toast('站点已保存')
  router.push('/settings/sites')
}

function remove() {
  removeSite(draft.id)
  router.push('/settings/sites')
}
</script>
