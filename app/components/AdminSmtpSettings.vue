<template>
  <section class="cms-panel admin-smtp-settings">
    <h3 class="cms-panel__title">SMTP 邮件服务</h3>
    <div class="cms-panel__body">
      <t-loading v-if="pending" />
      <t-alert v-if="loadError" theme="error" class="mb-5"
        >邮件配置加载失败。<t-button variant="text" @click="refresh()">重试</t-button></t-alert
      >
      <form v-else @submit.prevent="save">
        <p class="cms-field__hint mb-5">
          用于发送注册及邮箱变更验证码。通常使用 587 + STARTTLS 或 465 + TLS。更换服务器或登录信息时，请重新填写密码。
        </p>
        <SmtpConfigFields v-model="draft" :disabled="busy" :password-set="settings?.passwordSet" />
        <t-alert v-if="error" theme="error" class="mt-5">{{ error }}</t-alert>
        <div class="button-row mt-5">
          <t-button variant="outline" :loading="testing" :disabled="busy" @click="test">测试连接</t-button>
          <t-button theme="primary" type="submit" :loading="saving" :disabled="busy">保存邮件配置</t-button>
        </div>
      </form>
    </div>
  </section>
</template>
<script setup lang="ts">
import { MessagePlugin as toast } from 'tdesign-vue-next'

import { defaultSmtpConfig, type SmtpAdminSettings } from '#shared/mail'
const {
  data: settings,
  pending,
  error: loadError,
  refresh
} = await useFetch<SmtpAdminSettings>('/api/admin/smtp', { key: 'admin-smtp' })
const draft = ref(defaultSmtpConfig())
const baseline = ref('')
const revision = ref(0)
const saving = ref(false)
const testing = ref(false)
const busy = computed(() => saving.value || testing.value)
const error = ref('')
const dirty = computed(() => JSON.stringify(draft.value) !== baseline.value)
function fill(value: SmtpAdminSettings) {
  const { revision: version, configured, passwordSet, ...config } = value
  draft.value = { ...config, password: '' }
  revision.value = version
  baseline.value = JSON.stringify(draft.value)
}
watch(
  settings,
  value => {
    if (value && (!baseline.value || !dirty.value)) fill(value)
  },
  { immediate: true }
)
async function save() {
  if (busy.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await $fetch<SmtpAdminSettings>('/api/admin/smtp', {
      method: 'PUT',
      body: { ...draft.value, revision: revision.value }
    })
    settings.value = result
    fill(result)
    toast.success('SMTP 配置已保存')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    saving.value = false
  }
}
async function test() {
  if (busy.value) return
  testing.value = true
  error.value = ''
  try {
    await $fetch('/api/admin/smtp/test', { method: 'POST', body: draft.value })
    toast.success('SMTP 连接成功')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    testing.value = false
  }
}
onBeforeRouteLeave(() => {
  if (dirty.value) return confirmAction('离开设置', '尚未保存的邮件配置将丢失。', '离开')
})
</script>
