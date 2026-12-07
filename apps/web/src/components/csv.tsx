import { Icon, ICONS } from './StaffShell'

/**
 * Download rows as a spreadsheet (TG-282). The console's lists each export what
 * is on screen — the tab, the search and the sort applied, every page of it — and
 * nothing else, so what an accountant receives is what the staff member saw.
 *
 * Done in the browser from rows already loaded: no new endpoint, and no column
 * a person could not already read on the screen.
 */
export type CsvCell = string | number | boolean | null | undefined

/**
 * A cell that starts with = + - or @ is read as a formula by Excel and Sheets, so
 * a seller who names their lens "=HYPERLINK(…)" would plant it in the finance
 * team's spreadsheet. Such text is given a leading apostrophe. Numbers and phone
 * numbers (+91 98…) are left as they are: they are not formulas.
 */
function cell(v: CsvCell): string {
  let t = v == null ? '' : String(v)
  if (typeof v === 'string' && /^[=@\t\r]/.test(t)) t = `'${t}`
  else if (typeof v === 'string' && /^[+-]/.test(t) && !/^[+-][\d\s().-]*$/.test(t)) t = `'${t}`
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

export function csvText(head: string[], rows: CsvCell[][]): string {
  // The byte-order mark makes Excel read the file as UTF-8, so a name with an accent or a rupee sign survives.
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** `trueglaz-<name>-2026-12-07.csv` */
export function downloadCsv(name: string, head: string[], rows: CsvCell[][]) {
  const url = URL.createObjectURL(new Blob([csvText(head, rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `trueglaz-${name}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Whole rupees and paise as a plain number a spreadsheet can add up. */
export const rupees = (minor: number | null | undefined): number | '' => (minor == null ? '' : minor / 100)

/**
 * The button every list uses, so it reads the same everywhere: "Export all" when
 * nothing is filtered away, "Export 12" when something is.
 */
export function ExportButton({ shown, total, onExport }: { shown: number; total: number; onExport: () => void }) {
  return (
    <button type="button" className="c-btn" disabled={shown === 0} onClick={onExport}>
      <Icon d={ICONS.export} /> Export {shown === total ? 'all' : shown}
    </button>
  )
}
