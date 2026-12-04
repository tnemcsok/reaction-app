import React, { useEffect, useRef, useState } from "react";
import { COLORS, STORAGE_KEY, randInt, chooseColor, beep, clamp } from "./utils";
import { Header } from "./components/Header";

export default function App() {
  // Settings
  const [mode, setMode] = useState("numbers"); // NEW: numbers | arrows
  const [arrowSet, setArrowSet] = useState("4"); // NEW: 2h, 2v, 4, 8

  const [colors, setColors] = useState([...COLORS]);
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(4);
  const [intervalSec, setIntervalSec] = useState(5);
  const [noRepeat, setNoRepeat] = useState(true);
  const [audioOn, setAudioOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const [showProgress, setShowProgress] = useState(false);

  const [running, setRunning] = useState(false);
  const [menuHidden, setMenuHidden] = useState(false);
  const [fontScale, setFontScale] = useState(1);

  const [display, setDisplay] = useState("—");
  const [color, setColor] = useState("#2a2f3c");
  const [popKey, setPopKey] = useState(0);

  const lastNumberRef = useRef(null);
  const lastColorRef = useRef(null);
  const timerRef = useRef(null);
  const wakeLockRef = useRef(null);

  // Progress
  const [progress, setProgress] = useState(0); // 0..1
  const lastTickRef = useRef(null);
  const rafRef = useRef(null);

  const ARROWS = {
    "2h": ["←", "→"],
    "2v": ["↑", "↓"],
    "4": ["←", "→", "↑", "↓"],
    "8": ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"],
  };

  // Load defaults
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      if (Array.isArray(s.colors) && s.colors.length >= 1 && s.colors.length <= 8 && s.colors.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) setColors(s.colors);
      if (s.mode !== undefined) setMode(s.mode);
      if (s.arrowSet !== undefined) setArrowSet(s.arrowSet);
      if (s.min !== undefined) setMin(Number(s.min));
      if (s.max !== undefined) setMax(Number(s.max));
      if (s.intervalSec !== undefined) setIntervalSec(Number(s.intervalSec));
      if (s.noRepeat !== undefined) setNoRepeat(!!s.noRepeat);
      if (s.audioOn !== undefined) setAudioOn(!!s.audioOn);
      if (s.menuHidden !== undefined) setMenuHidden(!!s.menuHidden);
      if (s.fontScale !== undefined) setFontScale(Number(s.fontScale));
      if (s.showProgress !== undefined) setShowProgress(!!s.showProgress);
    } catch {}
  }, []);

  // Persist settings
  useEffect(() => {
    const data = {
      mode, arrowSet, colors,
      min, max, intervalSec,
      noRepeat, audioOn,
      menuHidden, fontScale, showProgress,
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
  }, [mode, arrowSet, colors, min, max, intervalSec, noRepeat, audioOn, menuHidden, fontScale, showProgress]);

  const tick = () => {
    let nextDisplay;

    if (mode === "numbers") {
      const nextNum = randInt(min, max, noRepeat, lastNumberRef.current);
      lastNumberRef.current = nextNum;
      nextDisplay = String(nextNum);
    } else {
      const list = ARROWS[arrowSet] || ARROWS["4"];
      const nextIdx = randInt(0, list.length - 1, noRepeat, lastNumberRef.current);
      lastNumberRef.current = nextIdx;
      nextDisplay = list[nextIdx];
    }

    setDisplay(nextDisplay);
    const nextColor = chooseColor(lastColorRef.current, colors);
    lastColorRef.current = nextColor;
    setColor(nextColor);
    setPopKey((k) => k + 1);

    lastTickRef.current = performance.now();
    setProgress(0);

    if (audioOn) beep();
  };

  // Progress loop
  useEffect(() => {
    if (!running || !showProgress) {
      cancelAnimationFrame(rafRef.current);
      setProgress(0);
      return;
    }
    const sec = clamp(Number(intervalSec) || 5, 0.25, 3600);
    const duration = sec * 1000;

    const loop = () => {
      if (!lastTickRef.current) lastTickRef.current = performance.now();
      const now = performance.now();
      const frac = Math.min(1, Math.max(0, (now - lastTickRef.current) / duration));
      setProgress(frac);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, showProgress, intervalSec]);

  // Interval tick loop
  useEffect(() => {
    if (!running) return;
    const sec = clamp(Number(intervalSec) || 5, 0.25, 3600);
    tick();
    timerRef.current = setInterval(tick, sec * 1000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, intervalSec, min, max, noRepeat, mode, arrowSet, colors]);

  // Space toggles
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === "Space" && !e.target.closest("input, select, button, textarea, [contenteditable]")) {
        e.preventDefault();
        running ? stop() : start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running]);

  async function start() {
    setRunning(true);
    try {
      if ("wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {}
    lastTickRef.current = performance.now();
    setProgress(0);
  }

  async function stop() {
    setRunning(false);
    clearInterval(timerRef.current);
    cancelAnimationFrame(rafRef.current);
    setProgress(0);
    try {
      await wakeLockRef.current?.release();
      wakeLockRef.current = null;
    } catch {}
  }

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  async function toggleFullscreen() {
    setFullscreenError("");
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        setFullscreenError("Fullscreen is unavailable in this browser. Try opening the app directly in Chrome.");
      }
    } catch {
      setFullscreenError("Fullscreen request failed. Try opening the app directly in Chrome and tapping again.");
    }
  }

  const wrapperRows = menuHidden ? "1fr auto" : "auto 1fr auto";
  const numberStyle = { color, transform: `scale(${fontScale})`, transformOrigin: "center" };

  return (
    <div className="h-screen grid gap-4" style={{ height: "100dvh", gridTemplateRows: wrapperRows }}>
      {!menuHidden && (
        <Header
          colors={colors} setColors={setColors}
          mode={mode} setMode={setMode}
          arrowSet={arrowSet} setArrowSet={setArrowSet}
          min={min} setMin={setMin}
          max={max} setMax={setMax}
          intervalSec={intervalSec} setIntervalSec={setIntervalSec}
          noRepeat={noRepeat} setNoRepeat={setNoRepeat}
          audioOn={audioOn} setAudioOn={setAudioOn}
          showProgress={showProgress} setShowProgress={setShowProgress}
        />
      )}

      <main className="px-4">
        {showProgress && <ProgressBar progress={progress} />}
        <div
          key={popKey}
          className="grid place-items-center h-full font-extrabold leading-none tracking-tight select-none"
          style={numberStyle}
        >
          <PopNumber text={display} />
        </div>
      </main>

      <footer className="flex items-center justify-between gap-1 sm:gap-2 flex-wrap p-2 sm:p-4 border-t border-[#1b2230] z-10">
        <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
          <button type="button" onClick={start}
            disabled={running}
            className={`${running ? "hidden sm:inline-flex" : "inline-flex"} px-3 sm:px-4 py-2 rounded-xl font-semibold text-sm bg-gradient-to-tr from-[#4ade80] to-[#60a5fa] text-[#0b0e14] disabled:opacity-50 touch-manipulation`}>
            Start
          </button>
          <button type="button" onClick={stop}
            disabled={!running}
            className={`${running ? "inline-flex" : "hidden sm:inline-flex"} px-3 sm:px-4 py-2 rounded-xl font-semibold text-sm bg-[#fb7185] text-[#0b0e14] disabled:opacity-50 touch-manipulation`}>
            Stop
          </button>
          <button type="button" onClick={() => setMenuHidden((v) => !v)}
            aria-label={menuHidden ? "Show menu" : "Hide menu"}
            aria-expanded={!menuHidden}
            className="px-2 sm:px-4 py-2 rounded-xl font-semibold text-[#fff] text-sm bg-[#121722] border border-[#222a3a] touch-manipulation">
            <span className="hidden sm:inline">{menuHidden ? "Show menu" : "Hide menu"}</span>
            <svg className="sm:hidden w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <button type="button" onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="px-2 sm:px-4 py-2 rounded-xl font-semibold text-white text-sm bg-[#121722] border border-[#222a3a] touch-manipulation">
            <span className="hidden sm:inline">{isFullscreen ? "Exit fullscreen" : "⛶ Fullscreen"}</span>
            <svg className="sm:hidden w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={isFullscreen ? "M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" : "M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"} />
            </svg>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button"
            onClick={() => setFontScale((s) => clamp(s + 0.1, 0.5, 3))}
            onPointerDown={() => setFontScale((s) => clamp(s + 0.1, 0.5, 3))}
            className="px-3 py-2 rounded-xl font-semibold text-sm bg-[#121722] border border-[#222a3a] touch-manipulation"
            title="Increase size">A+</button>
          <button type="button"
            onClick={() => setFontScale((s) => clamp(s - 0.1, 0.5, 3))}
            onPointerDown={() => setFontScale((s) => clamp(s - 0.1, 0.5, 3))}
            className="px-3 py-2 rounded-xl font-semibold text-sm bg-[#121722] border border-[#222a3a] touch-manipulation"
            title="Decrease size">A-</button>
        </div>
        {fullscreenError && <p role="alert" className="w-full text-sm text-[#fb7185]">{fullscreenError}</p>}
      </footer>

      <style>{`@keyframes pop { 0% { transform: scale(0.92); opacity: 0.6; } 100% { transform: scale(1); opacity: 1; } }`}</style>
    </div>
  );
}

// ---- Components ----

function PopNumber({ text }) {
  return (
    <div style={{ animation: "pop 150ms ease-out" }} className="text-[clamp(96px,18vw,320px)]">
      {text}
    </div>
  );
}

function ProgressBar({ progress }) {
  const pct = Math.round(progress * 100);
  return (
    <div className="w-full h-2 bg-[#0f1522] border-b border-[#1b2230] pointer-events-none z-0">
      <div
        className="h-full bg-gradient-to-r from-[#4ade80] to-[#60a5fa] transition-[width] duration-75 ease-linear"
        style={{ width: `${pct}%` }}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        role="progressbar"
      />
    </div>
  );
}
