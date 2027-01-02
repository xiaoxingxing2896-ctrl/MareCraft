<template>
  <div class="cms-editor admin-users">
    <PageHeader title="用户管理">
      <template #actions>
        <NuxtLink v-slot="{ href, navigate }" to="/admin/credentials" custom>
          <t-button variant="text" :href="href" @click="navigate">更改我的密码</t-button>
        </NuxtLink>
        <t-button variant="outline" :loading="pending" @click="refresh()">
          <template #icon><t-icon name="refresh" /></template>刷新
        </t-button>
        <t-button theme="primary" @click="editUser()">
          <template #icon><t-icon name="add" /></template>新增用户
        </t-button>
      </template>
    </PageHeader>
    <div class="cms-stats">
      <div class="cms-stat">
        <span>用户总数</span><strong>{{ data?.stats.total || 0 }}</strong>
      </div>
      <div class="cms-stat">
        <span>启用的管理员</span><strong>{{ data?.stats.admins || 0 }}</strong>
      </div>
      <div class="cms-stat">
        <span>已禁用用户</span><strong>{{ data?.stats.disabled || 0 }}</strong>
      </div>
    </div>
    <div class="admin-users__filters">
      <t-input v-model="search" clearable placeholder="搜索用户名、邮箱或用户编号" aria-label="搜索用户">
        <template #prefix><t-icon name="search" /></template>
      </t-input>
      <t-select v-model="roleFilter" :options="roleFilters" aria-label="筛选用户角色" />
      <t-select v-model="statusFilter" :options="statusFilters" aria-label="筛选账户状态" />
    </div>
    <t-alert v-if="loadError" theme="error" class="mb-5">
      {{ apiErrorMessage(loadError, '用户列表加载失败') }}
      <t-button variant="text" @click="refresh()">重新加载</t-button>
    </t-alert>
    <div v-if="pending && !data" class="loading-bar" />
    <section v-if="data" class="cms-panel">
      <h2 class="cms-panel__title">账户列表</h2>
      <div class="cms-list">
        <article v-for="account in data.items" :key="account.id" class="cms-list__row admin-users__row">
          <div class="admin-users__identity">
            <t-avatar :image="account.avatar || undefined" size="44px">{{
              account.username.slice(0, 1).toUpperCase()
            }}</t-avatar>
            <div class="cms-list__summary">
              <div class="admin-users__name">
                <strong>{{ account.username }}</strong>
                <t-tag v-if="account.id === currentId" size="small" variant="light">当前账户</t-tag>
                <t-tag :theme="account.role === 'admin' ? 'primary' : 'default'" size="small" variant="light">
                  {{ account.role === 'admin' ? '管理员' : '普通用户' }}
                </t-tag>
                <t-tag :theme="account.disabled ? 'danger' : 'success'" size="small" variant="light">
                  {{ account.disabled ? '已禁用' : '已启用' }}
                </t-tag>
              </div>
              <span class="cms-list__meta"
                >{{ account.email || '未设置邮箱'
                }}{{ account.email ? (account.emailVerified ? ' · 邮箱已验证' : ' · 邮箱未验证') : '' }}</span
              >
              <span class="cms-list__meta"
                >#{{ account.id }} · 注册 {{ date(account.createdAt) }} · 最近登录 {{ date(account.lastLoginAt) }}</span
              >
            </div>
          </div>
          <div class="cms-list__actions">
            <t-button
              variant="text"
              shape="square"
              size="small"
              title="编辑用户"
              aria-label="编辑用户"
              @click="editUser(account)"
            >
              <template #icon><t-icon name="edit-1" /></template>
            </t-button>
            <t-button
              variant="text"
              shape="square"
              size="small"
              title="重置密码"
              aria-label="重置密码"
              :disabled="account.id === currentId"
              @click="resetPassword(account)"
            >
              <template #icon><t-icon name="key" /></template>
            </t-button>
          </div>
        </article>
      </div>
      <t-empty
        v-if="!data.items.length"
        :description="search || roleFilter !== 'all' || statusFilter !== 'all' ? '没有符合筛选条件的用户' : '暂无用户'"
      />
      <div class="admin-users__pagination">
        <span class="cms-list__meta">共 {{ data.total }} 位用户</span>
        <t-pagination
          v-model:current="page"
          :total="data.total"
          :page-size="pageSize"
          :show-page-size="false"
          :show-jumper="false"
          :max-page-btn="5"
        />
      </div>
    </section>
    <ClientOnly>
      <t-dialog
        v-model:visible="editorOpen"
        :header="selected ? '编辑用户' : '新增用户'"
        width="min(640px, 94vw)"
        :close-on-overlay-click="!saving"
        :close-on-esc-keydown="!saving"
        :close-btn="!saving"
        placement="center"
        dialog-class-name="user-manager-dialog"
      >
        <form id="admin-user-form" @submit.prevent="saveUser">
          <label class="cms-field mb-5">
            <span class="cms-field__label">用户名</span>
            <t-input
              v-model="draft.username"
              aria-label="用户名"
              maxlength="20"
              autocomplete="off"
              :disabled="saving"
            />
            <span class="cms-field__hint">3–20 位字母、数字、下划线或短横线。</span>
          </label>
          <label class="cms-field mb-5">
            <span class="cms-field__label">邮箱</span>
            <t-input
              v-model="draft.email"
              aria-label="邮箱"
              maxlength="254"
              autocomplete="off"
              :disabled="saving"
              placeholder="可选"
            />
          </label>
          <div class="admin-users__editor-grid">
            <label class="cms-field">
              <span class="cms-field__label">用户角色</span>
              <t-select
                v-model="draft.role"
                :options="roles"
                aria-label="用户角色"
                :disabled="saving || selected?.id === currentId"
              />
            </label>
            <div class="cms-field">
              <span class="cms-field__label">账户状态</span>
              <t-switch
                :value="!draft.disabled"
                role="switch"
                aria-label="启用账户"
                :aria-checked="!draft.disabled"
                :aria-disabled="saving || selected?.id === currentId"
                :tabindex="saving || selected?.id === currentId ? -1 : 0"
                :disabled="saving || selected?.id === currentId"
                @change="setEnabled"
                @keydown.space.prevent="toggleEnabled"
                @keydown.enter.prevent="toggleEnabled"
              />
              <span class="cms-field__hint">{{
                draft.disabled ? '禁用后无法登录，已登录的设备也会退出。' : '账户可以正常登录。'
              }}</span>
            </div>
          </div>
          <t-checkbox v-model="draft.emailVerified" class="mt-5" :disabled="saving || !draft.email.trim()"
            >邮箱已验证</t-checkbox
          >
          <p class="cms-field__hint mt-2">仅在已确认该邮箱属于此用户时勾选。更改邮箱后需重新确认。</p>
          <template v-if="!selected">
            <label class="cms-field mt-5">
              <span class="cms-field__label">初始密码</span>
              <t-input
                v-model="password"
                type="password"
                aria-label="初始密码"
                autocomplete="new-password"
                :disabled="saving"
              />
              <span class="cms-field__hint">8–128 位字符。</span>
            </label>
            <label class="cms-field mt-5">
              <span class="cms-field__label">确认密码</span>
              <t-input
                v-model="confirmPassword"
                type="password"
                aria-label="确认密码"
                autocomplete="new-password"
                :disabled="saving"
              />
            </label>
          </template>
          <t-alert v-if="formError" theme="error" class="mt-5">{{ formError }}</t-alert>
        </form>
        <template #footer>
          <AdminDialogFooter>
            <template #leading
              ><span v-if="selected" class="cms-list__meta">用户 #{{ selected.id }}</span></template
            >
            <t-button variant="outline" :disabled="saving" @click="editorOpen = false">取消</t-button>
            <t-button theme="primary" type="submit" form="admin-user-form" :loading="saving">保存用户</t-button>
          </AdminDialogFooter>
        </template>
      </t-dialog>
      <t-dialog
        v-model:visible="passwordOpen"
        header="重置密码"
        width="min(520px, 94vw)"
        :close-on-overlay-click="!saving"
        :close-on-esc-keydown="!saving"
        :close-btn="!saving"
        placement="center"
        dialog-class-name="user-manager-dialog"
      >
        <form id="admin-user-password-form" @submit.prevent="savePassword">
          <p class="mb-5">为 {{ passwordUser?.username }} 设置新密码。保存后，该用户的全部登录设备将退出。</p>
          <label class="cms-field mb-5">
            <span class="cms-field__label">新密码</span>
            <t-input
              v-model="password"
              type="password"
              aria-label="新密码"
              autocomplete="new-password"
              :disabled="saving"
            />
            <span class="cms-field__hint">8–128 位字符。</span>
          </label>
          <label class="cms-field">
            <span class="cms-field__label">确认新密码</span>
            <t-input
              v-model="confirmPassword"
              type="password"
              aria-label="确认新密码"
              autocomplete="new-password"
              :disabled="saving"
            />
          </label>
          <t-alert v-if="formError" theme="error" class="mt-5">{{ formError }}</t-alert>
        </form>
        <template #footer>
          <AdminDialogFooter>
            <t-button variant="outline" :disabled="saving" @click="passwordOpen = false">取消</t-button>
            <t-button theme="primary" type="submit" form="admin-user-password-form" :loading="saving"
              >保存新密码</t-button
            >
          </AdminDialogFooter>
        </template>
      </t-dialog>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { isValidEmail, isValidPassword, isValidUsername } from '#shared/auth'
import type { AdminUser, AdminUserDraft, AdminUserList } from '#shared/admin-users'
import { MessagePlugin as toast } from 'tdesign-vue-next'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '用户管理', robots: 'noindex, nofollow' })
const { user, refresh: refreshAuth } = useAuth()
const currentId = computed(() => user.value?.id)
const page = ref(1)
const pageSize = 20
const search = ref('')
const searchQuery = ref('')
const roleFilter = ref('all')
const statusFilter = ref('all')
const roles = [
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' }
]
const roleFilters = [{ value: 'all', label: '全部角色' }, ...roles]
const statusFilters = [
  { value: 'all', label: '全部状态' },
  { value: 'enabled', label: '已启用' },
  { value: 'disabled', label: '已禁用' }
]
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, value => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    searchQuery.value = value
  }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
watch([roleFilter, statusFilter], () => {
  page.value = 1
})
const {
  data,
  pending,
  error: loadError,
  refresh
} = await useFetch<AdminUserList>('/api/admin/users', {
  key: 'admin-users',
  query: { search: searchQuery, role: roleFilter, status: statusFilter, page, pageSize }
})
const editorOpen = ref(false)
const passwordOpen = ref(false)
const saving = ref(false)
const selected = ref<AdminUser | null>(null)
const passwordUser = ref<AdminUser | null>(null)
const draft = ref<AdminUserDraft>({ username: '', email: '', role: 'user', disabled: false, emailVerified: false })
const originalEmail = ref('')
const password = ref('')
const confirmPassword = ref('')
const formError = ref('')
const date = (value: string | null) => (value ? formatDateTime(value) : '尚未登录')
watch(
  () => draft.value.email,
  value => {
    if (value.trim().toLowerCase() !== originalEmail.value.toLowerCase()) draft.value.emailVerified = false
  }
)
watch([editorOpen, passwordOpen], ([editing, resetting]) => {
  if (!editing && !resetting) {
    password.value = ''
    confirmPassword.value = ''
    formError.value = ''
  }
})
function editUser(account?: AdminUser) {
  selected.value = account ? { ...account } : null
  originalEmail.value = account?.email || ''
  draft.value = account
    ? {
        username: account.username,
        email: account.email,
        role: account.role,
        disabled: account.disabled,
        emailVerified: account.emailVerified
      }
    : { username: '', email: '', role: 'user', disabled: false, emailVerified: false }
  password.value = ''
  confirmPassword.value = ''
  formError.value = ''
  editorOpen.value = true
}
function resetPassword(account: AdminUser) {
  passwordUser.value = { ...account }
  password.value = ''
  confirmPassword.value = ''
  formError.value = ''
  passwordOpen.value = true
}
function setEnabled(value: boolean | string | number) {
  draft.value.disabled = !value
}
function toggleEnabled() {
  if (!saving.value && selected.value?.id !== currentId.value) draft.value.disabled = !draft.value.disabled
}
function validatePassword() {
  if (!isValidPassword(password.value)) return '密码长度需为 8-128 位'
  if (password.value !== confirmPassword.value) return '两次输入的密码不一致'
  return ''
}
async function saveUser() {
  if (saving.value) return
  formError.value = !isValidUsername(draft.value.username.trim())
    ? '用户名需为 3-20 位字母、数字、下划线或连字符'
    : draft.value.email.trim() && !isValidEmail(draft.value.email.trim())
      ? '请填写有效的邮箱'
      : !selected.value
        ? validatePassword()
        : ''
  if (formError.value) return
  saving.value = true
  try {
    const editing = selected.value
    await $fetch(editing ? `/api/admin/users/${editing.id}` : '/api/admin/users', {
      method: editing ? 'PUT' : 'POST',
      body: editing
        ? { ...draft.value, revision: editing.revision }
        : { ...draft.value, password: password.value, confirmPassword: confirmPassword.value }
    })
    editorOpen.value = false
    if (!editing) page.value = 1
    await refresh()
    if (editing?.id === currentId.value) {
      await refreshAuth()
    }
    toast.success(editing ? '用户资料已保存' : '用户已创建')
  } catch (error) {
    formError.value = apiErrorMessage(error)
  } finally {
    saving.value = false
  }
}
async function savePassword() {
  if (saving.value || !passwordUser.value) return
  formError.value = validatePassword()
  if (formError.value) return
  saving.value = true
  try {
    await $fetch(`/api/admin/users/${passwordUser.value.id}/password`, {
      method: 'PUT',
      body: { password: password.value, confirmPassword: confirmPassword.value, revision: passwordUser.value.revision }
    })
    passwordOpen.value = false
    await refresh()
    toast.success('密码已重置，该用户的登录设备已退出')
  } catch (error) {
    formError.value = apiErrorMessage(error)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.admin-users .cms-stats {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.admin-users__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 24px;
}
.admin-users__filters > :first-child {
  flex: 1 1 260px;
}
.admin-users__filters > :not(:first-child) {
  flex: 0 1 180px;
}
.admin-users__identity {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.admin-users__identity .t-avatar {
  flex-shrink: 0;
}
.admin-users__name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.admin-users__name strong {
  overflow-wrap: anywhere;
}
.admin-users__pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.admin-users__editor-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.admin-users__editor-grid .t-switch {
  justify-self: start;
}
.admin-users__pagination :deep(.t-pagination) {
  width: auto;
}
@media (max-width: 700px) {
  .admin-users .cms-stats {
    grid-template-columns: 1fr;
  }
  .admin-users__row {
    align-items: stretch;
    flex-direction: column;
  }
  .admin-users__row .cms-list__actions {
    justify-content: flex-end;
  }
  .admin-users__editor-grid {
    grid-template-columns: 1fr;
  }
  .admin-users__filters > :not(:first-child) {
    flex: 1 1 120px;
  }
}
</style>
