import Link from 'next/link'
import { LoginForm } from '@/components/AuthForms'

export default function LoginPage() {
  return (
    <div className="auth-page">
      <section className="auth-showcase">
        <p className="eyebrow"><span /> Cyber AI workspace</p>
        <h1>One team.<br />One record.</h1>
        <p>Return to the shared workspace and continue the work across your AI workforce.</p>
        <div className="auth-showcase-mark" aria-hidden="true">
          <span>ORION</span>
        </div>
      </section>
      <section className="auth-panel">
        <LoginForm />
        <p className="auth-switch">
          New to Cyber AI? <Link href="/register">Create an account</Link>
        </p>
      </section>
    </div>
  )
}
