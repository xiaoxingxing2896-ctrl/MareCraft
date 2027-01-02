<template>
  <div class="cms-editor">
    <TransitEditor v-if="publication" :initial="publication" />
    <t-alert v-else-if="error" theme="error">
      线路图加载失败。<t-button variant="text" @click="refresh()">重新加载</t-button>
    </t-alert>
  </div>
</template>

<script setup lang="ts">
import type { TransitPublication } from '#shared/transit'
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '交通线路管理' })
const {
  data: publication,
  error,
  refresh
} = await useFetch<TransitPublication>('/api/transit', { key: 'admin-transit' })
</script>
