import { Suspense } from 'react'
import Link from 'next/link'
import { RegisterForm } from '@/components/AuthForms'

export default function RegisterPage() {
  return (
    <div className="auth-page register-page">
      <section className="auth-showcase">
        <p className="eyebrow"><span /> Build your team</p>
        <h1>Your business,<br />better staffed.</h1>
        <p>Create a workspace for your people and coordinate ten specialists through one clear system.</p>
        <div className="auth-stat-grid">
          <p><strong>10</strong><span>AI specialists</span></p>
          <p><strong>1</strong><span>shared workspace</span></p>
        </div>
      </section>
      <section className="auth-panel">
        <Suspense fallback={<div className="auth-form">Loading...</div>}>
          <RegisterForm />
        </Suspense>
        <p className="auth-switch">
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </section>
    </div>
  )
}
