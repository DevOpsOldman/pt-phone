<template>
  <Shell>
    <router-view :key="route.fullPath" />
  </Shell>
</template>

<script setup>
import { onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import Shell from './components/Shell.vue'
import { consumeBackHandler, isMainTab, parentPath } from './back'
import { toast } from './store'

const route = useRoute()
const router = useRouter()

let lastExitAt = 0
let listener

async function onHardwareBack() {
  if (consumeBackHandler()) return

  const parent = parentPath(route.path)
  if (parent) {
    router.push(parent)
    return
  }

  if (isMainTab(route.path)) {
    const now = Date.now()
    if (now - lastExitAt < 2000) {
      await App.exitApp()
      return
    }
    lastExitAt = now
    toast('再按一次退出')
    return
  }

  router.push('/search')
}

onMounted(async () => {
  if (!Capacitor.isNativePlatform()) return
  listener = await App.addListener('backButton', onHardwareBack)
})

onUnmounted(() => {
  listener?.remove()
})
</script>
