export function useAuthDialog() {
  const visible = useState('auth-dialog-visible', () => false)
  const register = useState('auth-dialog-register', () => false)
  function open() {
    register.value = false
    visible.value = true
  }
  function close() {
    visible.value = false
  }
  return { visible, register, open, close }
}
