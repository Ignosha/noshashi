import Foundation
import Security

/// A Keychain item in the login Keychain, never synchronised.
struct KeychainItem {
    let account: String
    private let service = "com.noshashi.operator"
    private var query: [String: Any] {
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                kSecAttrAccount as String: account, kSecAttrSynchronizable as String: false]
    }

    func load() -> Data? {
        var lookup = query
        lookup[kSecReturnData as String] = true
        lookup[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess else { return nil }
        return result as? Data
    }

    func save(_ data: Data) throws {
        let values: [String: Any] = [kSecValueData as String: data]
        let updated = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if updated == errSecSuccess { return }
        guard updated == errSecItemNotFound else { throw OperatorFailure("keychain_access_denied") }
        var item = query
        item[kSecValueData as String] = data
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw OperatorFailure("keychain_access_denied") }
    }

    func delete() {
        _ = SecItemDelete(query as CFDictionary)
    }
}

/// One bounded HTTP request: ephemeral session, no cookies or cache, a size
/// cap, and redirects only where `allowRedirect` says so.
final class BoundedFetch: NSObject, URLSessionDataDelegate {
    struct Response { let status: Int; let data: Data; let url: URL?; let mimeType: String? }

    private let maxBytes: Int
    private let allowRedirect: (URL?) -> Bool
    private var bytes = Data()
    private var continuation: CheckedContinuation<Response, Error>?
    private var response: HTTPURLResponse?
    private var session: URLSession?
    private var redirects = 0

    private init(maxBytes: Int, allowRedirect: @escaping (URL?) -> Bool) {
        self.maxBytes = maxBytes
        self.allowRedirect = allowRedirect
    }

    static func run(_ request: URLRequest, maxBytes: Int = 1_048_576, timeout: TimeInterval = 30,
                    allowRedirect: @escaping (URL?) -> Bool = { _ in false }) async throws -> Response {
        let fetch = BoundedFetch(maxBytes: maxBytes, allowRedirect: allowRedirect)
        var request = request
        request.httpShouldHandleCookies = false
        request.timeoutInterval = timeout
        if request.value(forHTTPHeaderField: "User-Agent") == nil { request.setValue(PlusPolicy.userAgent, forHTTPHeaderField: "User-Agent") }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = timeout
        configuration.timeoutIntervalForResource = timeout * 2
        configuration.waitsForConnectivity = false
        return try await withCheckedThrowingContinuation { continuation in
            fetch.continuation = continuation
            let session = URLSession(configuration: configuration, delegate: fetch, delegateQueue: nil)
            fetch.session = session
            session.dataTask(with: request).resume()
        }
    }

    private func finish(_ result: Result<Response, Error>) {
        guard let c = continuation else { return }
        continuation = nil
        session?.invalidateAndCancel()
        session = nil
        c.resume(with: result)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        redirects += 1
        if redirects <= 4, allowRedirect(request.url) {
            completionHandler(request)
        } else {
            completionHandler(nil)
            finish(.failure(OperatorFailure("redirect_not_allowed")))
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust {
            completionHandler(.performDefaultHandling, nil)
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse, response.expectedContentLength <= Int64(maxBytes) else {
            completionHandler(.cancel)
            finish(.failure(OperatorFailure("response_too_large")))
            return
        }
        self.response = http
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard bytes.count + data.count <= maxBytes else {
            dataTask.cancel()
            finish(.failure(OperatorFailure("response_too_large")))
            return
        }
        bytes.append(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error = error as? URLError {
            finish(.failure(OperatorFailure(error.code == .timedOut ? "timeout" : "network_unavailable")))
            return
        }
        if error != nil { finish(.failure(OperatorFailure("network_unavailable"))); return }
        guard let http = response else { finish(.failure(OperatorFailure("network_unavailable"))); return }
        finish(.success(Response(status: http.statusCode, data: bytes, url: http.url, mimeType: http.mimeType)))
    }
}

/// A JSON value or JSON null, for optional strings in replies.
func nullable(_ value: String?) -> Any {
    if let value = value { return value }
    return NSNull()
}

enum JSON {
    static func object(_ data: Data) throws -> [String: Any] {
        guard let value = try? JSONSerialization.jsonObject(with: data), let object = value as? [String: Any] else {
            throw OperatorFailure("invalid_response")
        }
        return object
    }

    static func data(_ object: Any) throws -> Data {
        guard JSONSerialization.isValidJSONObject(object) else { throw OperatorFailure("invalid_response") }
        return try JSONSerialization.data(withJSONObject: object)
    }
}
