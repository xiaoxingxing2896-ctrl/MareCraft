<template>
  <div class="account-page">
    <t-card class="access-card">
      <template #title>
        <h1>初始化 MareCraft</h1>
      </template>
      <t-alert theme="info" class="mb-5">
        创建首位管理员后，本站将开放访问。交通图、邮箱验证和第三方登录均可在后台配置。
      </t-alert>
      <AccountAccess setup />
    </t-card>
  </div>
</template>

<script setup lang="ts">
useSeoMeta({ title: '初始化站点', robots: 'noindex, nofollow' })
</script>

<style scoped>
h1 {
  margin: 0;
  font: var(--td-font-title-large);
}
</style>
