<template>
  <div class="cms-editor">
    <PageHeader title="站点概览" />
    <t-alert v-if="error" theme="error">加载失败 <t-button variant="text" @click="refresh()">重试</t-button></t-alert>
    <div v-else class="cms-stats">
      <NuxtLink v-for="item in items" :key="item.title" class="cms-stat" :to="item.to">
        <div class="stat-name">{{ item.title }} <t-icon name="arrow-right" /></div>
        <strong>{{ item.value }}</strong>
        <span>{{ item.text }}</span>
      </NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '站点概览' })
const { state } = useAuth()
const { data, error, refresh } = await useFetch('/api/admin/overview', { key: 'admin-overview' })
const items = computed(() => [
  {
    title: '用户管理',
    to: '/admin/users',
    value: (data.value?.stats.total ?? 0) + ' 位用户',
    text: (data.value?.stats.admins ?? 0) + ' 位管理员 · ' + (data.value?.stats.disabled ?? 0) + ' 位已禁用'
  },
  {
    title: '交通线路',
    to: '/admin/transit',
    value: (data.value?.lines ?? 0) + ' 条线路',
    text:
      (data.value?.nodes ?? 0) +
      ' 个站点及岔路口 · ' +
      (data.value?.updatedAt ? formatDateTime(data.value.updatedAt) : '原始线路图')
  },
  {
    title: '邮件服务',
    to: '/admin/smtp',
    value: state.value?.emailVerification ? '已配置' : '未配置',
    text: '注册和更换邮箱时验证地址'
  },
  {
    title: '第三方登录',
    to: '/admin/oauth',
    value: Object.values(state.value?.providers ?? {}).filter(Boolean).length + ' 项已启用',
    text: '管理 Google 和 VK 登录'
  }
])
</script>

<style scoped>
.cms-stat strong {
  margin-block: 6px;
  font-size: clamp(22px, 2vw, 28px);
}
@media (max-width: 1199px) {
  .cms-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .cms-stats {
    grid-template-columns: 1fr;
  }
}
.cms-stat:hover {
  border-color: var(--td-brand-color);
}
.stat-name {
  display: flex;
  justify-content: space-between;
  color: var(--td-brand-color);
  font-weight: 600;
}
</style>
