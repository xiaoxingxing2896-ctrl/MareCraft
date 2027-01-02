<template>
  <header class="site-header">
    <SiteBrand />
    <nav class="site-actions" aria-label="站点导航">
      <template v-if="state?.initialized">
        <NuxtLink v-for="link in links" :key="link.to" v-slot="{ href, navigate }" :to="link.to" custom>
          <t-button
            class="site-link"
            variant="text"
            :theme="active(link.to) ? 'primary' : 'default'"
            :href="href"
            :title="link.label"
            :aria-label="link.label"
            :aria-current="active(link.to) ? 'page' : undefined"
            @click="navigate"
          >
            <template #icon><t-icon :name="link.icon" /></template>{{ link.label }}
          </t-button>
        </NuxtLink>
        <t-divider layout="vertical" class="nav-separator" />
        <NuxtLink v-if="user" v-slot="{ href, navigate }" to="/account" custom>
          <t-button
            variant="text"
            shape="square"
            size="small"
            :href="href"
            aria-label="我的账户"
            :title="user.username"
            @click="navigate"
          >
            <template #icon>
              <t-avatar size="20px" :image="user.avatar || undefined">{{
                user.username.slice(0, 1).toUpperCase()
              }}</t-avatar>
            </template>
          </t-button>
        </NuxtLink>
        <t-button
          v-else
          variant="text"
          shape="square"
          size="small"
          aria-haspopup="dialog"
          title="登录"
          aria-label="登录"
          @click="open"
        >
          <template #icon><t-icon name="user" /></template>
        </t-button>
      </template>
      <ThemeSwitcher />
    </nav>
  </header>
</template>

<script setup lang="ts">
const { state, user, isAdmin } = useAuth()
const { open } = useAuthDialog()
const route = useRoute()
const active = (to: string) => route.path === to || route.path.startsWith(to + '/')
const links = computed(() => [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/history', label: '历程记录', icon: 'history' },
  { to: '/transit', label: '交通线路', icon: 'swap' },
  { to: '/map', label: '地图', icon: 'map' },
  { to: '/wiki', label: '服务器 Wiki', icon: 'book-open' },
  ...(isAdmin.value ? [{ to: '/admin', label: '管理后台', icon: 'dashboard' }] : [])
])
</script>

<style scoped>
.site-header {
  position: fixed;
  inset: 0 0 auto;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: var(--site-header-height);
  padding: 0 var(--site-header-gutter);
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  border-bottom: 1px solid var(--td-component-border);
  backdrop-filter: blur(14px) saturate(1.1);
  -webkit-backdrop-filter: blur(14px) saturate(1.1);
}
.site-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.site-actions .nav-separator {
  margin: 0 5px;
  height: 16px;
  align-self: center;
}
@media (max-width: 880px) {
  .site-header {
    padding-inline: 8px;
  }
  .site-actions {
    gap: clamp(1px, 1vw - 2px, 6px);
  }
  .site-actions .site-link {
    width: clamp(28px, 8vw, 36px);
    padding-inline: 0;
  }
  .site-link :deep(.t-button__text) {
    display: none;
  }
  .site-link :deep(.t-icon) {
    margin: 0;
    font-size: 18px;
  }
}
@media (max-width: 380px) {
  .site-actions {
    gap: 0;
  }
  .site-actions .site-link {
    width: 25px;
  }
  .site-actions .nav-separator {
    margin-inline: 3px;
  }
  .site-header {
    gap: 3px;
    padding-inline: 6px;
  }
}
</style>
