'use client'

import { useState } from 'react'
import { CheckoutButton } from './CheckoutButton'

export type SubscribePlan = {
  code: string
  name: string
  description: string
  currency: string
  monthlyPriceMinor: number
  annualPriceMinor: number
  maxEmployees: number
  maxInstallations: number
}

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

/** In-dashboard subscribe card: pick a plan and interval, then pay with Paystack. */
export function SubscribePanel({ plans, actionLabel = 'Subscribe' }: { plans: SubscribePlan[]; actionLabel?: string }) {
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly')
  const paid = plans.filter((plan) => plan.monthlyPriceMinor > 0)

  if (paid.length === 0) {
    return <p className="muted">No plans are available right now. Contact support.</p>
  }

  return (
    <div className="subscribe-panel">
      <div className="subscribe-switch" role="group" aria-label="Billing interval">
        <button type="button" className={interval === 'monthly' ? 'active' : ''} onClick={() => setInterval('monthly')}>
          Monthly
        </button>
        <button type="button" className={interval === 'annual' ? 'active' : ''} onClick={() => setInterval('annual')}>
          Annual <span>save 2 months</span>
        </button>
      </div>
      <div className="grid">
        {paid.map((plan) => {
          const price = interval === 'annual' ? plan.annualPriceMinor : plan.monthlyPriceMinor
          return (
            <div className="card subscribe-plan" key={plan.code}>
              <h3>{plan.name}</h3>
              <p className="muted subscribe-desc">{plan.description}</p>
              <p className="subscribe-price">
                <strong>{money(price, plan.currency)}</strong>{' '}
                <span className="muted">/ {interval === 'annual' ? 'year' : 'month'}</span>
              </p>
              <p className="muted subscribe-meta">
                {plan.maxEmployees} AI employees · {plan.maxInstallations} installation{plan.maxInstallations === 1 ? '' : 's'}
              </p>
              <CheckoutButton planCode={plan.code} interval={interval} label={actionLabel} />
            </div>
          )
        })}
      </div>
      <p className="muted subscribe-note">
        Pay with Paystack. Your licence key appears on the Licences page as soon as payment is verified.
      </p>
    </div>
  )
}
