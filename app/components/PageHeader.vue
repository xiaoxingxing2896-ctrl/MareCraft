<template>
  <header class="page-header">
    <div class="page-header__copy">
      <div v-if="$slots.eyebrow" class="page-header__eyebrow"><slot name="eyebrow" /></div>
      <h1 class="page-title">{{ title }}</h1>
    </div>
    <div v-if="$slots.actions" class="page-header__actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
defineProps<{ title: string }>()
</script>
