import { requireSupabase } from '@/lib/supabase'

export type SurveyFailure =
  | 'already_answered'
  | 'closed'
  | 'not_open'
  | 'not_found'
  | 'too_few'
  | 'answer_first'
  | 'forbidden'
  | 'rate_limit'
  | 'invalid'
  | 'unknown'

export class SurveyError extends Error {
  readonly kind: SurveyFailure
  constructor(kind: SurveyFailure) {
    super(kind)
    this.kind = kind
  }
}

const known = ['already_answered', 'closed', 'not_open', 'not_found', 'too_few', 'answer_first', 'forbidden', 'rate_limit'] as const

export function classifySurvey(error: unknown): SurveyFailure {
  if (error instanceof SurveyError) return error.kind
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of known) if (text.includes(kind)) return kind
  if (text.includes('invalid_input')) return 'invalid'
  return 'unknown'
}

const fail = (error: unknown): never => {
  throw new SurveyError(classifySurvey(error))
}

/** Results need at least this many answers, so a small group's answers cannot be singled out. */
export const MIN_RESPONSES = 5

export async function fetchSurveys() {
  const { data, error } = await requireSupabase().rpc('surveys_for_me')
  if (error) throw error
  return data
}

export async function answerSurvey(id: string, answers: Record<string, number>) {
  const { error } = await requireSupabase().rpc('answer_survey', { p_survey: id, p_answers: answers })
  if (error) fail(error)
}

export async function fetchResults(id: string) {
  const { data, error } = await requireSupabase().rpc('survey_results', { p_survey: id })
  if (error) fail(error)
  return data!
}

export type NewQuestion = { prompt: string; kind: 'rating' | 'choice'; options: string[] }
export type NewSurvey = {
  title: string
  description: string
  areaLabel: string
  lat: number
  lng: number
  radius: number
  days: number
  questions: NewQuestion[]
}

export async function createSurvey(s: NewSurvey) {
  const { data, error } = await requireSupabase().rpc('create_survey', {
    p_title: s.title.trim(),
    p_description: s.description.trim() || null,
    p_area_label: s.areaLabel.trim(),
    p_lat: s.lat,
    p_lng: s.lng,
    p_radius_m: s.radius,
    p_days: s.days,
    p_questions: s.questions.map((q) =>
      q.kind === 'rating'
        ? { prompt: q.prompt.trim(), kind: 'rating' as const }
        : { prompt: q.prompt.trim(), kind: 'choice' as const, options: q.options.map((o) => o.trim()).filter(Boolean) },
    ),
  })
  if (error) fail(error)
  return data
}

export async function closeSurvey(id: string) {
  const { error } = await requireSupabase().rpc('close_survey', { p_survey: id })
  if (error) fail(error)
}

/** Client-side checks that mirror the database rules, so mistakes are shown before sending. */
export function surveyProblems(s: NewSurvey): string[] {
  const problems: string[] = []
  const len = (v: string) => v.trim().length
  if (len(s.title) < 5 || len(s.title) > 120) problems.push('title')
  if (len(s.description) > 500) problems.push('description')
  if (len(s.areaLabel) < 2 || len(s.areaLabel) > 100) problems.push('area')
  if (s.questions.length < 1 || s.questions.length > 5) problems.push('questions')
  s.questions.forEach((q, i) => {
    if (len(q.prompt) < 5 || len(q.prompt) > 200) problems.push(`prompt-${i}`)
    if (q.kind === 'choice') {
      const options = q.options.map((o) => o.trim()).filter(Boolean)
      const unique = new Set(options.map((o) => o.toLowerCase()))
      if (options.length < 2 || options.length > 6 || unique.size !== options.length || options.some((o) => o.length > 60)) {
        problems.push(`options-${i}`)
      }
    }
  })
  return problems
}
