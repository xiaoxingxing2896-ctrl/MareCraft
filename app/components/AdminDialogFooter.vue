<template>
  <div class="admin-dialog-footer">
    <div class="admin-dialog-footer__leading">
      <slot name="leading" />
    </div>
    <div class="admin-dialog-footer__actions"><slot /></div>
  </div>
</template>

<style scoped>
.admin-dialog-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}
.admin-dialog-footer__leading,
.admin-dialog-footer__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.admin-dialog-footer__actions {
  margin-left: auto;
}
</style>
