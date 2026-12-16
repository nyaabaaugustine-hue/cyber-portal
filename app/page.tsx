import Link from 'next/link'
import { WINDOWS_DOWNLOAD_URL } from '@/lib/download'
import { employees } from '@/lib/employees'
import ProductCarousel from '@/components/ProductCarousel'

function AgentIcon({ index }: { index: number }) {
  const icons = [
    <><path d="M12 3l7 3v5c0 4.8-2.8 8.2-7 10-4.2-1.8-7-5.2-7-10V6l7-3Z" /><path d="M12 8v6M9 11h6" /><circle cx="12" cy="17" r="1" /></>,
    <><path d="M4 18V8l8-4 8 4v10" /><path d="M8 18v-6l4-2 4 2v6M3 20h18" /><path d="M12 10v8" /></>,
    <><circle cx="12" cy="12" r="8" /><path d="M8 13.5c1.2 2 6.8 2 8 0M9 9.5h.01M15 9.5h.01" /><path d="M12 4v3M12 17v3" /></>,
    <><path d="M4 7h16v12H4z" /><path d="M7 10h3M7 14h3M14 10h3M14 14h3M8 4v3M16 4v3" /></>,
    <><path d="M8 4h8v16H8z" /><path d="M11 7h2M11 11h2M11 15h2M4 8h4M16 8h4M4 16h4M16 16h4" /><circle cx="12" cy="12" r="2.5" /></>,
    <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" /><path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4" /></>,
    <><circle cx="9" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M3 20c.5-4 2.5-6 6-6s5.5 2 6 6M11 20c.5-3 2.2-4.5 5-4.5S20.5 17 21 20" /></>,
    <><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /><path d="M3 7h2M3 12h2M3 17h2" /></>,
    <><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /><path d="M6 10h5" /></>,
    <><circle cx="12" cy="12" r="8" /><path d="M12 4v16M4 12h16" /><path d="M7 7c3 2 7 2 10 0M7 17c3-2 7-2 10 0" /></>
  ]

  return (
    <svg className="agent-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        {icons[index]}
      </g>
    </svg>
  )
}

export default function HomePage() {
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span /> AI workforce platform</p>
          <h1>One team.<br />Ten specialists.</h1>
          <p className="hero-lede">
            A coordinated team of AI employees for the work that keeps your business moving.
          </p>
          <div className="hero-actions">
            <Link className="btn" href="/pricing">
              Explore plans <span aria-hidden="true">↗</span>
            </Link>
            <a className="btn secondary trial-download" href={WINDOWS_DOWNLOAD_URL} download>
              Download Windows trial <span aria-hidden="true">↓</span>
            </a>
            <Link className="text-link" href="/#workforce">
              Meet the team <span aria-hidden="true">↓</span>
            </Link>
          </div>
        </div>
        <div className="hero-banner" aria-label="Cyber AI hero banner">
          <picture>
            <source
              media="(max-width: 700px)"
              srcSet="https://res.cloudinary.com/dx1nrew3h/image/upload/v1797446804/Cyber_Hero_Banner_Mobile_pmpye1.png"
            />
            <img
              src="https://res.cloudinary.com/dx1nrew3h/image/upload/v1797446761/Cyber_Website_Hero_Banner_iihgsu.png"
              alt="Cyber AI hero banner"
              loading="eager"
            />
          </picture>
        </div>
      </section>

      <section className="proof-strip" aria-label="Product highlights">
        <p><strong>10</strong><span>AI employees</span></p>
        <p><strong>1</strong><span>shared workspace</span></p>
        <p><strong>You</strong><span>stay in control</span></p>
      </section>

      <section className="communication-section" aria-labelledby="communication-title">
        <div className="section-heading">
          <p className="eyebrow">How the team works</p>
          <h2 id="communication-title">Agents communicate. Work continues.</h2>
        </div>
        <div className="communication-grid">
          <article>
            <p className="communication-index">01</p>
            <h3>ORION receives the objective</h3>
            <p>The chief of staff turns a business goal into a clear plan, ownership and deadlines.</p>
          </article>
          <article>
            <p className="communication-index">02</p>
            <h3>Specialists share context</h3>
            <p>Each agent hands over facts, drafts and decisions in the shared workspace rather than starting again.</p>
          </article>
          <article>
            <p className="communication-index">03</p>
            <h3>You approve key actions</h3>
            <p>Employees report progress and request approval for important decisions before work proceeds.</p>
          </article>
        </div>
      </section>

      <section id="workforce" className="workforce-section">
        <div className="section-heading">
          <p className="eyebrow">The workforce</p>
          <h2>Specialists, working as one.</h2>
        </div>
        <p className="section-intro">
          Every employee has a clear role, practical skills and shared context. ORION coordinates
          the work, while you approve important actions.
        </p>
      </section>

      <section className="employee-grid" aria-label="AI employees">
        {employees.map((employee, index) => (
          <article className="employee-card" key={employee.name} id={employee.name.toLowerCase()}>
            <div className="employee-index">{String(index + 1).padStart(2, '0')}</div>
            <div className="employee-heading">
              <div className="employee-title-row">
                <AgentIcon index={index} />
                <h3>{employee.name}</h3>
              </div>
              <p>{employee.role}</p>
            </div>
            <p className="employee-summary">{employee.summary}</p>
            <ul className="employee-features">
              {employee.features.slice(0, 4).map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="feature-highlight" aria-labelledby="work-modes-title">
        <div className="section-heading">
          <p className="eyebrow">Work modes</p>
          <h2 id="work-modes-title">Choose how you work.</h2>
        </div>
        <p className="section-intro">
          Pick chat or terminal mode when you start. Switch any time.
        </p>
        <div className="feature-highlight-media">
          <picture>
            <source
              media="(max-width: 700px)"
              srcSet="https://res.cloudinary.com/dx1nrew3h/image/upload/v1797446804/Cyber_Feature_Card_Mobile_qrvf1r.png"
            />
            <img
              src="https://res.cloudinary.com/dx1nrew3h/image/upload/v1797446759/Orca_Feature_Card_1_Work_Modes_xzrusx.png"
              alt="Work modes feature card"
              loading="lazy"
            />
          </picture>
        </div>
      </section>

      <section className="product-showcase" aria-labelledby="product-title">
        <div className="section-heading">
          <p className="eyebrow">Inside the app</p>
          <h2 id="product-title">See Cyber AI in action.</h2>
        </div>
        <p className="section-intro">
          Real screens from the desktop app. Each slide is a live feature, captured from the
          product.
        </p>
        <ProductCarousel />
        <details className="embed-snippet">
          <summary>Embed this tour on your site</summary>
          <pre><code>{`<iframe src="https://cyber-al-billing.vercel.app/embed/product" width="640" height="420" frameborder="0" loading="lazy"></iframe>`}</code></pre>
        </details>
      </section>

      <section className="workspace">
        <div>
          <p className="eyebrow"><span /> Shared context</p>
          <h2>One place for the whole business.</h2>
        </div>
        <div className="workspace-note">
          <p>
            Employees share business context, keep a record of their work and report back to ORION.
            Every decision stays visible.
          </p>
          <Link className="text-link" href="/pricing">
            Choose a plan <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
