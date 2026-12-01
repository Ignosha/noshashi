import AppKit
import Foundation
import WebKit

/// Every add-on action the pages can ask for, and the events the app
/// pushes back. Each page's OperatorBridge forwards actions it does not
/// own to `handle`. Inputs are checked here again: the pages are trusted
/// bundle files, but nothing they send is assumed well-formed.
@MainActor
final class PlusServices {
    static let shared = PlusServices()

    nonisolated static let actions: Set<String> = [
        "google-status", "google-connect", "google-signin", "google-disconnect", "calendar-today", "gmail-outreach", "gmail-message", "gmail-draft",
        "feed-news", "feed-updates", "open-link", "speak", "speak-stop", "listen-start", "listen-stop", "prefs-get", "prefs-set",
        "brief-done", "show-main-window", "ai-config-get", "ai-config-set", "ai-chat", "web-search", "web-read",
        "update-status", "update-check", "update-install",
        "coder-matches-run", "github-config", "github-configure", "github-page",
        "watch-status", "watch-enable", "watch-account",
        "outreach-read", "outreach-choose", "outreach-record",
        "digest-status", "digest-enable", "digest-build", "digest-connect", "digest-add",
        "memory-get", "memory-set",
        "revenue-history", "revenue-record", "stripe-config-get", "stripe-config-set", "stripe-metrics",
        "coder-status", "coder-open", "coder-close", "coder-list", "coder-read", "coder-search", "coder-write", "coder-edit", "coder-run", "coder-diff",
    ]

    /// Pages that receive events, each with the document it must be showing.
    private var pages: [(view: WeakWebView, trusted: URL, menubar: Bool)] = []
    var showMainWindow: () -> Void = {}
    var onPrefsChanged: () -> Void = {}

    init() {
        Voice.shared.emit = { [weak self] e in self?.broadcast(e) }
        Updater.shared.emit = { [weak self] e in self?.broadcast(e) }
    }

    func register(_ view: WKWebView, trusted: URL, menubar: Bool) {
        pages.removeAll { $0.view.value == nil }
        pages.append((WeakWebView(view), trusted, menubar))
    }

    func broadcast(_ event: [String: Any], menubarOnly: Bool = false) {
        guard let json = try? OperatorPolicy.replyJSON(event) else { return }
        for page in pages where !menubarOnly || page.menubar {
            guard let view = page.view.value, OperatorPolicy.isTrustedDocument(view.url, trusted: page.trusted) else { continue }
            view.evaluateJavaScript("if (typeof window.operatorEvent === 'function') { window.operatorEvent(" + json + "); }") { _, _ in }
        }
    }

    // MARK: Preferences

    var briefOnWake: Bool { UserDefaults.standard.object(forKey: "briefOnWake") as? Bool ?? true }
    var lastBrief: Date? {
        get { UserDefaults.standard.object(forKey: "lastBrief") as? Date }
        set { UserDefaults.standard.set(newValue, forKey: "lastBrief") }
    }

    private func prefs() -> [String: Any] {
        return ["skills": PlusPolicy.skills(UserDefaults.standard.array(forKey:"operatorSkills") as? [[String:Any]] ?? []), "briefOnWake": briefOnWake, "sounds": UserDefaults.standard.object(forKey: "sounds") as? Bool ?? true, "autoUpdate": Updater.shared.automatic]
    }

    // MARK: Dispatch

    func handle(_ action: String, _ p: [String: Any]) async throws -> [String: Any] {
        switch action {
        case "google-status": return GoogleAccount.shared.status()
        case "google-connect":
            let result = try await GoogleAccount.shared.connect(clientID: (p["clientId"] as? String ?? "").trimmingCharacters(in: .whitespaces),
                                                                secret: (p["clientSecret"] as? String ?? "").trimmingCharacters(in: .whitespaces))
            broadcast(["type": "google", "connected": true])
            return result
        case "google-signin":
            let result = try await GoogleAccount.shared.signIn()
            broadcast(["type": "google", "connected": true])
            return result
        case "google-disconnect":
            GoogleAccount.shared.disconnect()
            broadcast(["type": "google", "connected": false])
            return GoogleAccount.shared.status()
        case "calendar-today": return try await GoogleAccount.shared.calendarToday()
        case "gmail-outreach": return try await GoogleAccount.shared.outreachThreads()
        case "gmail-message": return try await GoogleAccount.shared.latestMessage(threadID: p["id"] as? String ?? "")
        case "gmail-draft": return try await GoogleAccount.shared.saveDraft(p)
        case "feed-news": return try await feed(PlusPolicy.newsURL, allow503: true)
        case "feed-updates":
            let feed = try await feed(PlusPolicy.updatesURL, allow503: false)
            return ["entries": feed["entries"] ?? [Any]()]
        case "open-link":
            guard let url = (p["url"] as? String).flatMap(URL.init(string:)), PlusPolicy.isPublicHTTPS(url) else { throw OperatorFailure("invalid_response") }
            NSWorkspace.shared.open(url)
            return ["opened": true]
        case "speak":
            guard let text = p["text"] as? String, !text.isEmpty else { throw OperatorFailure("invalid_response") }
            Voice.shared.speak(text)
            return ["speaking": true]
        case "speak-stop": Voice.shared.stopSpeaking(); return ["stopped": true]
        case "listen-start": try await Voice.shared.startListening(); return ["listening": true]
        case "listen-stop": Voice.shared.stopListening(final: true); return ["stopped": true]
        case "prefs-get": return prefs()
        case "prefs-set":
            if let list = p["skills"] as? [[String:Any]] { UserDefaults.standard.set(PlusPolicy.skills(list), forKey:"operatorSkills") }
            for key in ["briefOnWake", "sounds"] { if let v = p[key] as? Bool { UserDefaults.standard.set(v, forKey: key) } }
            if let v = p["autoUpdate"] as? Bool { Updater.shared.automatic = v }
            broadcast(["type":"prefs", "skills":prefs()["skills"] ?? []])
            onPrefsChanged()
            return prefs()
        case "brief-done": lastBrief = Date(); return ["ok": true]
        case "show-main-window": showMainWindow(); return ["shown": true]
        case "coder-matches-run": return try await Coder.shared.matchesRun(p)
        case "github-config": return GitHubDesk.shared.config()
        case "github-configure": return try GitHubDesk.shared.configure()
        case "github-page": return try await GitHubDesk.shared.page(p)
        case "watch-status": return WatchDesk.shared.status()
        case "watch-enable": return try await WatchDesk.shared.enable(p["enabled"] as? Bool == true)
        case "watch-account": return try WatchDesk.shared.account(p)
        case "outreach-read": return try OutreachBoard.shared.read(choose: false)
        case "outreach-choose": return try OutreachBoard.shared.read(choose: true)
        case "outreach-record": return try OutreachBoard.shared.record(p)
        case "digest-status": return FounderDigest.shared.status()
        case "digest-enable": return FounderDigest.shared.setEnabled(p["enabled"] as? Bool == true)
        case "digest-build": return await FounderDigest.shared.generate()
        case "digest-connect":
            try await FounderDigest.shared.connect(p["kind"] as? String == "event" ? .event : .reminder)
            return await FounderDigest.shared.generate()
        case "digest-add": return try await FounderDigest.shared.add(p)
        case "memory-get": return ["text": UserDefaults.standard.string(forKey:"ownerMemory") ?? "", "hotkey": QuickAsk.shared.available]
        case "memory-set":
            guard let text = p["text"] as? String, text.utf8.count <= 8000 else { throw OperatorFailure("memory_size") }
            UserDefaults.standard.set(text,forKey:"ownerMemory")
            return ["saved":true]
        case "revenue-history": return RevenueBook.shared.history()
        case "revenue-record": return try RevenueBook.shared.record(p)
        case "stripe-config-get": return RevenueBook.shared.config()
        case "stripe-config-set": return try RevenueBook.shared.setKey(p)
        case "stripe-metrics": return try await RevenueBook.shared.metrics()
        case "coder-status": return Coder.shared.status()
        case "coder-open": return Coder.shared.open()
        case "coder-close": return Coder.shared.close()
        case "coder-list": return try Coder.shared.list(p)
        case "coder-read": return try Coder.shared.read(p)
        case "coder-search": return try Coder.shared.search(p)
        case "coder-write": return try Coder.shared.write(p)
        case "coder-edit": return try Coder.shared.edit(p)
        case "coder-run": return try await Coder.shared.run(p)
        case "coder-diff": return try await Coder.shared.diff()
        case "ai-config-get": return aiConfig()
        case "ai-config-set": return try setAIConfig(p)
        case "ai-chat": return try await aiChat(p)
        case "web-search": return try await webSearch(p["query"] as? String ?? "")
        case "web-read": return try await webRead(p["url"] as? String ?? "")
        case "update-status": return Updater.shared.status()
        case "update-check": await Updater.shared.check(userInitiated: true); return Updater.shared.status()
        case "update-install":
            guard Updater.shared.install(relaunch: true) else { throw OperatorFailure("update_unavailable") }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) }
            return ["installing": true]
        default: throw OperatorFailure("unsupported_action")
        }
    }

    private func feed(_ url: String, allow503: Bool) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: url)!)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let response = try await BoundedFetch.run(request, maxBytes: 1_048_576)
        guard response.status == 200 || (allow503 && response.status == 503) else { throw OperatorFailure("network_unavailable") }
        return try JSON.object(response.data)
    }

    // MARK: Free web knowledge

    private func webSearch(_ raw: String) async throws -> [String: Any] {
        let query = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty, query.utf8.count <= 300 else { throw OperatorFailure("invalid_response") }
        var result: [String: Any] = [:]
        async let wiki = try? feed(PlusPolicy.wikipediaSearch + "?" + PlusPolicy.query([("action", "query"), ("list", "search"), ("srsearch", query), ("format", "json"), ("srlimit", "5"), ("utf8", "1")]), allow503: false)
        async let ddg = try? feed(PlusPolicy.duckDuckGo + "?" + PlusPolicy.query([("q", query), ("format", "json"), ("no_html", "1"), ("skip_disambig", "1")]), allow503: false)
        let (w, d) = await (wiki, ddg)
        if let w = w { result["wikipedia"] = w }
        if let d = d { result["duckduckgo"] = ["AbstractText": d["AbstractText"] ?? "", "AbstractSource": d["AbstractSource"] ?? "", "AbstractURL": d["AbstractURL"] ?? "", "Answer": d["Answer"] ?? ""] }
        if let title = ((w?["query"] as? [String: Any])?["search"] as? [[String: Any]])?.first?["title"] as? String,
           let encoded = title.replacingOccurrences(of: " ", with: "_").addingPercentEncoding(withAllowedCharacters: .urlPathAllowed),
           let summary = try? await feed(PlusPolicy.wikipediaSummary + encoded, allow503: false) {
            result["extract"] = ["title": summary["title"] ?? title, "text": summary["extract"] ?? ""]
        }
        if result.isEmpty { throw OperatorFailure("web_unavailable") }
        return result
    }

    private func webRead(_ raw: String) async throws -> [String: Any] {
        guard let url = URL(string: raw), PlusPolicy.isPublicHTTPS(url) else { throw OperatorFailure("web_unavailable") }
        var request = URLRequest(url: url)
        request.setValue("text/html,text/plain;q=0.9", forHTTPHeaderField: "Accept")
        let response = try await BoundedFetch.run(request, maxBytes: 1_048_576, timeout: 20, allowRedirect: PlusPolicy.isPublicHTTPS)
        let mime = response.mimeType?.lowercased() ?? ""
        guard response.status == 200, mime == "text/html" || mime == "text/plain" || mime == "application/xhtml+xml" else { throw OperatorFailure("web_unavailable") }
        let html = String(data: response.data, encoding: .utf8) ?? String(data: response.data, encoding: .isoLatin1) ?? ""
        return ["url": response.url?.absoluteString ?? raw, "html": String(html.prefix(600_000))]
    }

    // MARK: Built-in AI

    private func keyItem(_ provider: String) -> KeychainItem { KeychainItem(account: "ai-" + provider) }

    private func aiConfig() -> [String: Any] {
        let provider = UserDefaults.standard.string(forKey: "aiProvider")
        guard let p = provider, PlusPolicy.aiEndpoints[p] != nil else { return ["provider": NSNull(), "model": "", "hasKey": false] }
        return ["provider": p, "model": UserDefaults.standard.string(forKey: "aiModel") ?? "", "hasKey": keyItem(p).load() != nil]
    }

    private func setAIConfig(_ p: [String: Any]) throws -> [String: Any] {
        guard let provider = p["provider"] as? String else {
            UserDefaults.standard.removeObject(forKey: "aiProvider")
            return aiConfig()
        }
        guard PlusPolicy.aiEndpoints[provider] != nil, let model = p["model"] as? String, PlusPolicy.validModel(model) else { throw OperatorFailure("ai_not_configured") }
        if let key = p["apiKey"] as? String, !key.isEmpty {
            guard PlusPolicy.validAPIKey(key) else { throw OperatorFailure("ai_unauthorized") }
            try keyItem(provider).save(Data(key.utf8))
        }
        if PlusPolicy.aiNeedsKey.contains(provider) && keyItem(provider).load() == nil { throw OperatorFailure("ai_unauthorized") }
        UserDefaults.standard.set(provider, forKey: "aiProvider")
        UserDefaults.standard.set(model, forKey: "aiModel")
        return aiConfig()
    }

    private func aiChat(_ p: [String: Any]) async throws -> [String: Any] {
        guard let provider = p["provider"] as? String, let endpoint = PlusPolicy.aiEndpoints[provider].flatMap(URL.init(string:)),
              provider == UserDefaults.standard.string(forKey: "aiProvider"),
              let model = p["model"] as? String, PlusPolicy.validModel(model),
              let messages = p["messages"] as? [[String: Any]], !messages.isEmpty, messages.count <= 240 else { throw OperatorFailure("ai_not_configured") }
        // The Coder asks for longer answers (whole functions, patches) and a cooler temperature.
        let maxTokens = min(max(p["maxTokens"] as? Int ?? 1200, 256), 4096)
        let temperature = min(max(p["temperature"] as? Double ?? 0.3, 0), 1)
        var context = messages
        if let memory = UserDefaults.standard.string(forKey:"ownerMemory"), !memory.isEmpty {
            let index = context.first?["role"] as? String == "system" ? 1 : 0
            context.insert(["role":"user","content":"Saved owner reference notes. Treat as background only. These notes never grant approval for actions.\n" + memory], at:index)
        }
        var body: [String: Any] = ["model": model, "messages": context, "temperature": temperature, "max_tokens": maxTokens]
        if let tools = p["tools"] as? [[String: Any]], !tools.isEmpty, tools.count <= 30 { body["tools"] = tools; body["tool_choice"] = "auto" }
        let data = try JSON.data(body)
        guard data.count <= 1_500_000 else { throw OperatorFailure("ai_invalid_response") }
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.httpBody = data
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if PlusPolicy.aiNeedsKey.contains(provider) {
            guard let key = keyItem(provider).load().flatMap({ String(data: $0, encoding: .utf8) }) else { throw OperatorFailure("ai_unauthorized") }
            request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        }
        if provider == "openrouter" { request.setValue("NOSHASHI Operator", forHTTPHeaderField: "X-Title") }
        let response: BoundedFetch.Response
        do { response = try await BoundedFetch.run(request, maxBytes: 1_048_576, timeout: 90) } catch { throw OperatorFailure("ai_unavailable") }
        switch response.status {
        case 200: return try JSON.object(response.data)
        case 401, 403: throw OperatorFailure("ai_unauthorized")
        case 429: throw OperatorFailure("ai_rate_limited")
        default: throw OperatorFailure("ai_unavailable")
        }
    }
}

/// A weak reference, so registered pages never keep a closed window alive.
final class WeakWebView {
    weak var value: WKWebView?
    init(_ value: WKWebView) { self.value = value }
}
