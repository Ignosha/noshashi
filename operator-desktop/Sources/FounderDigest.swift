import AppKit
import EventKit
import Foundation

@MainActor
final class FounderDigest {
    static let shared = FounderDigest()
    private let store = EKEventStore()
    private let prefs = UserDefaults.standard
    private var building = false
    private var timer: Timer?
    private var enabled: Bool { prefs.bool(forKey: "weeklyDigestEnabled") }

    func status() -> [String:Any] {
        ["enabled": enabled, "text": prefs.string(forKey:"weeklyDigestText") ?? "",
         "at": prefs.string(forKey:"weeklyDigestDate") ?? "", "building":building]
    }

    func start() {
        func check() {
            guard enabled, !building else { return }
            let prior = prefs.object(forKey:"weeklyDigestTime") as? Date
            var calendar = Calendar(identifier:.iso8601)
            calendar.timeZone = .current
            if let prior = prior, calendar.isDate(prior,equalTo:Date(),toGranularity:.weekOfYear) { return }
            Task { _ = await self.generate() }
        }
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 900, repeats:true) { _ in Task { @MainActor in check() } }
        check()
    }

    func setEnabled(_ value: Bool) -> [String:Any] {
        prefs.set(value,forKey:"weeklyDigestEnabled")
        start()
        return status()
    }

    func connect(_ type: EKEntityType) async throws {
        let allowed: Bool
        if #available(macOS 14, *) {
            if type == .event { allowed = try await store.requestFullAccessToEvents() }
            else { allowed = try await store.requestFullAccessToReminders() }
        } else {
            allowed = try await withCheckedThrowingContinuation { (c: CheckedContinuation<Bool,Error>) in
                store.requestAccess(to:type) { ok, error in
                    if let error = error { c.resume(throwing:error) } else { c.resume(returning:ok) }
                }
            }
        }
        guard allowed else { throw OperatorFailure("digest_permission") }
    }

    private func readable(_ type: EKEntityType) -> Bool {
        let state = EKEventStore.authorizationStatus(for:type)
        if #available(macOS 14, *) { return state == .fullAccess }
        return state == .authorized
    }

    func generate() async -> [String:Any] {
        guard !building else { return status() }
        building = true
        defer { building = false }
        let now = Date()
        let calendar = Calendar.current
        let start = calendar.date(byAdding:.day,value:-7,to:now)!
        let end = calendar.date(byAdding:.day,value:7,to:now)!
        var lines = ["Founder digest · " + DateFormatter.localizedString(from:now,dateStyle:.medium,timeStyle:.none)]
        if readable(.event) {
            let past = store.events(matching:store.predicateForEvents(withStart:start,end:now,calendars:nil))
            let upcoming = store.events(matching:store.predicateForEvents(withStart:now,end:end,calendars:nil)).sorted {$0.startDate < $1.startDate}
            lines.append("Calendar: " + String(past.count) + " events in the past seven days.")
            for event in upcoming.prefix(3) {
                lines.append("Upcoming: " + (event.title ?? "Untitled event") + " · " + DateFormatter.localizedString(from:event.startDate,dateStyle:.short,timeStyle:.short))
            }
        } else { lines.append("Apple Calendar is disconnected.") }
        if readable(.reminder) {
            let predicate = store.predicateForIncompleteReminders(withDueDateStarting:nil,ending:end,calendars:nil)
            let items: [EKReminder]? = await withCheckedContinuation { c in
                _ = store.fetchReminders(matching:predicate) { reminders in c.resume(returning:reminders) }
            }
            if let items = items {
                lines.append("Reminders overdue or due in the next seven days: " + String(items.count) + ".")
                lines += items.prefix(3).map { "Reminder: " + ($0.title ?? "Untitled reminder") }
            } else { lines.append("Reminders could not be read.") }
        } else { lines.append("Apple Reminders is disconnected.") }
        if let result = try? await PlusServices.shared.handle("feed-updates",[:]), let entries = result["entries"] as? [[String:Any]] {
            let parser = ISO8601DateFormatter()
            let fractional = ISO8601DateFormatter()
            fractional.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
            let recent = entries.filter { item in
                guard let raw = item["at"] as? String, let date = parser.date(from:raw) ?? fractional.date(from:raw) else { return false }
                return date >= start && date <= now
            }
            lines.append("Project feed: " + String(recent.count) + " recent entries from the past seven days.")
            lines += recent.prefix(3).compactMap { $0["title"] as? String }
        } else { lines.append("Project updates unavailable.") }
        prefs.set(lines.joined(separator:"\n"),forKey:"weeklyDigestText")
        prefs.set(now,forKey:"weeklyDigestTime")
        prefs.set(ISO8601DateFormatter().string(from:now),forKey:"weeklyDigestDate")
        var result = status()
        result["building"] = false
        return result
    }

    func add(_ p: [String:Any]) async throws -> [String:Any] {
        guard let title = p["title"] as? String, PlusPolicy.singleLine(title), !title.isEmpty, title.count <= 180,
              let raw = p["at"] as? String, let date = ISO8601DateFormatter().date(from:raw),
              let kind = p["kind"] as? String, ["event","reminder"].contains(kind) else { throw OperatorFailure("invalid_response") }
        let event = kind == "event"
        try await connect(event ? .event : .reminder)
        let alert = NSAlert()
        alert.messageText = event ? "Add a 30-minute Calendar event?" : "Add a reminder?"
        alert.informativeText = title + "\n" + DateFormatter.localizedString(from:date,dateStyle:.medium,timeStyle:.short)
        alert.addButton(withTitle:"Add"); alert.addButton(withTitle:"Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return ["added":false] }
        if event {
            guard let target = store.defaultCalendarForNewEvents else { throw OperatorFailure("digest_permission") }
            let entry = EKEvent(eventStore:store)
            entry.calendar = target; entry.title = title; entry.startDate = date; entry.endDate = date.addingTimeInterval(1800)
            try store.save(entry,span:.thisEvent)
        } else {
            guard let target = store.defaultCalendarForNewReminders() else { throw OperatorFailure("digest_permission") }
            let entry = EKReminder(eventStore:store)
            entry.calendar = target; entry.title = title
            entry.dueDateComponents = Calendar.current.dateComponents([.year,.month,.day,.hour,.minute],from:date)
            try store.save(entry,commit:true)
        }
        return ["added":true]
    }
}
