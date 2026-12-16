import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Invest in Cyber AI',
  description: 'Support Cyber AI. Become an investor or backer.'
}

const FORMSPREE = 'https://formspree.io/f/xkjbzzja'

export default function InvestorPage() {
  return (
    <div className="investor-page">
      <section className="investor-hero">
        <p className="eyebrow">Investor &amp; backer program</p>
        <h1>Back the future of work.</h1>
        <p className="investor-lede">
          Cyber AI is building a coordinated team of AI employees for businesses of every
          size. Your support helps us ship faster, reach more teams, and keep the platform
          independent and privacy-first.
        </p>
      </section>

      <section className="investor-form-wrap">
        <form className="investor-form" action={FORMSPREE} method="POST">
          <input type="hidden" name="_subject" value="New Cyber AI investor / donation" />
          <input type="hidden" name="_next" value="https://cyber-al-billing.vercel.app/investor?thanks=1" />

          <div className="investor-row">
            <label>
              Full name
              <input type="text" name="name" required placeholder="Jane Doe" />
            </label>
            <label>
              Email
              <input type="email" name="email" required placeholder="jane@company.com" />
            </label>
          </div>

          <div className="investor-row">
            <label>
              Phone
              <input type="tel" name="phone" placeholder="+233 20 000 0000" />
            </label>
            <label>
              Company / organisation
              <input type="text" name="company" placeholder="Acme Ltd" />
            </label>
          </div>

          <div className="investor-row">
            <label>
              Donation amount (GHS)
              <input type="number" name="amount" min="1" step="1" required placeholder="1000" />
            </label>
            <label>
              Currency
              <select name="currency" defaultValue="GHS">
                <option value="GHS">GHS</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </label>
          </div>

          <label>
            Investor tier
            <select name="tier" defaultValue="supporter">
              <option value="supporter">Supporter</option>
              <option value="backer">Backer</option>
              <option value="investor">Investor</option>
              <option value="lead">Lead investor</option>
            </select>
          </label>

          <label>
            Message
            <textarea name="message" rows={4} placeholder="Tell us about your interest..." />
          </label>

          <button type="submit" className="btn investor-submit">
            Submit donation <span aria-hidden="true">→</span>
          </button>

          <p className="investor-note">
            Submissions are sent securely to our team. We will follow up by email.
          </p>
        </form>
      </section>
    </div>
  )
}