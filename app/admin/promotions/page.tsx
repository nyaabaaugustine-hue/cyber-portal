import { listCoupons } from '@/lib/admin'
import { CouponForm, CouponToggle } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

/** Module F — Promotions (spec §11.F). */
export default async function AdminPromotionsPage() {
  const coupons = await listCoupons()

  return (
    <div className="stack">
      <div>
        <h1>Promotions</h1>
        <p className="muted">Create and manage discount coupons. Coupons are validated at checkout.</p>
      </div>

      <div className="card">
        <h2>New / update coupon</h2>
        <CouponForm />
      </div>

      <div className="card">
        <h2>Coupons ({coupons.length})</h2>
        {coupons.length === 0 ? (
          <p className="muted">No coupons yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Discount</th>
                  <th>Window</th>
                  <th>Redemptions</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id}>
                    <td>
                      <code>{coupon.code}</code>
                    </td>
                    <td>
                      {coupon.discount_type === 'percent'
                        ? `${coupon.discount_value}%`
                        : `${coupon.currency} ${(coupon.discount_value / 100).toFixed(2)}`}
                    </td>
                    <td className="muted">
                      {coupon.starts_at ? new Date(coupon.starts_at).toLocaleDateString() : 'any'} –{' '}
                      {coupon.ends_at ? new Date(coupon.ends_at).toLocaleDateString() : 'open'}
                    </td>
                    <td>
                      {coupon.redeemed_count}
                      {coupon.max_redemptions !== null ? `/${coupon.max_redemptions}` : ''}
                    </td>
                    <td>
                      <span className={coupon.active ? 'pill on' : 'pill'}>{coupon.active ? 'active' : 'disabled'}</span>
                    </td>
                    <td>
                      <CouponToggle couponId={coupon.id} active={coupon.active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
