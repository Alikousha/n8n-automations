set d0 to current date
set hours of d0 to 0
set minutes of d0 to 0
set seconds of d0 to 0
set d1 to d0 + 2 * days
set out to ""
tell application "Calendar"
  repeat with c in calendars
    set cn to name of c
    if cn is not in {"Siri Suggestions", "Scheduled Reminders", "Birthdays"} then
      repeat with e in (every event of c whose start date ≥ d0 and start date < d1)
        set out to out & cn & tab & (start date of e as «class isot» as string) & tab & (allday event of e as string) & tab & summary of e & linefeed
      end repeat
    end if
  end repeat
end tell
return out
