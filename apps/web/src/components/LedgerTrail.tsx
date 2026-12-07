import { dateTime } from '@trueglaz/core'
import '../pages/PayoutPage.css'
import { Card } from './OrderRecord'

/** Money with its paise. The pages that move money show what a bank transfer is made from, so nothing is rounded to rupees. */
export const exact = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const ACCOUNT_NAMES: Record<string, string> = {
  escrow_liability: 'Held in escrow',
  seller_payable: 'Owed to sellers',
  commission_revenue: 'Commission',
  gst_payable: 'GST payable',
  shipping_revenue: 'Shipping',
  fee_revenue: 'Fees',
  bank: 'Bank',
  gateway_clearing: 'Gateway clearing',
  payment_processing_expense: 'Processing cost',
  refund_expense: 'Refunds',
}
export const accountName = (code: string) => ACCOUNT_NAMES[code] ?? code.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())


export interface TrailRow { transactionId: string; kind: string; at: string; account: string; direction: 'debit' | 'credit'; amountMinor: number }

/**
 * The ledger entries something caused (TG-283, TG-284), one block per transaction as
 * debits and credits. "Out of / into" would be wrong for an account like the bank,
 * where a credit means money went out.
 */
export function LedgerTrail({ id, rows, titles, blurb }: { id: string; rows: TrailRow[]; titles: Record<string, string>; blurb: string }) {
  const groups = new Map<string, TrailRow[]>()
  for (const t of rows) groups.set(t.transactionId, [...(groups.get(t.transactionId) ?? []), t])
  return (
    <Card id={id} title="Money trail" blurb={blurb}>
      {groups.size === 0 ? <p className="tg-muted">Nothing has been recorded in the ledger for this yet.</p> : (
        [...groups.values()].map((g) => (
          <div key={g[0].transactionId} className="pay__txn">
            <h3>{titles[g[0].kind] ?? g[0].kind.replace(/_/g, ' ')} <small>{dateTime(g[0].at)}</small></h3>
            <div className="c-table-wrap">
              <table className="c-table">
                <thead><tr><th>Account</th><th className="c-num">Debit</th><th className="c-num">Credit</th></tr></thead>
                <tbody>
                  {g.map((t, i) => (
                    <tr key={i}>
                      <td>{accountName(t.account)}</td>
                      <td className="c-num">{t.direction === 'debit' ? exact(t.amountMinor) : ''}</td>
                      <td className="c-num">{t.direction === 'credit' ? exact(t.amountMinor) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </Card>
  )
}
