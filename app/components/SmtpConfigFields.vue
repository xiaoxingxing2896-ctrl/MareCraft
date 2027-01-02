<template>
  <div class="smtp-config-fields">
    <label class="cms-field"
      ><span class="cms-field__label">SMTP 服务器</span
      ><t-input v-model.trim="model.host" :disabled="disabled" placeholder="smtp.example.com" aria-label="SMTP 服务器"
    /></label>
    <div class="smtp-config-fields__row">
      <label class="cms-field"
        ><span class="cms-field__label">端口</span
        ><t-input-number v-model="model.port" :min="1" :max="65535" :disabled="disabled" aria-label="SMTP 端口"
      /></label>
      <label class="cms-field"
        ><span class="cms-field__label">加密方式</span
        ><t-select v-model="model.security" :options="securityOptions" :disabled="disabled" aria-label="SMTP 加密方式"
      /></label>
    </div>
    <label class="cms-field"
      ><span class="cms-field__label">SMTP 用户名</span
      ><t-input
        v-model.trim="model.username"
        :disabled="disabled"
        autocomplete="off"
        placeholder="无需认证时留空"
        aria-label="SMTP 用户名"
    /></label>
    <label class="cms-field"
      ><span class="cms-field__label">SMTP 密码 / 授权码</span
      ><t-input
        v-model="model.password"
        :disabled="disabled"
        type="password"
        autocomplete="new-password"
        :placeholder="passwordSet ? '已保存，留空保留原值' : ''"
        aria-label="SMTP 密码 / 授权码"
    /></label>
    <label class="cms-field"
      ><span class="cms-field__label">发件邮箱</span
      ><t-input
        v-model.trim="model.fromEmail"
        :disabled="disabled"
        autocomplete="off"
        :input-props="{ inputmode: 'email' }"
        aria-label="发件邮箱"
    /></label>
    <label class="cms-field"
      ><span class="cms-field__label">发件人名称</span
      ><t-input v-model.trim="model.fromName" :disabled="disabled" aria-label="发件人名称"
    /></label>
  </div>
</template>
<script setup lang="ts">
import type { SmtpConfig } from '#shared/mail'
defineProps<{ disabled?: boolean; passwordSet?: boolean }>()
const model = defineModel<SmtpConfig>({ required: true })
const securityOptions = computed(() => [
  { label: 'STARTTLS', value: 'starttls' },
  { label: 'TLS', value: 'tls' },
  { label: '无加密', value: 'none' }
])
</script>
<style scoped>
.smtp-config-fields {
  display: grid;
  gap: 16px;
}
.smtp-config-fields__row {
  display: grid;
  grid-template-columns: minmax(0, 0.6fr) minmax(0, 1fr);
  gap: 16px;
}
.smtp-config-fields__row :deep(.t-input-number) {
  width: 100%;
}
@media (max-width: 479px) {
  .smtp-config-fields__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
