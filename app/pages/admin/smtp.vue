<template>
  <div class="cms-editor">
    <PageHeader title="SMTP 邮件服务" />
    <AdminSmtpSettings />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: 'SMTP 邮件服务' })
</script>
