<template>
  <form ref="form" class="account-form" @submit.prevent="submit">
    <t-alert v-if="!setup && admin" theme="info">请使用管理员账户登录后台。</t-alert>
    <template v-if="creating">
      <label class="cms-field"
        >用户名
        <t-input
          v-model="username"
          placeholder="3–20 位字母、数字、下划线或短横线"
          autocomplete="username"
          :maxlength="20"
        />
      </label>
      <label class="cms-field"
        >邮箱
        <t-input v-model="email" autocomplete="email" :maxlength="254" placeholder="name@example.com" />
      </label>
      <EmailVerificationField
        v-if="register && state?.emailVerification"
        v-model="code"
        :email="email"
        purpose="register"
        @sending="sending = $event"
      />
    </template>
    <label v-else class="cms-field"
      >用户名或邮箱
      <t-input v-model="username" autocomplete="username" placeholder="请输入用户名或邮箱" :maxlength="254" />
    </label>
    <label class="cms-field"
      >密码
      <t-input
        v-model="password"
        type="password"
        :autocomplete="creating ? 'new-password' : 'current-password'"
        :placeholder="creating ? '8–128 位字符' : '请输入密码'"
      />
    </label>
    <label v-if="creating" class="cms-field"
      >确认密码
      <t-input v-model="confirm" type="password" autocomplete="new-password" placeholder="请再次输入密码" />
    </label>
    <t-alert v-if="error" theme="error">{{ error }}</t-alert>
    <t-button block theme="primary" type="submit" size="large" :loading="busy" :disabled="sending">
      {{ setup ? '创建管理员并进入后台' : register ? '注册并登录' : '登录' }}
    </t-button>
    <template v-if="!setup">
      <div v-if="!register && providers.length" class="button-row">
        <t-button
          v-for="id in providers"
          :key="id"
          variant="outline"
          class="oauth-link"
          :href="'/api/auth/oauth/' + id + '/start'"
        >
          使用 {{ oauthProviderLabels[id] }} 登录
        </t-button>
      </div>
      <t-button theme="primary" variant="text" :disabled="busy || sending" @click="toggle">
        {{ register ? '已有账户，去登录' : '还没有账户？立即注册' }}
      </t-button>
    </template>
  </form>
</template>

<script setup lang="ts">
import { isValidEmail, isValidUsername, isValidPassword, type AuthUser } from '#shared/auth'
import { oauthProviderIds, oauthProviderLabels } from '#shared/oauth'

const form = useTemplateRef('form')
const sending = ref(false)
const { close } = useAuthDialog()
const emit = defineEmits<{ busy: [value: boolean] }>()
function focus() {
  form.value?.querySelector('input')?.focus()
}
defineExpose({ focus })

const props = defineProps<{ setup?: boolean }>()
const { state, setUser } = useAuth()
const route = useRoute()
const admin = computed(() => route.query.admin === '1')
const providers = computed(() => oauthProviderIds.filter(id => state.value?.providers[id]))
const register = defineModel<boolean>('register', { default: false })
const creating = computed(() => register.value || props.setup)
const username = ref('')
const email = ref('')
const code = ref('')
const password = ref('')
const confirm = ref('')
const busy = ref(false)
watch([busy, sending], () => emit('busy', busy.value || sending.value))
const oauthError = route.query.oauth_error
const error = ref(
  oauthError === 'email'
    ? '第三方邮箱未验证或已被使用。已有账户请用原方式登录。'
    : oauthError === 'disabled'
      ? '账户已被禁用'
      : oauthError
        ? '第三方登录未完成，请重试'
        : ''
)

function toggle() {
  register.value = !register.value
  nextTick(focus)
  error.value = password.value = confirm.value = code.value = ''
  if (register.value && username.value.includes('@')) {
    email.value = username.value
    username.value = ''
  }
}

async function submit() {
  if (busy.value || sending.value) return
  error.value = ''
  if (creating.value) {
    if (!isValidUsername(username.value.trim())) error.value = '用户名需为 3–20 位字母、数字、下划线或短横线'
    else if (!isValidEmail(email.value.trim())) error.value = '请填写有效的邮箱'
    else if (!isValidPassword(password.value)) error.value = '密码长度需为 8–128 位'
    else if (password.value !== confirm.value) error.value = '两次输入的密码不一致'
  } else if (!username.value.trim() || !password.value) error.value = '请填写用户名或邮箱和密码'
  if (error.value) return
  busy.value = true
  try {
    const url = props.setup ? '/api/setup' : register.value ? '/api/auth/register' : '/api/auth/login'
    const body = creating.value
      ? { username: username.value, email: email.value, password: password.value, verificationCode: code.value }
      : { identifier: username.value, password: password.value }
    const { user } = await $fetch<{ user: AuthUser }>(url, { method: 'POST', body })
    if (props.setup && state.value) state.value.initialized = true
    setUser(user)
    if (!props.setup) close()
    if (props.setup || (admin.value && user.role === 'admin')) await navigateTo('/admin')
    else if (oauthError) await navigateTo('/account', { replace: true })
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.oauth-link {
  flex: 1;
}
</style>
