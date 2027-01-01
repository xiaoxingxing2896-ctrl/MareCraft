<template>
  <div class="site-shell">
    <NuxtRouteAnnouncer />
    <SiteHeader />
    <main class="site-main"><slot /></main>
  </div>
</template>

<style scoped>
.site-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.site-main {
  flex: 1;
  padding-top: var(--site-header-height);
}
</style>
