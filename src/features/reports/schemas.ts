import { z } from 'zod'
import { categories } from '@/features/issues/categories'

/** Messages are translation keys, translated where they are shown. */
export const MAX_PHOTOS = 4

const coordinate = (label: string, limit: number) =>
  z
    .string()
    .trim()
    .min(1, 'validation.chooseLocation')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && Math.abs(n) <= limit, label === 'Latitude' ? 'validation.latRange' : 'validation.lngRange')

export const reportSchema = z.object({
  category: z.enum(categories, 'validation.category'),
  title: z
    .string()
    .trim()
    .min(5, 'validation.titleShort')
    .max(120, 'validation.titleLong'),
  description: z.string().trim().max(2000, 'validation.descriptionLong'),
  severity: z
    .string()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int().min(1).max(5).nullable()),
  placeLabel: z
    .string()
    .trim()
    .max(200, 'validation.landmarkLong')
    .refine((v) => v === '' || v.length >= 2, 'validation.landmarkShort'),
  lat: coordinate('Latitude', 90),
  lng: coordinate('Longitude', 180),
})
export type ReportInput = z.output<typeof reportSchema>
