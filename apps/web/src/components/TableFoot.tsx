/** "Showing 1–25 of N" with Previous and Next, under any console list that runs past one page (TG-277). */
export function TableFoot({ page, pages, perPage, total, onPage }: {
  page: number; pages: number; perPage: number; total: number; onPage: (p: number) => void
}) {
  if (total <= perPage) return null
  const from = (page - 1) * perPage + 1
  const to = Math.min(total, page * perPage)
  return (
    <div className="c-tfoot">
      <span>Showing {from}–{to} of {total}</span>
      <span className="c-tfoot__pager">
        <button type="button" className="c-btn c-btn--sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button type="button" className="c-btn c-btn--sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </span>
    </div>
  )
}
