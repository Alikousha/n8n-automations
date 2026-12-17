// Prints the next N days of calendar events as JSON lines (local, read-only).
import EventKit
import Foundation

let days = Int(CommandLine.arguments.dropFirst().first ?? "2") ?? 2
let store = EKEventStore()
let sem = DispatchSemaphore(value: 0)
var granted = false
store.requestFullAccessToEvents { ok, _ in granted = ok; sem.signal() }
_ = sem.wait(timeout: .now() + 60)
if !granted { print("{\"error\":\"no calendar access\"}"); exit(2) }
let cal = Calendar.current
let start = cal.startOfDay(for: Date())
let end = cal.date(byAdding: .day, value: days, to: start)!
let skip: Set<String> = ["Siri Suggestions", "Scheduled Reminders", "Birthdays"]
let pred = store.predicateForEvents(withStart: start, end: end, calendars: nil)
let f = ISO8601DateFormatter(); f.timeZone = TimeZone.current; f.formatOptions = [.withInternetDateTime]
for e in store.events(matching: pred) where !skip.contains(e.calendar.title) {
    let obj: [String: Any] = ["calendar": e.calendar.title, "start": f.string(from: e.startDate),
                              "end": f.string(from: e.endDate), "all_day": e.isAllDay,
                              "title": e.title ?? "", "location": e.location ?? ""]
    if let d = try? JSONSerialization.data(withJSONObject: obj), let s = String(data: d, encoding: .utf8) { print(s) }
}
