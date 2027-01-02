<template>
  <div class="cms-editor">
    <PageHeader title="更改登录密码" />
    <section class="cms-panel admin-credentials-panel"><AccountPassword /></section>
  </div>
</template>
<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '更改登录密码' })
</script>

<style scoped>
.admin-credentials-panel {
  max-width: 640px;
}
</style>
