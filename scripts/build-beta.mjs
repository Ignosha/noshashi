import { renderPage, breadcrumb } from '../api/_lib/shell.js';

export async function buildBeta(write) {
  const workflows = [
    ['Issuer controls', 'Inspect the powers an issuer retains and the source ledger behind the reading.', '/certificate/'],
    ['Delivered payments', 'Investigate what a recipient received, including partial-payment evidence.', '/delivered/'],
    ['Funded liquidity', 'Compare quoted offers with funded depth and inspect the coverage limits.', '/book-health/'],
  ];
  const body = `<div class="page-head">
    <p class="eyebrow">Beta evaluation / Browser first</p>
    <h1>Try one workflow. <em>Help shape the next.</em></h1>
    <p>For small teams, treasury operators, exchanges, desks and institutional reviewers. Explore the public tools and tell us where a ledger decision could be clearer.</p>
    <nav class="mp-actions" aria-label="Start beta evaluation"><a class="btn" href="/institutional-demo/">Try the public demo</a><a class="btn ghost" href="/contact/?topic=other">Send beta feedback</a></nav>
  </div>
  <section class="ft-beta-section" aria-labelledby="beta-start">
    <div class="section-head"><p class="eyebrow">Choose a reading</p><h2 id="beta-start">Start with a question<br><em>you already care about.</em></h2></div>
    <div class="ft-beta-workflows">${workflows.map(([name, purpose, href]) => `<a href="${href}"><h3>${name}</h3><p>${purpose}</p><span>Open the browser tool ↗</span></a>`).join('')}</div>
    <p class="ft-beta-note">Public demonstrations need no account, wallet connection or shared credentials. NOSHASHI does not sign, hold keys, submit transactions or execute trades.</p>
  </section>
  <section class="ft-audiences" aria-labelledby="beta-review">
    <div><p class="eyebrow">A useful test</p><h2 id="beta-review">Bring your workflow.<br><em>Keep your judgment.</em></h2><p>We are looking for practical feedback on the review itself, including what remains unclear or unavailable.</p></div>
    <ol class="ft-beta-steps"><li><b>Choose one public subject</b><p>Use a public issuer, transaction or market relevant to your work. Never share a seed, private key or API credential.</p></li><li><b>Inspect the evidence</b><p>Check source context, coverage, missing data and the explanation. A receipt is a SHA-256 integrity check, not a digital signature.</p></li><li><b>Tell us what you found</b><p>Include your role or team type, the workflow, expected versus observed behavior, and any public reference or redacted screenshot.</p><a class="ft-text-link" href="/contact/?topic=other">Send beta feedback ↗</a></li></ol>
  </section>
  <section class="ft-faq" aria-labelledby="beta-questions"><div><p class="eyebrow">Evaluation scope</p><h2 id="beta-questions">A few things<br><em>to know.</em></h2></div><div>
    <details><summary>Who can explore the beta?</summary><p>The browser demonstrations are open for public evaluation. Builders, smaller teams and institutional reviewers can start with the same public-ledger workflows.</p></details>
    <details><summary>Does this include paid access or a formal pilot?</summary><p>Public demonstrations are free. Paid access, dedicated testing arrangements and institutional pilots require separate approval and agreed scope. Feedback does not create a paid subscription.</p></details>
    <details><summary>How should I report an issue?</summary><p>Use the existing contact form and mention beta evaluation. Describe the workflow and what you expected to happen. Share only public references and redact credentials and unrelated personal information.</p></details>
    <details><summary>Can I propose a design-partner workflow?</summary><p>Yes. Bring one issuer, payment or liquidity review to discuss. Deliverables and measures remain proposals until agreed. <a href="/design-partners/">Read about design-partner evaluation</a>.</p></details>
  </div></section>`;
  await write('beta/index.html', renderPage({
    title: 'Beta evaluation · NOSHASHI',
    description: 'Explore public NOSHASHI browser demonstrations and share workflow feedback on payment assurance, issuer controls and funded liquidity.',
    path: '/beta/', current: 'developers', body,
    structured: [breadcrumb('Beta evaluation', '/beta/')],
  }));
}
