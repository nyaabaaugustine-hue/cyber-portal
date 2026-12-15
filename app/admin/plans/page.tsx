import { listPlans, listPlanEntitlements } from '@/lib/admin'
import { PlanEntitlementsForm, PlanPricingForm } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

/** Module C — Plan management (spec §11.C). Price edits snapshot an immutable version. */
export default async function AdminPlansPage() {
  const plans = await listPlans()
  const entitlements = await Promise.all(
    plans.map(async (plan) => ({ planId: plan.id, rows: await listPlanEntitlements(plan.id) }))
  )
  const entitlementsByPlan = new Map(entitlements.map((entry) => [entry.planId, entry.rows]))

  return (
    <div className="stack">
      <div>
        <h1>Plans</h1>
        <p className="muted">
          Edit pricing and entitlements. Historical invoices and receipts use immutable price snapshots.
        </p>
      </div>

      {plans.map((plan) => (
        <div className="card" key={plan.id}>
          <div className="actions" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>
              {plan.name} <code style={{ fontSize: 13 }}>{plan.code}</code>
            </h2>
            <span className={plan.active ? 'pill on' : 'pill'}>
              {plan.subscriber_count} active · v{plan.current_version ?? 1}
            </span>
          </div>
          <p className="muted">{plan.description}</p>

          <h3>Pricing</h3>
          <PlanPricingForm
            planId={plan.id}
            monthlyPriceMinor={plan.monthly_price_minor}
            annualPriceMinor={plan.annual_price_minor}
          />

          <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Entitlements</summary>
            <div style={{ marginTop: 16 }}>
              <PlanEntitlementsForm
                planId={plan.id}
                entitlements={(entitlementsByPlan.get(plan.id) ?? []).map((row) => ({
                  feature_key: row.feature_key,
                  enabled: row.enabled,
                  limit_value: row.limit_value
                }))}
              />
            </div>
          </details>
        </div>
      ))}
    </div>
  )
}
