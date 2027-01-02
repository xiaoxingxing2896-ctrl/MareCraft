export function apiErrorMessage(error: unknown, fallback = '操作失败，请稍后再试') {
  const body = (error as { data?: { message?: string; statusMessage?: string } })?.data
  return body?.message || body?.statusMessage || (error as Error)?.message || fallback
}
