<template>
  <div class="wiki-prose" @click="onClick" v-html="html" />
</template>
<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { renderWikiMarkdown } from '#shared/wiki-markdown'

const props = defineProps<{ source: string; preview?: boolean }>()
const html = computed(() => renderWikiMarkdown(props.source))
async function onClick(event: MouseEvent) {
  const target = event.target as Element
  const button = target.closest('.copy-sample')
  if (button) {
    const code = button.parentElement?.querySelector('code')?.textContent?.replace(/\n$/, '') || ''
    try {
      await navigator.clipboard.writeText(code)
      MessagePlugin.success('已复制')
    } catch {
      window.prompt('复制以下内容', code)
    }
    return
  }
  const link = target.closest('a')
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if (props.preview) {
    event.preventDefault()
    return
  }
  if (
    link.origin === location.origin &&
    link.pathname.startsWith('/wiki/') &&
    !link.getAttribute('href')?.startsWith('#')
  ) {
    event.preventDefault()
    await navigateTo(link.pathname + link.search + link.hash)
  }
}
</script>
