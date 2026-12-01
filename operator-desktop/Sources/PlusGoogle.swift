import AppKit
import Foundation
import Network

/// Receives Google's sign-in redirect on 127.0.0.1, once, then stops.
final class LoopbackReceiver {
    private let listener: NWListener
    private var finished = false
    private var completion: ((Result<[String: String], OperatorFailure>) -> Void)?

    init() throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: .any)
        parameters.acceptLocalOnly = true
        listener = try NWListener(using: parameters)
    }

    func start(ready: @escaping (UInt16) -> Void, completion: @escaping (Result<[String: String], OperatorFailure>) -> Void) {
        self.completion = completion
        listener.stateUpdateHandler = { [weak self] state in
            guard let self = self else { return }
            switch state {
            case .ready: if let port = self.listener.port?.rawValue { ready(port) }
            case .failed: self.finish(.failure(OperatorFailure("google_auth_cancelled")))
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            connection.start(queue: .main)
            connection.receive(minimumIncompleteLength: 1, maximumLength: 16_384) { data, _, _, _ in
                guard let self = self else { connection.cancel(); return }
                let request = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
                let firstLine = request.split(separator: "\r\n").first.map(String.init) ?? ""
                let parts = firstLine.split(separator: " ")
                var params: [String: String] = [:]
                if parts.count >= 2, parts[0] == "GET", let comps = URLComponents(string: "http://127.0.0.1" + parts[1]) {
                    for item in comps.queryItems ?? [] { params[item.name] = item.value ?? "" }
                }
                let ok = params["code"] != nil
                let page = "<!doctype html><meta charset=utf-8><title>NOSHASHI Operator</title><body style=\"font:15px -apple-system;background:#141416;color:#ededeb;padding:48px\"><h1 style=\"font:400 28px Georgia\">" +
                    (ok ? "Connected. You can close this tab." : "Sign-in did not complete.") + "</h1><p>Return to NOSHASHI Operator.</p></body>"
                let body = Data(page.utf8)
                let head = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: \(body.count)\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n"
                connection.send(content: Data(head.utf8) + body, completion: .contentProcessed { _ in connection.cancel() })
                if !params.isEmpty { self.finish(.success(params)) }
            }
        }
        listener.start(queue: .main)
        DispatchQueue.main.asyncAfter(deadline: .now() + 300) { [weak self] in self?.finish(.failure(OperatorFailure("google_auth_cancelled"))) }
    }

    func finish(_ result: Result<[String: String], OperatorFailure>) {
        guard !finished else { return }
        finished = true
        listener.cancel()
        completion?(result)
        completion = nil
    }
}

/// The owner's Google account: sign-in, tokens in Keychain, and the few
/// read-only calls the Operator makes, plus saving a reply as a draft.
@MainActor
final class GoogleAccount {
    static let shared = GoogleAccount()
    private let clientItem = KeychainItem(account: "google-client")
    private let refreshItem = KeychainItem(account: "google-refresh")
    private var accessToken: (value: String, expires: Date)?
    private var receiver: LoopbackReceiver?

    private var client: (id: String, secret: String)? {
        guard let data = clientItem.load(), let object = try? JSON.object(data),
              let id = object["id"] as? String, let secret = object["secret"] as? String else { return nil }
        return (id, secret)
    }

    var email: String? { return UserDefaults.standard.string(forKey: "googleEmail") }
    var isConnected: Bool { return refreshItem.load() != nil && client != nil }

    /// Set when this build carries NOSHASHI's own OAuth client.
    var builtIn: (id: String, secret: String)? { PlusPolicy.builtInGoogleClient(Bundle.main.infoDictionary) }

    func status() -> [String: Any] {
        return ["configured": client != nil, "connected": isConnected, "email": nullable(isConnected ? email : nil), "builtIn": builtIn != nil]
    }

    /// One-click sign-in with the build's own client: the browser opens,
    /// the owner picks an account and approves, and the app is connected.
    func signIn() async throws -> [String: Any] {
        guard let client = builtIn else { throw OperatorFailure("google_not_configured") }
        return try await connect(clientID: client.id, secret: client.secret)
    }

    func disconnect() {
        refreshItem.delete()
        clientItem.delete()
        accessToken = nil
        UserDefaults.standard.removeObject(forKey: "googleEmail")
    }

    func connect(clientID: String, secret: String) async throws -> [String: Any] {
        guard PlusPolicy.validClientID(clientID), PlusPolicy.validSecret(secret) else { throw OperatorFailure("google_not_configured") }
        receiver?.finish(.failure(OperatorFailure("google_auth_cancelled")))
        let verifier = PlusPolicy.randomURLSafe(48)
        let state = PlusPolicy.randomURLSafe(24)
        let receiver = try LoopbackReceiver()
        self.receiver = receiver
        var redirect = ""
        let params: [String: String] = try await withCheckedThrowingContinuation { continuation in
            receiver.start(ready: { port in
                redirect = "http://127.0.0.1:\(port)"
                let query = PlusPolicy.query([
                    ("client_id", clientID), ("redirect_uri", redirect), ("response_type", "code"),
                    ("scope", PlusPolicy.googleScopes.joined(separator: " ")), ("code_challenge", PlusPolicy.codeChallenge(verifier)),
                    ("code_challenge_method", "S256"), ("state", state), ("access_type", "offline"), ("prompt", "consent"),
                ])
                if let url = URL(string: PlusPolicy.googleAuthURL + "?" + query) { NSWorkspace.shared.open(url) }
            }, completion: { result in continuation.resume(with: result.mapError { $0 as Error }) })
        }
        self.receiver = nil
        guard params["state"] == state, let code = params["code"], !code.isEmpty, code.utf8.count < 2048 else { throw OperatorFailure("google_auth_cancelled") }
        let token = try await tokenRequest([("code", code), ("client_id", clientID), ("client_secret", secret), ("redirect_uri", redirect),
                                            ("grant_type", "authorization_code"), ("code_verifier", verifier)])
        guard let refresh = token["refresh_token"] as? String, let access = token["access_token"] as? String else { throw OperatorFailure("google_auth_cancelled") }
        try clientItem.save(try JSON.data(["id": clientID, "secret": secret]))
        try refreshItem.save(Data(refresh.utf8))
        accessToken = (access, Date().addingTimeInterval(TimeInterval((token["expires_in"] as? Int ?? 3600) - 60)))
        if let info = try? await get(PlusPolicy.googleUserInfoURL), let mail = info["email"] as? String, PlusPolicy.validEmail(mail) {
            UserDefaults.standard.set(mail, forKey: "googleEmail")
        }
        return status()
    }

    private func tokenRequest(_ form: [(String, String)]) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: PlusPolicy.googleTokenURL)!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(PlusPolicy.query(form).utf8)
        let response = try await BoundedFetch.run(request, maxBytes: 65_536)
        let object = try JSON.object(response.data)
        if response.status == 400 || response.status == 401, object["error"] as? String == "invalid_grant" {
            refreshItem.delete()
            throw OperatorFailure("google_unauthorized")
        }
        guard response.status == 200 else { throw OperatorFailure("google_unauthorized") }
        return object
    }

    private func token() async throws -> String {
        if let cached = accessToken, cached.expires > Date() { return cached.value }
        guard let client = client else { throw OperatorFailure("google_not_configured") }
        guard let refresh = refreshItem.load().flatMap({ String(data: $0, encoding: .utf8) }) else { throw OperatorFailure("google_not_connected") }
        let object = try await tokenRequest([("client_id", client.id), ("client_secret", client.secret), ("refresh_token", refresh), ("grant_type", "refresh_token")])
        guard let access = object["access_token"] as? String else { throw OperatorFailure("google_unauthorized") }
        accessToken = (access, Date().addingTimeInterval(TimeInterval((object["expires_in"] as? Int ?? 3600) - 60)))
        return access
    }

    private func send(_ request: URLRequest) async throws -> [String: Any] {
        var request = request
        request.setValue("Bearer " + (try await token()), forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let response = try await BoundedFetch.run(request, maxBytes: 2_097_152)
        switch response.status {
        case 200: return try JSON.object(response.data)
        case 401: accessToken = nil; throw OperatorFailure("google_unauthorized")
        case 403 where String(data: response.data, encoding: .utf8)?.contains("insufficient") == true: throw OperatorFailure("google_unauthorized")
        case 429: throw OperatorFailure("google_rate_limited")
        default: throw OperatorFailure("network_unavailable")
        }
    }

    private func get(_ url: String) async throws -> [String: Any] {
        guard let u = URL(string: url) else { throw OperatorFailure("invalid_response") }
        return try await send(URLRequest(url: u))
    }

    // MARK: Calendar

    func calendarToday() async throws -> [String: Any] {
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: Date())
        let end = calendar.date(byAdding: .day, value: 2, to: start)!
        let iso = ISO8601DateFormatter()
        let query = PlusPolicy.query([("timeMin", iso.string(from: start)), ("timeMax", iso.string(from: end)), ("singleEvents", "true"),
                                      ("orderBy", "startTime"), ("maxResults", "25")])
        let object = try await get(PlusPolicy.calendarEventsURL + "?" + query)
        let keep = ["id", "status", "summary", "start", "end", "location", "hangoutLink"]
        let events = (object["items"] as? [[String: Any]] ?? []).prefix(25).map { item -> [String: Any] in
            var out: [String: Any] = [:]
            for key in keep { if let v = item[key] { out[key] = v } }
            let participants = item["attendees"] as? [[String: Any]] ?? []
            out["guests"] = participants.prefix(50).compactMap { guest -> String? in
                guard guest["self"] as? Bool != true, guest["resource"] as? Bool != true,
                      guest["responseStatus"] as? String != "declined", let email = guest["email"] as? String,
                      PlusPolicy.validEmail(email) else { return nil }
                return email.lowercased()
            }
            out["attendees"] = Array(repeating: 0, count: min((item["attendees"] as? [Any])?.count ?? 0, 999))
            return out
        }
        return ["events": Array(events)]
    }

    // MARK: Gmail

    private static func header(_ message: [String: Any], _ name: String) -> String? {
        let headers = (message["payload"] as? [String: Any])?["headers"] as? [[String: Any]] ?? []
        return headers.first { ($0["name"] as? String)?.lowercased() == name.lowercased() }?["value"] as? String
    }

    func outreachThreads() async throws -> [String: Any] {
        let list = try await get(PlusPolicy.gmailBase + "/threads?" + PlusPolicy.query([("maxResults", "20"), ("q", PlusPolicy.outreachQuery)]))
        var threads: [[String: Any]] = []
        for summary in (list["threads"] as? [[String: Any]] ?? []).prefix(20) {
            guard let id = summary["id"] as? String, PlusPolicy.validThreadID(id) else { continue }
            let query = PlusPolicy.query([("format", "metadata"), ("metadataHeaders", "From"), ("metadataHeaders", "Subject"), ("metadataHeaders", "Date"),
                                          ("metadataHeaders", "Message-ID"), ("metadataHeaders", "References")])
            // Repeated keys: URLComponents keeps them all.
            guard let thread = try? await get(PlusPolicy.gmailBase + "/threads/" + id + "?" + query),
                  let messages = thread["messages"] as? [[String: Any]], let first = messages.first, let last = messages.last else { continue }
            let labels = { (m: [String: Any]) in m["labelIds"] as? [String] ?? [] }
            let sentByOwner = messages.contains { labels($0).contains("SENT") }
            // The newest message from someone else: who to show and reply to.
            let latestIncoming = messages.last { !labels($0).contains("SENT") } ?? last
            let messageID = Self.header(last, "Message-ID") ?? Self.header(last, "Message-Id")
            var references = (Self.header(last, "References") ?? "").replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            if let mid = messageID { references = (references + " " + mid).trimmingCharacters(in: .whitespaces) }
            let millis = Double(last["internalDate"] as? String ?? "") ?? 0
            threads.append([
                "id": id,
                "subject": Self.header(first, "Subject") ?? "",
                "from": Self.header(latestIncoming, "From") ?? "",
                "date": ISO8601DateFormatter().string(from: Date(timeIntervalSince1970: millis / 1000)),
                "snippet": latestIncoming["snippet"] as? String ?? "",
                "unread": labels(last).contains("UNREAD"),
                "outreach": sentByOwner,
                "messages": messages.count,
                "awaitingYou": !labels(last).contains("SENT"),
                "messageId": nullable(messageID.flatMap { PlusPolicy.validMessageIDHeader($0) ? $0 : nil }),
                "references": nullable(PlusPolicy.validReferences(references) ? references : nil),
            ])
        }
        return ["threads": threads]
    }

    private static func plainText(_ part: [String: Any]) -> (plain: String?, html: String?) {
        var plain: String?, html: String?
        let mime = part["mimeType"] as? String ?? ""
        if let data = (part["body"] as? [String: Any])?["data"] as? String {
            var b64 = data.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
            while b64.count % 4 != 0 { b64 += "=" }
            if let decoded = Data(base64Encoded: b64).flatMap({ String(data: $0, encoding: .utf8) }) {
                if mime == "text/plain" { plain = decoded } else if mime == "text/html" { html = decoded }
            }
        }
        for child in part["parts"] as? [[String: Any]] ?? [] {
            let found = plainText(child)
            plain = plain ?? found.plain
            html = html ?? found.html
        }
        return (plain, html)
    }

    /// The newest message from the other side, as text, without quoted history.
    func latestMessage(threadID: String) async throws -> [String: Any] {
        guard PlusPolicy.validThreadID(threadID) else { throw OperatorFailure("invalid_response") }
        let thread = try await get(PlusPolicy.gmailBase + "/threads/" + threadID + "?format=full")
        let messages = thread["messages"] as? [[String: Any]] ?? []
        guard let message = messages.last(where: { !(($0["labelIds"] as? [String]) ?? []).contains("SENT") }) ?? messages.last,
              let payload = message["payload"] as? [String: Any] else { throw OperatorFailure("invalid_response") }
        let found = Self.plainText(payload)
        let text = found.plain ?? found.html.map(PlusPolicy.stripHTML) ?? (message["snippet"] as? String ?? "")
        return ["body": PlusPolicy.trimQuoted(text)]
    }

    /// Saves a reply in Gmail Drafts. There is no send call anywhere in the app.
    func saveDraft(_ p: [String: Any]) async throws -> [String: Any] {
        guard let threadID = p["threadId"] as? String, PlusPolicy.validThreadID(threadID),
              let to = p["to"] as? String, let subject = p["subject"] as? String, let body = p["body"] as? String else { throw OperatorFailure("invalid_draft") }
        let raw = try PlusPolicy.draftMessage(to: to, subject: subject, body: body, inReplyTo: p["inReplyTo"] as? String, references: p["references"] as? String)
        var request = URLRequest(url: URL(string: PlusPolicy.gmailBase + "/drafts")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSON.data(["message": ["raw": PlusPolicy.base64URL(Data(raw.utf8)), "threadId": threadID]])
        let object = try await send(request)
        return ["saved": true, "draftId": nullable((object["id"] as? String).map { String($0.prefix(100)) })]
    }
}
