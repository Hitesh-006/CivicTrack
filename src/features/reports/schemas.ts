import { z } from 'zod'
import { categories } from '@/features/issues/categories'

export const MAX_PHOTOS = 4

const coordinate = (label: string, limit: number) =>
  z
    .string()
    .trim()
    .min(1, 'Choose the location on the map')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && Math.abs(n) <= limit, `${label} must be between -${limit} and ${limit}`)

export const reportSchema = z.object({
  category: z.enum(categories, 'Choose a category'),
  title: z
    .string()
    .trim()
    .min(5, 'Title needs at least 5 characters')
    .max(120, 'Title can be at most 120 characters'),
  description: z.string().trim().max(2000, 'Description can be at most 2000 characters'),
  severity: z
    .string()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int().min(1).max(5).nullable()),
  placeLabel: z
    .string()
    .trim()
    .max(200, 'Landmark can be at most 200 characters')
    .refine((v) => v === '' || v.length >= 2, 'Landmark needs at least 2 characters'),
  lat: coordinate('Latitude', 90),
  lng: coordinate('Longitude', 180),
})
export type ReportInput = z.output<typeof reportSchema>
