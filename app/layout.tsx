import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import './globals.css'
import { ThemeToggle } from '@/components/ThemeToggle'

export const metadata: Metadata = {
  title: 'Cyber AI',
  description: 'A coordinated AI workforce for marketing, sales, finance, operations and more.',
  icons: {
    icon: '/cyber-ai-logo.png'
  },
  openGraph: {
    title: 'Cyber AI',
    description: 'Your complete AI workforce.',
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
              <p>AI workforce platform</p>
            </div>
            <div className="footer-links">
              <Link href="/pricing">Pricing</Link>
              <Link href="/support">Support</Link>
              <a href="mailto:nyaaba@tgnesolutions.com">Contact</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
