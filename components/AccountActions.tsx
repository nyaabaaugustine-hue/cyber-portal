'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

export function LogoutButton() {
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  async function logout() {
    setSigningOut(true)
    await fetch('/api/auth/logout', { method: 'POST' })
    window.setTimeout(() => {
      router.push('/')
      router.refresh()
    }, 720)
  }
  return (
    <>
      <button type="button" className="btn secondary" onClick={logout} disabled={signingOut}>
        {signingOut ? 'Signing out...' : 'Sign out'}
      </button>
      {signingOut ? (
        <div className="signout-transition" role="status" aria-live="polite">
          <div className="signout-mark" aria-hidden="true"><span /></div>
          <p>Closing your workspace</p>
        </div>
      ) : null}
    </>
  )
}

export function VerifyPayment({ reference }: { reference: string }) {
  const router = useRouter()
  const started = useRef(false)
  const [message, setMessage] = useState('Checking your payment with Paystack...')

  useEffect(() => {
    if (started.current) return
    started.current = true
    fetch('/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference })
    })
      .then(async (res) => {
        const json = (await res.json()) as { ok?: boolean; reason?: string; error?: string }
        if (res.ok && json.ok) {
          setMessage('Payment verified. Your plan and licence are active.')
        } else {
          setMessage(`Payment not verified yet: ${json.reason ?? json.error ?? 'pending'}`)
        }
        router.refresh()
      })
      .catch(() => setMessage('Could not reach the server to verify the payment. Refresh to try again.'))
  }, [reference, router])

  return <p className="ok">{message}</p>
}

export function CancelSubscription() {
  const router = useRouter()
  const [message, setMessage] = useState('')

  async function cancel() {
    if (!window.confirm('Cancel your subscription at the end of the paid period?')) return
    const res = await fetch('/api/customer/subscription/cancel', { method: 'POST' })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    setMessage(json.ok ? 'Subscription will end after the current period.' : (json.error ?? 'Failed'))
    router.refresh()
  }

  return (
    <div>
      <button type="button" className="btn secondary" onClick={cancel}>
        Cancel subscription
      </button>
      {message ? <p className="muted">{message}</p> : null}
    </div>
  )
}
