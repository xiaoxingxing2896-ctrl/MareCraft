<template>
  <section class="site-hero">
    <canvas ref="canvas" class="site-hero__field" aria-hidden="true" />
    <svg v-if="fallback" class="site-hero__word" viewBox="0 0 540 120" aria-hidden="true">
      <text x="270" y="94" text-anchor="middle" textLength="534" lengthAdjust="spacingAndGlyphs">
        <tspan fill="var(--hero-brick)">Mare</tspan><tspan fill="var(--hero-sage)">Craft</tspan>
      </text>
    </svg>
    <h1 class="site-hero__title" :class="{ 'site-hero__title--visible': introFinished }">探索 MareCraft 的世界</h1>
  </section>
</template>

<script setup lang="ts">
const canvas = useTemplateRef('canvas')
const fallback = ref(false)
const introFinished = ref(false)
const { resolvedTheme } = useSiteTheme()

let hero: ReturnType<typeof import('~/hero/scene').mountHero> | undefined
function showTitle() {
  introFinished.value = true
}
onMounted(async () => {
  try {
    const { mountHero } = await import('~/hero/scene')
    if (canvas.value) hero = mountHero(canvas.value, resolvedTheme.value, showTitle)
  } catch {
    fallback.value = true
    showTitle()
  }
})
watch(resolvedTheme, theme => hero?.setTheme(theme), { flush: 'post' })
onBeforeUnmount(() => hero?.dispose())

useSeoMeta({
  title: '首页',
  description: 'MareCraft Minecraft 服务器地图、历程记录与 Wiki。'
})
</script>

<style scoped>
.site-hero {
  --stage-height: max(260px, calc(100svh - var(--site-header-height)));
  --word-width: min(70vw, var(--stage-height) * 1.34);
  --word-center: 42%;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: var(--stage-height);
  background:
    radial-gradient(circle, var(--hero-surface) 0 3.6px, transparent 4px) 0 0 / 16px 9.24px,
    radial-gradient(circle, var(--hero-surface) 0 3.6px, transparent 4px) 8px 4.62px / 16px 9.24px,
    var(--hero-ground);
  color: var(--hero-ink);
}
.site-hero__field {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
}
.site-hero__word {
  position: absolute;
  left: 50%;
  top: var(--word-center);
  width: var(--word-width);
  filter: drop-shadow(0 0.04em #55382e) drop-shadow(0.025em 0.045em #4e3a3022);
  font-size: calc(var(--word-width) * 0.34);
  transform: translate(-50%, -50%);
}
.site-hero__word text {
  font: bold 108px Arial, 'Helvetica Neue', sans-serif;
  letter-spacing: 4px;
}
.site-hero__title {
  position: absolute;
  inset-inline: 0;
  top: calc(50% + max(min(90px, 24svh), var(--word-width) * 0.2));
  margin: 0;
  text-align: center;
  font-size: clamp(24px, min(4vw, 6svh), 64px);
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.025em;
  pointer-events: none;
  opacity: 0;
  transform: translateY(22px);
  transition:
    opacity 600ms ease-out,
    transform 720ms cubic-bezier(0.22, 1, 0.36, 1);
}
.site-hero__title--visible {
  opacity: 1;
  transform: translateY(0);
}
@media (prefers-reduced-motion: reduce), (scripting: none) {
  .site-hero__title {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
@media (max-aspect-ratio: 9/10) {
  .site-hero {
    --word-width: 88vw;
  }
  .site-hero__title {
    font-size: 6.8vw;
  }
}
</style>
