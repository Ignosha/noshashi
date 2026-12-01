import Foundation
import CryptoKit
import Security

/// Fixed addresses and input rules for the Operator add-on: Google, the
/// public NOSHASHI feeds, free web knowledge, AI providers and updates.
/// Pure functions only, so `--native-self-test` exercises every rule.
enum PlusPolicy {
    // Google
    static let googleAuthURL = "https://accounts.google.com/o/oauth2/v2/auth"
    static let googleTokenURL = "https://oauth2.googleapis.com/token"
    static let googleUserInfoURL = "https://openidconnect.googleapis.com/v1/userinfo"
    static let gmailBase = "https://gmail.googleapis.com/gmail/v1/users/me"
    static let calendarEventsURL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
    /// Read-only calendar and mail, plus compose (drafts only; the app never calls send).
    static let googleScopes = [
        "openid", "email",
        "https://www.googleapis.com/auth/calendar.readonly",
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.compose",
    ]
    /// Conversations worth showing: recent inbox, without newsletters and social mail.
    static let outreachQuery = "in:inbox newer_than:14d -category:promotions -category:social -category:updates -category:forums"

    // Public feeds and free knowledge
    static let newsURL = "https://www.noshashi.app/api/xrp-news?limit=12"
    static let updatesURL = "https://www.noshashi.app/api/project-feed"
    static let wikipediaSearch = "https://en.wikipedia.org/w/api.php"
    static let wikipediaSummary = "https://en.wikipedia.org/api/rest_v1/page/summary/"
    static let duckDuckGo = "https://api.duckduckgo.com/"
    static let userAgent = "NOSHASHI-Operator-Mac/0.2 (+https://www.noshashi.app)"

    // AI providers: all speak OpenAI chat completions; every one has a free option.
    static let aiEndpoints: [String: String] = [
        "groq": "https://api.groq.com/openai/v1/chat/completions",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        "ollama": "http://localhost:11434/v1/chat/completions",
    ]
    static let aiNeedsKey: Set<String> = ["groq", "gemini", "openrouter"]

    // Updates
    static let releasesURL = "https://api.github.com/repos/Ignosha/noshashi/releases?per_page=30"
    static let releaseTagPrefix = "operator-v"
    static let updateHosts: Set<String> = ["api.github.com", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com", "github-releases.githubusercontent.com"]
    static let maxUpdateBytes = 80 * 1_048_576

    // Coder
    static let coderSkipDirs: Set<String> = [".git", "node_modules", ".build", "build", "dist", "DerivedData", ".next", "target", "Pods", ".venv", "venv", "__pycache__", ".turbo", ".cache", ".gradle", "vendor"]
    static let coderMaxRead = 300_000
    static let coderMaxOutput = 60_000

    /// A path the Coder may touch: relative, inside the chosen folder after
    /// every symlink is resolved, including in the parts that do not exist yet.
    static func coderPath(root: String, relative: String) -> URL? {
        guard relative.utf8.count <= 1024, relative.isEmpty || singleLine(relative), !relative.hasPrefix("/"), !relative.hasPrefix("~") else { return nil }
        let base = URL(fileURLWithPath: root, isDirectory: true).standardizedFileURL.resolvingSymlinksInPath()
        var existing = relative.isEmpty ? base : base.appendingPathComponent(relative).standardizedFileURL
        var missing: [String] = []
        let fm = FileManager.default
        while !fm.fileExists(atPath: existing.path) && existing.pathComponents.count > 1 {
            missing.insert(existing.lastPathComponent, at: 0)
            existing.deleteLastPathComponent()
        }
        var target = existing.resolvingSymlinksInPath()
        for part in missing {
            guard part != ".." && part != "." else { return nil }
            target.appendPathComponent(part)
        }
        let b = base.path
        guard target.path == b || target.path.hasPrefix(b.hasSuffix("/") ? b : b + "/") else { return nil }
        return target
    }

    /// Writable: inside the folder and never inside a .git directory.
    static func coderWritable(_ url: URL, root: String) -> Bool {
        let base = URL(fileURLWithPath: root, isDirectory: true).standardizedFileURL.resolvingSymlinksInPath().path
        guard url.path != base else { return false }
        return !url.path.dropFirst(base.count).split(separator: "/").contains(".git")
    }

    /// Non-overlapping occurrences of `needle` (by Unicode scalars, as replacement uses).
    static func occurrences(of needle: String, in text: String) -> Int {
        guard !needle.isEmpty else { return 0 }
        return text.components(separatedBy: needle).count - 1
    }

    /// Long output keeps its head and its tail, where errors and summaries are.
    static func clip(_ text: String, max: Int) -> String {
        guard text.count > max else { return text }
        let head = text.prefix(max * 2 / 5)
        let tail = text.suffix(max * 3 / 5)
        return "\(head)\n… [\(text.count - head.count - tail.count) characters cut] …\n\(tail)"
    }

    // Stripe (read-only, restricted keys only)
    static let stripeSubscriptionsURL = "https://api.stripe.com/v1/subscriptions"

    /// Only restricted keys: a full secret key (sk_) could change the account.
    static func validRestrictedStripeKey(_ value: String) -> Bool {
        return singleLine(value) && value.range(of: #"^rk_(live|test)_[A-Za-z0-9]{20,200}$"#, options: .regularExpression) != nil
    }

    static func validStripeID(_ value: String) -> Bool {
        return singleLine(value) && value.range(of: #"^sub_[A-Za-z0-9]{6,80}$"#, options: .regularExpression) != nil
    }

    static func validISODate(_ value: String) -> Bool {
        guard singleLine(value), value.utf8.count <= 40 else { return false }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: value) != nil || ISO8601DateFormatter().date(from: value) != nil
    }

    // MARK: Validation

    /// ICU's "$" also matches before a final newline, so every pattern
    /// check first refuses control characters outright.
    static func singleLine(_ value: String) -> Bool {
        return !value.unicodeScalars.contains { $0.value < 32 || $0.value == 127 }
    }

    /// The OAuth client stamped into Info.plist at build time, if one was:
    /// it makes sign-in one click. Google treats a desktop app's client
    /// secret as not confidential; PKCE protects the exchange.
    static func builtInGoogleClient(_ info: [String: Any]?) -> (id: String, secret: String)? {
        guard let id = info?["NOSHASHIGoogleClientID"] as? String, let secret = info?["NOSHASHIGoogleClientSecret"] as? String,
              validClientID(id), validSecret(secret) else { return nil }
        return (id, secret)
    }

    /// Saved command-bar skills: up to 20, each a short lowercase name and a
    /// prompt of at most 600 characters. Anything else is dropped.
    static func skills(_ list: [[String: Any]]) -> [[String: String]] {
        var seen = Set<String>()
        var out: [[String: String]] = []
        for item in list {
            guard let name = item["name"] as? String, let prompt = item["prompt"] as? String,
                  singleLine(name), name.range(of: #"^[a-z][a-z0-9-]{1,23}$"#, options: .regularExpression) != nil,
                  !prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, prompt.count <= 600, !seen.contains(name) else { continue }
            seen.insert(name)
            out.append(["name": name, "prompt": prompt])
            if out.count == 20 { break }
        }
        return out
    }

    static func validClientID(_ value: String) -> Bool {
        return singleLine(value) && value.utf8.count <= 200 && value.range(of: #"^[0-9]{6,30}-[A-Za-z0-9_]{8,64}\.apps\.googleusercontent\.com$"#, options: .regularExpression) != nil
    }

    static func validSecret(_ value: String) -> Bool {
        return (8...200).contains(value.utf8.count) && value.unicodeScalars.allSatisfy { (33...126).contains($0.value) }
    }

    static func validEmail(_ value: String) -> Bool {
        return singleLine(value) && value.utf8.count <= 320 && value.range(of: #"^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$"#, options: .regularExpression) != nil
    }

    static func validThreadID(_ value: String) -> Bool {
        return (1...64).contains(value.utf8.count) && value.unicodeScalars.allSatisfy { CharacterSet.alphanumerics.contains($0) && $0.isASCII }
    }

    static func validMessageIDHeader(_ value: String) -> Bool {
        return singleLine(value) && value.utf8.count <= 250 && value.range(of: #"^<[^<>\s]{3,248}>$"#, options: .regularExpression) != nil
    }

    static func validReferences(_ value: String) -> Bool {
        return singleLine(value) && value.utf8.count <= 4000 && value.range(of: #"^(<[^<>\s]{3,248}> *)+$"#, options: .regularExpression) != nil
    }

    static func validModel(_ value: String) -> Bool {
        return singleLine(value) && value.range(of: #"^[A-Za-z0-9._:/-]{1,100}$"#, options: .regularExpression) != nil
    }

    static func validAPIKey(_ value: String) -> Bool {
        return (10...300).contains(value.utf8.count) && value.unicodeScalars.allSatisfy { (33...126).contains($0.value) }
    }

    /// Only public https addresses: no credentials, no localhost or local
    /// network names, no IP literals (which could reach this Mac's network).
    static func isPublicHTTPS(_ url: URL?) -> Bool {
        guard let url = url, url.scheme?.lowercased() == "https", url.user == nil, url.password == nil,
              let host = url.host?.lowercased(), !host.isEmpty, host.utf8.count <= 253,
              url.port == nil || url.port == 443 else { return false }
        if host == "localhost" || host.hasSuffix(".localhost") || host.hasSuffix(".local") || host.hasSuffix(".internal") || host.hasSuffix(".lan") || host.hasSuffix(".home.arpa") { return false }
        if host.contains(":") || host.range(of: #"^[0-9.]+$"#, options: .regularExpression) != nil { return false }
        if !host.contains(".") { return false }
        return true
    }

    static func isUpdateHost(_ url: URL?) -> Bool {
        guard let url = url, url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return updateHosts.contains(host)
    }

    // MARK: Gmail drafts

    /// RFC 2047 encoded-word for a UTF-8 header value.
    static func encodeHeader(_ value: String) -> String {
        if value.unicodeScalars.allSatisfy({ $0.isASCII && $0.value >= 32 }) { return value }
        return "=?UTF-8?B?" + Data(value.utf8).base64EncodedString() + "?="
    }

    static func base64URL(_ data: Data) -> String {
        return data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    /// A reply as a raw RFC 2822 message. Throws on anything that could
    /// inject headers or address someone unexpected.
    static func draftMessage(to: String, subject: String, body: String, inReplyTo: String?, references: String?) throws -> String {
        guard validEmail(to) else { throw OperatorFailure("invalid_draft") }
        // singleLine compares Unicode scalars. String.contains("\n") compares
        // Characters, and "\r\n" is one Character, so it would let CRLF through.
        guard !subject.isEmpty, subject.utf8.count <= 600, singleLine(subject) else { throw OperatorFailure("invalid_draft") }
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, body.utf8.count <= 40_000 else { throw OperatorFailure("invalid_draft") }
        var lines = ["To: " + to, "Subject: " + encodeHeader(subject), "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64"]
        if let reply = inReplyTo {
            guard validMessageIDHeader(reply) else { throw OperatorFailure("invalid_draft") }
            lines.append("In-Reply-To: " + reply)
        }
        if let refs = references {
            guard validReferences(refs) else { throw OperatorFailure("invalid_draft") }
            lines.append("References: " + refs.trimmingCharacters(in: .whitespaces))
        }
        let encoded = Data(body.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\n", with: "\r\n").utf8).base64EncodedString(options: [.lineLength76Characters, .endLineWithCarriageReturn, .endLineWithLineFeed])
        return lines.joined(separator: "\r\n") + "\r\n\r\n" + encoded + "\r\n"
    }

    /// The readable part of a message: drop the quoted history below "On … wrote:".
    static func trimQuoted(_ text: String) -> String {
        var kept: [Substring] = []
        for line in text.split(separator: "\n", omittingEmptySubsequences: false) {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix(">") { continue }
            if t.hasPrefix("On ") && t.hasSuffix("wrote:") { break }
            if t.hasPrefix("-----Original Message-----") { break }
            kept.append(line)
        }
        return String(kept.joined(separator: "\n").prefix(20_000))
    }

    static func stripHTML(_ html: String) -> String {
        var s = String(html.prefix(400_000))
        s = s.replacingOccurrences(of: #"<(script|style)[\s\S]*?</\1>"#, with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: #"<br\s*/?>|</p>|</div>"#, with: "\n", options: .regularExpression)
        s = s.replacingOccurrences(of: #"<[^>]+>"#, with: " ", options: .regularExpression)
        for (entity, char) in [("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'")] {
            s = s.replacingOccurrences(of: entity, with: char)
        }
        return s.replacingOccurrences(of: #"[ \t]+"#, with: " ", options: .regularExpression)
    }

    // MARK: Updates

    /// "0.2.41" vs "0.2.9", numerically.
    static func isNewer(build candidate: Int, than current: Int) -> Bool { return candidate > current }

    static func sha256Hex(_ data: Data) -> String {
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    static func validSHA256(_ value: String) -> Bool {
        return value.range(of: #"^[0-9a-f]{64}$"#, options: .regularExpression) != nil
    }

    // MARK: OAuth

    static func randomURLSafe(_ bytes: Int) -> String {
        var data = Data(count: bytes)
        let ok = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
        precondition(ok == errSecSuccess)
        return base64URL(data)
    }

    static func codeChallenge(_ verifier: String) -> String {
        return base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    static func query(_ items: [(String, String)]) -> String {
        var c = URLComponents()
        c.queryItems = items.map { URLQueryItem(name: $0.0, value: $0.1) }
        // Form bodies and query strings must escape "+" too.
        return (c.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B")
    }
}
