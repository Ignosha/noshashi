import Foundation
import UserNotifications

@MainActor
final class WatchDesk {
    static let shared = WatchDesk()
    private let prefs = UserDefaults.standard
    private var enabled: Bool { prefs.bool(forKey: "watchEnabled") }
    private var accounts: [String] { prefs.stringArray(forKey: "watchAccounts") ?? [] }
    private var poll: Task<Void,Never>?
    private var stream: Task<Void,Never>?
    private var socket: URLSessionWebSocketTask?
    private var states: [String:String] = [:]

    func status() -> [String:Any] { ["enabled":enabled,"accounts":accounts,"states":states] }

    func enable(_ value: Bool) async throws -> [String:Any] {
        if value {
            let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert,.sound])
            guard allowed else { throw OperatorFailure("watch_denied") }
        }
        prefs.set(value, forKey: "watchEnabled")
        start()
        return status()
    }

    func account(_ p: [String:Any]) throws -> [String:Any] {
        guard let address = p["address"] as? String, PlusPolicy.singleLine(address),
              address.range(of: #"^r[1-9A-HJ-NP-Za-km-z]{24,34}$"#, options: .regularExpression) != nil else { throw OperatorFailure("watch_address") }
        var list = accounts.filter { $0 != address }
        if p["remove"] as? Bool != true {
            guard list.count < 20 else { throw OperatorFailure("watch_address") }
            list.append(address)
        }
        prefs.set(list, forKey: "watchAccounts")
        restartStream()
        return status()
    }

    func start() {
        poll?.cancel()
        restartStream()
        guard enabled else { states = [:]; return }
        poll = Task {
            while !Task.isCancelled {
                await pollSources()
                try? await Task.sleep(nanoseconds: 120_000_000_000)
            }
        }
    }

    private func notify(_ id: String, _ text: String) async throws {
        guard enabled, !Task.isCancelled else { return }
        let content = UNMutableNotificationContent()
        content.title = "NOSHASHI Operator"
        content.body = text
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    }

    private func observe(_ source: String, _ rows: [[String:String]]) async throws {
        guard enabled, !Task.isCancelled else { return }
        let key = "watchSeen." + source
        let seen = prefs.stringArray(forKey: key)
        let ids = rows.compactMap { $0["id"] }
        if let seen = seen {
            for row in rows.reversed() {
                if let id = row["id"], let text = row["text"], !seen.contains(id) { try await notify(source + "." + id, text) }
            }
        }
        prefs.set(Array((ids + (seen ?? []).filter { !ids.contains($0) }).prefix(300)), forKey: key)
        states[source] = "Monitoring"
    }

    private func pollSources() async {
        do {
            let response = try await GitHubDesk.shared.page(["section":"mainFailures"])
            let rows = (response["rows"] as? [[String:String]] ?? []).compactMap { run -> [String:String]? in
                guard let id = run["id"] else { return nil }
                return ["id":id,"text":"CI failed on main · " + (run["title"] ?? "GitHub Actions")]
            }
            try await observe("GitHub", rows)
        } catch { states["GitHub"] = "Unavailable" }
        do { try await observe("Stripe", try await RevenueBook.shared.subscriptionEvents()) }
        catch { states["Stripe"] = "Unavailable · requires restricted Events read access" }
        do {
            let result = try await GoogleAccount.shared.outreachThreads()
            let rows = (result["threads"] as? [[String:Any]] ?? []).compactMap { thread -> [String:String]? in
                guard thread["outreach"] as? Bool == true, thread["awaitingYou"] as? Bool == true,
                      let id = thread["id"] as? String, let date = thread["date"] as? String else { return nil }
                return ["id":id+"."+date,"text":"A prospect replied. Open the leads ledger to review."]
            }
            try await observe("Gmail",rows)
        } catch { states["Gmail"] = "Unavailable" }
    }

    private func restartStream() {
        stream?.cancel()
        socket?.cancel(with: .goingAway, reason: nil)
        socket = nil
        states["XRPL"] = "Waiting"
        guard enabled, !accounts.isEmpty else { return }
        let watched = accounts
        stream = Task {
            let hosts = ["xrplcluster.com","s1.ripple.com","s2.ripple.com"]
            var attempt = 0
            while !Task.isCancelled {
                let host = hosts[attempt % hosts.count]
                let ws = URLSession.shared.webSocketTask(with: URL(string:"wss://" + host)!)
                ws.maximumMessageSize = 1048576
                socket = ws
                ws.resume()
                do {
                    states["XRPL"] = "Connecting"
                    let data = try JSONSerialization.data(withJSONObject:["command":"subscribe","id":"watch","accounts":watched])
                    try await ws.send(.string(String(decoding:data,as:UTF8.self)))
                    while !Task.isCancelled {
                        let message = try await ws.receive()
                        let bytes: Data
                        switch message { case .string(let s): bytes = Data(s.utf8); case .data(let d): bytes = d; @unknown default: continue }
                        let event = try JSON.object(bytes)
                        if event["id"] as? String == "watch" {
                            guard event["status"] as? String == "success" else { throw OperatorFailure("watch_address") }
                            states["XRPL"] = "Monitoring · " + host
                        }
                        guard event["validated"] as? Bool == true, let tx = event["transaction"] as? [String:Any],
                              let meta = event["meta"] as? [String:Any], meta["TransactionResult"] as? String == "tesSUCCESS",
                              let hash = tx["hash"] as? String else { continue }
                        let seen = prefs.stringArray(forKey:"watchTx") ?? []
                        if !seen.contains(hash) {
                            try await notify("xrpl."+hash,"Validated activity on a watched account · " + (tx["TransactionType"] as? String ?? "Transaction"))
                            prefs.set(Array(([hash]+seen).prefix(300)),forKey:"watchTx")
                        }
                    }
                } catch { if !Task.isCancelled { states["XRPL"] = "Reconnecting" } }
                ws.cancel(with:.goingAway,reason:nil)
                attempt += 1
                try? await Task.sleep(nanoseconds:5_000_000_000)
            }
        }
    }
}
