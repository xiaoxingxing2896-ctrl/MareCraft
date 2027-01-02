<template>
  <div class="admin-shell" @keydown.esc="closeDrawer">
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--td-brand-color)" :height="3" :throttle="0" />
    <header class="admin-bar">
      <t-button
        v-if="isAdmin"
        ref="toggle"
        variant="text"
        shape="square"
        class="admin-menu-toggle"
        aria-controls="admin-drawer"
        :aria-expanded="expanded"
        :aria-label="sidebarToggleLabel"
        :title="sidebarToggleLabel"
        @click="toggleSidebar"
      >
        <template #icon><t-icon :name="expanded ? 'menu-fold' : 'menu-unfold'" /></template>
      </t-button>
      <SiteBrand class="admin-brand" />
      <span class="flex-spacer" />
      <ThemeSwitcher />
    </header>

    <div class="admin-body">
      <div v-if="drawer" class="admin-backdrop" aria-hidden="true" @click="closeDrawer" />
      <aside
        v-if="isAdmin"
        id="admin-drawer"
        class="admin-drawer"
        :class="{ 'is-open': drawer, 'is-collapsed': compact }"
        :inert="isMobile && !drawer"
      >
        <nav
          v-for="group in navGroups"
          :key="group.title"
          class="admin-nav"
          :aria-label="group.title"
          :class="{ 'admin-nav--footer': group.footer }"
        >
          <template v-for="section in group.sections" :key="section.name">
            <p v-if="section.name" class="admin-nav__group" :aria-hidden="compact">{{ section.name }}</p>
            <NuxtLink
              v-for="item in section.items"
              :key="item.to"
              v-slot="{ href, navigate, isExactActive }"
              :to="item.to"
              custom
            >
              <t-button
                :href="href"
                variant="text"
                block
                :shape="compact ? 'square' : 'rectangle'"
                class="admin-nav__item"
                :class="{ 'is-active': isExactActive }"
                :aria-current="isExactActive ? 'page' : undefined"
                :aria-label="item.title"
                :title="compact ? item.title : undefined"
                @click="navigateFromMenu($event, navigate)"
              >
                <template #icon><t-icon :name="item.icon" /></template>
                <span :aria-hidden="compact">{{ item.title }}</span>
              </t-button>
            </NuxtLink>
          </template>
        </nav>
      </aside>

      <main class="admin-main" :inert="drawer"><slot /></main>
    </div>
  </div>
</template>

<script setup lang="ts">
useSeoMeta({ robots: 'noindex, nofollow' })
const { isAdmin } = useAuth()
const route = useRoute()
const drawer = ref(false)
const collapsed = ref(false)
const isMobile = ref(false)
const compact = computed(() => !isMobile.value && collapsed.value)
const expanded = computed(() => (isMobile.value ? drawer.value : !collapsed.value))
const sidebarToggleLabel = computed(() =>
  isMobile.value ? '切换管理菜单' : collapsed.value ? '展开侧边栏' : '收起侧边栏'
)
const toggle = useTemplateRef('toggle')
const storageKey = 'marecraft-admin-collapsed'
let query: MediaQueryList

function toggleSidebar() {
  if (isMobile.value) {
    drawer.value = !drawer.value
    return
  }
  collapsed.value = !collapsed.value
  try {
    localStorage.setItem(storageKey, collapsed.value ? '1' : '0')
  } catch {
    /* Storage is optional. */
  }
}

function navigateFromMenu(event: MouseEvent, navigate: (event?: MouseEvent) => unknown) {
  void navigate(event)
  drawer.value = false
}

function closeDrawer() {
  if (!drawer.value) return
  drawer.value = false
  toggle.value?.$el.focus()
}

function syncScreen() {
  isMobile.value = query.matches
  drawer.value = false
}
onMounted(() => {
  query = window.matchMedia('(max-width: 959px)')
  syncScreen()
  query.addEventListener('change', syncScreen)
  try {
    collapsed.value = localStorage.getItem(storageKey) === '1'
  } catch {
    /* Use the expanded sidebar. */
  }
})
onBeforeUnmount(() => query?.removeEventListener('change', syncScreen))
watch(
  () => route.path,
  () => {
    drawer.value = false
  }
)

const navGroups = [
  {
    title: '管理后台',
    sections: [
      {
        name: '站点管理',
        items: [
          { to: '/admin', icon: 'dashboard', title: '站点概览' },
          { to: '/admin/transit', icon: 'swap', title: '交通线路' },
          { to: '/admin/map', icon: 'map', title: '世界地图' },
          { to: '/admin/wiki', icon: 'book-open', title: 'Wiki 管理' }
        ]
      },
      {
        name: '用户与权限',
        items: [
          { to: '/admin/users', icon: 'user', title: '用户管理' },
          { to: '/admin/oauth', icon: 'link', title: '第三方登录' },
          { to: '/admin/credentials', icon: 'key', title: '更改密码' }
        ]
      },
      {
        name: '站点配置',
        items: [{ to: '/admin/smtp', icon: 'mail', title: 'SMTP 邮件服务' }]
      }
    ]
  },
  {
    title: '站点导航',
    footer: true,
    sections: [{ name: '', items: [{ to: '/', icon: 'arrow-left', title: '返回首页' }] }]
  }
]
</script>
