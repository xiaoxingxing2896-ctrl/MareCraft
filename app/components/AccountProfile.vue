<template>
  <section class="profile">
    <PageHeader title="我的账户">
      <template #actions>
        <NuxtLink v-if="isAdmin" v-slot="{ href, navigate }" to="/admin" custom>
          <t-button theme="primary" variant="text" :href="href" @click="navigate">管理后台</t-button>
        </NuxtLink>
        <t-button variant="outline" @click="logout">退出登录</t-button>
      </template>
    </PageHeader>
    <t-alert v-if="!isAdmin && route.query.admin === '1'" theme="warning" class="mb-5">
      当前账户没有管理权限，请切换至管理员账户。
    </t-alert>
    <t-card class="profile-header">
      <div class="profile-head">
        <t-avatar :image="user.avatar || undefined" size="72px">{{ user.username[0]?.toUpperCase() }}</t-avatar>
        <div class="identity">
          <div class="button-row">
            <strong>{{ user.username }}</strong>
            <t-tag variant="light" theme="primary">{{ isAdmin ? '管理员' : '普通用户' }}</t-tag>
          </div>
          <span class="cms-list__meta">#{{ user.id }} · 注册于 {{ formatDateTime(user.createdAt) }}</span>
        </div>
        <div class="button-row">
          <input
            ref="upload"
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            @change="uploadAvatar"
          />
          <t-button variant="outline" :loading="uploading" @click="upload?.click()">更换头像</t-button>
          <t-button v-if="user.avatar" variant="text" :disabled="uploading" @click="avatar()">移除</t-button>
        </div>
      </div>
    </t-card>
    <div class="profile-grid">
      <t-card title="个人资料">
        <form class="account-form" @submit.prevent="save">
          <label class="cms-field"
            >用户名
            <t-input v-model="name" :maxlength="20" autocomplete="username" />
          </label>
          <label class="cms-field">
            <span class="button-row"
              >邮箱
              <t-tag
                v-if="email && !changed"
                size="small"
                variant="light"
                :theme="user.emailVerified ? 'success' : 'default'"
              >
                {{ user.emailVerified ? '已验证' : '未验证' }}
              </t-tag>
            </span>
            <t-input v-model="email" :maxlength="254" autocomplete="email" />
          </label>
          <EmailVerificationField
            v-if="state?.emailVerification && (changed || !user.emailVerified)"
            v-model="code"
            :email="email"
            purpose="profile"
          />
          <span v-if="changed" class="cms-field__hint">更换邮箱后，其他设备将退出登录。</span>
          <t-alert v-if="error" theme="error">{{ error }}</t-alert>
          <div><t-button theme="primary" type="submit" :loading="saving">保存资料</t-button></div>
        </form>
      </t-card>
      <t-card :title="user.hasPassword ? '更改密码' : '设置密码'">
        <AccountPassword />
      </t-card>
    </div>
  </section>
</template>

<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { MAX_AVATAR_BYTES, type AuthUser } from '#shared/auth'

const props = defineProps<{ user: AuthUser }>()
const { state, isAdmin, setUser, signOut } = useAuth()
const route = useRoute()
const name = ref(props.user.username)
const email = ref(props.user.email)
const code = ref('')
const changed = computed(() => props.user.email.toLowerCase() !== email.value.trim().toLowerCase())
const error = ref('')
const saving = ref(false)
const uploading = ref(false)
const upload = useTemplateRef('upload')

async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const { user } = await $fetch('/api/auth/profile', {
      method: 'PUT',
      body: { username: name.value, email: email.value, verificationCode: code.value }
    })
    setUser(user)
    name.value = user.username
    email.value = user.email
    code.value = ''
    MessagePlugin.success('个人资料已保存')
  } catch (cause) {
    error.value = apiErrorMessage(cause)
  } finally {
    saving.value = false
  }
}
function uploadAvatar() {
  const input = upload.value!
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > MAX_AVATAR_BYTES) return MessagePlugin.error('头像不能超过 5 MB')
  const body = new FormData()
  body.append('file', file)
  void avatar(body)
}
async function avatar(body?: FormData) {
  if (uploading.value) return
  uploading.value = true
  try {
    const result = await $fetch('/api/auth/avatar', { method: body ? 'POST' : 'DELETE', body })
    setUser(result.user)
    MessagePlugin.success(body ? '头像已更新' : '头像已移除')
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  } finally {
    uploading.value = false
  }
}
async function logout() {
  try {
    await signOut()
  } catch (cause) {
    MessagePlugin.error(apiErrorMessage(cause))
  }
}
</script>

<style scoped>
.profile {
  max-width: 900px;
  margin: 0 auto;
}
.profile-header {
  margin-bottom: 20px;
}
.profile-head {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}
.identity {
  display: grid;
  gap: 8px;
  flex: 1 1 200px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.identity strong {
  font-size: 19px;
}
.profile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

@media (max-width: 740px) {
  .profile-grid {
    grid-template-columns: 1fr;
  }
}
</style>
