import Foundation

/// Revenue targets: the Stripe run rate recorded over time, and subscription
/// movement read straight from Stripe with a restricted, read-only key.
///
/// The key must be a restricted key (rk_live_ / rk_test_). Full secret keys
/// (sk_) are refused, so the Operator can never change anything in Stripe.
/// The key lives in Keychain and is only ever sent to api.stripe.com.
@MainActor
final class RevenueBook {
    static let shared = RevenueBook()
    private let keyItem = KeychainItem(account: "stripe-restricted")
    private let historyKey = "revenueReadings"

    // MARK: Run-rate history (from the hosted desk's fresh readings)

    func history() -> [String: Any] {
        return ["readings": readings().map { ["at": $0.at, "value": $0.value] }]
    }

    private func readings() -> [(at: String, value: Double)] {
        let raw = UserDefaults.standard.array(forKey: historyKey) as? [[String: Any]] ?? []
        return raw.compactMap { r in
            guard let at = r["at"] as? String, PlusPolicy.validISODate(at), let v = r["value"] as? Double, v.isFinite, v >= 0 else { return nil }
            return (at, v)
        }
    }

    /// Records a fresh reading once per observation time, newest last, at most 730.
    func record(_ p: [String: Any]) throws -> [String: Any] {
        guard let at = p["at"] as? String, PlusPolicy.validISODate(at),
              let value = (p["value"] as? Double) ?? (p["value"] as? Int).map(Double.init), value.isFinite, value >= 0, value < 1e10 else { throw OperatorFailure("invalid_response") }
        var list = readings()
        if let last = list.last, last.at >= at { return history() }
        list.append((at, value))
        if list.count > 730 { list.removeFirst(list.count - 730) }
        UserDefaults.standard.set(list.map { ["at": $0.at, "value": $0.value] }, forKey: historyKey)
        return history()
    }

    // MARK: Stripe, read-only

    func config() -> [String: Any] {
        guard let key = keyItem.load().flatMap({ String(data: $0, encoding: .utf8) }) else { return ["connected": false, "mode": NSNull()] }
        return ["connected": true, "mode": key.hasPrefix("rk_live_") ? "live" : "test"]
    }

    func setKey(_ p: [String: Any]) throws -> [String: Any] {
        if p["key"] is NSNull || (p["key"] as? String)?.isEmpty == true {
            keyItem.delete()
            return config()
        }
        guard let key = (p["key"] as? String)?.trimmingCharacters(in: .whitespaces) else { throw OperatorFailure("stripe_key_invalid") }
        guard !key.hasPrefix("sk_") else { throw OperatorFailure("stripe_key_secret") }
        guard PlusPolicy.validRestrictedStripeKey(key) else { throw OperatorFailure("stripe_key_invalid") }
        try keyItem.save(Data(key.utf8))
        return config()
    }

    /// New and cancelled subscriptions per month for the last six months,
    /// and how many are active now, read from Stripe.
    func metrics() async throws -> [String: Any] {
        guard let key = keyItem.load().flatMap({ String(data: $0, encoding: .utf8) }) else { throw OperatorFailure("stripe_not_connected") }
        let since = Int(Date().addingTimeInterval(-186 * 86400).timeIntervalSince1970)
        let created = try await list(key, [("status", "all"), ("created[gte]", String(since))])
        let canceled = try await list(key, [("status", "canceled")])
        let active = try await list(key, [("status", "active")])
        var months: [String: (new: Int, cancelled: Int)] = [:]
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyy-MM"
        let calendar = Calendar(identifier: .gregorian)
        var keys: [String] = []
        for back in (0..<6).reversed() {
            if let d = calendar.date(byAdding: .month, value: -back, to: Date()) {
                let k = formatter.string(from: d)
                keys.append(k)
                months[k] = (0, 0)
            }
        }
        for s in created.items {
            guard let t = s["created"] as? Int else { continue }
            let k = formatter.string(from: Date(timeIntervalSince1970: TimeInterval(t)))
            if let m = months[k] { months[k] = (m.new + 1, m.cancelled) }
        }
        for s in canceled.items {
            guard let t = (s["canceled_at"] as? Int) ?? (s["ended_at"] as? Int), t >= since else { continue }
            let k = formatter.string(from: Date(timeIntervalSince1970: TimeInterval(t)))
            if let m = months[k] { months[k] = (m.new, m.cancelled + 1) }
        }
        return [
            "months": keys.map { ["month": $0, "new": months[$0]?.new ?? 0, "cancelled": months[$0]?.cancelled ?? 0] },
            "active": active.items.count,
            "truncated": created.truncated || canceled.truncated || active.truncated,
            "mode": key.hasPrefix("rk_live_") ? "live" : "test",
            "observedAt": ISO8601DateFormatter().string(from: Date()),
        ]
    }

    func subscriptionEvents() async throws -> [[String:String]] {
        guard let data = keyItem.load(), let key = String(data: data, encoding: .utf8),
              PlusPolicy.validRestrictedStripeKey(key) else { throw OperatorFailure("stripe_not_connected") }
        let query = PlusPolicy.query([("types[]","customer.subscription.created"), ("types[]","customer.subscription.deleted"), ("limit","100")])
        var request = URLRequest(url: URL(string: "https://api.stripe.com/v1/events?" + query)!)
        request.httpMethod = "GET"
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        let response = try await BoundedFetch.run(request, maxBytes: 4194304)
        guard response.status == 200 else { throw OperatorFailure("stripe_key_scope") }
        let json = try JSON.object(response.data)
        return (json["data"] as? [[String:Any]] ?? []).compactMap { event in
            guard let id = event["id"] as? String, let type = event["type"] as? String else { return nil }
            return ["id":id, "text":type == "customer.subscription.created" ? "New subscription" : "Cancelled subscription"]
        }
    }

    /// Pages through /v1/subscriptions with GET only; at most 10 pages of 100.
    private func list(_ key: String, _ query: [(String, String)]) async throws -> (items: [[String: Any]], truncated: Bool) {
        var items: [[String: Any]] = []
        var after: String?
        for _ in 0..<10 {
            var q = query + [("limit", "100")]
            if let after = after { q.append(("starting_after", after)) }
            guard let url = URL(string: PlusPolicy.stripeSubscriptionsURL + "?" + PlusPolicy.query(q)) else { throw OperatorFailure("stripe_unavailable") }
            var request = URLRequest(url: url)
            request.httpMethod = "GET"
            request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
            let response: BoundedFetch.Response
            do { response = try await BoundedFetch.run(request, maxBytes: 4_194_304, timeout: 30) } catch { throw OperatorFailure("stripe_unavailable") }
            switch response.status {
            case 200: break
            case 401: throw OperatorFailure("stripe_key_invalid")
            case 403: throw OperatorFailure("stripe_key_scope")
            case 429: throw OperatorFailure("stripe_rate_limited")
            default: throw OperatorFailure("stripe_unavailable")
            }
            let page = try JSON.object(response.data)
            let data = page["data"] as? [[String: Any]] ?? []
            items.append(contentsOf: data)
            guard page["has_more"] as? Bool == true, let last = data.last?["id"] as? String, PlusPolicy.validStripeID(last) else { return (items, false) }
            after = last
        }
        return (items, true)
    }
}
