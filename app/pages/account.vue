<template>
  <div class="account-page">
    <AccountProfile v-if="user" :key="user.id" :user="user" />
    <t-card v-else title="我的账户" class="access-card">
      <t-empty title="尚未登录" description="登录后可管理资料和密码">
        <template #action>
          <t-button theme="primary" aria-haspopup="dialog" @click="open">登录账户</t-button>
        </template>
      </t-empty>
    </t-card>
  </div>
</template>

<script setup lang="ts">
const { user } = useAuth()
const { open } = useAuthDialog()
onMounted(() => {
  if (!user.value) open()
})
useSeoMeta({ title: '账户', robots: 'noindex, nofollow' })
</script>
