import { describe, expect, it } from 'vitest'
import { band } from '@/features/neighbourhood/api'
import { classifySurvey, surveyProblems, type NewSurvey } from './api'

const base: NewSurvey = {
  title: 'Evening safety check', description: '', areaLabel: 'Jayanagar', lat: 12.9, lng: 77.6, radius: 2000, days: 14,
  questions: [{ prompt: 'How safe do you feel?', kind: 'rating', options: ['', ''] }],
}

describe('survey drafts', () => {
  it('accepts a valid draft; blank choice options are ignored for rating questions', () => {
    expect(surveyProblems(base)).toEqual([])
  })
  it('flags short titles, missing area names and bad questions', () => {
    expect(surveyProblems({ ...base, title: 'Hey', areaLabel: ' ' })).toEqual(['title', 'area'])
    expect(surveyProblems({ ...base, questions: [] })).toEqual(['questions'])
    expect(surveyProblems({ ...base, questions: [{ prompt: 'Hi', kind: 'rating', options: [] }] })).toEqual(['prompt-0'])
  })
  it('needs 2 to 6 different options for a choice question', () => {
    const choice = (options: string[]) => surveyProblems({ ...base, questions: [{ prompt: 'Pick the worst', kind: 'choice', options }] })
    expect(choice(['Lights', ''])).toEqual(['options-0'])
    expect(choice(['Lights', 'lights '])).toEqual(['options-0'])
    expect(choice(['Lights', 'Roads', ''])).toEqual([])
    expect(choice(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual(['options-0'])
  })
  it('turns server errors into known kinds', () => {
    expect(classifySurvey({ message: 'already_answered' })).toBe('already_answered')
    expect(classifySurvey({ message: 'invalid_input' })).toBe('invalid')
    expect(classifySurvey(new Error('boom'))).toBe('unknown')
  })
})

describe('health bands', () => {
  it('splits scores at 40 and 70', () => {
    expect([0, 39, 40, 69, 70, 100].map(band)).toEqual(['poor', 'poor', 'fair', 'fair', 'good', 'good'])
  })
})
