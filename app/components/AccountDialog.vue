<template>
  <t-dialog
    :visible="mounted && visible"
    @close="close"
    :header="register ? '注册 MareCraft 账户' : '登录 MareCraft'"
    width="min(420px, 94vw)"
    placement="center"
    dialog-class-name="account-dialog"
    :footer="false"
    :close-btn="!busy"
    :close-on-esc-keydown="!busy"
    :close-on-overlay-click="!busy"
    destroy-on-close
    lazy
    @opened="form?.focus()"
  >
    <AccountAccess ref="form" v-model:register="register" @busy="busy = $event" />
  </t-dialog>
</template>

<script setup lang="ts">
const { visible, register, close } = useAuthDialog()
// Lazy dialogs need a visibility change after mounting.
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})
const busy = ref(false)
const form = useTemplateRef('form')
const route = useRoute()
watch(() => route.fullPath, close)
</script>
