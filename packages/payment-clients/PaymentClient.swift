import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct Payment: Codable, Sendable {
    public let chain, asset, recipient, amount: String
    public var sender, region, locale: String?
    public init(chain: String, asset: String, recipient: String, amount: String) {
        self.chain = chain
        self.asset = asset
        self.recipient = recipient
        self.amount = amount
    }
}
public struct Verification: Decodable, Sendable {
    public enum Verdict: String, Decodable, Sendable { case go = "GO", hold = "HOLD", noGo = "NO-GO" }
    public struct Reason: Decodable, Sendable {
        public let code, severity, title, localized_message: String
    }
    public struct Ledger: Decodable, Sendable {
        public let chain, finality_status: String
        public let ledger_index_or_block, timestamp_utc: String?
    }
    public struct Evidence: Decodable, Sendable {
        public let schema_version, canonical_payload_hash_sha256: String
    }
    public let verdict: Verdict
    public let risk_score: Int
    public let reasons: [Reason]
    public let ledger_context: Ledger
    public let evidence: Evidence
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// Use a trusted backend URL and a short-lived user token on mobile devices.
@available(iOS 15, macOS 12, *)
public func verifyPayment(_ payment: Payment, endpoint: URL, token: String) async throws -> Verification {
    guard endpoint.scheme == "https", endpoint.user == nil, !token.isEmpty else { throw URLError(.badURL) }
    var request = URLRequest(url: endpoint, timeoutInterval: 30)
    request.httpMethod = "POST"
    request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode(payment)
    let (data, response) = try await URLSession.shared.data(for: request, delegate: NoRedirect())
    guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
    let v = try JSONDecoder().decode(Verification.self, from: data)
    guard v.ledger_context.chain == payment.chain, (0...100).contains(v.risk_score),
          v.evidence.schema_version == "1.0.0",
          v.evidence.canonical_payload_hash_sha256.range(of: "^[A-F0-9]{64}$", options: .regularExpression) != nil,
          v.verdict != .go || (v.risk_score < 50 && v.reasons.allSatisfy({$0.severity == "info"}) &&
            v.ledger_context.timestamp_utc != nil && v.ledger_context.ledger_index_or_block != nil &&
            ["validated","finalized"].contains(v.ledger_context.finality_status))
    else { throw URLError(.cannotParseResponse) }
    return v
}
