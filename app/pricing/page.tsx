import Link from 'next/link'
import { query } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { WINDOWS_DOWNLOAD_URL } from '@/lib/download'
import { CheckoutButton } from '@/components/CheckoutButton'

export const dynamic = 'force-dynamic'

type Plan = {
  id: string
  code: string
  name: string
  description: string
  currency: string
  interval: string
  monthly_price_minor: number
  annual_price_minor: number
  max_employees: number
  max_runs_per_month: number
  max_installations: number
  max_users: number
  features: string[] | null
}

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

export default async function PricingPage({
  searchParams
}: {
  searchParams: Promise<{ interval?: string }>
}) {
  const user = await getCurrentUser().catch(() => null)
  const params = await searchParams
  const annual = params.interval === 'annual'
  let plans: Plan[] = []
  try {
    plans = await query<Plan>(
      `select id, code, name, description, currency, interval,
              monthly_price_minor, annual_price_minor, max_employees,
              max_runs_per_month, max_installations, max_users, features
         from plans
        where active = true
        order by sort_order asc, monthly_price_minor asc`
    )
  } catch {
    plans = []
  }

  return (
    <div className="pricing-page">
      <section className="pricing-heading">
        <div>
          <p className="eyebrow">Plans</p>
          <h1>Choose your<br />workforce.</h1>
        </div>
        <div className="billing-switch" aria-label="Billing interval">
          <Link className={!annual ? 'active' : ''} href="/pricing?interval=monthly">Monthly</Link>
          <Link className={annual ? 'active' : ''} href="/pricing?interval=annual">
            Annual <span>save 2 months</span>
          </Link>
        </div>
        <a
          className="btn trial-download"
          href={WINDOWS_DOWNLOAD_URL}
          download
        >
          Download 5-day trial <span aria-hidden="true">↓</span>
        </a>
      </section>

      <p className="pricing-note">
        Prices are managed by Cyber AI from the live database. Payments are processed securely with Paystack.
      </p>

      {plans.length === 0 ? (
        <div className="card">
          <p>Plans could not be loaded. Check the database connection.</p>
        </div>
      ) : (
        <div className="pricing-grid">
          {plans.map((plan) => (
            <article className={`pricing-card ${plan.code === 'business' ? 'featured' : ''}`} key={plan.id}>
              <div className="plan-top">
                {plan.code === 'business' ? <p className="plan-label">Most popular</p> : <p className="plan-label">Cyber AI</p>}
                <h2>{plan.name}</h2>
                <p className="plan-description">{plan.description}</p>
              </div>
              <div className="plan-price">
                {plan.monthly_price_minor > 0 ? (
                  <>
                    <strong>{money(annual ? plan.annual_price_minor : plan.monthly_price_minor, plan.currency)}</strong>
                    <span>/ {annual ? 'year' : 'month'}</span>
                  </>
                ) : (
                  <strong>Custom</strong>
                )}
              </div>
              <ul className="plan-limits">
                <li><strong>{plan.max_employees}</strong> AI employees</li>
                <li><strong>{plan.max_users}</strong> team members</li>
                <li><strong>{plan.max_installations}</strong> installations</li>
              </ul>
              <ul className="plan-features">
                {(Array.isArray(plan.features) ? plan.features : []).map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              <div className="plan-action">
              {plan.monthly_price_minor <= 0 ? (
                <Link className="btn secondary" href="/support">
                  Contact sales
                </Link>
              ) : user ? (
                <CheckoutButton
                  planCode={plan.code}
                  interval={annual ? 'annual' : 'monthly'}
                  label={annual ? 'Subscribe annually' : 'Subscribe monthly'}
                />
              ) : (
                <Link className="btn" href={`/register?plan=${plan.code}`}>
                  Get started
                </Link>
              )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
