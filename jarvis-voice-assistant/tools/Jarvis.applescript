set dir to POSIX path of (path to home folder) & "jarvis-voice-assistant" -- change to where you cloned this folder
try
	do shell script "test -d " & quoted form of dir
on error
	display dialog "Jarvis folder not found: edit the path in Jarvis.app." buttons {"OK"} default button 1 with title "Jarvis"
	return
end try
set isOn to (do shell script "pgrep -f [j]arvis_wake.py >/dev/null && echo yes || echo no")
if isOn is "yes" then
	set b to button returned of (display dialog "Jarvis is running." buttons {"Stop Jarvis", "Wake"} default button "Wake" with title "Jarvis")
	if b is "Wake" then
		do shell script "curl -s -X POST http://127.0.0.1:8765/trigger >/dev/null || true"
	else
		do shell script "pkill -f [j]arvis_wake.py; pkill -f [j]arvis-wake/assistant.py; pkill -f \"[u]ser-data-dir=.*chrome-jarvis-screen\"; pkill -f \"[o]llama (serve|runner)\"; true"
	end if
else
	do shell script "cd " & quoted form of dir & " && nohup ./jarvis-wake > cache/jarvis.log 2>&1 < /dev/null &"
end if
