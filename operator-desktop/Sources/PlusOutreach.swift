import AppKit
import Foundation

@MainActor
final class OutreachBoard {
    static let shared = OutreachBoard()
    private let defaults = UserDefaults.standard
    private var path: String? { defaults.string(forKey: "outreachCSV") }
    func read(choose: Bool) throws -> [String: Any] {
        if choose {
            let panel = NSOpenPanel()
            panel.title = "Choose the private outreach/contacts.csv"
            panel.allowsMultipleSelection = false
            if panel.runModal() == .OK, let url = panel.url {
                guard url.lastPathComponent == "contacts.csv" else { throw OperatorFailure("outreach_file") }
                defaults.set(url.path, forKey: "outreachCSV")
            }
        }
        guard let path = path else { return ["connected": false] }
        let file = URL(fileURLWithPath: path)
        guard let bytes = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize, bytes <= 2000000,
              let csv = try? String(contentsOf: file, encoding: .utf8) else { throw OperatorFailure("outreach_file") }
        return ["connected": true, "csv": csv, "history": defaults.dictionary(forKey: "outreachDraftHistory") ?? [:]]
    }

    func record(_ p: [String: Any]) throws -> [String: Any] {
        guard let email = p["email"] as? String, PlusPolicy.validEmail(email),
              let kind = p["kind"] as? String, ["first","followup","sent"].contains(kind) else { throw OperatorFailure("invalid_action") }
        var history = defaults.dictionary(forKey: "outreachDraftHistory") as? [String:[String:Any]] ?? [:]
        var row = history[email] ?? [:]
        let now = Date().timeIntervalSince1970
        if kind == "sent" {
            guard row["first"] != nil, row["sent"] == nil else { throw OperatorFailure("outreach_history") }
            row["sent"] = now
        } else {
            guard row[kind] == nil, let text = p["text"] as? String, !text.isEmpty, text.utf8.count <= 16000,
                  let html = p["html"] as? String, html.utf8.count <= 100000 else { throw OperatorFailure("outreach_history") }
            if kind == "followup" {
                guard let sent = row["sent"] as? Double, now - sent >= 604800 else { throw OperatorFailure("outreach_history") }
            }
            row[kind] = text
            row[kind + "HTML"] = html
        }
        history[email] = row
        defaults.set(history, forKey: "outreachDraftHistory")
        return try read(choose: false)
    }
}
