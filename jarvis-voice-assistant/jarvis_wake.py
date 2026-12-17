"""jarvis-wake: double-clap or say "Hey Jarvis" -> chime -> ask a question (mail, calendar, Instagram)
or stay quiet for the full briefing. Follow-up questions work without the wake word for a few seconds.

Everything runs locally. Microphone audio is analysed in memory and never saved or sent anywhere.

Usage:
  jarvis-wake                     listen (Ctrl+C to stop)
  jarvis-wake --fresh             first make a new briefing (~1 min), then listen
  jarvis-wake --clap 0.35         clap loudness threshold (0..1, higher = needs louder claps)
  jarvis-wake --word 0.5          "Hey Jarvis" sensitivity (0..1, higher = stricter)
  jarvis-wake --no-clap / --no-word
  jarvis-wake --debug             print live levels to help tuning
  jarvis-wake --test-file x.wav   run the detectors on a 16 kHz mono WAV instead of the mic
  jarvis-wake --no-screen         sound only (no full-screen Jarvis screen, no apps)
  jarvis-wake --no-mic            screen only, press Space to trigger (for testing)
  Apps that open + weather city: edit config.json next to this file.
"""

from __future__ import annotations

import argparse
import glob
import os
import queue
import subprocess
import sys
import time
import wave

import numpy as np

RATE = 16000
FRAME = 1280            # 80 ms, what openWakeWord expects
SUB = 320               # 20 ms sub-blocks for clap detection
CHIME = "/System/Library/Sounds/Glass.aiff"
DIGEST_DIR = os.path.expanduser("~/.openjarvis/digests")
JARVIS = os.path.expanduser("~/.local/bin/jarvis")
COOLDOWN_S = 10.0
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)   # -I mode leaves the script folder off the path (needed for screen.py)
OJ_PY = os.path.expanduser("~/.openjarvis/.venv/bin/python")
QUESTION_WAV = os.path.join(HERE, "cache", "question.wav")


class Brain:
    """assistant.py running in the OpenJarvis venv (Whisper + Kokoro + local LLM), kept warm."""

    def __init__(self):
        import json, threading
        self.json, self.lock = json, threading.Lock()
        env = dict(os.environ)
        cert = subprocess.run([OJ_PY, "-c", "import certifi;print(certifi.where())"], capture_output=True, text=True).stdout.strip()
        if cert:
            env["SSL_CERT_FILE"] = cert
        self.p = subprocess.Popen([OJ_PY, os.path.join(HERE, "assistant.py")], cwd=HERE, env=env, text=True,
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.p.stdout.readline()  # {"ready": true}

    def call(self, **req) -> dict:
        with self.lock:
            self.p.stdin.write(self.json.dumps(req) + "\n")
            self.p.stdin.flush()
            line = self.p.stdout.readline()
        try:
            return self.json.loads(line) if line else {"error": "brain stopped"}
        except ValueError:
            return {"error": "bad reply"}

    def close(self):
        if self.p.poll() is None:
            self.p.terminate()


BRAIN: Brain | None = None


def refresh_briefing() -> None:
    """New briefing about Alex's own calendar, mail and Instagram (keeps the old one if it fails)."""
    if BRAIN is None:
        return
    res = BRAIN.call(cmd="brief")
    if res.get("text"):
        with open(os.path.join(HERE, "cache", "briefing.txt"), "w") as f:
            f.write(res["text"])
        print("Briefing ready.", flush=True)
    else:
        print("Briefing not updated:", res.get("error"), flush=True)


def record_question(q: "queue.Queue", wait_s: float, max_s: float = 12.0) -> str | None:
    """Record from the live mic queue until the speaker pauses. None if nobody speaks within wait_s."""
    frames, noise, started, quiet, t = [], None, False, 0.0, 0.0
    step = FRAME / RATE
    while t < (max_s if started else wait_s):
        try:
            f = q.get(timeout=1.0)
        except queue.Empty:
            t += 1.0
            continue
        t += step
        rms = float(np.sqrt(np.mean((f.astype(np.float32) / 32768.0) ** 2)))
        if noise is None:
            noise = max(rms, 0.003)
        thr = max(0.02, 3.0 * noise)
        frames.append(f)
        if not started:
            frames = frames[-4:]                     # keep ~0.3 s before speech starts
            if rms > thr:
                started, t = True, 0.0
            else:
                noise = 0.9 * noise + 0.1 * max(rms, 0.003)
        else:
            quiet = quiet + step if rms < thr else 0.0
            if quiet > 1.0:
                break
    if not started or len(frames) < 8:
        return None
    os.makedirs(os.path.dirname(QUESTION_WAV), exist_ok=True)
    with wave.open(QUESTION_WAV, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(np.concatenate(frames).tobytes())
    return QUESTION_WAV


def drain(q: "queue.Queue") -> None:
    while not q.empty():
        q.get_nowait()


def converse(reason: str, q: "queue.Queue") -> None:
    """Wake -> listen. A question gets an answer (and follow-ups); silence gets the full briefing."""
    print(f"\n>> Triggered by {reason}. Listening for a question...", flush=True)
    if SCREEN is not None and SCREEN.connected():
        SCREEN.send("listen")
    else:
        subprocess.Popen(["afplay", CHIME])
    BRAIN.call(cmd="reset")                         # new conversation
    for turn in range(30):                          # keep talking until Alex says bye or goes quiet
        wav = record_question(q, wait_s=4.0 if turn == 0 else 8.0)
        res = None
        if wav:
            if SCREEN is not None:
                SCREEN.send("think")
            t0 = time.time()
            res = BRAIN.call(cmd="ask", wav=wav)
            print(f"   answered in {time.time() - t0:.1f}s", flush=True)
            if res.get("heard"):
                print(f"   heard: {res['heard']}\n   jarvis: {res.get('text', '')}", flush=True)
        if not res or not res.get("text"):
            if turn == 0:
                respond(reason)                     # nothing asked: full briefing
                drain(q)
                return
            break
        if SCREEN is not None and SCREEN.connected():
            SCREEN.say(res["text"], res["heard"], res.get("wav"))
        elif res.get("wav"):
            subprocess.run(["afplay", res["wav"]])
        drain(q)                                    # don't hear our own voice
        if res.get("end"):
            break
        if SCREEN is not None:
            SCREEN.send("listen", "0")
    if SCREEN is not None:
        SCREEN.send("idle")
    print("Listening again (double-clap or say \"Hey Jarvis\"). Ctrl+C to stop.", flush=True)


class ClapDetector:
    """Two sharp peaks 0.2-0.8 s apart = double clap."""

    def __init__(self, threshold: float, ratio: float = 6.0):
        self.threshold = threshold      # peak level 0..1 a clap must reach
        self.ratio = ratio              # how much louder than the background
        self.noise = 0.01               # running background level
        self.last_clap = -10.0
        self.first_clap = None

    def feed(self, block: np.ndarray, t: float, debug: bool = False) -> bool:
        x = block.astype(np.float32) / 32768.0
        peak = float(np.max(np.abs(x)))
        rms = float(np.sqrt(np.mean(x * x)))
        is_clap = peak >= self.threshold and peak >= self.ratio * self.noise and (t - self.last_clap) > 0.12
        if debug and peak > self.threshold * 0.5:
            print(f"  level {peak:.2f} (background {self.noise:.3f}){'  CLAP' if is_clap else ''}", flush=True)
        # update background only from non-clap audio
        if not is_clap:
            self.noise = 0.95 * self.noise + 0.05 * max(rms, 0.002)
        if not is_clap:
            if self.first_clap is not None and t - self.first_clap > 0.8:
                self.first_clap = None
            return False
        self.last_clap = t
        if self.first_clap is not None and 0.2 <= t - self.first_clap <= 0.8:
            self.first_clap = None
            return True
        self.first_clap = t
        return False


class WordDetector:
    def __init__(self, threshold: float):
        from openwakeword.model import Model
        self.model = Model(wakeword_models=["hey_jarvis"], inference_framework="onnx")
        self.threshold = threshold

    def feed(self, frame: np.ndarray, debug: bool = False) -> bool:
        scores = self.model.predict(frame)
        score = max(scores.values()) if scores else 0.0
        if debug and score > 0.1:
            print(f"  hey_jarvis score {score:.2f}", flush=True)
        return score >= self.threshold

    def reset(self) -> None:
        self.model.reset()


def latest_digest_wav() -> str | None:
    files = glob.glob(os.path.join(DIGEST_DIR, "*.wav"))
    return max(files, key=os.path.getmtime) if files else None


SCREEN = None  # the Jarvis screen (screen.py), unless --no-screen


def respond(reason: str) -> None:
    print(f"\n>> Triggered by {reason}. Speaking the briefing...", flush=True)
    if SCREEN is not None and SCREEN.connected():
        SCREEN.wake()                            # the screen plays chime, briefing, opens the apps
        print("Listening again (double-clap or say \"Hey Jarvis\"). Ctrl+C to stop.", flush=True)
        return
    subprocess.run(["afplay", CHIME])
    wav = latest_digest_wav()
    if wav:
        subprocess.run(["afplay", wav])          # cached briefing: starts instantly
    else:
        subprocess.run([JARVIS, "digest"])        # no cached audio yet: let jarvis make it
    print("Listening again (double-clap or say \"Hey Jarvis\"). Ctrl+C to stop.", flush=True)


def make_fresh_digest() -> None:
    print("Making today's briefing (about 1 minute)...", flush=True)
    subprocess.run([JARVIS, "digest", "--fresh", "--text-only"], stdin=subprocess.DEVNULL)


def run_file(path: str, claps: ClapDetector | None, word: WordDetector | None, debug: bool) -> None:
    with wave.open(path, "rb") as w:
        assert w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2, "need 16 kHz mono 16-bit WAV"
        audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    hits = []
    for i in range(0, len(audio) - FRAME + 1, FRAME):
        frame = audio[i:i + FRAME]
        t0 = i / RATE
        if claps:
            for j in range(0, FRAME, SUB):
                if claps.feed(frame[j:j + SUB], t0 + j / RATE, debug):
                    hits.append(("double clap", round(t0 + j / RATE, 2)))
        if word and word.feed(frame, debug):
            hits.append(("hey jarvis", round(t0, 2)))
            word.reset()
    print("HITS:", hits)


def run_mic(claps: ClapDetector | None, word: WordDetector | None, debug: bool) -> None:
    import sounddevice as sd

    q: queue.Queue = queue.Queue()

    def cb(indata, frames, time_info, status):
        q.put(indata[:, 0].copy())

    last_fire = -COOLDOWN_S
    print("Listening: double-clap or say \"Hey Jarvis\". Ctrl+C to stop.", flush=True)
    with sd.InputStream(samplerate=RATE, channels=1, dtype="int16", blocksize=FRAME, callback=cb):
        start = time.monotonic()
        while True:
            frame = q.get()
            t = time.monotonic() - start
            reason = None
            if claps:
                for j in range(0, len(frame), SUB):
                    if claps.feed(frame[j:j + SUB], t + j / RATE, debug):
                        reason = "double clap"
            if word and word.feed(frame, debug):
                reason = reason or "\"Hey Jarvis\""
            if SCREEN is not None and not SCREEN.triggers.empty():
                reason = reason or SCREEN.triggers.get_nowait()
            if reason and t - last_fire >= COOLDOWN_S:
                if BRAIN is not None:
                    converse(reason, q)
                else:
                    respond(reason)
                # drop audio heard while Jarvis was talking, so it can't trigger itself
                while not q.empty():
                    q.get_nowait()
                if word:
                    word.reset()
                last_fire = time.monotonic() - start


def main() -> None:
    p = argparse.ArgumentParser(description="Double-clap or say 'Hey Jarvis' to hear your briefing.")
    p.add_argument("--clap", type=float, default=0.35, help="clap loudness threshold 0..1 (default 0.35)")
    p.add_argument("--word", type=float, default=0.5, help="'Hey Jarvis' threshold 0..1 (default 0.5)")
    p.add_argument("--no-clap", action="store_true")
    p.add_argument("--no-word", action="store_true")
    p.add_argument("--fresh", action="store_true", help="make a new briefing before listening")
    p.add_argument("--debug", action="store_true")
    p.add_argument("--test-file")
    p.add_argument("--no-screen", action="store_true", help="sound only, no Jarvis screen")
    p.add_argument("--no-mic", action="store_true", help="screen only; press Space on it to trigger (for testing)")
    p.add_argument("--no-talk", action="store_true", help="no questions: wake always plays the briefing")
    a = p.parse_args()

    claps = None if a.no_clap else ClapDetector(a.clap)
    word = None if a.no_word else WordDetector(a.word)
    if a.test_file:
        run_file(a.test_file, claps, word, a.debug)
        return
    global SCREEN, BRAIN
    if not a.no_talk:
        print("Starting Jarvis's brain (first start after a reboot can take ~4 min to load the AI model)...", flush=True)
        BRAIN = Brain()
    elif a.fresh or not latest_digest_wav():
        make_fresh_digest()
    if not a.no_screen:
        from screen import Screen
        print("Opening the Jarvis screen...", flush=True)
        SCREEN = Screen(hint="Clap twice or say \"Hey Jarvis\"" if not a.no_mic else "Press Space")
        SCREEN.launch()
        import signal, threading
        signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
        def watch_window():                          # closing the Jarvis window stops Jarvis
            time.sleep(20)
            while True:
                time.sleep(3)
                if not SCREEN.window_open():
                    print("Jarvis window closed: stopping.", flush=True)
                    os.kill(os.getpid(), signal.SIGTERM)
                    return
        threading.Thread(target=watch_window, daemon=True).start()
    if BRAIN is not None:
        import threading
        def warm():
            if SCREEN is not None:
                time.sleep(3); SCREEN.send("status", "Warming up")
            BRAIN.call(cmd="warm")                   # load speech + voice models now, not on the first question
            refresh_briefing()
            if SCREEN is not None:
                SCREEN.send("status", SCREEN.hint)
            while True:                              # keep the briefing fresh every 30 min
                time.sleep(1800); refresh_briefing()
        threading.Thread(target=warm, daemon=True).start()
    try:
        if a.no_mic and SCREEN is not None:
            print("Screen-only mode: press Space on the Jarvis screen. Ctrl+C to stop.", flush=True)
            while True:
                respond(SCREEN.triggers.get())
        run_mic(claps, word, a.debug)
    except KeyboardInterrupt:
        print("\nStopped.")
    except Exception as e:  # most often: no microphone permission
        print(f"\nMicrophone error: {e}\nAllow your Terminal app in System Settings > Privacy & Security > Microphone, then try again.")
        sys.exit(1)
    finally:
        if SCREEN is not None:
            SCREEN.close()
        if BRAIN is not None:
            BRAIN.close()
        # Ollama only runs while Jarvis runs: stop it so the Mac cools down
        subprocess.run(["pkill", "-f", "[o]llama (serve|runner)"])


if __name__ == "__main__":
    main()
