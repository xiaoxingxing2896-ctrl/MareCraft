<template>
  <div class="admin-oauth-settings">
    <t-loading v-if="pending" />
    <t-alert v-if="loadError" theme="error" class="mb-5"
      >第三方登录配置加载失败。<t-button variant="text" @click="refresh()">重试</t-button></t-alert
    >
    <form v-else @submit.prevent="save">
      <section class="cms-panel">
        <h3 class="cms-panel__title">站点地址</h3>
        <div class="cms-panel__body">
          <p class="cms-field__hint mb-4">
            用于生成第三方平台要求的回调地址。填写对外可访问的完整地址（例如
            https://example.com），留空则使用当前访问域名。
          </p>
          <label class="cms-field">
            <span class="cms-field__label">公开站点地址</span>
            <t-input v-model="draft.baseUrl" placeholder="https://example.com" autocomplete="off" />
          </label>
        </div>
      </section>
      <section v-for="provider in providerList" :key="provider.id" class="cms-panel">
        <h3 class="cms-panel__title">{{ provider.label }} 登录</h3>
        <div class="cms-panel__body">
          <div class="cms-switch-field mb-4">
            <t-switch v-model="draft.providers[provider.id].enabled" :aria-label="`启用 ${provider.label} 登录`" />
            <span>在登录页显示 {{ provider.label }} 登录</span>
          </div>
          <div class="config-grid">
            <label class="cms-field">
              <span class="cms-field__label">Client ID</span>
              <t-input v-model="draft.providers[provider.id].clientId" autocomplete="off" />
            </label>
            <label class="cms-field">
              <span class="cms-field__label">Client Secret</span>
              <t-input
                v-model="draft.providers[provider.id].clientSecret"
                type="password"
                autocomplete="new-password"
                :placeholder="secretSet(provider.id) ? '已保存，留空表示保持不变' : '填写 Client Secret'"
              />
            </label>
          </div>
          <p class="cms-field__hint mt-4">回调地址（填入 {{ provider.label }} 控制台）：</p>
          <code class="callback-url">{{ callbackUrl(provider.id) }}</code>
          <t-alert :theme="ready(provider.id) ? 'success' : 'warning'" class="mt-4">
            {{
              ready(provider.id)
                ? `${provider.label} 登录已就绪，用户可在登录页中使用。`
                : `启用前请填写 Client ID 与 Client Secret。`
            }}
          </t-alert>
          <p class="text-caption mt-3">{{ provider.hint }}</p>
        </div>
      </section>
      <t-alert v-if="error" theme="error" class="mb-4">{{ error }}</t-alert>
      <div class="cms-panel__actions">
        <t-button type="submit" theme="primary" :loading="saving">保存第三方登录设置</t-button>
      </div>
      <p v-if="dirty" class="text-caption mt-3">有尚未保存的修改。</p>
    </form>
  </div>
</template>
<script setup lang="ts">
import { MessagePlugin as toast } from 'tdesign-vue-next'

import {
  emptyOAuthProvider,
  oauthProviderLabels,
  oauthProviderIds,
  type OAuthAdminSettings,
  type OAuthProviderId,
  type OAuthSettingsInput
} from '#shared/oauth'
const {
  data: settings,
  pending,
  error: loadError,
  refresh
} = await useFetch<OAuthAdminSettings>('/api/admin/oauth', { key: 'admin-oauth' })
const providerList = oauthProviderIds.map(id => ({
  id,
  label: oauthProviderLabels[id],
  hint:
    id === 'google'
      ? '在 Google Cloud Console → API 和服务 → 凭据中创建 OAuth 客户端 ID（Web 应用），并把上面的回调地址加入「已获授权的重定向 URI」。'
      : '在 VK ID 管理后台创建应用，填入上面的回调地址，并申请 vkid_personal 与 email 权限。'
}))
const draft = ref<OAuthSettingsInput>({
  revision: 0,
  baseUrl: '',
  providers: { google: emptyOAuthProvider('google'), vk: emptyOAuthProvider('vk') }
})
const baseline = ref('')
const saving = ref(false)
const error = ref('')
const dirty = computed(() => JSON.stringify(draft.value) !== baseline.value)
function fill(value: OAuthAdminSettings) {
  draft.value = {
    revision: value.revision,
    baseUrl: value.baseUrl,
    providers: Object.fromEntries(
      value.providers.map(provider => [
        provider.id,
        { enabled: provider.enabled, clientId: provider.clientId, clientSecret: '' }
      ])
    ) as OAuthSettingsInput['providers']
  }
  baseline.value = JSON.stringify(draft.value)
}
const secretSet = (id: OAuthProviderId) =>
  !!settings.value?.providers.find(provider => provider.id === id)?.clientSecretSet
function ready(id: OAuthProviderId) {
  const cached = settings.value?.providers.find(provider => provider.id === id)
  const item = draft.value.providers[id]
  return item.enabled && !!item.clientId.trim() && (!!item.clientSecret?.trim() || !!cached?.clientSecretSet)
}
const siteOrigin = useRequestURL().origin
function callbackUrl(id: OAuthProviderId) {
  const origin = draft.value.baseUrl.trim().replace(/\/+$/, '') || siteOrigin
  return `${origin}/api/auth/oauth/${id}/callback`
}
watch(
  settings,
  value => {
    if (value && (!baseline.value || !dirty.value)) fill(value)
  },
  { immediate: true }
)
async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await $fetch<OAuthAdminSettings>('/api/admin/oauth', {
      method: 'PUT',
      body: draft.value
    })
    settings.value = result
    fill(result)
    toast.success('第三方登录设置已保存')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    saving.value = false
  }
}
onBeforeRouteLeave(() => {
  if (dirty.value) return confirmAction('离开设置', '尚未保存的第三方登录配置将丢失。', '离开')
})
</script>
