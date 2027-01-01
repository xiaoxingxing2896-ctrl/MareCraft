export const facilityStatusLabels = {
  open: '已开放',
  wip: '建设中',
  todo: '待补充',
} as const;

export function facilityStatusLabel(status: string): string {
  return facilityStatusLabels[status as keyof typeof facilityStatusLabels] ?? '待补充';
}

