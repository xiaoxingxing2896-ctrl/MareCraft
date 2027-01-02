<template>
  <div class="cms-editor">
    <WikiEditor v-if="publication" :initial="publication" />
    <t-alert v-else-if="error" theme="error"
      >Wiki 加载失败。<t-button variant="text" @click="refresh()">重新加载</t-button></t-alert
    >
  </div>
</template>

<script setup lang="ts">
import type { WikiPublication } from '#shared/wiki'
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: 'Wiki 管理' })
const { data: publication, error, refresh } = await useFetch<WikiPublication>('/api/wiki', { key: 'admin-wiki' })
</script>
