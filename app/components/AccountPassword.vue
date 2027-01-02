<template>
  <form class="account-form" @submit.prevent="submit">
    <label v-if="user?.hasPassword" class="cms-field"
      >当前密码
      <t-input v-model="form.currentPassword" type="password" autocomplete="current-password" />
    </label>
    <label class="cms-field"
      >新密码
      <t-input v-model="form.newPassword" type="password" autocomplete="new-password" placeholder="8–128 位字符" />
    </label>
    <label class="cms-field"
      >确认新密码
      <t-input v-model="form.confirmPassword" type="password" autocomplete="new-password" />
    </label>
    <span class="cms-field__hint">修改后，其他设备将退出登录。</span>
    <t-alert v-if="error" theme="error">{{ error }}</t-alert>
    <div><t-button theme="primary" type="submit" :loading="busy">保存密码</t-button></div>
  </form>
</template>

<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'

const { user, refresh } = useAuth()
const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/password', { method: 'PUT', body: form })
    form.currentPassword = form.newPassword = form.confirmPassword = ''
    await refresh()
    MessagePlugin.success('密码已更新')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>
