<template>
  <div class="cms-editor">
    <PageHeader title="第三方登录" />
    <AdminOAuthSettings />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '第三方登录' })
</script>
