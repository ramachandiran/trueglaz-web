import { useEffect, useSyncExternalStore } from 'react'
import { api } from './client'
import type { Grade } from './types'

/**
 * The grade as people read it (TG-223): a letter and a word, "A+ Like new",
 * never the TG-10 code, which stays the key the API and prices use.
 *
 * The words live in the database so they can change without a release. This
 * table is what shows until the API answers (and offline), so a screen never
 * flashes a TG code first; the API's copy replaces it as soon as it loads.
 */
export interface GradeInfo {
  code: string
  letter: string
  label: string
  meaning: string
  rank: number
  /** Badge colour: top is green (A+, A), mid is navy (B, C), low is amber (D). */
  tone: 'top' | 'mid' | 'low'
}

const toneFor = (rank: number): GradeInfo['tone'] => (rank >= 9 ? 'top' : rank >= 7 ? 'mid' : 'low')

const FALLBACK: GradeInfo[] = [
  { code: 'TG-10', letter: 'A+', label: 'Like new', meaning: 'No signs of use.', rank: 10, tone: 'top' },
  { code: 'TG-9', letter: 'A', label: 'Excellent', meaning: 'Light marks only; works as new.', rank: 9, tone: 'top' },
  { code: 'TG-8', letter: 'B', label: 'Good', meaning: 'Visible wear; works perfectly.', rank: 8, tone: 'mid' },
  { code: 'TG-7', letter: 'C', label: 'Well used', meaning: 'Clear wear; may have one minor optical mark.', rank: 7, tone: 'mid' },
  { code: 'TG-6', letter: 'D', label: 'Has a flaw', meaning: 'Heavy wear or a disclosed fault, explained on the listing.', rank: 6, tone: 'low' },
]

let table: GradeInfo[] = FALLBACK
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function fromApi(g: Grade): GradeInfo {
  return {
    code: g.code,
    letter: g.letter || g.code,
    label: g.label,
    meaning: g.definitionPublic ?? '',
    rank: g.rank,
    tone: toneFor(g.rank),
  }
}

/** Fetch the scale once per session; a failure keeps the built-in table. */
export function loadGrades(): Promise<void> {
  if (!loading) {
    loading = api
      .grades()
      .then((list) => {
        if (list.length) {
          table = list.map(fromApi).sort((a, b) => b.rank - a.rank)
          listeners.forEach((l) => l())
        }
      })
      .catch(() => {
        loading = null
      })
  }
  return loading
}

/** The scale, best first. Re-renders when the API's copy arrives. */
export function useGrades(): GradeInfo[] {
  useEffect(() => {
    void loadGrades()
  }, [])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => table,
    () => table,
  )
}

/** One grade by its code, or null for none. An unknown code is shown as itself. */
export function gradeOf(code: string | null | undefined, grades: GradeInfo[] = table): GradeInfo | null {
  if (!code) return null
  return grades.find((g) => g.code === code) ?? { code, letter: code, label: '', meaning: '', rank: 0, tone: 'mid' }
}

/** "A+ Like new": for plain text, chips and screen readers. */
export function gradeText(code: string | null | undefined, grades: GradeInfo[] = table): string {
  const g = gradeOf(code, grades)
  if (!g) return ''
  return g.label ? `${g.letter} ${g.label}` : g.letter
}

/**
 * A listing title without the grade it ends in: "EOS R5 · Grade A" (or the
 * older "EOS R5 · TG-9") becomes "EOS R5". The badge says the grade.
 */
export function titleWithoutGrade(title: string): string {
  return title.split('·')[0].trim()
}

/**
 * For the team: "A Excellent", or a dash for none. It used to add the code
 * ("A Excellent (TG-9)"); TG-370 took it out everywhere, as TG- also starts
 * every SKU and the two were read as one.
 */
export function gradeStaffText(code: string | null | undefined, grades: GradeInfo[] = table): string {
  if (!code) return '—'
  return gradeText(code, grades) || code
}
