'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

export function LoginForm() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [signedIn, setSignedIn] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
    const json = (await res.json()) as { error?: string; isAdmin?: boolean }
    if (!res.ok) {
      setError(json.error ?? 'Login failed')
      setLoading(false)
      return
    }
    setSignedIn(true)
    window.setTimeout(() => {
      router.push(json.isAdmin ? '/admin' : '/account')
      router.refresh()
    }, 780)
  }

  return (
    <form onSubmit={submit} className={`auth-form ${loading ? 'auth-loading' : ''} ${signedIn ? 'auth-success' : ''}`}>
      <div className="auth-form-heading">
        <p>Welcome back</p>
        <h2>Sign in to Cyber AI</h2>
      </div>
      <div className="field">
        <label htmlFor="login-email">Email</label>
        <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="login-password">Password</label>
        <input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" required />
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <button className="btn auth-submit" type="submit" disabled={loading}>
        {signedIn ? 'Opening workspace' : loading ? 'Signing in...' : 'Sign in'}
        {!loading ? <span aria-hidden="true">↗</span> : null}
      </button>
    </form>
  )
}

export function RegisterForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [form, setForm] = useState({
    email: '',
    password: '',
    name: '',
    businessName: '',
    industry: '',
    country: ''
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) {
      setError(json.error ?? 'Registration failed')
      setLoading(false)
      return
    }
    const plan = params.get('plan')
    router.push(plan ? `/pricing?plan=${plan}` : '/account')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="auth-form register-form">
      <div className="auth-form-heading">
        <p>Start with Cyber AI</p>
        <h2>Create your account</h2>
      </div>
      <div className="field-grid">
        <div className="field">
          <label htmlFor="register-name">Your name</label>
          <input id="register-name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Full name" autoComplete="name" />
        </div>
        <div className="field">
          <label htmlFor="register-business">Business name</label>
          <input id="register-business" value={form.businessName} onChange={(e) => set('businessName', e.target.value)} placeholder="Company" autoComplete="organization" required />
        </div>
      </div>
      <div className="field">
        <label htmlFor="register-email">Email</label>
        <input id="register-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@company.com" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="register-password">Password <span>Minimum 8 characters</span></label>
        <input id="register-password" type="password" value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="Create a password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="field-grid">
        <div className="field">
          <label htmlFor="register-industry">Industry</label>
          <input id="register-industry" value={form.industry} onChange={(e) => set('industry', e.target.value)} placeholder="Optional" />
        </div>
        <div className="field">
          <label htmlFor="register-country">Country</label>
          <input id="register-country" value={form.country} onChange={(e) => set('country', e.target.value)} placeholder="Optional" autoComplete="country-name" />
        </div>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <button className="btn auth-submit" type="submit" disabled={loading}>
        {loading ? 'Creating account...' : 'Create account'}
        {!loading ? <span aria-hidden="true">↗</span> : null}
      </button>
    </form>
  )
}
