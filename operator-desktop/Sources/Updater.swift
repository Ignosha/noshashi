import AppKit
import Foundation

/// Keeps the Operator current. Each merge to main that changes the app is
/// built by GitHub Actions and published as a release tagged
/// `operator-v<version>` with `operator-update.json` (version, build number,
/// the ZIP's SHA-256). This checks those releases, downloads a newer build in
/// the background, verifies the SHA-256, the bundle identifier, the build
/// number and the code signature, and installs it when the app quits or when
/// the owner presses Restart to update. Nothing runs that failed a check.
@MainActor
final class Updater {
    static let shared = Updater()
    var emit: ([String: Any]) -> Void = { _ in }

    enum State: String { case idle, checking, downloading, ready, current, error }
    private(set) var state: State = .idle
    private(set) var version: String?
    private(set) var notes: String?
    private var staged: URL?
    private var timer: Timer?

    var currentBuild: Int { return Int(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0") ?? 0 }
    var currentVersion: String { return Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0" }
    var automatic: Bool {
        get { UserDefaults.standard.object(forKey: "autoUpdate") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "autoUpdate") }
    }

    func status() -> [String: Any] {
        return ["state": state.rawValue, "current": currentVersion, "build": currentBuild, "version": nullable(version),
                "notes": nullable(notes), "automatic": automatic, "canInstall": canReplaceBundle]
    }

    private func set(_ s: State) {
        state = s
        var event = status()
        event["type"] = "update"
        emit(event)
    }

    func start() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in Task { await self?.check(userInitiated: false) } }
        timer = Timer.scheduledTimer(withTimeInterval: 6 * 3600, repeats: true) { [weak self] _ in Task { await self?.check(userInitiated: false) } }
    }

    private var canReplaceBundle: Bool {
        let parent = Bundle.main.bundleURL.deletingLastPathComponent().path
        return FileManager.default.isWritableFile(atPath: parent) && !Bundle.main.bundlePath.hasPrefix("/Volumes/")
    }

    private func fetch(_ url: URL, maxBytes: Int, accept: String) async throws -> Data {
        var request = URLRequest(url: url)
        request.setValue(accept, forHTTPHeaderField: "Accept")
        let response = try await BoundedFetch.run(request, maxBytes: maxBytes, timeout: 120, allowRedirect: PlusPolicy.isUpdateHost)
        guard response.status == 200, PlusPolicy.isUpdateHost(response.url ?? url) else { throw OperatorFailure("update_unavailable") }
        return response.data
    }

    func check(userInitiated: Bool) async {
        guard state != .checking, state != .downloading, state != .ready else { return }
        if !automatic && !userInitiated { return }
        set(.checking)
        do {
            let releasesData = try await fetch(URL(string: PlusPolicy.releasesURL)!, maxBytes: 4_194_304, accept: "application/vnd.github+json")
            guard let releases = try JSONSerialization.jsonObject(with: releasesData) as? [[String: Any]] else { throw OperatorFailure("update_unavailable") }
            guard let release = releases.first(where: { ($0["tag_name"] as? String)?.hasPrefix(PlusPolicy.releaseTagPrefix) == true && $0["draft"] as? Bool != true && $0["prerelease"] as? Bool != true }),
                  let assets = release["assets"] as? [[String: Any]],
                  let manifestURL = (assets.first { $0["name"] as? String == "operator-update.json" }?["browser_download_url"] as? String).flatMap(URL.init(string:)) else {
                set(.current); return
            }
            let manifest = try JSON.object(try await fetch(manifestURL, maxBytes: 65_536, accept: "application/octet-stream"))
            guard let build = manifest["build"] as? Int, let newVersion = manifest["version"] as? String, newVersion.utf8.count <= 40,
                  let zipName = manifest["zip"] as? String, zipName.hasSuffix(".zip"), !zipName.contains("/"),
                  let sha = manifest["sha256"] as? String, PlusPolicy.validSHA256(sha) else { throw OperatorFailure("update_unavailable") }
            guard PlusPolicy.isNewer(build: build, than: currentBuild) else { set(.current); return }
            if let minimum = manifest["minimumSystemVersion"] as? String {
                let parts = minimum.split(separator: ".").compactMap { Int($0) }
                let needed = OperatingSystemVersion(majorVersion: parts.first ?? 12, minorVersion: parts.count > 1 ? parts[1] : 0, patchVersion: 0)
                guard ProcessInfo.processInfo.isOperatingSystemAtLeast(needed) else { set(.current); return }
            }
            guard let zipURL = (assets.first { $0["name"] as? String == zipName }?["browser_download_url"] as? String).flatMap(URL.init(string:)) else { throw OperatorFailure("update_unavailable") }
            version = newVersion
            notes = (manifest["notes"] as? String).map { String($0.prefix(500)) }
            set(.downloading)
            let zip = try await fetch(zipURL, maxBytes: PlusPolicy.maxUpdateBytes, accept: "application/octet-stream")
            guard PlusPolicy.sha256Hex(zip) == sha else { throw OperatorFailure("update_checksum") }
            staged = try stage(zip: zip, build: build)
            set(.ready)
        } catch {
            staged = nil
            set(.error)
        }
    }

    /// Unpacks into Caches and checks the bundle before it is trusted.
    private func stage(zip: Data, build: Int) throws -> URL {
        let fm = FileManager.default
        let root = fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("com.noshashi.operator/updates/\(build)", isDirectory: true)
        try? fm.removeItem(at: root)
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        let archive = root.appendingPathComponent("update.zip")
        try zip.write(to: archive)
        let unpacked = root.appendingPathComponent("unpacked", isDirectory: true)
        guard run("/usr/bin/ditto", ["-x", "-k", archive.path, unpacked.path]) == 0 else { throw OperatorFailure("update_invalid") }
        let app = unpacked.appendingPathComponent("NOSHASHI Operator.app", isDirectory: true)
        guard let info = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist")),
              info["CFBundleIdentifier"] as? String == "com.noshashi.operator",
              Int(info["CFBundleVersion"] as? String ?? "") == build,
              run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app.path]) == 0 else { throw OperatorFailure("update_invalid") }
        return app
    }

    @discardableResult
    private func run(_ tool: String, _ arguments: [String]) -> Int32 {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: tool)
        process.arguments = arguments
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        do { try process.run() } catch { return -1 }
        process.waitUntilExit()
        return process.terminationStatus
    }

    /// Replaces the running bundle after this process exits, keeping the old
    /// one until the copy succeeds; reopens the app if `relaunch`.
    func install(relaunch: Bool) -> Bool {
        guard state == .ready, let staged = staged, canReplaceBundle else { return false }
        let target = Bundle.main.bundlePath
        let script = """
        #!/bin/bash
        PID="$1"; SRC="$2"; DST="$3"; RELAUNCH="$4"
        for _ in $(seq 1 300); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done
        rm -rf "$DST.previous"
        if mv "$DST" "$DST.previous" && /usr/bin/ditto "$SRC" "$DST"; then
          rm -rf "$DST.previous"
        else
          rm -rf "$DST"; mv "$DST.previous" "$DST"
        fi
        /usr/bin/xattr -dr com.apple.quarantine "$DST" 2>/dev/null
        [ "$RELAUNCH" = "1" ] && /usr/bin/open "$DST"
        """
        let scriptURL = staged.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("install.sh")
        do {
            try script.write(to: scriptURL, atomically: true, encoding: .utf8)
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/bin/bash")
            process.arguments = [scriptURL.path, String(ProcessInfo.processInfo.processIdentifier), staged.path, target, relaunch ? "1" : "0"]
            try process.run()
            state = .idle
            return true
        } catch {
            return false
        }
    }
}
