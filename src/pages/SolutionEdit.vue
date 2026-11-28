<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings/solutions')">返回方案</button>
    <h1>{{ current?.name || '搜索方案' }}</h1>
    <p>{{ current?.locked ? '默认方案只跟着「允许搜索」变化' : '勾选这次要搜的站点' }}</p>
  </header>

  <template v-if="current?.locked">
    <section class="card">
      <p v-if="!sites.length" class="sub">还没有打开允许搜索的站点。</p>
      <p v-for="site in sites" :key="site.id" class="sub">{{ site.name }}</p>
    </section>
    <div class="note">默认方案不能直接改。要改范围，先创建副本。</div>
    <button class="btn" type="button" @click="copy">创建副本</button>
  </template>

  <template v-else-if="current">
    <label class="field"><span>名称</span><input v-model="draft.name" /></label>
    <section class="card">
      <p v-if="!searchable.length" class="sub">还没有打开允许搜索的站点。</p>
      <div v-for="site in searchable" :key="site.id" class="row">
        <span>{{ site.name }}</span>
        <button class="switch" :class="{ on: draft.siteIds.includes(site.id) }" type="button" @click="toggle(site.id)">
          {{ draft.siteIds.includes(site.id) ? '加入' : '未加入' }}
        </button>
      </div>
    </section>
    <div class="card">
      <div class="row">
        <span>设为默认</span>
        <button class="switch" :class="{ on: draft.isDefault }" type="button" @click="draft.isDefault = !draft.isDefault">{{ draft.isDefault ? '开' : '关' }}</button>
      </div>
    </div>
    <button class="btn" type="button" @click="save">保存</button>
    <button class="btn link" type="button" @click="remove">删除这个方案</button>
  </template>
</template>

<script setup>
import { computed, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { copySolution, removeSolution, saveSolution, state, toast } from '../store'

const route = useRoute()
const router = useRouter()
const current = computed(() => state.solutions.find((item) => item.id === route.params.id))
const sites = computed(() => state.sites.filter((site) => (current.value?.siteIds || []).includes(site.id)))
const searchable = computed(() => state.sites.filter((site) => site.allowSearch))
const draft = reactive({
  id: route.params.id,
  name: current.value?.name || '',
  siteIds: [...(current.value?.siteIds || [])],
  isDefault: Boolean(current.value?.isDefault),
})

function toggle(id) {
  if (draft.siteIds.includes(id)) draft.siteIds = draft.siteIds.filter((item) => item !== id)
  else draft.siteIds = [...draft.siteIds, id]
}

function copy() {
  const id = copySolution(current.value.id)
  toast('已创建副本')
  router.replace(`/settings/solutions/${id}`)
}

function save() {
  if (!draft.siteIds.length) {
    toast('至少加入一个站点')
    return
  }
  saveSolution(draft)
  toast('方案已保存')
  router.push('/settings/solutions')
}

function remove() {
  removeSolution(current.value.id)
  router.push('/settings/solutions')
}
</script>
