import Link from 'next/link'
import { WINDOWS_DOWNLOAD_URL } from '@/lib/download'

export default function ActivatePage() {
  return (
    <div className="activation-page">
      <section className="activation-heading">
        <p className="eyebrow"><span /> Desktop activation</p>
        <h1>Connect your<br />workforce.</h1>
      </section>
      <section className="activation-grid">
        <div className="activation-key">
          <p className="activation-step">01</p>
          <h2>Your licence key</h2>
          <p>Your licence key is issued after payment is verified. Sign in to your account to view it.</p>
          <a
            className="btn trial-download"
            href={WINDOWS_DOWNLOAD_URL}
            download
          >
            Download Windows trial <span aria-hidden="true">↓</span>
          </a>
          <Link className="btn" href="/account">Go to account <span aria-hidden="true">↗</span></Link>
        </div>
        <ol className="activation-steps">
          <li><span>1</span><p><strong>Open Cyber AI</strong><small>Launch the desktop application.</small></p></li>
          <li><span>2</span><p><strong>Enter your key</strong><small>Paste the licence key at activation.</small></p></li>
          <li><span>3</span><p><strong>Register this device</strong><small>The installation is checked against your plan.</small></p></li>
        </ol>
      </section>
      <p className="activation-support">
        Key rejected? <Link href="/support">Check the licence status or contact support.</Link>
      </p>
    </div>
  )
}
