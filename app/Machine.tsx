"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

// The detector's cutoff as a machine. A ruled scale runs from 0.0 at the floor to 1.0 at the top.
// One ink bar lies across it at the cutoff and yellow floods everything above the bar.
// Every slip is one paragraph, placed at the score one detector gave it, face down.
// Drag the bar, let go, and the slips turn over: marks on people's writing fall to the floor.
// Nothing here is typed in. Every count is taken from the slips passed in.

export type Slip = {
  id: string;
  lane: number;
  score: number;
  words: number;
  kind: "p" | "m" | "q"; // a person, a machine, or the essay in question
  para: string; // the same paragraph has one slip per lane
  label: string; // who wrote it, shown only when the slips are face up
  text: string;
  scores: (number | null)[]; // this paragraph's score in every lane. null: the detector refused it
};
export type Lane = { name: string; href?: string };
// "OpenAI GPT-2 detector (2019)" is "OpenAI GPT-2" at the head of a narrow lane.
const short = (name: string) => name.replace(/\s*\(\d{4}\)$/, "").replace(/\s+(AI text |ChatGPT )?detector$/i, "").replace(/^OpenAI\s+/, "");

const year = (name: string) => name.match(/\((\d{4})\)$/)?.[1] ?? "";

type Geo = { w: number; h: number; wide: boolean; gutter: number; laneW: number; sh: number; barH: number; lift: number; gap: number; y0: number; y1: number };
type Outcome = { cut: number; fell: number; through: number; machines: number; people: number; asked: number; askedTotal: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const WIDE = "(min-width: 1100px)"; // the same width the stylesheet switches at

// A detector that refuses short paragraphs has fewer slips. Say so, per lane.
export function refusalNotes(slips: Slip[], lanes: Lane[]) {
  return lanes.flatMap((l, i) => {
    const n = new Set(slips.filter((s) => s.scores[i] === null).map((s) => s.para)).size;
    return n > 0 ? [`${short(l.name)} refused ${plural(n, "paragraph", "paragraphs")} as too short, so it has ${plural(slips.filter((s) => s.lane === i).length, "slip", "slips")}.`] : [];
  });
}

export function Machine({
  slips,
  lanes,
  start,
  people,
  variant,
  initialUp = false,
  empty,
  top,
  side,
  teaser,
  foot,
  onTest,
}: {
  slips: Slip[];
  lanes: Lane[];
  start: number;
  people: string; // how the result line names the human writing
  variant: "first" | "embed";
  initialUp?: boolean;
  empty?: string; // why there are no slips
  top?: ReactNode;
  side?: ReactNode; // a column beside the chart on a wide screen
  teaser?: ReactNode; // the short form of it, on the floor of a narrow screen
  foot?: ReactNode;
  onTest?: () => void;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const scale = useRef<HTMLDivElement>(null);
  const flood = useRef<HTMLDivElement>(null);
  const barBg = useRef<HTMLDivElement>(null);
  const barFront = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLButtonElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const countN = useRef<HTMLSpanElement>(null);
  const countP = useRef<HTMLSpanElement>(null);
  const ticksEl = useRef<HTMLDivElement>(null);
  const peek = useRef<HTMLParagraphElement>(null);
  const els = useRef<(HTMLSpanElement | null)[]>([]);

  const [geo, setGeo] = useState<Geo | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [released, setReleased] = useState<Outcome | null>(null); // set the moment the bar is let go, before the fall ends
  const [open, setOpen] = useState<number | null>(null);
  const [sound, setSound] = useState(false);
  const [keys, setKeys] = useState(false);

  const cut = useRef(start);
  const phase = useRef<"idle" | "drag" | "result">("idle");
  const timers = useRef<number[]>([]);
  const raf = useRef(0);
  const run = useRef(0); // which let-go is live, so an older one that was still loading stops
  const audio = useRef<{ ctx: AudioContext; gain: GainNode; noise: AudioBuffer } | null>(null);
  const soundOn = useRef(false);
  const matter = useRef<typeof import("matter-js") | null>(null);

  // Is there any cutoff that flags no person and misses no machine? Only if every machine score is above every person's.
  const noPlace = useMemo(() => {
    const m = slips.filter((s) => s.kind === "m").map((s) => s.score);
    const p = slips.filter((s) => s.kind === "p").map((s) => s.score);
    if (!m.length || !p.length) return null;
    return Math.min(...m) <= Math.max(...p);
  }, [slips]);

  // Measure the scale. Everything is placed in its pixels.
  useLayoutEffect(() => {
    const el = scale.current!;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const wide = window.matchMedia(WIDE).matches;
      const gutter = wide ? 56 : 30;
      const laneW = (w - gutter - (wide ? 24 : 16)) / Math.max(1, lanes.length);
      const sh = wide ? 14 : 9;
      const barH = wide ? 96 : 92;
      // The bar lies across the scale and pushes everything under the cutoff down by its own height,
      // so it never covers a slip or a tick. The band under 0.0 is where the fallen slips pile up.
      // The bar hangs a little under the line, so a slip sitting right on the cutoff is not hidden by it.
      const lift = 5;
      const gap = barH + sh + 3 + lift;
      setGeo((g) => (g && g.w === w && g.h === h && g.wide === wide ? g : { w, h, wide, gutter, laneW, sh, barH, lift, gap, y0: h - gap - (wide ? 36 : 24) - 6, y1: sh + 8 }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lanes.length]);

  const yOf = useCallback((score: number) => (geo ? geo.y0 - score * (geo.y0 - geo.y1) : 0), [geo]);

  // Where each slip sits: at its score, inside its own lane, moved sideways so no two overlap.
  // Width is the paragraph's word count. If a lane is too crowded, every slip gets narrower by the same factor.
  const spots = useMemo(() => {
    if (!geo) return [];
    const k = geo.sh / 9;
    const place = (f: number) => {
      const out: { x: number; y: number; w: number }[] = new Array(slips.length);
      let total = 0;
      lanes.forEach((_, l) => {
        const placed: { x: number; y: number; w: number }[] = [];
        const inLane = slips.map((s, i) => ({ s, i })).filter((o) => o.s.lane === l).sort((a, b) => a.s.score - b.s.score || a.i - b.i);
        const left = geo.gutter + l * geo.laneW + 6;
        const right = geo.gutter + (l + 1) * geo.laneW - 6;
        for (const { s, i } of inLane) {
          const w = Math.max(6, Math.round(Math.min(48, Math.max(16, s.words / 3)) * k * f));
          const y = yOf(s.score) - geo.sh;
          const mid = (left + right) / 2 - w / 2;
          let best = mid;
          let least = Infinity;
          for (let n = 0; n < 2 * geo.laneW; n++) {
            const x = Math.round(mid + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 2);
            if (x < left || x + w > right) continue;
            let over = 0;
            for (const p of placed) {
              if (Math.abs(p.y - y) >= geo.sh + 2) continue;
              over += Math.max(0, Math.min(x + w, p.x + p.w) + 2 - Math.max(x, p.x));
            }
            if (over < least) {
              least = over;
              best = x;
              if (over === 0) break;
            }
          }
          total += least === Infinity ? 0 : least;
          placed.push({ x: best, y, w });
          out[i] = { x: best, y, w };
        }
      });
      return { out, total };
    };
    let best = place(1);
    for (const f of [0.85, 0.7, 0.6, 0.5, 0.4, 0.3]) {
      if (best.total === 0) break;
      const next = place(f);
      if (next.total < best.total) best = next;
    }
    return best.out;
  }, [geo, slips, lanes, yOf]);

  // One slip carries the words "one paragraph". Pick the slip with the most room beside it.
  const tag = useMemo(() => {
    if (!geo || spots.length !== slips.length || !slips.length) return null;
    const tw = geo.wide ? 108 : 98, th = 16;
    const at = (i: number) => spots[i].y + (slips[i].score >= start ? 0 : geo.gap);
    let best: { i: number; side: "r" | "l"; room: number } | null = null;
    slips.forEach((s, i) => {
      if (Math.abs(s.score - start) < 0.08) return; // not against the bar
      const sp = spots[i];
      const cy = at(i) + geo.sh / 2;
      for (const side of ["r", "l"] as const) {
        const x0 = side === "r" ? sp.x + sp.w + 3 : sp.x - 3 - tw;
        if (x0 < geo.gutter + 4 || x0 + tw > geo.w - 6 || cy - th / 2 < 2) continue;
        let room = 40;
        slips.forEach((_, j) => {
          if (j === i) return;
          const o = spots[j];
          const dx = Math.max(o.x - (x0 + tw), x0 - (o.x + o.w), 0);
          const dy = Math.max(at(j) - (cy + th / 2), cy - th / 2 - (at(j) + geo.sh), 0);
          room = Math.min(room, Math.max(dx, dy));
        });
        if (room >= 3 && (!best || room > best.room)) best = { i, side, room };
      }
    });
    return best as { i: number; side: "r" | "l" } | null;
  }, [geo, spots, slips, start]);

  const tally = useCallback(
    (c: number) => {
      let flagged = 0, fell = 0, through = 0, machines = 0, peopleN = 0, asked = 0, askedTotal = 0;
      for (const s of slips) {
        const f = s.score >= c;
        if (f) flagged++;
        if (s.kind === "p") { peopleN++; if (f) fell++; }
        else if (s.kind === "m") { machines++; if (!f) through++; }
        else { askedTotal++; if (f) asked++; }
      }
      return { flagged, fell, through, machines, people: peopleN, asked, askedTotal };
    },
    [slips],
  );

  // Move the bar, the flood, the outlines and the numerals. No React state: this runs on every pointer move.
  const apply = useCallback(
    (c: number, px?: number) => {
      if (!geo) return;
      cut.current = c;
      const y = px ?? yOf(c);
      const t = `0 ${y + geo.lift}px`;
      if (barBg.current) barBg.current.style.translate = t;
      if (barFront.current) barFront.current.style.translate = t;
      if (flood.current) flood.current.style.translate = t;
      let n = 0, pn = 0;
      slips.forEach((s, i) => {
        const el = els.current[i];
        const spot = spots[i];
        if (!el || !spot) return;
        const f = s.score >= c;
        if (f) n++;
        if (f && s.kind === "p") pn++;
        const want = f ? "1" : "0";
        if (el.dataset.f !== want) el.dataset.f = want;
      });
      // Ticks under the cutoff move down with the slips. The tick the bar is sitting on is the numeral on the grip.
      Array.from(ticksEl.current?.children ?? []).forEach((el, i) => {
        const t = el as HTMLElement;
        const v = i / 10;
        t.dataset.f = v >= c ? "1" : "0";
        t.style.visibility = v >= c && y - yOf(v) < 9 ? "hidden" : "";
      });
      if (num.current) num.current.textContent = c.toFixed(2);
      if (countN.current) countN.current.textContent = String(n);
      if (countP.current) countP.current.textContent = String(pn);
      grip.current?.setAttribute("aria-valuenow", c.toFixed(2));
      grip.current?.setAttribute("aria-valuetext", `Cutoff ${c.toFixed(2)}. ${n} of ${slips.length} called machine. ${pn} of them written by people.`);
    },
    [geo, slips, spots, yOf],
  );

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    cancelAnimationFrame(raf.current);
  };
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));

  // Sound: filtered noise for the highlighter, a short click for paper landing. No files.
  const tick = useCallback(() => {
    const a = audio.current;
    if (!a || !soundOn.current) return;
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    const f = a.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 1800 + Math.random() * 1200;
    const g = a.ctx.createGain();
    const now = a.ctx.currentTime;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    src.connect(f).connect(g).connect(a.ctx.destination);
    src.start(now, Math.random(), 0.06);
  }, []);
  const toggleSound = () => {
    if (!audio.current) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 3100;
      f.Q.value = 5;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f).connect(gain).connect(ctx.destination);
      src.start();
      audio.current = { ctx, gain, noise };
    }
    audio.current.ctx.resume();
    soundOn.current = !sound;
    if (!soundOn.current) audio.current.gain.gain.value = 0;
    setSound(!sound);
  };
  const squeak = (speed: number) => {
    const a = audio.current;
    if (!a || !soundOn.current) return;
    a.gain.gain.setTargetAtTime(Math.min(0.16, speed * 0.12), a.ctx.currentTime, 0.03);
  };

  const sendHome = useCallback(
    (fly: boolean) => {
      clearTimers();
      const root = scene.current;
      if (!root) return;
      root.classList.remove("up");
      root.classList.toggle("fly", fly && !calm());
      els.current.forEach((el) => {
        if (!el) return;
        el.style.translate = "";
        el.style.rotate = "";
        el.style.removeProperty("--d");
      });
      if (fly) later(() => root.classList.remove("fly"), 520);
      phase.current = "idle";
      setOutcome(null);
      setReleased(null);
      setOpen(null);
    },
    [],
  );

  // Let go: turn the slips over from the line outward, then drop every person's slip caught in the yellow.
  const letGo = useCallback(async () => {
    if (!geo || !slips.length || phase.current === "result") return;
    phase.current = "result";
    const me = ++run.current;
    const c = cut.current;
    apply(c);
    setOpen(null);
    const root = scene.current!;
    root.classList.add("touched");
    const still = calm();
    const order = slips.map((s, i) => ({ i, d: Math.abs(s.score - c) })).sort((a, b) => a.d - b.d);
    const delay: number[] = [];
    order.forEach((o, n) => {
      delay[o.i] = still ? 0 : n * 15;
      els.current[o.i]?.style.setProperty("--d", `${delay[o.i]}ms`);
    });
    root.classList.add("up");
    const t = tally(c);
    setReleased({ cut: c, ...t });
    const fallers = slips.map((s, i) => ({ s, i })).filter((o) => o.s.kind === "p" && o.s.score >= c);
    const floorY = geo.h - 3;
    const done = () => setOutcome({ cut: c, ...t });

    if (still || !fallers.length) {
      // Same end state without the fall: the slips are laid in rows on the floor.
      let x = geo.gutter, row = 0;
      for (const { i } of fallers) {
        const w = spots[i].w;
        if (x + w > geo.w - 8) { x = geo.gutter; row++; }
        const el = els.current[i];
        if (el) el.style.translate = `${x}px ${floorY - (row + 1) * (geo.sh + 2)}px`;
        x += w + 3;
      }
      later(done, still ? 0 : 500);
      return;
    }

    const M = matter.current ?? (matter.current = (await import("matter-js")).default ?? (await import("matter-js")));
    if (me !== run.current || phase.current !== "result") return;
    const engine = M.Engine.create({ gravity: { x: 0, y: 1 } });
    const wall = { isStatic: true, friction: 0.9 };
    M.Composite.add(engine.world, [
      M.Bodies.rectangle(geo.w / 2, floorY + 30, geo.w + 200, 60, wall),
      M.Bodies.rectangle(-30, geo.h / 2, 60, geo.h * 3, wall),
      M.Bodies.rectangle(geo.w + 30, geo.h / 2, 60, geo.h * 3, wall),
    ]);
    M.Events.on(engine, "collisionStart", () => tick());
    const t0 = performance.now();
    const waiting = fallers.map(({ i }) => ({ i, at: delay[i] + 170 })).sort((a, b) => a.at - b.at);
    const live: { i: number; body: Matter.Body; w: number }[] = [];
    let last = t0, calmFrames = 0;
    const step = (now: number) => {
      while (waiting.length && now - t0 >= waiting[0].at) {
        const { i } = waiting.shift()!;
        const sp = spots[i];
        const body = M.Bodies.rectangle(sp.x + sp.w / 2, sp.y + geo.sh / 2, sp.w, geo.sh, { restitution: 0.2, friction: 0.6, frictionAir: 0.012, density: 0.002 });
        M.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.09);
        M.Body.setVelocity(body, { x: (Math.random() - 0.5) * 1.2, y: 0 });
        M.Composite.add(engine.world, body);
        live.push({ i, body, w: sp.w });
      }
      const dt = Math.min(34, now - last);
      last = now;
      M.Engine.update(engine, dt / 2);
      M.Engine.update(engine, dt / 2);
      let moving = waiting.length > 0;
      for (const o of live) {
        const el = els.current[o.i];
        if (!el) continue;
        el.style.translate = `${o.body.position.x - o.w / 2}px ${o.body.position.y - geo.sh / 2}px`;
        el.style.rotate = `${o.body.angle}rad`;
        if (o.body.speed > 0.12) moving = true;
      }
      calmFrames = moving ? 0 : calmFrames + 1;
      if (calmFrames < 30 && now - t0 < 6000) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    later(done, Math.min(2200, (waiting[waiting.length - 1]?.at ?? 0) + 750));
  }, [geo, slips, spots, apply, tally, tick]);

  // Arrival: the bar slides in, the yellow drops to it like a blind, then the outlines and the count set.
  const arrived = useRef<Geo | null>(null);
  useEffect(() => {
    if (!geo) return;
    const root = scene.current!;
    if (arrived.current && arrived.current !== geo) {
      // A resize: put everything back at its score. If the slips were face up, turn them over again.
      const wasUp = phase.current === "result";
      arrived.current = geo;
      sendHome(false);
      apply(cut.current);
      if (wasUp) letGo();
      return;
    }
    // Same measurements twice is React running the effect again in development: start the arrival over.
    if (arrived.current) sendHome(false);
    arrived.current = geo;
    if (initialUp) {
      root.classList.add("in", "set", "touched");
      apply(start);
      letGo();
      return;
    }
    if (calm() || variant === "embed") {
      root.classList.add("in", "set");
      apply(start);
      return;
    }
    apply(start);
    if (flood.current) flood.current.style.translate = `0 ${-geo.h}px`;
    root.classList.add("in");
    later(() => {
      root.classList.add("drop");
      if (flood.current) flood.current.style.translate = `0 ${yOf(start) + geo.lift}px`;
    }, 250);
    later(() => {
      root.classList.remove("drop");
      root.classList.add("set");
    }, 770);
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);
  useEffect(() => () => { clearTimers(); audio.current?.ctx.close(); }, []);

  const settle = () => {
    clearTimers();
    const root = scene.current!;
    root.classList.remove("drop");
    root.classList.add("in", "set", "touched");
  };

  // The drag. The bar follows the pointer 1:1, with no easing.
  const drag = useRef<{ id: number; off: number; lastY: number; lastT: number; moved: boolean } | null>(null);
  const down = (e: React.PointerEvent) => {
    if (!geo || !slips.length || e.button > 0) return;
    if (phase.current === "result") sendHome(false);
    settle();
    import("matter-js").then((m) => (matter.current = m.default ?? m));
    const box = scale.current!.getBoundingClientRect();
    const y = yOf(cut.current);
    drag.current = { id: e.pointerId, off: e.clientY - box.top - y, lastY: e.clientY, lastT: e.timeStamp, moved: false };
    barFront.current!.setPointerCapture(e.pointerId);
    phase.current = "drag";
    scene.current!.classList.add("dragging");
    setKeys(false);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !geo) return;
    const box = scale.current!.getBoundingClientRect();
    const y = Math.min(geo.y0, Math.max(geo.y1, e.clientY - box.top - d.off));
    const c = Math.round(((geo.y0 - y) / (geo.y0 - geo.y1)) * 100) / 100;
    if (Math.abs(e.clientY - d.lastY) > 0) d.moved = true;
    apply(c, y);
    const dt = Math.max(1, e.timeStamp - d.lastT);
    squeak(Math.abs(e.clientY - d.lastY) / dt);
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    squeak(0);
    scene.current!.classList.remove("dragging");
    phase.current = "idle";
    if (e.type === "pointercancel") { apply(cut.current); return; }
    letGo();
  };
  const key = (e: React.KeyboardEvent) => {
    const stepBy = e.key === "ArrowUp" ? 0.01 : e.key === "ArrowDown" ? -0.01 : e.key === "PageUp" ? 0.1 : e.key === "PageDown" ? -0.1 : 0;
    if (stepBy) {
      e.preventDefault();
      if (phase.current === "result") sendHome(false);
      settle();
      const c = Math.min(1, Math.max(0, Math.round((cut.current + stepBy) * 100) / 100));
      apply(c);
      setKeys(true);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (phase.current === "result") { sendHome(true); apply(cut.current); }
      else { settle(); letGo(); }
    }
  };

  // One layer reads the slips: a tap opens the slip under the finger, the keyboard opens the first one.
  const nearest = (x: number, y: number, reach: number) => {
    let best = -1, dist = reach;
    els.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  };
  const read = (e: React.MouseEvent) => {
    if (!slips.length) return;
    if (e.detail === 0) { setOpen(open === null ? 0 : null); return; }
    const i = nearest(e.clientX, e.clientY, 22);
    setOpen(i < 0 || i === open ? null : i);
  };
  const hover = (e: React.MouseEvent) => {
    const p = peek.current;
    if (!p || !geo || !window.matchMedia("(hover: hover)").matches) return;
    const i = nearest(e.clientX, e.clientY, 8);
    if (i < 0) { p.hidden = true; return; }
    const box = scale.current!.getBoundingClientRect();
    p.textContent = slips[i].text.split(/\s+/).slice(0, 9).join(" ") + " …";
    p.hidden = false;
    p.style.translate = `${Math.min(geo.w - 330, Math.max(8, e.clientX - box.left + 14))}px ${e.clientY - box.top - 30}px`;
  };

  const shown = open !== null ? slips[open] : null;
  const faceUp = released !== null;
  const t0 = tally(start);
  const ticks = Array.from({ length: 11 }, (_, i) => i / 10);
  const paras = new Set(slips.map((s) => s.para)).size;
  const asked = slips.some((s) => s.kind === "q");
  const parasOf = (k: Slip["kind"]) => new Set(slips.filter((s) => s.kind === k).map((s) => s.para)).size;
  const who = [
    parasOf("q") > 0 ? `${parasOf("q")} from the flagged essay` : "",
    parasOf("p") > 0 ? `${parasOf("p")} ${variant === "first" ? "by people" : "you watched"}` : "",
    parasOf("m") > 0 ? `${parasOf("m")} by a machine` : "",
  ].filter(Boolean).join(", ");
  const byPeople = variant === "first" ? "of them written by people" : "of them on writing you watched";
  const footnotes = variant === "embed" ? refusalNotes(slips, lanes) : []; // the first screen keeps these behind its notes link
  const makerNote = (
    <>Detector 1, in its maker's own words: “strongly suggested not to use it as a ChatGPT detector for the purposes of making grave allegations of academic misconduct”</>
  );

  return (
    <div className={`scene ${variant}${side ? " has-side" : ""}`} ref={scene}>
      <div className="head">
        {top}
        {slips.length > 0 && (
          <p className="legend">
            {faceUp ? (
              <>
                <i className="key m" /> Solid: a machine wrote it. <i className="key p" /> Outlined: a person did.{asked && <> <i className="key q" /> Dashed: the flagged essay.</>}
              </>
            ) : keys ? (
              <b>Arrow keys move the bar. Press Enter to let go.</b>
            ) : (
              <>
                {paras} paragraphs, face down: {who}. <b>Drag the bar to catch the machine and spare the people. Then let go.</b>
              </>
            )}
          </p>
        )}
        <ol className="lane-heads" style={geo ? { paddingLeft: geo.gutter, paddingRight: geo.w - geo.gutter - geo.laneW * lanes.length } : undefined}>
          {lanes.map((l, i) => (
            <li key={l.name}>
              {l.href ? (
                <a href={l.href} target="_blank" rel="noopener noreferrer">
                  <b>{i + 1}</b>
                  <span className="full">{l.name}</span>
                  <span className="brief">{short(l.name)}</span>
                  <span className="yr">{year(l.name)}</span>
                </a>
              ) : (
                <span className="lane-name">
                  <b>{i + 1}</b>
                  <span className="full">{l.name}</span>
                  <span className="brief">{short(l.name)}</span>
                  <span className="yr">{year(l.name)}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="scale" ref={scale} style={geo ? { ["--gap" as string]: `${geo.gap}px` } : undefined}>
        <div className="flood" ref={flood} />
        <div className="rules" />
        <div className="lane-lines" aria-hidden="true">
          {geo && lanes.slice(1).map((l, i) => <i key={l.name} style={{ left: geo.gutter + (i + 1) * geo.laneW }} />)}
        </div>
        <div className="ticks" ref={ticksEl} aria-hidden="true" style={geo ? { ["--half" as string]: `${(geo.y0 - geo.y1) / 20}px` } : undefined}>
          {geo &&
            ticks.map((v) => (
              <span key={v} style={{ ["--y" as string]: `${yOf(v)}px` }}>
                {v.toFixed(1)}
              </span>
            ))}
        </div>
        <div className="bar-bg" ref={barBg} style={geo ? { height: geo.barH } : undefined} />
        <div className="slips" aria-hidden="true">
          {geo &&
            slips.map((s, i) => (
              <span
                key={s.id}
                ref={(el) => { els.current[i] = el; }}
                className={`slip${shown && shown.para === s.para ? (open === i ? " sel" : " kin") : ""}`}
                data-k={s.kind}
                style={{ width: spots[i]?.w, height: geo.sh, ["--x" as string]: `${spots[i]?.x}px`, ["--y" as string]: `${spots[i]?.y}px` }}
              >
                <i />
                {tag?.i === i && <em className={`tag ${tag.side}`}>one paragraph</em>}
              </span>
            ))}
        </div>
        {slips.length > 0 && (
          <button type="button" className="read-layer" onClick={read} onMouseMove={hover} onMouseLeave={() => peek.current && (peek.current.hidden = true)} aria-expanded={shown !== null}>
            <span className="sr">Read a slip: the paragraph and the score each detector gave it. Next and Previous step through all {slips.length}.</span>
          </button>
        )}
        <p className="peek" ref={peek} hidden />
        {empty && <p className="empty">{empty}</p>}
        <div className="bar-front" ref={barFront} style={geo ? { height: geo.barH } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <p className="h1"><span>Above this line, people get called machines.</span></p>
          {released && (
            <p className="payoff" aria-live="polite">
              <b>{released.fell}</b>
              <span>{released.fell === 1 ? "time" : "times"}, {people} was called machine.</span>
            </p>
          )}
          <button
            type="button"
            className="grip"
            ref={grip}
            role="slider"
            aria-label="The cutoff line. Arrow keys move it. Enter lets go."
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={1}
            aria-valuenow={start}
            onKeyDown={key}
            disabled={!slips.length}
          >
            <i aria-hidden="true" />
            <span ref={num}>{start.toFixed(2)}</span>
            <small>Drag ↕</small>
          </button>
          {slips.length > 0 && (
            <p className="count">
              <strong>
                <span ref={countN}>{t0.flagged}</span> of {slips.length}
              </strong>{" "}
              <em>slips called machine.</em>
              {t0.people > 0 && (
                <span className="ofp">
                  <b ref={countP}>{t0.fell}</b> <em>{byPeople}.</em>
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="floor">
        <div className="floor-main">
          <div className="rest" aria-hidden={faceUp} inert={faceUp}>
            {slips.length > 0 && <p className="tip">Tap a slip to read it.</p>}
            <p className="maker-floor">{makerNote}</p>
            {teaser}
          </div>
          <div className="result" aria-live="polite">
            {outcome && (
              <>
                <p className="said">
                  At {outcome.cut.toFixed(2)}, {plural(outcome.fell, "mark", "marks")} on {people} fell.{" "}
                  {outcome.machines > 0 ? `${plural(outcome.through, "machine mark", "machine marks")} got through.` : "Machine control: not connected."}
                </p>
                {outcome.askedTotal > 0 && (
                  <p className="also">
                    {outcome.asked} of {outcome.askedTotal} marks on the flagged essay sit above this line. They stay where they are: nobody knows who wrote them.
                  </p>
                )}
                {noPlace === true && <p className="also">No place on this scale gets both to zero.</p>}
                {noPlace === false && <p className="also">On this run a line between the two groups gets both to zero.</p>}
                <p className="acts">
                  {onTest && (
                    <button type="button" className="go" onClick={onTest}>
                      Test it on your student
                    </button>
                  )}
                  <button type="button" className="go quiet" onClick={() => { sendHome(true); apply(cut.current); }}>
                    Try another line
                  </button>
                </p>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="foot">
        <button type="button" className="sound" aria-pressed={sound} onClick={toggleSound}>
          Sound: {sound ? "on" : "off"}
        </button>
        {foot}
        {footnotes.map((f) => (
          <p className="footnote" key={f}>{f}</p>
        ))}
      </div>
      {side && <aside className="side">{side}</aside>}

      {shown && (
        <div className="reader" role="region" aria-label="One slip">
          <p className="para-nav">
            <button type="button" className="link" disabled={open === 0} onClick={() => setOpen(open! - 1)}>
              Previous
            </button>
            <button type="button" className="link" disabled={open === slips.length - 1} onClick={() => setOpen(open! + 1)}>
              Next
            </button>
            <button type="button" className="link" onClick={() => setOpen(null)}>
              Close
            </button>
          </p>
          <p className="para-head">
            <b>{faceUp ? shown.label : "Face down. Let go of the bar to see who wrote it."}</b>
          </p>
          <ul className="scores">
            {shown.scores.map((v, d) => (
              <li key={d}>
                <i className={v === null ? "box none" : v >= cut.current ? "box on" : "box"} />
                <span>{lanes[d]?.name}</span>
                <b>{v === null ? "too short" : v.toFixed(2)}</b>
              </li>
            ))}
          </ul>
          <p className="para-text">{shown.text}</p>
        </div>
      )}
    </div>
  );
}
