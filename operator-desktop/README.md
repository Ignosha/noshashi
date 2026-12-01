# NOSHASHI Operator for Mac

A separate native AppKit/WKWebView control app for the existing private hosted business-development operator. Targets macOS12.0, including Monterey12.7.6, on Intel and Apple Silicon. It uses bundled local UI and native bounded HTTPS networking. It does not require the Node24 local runner, whose prebuilt macOS distribution requires13.5+.

The hosted service continues scheduled work while this app is closed. This client reads the private pipeline and requests existing bounded source/report/billing operations. It does not add an outreach sender, change approval/suppression state, execute public-source instructions, negotiate terms or promise revenue.

Credentials: the owner enters a separate operator token; Keychain stores it. Stripe credentials remain server-side in Cloudflare. No credentials or pipeline data belong in a source commit or installer. Network paths, origins, methods and setup destinations are fixed in native code; redirects, remote WebView navigation and external scripts are denied.

## Build on a Mac

```sh
bash operator-desktop/build-mac.sh
```

Requires Apple's free Xcode Command Line Tools/Xcode for compilation. The standard public-repository GitHub macOS runner also builds the app through `.github/workflows/operator-desktop.yml`. Builds produce a universal `.app`, DMG, app ZIP, compatibility JSON and SHA256SUMS in `operator-desktop/dist`.

`verify-bundle.py` reads actual Mach-O deployment commands for both slices. `--native-self-test` exercises native request/navigation/credential policies without real secrets or Keychain mutation. UI tests cover the message bridge, response handling, untrusted text and bounded loading. A successful build targeting12.0 does not establish testing on physical12.7.6 hardware.

The free evaluation build is ad hoc signed only. It is not Developer ID signed or notarized; `INSTALL.md` explains Monterey's per-app Open workflow. No paid Apple credentials or new signing subscription is provisioned. This app has no auto-updater and does not replace the main NOSHASHI desktop app.

## Today, voice, leads ledger and menu bar (0.2)

The desk keeps its existing sections and adds, in the same style:

- **Today** — a board with the voice orb, your next meeting, outreach replies waiting on you, the pipeline as a ruled bar with split-flap stage codes, the latest XRP headline and the latest NOSHASHI update.
- **Leads ledger** — the hosted pipeline by stage, and every Gmail conversation from your outreach (threads you wrote in) with who, company, subject, and whether it is waiting on you. Read a message aloud or draft a reply from any row.
- **News & updates** — the NOSHASHI newsroom's XRP headlines and NOSHASHI releases.
- **Voice** — a Siri-style orb. Speak (on-device speech recognition) or type. The Mac's own voice answers, with the caption brightening as it speaks.
- **Menu bar** — the NOSHASHI ring in the menu bar opens a compact panel: voice, meetings, who is waiting, pipeline, headline. Closing the window keeps the Operator there.
- **Your brief when you come back** — after the Mac wakes or you log in (at most every 90 minutes, 6:00–22:00), the Operator reads your meetings and outreach replies aloud. Turn it off in Voice & accounts.

### Built-in AI (free) and its safeguards

Pick a provider in **Voice & accounts → Built-in AI**: Groq, Google Gemini or OpenRouter (each has a free API key), or Ollama on this Mac (nothing leaves it). With a model set, every request goes to it with the Operator's tools: calendar, outreach, read a message, draft a reply, pipeline, review queue, newsroom, NOSHASHI updates, NOSHX (NOSHASHI's own engine, which reads the live XRP Ledger), free web search (Wikipedia and DuckDuckGo) and reading the pages it finds. Without one, NOSHX Core answers.

Safeguards (`web/src/guard.ts`):

- Requests to do something illegal, deceptive or harmful (fraud, phishing, fake documents, harassment, impersonation, spam or bulk mail, market manipulation, evading sanctions or KYC, hacking), to move money, or to handle passwords, seed phrases or keys are declined before any model sees them. The same rules are in the model's instructions.
- Each request may use each tool only a few times (three drafts, four web pages…) within six rounds.
- Anything with an effect outside the screen waits for you: a reply is a draft you review and save to Gmail yourself, and running a research check, the founder report or a Stripe refresh needs your **Approve**. Nothing in the app can send email.
- Email and web text reach the model labelled as untrusted data. Every tool call is listed in the activity log.

API keys and Google tokens live in this Mac's Keychain. Emails the AI reads are sent to the provider you chose; use Ollama to keep everything local.

### One-time setup

1. **Google** (free): in Google Cloud Console create a project, enable the Gmail API and Google Calendar API, set up the OAuth consent screen (External, add yourself as a test user), and create an OAuth client ID of type *Desktop app*. Paste its client ID and secret in Voice & accounts and sign in in your browser. Scopes: calendar read-only, Gmail read-only, Gmail compose (drafts). While the consent screen is in Testing, Google asks you to sign in again every 7 days.
2. **AI** (free): create a key at console.groq.com, aistudio.google.com or openrouter.ai, or install Ollama and run `ollama pull llama3.2`.
3. **Microphone and Speech Recognition**: macOS asks the first time you press Speak.

### Updates

Every merge to `main` that changes `operator-desktop/` is built by `.github/workflows/operator-desktop.yml` and published as a release tagged `operator-v0.2.<run>` with `operator-update.json`. The installed app checks those releases at launch and every six hours, downloads a newer build in the background, verifies its SHA-256, bundle identifier, build number and code signature, and installs it when you quit (or press **Restart to update**). Install the first copy from the DMG into Applications; from then on it updates itself. Turn automatic updates off in Voice & accounts.

### Building

`build-mac.sh` builds the add-on from `web/` first (`npm ci` at the repository root once), then the app. The add-on's logic tests run in the repository suite (`tests/operator-desktop.test.js`); `--native-self-test` covers the native policies. Third-party notices: `THIRD_PARTY.md` (Bencho sounds, Kokonut UI split-flap, both MIT).
