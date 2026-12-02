import { requireSupabase } from '@/lib/supabase'
import type { ReportInput } from './schemas'
import type { PreparedPhoto } from './images'

const BUCKET = 'issue-images'

export type ReportFailure = 'rate_limit' | 'too_many_pending' | 'invalid' | 'photo' | 'unknown'

export class ReportError extends Error {
  readonly kind: ReportFailure
  constructor(kind: ReportFailure) {
    super(kind)
    this.kind = kind
  }
}

export const reportErrorMessage: Record<ReportFailure, string> = {
  rate_limit: 'You have reached today’s limit of 5 reports. Try again tomorrow.',
  too_many_pending: 'You have 10 reports waiting for review. Wait for a moderator to review some before sending more.',
  invalid: 'The server rejected some details. Check the form and try again.',
  photo: 'A photo could not be uploaded. Remove it or try again.',
  unknown: 'Could not send your report. Check your connection and try again.',
}

function classify(error: unknown): ReportFailure {
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  if (text.includes('rate_limit')) return 'rate_limit'
  if (text.includes('too_many_pending')) return 'too_many_pending'
  if (text.includes('invalid_input')) return 'invalid'
  if (text.includes('invalid_image')) return 'photo'
  return 'unknown'
}

/** Uploads photos, then submits the report. If anything fails, uploaded photos are removed again. */
export async function submitReport(input: ReportInput, photos: PreparedPhoto[]): Promise<string> {
  const supabase = requireSupabase()
  const paths: string[] = []
  try {
    for (const photo of photos) {
      const path = `${crypto.randomUUID()}/${crypto.randomUUID()}.${photo.ext}`
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, photo.blob, { contentType: photo.blob.type, upsert: false })
      if (error) throw new ReportError('photo')
      paths.push(path)
    }
    const { data, error } = await supabase.rpc('submit_issue', {
      p_category: input.category,
      p_title: input.title,
      p_description: input.description === '' ? null : input.description,
      p_lat: input.lat,
      p_lng: input.lng,
      p_severity: input.severity,
      p_place_label: input.placeLabel === '' ? null : input.placeLabel,
      p_image_paths: paths,
    })
    if (error) throw new ReportError(classify(error))
    return data
  } catch (error) {
    if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined)
    throw error instanceof ReportError ? error : new ReportError('unknown')
  }
}

export async function fetchMyIssues() {
  const { data, error } = await requireSupabase().rpc('my_issues')
  if (error) throw error
  return data
}

/** Short-lived links so the owner can see photos of reports that are not public yet. */
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {}
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrls(paths, 600)
  if (error) throw error
  const urls: Record<string, string> = {}
  for (const row of data) if (row.path && row.signedUrl) urls[row.path] = row.signedUrl
  return urls
}
