import Foundation

private final class MemoryTokenStore: OperatorTokenStore {
    var value: String?
    var writes = 0
    func load() throws -> String? { return value }
    func save(_ token: String) throws { value = token; writes += 1 }
    func delete() throws { value = nil }
}

enum NativeSmoke {
    static func run() -> Int32 {
        var checks = 0
        // Each check carries its line, so a failure in CI names the rule that broke.
        func require(_ condition: @autoclosure () throws -> Bool, line: UInt = #line) throws {
            guard try condition() else { throw OperatorFailure("check at NativeSmoke.swift:\(line)") }
            checks += 1
        }
        func requireReject(line: UInt = #line, _ body: () throws -> Void) throws {
            do { try body() } catch { checks += 1; return }
            throw OperatorFailure("rejection expected at NativeSmoke.swift:\(line)")
        }
        do {
            let token = String(repeating: "A", count: 64)
            try OperatorPolicy.validateToken(token)
            checks += 1
            for invalid in ["", String(repeating: "a", count: 31), String(repeating: "a", count: 1025), token + "\n", token + " ", token + "\u{00e9}"] {
                try requireReject { try OperatorPolicy.validateToken(invalid) }
            }
            for (action, method) in OperatorPolicy.methods {
                let request = try OperatorPolicy.request(action: action, token: token)
                try require(request.url?.absoluteString == OperatorPolicy.serviceURL + "/" + action)
                try require(request.httpMethod == method)
                try require(request.httpBody == nil)
                try require(request.value(forHTTPHeaderField: "Authorization") == "Bearer " + token)
                try require(request.url?.query == nil && request.url?.user == nil && request.url?.password == nil)
                try require(request.httpShouldHandleCookies == false)
            }
            for action in ["https://evil.example", "../report", "status?account=other", "/status", "charge", "refund"] {
                try requireReject { _ = try OperatorPolicy.request(action: action, token: token) }
            }
            let trusted = URL(fileURLWithPath: "/Applications/NOSHASHI Operator.app/Contents/Resources/index.html")
            try require(OperatorPolicy.isTrustedDocument(trusted, trusted: trusted))
            for invalid in [URL(string: "https://noshashi-operator.joshedmond18.workers.dev")!,
                            URL(fileURLWithPath: "/tmp/index.html"), URL(string: trusted.absoluteString + "?token=bad")!,
                            URL(string: trusted.absoluteString + "#frame")!] {
                try require(!OperatorPolicy.isTrustedDocument(invalid, trusted: trusted))
            }
            try require(OperatorPolicy.validMessageID("abc_123-DEF"))
            try require(!OperatorPolicy.validMessageID(""))
            try require(!OperatorPolicy.validMessageID("quote\";alert(1)"))
            try require(!OperatorPolicy.validMessageID(String(repeating: "a", count: 101)))
            let malicious = "</script><img onerror='attack()'> \" ); attack(); // \u{2028}\u{2029}"
            let json = try OperatorPolicy.replyJSON(["id": "safe", "ok": true, "data": ["title": malicious]])
            let decoded = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
            try require((decoded?["data"] as? [String: Any])?["title"] as? String == malicious)
            try require(!json.contains("<") && !json.contains(">") && !json.contains("\u{2028}") && !json.contains("\u{2029}"))
            let memory = MemoryTokenStore()
            let connection = OperatorConnection(store: memory)
            try require(try connection.metadata()["storedToken"] as? Bool == false)
            try requireReject { try connection.persistValidatedToken("short") }
            try require(memory.writes == 0)
            try connection.persistValidatedToken(token)
            try require(memory.writes == 1)
            let metadata = try connection.metadata()
            try require(metadata["storedToken"] as? Bool == true)
            try require(metadata["token"] == nil && metadata["Authorization"] == nil)
            try require(try connection.token() == token)
            try connection.disconnect()
            try require(try connection.token() == nil)
            // Add-on policy: Google inputs, drafts, web addresses, AI providers, updates.
            try require(PlusPolicy.validClientID("123456789012-abcdefghijklmnop0123456789abcdef.apps.googleusercontent.com"))
            for bad in ["", "evil.example", "123-abc.apps.googleusercontent.com.evil.example"] { try require(!PlusPolicy.validClientID(bad)) }
            try require(PlusPolicy.validEmail("ada@example.com") && !PlusPolicy.validEmail("ada@example.com\r\nBcc: x@y.z") && !PlusPolicy.validEmail("not-an-address"))
            try require(!PlusPolicy.validEmail("ada@example.com\n") && !PlusPolicy.validModel("llama3\n") && !PlusPolicy.validReferences("<a@b.c>\r\n<d@e.f>"))
            let raw = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Re: Thursday", body: "Hi Ada,\n\nThursday works.", inReplyTo: "<abc@mail.example>", references: "<a@b.c> <abc@mail.example>")
            try require(raw.hasPrefix("To: ada@example.com\r\nSubject: Re: Thursday\r\n"))
            try require(raw.contains("In-Reply-To: <abc@mail.example>\r\n") && raw.contains("Content-Transfer-Encoding: base64"))
            try require(!raw.lowercased().contains("bcc:"))
            try require(PlusPolicy.encodeHeader("Réunion") == "=?UTF-8?B?" + Data("Réunion".utf8).base64EncodedString() + "?=")
            try requireReject { _ = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Hi\r\nBcc: everyone@example.com", body: "x", inReplyTo: nil, references: nil) }
            try requireReject { _ = try PlusPolicy.draftMessage(to: "a@b.co\nCc: c@d.co", subject: "Hi", body: "x", inReplyTo: nil, references: nil) }
            try requireReject { _ = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Hi\nBcc: x@y.z", body: "x", inReplyTo: nil, references: nil) }
            try requireReject { _ = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Hi\rBcc: x@y.z", body: "x", inReplyTo: nil, references: nil) }
            try requireReject { _ = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Hi", body: "  \n ", inReplyTo: nil, references: nil) }
            try requireReject { _ = try PlusPolicy.draftMessage(to: "ada@example.com", subject: "Hi", body: "x", inReplyTo: "<a>\r\nBcc: x", references: nil) }
            try require(PlusPolicy.trimQuoted("Sounds good.\n\nOn Mon, Ada wrote:\n> earlier") == "Sounds good.\n")
            try require(PlusPolicy.isPublicHTTPS(URL(string: "https://en.wikipedia.org/wiki/XRP_Ledger")))
            for bad in ["http://example.com", "https://localhost/x", "https://127.0.0.1/", "https://[::1]/", "https://printer.local/", "https://intranet/",
                        "https://user:pass@example.com/", "https://192.168.1.1/admin", "https://example.com:8443/", "file:///etc/passwd"] {
                try require(!PlusPolicy.isPublicHTTPS(URL(string: bad)))
            }
            try require(PlusPolicy.aiEndpoints.values.allSatisfy { $0.hasPrefix("https://") || $0.hasPrefix("http://localhost:11434/") })
            try require(PlusPolicy.aiEndpoints["ollama"] != nil && !PlusPolicy.aiNeedsKey.contains("ollama"))
            try require(PlusPolicy.validModel("meta-llama/llama-3.3-70b-instruct:free") && !PlusPolicy.validModel("x\" ; rm"))
            try require(PlusPolicy.isUpdateHost(URL(string: "https://objects.githubusercontent.com/x")) && !PlusPolicy.isUpdateHost(URL(string: "https://evil.example/x")))
            try require(!PlusPolicy.isUpdateHost(URL(string: "http://github.com/x")))
            try require(PlusPolicy.isNewer(build: 12, than: 9) && !PlusPolicy.isNewer(build: 9, than: 9))
            try require(PlusPolicy.sha256Hex(Data("abc".utf8)) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
            try require(PlusPolicy.validSHA256(PlusPolicy.sha256Hex(Data())) && !PlusPolicy.validSHA256("XYZ"))
            try require(PlusPolicy.codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
            try require(PlusPolicy.query([("q", "a+b c&d")]) == "q=a%2Bb%20c%26d")
            // Built-in Google client: used only when both values are well formed.
            let goodID = "123456789012-abcdefghijklmnop0123456789abcdef.apps.googleusercontent.com"
            try require(PlusPolicy.builtInGoogleClient(["NOSHASHIGoogleClientID": goodID, "NOSHASHIGoogleClientSecret": "GOCSPX-abcdefghijklmnop"])?.id == goodID)
            try require(PlusPolicy.builtInGoogleClient(["NOSHASHIGoogleClientID": goodID]) == nil)
            try require(PlusPolicy.builtInGoogleClient(["NOSHASHIGoogleClientID": "evil.example", "NOSHASHIGoogleClientSecret": "GOCSPX-abcdefghijklmnop"]) == nil)
            try require(PlusPolicy.builtInGoogleClient(nil) == nil)
            // Stripe: restricted keys only, never a full secret key.
            try require(PlusPolicy.validRestrictedStripeKey("rk_live_" + String(repeating: "a", count: 24)))
            try require(PlusPolicy.validRestrictedStripeKey("rk_test_" + String(repeating: "B9", count: 12)))
            for bad in ["sk_live_" + String(repeating: "a", count: 24), "pk_live_" + String(repeating: "a", count: 24), "rk_live_short", "rk_live_" + String(repeating: "a", count: 24) + "\n", ""] {
                try require(!PlusPolicy.validRestrictedStripeKey(bad))
            }
            try require(PlusPolicy.validStripeID("sub_1ABCdef234") && !PlusPolicy.validStripeID("cus_123456") && !PlusPolicy.validStripeID("sub_1&x=y"))
            try require(PlusPolicy.validISODate("2026-12-01T08:00:00Z") && PlusPolicy.validISODate("2026-12-01T08:00:00.123Z") && !PlusPolicy.validISODate("yesterday"))
            // Coder: paths stay inside the chosen folder, through symlinks; never inside .git.
            let fm = FileManager.default
            let sandbox = fm.temporaryDirectory.appendingPathComponent("operator-coder-\(UUID().uuidString)", isDirectory: true)
            let project = sandbox.appendingPathComponent("project", isDirectory: true)
            try fm.createDirectory(at: project.appendingPathComponent("src"), withIntermediateDirectories: true)
            try fm.createDirectory(at: project.appendingPathComponent(".git"), withIntermediateDirectories: true)
            try fm.createSymbolicLink(at: project.appendingPathComponent("escape"), withDestinationURL: sandbox)
            defer { try? fm.removeItem(at: sandbox) }
            let root = project.path
            try require(PlusPolicy.coderPath(root: root, relative: "src/app.ts") != nil)
            try require(PlusPolicy.coderPath(root: root, relative: "new/dir/file.swift") != nil)
            try require(PlusPolicy.coderPath(root: root, relative: "") != nil)
            for bad in ["../outside.txt", "src/../../outside.txt", "/etc/passwd", "~/x", "escape/project-sibling.txt", "escape", "src/\nx", "new/../../x"] {
                try require(PlusPolicy.coderPath(root: root, relative: bad) == nil)
            }
            try require(PlusPolicy.coderWritable(PlusPolicy.coderPath(root: root, relative: "src/app.ts")!, root: root))
            try require(!PlusPolicy.coderWritable(PlusPolicy.coderPath(root: root, relative: ".git/config")!, root: root))
            try require(!PlusPolicy.coderWritable(PlusPolicy.coderPath(root: root, relative: "")!, root: root))
            try require(PlusPolicy.occurrences(of: "ab", in: "abcab") == 2 && PlusPolicy.occurrences(of: "zz", in: "abc") == 0)
            let long = String(repeating: "a", count: 1000) + "END"
            let clipped = PlusPolicy.clip(long, max: 100)
            try require(clipped.count < 200 && clipped.hasSuffix("END") && clipped.contains("characters cut"))
            print("Native self-test passed (\(checks) checks; no real Keychain or network access)")
            return 0
        } catch {
            let where_ = (error as? OperatorFailure)?.code ?? "an unexpected error: \(error)"
            print("Native self-test failed after \(checks) passing checks: \(where_)")
            return 1
        }
    }
}
