import AppKit
import Foundation

@MainActor
final class GitHubDesk {
    static let shared = GitHubDesk()
    private let item = KeychainItem(account: "github-repository-read")
    private let paths = [
        "pulls": "pulls?state=open&per_page=20",
        "issues": "issues?state=open&per_page=50",
        "mainFailures": "actions/runs?branch=main&event=push&status=failure&per_page=30",
        "runs": "actions/runs?per_page=20",
        "releases": "releases?per_page=10"
    ]

    func config() -> [String: Any] { ["connected": item.load() != nil] }

    func configure() throws -> [String: Any] {
        let alert = NSAlert()
        alert.messageText = "Connect Ignosha/noshashi"
        alert.informativeText = "Choose a fine-grained token for this repository with read-only access to Actions, Contents, Issues and Pull requests. The Operator only makes GET requests."
        let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 340, height: 26))
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        alert.addButton(withTitle: "Save in Keychain")
        alert.addButton(withTitle: "Cancel")
        if item.load() != nil { alert.addButton(withTitle: "Disconnect") }
        switch alert.runModal() {
        case .alertFirstButtonReturn:
            let token = field.stringValue
            guard PlusPolicy.singleLine(token), token.range(of: #"^github_pat_[a-zA-Z0-9_]{20,200}$"#, options: .regularExpression) != nil else { throw OperatorFailure("github_token") }
            try item.save(Data(token.utf8))
        case .alertThirdButtonReturn: item.delete()
        default: break
        }
        return config()
    }

    func page(_ p: [String: Any]) async throws -> [String: Any] {
        guard let section = p["section"] as? String, let path = paths[section],
              let url = URL(string: "https://api.github.com/repos/Ignosha/noshashi/" + path) else { throw OperatorFailure("invalid_action") }
        guard let data = item.load(), let key = String(data: data, encoding: .utf8) else { throw OperatorFailure("github_disconnected") }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let response = try await BoundedFetch.run(request, maxBytes: 4194304)
        guard response.status == 200 else {
            throw OperatorFailure(response.status == 401 ? "github_token" : "github_unavailable")
        }
        let payload = try JSONSerialization.jsonObject(with: response.data)
        let list = (section == "runs" || section == "mainFailures") ? (payload as? [String: Any])?["workflow_runs"] : payload
        guard let rows = list as? [[String: Any]] else { throw OperatorFailure("invalid_response") }
        return ["rows": rows.compactMap { row -> [String: String]? in
            if section == "issues" && row["pull_request"] != nil { return nil }
            guard let id = row["id"] as? Int else { return nil }
            var result = ["id": String(id)]
            result["title"] = row["title"] as? String ?? row["name"] as? String ?? row["tag_name"] as? String
            result["branch"] = row["head_branch"] as? String
            result["sha"] = row["head_sha"] as? String
            result["state"] = row["conclusion"] as? String ?? row["status"] as? String ?? row["state"] as? String
            result["number"] = (row["number"] as? Int).map { String($0) }
            return result
        }]
    }
}
