import { band } from '@/features/neighbourhood/api'
import type { AreaCell } from '@/lib/database.types'

/** Area colours use the Civic Health Index bands, so "green" means the same thing everywhere. */
export const areaColors = {
  good: '#16a34a',
  fair: '#f59e0b',
  poor: '#dc2626',
  few: '#9ca3af',
} as const

export function areaTone(share: number | null): keyof typeof areaColors {
  return share === null ? 'few' : band(share)
}

/** South-west and north-east corners of a grid cell. */
export function cellBounds(cell: AreaCell, size: number): [[number, number], [number, number]] {
  return [
    [cell.cell_y * size, cell.cell_x * size],
    [(cell.cell_y + 1) * size, (cell.cell_x + 1) * size],
  ]
}
