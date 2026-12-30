const Q = [
  {
    id: "ticket",
    question: "How do I contact support or open a ticket?",
    answer: "Open NOSHX, choose TICKETS, then NEW TICKET. Give it a subject, a topic and a priority, and describe what happened; the app version and platform are attached unless you untick them. Support replies in the same thread, and you are emailed when they do. Tickets are private to you and NOSHASHI support, and you need to be signed in. From the Support chat, OPEN A TICKET WITH SUPPORT carries your question into a new ticket. Never paste a secret key or seed: a ticket that contains one is refused before it is sent.",
    keywords: ["support", "ticket", "contact", "help", "human", "person", "email", "issue", "bug", "report", "problem"]
  },
  {
    id: "labs",
    question: "How do I learn to use NOSHASHI?",
    answer: "Open LEARN and choose Hands-on labs. Each lab takes you through a real screen: TAKE ME TO opens it with a real mainnet address or token already filled in, the step says what to look for, and one question checks what you saw. Every question you answer right joins your review deck and comes back a day later, then after 3, 7, 16 and 35 days; a missed one comes back tomorrow. REVIEW on the Labs page shows what is due. There are seven labs: checking an address, NFT rights, the inbox, the verification gate, ledger sync, NOSHX, and multi-signature treasuries (that one needs Pro for its screen). Progress is kept on this device.",
    keywords: ["learn", "lab", "labs", "tutorial", "training", "course", "how", "use", "onboarding", "review", "practice", "quiz", "remember"]
  },
  {
    id: "coming-soon",
    question: "Is there an uptime SLA, single sign-on or a dedicated environment?",
    answer: "Not yet. All three are coming soon. No plan includes an uptime SLA today, and NOSHASHI does not promise an uptime figure. Sign-in is by email and password with two-factor authentication until single sign-on (SAML or OIDC) arrives. Every organization uses the shared service, kept apart by row-level security, until dedicated environments are offered.",
    keywords: ["sla", "uptime", "availability", "guarantee", "sso", "saml", "oidc", "scim", "single", "sign-on", "dedicated", "environment", "isolated", "private", "coming", "soon"]
  },
  {
    id: "regulator-seat",
    question: "How do I give an examiner or regulator access?",
    answer: "In an organization on Institutional or above, an owner, admin or compliance member opens POLICY › MEMBERS › REGULATOR SEATS, enters the examiner's email (they need their own NOSHASHI account) and chooses 7, 30, 90 or 180 days. The examiner can read the organization's policies, exceptions, investigations and audit trail and cannot change anything. The seat ends on its date without anyone acting, can be revoked at any time, and every visit the examiner makes is written to the audit trail.",
    keywords: ["regulator", "examiner", "auditor", "seat", "read-only", "readonly", "access", "supervisor", "inspection"]
  },
  {
    id: "monitoring",
    question: "How do I monitor my book on a schedule and set my own alerts?",
    answer: "Open PORTFOLIO & RADAR › MONITOR (Institutional). Turn the schedule on, choose every 1, 4, 6, 12 or 24 hours and a scenario, and every wallet in the book is stress-tested with the same model as the Risk screen while the app is open. Under ALERT RULES, create a rule from conditions such as recovery ratio below 60% or freezable share above 25%, joined by ALL or ANY, for every wallet or chosen ones, and send it to the console, a desktop notification or your organization's webhooks (event custom_alert). Runs and alerts are recorded in the organization's audit log.",
    keywords: ["monitor", "monitoring", "schedule", "scheduled", "alert", "alerts", "rule", "rules", "threshold", "stress", "notify", "webhook"]
  },
  {
    id: "deposit-screening",
    question: "How do I screen deposits before crediting them?",
    answer: "Open ADJUDICATION › LEDGER WATCH (Enterprise). Paste the transaction hash and your deposit address, set your accepted issuers, deny list, whether a destination tag is required and your Travel Rule threshold, and press SCREEN. NOSHASHI reads the payment live: it credits what actually arrived (never the Amount of a partial payment), holds a familiar ticker whose issuer owes nothing as counterfeit, flags dust carrying a link as phishing, and traces who funded the sender three hops back against your deny list. Add the address under WATCHED ACCOUNTS and every incoming payment is screened by the server within a minute, sent to your webhooks as deposit_screened.",
    keywords: ["deposit", "deposits", "screen", "screening", "credit", "partial", "counterfeit", "phishing", "dust", "kyt", "source of funds", "deny list", "travel rule", "exchange"]
  },
  {
    id: "self-repair",
    question: "Something is not working. Can NOSHX fix it?",
    answer: `Tell NOSHX what is wrong ("it is not working, fix it") or press SELF-REPAIR in the Support panel. NOSHX checks the mainnet link and reconnects to another public server if it is dropped or silent, compares this computer's clock with the ledger's, renews an expiring sign-in, checks the NOSHASHI server, re-reads your plan, looks at your watched accounts, removes damaged saved settings, checks the help index and whether a newer version is out. It repairs what it can and says what is left and how to fix it. Say "open a ticket with this report" to send the report to support, or "post the report to NSH-1042" to add it to a ticket.`,
    keywords: ["broken", "not working", "fix", "repair", "self-repair", "diagnose", "troubleshoot", "disconnected", "error", "slow", "stuck", "clock", "signed out"],
    suggestsDiagnostics: !0
  },
  {
    id: "noshx-tickets",
    question: "Can NOSHX read, answer and act on my tickets for me?",
    answer: `Yes, when you are signed in. To open one yourself, see How do I contact support. Ask NOSHX "show my tickets" for the list, "show NSH-1042" to read a thread with the answer NOSHASHI's own pages give, "reply to NSH-1042: …" to add a message, "resolve NSH-1042" or "reopen NSH-1042", and "open a ticket: …" to start one with your app version attached. NOSHX changes a ticket only when your own message asks it to. Support staff can also ask "answer NSH-1042" for a reply drafted from the pages, and "answer NSH-1042 and send it" to post it.`,
    keywords: ["nsh", "reply", "resolve", "reopen", "noshx", "agent", "status", "thread", "draft"]
  },
  {
    id: "sanctions",
    question: "Does NOSHASHI check the OFAC sanctions list?",
    answer: "Yes. Every day NOSHASHI reads the US Treasury's Specially Designated Nationals list (sdn.csv and sdn_comments.csv from treasury.gov) and keeps every XRP Ledger address it names, with the entry number, name and program. Check an Address says when an address is listed, with its source; deposit screening holds a deposit whose sender, or any account that funded it up to three hops back, is listed, and never credits it; the website widget's address check shows it too. An address that is not on the list is not thereby cleared: the list names only addresses OFAC has published.",
    keywords: ["sanctions", "sanctioned", "ofac", "sdn", "treasury", "blacklist", "blocked", "screening", "aml", "list"]
  },
  {
    id: "address-poisoning",
    question: "What is address poisoning and does NOSHASHI catch it?",
    answer: "An attacker creates an address whose first and last characters match one you use, then sends you a tiny payment so it appears in your history next to the real one, hoping you copy it into a withdrawal. Deposit screening flags any sender that starts and ends like one of your watched addresses or your trusted counterparties (set them in the deposit rules), and holds it when it arrived as dust. The website widget's VERIFY ADDRESS check tells your customers whether the address they are about to pay is really yours or a lookalike.",
    keywords: ["poisoning", "lookalike", "look-alike", "similar address", "vanity", "copy", "history", "scam", "fake address"]
  },
  {
    id: "embed-widget",
    question: "Can I put NOSHASHI's checks on my own website?",
    answer: "Yes, on Enterprise and Strategic. In ADJUDICATION › LEDGER WATCH › WEBSITE WIDGET, create a widget: choose its checks (verify that an address is really your deposit address, check any address against the ledger and the OFAC list, and deposit status by transaction hash), pick your deposit address, and list the exact sites it may appear on. Paste the two-line snippet into your page. The widget holds no key, answers only on the sites you list, and never tells a customer why a deposit is under review.",
    keywords: ["embed", "widget", "website", "white-label", "customer", "snippet", "script", "iframe", "integrate", "site"]
  },
  {
    id: "account-security",
    question: "How do I make my XRP Ledger account harder to hack?",
    answer: "Open SECURITY CENTER › ACCOUNT CHECK (free) and enter your address, never your seed. NOSHASHI grades the account A to F from what the ledger shows: who can sign (master key, regular key, signer list and its real quorum), recent key and settings changes, address-poisoning attempts against you, and the doors strangers can use (NFT offers, checks, payment channels). The hardening plan lists unsigned transactions (for example, sign with a regular key on a hardware wallet, or require two of three signers for a treasury, and refuse unsolicited NFT offers) for you to review and sign in your own wallet. NOSHASHI never signs and never asks for a key.",
    keywords: ["secure", "security", "hack", "hacked", "protect", "harden", "seed", "regular key", "multisig", "signer", "takeover", "wallet", "safe"]
  },
  {
    id: "hacked-account",
    question: "My account was hacked or drained. Can I get my XRP back?",
    answer: "A validated XRP Ledger transaction cannot be reversed by anyone: not validators, not Ripple, not NOSHASHI, and anyone offering a paid 'recovery' is running a second scam. Do this now: move whatever is left to a new account created on a device that never held the old seed, and report it to the police (in the US, ic3.gov; in the UK, Action Fraud). Then open SECURITY CENTER › INCIDENT RESPONSE (Pro and above): it shows the key changes before the theft, follows the value hop by hop past the dust thieves spray, says where it is now, and lists the recovery paths that exist. If it reached an exchange with a destination tag, the exchange can freeze it; if it was an issued token, the issuer may freeze or claw it back. Send them the SHA-256 dossier it writes.",
    keywords: ["hacked", "stolen", "drained", "lost", "recover", "reverse", "scam", "theft", "thief", "compromised", "get back", "refund", "police"]
  },
  {
    id: "security-guardian",
    question: "Can NOSHASHI alert us if one of our accounts is being taken over?",
    answer: "Yes, on Strategic. Watch the accounts in LEDGER WATCH; the server reads them every minute, and when one's regular key or signer list changes, its master key is disabled or re-enabled, or it is deleted, your webhooks receive a signed security_alert within a minute. A takeover almost always starts with the thief adding a key of their own, so this is the earliest warning the ledger gives. SECURITY CENTER › GUARDIAN lists these events, and INCIDENT RESPONSE can watch every account in a theft trail in one click.",
    keywords: ["alert", "guardian", "takeover", "monitor", "keys changed", "webhook", "security_alert", "watch", "notify"]
  },
  {
    id: "personal-guardian",
    question: "Can I get an alert on my own computer if my wallet is being taken over?",
    answer: "Yes, free. In SECURITY CENTER › GUARDIAN, add your own addresses under PERSONAL GUARDIAN (3 on Free, 50 on Pro and above). While NOSHASHI is open it reads them every minute and raises a native notification when a new regular key or signer list appears, the master key is switched, the account is deleted, more than your threshold of XRP leaves, or a dust payment or NFT offer with a link arrives. The addresses and alerts stay on your device. For accounts that must be watched when no one has the app open, Strategic's server-side Guardian sends signed webhooks.",
    keywords: ["notification", "alert me", "personal", "my wallet", "desktop", "guardian", "outflow", "notify", "monitor my"]
  },
  {
    id: "pre-sign-check",
    question: "A website asks me to sign a transaction. How do I know what it does?",
    answer: "Paste it into SECURITY CENTER › PRE-SIGN CHECK (free), as JSON or as the hex blob the site shows. It is decoded on your device and explained in plain words, with a verdict: SAFE-LOOKING, CAREFUL or DO NOT SIGN. DO NOT SIGN is given for what empties accounts: a SetRegularKey or SignerListSet that hands signing to someone else, an AccountDelete, an NFT sell offer for zero, or an OFAC-listed or lookalike destination. A transaction is not a secret; a seed is, and no legitimate site ever asks for one.",
    keywords: ["sign", "signing", "blob", "transaction", "approve", "wallet prompt", "what does this do", "decode", "phishing", "claim", "airdrop"]
  },
  {
    id: "recover-funds",
    question: "Is any of my XRP stuck, and can I get my reserve back?",
    answer: "Open SECURITY CENTER › RECOVER FUNDS (free for one address). It reads everything the account owns and lists what comes back. That covers escrows that have matured and are waiting for someone to finish them, and expired escrows and payment channels that return to you when closed. It also covers checks written to you that you never cashed. The owner reserve (0.2 XRP each) locked by empty trust lines, old orders, NFT offers, preauthorisations and unused tickets is listed too. Each item comes with the unsigned transaction that releases it, and the scan says what AccountDelete would return if you closed the account. Pro values every other holding in XRP and scans 25 addresses at once; Institutional scans 500.",
    keywords: ["stuck", "reserve", "escrow", "payment channel", "check", "reclaim", "unlock", "recover", "trust line", "accountdelete", "forgotten", "free up"]
  },
  {
    id: "exposure-audit",
    question: "How do I revoke permissions on my XRP Ledger account?",
    answer: "The XRP Ledger has no token allowances, but it has standing permissions that let someone else take value: checks you wrote, NFT sell offers (a zero-price one gives the NFT away), funded payment channels, open orders, deposit preauthorisations, a regular key, signers and an authorised NFT minter. SECURITY CENTER › EXPOSURE AUDIT (free) lists every one on your account with its risk and the unsigned transaction that revokes it.",
    keywords: ["revoke", "approval", "approvals", "permission", "allowance", "exposure", "open offer", "nft offer", "check", "cancel"]
  },
  {
    id: "deposit-help",
    question: "I sent XRP to an exchange and it never arrived. What happened?",
    answer: "Paste the transaction hash into SECURITY CENTER › DEPOSIT HELP (free). If the payment failed (for example tecDST_TAG_NEEDED), only the fee was spent and the amount is still in your account. If it succeeded without the destination tag, or with the wrong one, the funds are in the exchange's pooled account: only the exchange can credit them, and it usually will when given the facts. NOSHASHI writes that letter, with the hash, ledger, amount, tags and a SHA-256, for you to send from your logged-in account. A payment to a private wallet can only be returned by its owner.",
    keywords: ["deposit", "never arrived", "missing", "destination tag", "forgot tag", "wrong tag", "exchange", "credited", "lost deposit", "memo"]
  },
  {
    id: "domain-check",
    question: "How can I tell if an account really belongs to the company it claims?",
    answer: "An account's Domain field is a claim anyone can write. It is proven only when that website lists the account back in its /.well-known/xrp-ledger.toml. SECURITY CENTER › DOMAIN CHECK (free) reads the file and tells you VERIFIED, UNVERIFIED (treat it as impersonation) or that no file exists. Given a domain instead, it shows which accounts the domain vouches for and whether each names it back.",
    keywords: ["domain", "toml", "xrp-ledger.toml", "impersonation", "fake exchange", "official", "verify", "belongs", "real account"]
  },
  {
    id: "scam-cluster",
    question: "Can NOSHASHI find the other accounts a scammer uses?",
    answer: "Yes, on Pro and above. SECURITY CENTER › SCAM CLUSTERS starts from one known scam account. It finds who funded it, the accounts it created, and where it swept its balance when it deleted itself. It also groups accounts that share a vanity ending or a memo. Exchanges end a branch, so their customers are not pulled in, and every link names its transaction. Pro maps two hops and 40 accounts. Enterprise maps four hops and 200, and opens the report as an investigation case. Strategic watches the whole cluster server-side.",
    keywords: ["cluster", "scammer", "network", "related accounts", "linked", "operation", "drainer", "vanity", "same person"]
  },
  {
    id: "event-feeds",
    question: "How do I get XRPL events into my own systems?",
    answer: "On the Strategic plan, add accounts under ADJUDICATION › LEDGER WATCH › WATCHED ACCOUNTS. The server reads each one every minute from validated ledgers and sends every event (payments, trust-line freezes, settings and issuer flag changes, clawbacks and more) to your organization's webhooks as xrpl_event, signed. You can also pull them: GET /functions/v1/noshashi-xrpl-watch/events with an organization API key, as JSON, NDJSON or CSV, cursor-paged, optionally in one of your own export schemas; POST /history backfills any ledger range.",
    keywords: ["event", "events", "feed", "feeds", "stream", "watch", "webhook", "ndjson", "backfill", "history", "schema", "export", "retention"]
  },
  {
    id: "no-go",
    question: "Why did my check come back NO-GO?",
    answer: "NO-GO means at least one blocking rule failed, and the Verification scene names which one. In practice it is almost always one of three things: the account holds none of the XLS-70 credentials the target domain requires (most mainnet accounts hold none yet), the transfer exceeds the domain's per-settlement ceiling, or the balance does not clear the XRPL owner reserve of 1 XRP plus 0.2 XRP per owned object. Open the verdict and read the row marked BLOCK — the detail line states the exact number that failed.",
    keywords: ["no-go", "nogo", "refused", "blocked", "failed", "why", "verdict", "denied"]
  },
  {
    id: "hold",
    question: "What is the difference between HOLD and NO-GO?",
    answer: "NO-GO means a blocking rule failed and the settlement is refused. HOLD means every blocking rule passed but an advisory one did not — most often the account publishes no Domain attestation, or the target domain is under governance review. HOLD is 'a human should look at this', not 'this is forbidden'.",
    keywords: ["hold", "difference", "advisory", "warn", "meaning", "versus", "vs"]
  },
  {
    id: "no-credentials",
    question: "Why does my wallet show no credentials?",
    answer: "Because it genuinely holds none. XLS-70 credentials are ledger objects that an issuer creates and the subject then accepts; they do not exist until someone issues one. An empty registry on mainnet is the normal state today, not a bug or a sync failure. Any domain rule that requires a credential will correctly read NO-GO until one is issued and accepted.",
    keywords: ["credential", "credentials", "empty", "none", "missing", "registry", "xls-70", "xls70"]
  },
  {
    id: "offline",
    question: "The console says OFFLINE or DEGRADED.",
    answer: "The console holds one WebSocket to a public XRPL node and rotates across three endpoints with exponential backoff. OFFLINE almost always means outbound WebSocket traffic on port 443 is being blocked — a corporate proxy, a VPN, or a strict firewall. Run the diagnostics below and use Reconnect; if it still fails, try without the VPN.",
    keywords: ["offline", "degraded", "disconnected", "connection", "reconnect", "network", "websocket"],
    suggestsDiagnostics: !0
  },
  {
    id: "change-wallet",
    question: "How do I change which wallet is being watched?",
    answer: "Settings → Wallet. Paste any XRPL classic address and press LOAD. It must start with r and be 25–35 characters. The console is read-only: it never asks for a seed, a private key or a signature, and it cannot move funds.",
    keywords: ["change", "wallet", "address", "switch", "watch", "different", "another"]
  },
  {
    id: "export",
    question: "How do I export an audit trail?",
    answer: "Audit Trail → EXPORT CSV. It writes every record currently matching your filters, with the compliance metadata attached, into your Downloads folder. The file is plain CSV, so it opens directly in Excel, Numbers or a spreadsheet your accountant already uses.",
    keywords: ["export", "csv", "audit", "download", "accountant", "tax", "report", "trail"]
  },
  {
    id: "menubar",
    question: "How do I open the menu bar HUD?",
    answer: "Press Cmd+Shift+X from anywhere, or click the flower in the macOS menu bar. The HUD shows one thing at a glance — whether this wallet can settle right now — and the menu bar itself carries a live ticker with the gate state and current ledger height. It needs the desktop app; the browser build has no menu bar.",
    keywords: ["menu", "menubar", "hud", "tray", "icon", "shortcut", "cmd", "toggle", "ticker"]
  },
  {
    id: "secrets",
    question: "Where are my API keys and secrets stored?",
    answer: "In the macOS Keychain, through the OS keyring — never in a preferences file, never in browser storage, and never in a log. Compliance API keys you issue are stored only as a SHA-256 hash, shown once at creation, and cannot be recovered afterwards by you or by us. Model-provider keys are scoped per provider so revoking one does not disturb another.",
    keywords: ["key", "keys", "secret", "secrets", "keychain", "store", "stored", "api", "safe", "security"]
  },
  {
    id: "billing",
    question: "How do I cancel or get a refund?",
    answer: "Account → Manage Billing opens Stripe's own portal; cancelling takes two clicks, needs no email and no phone call, and access continues to the end of the period you already paid for. Full refund within 14 days of a first subscription charge if you have not used a paid capability, and unused verification credits are refundable pro rata within 30 days.",
    keywords: ["cancel", "refund", "billing", "subscription", "unsubscribe", "money", "charge", "stripe", "payment"]
  },
  {
    id: "free",
    question: "What do I get without paying?",
    answer: "The whole console. Live mainnet telemetry, unlimited gate checks, the credential registry, the domain grid, the audit trail with CSV export, the on-device AI agent and the menu bar HUD are all free forever, with no account required. Paid plans add multi-wallet portfolios, drift and expiry alerting, receipt anchoring and the Compliance API — capabilities a desk needs, not a paywall on the basics.",
    keywords: ["free", "cost", "price", "pay", "tier", "plan", "trial", "included"]
  },
  {
    id: "agent-setup",
    question: "The AI agent says no runtime is detected.",
    answer: "The agent defaults to a local model so your prompts never leave the machine. Install Ollama, run `ollama serve`, then `ollama pull hermes3`, and press RE-DETECT. LM Studio, llama.cpp, Jan and vLLM are detected automatically too. You can instead point it at Claude, OpenAI, Groq or any OpenAI-compatible endpoint by adding a key in the runtime panel. Support answers like this one work with no runtime at all.",
    keywords: ["agent", "ai", "runtime", "ollama", "model", "llm", "detect", "claude", "install"],
    suggestsDiagnostics: !0
  },
  {
    id: "privacy",
    question: "What data do you collect about me?",
    answer: "Without an account: nothing. No analytics, no telemetry, no crash reporting, no advertising identifiers, and no server of ours receives your usage. With an account we hold your email, subscription state, any wallet addresses you add to a portfolio, and verification records. Passwords are bcrypt-hashed by our auth provider and we never see them. The full list is in Legal → Data Processing.",
    keywords: ["privacy", "data", "collect", "tracking", "telemetry", "gdpr", "personal", "information"]
  },
  {
    id: "gatekeeper",
    question: "macOS says the app cannot be opened.",
    answer: "The build is not yet notarized by Apple, so Gatekeeper warns on first launch. Right-click the app and choose Open, then Open again — you only do this once. Notarization requires an Apple Developer account and is on the roadmap.",
    keywords: ["gatekeeper", "damaged", "unidentified", "developer", "open", "install", "blocked", "macos", "warning"]
  },
  {
    id: "is-it-advice",
    question: "Can I rely on a verdict legally?",
    answer: "No, and we will not pretend otherwise. A GO means the rules you configured passed — it is not legal advice, not a regulatory determination, and it does not discharge an obligation you owe a regulator. The receipt proves a check ran against a stated rule set at a stated time. Anything with legal consequence needs your compliance officer and qualified counsel.",
    keywords: ["legal", "advice", "rely", "compliance", "regulator", "lawyer", "liability", "guarantee"]
  }
], ee = [
  {
    id: "operator",
    name: "FREE",
    audience: "Individuals and single desks",
    priceLabel: "Free",
    monthlyUsd: 0,
    cadence: "forever",
    priceId: null,
    seatBased: !1,
    purchase: "free",
    features: [
      "Full console and menu bar HUD",
      "Unlimited local gate checks",
      "Ledger sync — four public nodes compared side by side",
      "Inbox — spot impersonated tokens addressed to you",
      "Token rights — check an NFT before you buy it",
      "On-device compliance agent",
      "CSV audit export",
      "Account security check — who can sign, open doors, key changes, poisoning attempts, and an unsigned hardening plan",
      "Safe send — check a pasted address against your own for lookalikes before you sign",
      "Pre-sign explainer — paste any transaction or blob and see what it really does before you sign (DO NOT SIGN on takeovers and NFT giveaways)",
      "Stuck funds & reserve recovery — matured escrows, expired channels and checks, and reserve locked in old objects, with the transactions to get it back",
      "Exposure audit — every check, NFT sell offer, channel, order, key and preauthorisation that lets someone else take value, with a revoke for each",
      "Wrong-deposit helper — a deposit that 'vanished' explained from its hash, with the letter to the exchange when it arrived without a tag",
      "Domain impersonation check — does the domain an account claims list it back in its xrp-ledger.toml",
      "Forgotten-asset inventory — tokens, LP shares, NFTs and open orders an account still holds",
      "Personal Guardian — native takeover alerts for up to 3 of your own addresses while the app is open",
      "Binary integrity verification",
      "Community support"
    ],
    grants: ["console", "gate", "agent", "export"]
  },
  {
    id: "desk",
    name: "PRO",
    audience: "Trading desks and funds",
    priceLabel: "$749",
    monthlyUsd: 749,
    cadence: "per seat / month",
    priceId: "price_1U6U1eGSxPXLjUKIGnORqp43",
    annualUsd: 7490,
    annualPriceId: "price_1UHV60GSxPXLjUKIytehVDNd",
    purchase: "self_serve",
    seatBased: !0,
    emphasis: !0,
    features: [
      "Everything in Free",
      "Redemption stress testing — liquidity-adjusted recoverable value across the book",
      "Multi-wallet portfolios with live gate status",
      "Settlement forensics — what a transaction delivered, not what it requested",
      "Order book integrity — quoted depth against depth that can actually fill",
      "Counterparty provenance — account age and who funded it",
      "Treasury control surface — how few signers can actually move a balance",
      "AMM pool governance — who votes the fee, and who holds the discount",
      "Policy drift and credential expiry alerts",
      "Issuer freeze-rights analysis — know who can immobilise your balance",
      "Authority certificate — a SHA-256 receipt and re-checkable record of who can still freeze, seize or gate an issuance",
      "Counterparty concentration (HHI) across the settlement book",
      "Persistent adjudication ledger — 10,000 verdicts, survives restart",
      "Wallet explorer — every address ever scanned, sortable by risk",
      "Editable policy rule set — your thresholds, not ours",
      "Issuer drift monitor — native alert the moment an issuer freezes you",
      "Incident response — follow stolen value hop by hop past the dust, with every recovery path that exists and a SHA-256 dossier for police and exchanges",
      "Asset recovery suite — forgotten assets valued in XRP at the live best bid, recovery and exposure scans across 25 addresses at once, Personal Guardian on 50 addresses",
      "Scam cluster mapper — the accounts one operation runs, linked by funder, AccountDelete sweeps, vanity endings and shared memos (two hops, 40 accounts)",
      "5,000 API verifications included",
      "Priority support"
    ],
    grants: [
      "console",
      "gate",
      "agent",
      "export",
      "portfolios",
      "alerts",
      "receipt_anchoring",
      "priority_support",
      "authority_certificate",
      // Pro is sold "5,000 API verifications included" and the verify
      // function publishes a 50 req/sec limit for this tier. Without
      // this flag every one of those calls answered 403: the quota and
      // the key have to be granted by the same tier, or one of them is
      // a line on a pricing page that nothing honours.
      "compliance_api",
      "incident_response",
      "asset_recovery"
    ]
  },
  {
    id: "institution",
    name: "INSTITUTIONAL",
    audience: "Regulated venues and custodians",
    priceLabel: "$4,000",
    monthlyUsd: 4e3,
    cadence: "per month",
    priceId: "price_1U6U1sGSxPXLjUKI7mCncAIu",
    annualUsd: 4e4,
    annualPriceId: "price_1UHV6AGSxPXLjUKIyxTwSBpO",
    purchase: "contact_sales",
    seatBased: !1,
    features: [
      "Everything in Pro, unlimited seats",
      "Immutable audit log of every adjudication, export and settings change",
      "Bulk portfolio monitoring — unlimited wallets, scheduled stress runs",
      "Recovery and exposure scans across up to 500 addresses in one run, exported for the audit file",
      "Custom alert logic — your own thresholds, expressions and destinations",
      "Issuance surveillance — who holds your paper, and how concentrated",
      "Travel Rule (FATF R.16) scoping across every settlement",
      "Signed audit export — SHA-256 chain-of-custody for examiners",
      "Offline adjudication — run on a segregated network from captured state",
      "Compliance API keys and webhooks",
      "White-label console and reports — your name and colour on the console and on exports",
      "Regulator read-only seats — time-boxed examiner access, every visit logged",
      "100,000 API verifications included",
      "Dedicated onboarding and a named support contact",
      "Invoice, ACH, wire, NET-30 — MSA required"
    ],
    grants: [
      "console",
      "gate",
      "agent",
      "export",
      "portfolios",
      "alerts",
      "receipt_anchoring",
      "priority_support",
      "authority_certificate",
      "compliance_api",
      "webhooks",
      "regulator_seats",
      "white_label",
      "sla",
      "sso",
      "audit_log",
      "bulk_monitoring",
      "custom_alert_logic",
      "incident_response",
      "asset_recovery",
      "proof_of_reserves",
      "threat_registry",
      "issuance_surveillance"
    ]
  },
  {
    id: "enterprise",
    name: "ENTERPRISE",
    audience: "Institutional teams operating at scale",
    priceLabel: "$10,000",
    monthlyUsd: 1e4,
    cadence: "per month",
    // No Stripe price exists yet: contract tiers are invoiced per deal.
    priceId: null,
    annualUsd: 12e4,
    annualPriceId: null,
    purchase: "contact_sales",
    seatBased: !1,
    emphasis: !0,
    features: [
      "Everything in Institutional",
      "Deposit screening: partial payments, counterfeit tokens, phishing dust, address poisoning, OFAC-listed senders and three-hop source of funds, before you credit",
      "Embeddable screening widget for your own site: address verification against poisoning, sanctions and deposit status",
      "Forensic trace — five hops deep, 1,000 transactions an account, straight into an organization investigation case",
      "Forensic cluster mapping — four hops and 200 accounts per scam operation, opened as an investigation case",
      "Asset passports and issuer intelligence at institutional scope",
      "Portfolio monitoring, counterparty and liquidity intelligence",
      "Deterministic policy engine, adjudication and decision history",
      "Evidence records, hashes, audit exports and review workflow",
      "Institutional API, scoped keys and webhooks",
      "Dedicated environment (coming soon)",
      "Architecture review and named implementation planning"
    ],
    grants: [
      "console",
      "gate",
      "agent",
      "export",
      "portfolios",
      "alerts",
      "receipt_anchoring",
      "priority_support",
      "authority_certificate",
      "compliance_api",
      "webhooks",
      "regulator_seats",
      "white_label",
      "sla",
      "sso",
      "audit_log",
      "bulk_monitoring",
      "custom_alert_logic",
      "asset_passports",
      "dedicated_environment",
      "deposit_screening",
      "embedded_delivery",
      "incident_response",
      "forensic_trace",
      "asset_recovery",
      "proof_of_reserves",
      "threat_registry",
      "issuance_surveillance",
      "customer_protection",
      "withdrawal_screening",
      "market_surveillance"
    ]
  },
  {
    id: "strategic",
    name: "STRATEGIC INFRASTRUCTURE",
    audience: "Institutions building their own XRPL intelligence layer",
    priceLabel: "$20,833",
    // $250,000 a year divided by twelve, rounded to the dollar.
    monthlyUsd: 20833,
    cadence: "per month",
    // No Stripe price exists yet: contract tiers are invoiced per deal.
    priceId: null,
    annualUsd: 25e4,
    annualPriceId: null,
    purchase: "contact_sales",
    seatBased: !1,
    features: [
      "Everything in Enterprise",
      "High-volume API capacity and contracted burst limits",
      "XRPL event feeds: watched accounts read every minute, signed webhooks, JSON/NDJSON feed and history API",
      "Custom export schemas, bulk export and event retention you set",
      "Security Guardian — signed security_alert webhooks the minute a watched account's keys change or it is deleted, and one-click watching of a theft trail or a whole scam cluster",
      "Architecture review before commitment",
      "Scope documented against the integration"
    ],
    grants: [
      "console",
      "gate",
      "agent",
      "export",
      "portfolios",
      "alerts",
      "receipt_anchoring",
      "priority_support",
      "authority_certificate",
      "compliance_api",
      "webhooks",
      "regulator_seats",
      "white_label",
      "sla",
      "sso",
      "audit_log",
      "bulk_monitoring",
      "custom_alert_logic",
      "asset_passports",
      "dedicated_environment",
      "deposit_screening",
      "embedded_delivery",
      "event_feeds",
      "custom_schemas",
      "incident_response",
      "forensic_trace",
      "security_guardian",
      "asset_recovery",
      "proof_of_reserves",
      "threat_registry",
      "issuance_surveillance",
      "customer_protection",
      "withdrawal_screening",
      "market_surveillance",
      "protection_monitoring",
      "phishing_feed"
    ]
  }
], te = [{ name: "Overview", plan: "Free", summary: "what NOSHASHI is and what it reads." }, { name: "Mission Control", plan: "Free", summary: "live mainnet telemetry, wallet gate, policy rule set." }, { name: "Verification", plan: "Free", summary: "describe a settlement, run it against a domain, get an explainable verdict and a SHA-256 receipt. Nothing is broadcast." }, { name: "Credentials", plan: "Free", summary: "XLS-70 credentials held by the wallet and the real mainnet domains they admit it to; a counterparty's credentials (who vouched, expiry); an issuer register (issued, not accepted, expiring, expired), each exportable to CSV." }, { name: "Domain Grid", plan: "Free", summary: "every XLS-80 permissioned domain on mainnet (from a sweep of the whole ledger), read live by domain ID or owner, and an admission check of any counterparty saved with its ledger index and SHA-256." }, { name: "Audit Trail", plan: "Free", summary: "any account's validated history with delivered amounts, destination tags, memos and partial payments; every counterparty screened against the OFAC SDN list and the scam registry; exported as CSV with a SHA-256 manifest." }, { name: "NOSHX", plan: "Free", summary: "this assistant, NOSHASHI's agent. It reads the live ledger with read-only tools (authority, order book, settlement, control surface, provenance, pools, issuance, address check, claims, NFT rights, ledger status), each gated like its screen, answers questions about NOSHASHI itself from the product's own pages (features, screens, plans, docs, trust, legal), and by default runs on NOSHX Core, NOSHASHI's own engine, which uses no language model: it plans from the question, runs the readers and writes the answer itself. A language model can be added (the trained NOSHX model through Ollama, or a hosted one), with optional failover back to Core and a deep reasoning switch. It has an Observer that reads the wallets you name from validated mainnet on an interval and records what changed (freezes, balances, credentials, issuer powers) by fixed rules, and a one-click issuer investigation that reads an issuer's authority certificate and obligations and hands the findings to this assistant." }, { name: "Portfolio & Radar", plan: "Desk", summary: "multi-wallet surveillance and the compliance radar." }, { name: "Exposure Analysis", plan: "Desk", summary: "issuer freeze rights, Travel Rule scope, counterparty concentration." }, { name: "Ledger & Policy", plan: "Desk", summary: "local adjudication history, evidence chain and receipt verification, investigations (cases a person opens on a verdict, with notes and a written resolution; a resolution never changes the verdict), the versioned institutional policy (drafts, simulation, activation, audit trail), policy simulation, SHA-256 evidence export." }, { name: "Check an Address", plan: "Free", summary: "read what the ledger publishes about any account." }, { name: "Token Rights", plan: "Free", summary: "what the issuer of an NFT can still do to it after someone owns it — destroy it (lsfBurnable), rewrite what its URI points at (lsfMutable), block resale entirely, or take a cut of every transfer. All of it is encoded in the NFTokenID itself and decoded offline, so no server is asked and none can answer wrongly." }, { name: "Inbox", plan: "Free", summary: "every check a stranger has addressed to an account, and whether the token each one offers has ever been issued by anyone. A currency code is not a name anyone owns — any account can issue a token called USDT — so an unsolicited claim for a large round sum from an issuer with no obligations is impersonation, not money. Receiving one costs nothing and cannot move funds." }, { name: "Ledger Sync", plan: "Free", summary: "four public XRPL nodes queried and compared, with disagreement between them treated as the reading." }, { name: "Learn", plan: "Free", summary: "short animated explainers." }, { name: "Settlement", plan: "Desk", summary: "what a transaction actually DELIVERED against what it requested. A partial payment can return tesSUCCESS having delivered a fraction of the stated amount; this is the screen for that question." }, { name: "Ledger Garden", plan: "Desk", summary: "walk the ledger's relationships one validated read at a time — an issuer's assets, an asset's holders (from the first 200 of the issuer's trust lines, in ledger order; Issuance walks them all), an account's holdings and recent transactions, a transaction's settlement evidence — then hand the whole path to this agent as a question." }, { name: "Provenance", plan: "Desk", summary: "how long an account has existed and who sent it its first XRP. Note the sequence number is not a transaction count on modern accounts." }, { name: "Control Surface", plan: "Desk", summary: "how few signers can actually move a treasury, whether the master key bypasses the quorum, and how much balance is locked rather than spendable." }, { name: "Order Book", plan: "Desk", summary: "how much of an order book's quoted depth is backed by an owner who still holds the asset. An offer rests whether or not its owner kept the funds, and nothing removes it until someone tries to cross it — on some mainnet books over 90% of the visible depth cannot fill." }, { name: "Pool Governance", plan: "Desk", summary: "who votes an AMM's trading fee, on what share of the liquidity, and who holds the discounted auction slot." }, { name: "Issuance", plan: "Institution", summary: "holder concentration and enforcement history for an issuer, from the issuer's side." }, { name: "Authority Certificate", plan: "Desk", summary: "what authority an issuer has kept over an asset it issued — whether it can freeze a holder, whether it gave that power up irrevocably (lsfNoFreeze cannot be cleared once set), whether the asset is frozen right now, whether holding it needs the issuer's permission, whether one signer reaches the quorum alone, what it charges on a transfer between holders, and how concentrated the supply is. Each answer is a fact at one named ledger index, and the set is digested with SHA-256 so the same reading can be checked again later. It is NOT a score — no number is composited from the checks — and NOT a legal finding: whether an asset is decentralised or is a security is a determination for an agency applying statutory criteria, which this software does not evaluate. If the supply walk is skipped, or trust-line coverage falls below 95%, the concentration check abstains rather than passing." }, { name: "Ledger Watch", plan: "Free", summary: "screens an incoming payment to a deposit address before it is credited, read live from the ledger — it credits what actually arrived (delivered_amount, never the Amount of a partial payment), holds a familiar ticker whose issuer owes nothing as counterfeit, flags dust carrying a link as a phishing lure, notes a missing destination tag, the issuer's freeze and clawback rights, the Travel Rule threshold, and traces who created the sender and who created them, three hops back, against the organization's deny list. Verdicts are clear, review or hold; what could not be read holds the deposit. Deposit addresses and monitored accounts are read by the server every minute; each event goes to the organization's webhooks (xrpl_event, deposit_screened) and to a JSON/NDJSON feed API with a history endpoint; export schemas shape bulk exports and the feed. Requires Enterprise (deposit screening); monitoring any account, event feeds, custom schemas and retention need Strategic." }, { name: "Security Center", plan: "Free", summary: "ACCOUNT CHECK (free) grades any address A to F from who can sign (master key, regular key, signer list and its real quorum), recent key and settings changes, address-poisoning attempts and open doors (NFT offers, checks, payment channels), and writes an unsigned hardening plan the owner signs in their own wallet. SAFE SEND (free) checks a pasted destination against the operator's own address book for lookalikes and against the OFAC list. INCIDENT RESPONSE (Pro+; five hops and a case on Enterprise) follows stolen value through payments and AccountDelete sweeps past dust, says where it is, and rates every recovery path; validated transactions are never reversible. GUARDIAN (Strategic) sends security_alert webhooks when a watched account's keys change or it is deleted." }, { name: "Asset Passport", plan: "Enterprise", summary: "a signed, portable record of an asset’s compliance posture — issuer authority, freeze rights, concentration, domain eligibility — that travels with the asset and can be verified by any counterparty without re-running the checks." }, { name: "Pricing", plan: "Free", summary: "plans, checkout and verification credits." }, { name: "Account", plan: "Free", summary: "subscription, two-factor authentication and API keys." }, { name: "Legal & Accessibility", plan: "Free", summary: "policies, accessibility statement and contact routes." }, { name: "Trust & Security", plan: "Free", summary: "the read-only data path from the ledger to the receipt, what NOSHASHI never does (no keys, custody, signing or broadcast), where data goes, and what it does not claim." }, { name: "Settings", plan: "Free", summary: "appearance, accessibility, wallet address, notifications, launch at login, global shortcut and Keychain storage." }], W = {
  scenes: te
}, se = "https://www.noshashi.app";
function ne() {
  const e = Q.map((s) => ({
    title: `Help › ${s.question}`,
    source: "NOSHX › Support",
    text: `${s.question}
${s.answer}`
  }));
  for (const s of ee)
    e.push({
      title: `Pricing › ${s.name}`,
      source: `${se}/pricing/`,
      text: `${s.name} plan, for ${s.audience}. Price (cost): ${s.priceLabel} ${s.cadence}. Includes: ${s.features.join("; ")}.`
    });
  const t = W.scenes;
  for (let s = 0; s < t.length; s += 6)
    e.push({
      title: "App screens",
      source: "NOSHASHI desktop app",
      text: t.slice(s, s + 6).map((n) => `${n.name} (${n.plan}): ${n.summary}`).join(`
`)
    });
  return e;
}
const ae = new Set(
  "a an and are as at be but by can do does for from has have how i if in is it its me my of on or our so that the their them then there these this to was we what when where which who why will with you your".split(" ")
), oe = {
  sent: "send",
  sending: "send",
  sends: "send",
  paid: "pay",
  paying: "pay",
  bought: "buy",
  sold: "sell",
  held: "hold",
  holding: "hold",
  frozen: "freeze",
  froze: "freeze",
  freezing: "freeze",
  data: "data",
  costs: "cost",
  priced: "price",
  pricing: "price",
  prices: "price"
};
function w(e) {
  return (e.toLowerCase().match(/[a-z0-9][a-z0-9_-]*/g) ?? []).filter((t) => !ae.has(t) && t.length > 1).map((t) => oe[t] ?? (t.length > 4 ? t.replace(/(ies|es|s|ing|ed)$/, (s) => s === "ies" ? "y" : "") : t));
}
function re(e) {
  const t = [], s = [];
  for (const a of e) {
    const c = w(a.title), i = w(a.text), r = /* @__PURE__ */ new Map();
    for (const h of c) r.set(h, (r.get(h) ?? 0) + 2);
    for (const h of i) r.set(h, (r.get(h) ?? 0) + 1);
    t.push(r), s.push(` ${c.join(" ")} ${i.join(" ")} `);
  }
  const n = t.map((a) => [...a.values()].reduce((c, i) => c + i, 0)), o = /* @__PURE__ */ new Map();
  for (const a of t) for (const c of a.keys()) o.set(c, (o.get(c) ?? 0) + 1);
  const d = n.reduce((a, c) => a + c, 0) / Math.max(1, n.length);
  return { passages: e, docs: t, sequences: s, lengths: n, df: o, avg: d };
}
function ie(e, t, s = 5) {
  const n = w(t), o = [...new Set(n)], d = n.slice(1).map((l, u) => ` ${n[u]} ${l} `);
  if (o.length === 0) return [];
  const a = e.passages.length, c = 1.4, i = 0.55, r = (l) => {
    const u = e.df.get(l) ?? 0;
    return Math.log(1 + (a - u + 0.5) / (u + 0.5));
  }, h = [];
  e.docs.forEach((l, u) => {
    let m = 0;
    for (const g of o) {
      const y = l.get(g);
      y && (m += r(g) * y * (c + 1) / (y + c * (1 - i + i * e.lengths[u] / e.avg)));
    }
    for (const g of d)
      if (e.sequences[u].includes(g)) {
        const [y, A] = g.trim().split(" ");
        m += 0.6 * (r(y) + r(A));
      }
    m > 0 && h.push({ ...e.passages[u], score: m * (e.passages[u].weight ?? 1) });
  }), h.sort((l, u) => u.score - l.score);
  const p = /* @__PURE__ */ new Set();
  return h.filter((l) => !p.has(l.title) && p.add(l.title)).slice(0, s);
}
let v = null, G = [];
function de(e) {
  G = e, v = null;
}
function j() {
  return v ?? (v = import("./pages-DRkBIO3k.js").then(({ default: e }) => re([...ne(), ...G, ...e]))), v;
}
function ce() {
  if (v) return;
  const e = () => {
    j();
  };
  typeof requestIdleCallback == "function" ? requestIdleCallback(e, { timeout: 1500 }) : setTimeout(e, 0);
}
async function le(e, t = 5) {
  return ie(await j(), e, t);
}
const he = W.scenes, ue = w("noshashi noshx plan plans need use screen screens help feature which tool tools we our us want get way much many cost price pay"), pe = /\bwhich\b|\bwhat (screen|tool|plan|should)|how (do|can|does|should) (i|we|noshashi)|\bhelp\b|\bneed\b|\buse\b|where (do|can)|feature/i;
function me(e, t = 3) {
  const s = new Set(w(e));
  for (const n of ue) s.delete(n);
  return he.map((n) => {
    const o = w(`${n.name} ${n.name} ${n.summary}`), d = o.filter((a) => s.has(a)).length;
    return { scene: n, score: d / Math.sqrt(o.length + 4) };
  }).filter((n) => n.score > 0.12).sort((n, o) => o.score - n.score).slice(0, t).map((n) => n.scene);
}
function ge(e) {
  return e.replace(/^Q: .*$/m, "").replace(/^A: /m, "").replace(/([.!?])\s+/g, `$1
`).split(/\n+/).map((t) => t.trim()).filter((t) => t.length > 25 && !/^[|·—-]/.test(t));
}
function ye(e, t) {
  if (t.length === 0) return "";
  const s = new Set(w(e)), n = t[0], o = /^(Help ›|Support ›|Learn NOSHASHI › Knowledge check|Pricing ›)/, d = t.slice(0, 2).find((l) => o.test(l.title) && l.score >= n.score * 0.85);
  if (d) {
    let l = d.text.replace(/^Q: .*\nA: /, "");
    return /^(Help|Support) ›/.test(d.title) && (l = l.split(`
`).slice(1).join(`
`) || l), `${l}

Source: ${d.title} · ${d.source}`;
  }
  if (n.title.startsWith("Learn NOSHASHI › Word list")) {
    const l = n.text.split(`
`).find((u) => w(u.split(":")[0]).some((m) => s.has(m)));
    if (l) return `${l}

Source: NOSHASHI word list · ${n.source}`;
  }
  const a = t.slice(0, 3).flatMap(
    (l, u) => ge(l.text).map((m, g) => {
      const y = w(m), A = y.filter((Z) => s.has(Z)).length;
      return { hit: l, sentence: m, position: g, score: A / Math.sqrt(y.length + 1) + (u === 0 ? 0.3 : 0) - g * 0.01 };
    })
  ), c = /* @__PURE__ */ new Set(), i = a.filter((l) => l.score > 0).sort((l, u) => u.score - l.score).filter((l) => {
    const u = l.sentence.toLowerCase().replace(/\s+/g, " ");
    return !c.has(u) && c.add(u);
  }).slice(0, 4);
  if (i.length === 0) return `${n.text.slice(0, 600)}

Source: ${n.title} · ${n.source}`;
  const r = /* @__PURE__ */ new Map();
  for (const l of i) r.set(l.hit, [...r.get(l.hit) ?? [], l]);
  const h = [], p = [];
  for (const [l, u] of r)
    h.push(u.sort((m, g) => m.position - g.position).map((m) => m.sentence).join(" ")), p.push(`${l.title} · ${l.source}`);
  return `${h.join(`

`)}

Source${p.length > 1 ? "s" : ""}: ${p.join("; ")}`;
}
const K = /\br[1-9A-HJ-NP-Za-km-z]{24,34}\b/g, V = /\b[0-9A-Fa-f]{64}\b/g, we = /\b[0-9A-F]{40}\b/g, fe = /\b[A-Z][A-Z0-9]{2}\b/g, be = /* @__PURE__ */ new Set([
  "XRP",
  "AMM",
  "NFT",
  "KYC",
  "AML",
  "API",
  "HHI",
  "UNL",
  "DEX",
  "SSO",
  "CSV",
  "PDF",
  "FAQ",
  "LP",
  "TLS",
  "MAU",
  "CEO",
  "CFO",
  "CTO",
  "ETA",
  "SLA",
  "DPA",
  "MSA",
  "TAG",
  "THE",
  "AND",
  "FOR",
  "YOU",
  "CAN",
  "HOW",
  "WHO",
  "WHY",
  "ARE",
  "NOT",
  "BUT",
  "HUD",
  "GO",
  "OFF",
  "USE",
  "ANY",
  "ALL",
  "OUR",
  "HAS",
  "WAS",
  "RWA",
  "VASP",
  "CASP",
  "SHA",
  "XLS",
  "FATF",
  "OFAC",
  "MICA"
]);
function ke(e) {
  const t = (d) => [...new Set(d)], s = t(e.match(V) ?? []).map((d) => d.toUpperCase()), n = (e.match(we) ?? []).filter((d) => !s.some((a) => a.includes(d))), o = (e.match(fe) ?? []).filter((d) => !be.has(d));
  return {
    addresses: t(e.match(K) ?? []),
    hashes: s,
    currencies: t([...o, ...n])
  };
}
const ve = { certify_authority: "issuer", read_issuance: "issuer", read_pool: "amm_account", surveil_market: "issuer", screen_withdrawal: "destination" }, Se = [
  {
    tool: "certify_authority",
    label: "issuer powers",
    needs: "address",
    words: /freez|frozen|claw ?back|clawback|seiz|issuer (power|control|setting|right|flag)|authority|certif|require ?auth|transfer fee|blackhol|no ?freeze|what can (the|this) issuer|can the issuer/i
  },
  {
    tool: "read_control_surface",
    label: "who controls the account",
    needs: "address",
    words: /signer|multi-?sig|quorum|master key|regular key|who (can|really) (move|control|sign)|who controls|control surface|treasury|reserve|locked|escrow/i
  },
  {
    tool: "read_provenance",
    label: "where the account came from",
    needs: "address",
    words: /provenance|how old|account age|\bage\b|first fund|funded (it|by|this)|who funded|where .*(come|came) from|new account|created|history of (the|this) account/i
  },
  {
    tool: "read_issuance",
    label: "supply and holders",
    needs: "address",
    words: /holders?\b|supply|issuance|obligation|concentrat|circulat|largest holder|who holds|outstanding/i
  },
  {
    tool: "read_claims",
    label: "tokens sent to the account",
    needs: "address",
    words: /inbox|claims?\b|airdrop|sent (me|to me|this account)|impersonat|fake token|spam token|scam token|unknown token/i
  },
  {
    tool: "read_pool",
    label: "AMM pool",
    needs: "address",
    words: /\bamm\b|\bpool\b|lp token|auction slot|fee vote|liquidity pool/i
  },
  {
    tool: "read_book",
    label: "order-book depth",
    needs: "book",
    words: /depth|liquid|order ?book|\bbook\b|\bexit\b|sell|slippage|spread|unfunded|\bfunded\b|listed|could i (get out|exit)|at size|mid price/i
  },
  {
    tool: "read_token_rights",
    label: "NFT rights",
    needs: "hash",
    words: /\bnft\b|nftoken|token ?id|token rights|burnable|royalt/i
  },
  {
    tool: "read_settlement",
    label: "what the transaction delivered",
    needs: "hash",
    words: /deliver|arriv|payment|settle|partial|transaction|\btx\b|\bhash\b|credited|received|what happened/i
  },
  {
    tool: "check_address",
    label: "address check",
    needs: "address",
    words: /sanction|\bofac\b|\bsdn\b|blacklist|\bpay\b|paying|send (to|money|xrp)|safe|scam|legit|trust(worthy)?\b|check (this|the|an|that)? ?(address|account|wallet)|counterparty|risky|who is|is (this|it) (ok|fine|real)|destination tag/i
  },
  {
    tool: "investigate_hack",
    label: "what happened to a drained account",
    needs: "address",
    words: /hack|hacked|stolen|stole|drain|drained|compromis|emptied|scammed|took my|lost my (xrp|funds|money|tokens)|recover (my|the|stolen|lost)|get (it|my (xrp|funds|money)) back|reverse (a|the|my|this) (transaction|payment|transfer)|trace (the|my|where)|where did (it|my|the) (go|xrp|funds|money)/i
  },
  {
    tool: "security_check",
    label: "account security",
    needs: "address",
    words: /secur|protect|harden|safe(ty)? of (my|this|the) (account|wallet)|takeover|take over|regular key|multi-?sig|lock (down|my)|poison|lookalike|attack/i
  },
  {
    tool: "find_stuck_funds",
    label: "XRP the account can get back",
    needs: "address",
    words: /stuck|reclaim|unlock|free (up )?(my |the )?reserve|reserve back|get (back )?(my |the )?reserve|recover(able)? (reserve|xrp|funds)|uncashed|matured|expired (escrow|channel|check)|payment channel|escrow.*(finish|release|claim)|forgotten (xrp|funds)|money (stuck|locked)/i
  },
  {
    tool: "audit_exposure",
    label: "permissions others hold",
    needs: "address",
    words: /exposure|revoke|approval|permission|allowance|who (else )?can (take|pull|spend|move)|open (offers?|checks?|orders?)|standing (offer|order|check)|give ?away|zero[- ]price/i
  },
  {
    tool: "asset_inventory",
    label: "everything the account holds",
    needs: "address",
    words: /inventory|what (else )?(do i|does (it|this account)) (own|hold)|forgotten (assets?|tokens?)|holdings|net worth|worth in xrp|value of (my|this|the|its) (tokens|nfts|assets|holdings)|lp (tokens?|shares?) (i|it) hold/i
  },
  {
    tool: "deposit_help",
    label: "why a deposit did not arrive",
    needs: "hash",
    words: /never arrived|didn'?t arrive|did not arrive|not (arrived|credited)|hasn'?t (arrived|been credited)|missing (deposit|payment)|lost (deposit|payment)|wrong (tag|destination tag|memo)|forgot (the |my )?(destination )?tag|without (a |the )?(destination )?tag|no (destination )?tag|exchange (didn'?t|did not|hasn'?t|won'?t) credit/i
  },
  {
    tool: "map_cluster",
    label: "the operation behind the account",
    needs: "address",
    words: /cluster|same (operator|scammer|gang|group|person|people)|related accounts|linked accounts|other accounts (of|run by|belonging|owned)|scam (network|ring|operation|gang)|who else (is|are)|sock ?puppet|drainer (network|accounts)/i
  },
  {
    tool: "verify_domain",
    label: "whether the claimed domain is real",
    needs: "address",
    words: /\bdomain\b|\.toml\b|xrp-ledger\.toml|really (belong|owned|theirs|from)|official (account|address|wallet)|is (this|it) (really|actually|the real)|genuine|verified (issuer|account)/i
  },
  {
    tool: "drainer_check",
    label: "whether it is being drained now",
    needs: "address",
    words: /being (drained|emptied)|drainer|drain(ing)? (right )?now|dust spray|sprayed|spraying/i
  },
  {
    tool: "emergency_kit",
    label: "the emergency kit",
    needs: "address",
    words: /emergency kit|emergency plan|move everything to (a |my )?cold|sweep (everything|it all) to|(seed|key) (has )?(leaked|been leaked|exposed|been exposed)/i
  },
  {
    tool: "who_is",
    label: "who runs the address",
    needs: "address",
    words: /which exchange|what exchange|who (runs|owns|operates|controls) (this|that|the) (address|account|wallet)|attribut|where did (it|the (xrp|money|funds)) land/i
  },
  {
    tool: "scam_registry",
    label: "the scam registry",
    needs: "address",
    words: /scam registry|registry|been reported|reported (as|for)/i
  },
  {
    tool: "check_link",
    label: "whether the link is spread by drainers",
    needs: "domain",
    words: /phishing|\blink\b|\burl\b|claim (my|the|a|your) (airdrop|gift|reward)|airdrop|giveaway site|is (this|that) (site|website) (safe|legit|real)/i
  },
  {
    tool: "screen_withdrawal",
    label: "the withdrawal screened",
    needs: "address",
    words: /screen (a |the |this )?withdrawal|withdrawal screen|safe to withdraw|withdraw(al)? to\b/i
  },
  {
    tool: "surveil_market",
    label: "manipulation indicators",
    needs: "address",
    words: /manipulat|spoof|wash[- ]trad|layering|fake (volume|depth)|market surveillance|surveil/i
  },
  {
    tool: "ledger_sync",
    label: "server agreement",
    needs: "none",
    words: /\bservers?\b|\bnodes?\b|in sync|disagree|ledger sync|which server/i
  },
  {
    tool: "ledger_status",
    label: "network status",
    needs: "none",
    words: /ledger (index|status|height|number)|latest ledger|current ledger|network (status|fee|busy)|\bfees? (now|right now|today)|reference fee|is the (network|ledger) (up|live|working)/i
  }
], Ae = /noshashi|noshx|\bplans?\b|pricing|price|cost|which screen|how (do|can|should) i|what (is|are|does)|explain|difference between|what does .* mean|travel rule|\bkyc\b|\baml\b|mica|webhook|\bapi\b|examiner|auditor/i, Ie = /\bNSH-?\s?(\d{1,9})\b/gi, I = /self[- ]?repair|\brepair\b|diagnos|troubleshoot|health ?check|not working|isn'?t working|doesn'?t work|stopped working|\bbroken\b|won'?t (load|connect|open|start|sign)|can'?t (connect|sign in|log in|load)|keeps? (disconnect|signing me out|failing)|\bfix (it|the app|this|noshashi|my app|yourself|everything)\b|something('?s| is) wrong|check (the app|everything|my setup)/i, _e = /\b(my|our|open|active|all|pending|unresolved|resolved|recent|customer|support) tickets?\b|\btickets? (queue|inbox|waiting|list)\b|\blist (the |my |all )?tickets\b|\bany tickets\b|\bshow (me )?(the |my )?tickets\b/i, Ee = /\b(open|file|create|raise|start|submit|log) (a |an |new |the )?(support )?(ticket|case with support|support request)\b|\b(contact|tell|email|message) support\b|\breport (a |this |the )?bug\b/i, C = /\b(with|attach|include|send) (this|the|a|my)? ?(self-?repair |repair |diagnostic )?(report|diagnostics|results)\b/i;
function P(e, t) {
  const s = e.slice(t);
  return (/^\s*(?::|—|-|,)?\s*(?:saying|say|with|that|and say|telling (?:them|him|her))?\s*[:,]?\s*([\s\S]*)$/i.exec(s)?.[1] ?? "").trim().replace(/^["'“]|["'”]$/g, "").trim();
}
function Te(e) {
  const t = [];
  let s = e;
  const n = [...e.matchAll(Ie)].map((a) => ({ ref: `NSH-${a[1]}`, index: a.index ?? 0, end: (a.index ?? 0) + a[0].length })), o = /\b(reply|respond|write|add|post|answer back|tell (?:them|the customer))(?: to| on| in)?\s+NSH-?\s?(\d{1,9})\b/i.exec(e);
  if (o) {
    const a = P(e, (o.index ?? 0) + o[0].length);
    return a.length >= 10 ? (t.push({ tool: "reply_ticket", input: { ticket: `NSH-${o[2]}`, message: a }, why: "reply to the ticket" }), s = e.slice(0, o.index)) : t.push({ tool: "read_ticket", input: { ticket: `NSH-${o[2]}` }, why: "the ticket to reply to (no message given)" }), { calls: t, rest: s };
  }
  const d = Ee.exec(e);
  if (d) {
    if (C.test(e) || I.test(e))
      return t.push({ tool: "self_repair", input: { open_ticket: !0 }, why: "repair, then open a ticket with the report" }), { calls: t, rest: "" };
    const a = P(e, (d.index ?? 0) + d[0].length).replace(/^(about|for|regarding|because|that)\s+/i, "");
    if (a.length >= 10) {
      const c = (a.split(/[.!?](?:\s|$)|\n/)[0] ?? a).trim().slice(0, 100);
      return t.push({ tool: "open_ticket", input: { subject: c.length >= 4 ? c : a.slice(0, 100), body: a }, why: "open a support ticket" }), { calls: t, rest: e.slice(0, d.index) };
    }
    return { calls: t, rest: "", note: "To open a ticket, say what happened after it, for example: open a ticket: the Ledger Watch tab shows no events since this morning." };
  }
  for (const { ref: a } of n) {
    const c = e;
    /\b(re-?open|not (solved|fixed|resolved))\b/i.test(c) ? t.push({ tool: "set_ticket_status", input: { ticket: a, status: "open" }, why: "reopen the ticket" }) : /\b(close|resolve|mark (it |this )?(as )?(resolved|solved|done|closed)|it'?s (solved|fixed))\b/i.test(c) ? t.push({ tool: "set_ticket_status", input: { ticket: a, status: "resolved" }, why: "resolve the ticket" }) : /\bmark (it |this )?(as )?answered\b/i.test(c) ? t.push({ tool: "set_ticket_status", input: { ticket: a, status: "answered" }, why: "mark the ticket answered" }) : /\b(answer|draft|suggest)\b/i.test(c) ? t.push({ tool: "answer_ticket", input: { ticket: a, send: /\b(send|post|and reply|submit) (it|that|this|the (draft|answer|reply))?\b|\band send\b/i.test(c) }, why: "answer the ticket from NOSHASHI's pages" }) : I.test(c) || C.test(c) ? t.push({ tool: "self_repair", input: { post_to_ticket: a }, why: "repair and post the report to the ticket" }) : t.push({ tool: "read_ticket", input: { ticket: a }, why: "read the ticket" });
  }
  if (n.length) return { calls: t, rest: n.reduceRight((a, c) => a.slice(0, c.index) + a.slice(c.end), e) };
  if (_e.test(e)) {
    const a = /\bresolved\b|\bclosed\b/i.test(e) && !/unresolved/i.test(e) ? "resolved" : /\ball\b/i.test(e) ? "any" : "active";
    return t.push({ tool: "list_tickets", input: { status: a }, why: "the support tickets" }), { calls: t, rest: "" };
  }
  return I.test(e) && t.push({ tool: "self_repair", input: {}, why: "check and repair the app" }), { calls: t, rest: s };
}
function Ne(e) {
  const t = e.indexOf("{"), s = e.lastIndexOf("}");
  if (t >= 0 && s > t) {
    const o = e.slice(t, s + 1);
    if (/"TransactionType"\s*:/.test(o)) return o;
  }
  const n = /\b12[0-9A-Fa-f]{98,}\b/.exec(e);
  return n ? n[0] : null;
}
const L = /\b((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})\b/gi;
function xe(e, t = {}) {
  const s = t.tickets ? Te(e) : { calls: [], rest: e };
  e = s.rest;
  const n = [...s.calls], o = (i) => {
    n.some((r) => r.tool === i.tool && JSON.stringify(r.input) === JSON.stringify(i.input)) || n.push(i);
  }, d = Ne(e);
  d && (o({ tool: "explain_transaction", input: { transaction: d }, why: "what the transaction does if signed" }), e = e.replace(d, " "));
  const a = ke(e);
  for (const i of Se)
    if (i.words.test(e)) {
      if (i.tool === "emergency_kit") {
        a.addresses.length >= 2 && o({ tool: i.tool, input: { address: a.addresses[0], cold: a.addresses[1] }, why: i.label });
        continue;
      }
      if (i.needs === "domain") {
        const r = [...e.matchAll(L)].map((h) => h[1].toLowerCase()).filter((h) => !/(^|\.)noshashi\.(com|app)$/.test(h));
        r[0] && o({ tool: i.tool, input: { domain: r[0] }, why: i.label });
        continue;
      }
      if (i.tool === "verify_domain" && a.addresses.length === 0) {
        const r = [...e.replace(/xrp-ledger\.toml/gi, " ").matchAll(L)].map((h) => h[1].toLowerCase()).filter((h) => !/(^|\.)noshashi\.com$/.test(h));
        r[0] && o({ tool: i.tool, input: { domain: r[0] }, why: i.label });
        continue;
      }
      if (i.needs === "address")
        for (const r of a.addresses) o({ tool: i.tool, input: { [ve[i.tool] ?? "address"]: r }, why: i.label });
      else if (i.needs === "hash")
        for (const r of a.hashes)
          o({ tool: i.tool, input: i.tool === "read_token_rights" ? { token_id: r } : { hash: r }, why: i.label });
      else if (i.needs === "book") {
        const r = a.addresses[0];
        for (const h of a.currencies) r && o({ tool: i.tool, input: { currency: h, issuer: r }, why: i.label });
      } else
        o({ tool: i.tool, input: {}, why: i.label });
    }
  if (n.length === 0 && e.trim()) {
    for (const i of a.hashes) o({ tool: "read_settlement", input: { hash: i }, why: "a hash on its own" });
    for (const i of a.addresses) o({ tool: "check_address", input: { address: i }, why: "an address on its own" });
  }
  const c = n.length === 0 && e.trim().length > 0 || s.calls.length === 0 && Ae.test(e.replace(K, " ").replace(V, " "));
  return { calls: n.slice(0, 6), knowledge: c, entities: a, note: s.note };
}
const b = {
  support: "support@noshashi.app",
  institutions: "institutions@noshashi.app",
  security: "security@noshashi.app",
  privacy: "privacy@noshashi.app",
  form: "/contact/"
}, R = [
  {
    id: "what",
    keywords: ["what", "noshashi", "do", "product", "about", "purpose", "explain", "is"],
    q: "What does NOSHASHI do?",
    a: "NOSHASHI reads validated XRP Ledger state and answers two questions from it at the same moment: whether a transfer is permitted under the rules you configured, and whether you could actually exit the position. It returns a GO, HOLD or NO-GO verdict with the evidence attached. It is informational tooling — it never holds, signs or moves an asset.",
    links: [{ label: "The product brief", href: "/brief/" }]
  },
  {
    id: "advice",
    // Deliberately narrow keywords. Anything as generic as "should" or
    // "buy" would pull ordinary questions ("should I download the beta")
    // into a refusal, which is a worse failure than the one it prevents.
    keywords: [
      "worth",
      "predict",
      "prediction",
      "forecast",
      "invest",
      "investing",
      "investment",
      "profit",
      "portfolio",
      "bullish",
      "bearish",
      "moon",
      "pump",
      "dump",
      "hodl",
      "rally",
      "target"
    ],
    q: "Will XRP go up? Should I buy?",
    a: "That is outside what this tool does, and outside what anyone here will tell you. NOSHASHI reports whether a transfer is permitted under the rules you configured and whether you could actually exit the position. It does not forecast a price, and nothing it produces is investment, legal, regulatory or tax advice.",
    links: [{ label: "What it actually does", href: "/brief/" }, { label: "Legal", href: "/legal/" }]
  },
  {
    id: "price",
    keywords: ["price", "pricing", "cost", "costs", "much", "free", "tier", "plan", "plans", "seat", "pay", "expensive", "cheap"],
    q: "What does it cost?",
    a: "The console is free forever, including unlimited GO/HOLD/NO-GO checks, live mainnet telemetry and 10 address checks a month. Pro is $749 per seat per month and adds unlimited address checks, exit-liquidity and freeze-rights analysis, the persistent adjudication ledger and 5,000 API verifications. Institutional is $4,000 a month and adds Travel Rule scoping, SHA-256 audit export, offline adjudication and 100,000 API verifications.",
    links: [{ label: "Full pricing", href: "/pricing/" }]
  },
  {
    id: "rippling-plans",
    keywords: ["rippling", "noripple", "exposure", "limit", "free limit", "quota", "upgrade", "starter", "desk", "institution", "fleet", "batch", "issuer scan", "key", "api key"],
    q: "Which Rippling Exposure API plan fits?",
    a: "The free rippling check allows 12 a minute and 20 a day. Starter is $299 a month: 60 checks a minute with no daily cap, and fleet scans of up to 25 wallets a call, for an exchange or custodian checking its own hot, deposit and treasury wallets. Desk is $1,250 a month: 120 a minute, fleets of up to 100 wallets, and issuer holder scans of up to 500 holders, for a token issuer or a desk watching many accounts. Institution is $3,500 a month: 300 a minute, fleets of up to 250 wallets and scans of up to 2,000 holders per issuer. Every plan is read-only. Keys are issued once the first invoice is paid; annual prepayment is 10% less.",
    links: [{ label: "Compare the plans", href: "/rippling/#plans" }, { label: "Order a plan", href: "mailto:institutions@noshashi.app?subject=Rippling%20Exposure%20API%20plan" }]
  },
  {
    id: "download",
    keywords: ["download", "install", "mac", "macos", "windows", "linux", "dmg", "exe", "deb", "rpm", "appimage", "msi", "platform", "get"],
    q: "How do I download it?",
    a: "Builds for macOS (Apple silicon and Intel), Windows (.exe and .msi) and Linux (.deb, .rpm, .AppImage) are on the download section, produced by GitHub Actions from a public commit. Every artifact lists its SHA-256 so you can verify it before running it.",
    links: [{ label: "Downloads", href: "/#download" }]
  },
  {
    id: "beta",
    keywords: ["beta", "stable", "release", "channel", "production", "ready", "version", "pre-release"],
    q: "Is this production-ready?",
    a: "No — every build on this site is labelled BETA. The 1.x version number does not change the beta status: the binaries are not OS code-signed or notarised yet, and the release pipeline is still being hardened. Treat it as an evaluation build: verify the SHA-256, run it through your own software admission process, and do not make it the sole basis of a decision carrying legal consequence.",
    links: [{ label: "Downloads", href: "/#download" }, { label: "Status", href: "/status/" }]
  },
  {
    id: "unsigned",
    keywords: ["gatekeeper", "smartscreen", "unsigned", "unidentified", "developer", "warn", "blocked", "notarised", "notarized", "signature"],
    q: "macOS or Windows blocks the app — is that expected?",
    a: "Yes. The builds are not code-signed or notarised while the release pipeline is being hardened, so macOS reports an unidentified developer and Windows SmartScreen warns. On macOS, right-click the app and choose Open the first time. Compare the download with the SHA-256 published on the release. A matching hash detects changed bytes against that reference; it does not authenticate the publisher. The in-app updater separately checks minisign signatures against the bundled public key.",
    links: [{ label: "Verify a download", href: "/#download" }]
  },
  {
    id: "verify",
    keywords: ["verify", "hash", "sha256", "sha-256", "checksum", "integrity", "tamper", "authentic"],
    q: "How do I verify a download?",
    a: "Each artifact's SHA-256 is printed next to it. Run `shasum -a 256 <file>` on macOS or Linux, or `certutil -hashfile <file> SHA256` on Windows, and compare. The application also hashes its own running binary under Settings › Binary integrity, on every tier — verifying that we are not malicious is not a paid feature.",
    links: [{ label: "Downloads", href: "/#download" }]
  },
  {
    id: "account",
    keywords: ["account", "sign", "signup", "login", "register", "dashboard", "workspace", "password"],
    q: "Do I need an account?",
    a: "The public web tools, institutional demo and browser workspace need no account. The desktop app can also read public ledger data without one. Paid entitlements and shared organization features use the hosted Supabase account. The Payment Review developer portal is a separate signed-in browser surface; public API reads remain unauthenticated. Password/OTP/TOTP clients exist, but provider configuration and customer onboarding require separate runtime verification. Billing runs through Stripe.",
    links: [{ label: "Security posture", href: "/trust/" }]
  },
  {
    id: "privacy",
    keywords: ["privacy", "data", "telemetry", "analytics", "tracking", "collect", "gdpr", "store", "egress"],
    q: "What data do you collect?",
    a: "Public ledger servers receive the queries you ask them to read. Hosted services keep account, subscription and organization data when you use those features; contact and update forms also transmit the information you submit. AI questions stay local only when you choose a local model; a configured hosted provider receives the attached context. API secrets use the OS keychain, and typefaces are self-hosted.",
    links: [{ label: "Security posture", href: "/trust/" }, { label: "Legal", href: "/legal/" }]
  },
  {
    id: "custody",
    keywords: ["custody", "funds", "wallet", "sign", "transaction", "broadcast", "hold", "money", "safe"],
    q: "Can it move my funds?",
    a: "No, and it cannot be made to. NOSHASHI has no signing path and no custody: it reads ledger state and reports on it. It is not a bank, broker-dealer, money services business, money transmitter, qualified custodian or registered investment adviser, and nothing it produces is legal, regulatory, tax or investment advice.",
    links: [{ label: "Legal", href: "/legal/" }]
  },
  {
    id: "which-plan",
    // Mirrors each plan's audience and price in src/lib/billing/catalog.ts;
    // src/site/__tests__/noshx-web.test.ts fails if they drift apart.
    keywords: ["which", "plan", "right", "choose", "suit", "custodian", "custodians", "exchange", "venue", "desk", "fund", "team", "institution", "bank"],
    q: "Which plan is right for me?",
    a: "Free is for individuals and single desks. Pro ($749 per seat per month) is for trading desks and funds. Institutional ($4,000 a month) is for regulated venues and custodians. Enterprise ($10,000 a month, $120,000 a year) is for institutional teams operating at scale. Strategic Infrastructure ($20,833 a month, $250,000 a year) is for institutions building their own XRPL intelligence layer. The pricing page lists what each one includes.",
    links: [{ label: "Compare plans", href: "/pricing/" }]
  },
  {
    id: "billing",
    keywords: ["refund", "cancel", "billing", "invoice", "stripe", "card", "renew", "charge", "payment", "unsubscribe", "subscription", "subscribe"],
    q: "How do billing, cancellation and refunds work?",
    a: "Payments run entirely through Stripe — no card data ever reaches NOSHASHI. Subscriptions renew automatically until cancelled and can be cancelled at any time, taking effect at the end of the period already paid for. A first charge is fully refundable within 14 days if no paid capability was used.",
    links: [{ label: "Pricing", href: "/pricing/" }]
  },
  {
    id: "pro",
    keywords: ["pro", "upgrade", "unlock", "exit", "liquidity", "freeze", "concentration", "api", "webhook", "institutional", "enterprise"],
    q: "What do the paid tiers add?",
    a: "Pro adds unlimited address checks, exit-liquidity analysis (freeze risk × depth × concentration), settlement forensics, order-book integrity, counterparty provenance, issuer freeze-rights and XLS-77 deep-freeze analysis, a 10,000-verdict persistent ledger and 5,000 API verifications. Institutional adds issuance surveillance, Travel Rule (FATF R.16) scoping, audit export with a SHA-256 digest (not a digital signature), offline adjudication on segregated networks, and regulator read-only seats.",
    links: [{ label: "Compare tiers", href: "/pricing/" }]
  },
  {
    id: "network",
    keywords: ["xrpl", "xrp", "ledger", "mainnet", "testnet", "network", "node", "rippled", "chain"],
    q: "Which network does it read?",
    a: "Production investigations read XRPL mainnet from public servers. The Academy separately offers testnet practice. The Network view compares servers, but ordinary analysis reads do not independently verify validator signatures or ledger proofs; NOSHASHI trusts the public servers it reads.",
    links: [{ label: "Free tools", href: "/#public" }]
  },
  {
    id: "news",
    keywords: ["news", "headlines", "feed", "market", "latest", "happening", "story"],
    q: "Where do the headlines come from?",
    a: "The newsroom merges three public RSS feeds — Google News, Cointelegraph's XRP tag and CoinDesk — server-side, de-duplicates them and stamps each with its publisher and age. Headlines are reproduced as a title and a link back to the publisher. They are news, not a NOSHASHI reading, and no verdict is implied by anything appearing there.",
    links: [{ label: "Newsroom", href: "/news/" }]
  },
  {
    id: "coming-soon",
    keywords: ["sla", "uptime", "availability", "guarantee", "sso", "saml", "oidc", "scim", "sign-on", "dedicated", "environment", "isolated", "coming"],
    q: "Is there an uptime SLA, single sign-on or a dedicated environment?",
    a: "Not yet. All three are coming soon and are marked that way on the pricing page. No plan includes an uptime SLA today, and NOSHASHI does not promise an uptime figure. The app has email/password account features; the public tools and browser workspace need no account. SAML/OIDC/SCIM and dedicated environments are planned, not capabilities supplied by an existing contract or entitlement flag.",
    links: [{ label: "Pricing", href: "/pricing/#compare" }]
  },
  {
    id: "status",
    keywords: ["status", "down", "outage", "maintenance", "incident", "broken", "uptime", "working", "progress", "roadmap", "next", "eta", "soon", "release", "shipping", "timeline", "update"],
    q: "Is something broken, and what are you working on?",
    a: "The status page carries the live board and the mission log — every shipped release, plus any maintenance window or incident. Releases appear there only when CI has actually produced an artifact, so the log is evidence rather than an announcement. The progress page sets out what has shipped and what is next.",
    links: [{ label: "Status", href: "/status/" }, { label: "Progress", href: "/progress/" }]
  },
  {
    id: "source",
    keywords: ["source", "code", "github", "open", "repo", "audit", "test", "review"],
    q: "Can I read the source?",
    a: "Yes. Every build on the download page was produced by CI from a public commit, and the repository includes automated tests for its analysis and trust boundaries. Tests are implementation checks, not an independent security assessment. The repository is public on GitHub.",
    links: [{ label: "GitHub", href: "https://github.com/Ignosha/noshashi" }]
  },
  {
    id: "contact",
    keywords: ["contact", "email", "human", "sales", "talk", "reach", "help", "support", "someone"],
    q: "How do I reach a person?",
    a: `The contact form reaches the team directly. For specific routes: ${b.support} for product support, ${b.institutions} for institutional enquiries, ${b.security} for vulnerability reports and ${b.privacy} for data questions.`,
    links: [{ label: "Contact form", href: "/contact/" }]
  }
], Oe = new Set(
  "a an the is are was were be been do does did can could would should i you it this that of for to in on at by with my your our we us and or if how what when where why not no yes please tell me about".split(" ")
);
function _(e) {
  return String(e || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((t) => t.length > 1 && !Oe.has(t));
}
function He(e) {
  const t = _(e);
  return t.length ? R.map((s) => {
    const n = new Set(s.keywords), o = new Set(_(s.q)), d = new Set(_(s.a));
    let a = 0;
    for (const c of t)
      n.has(c) ? a += 3 : o.has(c) ? a += 2 : d.has(c) ? a += 0.5 : [...n].some((i) => i.startsWith(c) || c.startsWith(i)) && (a += 1.5);
    return { entry: s, score: a };
  }).filter((s) => s.score > 0).sort((s, n) => n.score - s.score) : [];
}
const D = 3;
function Re(e) {
  const t = He(e), s = t[0];
  if (!s || s.score < D)
    return {
      grounded: !1,
      text: "I can answer questions about pricing, downloads and verification, what the paid tiers add, privacy and security posture, billing, and the XRPL data the product reads. I don't have a confident answer to that one — rather than guess, send it to the team and you'll get a real answer.",
      links: [{ label: "Contact the team", href: b.form }],
      matched: t.slice(0, 3).map((o) => o.entry.id)
    };
  const n = t.slice(1, 3).filter((o) => o.score > D * 0.8).map((o) => o.entry.q);
  return {
    grounded: !0,
    text: s.entry.a,
    links: s.entry.links || [],
    related: n,
    matched: [s.entry.id]
  };
}
const F = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz", Ce = /\bs[1-9A-HJ-NP-Za-km-z]{24,34}\b/g;
function Pe(e) {
  const t = [0];
  for (const d of e) {
    const a = F.indexOf(d);
    if (a < 0) return null;
    let c = a;
    for (let i = t.length - 1; i >= 0; i -= 1)
      c += t[i] * 58, t[i] = c & 255, c >>= 8;
    for (; c > 0; )
      t.unshift(c & 255), c >>= 8;
  }
  let s = 0;
  for (; s < e.length && e[s] === F[0]; ) s += 1;
  let n = 0;
  for (; n < t.length && t[n] === 0; ) n += 1;
  const o = new Uint8Array(s + t.length - n);
  return o.set(t.slice(n), s), o;
}
async function Le(e) {
  const t = e.slice(0, e.length - 4), s = await crypto.subtle.digest("SHA-256", t), n = new Uint8Array(await crypto.subtle.digest("SHA-256", s));
  return e.slice(e.length - 4).every((d, a) => d === n[a]);
}
async function De(e) {
  const t = Pe(e);
  if (!t) return !1;
  const s = t.length === 21 && t[0] === 33, n = t.length === 23 && t[0] === 1 && t[1] === 225 && t[2] === 75;
  return !s && !n ? !1 : Le(t);
}
async function Fe(e) {
  for (const t of e.matchAll(Ce))
    if (await De(t[0])) return !0;
  return !1;
}
class Ue extends Error {
  constructor() {
    super(
      "That message contains an XRPL secret seed, so it was not sent. NOSHASHI never needs a seed. Treat this one as exposed: move the funds to a new account and stop using it."
    ), this.name = "SecretInMessageError";
  }
}
const qe = /* @__PURE__ */ new Set(["https://xrplcluster.com", "https://s1.ripple.com:51234", "https://s2.ripple.com:51234", "https://rpc.ankr.com/xrp_mainnet"]), E = /^[A-F0-9]{64}$/, T = (e) => Array.isArray(e) ? "[" + e.map(T).join(",") + "]" : e && typeof e == "object" ? "{" + Object.keys(e).sort().map((t) => JSON.stringify(t) + ":" + T(e[t])).join(",") + "}" : JSON.stringify(e ?? null), U = (e) => typeof e == "string" && /^(0|[1-9][0-9]{0,18})$/.test(e), $e = (e) => typeof e == "string" && e.length <= 128 && /^(0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?$/.test(e);
function q(e) {
  return e === null ? !0 : !e || typeof e != "object" || Array.isArray(e) ? !1 : e.currency === "XRP" ? U(e.drops) && BigInt(e.drops) <= 100000000000000000n : e.mpt_issuance_id ? /^[A-Fa-f0-9]{48}$/.test(e.mpt_issuance_id) && U(e.value) && BigInt(e.value) <= 9223372036854775807n : typeof e.currency == "string" && e.currency.length <= 40 && typeof e.issuer == "string" && $e(e.value);
}
async function Xe(e, t) {
  if (!e || e.schema !== "noshashi.payment-receipt.v1" || e.network !== "XRPL Mainnet" || e.transaction_hash !== t || !E.test(t) || !Number.isSafeInteger(e.ledger_index) || e.ledger_index < 1 || !qe.has(e.source) || !["DELIVERED", "FAILED", "AMOUNT_UNAVAILABLE"].includes(e.status) || !/^(?:tesSUCCESS|tec[A-Z0-9_]+)$/.test(e.transaction_result ?? "") || !q(e.delivered_amount) || !q(e.requested_amount) || ![!0, !1, null].includes(e.partial_payment_flag) || !["LESS", "EXACT", "GREATER", "INCOMPARABLE", "UNKNOWN"].includes(e.amount_comparison) || e.status === "DELIVERED" != (e.transaction_result === "tesSUCCESS" && e.delivered_amount !== null) || e.status === "FAILED" != (e.transaction_result !== "tesSUCCESS") || e.status !== "DELIVERED" && e.delivered_amount !== null || e.amount_comparison !== "UNKNOWN" && (!e.delivered_amount || !e.requested_amount) || e.receipt?.algorithm !== "SHA-256" || !E.test(e.receipt.digest ?? "")) throw new Error("Incomplete or invalid payment evidence.");
  const { receipt: s, ...n } = e, o = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(T(n)));
  if (Array.from(new Uint8Array(o), (a) => a.toString(16).padStart(2, "0")).join("").toUpperCase() !== s.digest) throw new Error("Payment receipt hash does not match.");
  return e;
}
async function ze(e, t = fetch) {
  if (!E.test(e)) throw new Error("A transaction hash is 64 hexadecimal characters.");
  const s = AbortSignal.timeout(1e4), n = await t("/api/v1/payment-receipt?hash=" + encodeURIComponent(e), { credentials: "omit", redirect: "error", cache: "no-store", signal: s, headers: { Accept: "application/json" } }), o = await n.json();
  if (!n.ok) throw new Error(typeof o?.error == "string" ? o.error : "Ledger evidence unavailable.");
  return Xe(o, e);
}
function $(e) {
  if (!e) return "Unavailable";
  if (e.currency === "XRP") {
    const t = e.drops.padStart(7, "0"), s = t.slice(-6).replace(/0+$/, "");
    return t.slice(0, -6) + (s ? "." + s : "") + " XRP";
  }
  return e.mpt_issuance_id ? e.value + " MPT (" + e.mpt_issuance_id + ")" : e.value + " " + e.currency + " (" + e.issuer + ")";
}
function Me(e) {
  return e.status === "FAILED" ? "The validated ledger recorded a failed transaction. No delivered amount is claimed." : e.status === "AMOUNT_UNAVAILABLE" ? "The validated ledger did not provide a usable delivered amount; the requested maximum is not substituted." : e.amount_comparison === "LESS" ? "The delivered amount is less than the requested maximum. Crediting the requested maximum would overstate the delivered amount." : e.amount_comparison === "EXACT" ? "The delivered amount equals the requested maximum." : e.amount_comparison === "GREATER" ? "The recorded delivery exceeds the requested amount; review the evidence before relying on it." : "The delivered metadata is available, but comparison with the requested maximum is unavailable or involves a different asset.";
}
const We = /* @__PURE__ */ new Set(["https://xrplcluster.com", "https://s1.ripple.com:51234", "https://s2.ripple.com:51234", "https://rpc.ankr.com/xrp_mainnet"]), N = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, X = /^[A-F0-9]{64}$/, Ge = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]{1,3})?$/, je = /^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[A-F0-9]{40})$/, x = (e) => Array.isArray(e) ? "[" + e.map(x).join(",") + "]" : e && typeof e == "object" ? "{" + Object.keys(e).sort().map((t) => JSON.stringify(t) + ":" + x(e[t])).join(",") + "}" : JSON.stringify(e ?? null), k = (e, t) => Number.isSafeInteger(e) && e >= 0 && e <= t, z = (e) => e === !0 || e === !1 || e === null;
async function Ke(e, t) {
  if (!e || e.schema !== "noshashi.account-trustlines.v1" || e.network !== "XRPL Mainnet" || e.account !== t || !N.test(t) || !We.has(e.source) || !Number.isSafeInteger(e.ledger_index) || e.ledger_index < 1 || e.ledger_hash !== null && !X.test(e.ledger_hash) || !Number.isFinite(Date.parse(e.observed_at)) || !["PARTIAL", "COMPLETE_TRUSTLINES"].includes(e.coverage) || e.page_limit !== 200 || e.display_limit !== 60 || !k(e.rows_checked, 200) || !k(e.rows_shown, 60) || e.rows_shown !== Math.min(e.rows_checked, 60) || typeof e.additional_page_indicated != "boolean" || e.coverage === "COMPLETE_TRUSTLINES" && (e.additional_page_indicated || e.rows_checked >= 200 || e.rows_shown !== e.rows_checked) || !Array.isArray(e.lines) || e.lines.length !== e.rows_shown || typeof e.scope != "string" || e.peer_controls?.limit !== 4 || !k(e.peer_controls.unique_peers, 60) || !k(e.peer_controls.attempted, 4) || !k(e.peer_controls.verified, e.peer_controls.attempted) || e.peer_controls.attempted > e.peer_controls.unique_peers || e.receipt?.algorithm !== "SHA-256" || !X.test(e.receipt.digest ?? "")) throw new Error("Incomplete trust-line evidence.");
  const s = /* @__PURE__ */ new Set(), n = /* @__PURE__ */ new Set(), o = /* @__PURE__ */ new Set();
  for (const r of e.lines) {
    const h = r?.peer + ":" + r?.currency;
    if (!r || !N.test(r.peer) || r.peer === t || !je.test(r.currency) || r.currency === "XRP" || /^0{40}$/.test(r.currency) || typeof r.balance != "string" || r.balance.length > 129 || !Ge.test(r.balance) || s.has(h) || !z(r.peer_freeze) || !z(r.peer_deep_freeze) || r.peer_controls !== null && (!r.peer_controls || ["no_freeze", "global_freeze", "allow_clawback"].some((p) => typeof r.peer_controls[p] != "boolean"))) throw new Error("Invalid trust-line row.");
    s.add(h), n.add(r.peer), r.peer_controls !== null && o.add(r.peer);
  }
  if (n.size !== e.peer_controls.unique_peers || o.size !== e.peer_controls.verified) throw new Error("Inconsistent peer coverage.");
  const { receipt: d, ...a } = e, c = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x(a)));
  if (Array.from(new Uint8Array(c), (r) => r.toString(16).padStart(2, "0")).join("").toUpperCase() !== d.digest) throw new Error("Trust-line receipt hash does not match.");
  return e;
}
async function Ve(e, t = fetch) {
  if (!N.test(e)) throw new Error("Enter an XRPL classic account.");
  const s = await t("/api/v1/account-trustlines?account=" + encodeURIComponent(e), { credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(1e4), headers: { Accept: "application/json" } }), n = await s.json();
  if (!s.ok) throw new Error(n?.error || "Validated trust-line evidence unavailable.");
  return Ke(n, e);
}
function Ye(e) {
  return e.rows_checked ? (e.coverage === "PARTIAL" ? "Limited trust-line coverage. " : "Validated trust-line page. ") + e.rows_shown + " of " + e.rows_checked + " checked rows shown" + (e.additional_page_indicated ? "; more pages indicated" : "") + ". Native XRP, MPT and off-ledger assets are not covered." : e.coverage === "COMPLETE_TRUSTLINES" ? "The validated response reported no trust lines. This does not cover XRP, MPT or other assets." : "No trust lines were returned in this incomplete page; holdings remain unknown.";
}
const Be = 75e3, Je = 25e3;
function Ze(e, t = Date.now()) {
  const s = e;
  if (!s || s.schema !== "noshashi-ledger-summary-v1" || s.network !== "XRPL" || s.status !== "sampled" || s.source !== "Ankr XRPL" && s.source !== "XRPL Stream") return null;
  const n = s.ledgerIndex, o = s.transactionCount, d = s.closedAt, a = s.sampledAt;
  return typeof n != "number" || !Number.isSafeInteger(n) || n <= 0 || typeof o != "number" || !Number.isSafeInteger(o) || o < 0 || o > 12e3 || typeof d != "number" || !Number.isSafeInteger(d) || d < 9466848e5 || typeof a != "number" || !Number.isSafeInteger(a) || t - a > Je || a - t > 15e3 || t - d > Be || d - t > 15e3 || d - a > 15e3 ? null : { index: n, txnCount: o, closedAt: d, sampledAt: a, source: s.source };
}
const Y = 10, B = "noshashi:web.checks", O = () => {
  const e = /* @__PURE__ */ new Date();
  return `${e.getUTCFullYear()}-${String(e.getUTCMonth() + 1).padStart(2, "0")}`;
};
function Qe() {
  try {
    const e = JSON.parse(localStorage.getItem(B) ?? "null");
    if (e && e.month === O() && typeof e.count == "number" && Number.isFinite(e.count))
      return { month: e.month, count: Math.max(0, e.count) };
  } catch {
  }
  return { month: O(), count: 0 };
}
let J = 0;
function M(e) {
  J = e;
  try {
    localStorage.setItem(B, JSON.stringify({ month: O(), count: e }));
  } catch {
  }
}
const S = () => Math.max(Qe().count, J), H = "Support › ";
de(
  R.map((e) => ({
    title: `${H}${e.q}`,
    source: "noshashi.app support",
    text: `${e.q}
${e.a}`,
    // Written for exactly the questions visitors ask, so they lead a close call.
    weight: 1.25
  }))
);
const f = { label: "Contact the team", href: b.form };
function et(e) {
  const t = /\n\nSources?: ([^\n]+)/.exec(e);
  if (!t) return { body: e, links: [] };
  const s = [];
  let n;
  for (const o of t[1].split("; ")) {
    const d = o.lastIndexOf(" · "), a = d >= 0 ? o.slice(0, d) : o, c = d >= 0 ? o.slice(d + 3) : "";
    a.startsWith(H) && (n = a.slice(H.length));
    const i = /^https:\/\/www\.noshashi\.app(\/[^\s]*)?$/.exec(c);
    if (!i) continue;
    const r = i[1] ?? "/";
    if (s.some((p) => p.href.split("#")[0] === r.split("#")[0])) continue;
    const h = (a.split(" › ").pop() ?? a).replace(/^NOSHASHI — /, "").trim();
    s.push({ label: h.length > 38 ? `${h.slice(0, 36)}…` : h, href: r });
  }
  return { body: e.replace(t[0], ""), links: s.slice(0, 3), support: n };
}
async function tt(e, t) {
  const s = String(e ?? "").trim().slice(0, 600);
  if (!s)
    return { text: "Ask a question about NOSHASHI, or paste an XRPL address, token id or transaction hash.", steps: [], links: [], related: [], source: "none" };
  if (await Fe(s))
    return { text: new Ue().message, steps: [], links: [], related: [], source: "refused" };
  const n = xe(s), o = [];
  if ((n.entities.hashes.length || n.entities.addresses.length) && /(?:private\s*key|wallet\s*seed|passphrase|api\s*key|password|secret)/i.test(s))
    return { text: "Do not enter secret credentials or private keys. NOSHASHI only needs public ledger identifiers.", steps: o, links: [], related: [], source: "refused" };
  const d = n.entities.hashes.length === 1 ? n.entities.hashes[0] : null, a = n.entities.addresses.length === 1 ? n.entities.addresses[0] : null, c = [];
  if (d && c.push({ label: "Single-source payment receipt", href: "/app/payment/?q=" + encodeURIComponent(d) }), a && c.push({ label: "Issuer settings", href: "/app/issuer/?q=" + encodeURIComponent(a) }, { label: "Bounded trust-line check", href: "/app/asset/?q=" + encodeURIComponent(a) }), n.calls.length || n.entities.hashes.length || n.entities.addresses.length) {
    const i = n.calls.length === 1 ? n.calls[0].tool : null, r = (p, l, u) => {
      const m = { reader: p, ok: l, summary: u };
      o.push(m), t?.(m);
    };
    let h = !1;
    try {
      let p = null;
      if (d && !a && i === "read_settlement") {
        const l = await ze(d);
        p = `Ledger ${l.ledger_index} · ${l.source} (one source). ${Me(l)} Requested maximum: ${$(l.requested_amount)}. Delivered: ${$(l.delivered_amount)}. Result: ${l.transaction_result}. This is not independent corroboration or proof of customer credit.`, r("payment receipt", !0, "Derived receipt hash checked");
      } else if (a && !d && i === "asset_inventory") {
        if (S() >= Y) return { text: "The browser's free address check allowance is used. You can review the public tools separately.", steps: o, links: [...c, f], related: [], source: "none" };
        M(S() + 1), h = !0;
        const l = await Ve(a);
        p = `Ledger ${l.ledger_index} · ${l.source} (one source). ${Ye(l)} This is a bounded trust-line reading, not total holdings or an independent check.`, r("trust-line receipt", !0, "Derived receipt hash checked");
      } else if (i === "ledger_status" && !d && !a) {
        const l = await fetch("/api/ledger-summary", { credentials: "omit", mode: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(1e4) }), u = l.ok ? Ze(await l.json()) : null;
        if (!u) throw new Error("ledger sample unavailable");
        p = `Validated ledger ${u.index} · ${u.source} (one sampled source), ${u.txnCount} transactions in that ledger. Closed at ${new Date(u.closedAt).toISOString()}. Not an independent consensus check.`, r("ledger sample", !0, "Fresh validated sample");
      }
      if (p) return { text: p, steps: o, links: [...c, f], related: [], source: "ledger" };
    } catch {
      return h && M(Math.max(0, S() - 1)), r("ledger evidence", !1, "Unavailable or incomplete"), { text: "The configured ledger source could not establish this evidence. No payment, balance or risk conclusion can be drawn. Use the appropriate public read tool or contact the team.", steps: o, links: [...c, f], related: [], source: "none" };
    }
    return c.length || c.push({ label: "Public read tools", href: "/marketplace/" }), { text: "That request needs a separate scoped investigation. The hosted console no longer calls unrestricted public ledger nodes or claims independent verification. Use the corresponding read-only tool below; a link is not a ledger finding.", steps: o, links: [...c, f], related: [], source: "none" };
  }
  try {
    const i = n.knowledge ? await le(s, 5) : [];
    if (!i.length) return { text: Re(s).text, steps: o, links: [f], related: [], source: "none" };
    let r = ye(s, i);
    if (pe.test(s)) {
      const g = me(s);
      g.length && (r += `${r ? `

` : ""}Where in NOSHASHI:
${g.map((y) => `→ ${y.name} (${y.plan}): ${y.summary}`).join(`
`)}`);
    }
    const { body: h, links: p, support: l } = et(r), u = l ? R.find((g) => g.q === l) : void 0, m = [...u?.links ?? [], ...p];
    return { text: h, steps: o, links: m.some((g) => g.href === b.form) ? m.slice(0, 4) : [...m.slice(0, 3), f], related: [], source: u ? "support" : "pages" };
  } catch {
    return { text: "The local support reference could not load. Contact the team directly; your message was not sent.", steps: o, links: [f], related: [], source: "none" };
  }
}
const st = () => Math.max(0, Y - S()), nt = () => ce();
export {
  tt as ask,
  st as checksLeft,
  nt as prewarm,
  et as splitSources
};
