import { DialogPlugin } from 'tdesign-vue-next'

export function confirmAction(header: string, body: string, confirmBtn: string) {
  return new Promise<boolean>(resolve => {
    const dialog = DialogPlugin.confirm({
      header,
      body,
      confirmBtn,
      theme: 'warning',
      width: 'min(420px, 94vw)',
      onConfirm: () => finish(true),
      onClose: () => finish(false)
    })
    function finish(result: boolean) {
      dialog.destroy()
      resolve(result)
    }
  })
}
