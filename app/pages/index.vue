<template>
  <section class="site-hero">
    <div class="site-hero__inner">
      <p class="site-hero__eyebrow">Minecraft 服务器 · 地图与社区</p>
      <h1 class="site-hero__title">探索 MareCraft 的世界</h1>
      <p class="site-hero__desc">浏览世界地图与标注，记录服务器历程，查阅玩法 Wiki 与地狱交通线路。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
useSeoMeta({
  title: '首页',
  description: 'MareCraft Minecraft 服务器地图、历程记录与 Wiki。'
})
</script>

<style scoped>
.site-hero {
  display: flex;
  align-items: center;
  min-height: clamp(320px, 52vh, 520px);
  padding: clamp(48px, 8vw, 96px) var(--page-gutter);
  background: var(--hero-surface);
  color: var(--hero-ink);
}
.site-hero__inner {
  width: 100%;
  max-width: var(--page-content-width);
  margin-inline: auto;
}
.site-hero__eyebrow {
  margin: 0 0 12px;
  font: var(--td-font-body-medium);
  letter-spacing: 0.08em;
  opacity: 0.78;
}
.site-hero__title {
  margin: 0;
  font-size: clamp(32px, 5vw, 56px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.01em;
}
.site-hero__desc {
  max-width: 560px;
  margin: 16px 0 0;
  font: var(--td-font-body-large);
  line-height: 1.7;
  opacity: 0.88;
}
</style>
