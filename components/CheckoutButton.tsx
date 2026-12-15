'use client'

import { useState } from 'react'

export function CheckoutButton({
  planCode,
  label = 'Subscribe',
  interval
}: {
  planCode: string
  label?: string
  interval?: 'monthly' | 'annual'
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planCode, interval })
      })
      const json = (await res.json()) as { authorizationUrl?: string; error?: string }
      if (!res.ok || !json.authorizationUrl) {
        setError(json.error ?? 'Checkout failed')
        setLoading(false)
        return
      }
      window.location.href = json.authorizationUrl
    } catch {
      setError('Network error')
      setLoading(false)
    }
  }

  return (
    <div>
      <button className="btn" onClick={start} disabled={loading}>
        {loading ? 'Starting checkout...' : label}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  )
}
