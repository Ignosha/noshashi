import AppKit
import Foundation

/// The Coder: an engineering agent working in one folder the owner picked.
///
/// Reading, listing, searching and `git diff` run freely inside that folder.
/// Every file write or edit, and every shell command, is shown to the owner in
/// a native dialog first, so a model, or a page, can never change files or run
/// anything the owner did not see. Paths are resolved through symlinks and
/// must stay inside the folder; nothing is written inside `.git`.
@MainActor
final class Coder {
    static let shared = Coder()

    private var allowEdits = false
    private var allowedCommands = Set<String>()

    var root: String? {
        guard let path = UserDefaults.standard.string(forKey: "coderRoot") else { return nil }
        var isDir: ObjCBool = false
        return FileManager.default.fileExists(atPath: path, isDirectory: &isDir) && isDir.boolValue ? path : nil
    }

    func status() -> [String: Any] {
        guard let root = root else { return ["root": NSNull(), "name": NSNull(), "git": false] }
        return ["root": root, "name": URL(fileURLWithPath: root).lastPathComponent,
                "git": FileManager.default.fileExists(atPath: root + "/.git")]
    }

    private func requireRoot() throws -> String {
        guard let root = root else { throw OperatorFailure("coder_no_folder") }
        return root
    }

    private func resolve(_ p: [String: Any], key: String = "path") throws -> (root: String, url: URL, relative: String) {
        let root = try requireRoot()
        let relative = (p[key] as? String ?? "").trimmingCharacters(in: .whitespaces)
        guard let url = PlusPolicy.coderPath(root: root, relative: relative) else { throw OperatorFailure("coder_path_denied") }
        return (root, url, relative)
    }

    // MARK: Folder

    func open() -> [String: Any] {
        NSApp.activate(ignoringOtherApps: true)
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "Open for the Coder"
        panel.message = "The Coder can read this folder. It asks you before it changes a file or runs a command."
        if panel.runModal() == .OK, let url = panel.url {
            UserDefaults.standard.set(url.standardizedFileURL.path, forKey: "coderRoot")
            allowEdits = false
            allowedCommands = []
        }
        return status()
    }

    func close() -> [String: Any] {
        UserDefaults.standard.removeObject(forKey: "coderRoot")
        allowEdits = false
        allowedCommands = []
        return status()
    }

    // MARK: Reading

    func list(_ p: [String: Any]) throws -> [String: Any] {
        let (root, url, _) = try resolve(p)
        let base = URL(fileURLWithPath: root).standardizedFileURL.resolvingSymlinksInPath().path
        let fm = FileManager.default
        var isDir: ObjCBool = false
        guard fm.fileExists(atPath: url.path, isDirectory: &isDir), isDir.boolValue else { throw OperatorFailure("coder_not_found") }
        let depth = min(max(p["depth"] as? Int ?? 3, 1), 8)
        var entries: [String] = []
        var truncated = false
        let startDepth = url.pathComponents.count
        guard let walker = fm.enumerator(at: url, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsPackageDescendants]) else { throw OperatorFailure("coder_not_found") }
        for case let item as URL in walker {
            let name = item.lastPathComponent
            let dir = (try? item.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
            if dir && PlusPolicy.coderSkipDirs.contains(name) { walker.skipDescendants(); continue }
            if name == ".DS_Store" { continue }
            if item.pathComponents.count - startDepth >= depth, dir { walker.skipDescendants() }
            let rel = String(item.standardizedFileURL.resolvingSymlinksInPath().path.dropFirst(base.count + 1))
            entries.append(dir ? rel + "/" : rel)
            if entries.count >= 1500 { truncated = true; break }
        }
        return ["entries": entries.sorted(), "truncated": truncated]
    }

    func read(_ p: [String: Any]) throws -> [String: Any] {
        let (_, url, _) = try resolve(p)
        guard let data = FileManager.default.contents(atPath: url.path) else { throw OperatorFailure("coder_not_found") }
        guard !data.prefix(8192).contains(0) else { throw OperatorFailure("coder_binary") }
        let text = String(decoding: data.prefix(PlusPolicy.coderMaxRead), as: UTF8.self)
        return ["content": text, "bytes": data.count, "truncated": data.count > PlusPolicy.coderMaxRead]
    }

    func search(_ p: [String: Any]) throws -> [String: Any] {
        let (root, url, _) = try resolve(p)
        guard let query = p["query"] as? String, !query.isEmpty, query.utf8.count <= 500, PlusPolicy.singleLine(query) else { throw OperatorFailure("coder_bad_query") }
        let useRegex = p["regex"] as? Bool ?? false
        let regex = useRegex ? try? NSRegularExpression(pattern: query, options: [.caseInsensitive]) : nil
        if useRegex && regex == nil { throw OperatorFailure("coder_bad_query") }
        let base = URL(fileURLWithPath: root).standardizedFileURL.resolvingSymlinksInPath().path
        let fm = FileManager.default
        var hits: [String] = []
        var scanned = 0
        guard let walker = fm.enumerator(at: url, includingPropertiesForKeys: [.isDirectoryKey, .fileSizeKey], options: [.skipsPackageDescendants]) else { throw OperatorFailure("coder_not_found") }
        outer: for case let item as URL in walker {
            let values = try? item.resourceValues(forKeys: [.isDirectoryKey, .fileSizeKey])
            if values?.isDirectory == true {
                if PlusPolicy.coderSkipDirs.contains(item.lastPathComponent) { walker.skipDescendants() }
                continue
            }
            guard (values?.fileSize ?? 0) <= 1_000_000, let data = fm.contents(atPath: item.path), !data.prefix(8192).contains(0) else { continue }
            scanned += 1
            if scanned > 8000 { break }
            let text = String(decoding: data, as: UTF8.self)
            let rel = String(item.standardizedFileURL.resolvingSymlinksInPath().path.dropFirst(base.count + 1))
            for (n, line) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                let s = String(line)
                let found: Bool
                if let regex = regex { found = regex.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil }
                else { found = s.range(of: query, options: .caseInsensitive) != nil }
                if found {
                    hits.append("\(rel):\(n + 1): \(s.trimmingCharacters(in: .whitespaces).prefix(240))")
                    if hits.count >= 200 { break outer }
                }
            }
        }
        return ["matches": hits, "truncated": hits.count >= 200]
    }

    // MARK: Changing files (always the owner's call)

    private func confirm(title: String, detail: String, action: String, remember: String?) -> (ok: Bool, remember: Bool) {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = String(detail.prefix(1800))
        alert.alertStyle = .warning
        alert.addButton(withTitle: action)
        alert.addButton(withTitle: "Don't Allow")
        if let remember = remember {
            alert.showsSuppressionButton = true
            alert.suppressionButton?.title = remember
        }
        let ok = alert.runModal() == .alertFirstButtonReturn
        return (ok, ok && alert.suppressionButton?.state == .on)
    }

    private func approveEdit(_ relative: String, _ preview: String) throws {
        let root = try requireRoot()
        if allowEdits { return }
        let answer = confirm(title: "Let the Coder change \(relative)?",
                             detail: "In \(root)\n\n\(preview)",
                             action: "Allow", remember: "Allow file changes in this folder until I quit")
        guard answer.ok else { throw OperatorFailure("coder_declined") }
        if answer.remember { allowEdits = true }
    }

    func write(_ p: [String: Any]) throws -> [String: Any] {
        let (root, url, relative) = try resolve(p)
        guard PlusPolicy.coderWritable(url, root: root) else { throw OperatorFailure("coder_path_denied") }
        guard let content = p["content"] as? String, content.utf8.count <= 1_000_000 else { throw OperatorFailure("coder_too_large") }
        let exists = FileManager.default.fileExists(atPath: url.path)
        try approveEdit(relative, (exists ? "Replace the whole file with:\n\n" : "Create it with:\n\n") + content.prefix(1200))
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(content.utf8).write(to: url, options: .atomic)
        return ["path": relative, "created": !exists, "bytes": content.utf8.count]
    }

    func edit(_ p: [String: Any]) throws -> [String: Any] {
        let (root, url, relative) = try resolve(p)
        guard PlusPolicy.coderWritable(url, root: root) else { throw OperatorFailure("coder_path_denied") }
        guard let old = p["old"] as? String, !old.isEmpty, let new = p["new"] as? String, old != new,
              old.utf8.count <= 200_000, new.utf8.count <= 200_000 else { throw OperatorFailure("coder_bad_edit") }
        guard let data = FileManager.default.contents(atPath: url.path), !data.prefix(8192).contains(0) else { throw OperatorFailure("coder_not_found") }
        let text = String(decoding: data, as: UTF8.self)
        let all = p["all"] as? Bool ?? false
        let count = PlusPolicy.occurrences(of: old, in: text)
        guard count > 0 else { throw OperatorFailure("edit_no_match") }
        guard count == 1 || all else { throw OperatorFailure("edit_ambiguous") }
        try approveEdit(relative, "Replace\(count > 1 ? " \(count) times" : ""):\n\(old.prefix(700))\n\nwith:\n\(new.prefix(700))")
        let updated = text.replacingOccurrences(of: old, with: new)
        try Data(updated.utf8).write(to: url, options: .atomic)
        return ["path": relative, "replaced": count]
    }

    // MARK: Commands (always the owner's call)

    func run(_ p: [String: Any]) async throws -> [String: Any] {
        let root = try requireRoot()
        guard let command = p["command"] as? String, !command.trimmingCharacters(in: .whitespaces).isEmpty,
              command.utf8.count <= 4000, !command.contains("\u{0}") else { throw OperatorFailure("coder_bad_command") }
        let timeout = TimeInterval(min(max(p["timeout"] as? Int ?? 120, 5), 600))
        if !allowedCommands.contains(command) {
            let answer = confirm(title: "Let the Coder run this command?", detail: "\(command)\n\nIn \(root), for up to \(Int(timeout)) seconds.",
                                 action: "Run", remember: "Don't ask again for this exact command until I quit")
            guard answer.ok else { throw OperatorFailure("coder_declined") }
            if answer.remember { allowedCommands.insert(command) }
        }
        let result = await Coder.process("/bin/zsh", ["-l", "-c", command], in: root, timeout: timeout)
        return ["exitCode": Int(result.code), "output": result.output, "timedOut": result.timedOut]
    }

    func diff() async throws -> [String: Any] {
        let root = try requireRoot()
        guard FileManager.default.fileExists(atPath: root + "/.git") else { throw OperatorFailure("coder_not_git") }
        let git = ["--no-pager", "-c", "core.quotepath=off", "-c", "color.ui=never"]
        let status = await Coder.process("/usr/bin/git", git + ["status", "--short"], in: root, timeout: 30)
        let changes = await Coder.process("/usr/bin/git", git + ["diff", "--no-ext-diff", "--no-textconv", "--stat", "--patch"], in: root, timeout: 30)
        return ["status": status.output, "diff": changes.output]
    }

    /// Runs one process in the folder: no stdin, combined output kept to a
    /// bounded size, interrupted at the deadline and killed if it ignores that.
    nonisolated static func process(_ tool: String, _ arguments: [String], in directory: String, timeout: TimeInterval) async -> (code: Int32, output: String, timedOut: Bool) {
        await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: tool)
                process.arguments = arguments
                process.currentDirectoryURL = URL(fileURLWithPath: directory)
                var env = ProcessInfo.processInfo.environment
                for (k, v) in ["CI": "1", "TERM": "dumb", "NO_COLOR": "1", "GIT_PAGER": "cat", "PAGER": "cat", "GIT_TERMINAL_PROMPT": "0"] { env[k] = v }
                process.environment = env
                let pipe = Pipe()
                process.standardOutput = pipe
                process.standardError = pipe
                process.standardInput = FileHandle.nullDevice
                let sink = OutputSink()
                pipe.fileHandleForReading.readabilityHandler = { handle in sink.append(handle.availableData) }
                let done = DispatchSemaphore(value: 0)
                process.terminationHandler = { _ in done.signal() }
                do { try process.run() } catch {
                    pipe.fileHandleForReading.readabilityHandler = nil
                    continuation.resume(returning: (-1, "The command could not be started.", false))
                    return
                }
                var timedOut = false
                if done.wait(timeout: .now() + timeout) == .timedOut {
                    timedOut = true
                    process.interrupt()
                    if done.wait(timeout: .now() + 3) == .timedOut {
                        kill(process.processIdentifier, SIGKILL)
                        _ = done.wait(timeout: .now() + 3)
                    }
                }
                Thread.sleep(forTimeInterval: 0.1)
                pipe.fileHandleForReading.readabilityHandler = nil
                let text = String(decoding: sink.data(), as: UTF8.self)
                continuation.resume(returning: (process.isRunning ? -1 : process.terminationStatus, PlusPolicy.clip(text, max: PlusPolicy.coderMaxOutput), timedOut))
            }
        }
    }
}

/// Collects a process's output from the pipe's handler thread, bounded.
final class OutputSink: @unchecked Sendable {
    private let lock = NSLock()
    private var buffer = Data()
    func append(_ chunk: Data) {
        lock.lock()
        if buffer.count < 2_000_000 { buffer.append(chunk.prefix(2_000_000 - buffer.count)) }
        lock.unlock()
    }
    func data() -> Data {
        lock.lock()
        defer { lock.unlock() }
        return buffer
    }
}
