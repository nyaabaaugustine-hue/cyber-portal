import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import './globals.css'
import './marketing.css'
import { ThemeToggle } from '@/components/ThemeToggle'

export const metadata: Metadata = {
  title: 'Cyber AI Workforce | AI employees for your business',
  description:
    'Cyber AI Workforce puts ten AI employees on your Windows PC to handle sales, marketing, finance, operations and more. Try it free for 5 days. By Cyber Technologies Ghana.',
  icons: {
    icon: '/cyber-ai-logo.png'
  },
  openGraph: {
    title: 'Cyber AI Workforce',
    description: 'Your business. Your AI workforce. Ten AI employees on your Windows PC, with training and support.',
    type: 'website'
  }
}

const themeScript = `try{var t=localStorage.getItem('cyber-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning>
        <header>
          <Link className="brand" href="/" aria-label="Cyber AI home">
            <img className="brand-mark" src="/cyber-ai-logo.png" alt="" />
            <span>Cyber AI</span>
          </Link>
          <nav>
            <Link href="/#features">Features</Link>
            <Link href="/#workforce">The team</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/activate">Activate</Link>
            <Link href="/support">Support</Link>
            <Link className="nav-account" href="/account">Account</Link>
            <ThemeToggle />
          </nav>
          <details className="mobile-menu">
            <summary aria-label="Open menu">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </summary>
            <div className="mobile-menu-panel">
              <Link href="/#features">Features</Link>
              <Link href="/#workforce">The team</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/activate">Activate</Link>
              <Link href="/support">Support</Link>
              <Link href="/account">Account</Link>
              <ThemeToggle />
            </div>
          </details>
        </header>
        <main>{children}</main>
        <footer>
          <div className="footer-inner">
            <div>
              <Link className="footer-brand" href="/">Cyber AI</Link>
              <p>AI workforce platform by Cyber Technologies Ghana</p>
            </div>
            <div className="footer-links">
              <Link href="/pricing">Pricing</Link>
              <Link href="/support">Support</Link>
              <a href="https://wa.me/233541988383" target="_blank" rel="noopener noreferrer">WhatsApp +233 541 988 383</a>
              <a href="mailto:nyaaba@tgnesolutions.com">Contact</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
