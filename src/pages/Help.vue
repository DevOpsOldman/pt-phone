<template>
  <header class="head">
    <button class="back" type="button" @click="router.push('/settings')">返回设置</button>
    <h1>使用说明</h1>
    <p>按这个顺序配好，就能搜和发</p>
  </header>

  <section class="card">
    <strong>1. 添加站点</strong>
    <p class="sub">设置 → 站点 → 添加。M-Team 填接口地址和 API Key；Nexus 类站点填站点地址、账号、密码。打开「允许搜索」「允许下载」。</p>
  </section>
  <section class="card">
    <strong>2. 添加下载器</strong>
    <p class="sub">设置 → 下载器 → 添加 qBittorrent 或 Transmission。主机可写 IP/域名，也可带 http(s)://；端口可单独填。建议先点「测试连接」。</p>
  </section>
  <section class="card">
    <strong>3. 搜索方案</strong>
    <p class="sub">设置 → 搜索方案，勾选这次要搜的站点。默认方案会跟着「允许搜索」的站点自动更新。</p>
  </section>
  <section class="card">
    <strong>4. 搜索并发送</strong>
    <p class="sub">搜索页输入片名 → 搜索 → 结果页勾选 → 右上角发送。在弹窗里选下载器、分类/路径/标签，再点「确认发送」。</p>
  </section>
  <section class="card">
    <strong>5. 检查更新</strong>
    <p class="sub">设置页底部可检查 GitHub 最新 Release。有新版本且带 APK 时，可直接「下载并安装」；也可打开下载页（需能访问 GitHub）。首次安装需允许「安装未知应用」。</p>
  </section>
  <section class="card">
    <strong>隐私</strong>
    <p class="sub">API Key、账号密码只保存在本机，不会上传到本项目作者。请自行遵守各站点和下载器的使用规则。</p>
  </section>
</template>

<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()
</script>
