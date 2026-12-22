"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime, median, verdict, type Side } from "@/lib/speed";

type DemoPage = { label: string; path: string };
type Device = "desktop" | "phone";
type Times = Record<Side, number[]>;

const ROUNDS = 3;
const SIDES: { id: Side; name: string }[] = [
  { id: "wordpress", name: "WordPress" },
  { id: "nextjs", name: "Next.js" },
];
const WIDTH: Record<Device, number> = { desktop: 1280, phone: 390 };
const NO_TIMES: Times = { wordpress: [], nextjs: [] };

/** Time until the server starts answering. Sent without cookies, so a login or a cart cannot change the result. */
async function timeRequest(url: string) {
  const start = performance.now();
  const response = await fetch(url, { mode: "no-cors", credentials: "omit", cache: "no-store" });
  const ms = performance.now() - start;
  await response.body?.cancel();
  return { ms, response };
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function Comparison({ pages, wordpressUrl }: { pages: DemoPage[]; wordpressUrl: string }) {
  const [page, setPage] = useState(pages[0]);
  const [device, setDevice] = useState<Device>("desktop");
  const [times, setTimes] = useState<Times>(NO_TIMES);
  const [state, setState] = useState<"idle" | "running" | "done" | "failed">("idle");
  const [error, setError] = useState("");

  // On a small screen the phone layout is the readable one.
  useEffect(() => {
    if (window.innerWidth < 768) setDevice("phone");
  }, []);

  const base: Record<Side, string> = { wordpress: wordpressUrl, nextjs: "" };
  const result = { wordpress: median(times.wordpress), nextjs: median(times.nextjs) };
  const slowest = Math.max(result.wordpress || 0, result.nextjs || 0);

  function choose(next: DemoPage) {
    setPage(next);
    setTimes(NO_TIMES);
    setState("idle");
  }

  async function run() {
    setState("running");
    setTimes(NO_TIMES);
    try {
      // Untimed: opens the connections and lets Next.js store the page if it has not yet.
      await timeRequest(base.wordpress + page.path);
      for (let attempt = 0; ; attempt++) {
        const { response } = await timeRequest(page.path);
        if (!response.ok) throw new Error(`Next.js answered with error ${response.status}.`);
        if (response.headers.get("x-headless-mode") === "cached") break;
        if (attempt === 5) throw new Error("Next.js did not store this page, so there is nothing to compare.");
        await pause(1000);
      }
      const collected: Times = { wordpress: [], nextjs: [] };
      for (let round = 0; round < ROUNDS; round++) {
        for (const { id } of SIDES) {
          collected[id].push((await timeRequest(base[id] + page.path)).ms);
          setTimes({ wordpress: [...collected.wordpress], nextjs: [...collected.nextjs] });
        }
      }
      setState("done");
    } catch (reason) {
      setTimes(NO_TIMES);
      setError(reason instanceof TypeError ? "One of the two servers did not answer. Check that both are running." : String((reason as Error).message));
      setState("failed");
    }
  }

  const running = state === "running";
  const finished = times.wordpress.length + times.nextjs.length;

  return (
    <section id="compare" className="compare" aria-label="Side-by-side comparison">
      <div className="controls">
        <fieldset disabled={running}>
          <legend>Page</legend>
          {pages.map((item) => (
            <label key={item.path}>
              <input type="radio" name="page" checked={item.path === page.path} onChange={() => choose(item)} />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Screen</legend>
          {(["desktop", "phone"] as const).map((item) => (
            <label key={item}>
              <input type="radio" name="device" checked={item === device} onChange={() => setDevice(item)} />
              <span>{item === "desktop" ? "Desktop" : "Phone"}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" onClick={run} disabled={running}>
          {running ? "Measuring…" : state === "done" ? "Measure again" : "Measure the wait"}
        </button>
      </div>

      <p className="status" role="status">
        {state === "idle" && "Press the button to time this page on both sides."}
        {running && (finished === 0 ? "Getting both sides ready…" : `Measured ${finished} of ${ROUNDS * 2}`)}
        {state === "done" && <strong>{verdict(result.wordpress, result.nextjs)}</strong>}
        {state === "failed" && <strong className="failed">{error}</strong>}
      </p>

      <div className="sides">
        {SIDES.map(({ id, name }) => (
          <article key={id} className={`side ${id}`}>
            <h2>{name}</h2>
            <p className="time">
              {times[id].length ? formatTime(result[id]) : <span className="empty" aria-label="Not measured yet">–</span>}
            </p>
            <div className="track" aria-hidden="true">
              <div className="bar" style={{ transform: `scaleX(${slowest && times[id].length ? result[id] / slowest : 0})` }} />
            </div>
            <p className="rounds">
              {times[id].length ? `Each try: ${times[id].map(formatTime).join(", ")}` : "Time until the server starts answering"}
            </p>
            <Preview key={page.path} title={`${page.label} from ${name}`} src={base[id] + page.path} device={device} />
            <a className="open-page" href={base[id] + page.path} target="_blank" rel="noreferrer" aria-label={`Open the ${name} page in a new tab`}>
              Open full size
            </a>
          </article>
        ))}
      </div>
      <noscript>
        <p className="status">Measuring needs JavaScript. You can still open both pages with the links above.</p>
      </noscript>
    </section>
  );
}

/** Shows the page at its real screen width, scaled down to fit. */
function Preview({ title, src, device }: { title: string; src: string; device: Device }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const scale = Math.min(1, size.width / WIDTH[device]);

  return (
    <div ref={box} className="preview" aria-busy={!loaded}>
      {/* Mounted only in the browser, so the load event is never missed. */}
      {size.width > 0 && (
        <iframe
          title={title}
          src={src}
          onLoad={() => setLoaded(true)}
          style={{
            width: WIDTH[device],
            height: size.height / scale,
            transform: `scale(${scale})`,
            left: (size.width - WIDTH[device] * scale) / 2,
          }}
        />
      )}
      {!loaded && <p className="loading">Loading the page…</p>}
    </div>
  );
}
