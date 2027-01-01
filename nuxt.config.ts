export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  css: [
    'tdesign-vue-next/es/style/index.css',
    'tdesign-icons-vue-next/esm/style/index.css',
    '~/assets/css/main.css'
  ],
  build: {
    transpile: [
      ({ isClient }) => (isClient ? undefined : 'tdesign-vue-next'),
      ({ isClient }) => (isClient ? undefined : 'tdesign-icons-vue-next')
    ]
  },
  vite: {
    optimizeDeps: {
      include: ['tdesign-vue-next', 'tdesign-icons-vue-next']
    },
    ssr: {
      noExternal: ['tdesign-vue-next', 'tdesign-icons-vue-next']
    }
  },
  app: {
    pageTransition: { name: 'page', mode: 'out-in' },
    layoutTransition: { name: 'layout', mode: 'out-in' }
  }
})
