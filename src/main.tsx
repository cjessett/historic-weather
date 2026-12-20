import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Info,
  Layers,
  LocateFixed,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Wind,
  X,
} from "lucide-react";
import {
  DEMO,
  START,
  STEP,
  altitudes,
  cadence,
  regional,
  sliceWind,
  HOUR,
  latest,
  type Layer,
  type Grid,
} from "./archive.ts";
import {
  defaults,
  localLayer,
  localView,
  west,
  draw,
  frame,
  coast,
  layers,
  camera,
  format,
  detail,
  units,
  palette,
  windLayer,
  type View,
} from "./map.ts";
import "./style.css";
import { fields, schedule } from "./buffer.ts";
import { targets, type Mode } from "./window.ts";

const qs = new URLSearchParams(location.search);
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
const initLayer: Layer = Object.hasOwn(layers, qs.get("layer") || "")
  ? (qs.get("layer") as Layer)
  : "height";
const defaultCenter = (l: Layer) =>
  localLayer(l) ? localView : l === "hrrr" ? west : defaults;
const timeText = (t: number) => new Date(t).toISOString();
const dateText = (t: number) => timeText(t).slice(0, 10);
const day = (t: number) => Math.floor(t / 86400000) * 86400000;
const requested = Date.parse(qs.get("t") || "");
const linkedTime = Number.isFinite(requested)
  ? clamp(
      Math.floor(requested / cadence(initLayer)) * cadence(initLayer),
      START,
      Math.floor(Date.now() / cadence(initLayer)) * cadence(initLayer),
    )
  : undefined;
const dayName = (t: number, long = false) =>
  new Date(t).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: long ? "short" : undefined,
    month: "short",
    day: "numeric",
    year: long ? "numeric" : undefined,
  });
const pacific = (t: number) =>
  new Date(t).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    timeZoneName: "short",
  });
const numberParam = (name: string, fallback: number) => {
  const n = parseFloat(qs.get(name) || "");
  return Number.isFinite(n) ? n : fallback;
};
const at = defaultCenter(initLayer);
const initView = {
  lon: clamp(numberParam("x", at.lon), -180, -60),
  lat: clamp(numberParam("y", at.lat), 15, 75),
  k: clamp(numberParam("z", at.k), 1, 12),
};
const opts = Object.keys(layers) as Layer[];

const sourceIcon = (l: Layer) =>
  windLayer(l) ? (
    <Wind />
  ) : l === "height" || l === "mix" ? (
    <Layers />
  ) : (
    <CloudRain />
  );
const prepared = new Map<Grid, ReturnType<typeof frame>>();
function renderGrid(grid: Grid, l: Layer) {
  const cached = prepared.get(grid);
  if (cached) {
    prepared.delete(grid);
    prepared.set(grid, cached);
    return cached;
  }
  const result = frame(grid, l);
  if (prepared.size >= 5) prepared.delete(prepared.keys().next().value!);
  prepared.set(grid, result);
  return result;
}
function preference(): Mode {
  try {
    const saved = localStorage.getItem("isobar-buffer");
    if (saved === "low" || saved === "all" || saved === "active") return saved;
  } catch {}
  return (navigator as Navigator & { connection?: { saveData: boolean } })
    .connection?.saveData
    ? "low"
    : "active";
}
type Limits = Awaited<ReturnType<typeof latest>>;
const estimatedLimits = {
  last: Math.max(linkedTime ?? START, day(Date.now()) - 6 * 24 * HOUR),
  final: 0,
};

function lastSlot(layer: Layer, limits: Limits) {
  return regional(layer)
    ? Math.min(
        day(limits.last) + 23 * HOUR,
        Math.floor(Date.now() / HOUR) * HOUR,
      )
    : limits.last;
}
function App() {
  const [limits, setLimits] = useState<Limits>();
  useEffect(() => {
    latest()
      .then(setLimits)
      .catch(() => {
        console.warn("Using an estimated six-day ERA5 delay");
        setLimits(estimatedLimits);
      });
  }, []);

  // Dated links can load immediately. Otherwise wait for the archive before
  // requesting a field so we never flash a different day or download it twice.
  const initialTime = linkedTime ?? (limits && lastSlot(initLayer, limits));
  if (initialTime === undefined)
    return (
      <main>
        <section className="map">
          <div role="status" className="status card">
            <i />
            Finding the latest ERA5 data…
          </div>
        </section>
      </main>
    );
  return (
    <Viewer initialTime={initialTime} limits={limits ?? estimatedLimits} />
  );
}

function Viewer({
  initialTime,
  limits,
}: {
  initialTime: number;
  limits: Limits;
}) {
  const [feet, setFeet] = useState(() => {
    const ft = numberParam("alt", 4000);
    return altitudes.includes(ft) ? ft : 4000;
  });
  const cameraRef = useRef(initView);
  const canvas = useRef<HTMLCanvasElement>(null),
    info = useRef<HTMLDialogElement>(null);
  const [l, setLayer] = useState(initLayer),
    [t, setT] = useState(initialTime),
    [v, setV] = useState<View>(initView);
  const [menu, setMenu] = useState(false),
    [us, setUs] = useState(qs.get("units") !== "metric"),
    [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState({ key: "", reason: "" }),
    [buffering, setBuffering] = useState(false),
    [revision, retry] = useState(0),
    [playing, play] = useState(false),
    [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<Mode>(preference);
  const [version, refresh] = useState(0);
  const previous = useRef(t),
    direction = useRef(1);
  const [boundaries, borders] = useState<number[][][]>([]);
  const [probe, setProbe] = useState<[number, number] | null>(null);
  const [first, windowStart] = useState(day(initialTime) - 12 * STEP);
  const [size, resize] = useState(0);
  const key = l + t,
    grid = fields.get(key) ?? null;
  const error = failure.key === key ? failure.reason : "";
  const hourly = regional(l),
    stride = cadence(l);
  const min = hourly
    ? Date.UTC(2016, 7, 24)
    : l === "pardig"
      ? START + 2 * STEP
      : START;
  const max = lastSlot(l, limits);
  const start = clamp(first, min, day(max) - 6 * 24 * HOUR);
  const origin = hourly ? day(t) : start;
  const slots = hourly ? 24 : 28;
  const display = useMemo(
    () => (grid && l === "ridge" ? sliceWind(grid, feet) : grid),
    [grid, l, feet],
  );
  const current = useMemo(
    () => (display ? renderGrid(display, l) : null),
    [display, l],
  );
  const colors = palette(l);
  const jump = (time: number, recenter = false) => {
    play(false);
    setMenu(false);
    setProbe(null);
    const next = clamp(time, min, max);
    setT(next);
    if (recenter || next < start || next >= start + 28 * STEP)
      windowStart(day(next) - 12 * STEP);
  };
  function choose(layer: Layer) {
    if (defaultCenter(layer) !== defaultCenter(l)) setV(defaultCenter(layer));
    const normalized = Math.floor(t / cadence(layer)) * cadence(layer);
    setT(normalized);
    if (regional(layer) !== regional(l))
      windowStart(day(normalized) - 12 * STEP);
    setMenu(false);
    play(false);
    setProbe(null);
    setLayer(layer);
  }
  useEffect(() => {
    coast()
      .then(borders)
      .catch(() => console.warn("Map outlines unavailable"));
    const observer = new ResizeObserver(() => resize((n) => n + 1));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  const next =
    t + stride > Math.min(max, start + 28 * STEP - stride) ? start : t + stride;
  const upcoming = fields.get(l + next);
  useEffect(() => {
    if (t < min || t > max) {
      jump(t, true);
      return;
    }
    if (error) return;
    if (failure.key) setFailure({ key: "", reason: "" });
    if (t !== previous.current)
      direction.current = Math.sign(t - previous.current);
    previous.current = t;
    const plan = targets(
      l,
      t,
      min,
      max,
      playing ? 1 : direction.current,
      mode,
      playing ? next : undefined,
    );
    schedule(
      plan,
      playing ? 2 : 1,
      limits.final,
      () => refresh((n) => n + 1),
      (failedKey, reason) => {
        setFailure({ key: failedKey, reason });
        play(false);
        if (failedKey !== key) setT(next);
      },
    );
  }, [
    l,
    t,
    mode,
    min,
    max,
    playing,
    next,
    limits.final,
    revision,
    error,
    grid,
  ]);
  useEffect(() => {
    if (!grid || mode === "low" || l === "ridge") return;
    const neighbors = [
      playing ? next : t + direction.current * stride,
      t - direction.current * stride,
    ];
    const id = window.setTimeout(() => {
      for (const time of neighbors) {
        const near = fields.get(l + time);
        if (near && !prepared.has(near)) {
          renderGrid(near, l);
          break;
        }
      }
    }, 70);
    return () => clearTimeout(id);
  }, [version, grid, l, t, next, mode, playing]);
  useEffect(() => {
    setBuffering(false);
    if (!playing || !grid) return;
    const timer = setTimeout(() => setBuffering(true), 900 / speed);
    return () => clearTimeout(timer);
  }, [playing, grid, t, speed, l]);
  useEffect(() => {
    if (playing && grid && buffering && upcoming) {
      setBuffering(false);
      setT(next);
    }
  }, [playing, grid, buffering, upcoming, next]);
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      draw(canvas.current!, current, boundaries, v),
    );
    return () => cancelAnimationFrame(id);
  }, [current, boundaries, v, size]);
  // Keep the incoming URL until the user changes a shareable part of the view.
  const shareUrl = viewUrl();
  const lastView = useRef(shareUrl);
  useEffect(() => {
    if (shareUrl === lastView.current) return;
    const timer = setTimeout(() => {
      history.replaceState(null, "", shareUrl);
      lastView.current = shareUrl;
    }, 80);
    return () => clearTimeout(timer);
  }, [shareUrl]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        info.current?.open ||
        ["INPUT", "SELECT"].includes((e.target as HTMLElement).tagName)
      )
        return;
      if (e.key === "Escape") {
        setMenu(false);
        setProbe(null);
      }
      if (e.key === "ArrowLeft") jump(t - stride);
      if (e.key === "ArrowRight") jump(t + stride);
      if (
        e.code === "Space" &&
        (e.target as HTMLElement).tagName !== "BUTTON"
      ) {
        e.preventDefault();
        play((p) => !p);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  cameraRef.current = v;
  function changeView(view: View) {
    const el = canvas.current!,
      { lat, lon } = camera(
        el.clientWidth,
        el.clientHeight,
        view,
        l === "hrrr",
        localLayer(l),
      );
    setV({ ...view, lat, lon });
    setProbe(null);
  }
  function zoom(factor: number) {
    changeView({ ...v, k: clamp(v.k * factor, 1, 12) });
  }
  useEffect(() => {
    const el = canvas.current!,
      touches = new Map<number, PointerEvent>();
    let origin: PointerEvent | null = null,
      moved = false;
    function cam() {
      return camera(
        el.clientWidth,
        el.clientHeight,
        cameraRef.current,
        l === "hrrr",
        localLayer(l),
      );
    }
    function magnify(f: number, x: number, y: number) {
      const v = cameraRef.current,
        k = clamp(v.k * f, 1, 12),
        c = cam(),
        delta = 1 - v.k / k;
      changeView({
        lon: c.lon + (delta * (x - el.clientWidth / 2)) / c.sx,
        lat: c.lat - (delta * (y - el.clientHeight / 2)) / c.sy,
        k,
      });
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      magnify(Math.exp(-e.deltaY * 0.002), e.offsetX, e.offsetY);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    el.onpointerdown = (e) => {
      setMenu(false);
      el.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, e);
      if (touches.size === 1) {
        origin = e;
        moved = false;
      } else moved = true;
    };
    el.onpointermove = (e) => {
      const old = touches.get(e.pointerId);
      if (!old) return;
      const other = Array.from(touches.values()).find(
        (x) => x.pointerId !== e.pointerId,
      );
      if (
        !moved &&
        origin &&
        Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) < 4
      )
        return;
      moved = true;
      touches.set(e.pointerId, e);
      if (other) {
        const dist = (p: PointerEvent) =>
          Math.max(
            1,
            Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY),
          );
        magnify(
          dist(e) / dist(old),
          (e.offsetX + other.offsetX) / 2,
          (e.offsetY + other.offsetY) / 2,
        );
      } else {
        const c = cam();
        changeView({
          lon: c.lon - (e.clientX - old.clientX) / c.sx,
          lat: c.lat + (e.clientY - old.clientY) / c.sy,
          k: cameraRef.current.k,
        });
      }
    };
    el.onpointerup = (e) => {
      touches.delete(e.pointerId);
      if (!moved) {
        const c = cam();
        setProbe([
          c.lon + (e.offsetX - el.clientWidth / 2) / c.sx,
          c.lat - (e.offsetY - el.clientHeight / 2) / c.sy,
        ]);
      }
    };
    el.onpointercancel = (e) => touches.delete(e.pointerId);
    return () => el.removeEventListener("wheel", wheel);
  }, [l, size]);

  function viewUrl() {
    return (
      location.origin +
      location.pathname +
      "?" +
      new URLSearchParams({
        t: timeText(t).slice(0, 16) + "Z",
        layer: l,
        ...(l === "ridge" ? { alt: String(feet) } : {}),
        x: v.lon.toFixed(3),
        y: v.lat.toFixed(3),
        z: v.k.toFixed(2),
        units: us ? "us" : "metric",
      })
    );
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this view", shareUrl);
    }
  }
  const c = canvas.current
    ? camera(
        canvas.current.clientWidth,
        canvas.current.clientHeight,
        v,
        l === "hrrr",
        localLayer(l),
      )
    : null;
  return (
    <main>
      <header>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          Isobar
        </div>
        <span className="subtitle">Historical weather</span>
        <div className="spacer" />
        <button
          className="unit"
          onClick={() => setUs(!us)}
          aria-label="Switch units"
        >
          {us ? "in · mph" : "mm · m/s"}
        </button>
        <button
          aria-label="About the data"
          title="About the data"
          onClick={() => info.current?.showModal()}
        >
          <Info />
        </button>
        <button className="share" onClick={share} aria-label="Copy link">
          {copied ? <Check /> : <Share2 />}
          <span>{copied ? "Copied" : "Share"}</span>
        </button>
      </header>
      <section className="map">
        <canvas
          aria-label="Historical weather map. Pan, pinch, or click a location for a reading"
          ref={canvas}
        />
        <div className="switcher">
          <button
            className="card layer"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {sourceIcon(l)}
            <strong>{layers[l][0]}</strong>
            <ChevronDown />
          </button>
          {menu ? (
            <div className="options card">
              {opts.map((k) => (
                <button
                  key={k}
                  onClick={() => choose(k)}
                  className={k === l ? "chosen" : ""}
                >
                  {sourceIcon(k)}
                  <span>
                    {layers[k][0]}
                    <small>{layers[k][1]}</small>
                  </span>
                  {l === k && <Check />}
                </button>
              ))}
            </div>
          ) : (
            <div className="source">
              {layers[l][1]}
              {l === "height" ? "  ·  1990–2019 normal" : ""}
              {limits.final > 0 && t > limits.final && !hourly && l !== "pardig"
                ? "  ·  Preliminary"
                : ""}
            </div>
          )}
        </div>
        {l === "ridge" && !menu && (
          <label className="altitude card">
            Altitude
            <select
              value={feet}
              aria-label="Wind altitude"
              onChange={(e) => setFeet(Number(e.target.value))}
            >
              {altitudes.map((ft) => (
                <option key={ft} value={ft}>
                  {ft.toLocaleString("en-US")} ft MSL
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="calendar card">
          <label>
            <CalendarDays />
            <span>{dayName(t, true)}</span>
            <input
              type="date"
              aria-label="UTC date"
              value={dateText(t)}
              min={dateText(min)}
              max={dateText(max)}
              onChange={(e) => {
                if (e.target.value)
                  jump(Date.parse(e.target.value) + (t % 86400000), true);
              }}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
            />
          </label>
          <select
            aria-label="UTC time"
            value={new Date(t).getUTCHours()}
            onChange={(e) => jump(day(t) + Number(e.target.value) * HOUR)}
          >
            {(hourly
              ? Array.from({ length: 24 }, (_, i) => i)
              : [0, 6, 12, 18]
            ).map((k) => (
              <option
                key={k}
                value={k}
                disabled={day(t) + k * HOUR < min || day(t) + k * HOUR > max}
              >
                {("0" + k).slice(-2)}Z
              </option>
            ))}
          </select>
        </div>
        <div className="local">{pacific(t)}</div>
        <div className="tools card">
          <button aria-label="Zoom in" onClick={() => zoom(1.5)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
            <Minus />
          </button>
          <button
            aria-label="Reset map"
            onClick={() => {
              setV(defaultCenter(l));
              setProbe(null);
            }}
          >
            <LocateFixed />
          </button>
        </div>
        {probe && grid && c && (
          <>
            <i
              className="pin"
              style={{ left: c.X(probe[0]), top: c.Y(probe[1]) }}
            />
            <button className="reading card" onClick={() => setProbe(null)}>
              <span>
                {probe[1].toFixed(2)}°N {(-probe[0]).toFixed(2)}°W
                {l === "ridge" ? (
                  <span className="profile">
                    {[...altitudes].reverse().map((ft) => (
                      <span key={ft} className={ft === feet ? "chosen" : ""}>
                        <b>{ft.toLocaleString("en-US")} ft</b>
                        {detail(sliceWind(grid, ft), l, ...probe, us)}
                      </span>
                    ))}
                  </span>
                ) : (
                  <strong>{detail(grid, l, ...probe, us)}</strong>
                )}
              </span>
              <X />
            </button>
          </>
        )}
        {buffering && playing && !upcoming && (
          <div role="status" className="buffer card">
            Loading next frame…
          </div>
        )}
        {!grid && (
          <div className="status card" role="status">
            {error ? (
              <>
                <b>Frame unavailable</b>
                <span>{error}</span>
                <button
                  onClick={() => {
                    setFailure({ key: "", reason: "" });
                    retry((n) => n + 1);
                  }}
                >
                  <RotateCcw /> Retry
                </button>
                <button
                  onClick={() => {
                    choose("height");
                    setT(DEMO);
                    windowStart(DEMO - 15 * STEP);
                  }}
                >
                  Open Jan 2023 replay
                </button>
              </>
            ) : (
              <>
                <i />
                {l === "ridge"
                  ? "Loading six wind levels…"
                  : "Loading " + layers[l][1].split(" •")[0] + "…"}
              </>
            )}
          </div>
        )}
        <div className="legend card">
          <div className="caption">
            {l === "height"
              ? "Height anomaly (m)  ·  Contours in dam"
              : l === "mix"
                ? "Mixing top (" + units(l, us) + " MSL) · Thermal proxy"
                : l === "ridge"
                  ? "Wind (" + units(l, us) + ") · Gray = terrain or missing"
                  : windLayer(l)
                    ? "Wind speed (" +
                      units(l, us) +
                      ")  ·  Arrows point downwind"
                    : l === "pardig"
                      ? "Precipitation rate (" + units(l, us) + ")"
                      : "Precipitation (" +
                        units(l, us) +
                        ")  ·  Past " +
                        (l === "rain6" ? 6 : 24) +
                        " hours"}
          </div>
          <div className="ramp">
            {colors.colors.map((color) => (
              <i key={color} style={{ background: "#" + color }} />
            ))}
          </div>
          <div className="ticks">
            {colors.labels.map((n) => (
              <span
                key={n}
                style={{
                  left:
                    (n === 0 && l === "height"
                      ? 50
                      : ((colors.stops.indexOf(n) + 1) * 100) /
                        colors.colors.length) + "%",
                }}
              >
                {Number(format(n, l, us))}
              </span>
            ))}
          </div>
        </div>
      </section>
      <footer>
        <div className="transport">
          <button
            aria-label={hourly ? "Previous hour" : "Previous six hours"}
            disabled={t <= min}
            onClick={() => jump(t - stride)}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label={playing ? "Pause" : "Play"}
            className="play"
            disabled={!!error}
            onClick={() => play(!playing)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            aria-label={hourly ? "Next hour" : "Next six hours"}
            disabled={t >= max}
            onClick={() => jump(t + stride)}
          >
            <ChevronRight />
          </button>
          <button
            className="speed"
            aria-label="Playback speed"
            onClick={() => setSpeed(speed === 2 ? 0.5 : speed * 2)}
          >
            {speed}×
          </button>
        </div>
        <div className="timeline">
          <div className="dates">
            {Array.from({ length: 7 }, (_, i) => start + i * 4 * STEP).map(
              (d, i) => (
                <button
                  key={d}
                  className={t >= d && t < d + 4 * STEP ? "today" : ""}
                  onClick={() => jump(d + ((t - start) % (STEP * 4)))}
                >
                  {dayName(d)}
                </button>
              ),
            )}
          </div>
          {hourly && (
            <div className="hourmarks">
              {["00Z", "06Z", "12Z", "18Z", "23Z"].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          )}
          <input
            aria-label={hourly ? "Hourly timeline" : "Six-hour timeline"}
            type="range"
            min={0}
            max={slots - 1}
            step={1}
            value={(t - origin) / stride}
            onChange={(e) => jump(origin + Number(e.target.value) * stride)}
            style={{
              background:
                "linear-gradient(to right,#047b78 " +
                ((t - origin) / stride / (slots - 1)) * 100 +
                "%,#dbe4eb 0)",
            }}
          />
          <div
            className="cached"
            aria-label="Buffered frames"
            title="Teal marks show frames ready to view"
          >
            {Array.from({ length: slots }, (_, i) => (
              <i
                key={i}
                className={fields.has(l + (origin + i * stride)) ? "ready" : ""}
              />
            ))}
          </div>
        </div>
        <div className="weeks">
          <button
            aria-label="Previous week"
            disabled={t <= min}
            onClick={() => jump(t - 28 * STEP, true)}
          >
            <ArrowLeft />
          </button>
          <button onClick={() => jump(max, true)}>Latest</button>
          <button
            aria-label="Next week"
            disabled={t >= max}
            onClick={() => jump(t + 28 * STEP, true)}
          >
            <ArrowRight />
          </button>
        </div>
      </footer>
      <dialog ref={info}>
        <button
          className="close"
          aria-label="Close"
          onClick={() => info.current?.close()}
        >
          <X />
        </button>
        <h2>About Isobar</h2>
        <label className="preload">
          Preload nearby frames
          <select
            aria-label="Preload nearby frames"
            value={mode}
            onChange={(e) => {
              const choice = e.target.value as Mode;
              setMode(choice);
              try {
                localStorage.setItem("isobar-buffer", choice);
              } catch {}
            }}
          >
            <option value="active">Selected layer · ±8 frames</option>
            <option value="all">All ERA5 · height, rain &amp; wind</option>
            <option value="low">Low data · playback only</option>
          </select>
        </label>
        <p>
          Teal marks under the timeline show ready frames. Each side spans eight
          hours for HRRR or two days for other layers. Loading all ERA5 layers
          includes 6-hour and 24-hour precipitation and can use hundreds of MB.
          Choose low data on cellular.
        </p>
        <p>
          Explore the Northeast Pacific and North America since 2016. The date
          picker uses UTC. Local times follow Pacific daylight saving rules.
          Select a point to see the nearest grid value.
        </p>
        <p>
          <b>500 mb.</b> Color shows the height departure from the{" "}
          <a href="https://weatherbench2.readthedocs.io/en/latest/data-guide.html">
            WeatherBench 2
          </a>{" "}
          1990–2019 normal for this day of year and UTC hour. Lines show actual
          height in decameters.
        </p>
        <p>
          <b>ERA5.</b> Six-hour steps, with rolling precipitation totals ending
          at the displayed time. Latest available date {dateText(limits.last)}
          {!limits.final ? " (estimated)" : ""}. Contains modified{" "}
          <a href="https://doi.org/10.24381/cds.bd0915c6">Copernicus</a>{" "}
          <a href="https://doi.org/10.24381/cds.adbb2d47">ERA5</a> data via
          Google ARCO, CC BY 4.0. Recent estimates may change.
        </p>
        <p>
          <b>High resolution.</b>{" "}
          <a href="https://developers.google.com/weathernext/guides/pardig">
            Google PARDIG-NRT
          </a>{" "}
          is an experimental instantaneous precipitation rate. NOAA{" "}
          <a href="https://mesowest.utah.edu/html/hrrr/">HRRR</a> provides
          hourly California winds. Ridge winds interpolate vectors at fixed
          heights above sea level around Santa Barbara and Ojai. Gray cells lack
          a valid above-terrain wind. Tap for a profile. The boundary layer top
          adds model terrain to mixing depth. Actual climbs can differ. Hourly
          views share the ERA5 archive end date. Some dates lack HRRR profiles.
        </p>
        <p>
          Playback can use substantial mobile data. Missing frames pause
          playback. For historical exploration only. Map outlines by Natural
          Earth.
        </p>
        <a href="https://github.com/cjessett/historic-weather">
          Source and credits ↗
        </a>
      </dialog>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
