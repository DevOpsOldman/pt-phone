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
</template>
