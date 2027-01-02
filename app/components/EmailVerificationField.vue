<template>
  <div class="email-verification-field">
    <label class="cms-field">
      <span class="cms-field__label">邮箱验证码</span>
      <div class="email-code-row">
        <t-input
          v-model.trim="code"
          :maxlength="6"
          autocomplete="one-time-code"
          :input-props="{ inputmode: 'numeric' }"
          :disabled="disabled || sending"
          aria-label="邮箱验证码"
          placeholder="6 位验证码"
        />
        <t-button
          variant="outline"
          :loading="sending"
          :disabled="disabled || sending || cooldown > 0 || !isValidEmail(email.trim())"
          @click="send"
        >
          {{ cooldown > 0 ? `${cooldown} 秒后重发` : '发送验证码' }}
        </t-button>
      </div>
      <span v-if="sent" class="cms-field__hint">{{ '验证码已发送，10 分钟内有效。' }}</span>
    </label>
    <t-alert v-if="error" theme="error" class="mt-3">{{ error }}</t-alert>
  </div>
</template>
<script setup lang="ts">
import { isValidEmail, EMAIL_CODE_COOLDOWN_SECONDS } from '#shared/auth'
const props = defineProps<{ email: string; purpose: 'register' | 'profile'; disabled?: boolean }>()
const emit = defineEmits<{ sending: [value: boolean] }>()
const code = defineModel<string>({ default: '' })
const sending = ref(false)
const error = ref('')
const sent = ref(false)
const remaining = ref(0)
const lastEmail = ref('')
const normalize = (email: string) => email.trim().toLowerCase()
const cooldown = computed(() => (normalize(props.email) === lastEmail.value ? remaining.value : 0))
let timer: ReturnType<typeof setInterval> | undefined
function startCooldown(seconds: number, email: string) {
  if (timer) clearInterval(timer)
  lastEmail.value = normalize(email)
  const until = Date.now() + seconds * 1000
  remaining.value = seconds
  timer = setInterval(() => {
    remaining.value = Math.max(0, Math.ceil((until - Date.now()) / 1000))
    if (!remaining.value) {
      clearInterval(timer)
      timer = undefined
    }
  }, 1000)
}
watch(
  () => normalize(props.email),
  () => {
    code.value = ''
    error.value = ''
    sent.value = false
  }
)
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
async function send() {
  if (sending.value || props.disabled || cooldown.value || !isValidEmail(props.email.trim())) return
  sending.value = true
  emit('sending', true)
  error.value = ''
  const email = props.email.trim()
  try {
    const result = await $fetch<{ retryAfter: number }>('/api/auth/email-code', {
      method: 'POST',
      body: { email, purpose: props.purpose }
    })
    startCooldown(result.retryAfter || EMAIL_CODE_COOLDOWN_SECONDS, email)
    sent.value = normalize(props.email) === normalize(email)
  } catch (cause) {
    error.value = apiErrorMessage(cause, '验证码发送失败，请重试。')
    const retry = (cause as { data?: { data?: { retryAfter?: number } } })?.data?.data?.retryAfter
    if (retry && retry > 0 && retry <= EMAIL_CODE_COOLDOWN_SECONDS) startCooldown(retry, email)
  } finally {
    sending.value = false
    emit('sending', false)
  }
}
</script>
<style scoped>
.email-code-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}
.email-code-row .t-button {
  min-width: 116px;
}
</style>
