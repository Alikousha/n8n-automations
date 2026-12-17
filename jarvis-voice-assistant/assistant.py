"""Jarvis's brain: reads Alex's calendar, mail and Instagram stats, writes the spoken briefing,
and answers spoken questions. Runs in the OpenJarvis venv (faster-whisper + Kokoro), all local
except the read-only Instagram stats call to your own n8n.

Talks JSON lines over stdin/stdout with jarvis_wake.py:
  {"cmd": "brief"}               -> {"text": ..., "wav": ...}
  {"cmd": "ask", "wav": path}    -> {"heard": ..., "text": ..., "wav": ..., "open": [...]}
Nothing is written to disk except the spoken WAVs in cache/.
"""

from __future__ import annotations

import datetime as dt
import email
import email.header
import imaplib
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
CALEVENTS = os.path.join(HERE, "tools", "calevents")
N8N_URL = os.environ.get("JARVIS_N8N_URL", "https://your-n8n.example.com").rstrip("/")
IG_URL = N8N_URL + "/webhook/jarvis/ig-stats"
IG_KEY = os.path.join(HERE, "secrets", "ig_key")
DEMO_MAIL = os.path.join(HERE, "demo_mail.txt")   # delete this file to read the real inbox again
OLLAMA = "http://127.0.0.1:11434/api/chat"
MODEL = "qwen3.5:2b"  # 9b is too big for 16 GB next to Chrome: it swaps from the SSD
VOICE = "am_michael"
REFRESH_S = 300

# things Jarvis can open when asked ("open my Instagram")
OPENERS = {
    "mail": ["-a", "Google Chrome", "https://mail.google.com/"],
    "calendar": ["-a", "Calendar"],
    "instagram": ["-a", "Google Chrome", "https://www.instagram.com/"],
}

# websites Jarvis can open by name ("open YouTube")
SITES = {
    "youtube": "https://www.youtube.com/", "linkedin": "https://www.linkedin.com/feed/",
    "upwork": "https://www.upwork.com/nx/find-work/", "n8n": N8N_URL + "/",
    "website": "https://example.com/",
    "google": "https://www.google.com/", "maps": "https://maps.google.com/", "drive": "https://drive.google.com/",
    "tiktok": "https://www.tiktok.com/", "facebook": "https://www.facebook.com/",
}
APP_DIRS = ["/Applications", "/System/Applications", "/System/Applications/Utilities",
            os.path.expanduser("~/Applications")]

PERSONA = (
    "You are Jarvis, Alex's personal assistant, like a calm, warm, slightly witty human assistant. "
    "Alex runs a small business. You talk out loud, so reply like a person in a conversation: "
    "short natural sentences, no markdown, no lists, no emoji, no URLs. "
    "For his mail, calendar and Instagram use only the facts in the DATA block; never invent emails, events or numbers. "
    "For small talk or general questions just chat naturally. "
    "If a source says NOT CONNECTED, say so in a few words. Use his name now and then, not every time."
)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ------------------------------------------------------------------ sources
def _day(start) -> str:
    """'Today' / 'Tomorrow' instead of a weekday: the small model mixes weekdays up."""
    d = (start.date() - dt.date.today()).days
    return {0: "Today", 1: "Tomorrow"}.get(d, start.strftime("%A"))


def get_calendar() -> str:
    """Today + tomorrow. EventKit helper first (fast, needs Calendar access), AppleScript fallback."""
    lines = []
    try:
        out = subprocess.run([CALEVENTS, "2"], capture_output=True, text=True, timeout=70).stdout
        rows = [json.loads(l) for l in out.splitlines() if l.strip()]
        if rows and "error" in rows[0]:
            raise RuntimeError(rows[0]["error"])
        for r in rows:
            start = dt.datetime.fromisoformat(r["start"])
            when = _day(start) + (" all day" if r["all_day"] else start.strftime(" %H:%M"))
            loc = f" at {r['location']}" if r.get("location") else ""
            lines.append(f"{when}: {r['title']}{loc}")
    except Exception as e:  # no EventKit access -> AppleScript (slower, no repeating events)
        log("calendar: EventKit unavailable:", e)
        script = os.path.join(HERE, "tools", "cal.applescript")
        try:
            out = subprocess.run(["osascript", script], capture_output=True, text=True, timeout=90).stdout
            for l in out.splitlines():
                parts = l.split("\t")
                if len(parts) == 4:
                    start = dt.datetime.fromisoformat(parts[1])
                    when = _day(start) + (" all day" if parts[2] == "true" else start.strftime(" %H:%M"))
                    lines.append(f"{when}: {parts[3]}")
        except Exception as e2:
            return f"CALENDAR: NOT CONNECTED ({e2.__class__.__name__})"
    today = dt.date.today().strftime("%A %d %B")
    def part(day):
        hits = [l.split(": ", 1)[0].split(" ", 1)[1] + " " + l.split(": ", 1)[1] for l in lines if l.startswith(day + " ")]
        return "; ".join(hits) if hits else "nothing"
    return (f"CALENDAR (now it is {dt.datetime.now():%H:%M} on {today}):\n"
            f"TODAY: {part('Today')}\nTOMORROW: {part('Tomorrow')}")


def _dec(v) -> str:
    return str(email.header.make_header(email.header.decode_header(v or ""))).strip()


def get_mail() -> str:
    """Unread Gmail from the last 3 days (sender + subject), via your own n8n Gmail (read-only); IMAP as fallback."""
    if os.path.exists(DEMO_MAIL):   # filming: a fictional inbox, so no real names are read out on camera
        return open(DEMO_MAIL).read()
    try:
        req = urllib.request.Request(IG_URL.replace("/ig-stats", "/mail"), headers={"x-jarvis-key": open(IG_KEY).read().strip()})
        d = json.load(urllib.request.urlopen(req, timeout=25))
        rows = "\n".join(f"- from {m['from']}: {m['subject']} ({(m.get('snippet') or '')[:90]})" for m in d.get("mails", []))
        return f"MAIL: {d['unread']} unread in the last 3 days (promotions and social skipped):\n" + (rows or "none")
    except Exception as e:
        log("mail via n8n:", e)
    try:
        from openjarvis.connectors.gmail_imap import GmailIMAPConnector
        addr, pw, host, port, _sec, _ok = GmailIMAPConnector()._resolve_connection()
    except Exception as e:
        log("mail:", e)
        addr = pw = ""
    if not addr or not pw:
        return "MAIL: NOT CONNECTED"
    try:
        m = imaplib.IMAP4_SSL(host or "imap.gmail.com", port or 993, timeout=20)
        m.login(addr, pw)
        m.select("INBOX", readonly=True)
        since = (dt.date.today() - dt.timedelta(days=3)).strftime("%d-%b-%Y")
        _, data = m.search(None, f'(UNSEEN SINCE {since})')
        ids = data[0].split()
        _, total = m.search(None, "UNSEEN")
        n_unread = len(total[0].split())
        rows = []
        for i in reversed(ids[-8:]):
            _, msg = m.fetch(i, "(BODY.PEEK[HEADER.FIELDS (FROM SUBJECT)])")
            h = email.message_from_bytes(msg[0][1])
            sender = re.sub(r"\s*<.*?>", "", _dec(h.get("From"))) or "unknown"
            rows.append(f"from {sender}: {_dec(h.get('Subject'))[:90]}")
        m.logout()
        return f"MAIL: {n_unread} unread in total, newest unread from the last 3 days:\n" + ("\n".join(rows) or "none")
    except Exception as e:
        return f"MAIL: NOT CONNECTED (login failed: {e.__class__.__name__})"


def get_instagram() -> str:
    try:
        key = open(IG_KEY).read().strip()
        req = urllib.request.Request(IG_URL, headers={"x-jarvis-key": key})
        d = json.load(urllib.request.urlopen(req, timeout=25))
        posts = "\n".join(
            f"- {p['date'][:10]}: \"{p['caption']}\" {p['likes']} likes, {p['comments']} comments"
            for p in d.get("latest", []))
        return (f"INSTAGRAM @{d['username']}: {d['followers']} followers, {d['posts_total']} posts.\n"
                f"Latest posts:\n{posts}")
    except Exception as e:
        return f"INSTAGRAM: NOT CONNECTED ({e.__class__.__name__})"


SOURCES = {"calendar": get_calendar, "mail": get_mail, "instagram": get_instagram}
_cache: dict[str, tuple[float, str]] = {}
_lock = threading.Lock()


def source(name: str, max_age: float = REFRESH_S) -> str:
    with _lock:
        hit = _cache.get(name)
    if hit and time.time() - hit[0] < max_age:
        return hit[1]
    val = SOURCES[name]()
    with _lock:
        _cache[name] = (time.time(), val)
    return val


def refresher():
    while True:
        for n in SOURCES:
            try:
                source(n, max_age=REFRESH_S - 30)
            except Exception as e:
                log("refresh", n, e)
        time.sleep(60)


# ------------------------------------------------------------------ voice + llm
_tts = None
_stt = None


def speak(text: str, name: str) -> str:
    global _tts
    if _tts is None:
        from openjarvis.speech._tts_discovery import get_tts_backend
        _tts = get_tts_backend("kokoro")
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    open(path, "wb").write(_tts.synthesize(text, voice_id=VOICE, speed=1.1).audio)
    return path


def hear(wav_path: str) -> str:
    global _stt
    if _stt is None:
        from openjarvis.speech.faster_whisper import FasterWhisperBackend
        _stt = FasterWhisperBackend(model_size="base", device="cpu", compute_type="int8")
    r = _stt.transcribe(open(wav_path, "rb").read(), format="wav", language="en", hotwords="Jarvis Instagram Gmail")
    return (r.text or "").strip()


HISTORY: list[dict] = []   # this conversation's last turns, so "and tomorrow?" makes sense


def llm(task: str, data: str, max_words: int, history: bool = False) -> str:
    body = {
        "model": MODEL, "stream": False, "think": False, "keep_alive": "24h",
        "options": {"temperature": 0.2 if data else 0.6, "num_predict": 200},
        "messages": [
            {"role": "system", "content": PERSONA + f" Keep it under {max_words} words."},
            *(HISTORY[-8:] if history else []),
            {"role": "user", "content": f"DATA:\n{data or 'none needed'}\n\nNOW: {dt.datetime.now():%A %d %B %H:%M}\n\nTASK: {task}"},
        ],
    }
    req = urllib.request.Request(OLLAMA, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    out = json.load(urllib.request.urlopen(req, timeout=180))["message"]["content"]
    out = re.sub(r"<think>.*?</think>", "", out, flags=re.S)
    return re.sub(r"[*#_`]", "", out).strip()


# ------------------------------------------------------------------ commands
def brief() -> dict:
    data = "\n\n".join(source(n) for n in SOURCES)
    text = llm("Give Alex his short spoken morning briefing: his appointments, what needs attention in his "
               "mail, and how his Instagram is doing. Start with 'Good morning' or 'Good evening' to fit the "
               "time. End with one short calm sentence such as 'Ready when you are.'", data, 85)
    return {"text": text, "wav": speak(text, "briefing.wav")}


ROUTES = {
    "mail": r"\b(e-?mails?|mails?|inbox|gmail|messages?)\b",
    "calendar": r"\b(calend[ae]r|appointments?|meetings?|schedule|agenda|today|tomorrow|busy|free|my day|day looking)\b",
    "instagram": r"\b(insta\w*|followers?|reels?|likes?|posts?|comments?|stats?)\b",
}


def installed_apps() -> dict[str, str]:
    apps = {}
    for d in APP_DIRS:
        try:
            for f in os.listdir(d):
                if f.endswith(".app"):
                    apps[f[:-4].lower()] = f[:-4]
        except OSError:
            pass
    return apps


def find_target(name: str):
    """'open whatsapp' -> ['-a', 'WhatsApp']. Our own shortcuts, then websites, then any installed app."""
    import difflib
    name = re.sub(r"\b(the|my|app|application|please|up|for me|now|website|site|page)\b", " ", name).strip(" .,!?")
    if not name:
        return None, None
    for k, rx in ROUTES.items():
        if re.search(rx, name):
            return OPENERS[k], k
    for k, url in SITES.items():
        if k in name.replace(" ", ""):
            return ["-a", "Google Chrome", url], k
    apps = installed_apps()
    hit = apps.get(name) or next((v for k, v in apps.items() if name.replace(" ", "") in k.replace(" ", "")), None)
    if not hit:
        close = difflib.get_close_matches(name, list(apps), n=1, cutoff=0.6)
        hit = apps[close[0]] if close else None
    return (["-a", hit], hit) if hit else (None, name)


def reply(heard: str, text: str, n: int, **extra) -> dict:
    HISTORY.extend([{"role": "user", "content": heard}, {"role": "assistant", "content": text}])
    return {"heard": heard, "text": text, "wav": speak(text, f"answer-{n % 4}.wav"), **extra}


def ask(wav_path: str, n: int) -> dict:
    heard = hear(wav_path)
    if not heard or len(re.sub(r"\W", "", heard)) < 3:
        return {"heard": "", "text": "", "wav": None, "open": []}
    q = heard.lower()
    # goodbye ends the conversation
    if re.fullmatch(r"\W*(ok(ay)?\W*)?(thanks?( you)?|thank you( jarvis)?|bye|goodbye|that'?s (all|it)|nothing|no( thanks?)?|stop|never ?mind)\W*(jarvis)?\W*", q):
        HISTORY.clear()
        text = "Anytime, Alex. I'm here if you need me."
        return {"heard": heard, "text": text, "wav": speak(text, f"answer-{n % 4}.wav"), "open": [], "end": True}
    # "open X" / "launch X": do it, then say so
    m = re.search(r"\b(open|launch|start|show me|pull up|go to)\s+(.+)", q)
    if m and not re.search(r"\b(and|then)\b.*\b(tell|read|check|report|summar)", m.group(2)):
        args, label = find_target(m.group(2))
        if args:
            subprocess.Popen(["open", *args], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return reply(heard, f"Opening {label.title() if label.islower() else label}.", n, open=[label])
        if label:
            return reply(heard, f"I couldn't find an app called {label} on this Mac.", n, open=[])
    wanted = [k for k, rx in ROUTES.items() if re.search(rx, q)]
    if re.search(r"\b(brief|briefing|everything|overview|report|update|what'?s new)\b", q):
        wanted = wanted or list(SOURCES)
    to_open = wanted if re.search(r"\b(open|show)\b", q) else []
    data = "\n\n".join(source(k) for k in wanted)
    if wanted:
        task = (f"Alex said: \"{heard}\". Check the DATA and answer him like his assistant reporting back. "
                "Only talk about what he asked." + (" Then say you are opening it on screen." if to_open else ""))
    else:
        task = f"Alex said: \"{heard}\". Reply naturally as his assistant."
    text = llm(task, data, 70 if "report" in q else 45, history=True)
    for k in to_open:
        subprocess.Popen(["open", *OPENERS[k]], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return reply(heard, text, n, open=to_open)


def main():
    threading.Thread(target=refresher, daemon=True).start()
    print(json.dumps({"ready": True}), flush=True)
    n = 0
    for line in sys.stdin:
        try:
            req = json.loads(line)
            if req.get("cmd") == "brief":
                res = brief()
            elif req.get("cmd") == "ask":
                n += 1
                res = ask(req["wav"], n)
            elif req.get("cmd") == "reset":
                HISTORY.clear(); res = {"ok": True}
            elif req.get("cmd") == "warm":
                speak("Ready.", "warm.wav"); hear(os.path.join(CACHE, "warm.wav")); res = {"ok": True}
            else:
                res = {"error": "unknown command"}
        except Exception as e:
            log("assistant error:", repr(e))
            res = {"error": str(e)}
        print(json.dumps(res), flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1:   # quick manual test: assistant.py brief | assistant.py sources
        if sys.argv[1] == "sources":
            for k in SOURCES:
                v = SOURCES[k]()
                print(k, "->", v.splitlines()[0])
        elif sys.argv[1] == "brief":
            print(json.dumps(brief(), indent=1))
    else:
        main()
