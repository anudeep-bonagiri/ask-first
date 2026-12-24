"use client";
import { useState } from "react";
import { countFlags } from "@/lib/core";

// One sheet of ruled paper per text. Every paragraph is drawn as a block of ink lines whose
// length is its real word count. Four margin squares per paragraph, one per detector,
// filled when that detector's machine score is at or above the threshold.

export type SheetData = {
  key: string;
  name: string; // shown when the name is face up
  note: string; // one short line under the name
  paragraphs: string[];
  scores: (number | null)[][] | null; // [detector][paragraph]. null inside a row: that detector refused the paragraph
  missing?: string; // why there is no text on this sheet
};

const W = 105;
const H = 250;
const TOP = 13;
const BOTTOM = 243;
const MARGIN = 34;
const LEFT = 38;
const RIGHT = 99;
const GAP = 2; // blank ruled lines between paragraphs

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

function layout(sheets: SheetData[]) {
  const units = (per: number) =>
    Math.max(...sheets.map((s) => s.paragraphs.reduce((n, p) => n + Math.max(1, Math.ceil(words(p) / per)), 0) + GAP * Math.max(0, s.paragraphs.length - 1)), 1);
  // Words per ruled line: as few as still fit the longest sheet at a readable pitch.
  const per = [12, 18, 24, 36, 60, 120, 240].find((p) => (BOTTOM - TOP) / units(p) >= 2.2) ?? 480;
  const pitch = Math.min(3.4, (BOTTOM - TOP) / units(per));
  return { per, pitch };
}

export const flaggedTotal = (s: SheetData, threshold: number) =>
  s.scores ? countFlags(s.scores.flat(), threshold) : null;

export function Sheets({
  sheets,
  detectors,
  threshold,
  faceUp,
  picked = null,
  onPick,
  label,
}: {
  sheets: SheetData[];
  detectors: string[];
  threshold: number;
  faceUp: boolean;
  picked?: number | null;
  onPick?: (i: number) => void;
  label: string;
}) {
  const [open, setOpen] = useState<{ sheet: number; para: number } | null>(null);
  const { per, pitch } = layout(sheets);
  const shown = open && sheets[open.sheet]?.paragraphs[open.para] ? open : null;

  return (
    <div className="sheets-wrap">
      {detectors.length > 0 && (
        <div className="legend">
          <p>
            <i className="box on" aria-hidden="true" />
            <span className="sr">A yellow square</span> = one detector called this paragraph machine-written.
          </p>
          <ol className="key" aria-label="The four squares, left to right">
            {detectors.map((d, i) => (
              <li key={d}>
                <b>{i + 1}</b> {d}
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className={`sheets${faceUp ? " up" : ""}`} role="group" aria-label={label}>
        {sheets.map((s, si) => {
          let y = TOP;
          const blocks = s.paragraphs.map((p, pi) => {
            const n = words(p);
            const lines = Math.max(1, Math.ceil(n / per));
            const last = Math.max(0.2, (n - (lines - 1) * per) / per);
            const top = y;
            y += (lines + GAP) * pitch;
            return { pi, lines, last, top, height: lines * pitch };
          });
          const rules = Array.from({ length: Math.floor((BOTTOM - TOP) / pitch) + 1 }, (_, i) => TOP + i * pitch);
          const total = flaggedTotal(s, threshold);
          return (
            <div className={`sheet-col${picked === si ? " picked" : ""}${!faceUp && onPick ? " pickable" : ""}`} key={s.key}>
              <div className="paper">
                <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
                  <rect className="stock" x="0" y="0" width={W} height={H} />
                  {rules.map((ry) => (
                    <line className="rule" key={ry} x1="0" x2={W} y1={ry} y2={ry} />
                  ))}
                  <line className="rule margin" x1={MARGIN} x2={MARGIN} y1="0" y2={H} />
                  {detectors.map((_, d) => (
                    <text className="col-no" key={d} x={2.4 + d * 7.5 + 3} y={8.1} textAnchor="middle">
                      {d + 1}
                    </text>
                  ))}
                  {blocks.map((b) => (
                    <g key={b.pi} className={shown?.sheet === si && shown.para === b.pi ? "para sel" : "para"}>
                      {shown?.sheet === si && shown.para === b.pi && (
                        <rect className="ring" x="1" y={b.top - pitch * 0.9} width={W - 2} height={Math.max(b.height, 5.4) + pitch * 1.2} />
                      )}
                      {Array.from({ length: b.lines }, (_, l) => {
                        const ly = b.top + l * pitch - pitch * 0.32;
                        const x1 = l === 0 ? LEFT + 6 : LEFT;
                        const x2 = l === b.lines - 1 ? Math.max(x1 + 6, LEFT + (RIGHT - LEFT) * b.last) : RIGHT - ((b.pi * 7 + l * 5) % 4);
                        return <line className="ink" key={l} x1={x1} x2={x2} y1={ly} y2={ly} strokeWidth={Math.min(1.15, pitch * 0.42)} />;
                      })}
                      {s.scores?.map((row, d) => (
                        <rect className={row[b.pi] === null ? "sq none" : row[b.pi]! >= threshold ? "sq on" : "sq"} key={d} x={2.4 + d * 7.5} y={b.top - pitch * 0.9 - 0.4} width="6" height="6" />
                      ))}
                    </g>
                  ))}
                </svg>
                {s.missing && <p className="missing">{s.missing}</p>}
                {!(!faceUp && onPick) &&
                  blocks.length > 0 && (
                    <button
                      type="button"
                      className="pick read"
                      aria-expanded={shown?.sheet === si}
                      onClick={(e) => {
                        // A tap opens the paragraph under the finger. The keyboard opens the first one, then Next and Previous step through.
                        const box = e.currentTarget.getBoundingClientRect();
                        const at = e.detail === 0 ? -1 : ((e.clientY - box.top) / box.height) * H;
                        let para = 0;
                        blocks.forEach((b) => {
                          if (at >= b.top - pitch * 1.4) para = b.pi;
                        });
                        setOpen(shown?.sheet === si && shown.para === para ? null : { sheet: si, para });
                      }}
                    >
                      <span className="sr">{s.name}: read a paragraph with its scores.</span>
                    </button>
                  )}
              </div>
              <div className="slip">
                <div className="slip-in">
                  <span className="slip-back" aria-hidden={faceUp}>
                    <b>Sheet {si + 1}</b>
                    <small>{onPick ? "tap to pick" : "name face down"}</small>
                  </span>
                  <span className="slip-front" aria-hidden={!faceUp}>
                    <b>{s.name}</b>
                    <small>{s.note}</small>
                  </span>
                </div>
              </div>
              {!faceUp && onPick && (
                // The whole sheet and its slip are one button.
                <button type="button" className="pick whole" onClick={() => onPick(si)}>
                  <span className="sr">
                    Sheet {si + 1}: {s.paragraphs.length} paragraphs, {total ? `${total.flagged} of ${total.total} margin squares yellow` : "no squares"}. Pick this one.
                  </span>
                </button>
              )}
              {faceUp && (
                <p className="tally">
                  {total ? (
                    <>
                      <strong>{total.flagged}</strong> of {total.total}
                      <small>squares yellow</small>
                    </>
                  ) : (
                    <small>{s.missing ? "no text" : "not measured"}</small>
                  )}
                  {picked === si && <em>Your pick</em>}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="para-open" aria-live="polite">
        {shown && (
          <div>
            <p className="para-head">
              <b>
                {sheets[shown.sheet].name}, paragraph {shown.para + 1} of {sheets[shown.sheet].paragraphs.length}
              </b>
            </p>
            {sheets[shown.sheet].scores ? (
              <ul className="scores">
                {sheets[shown.sheet].scores!.map((row, d) => (
                  <li key={d}>
                    <i className={row[shown.para] === null ? "box none" : row[shown.para]! >= threshold ? "box on" : "box"} />
                    <span>{detectors[d]}</span>
                    <b>{row[shown.para]?.toFixed(2) ?? "too short"}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="detail">No scores: the detectors are not connected.</p>
            )}
            <p className="para-text">{sheets[shown.sheet].paragraphs[shown.para]}</p>
            <p className="para-nav">
              <button type="button" className="link" disabled={shown.para === 0} onClick={() => setOpen({ sheet: shown.sheet, para: shown.para - 1 })}>
                Previous
              </button>
              <button
                type="button"
                className="link"
                disabled={shown.para === sheets[shown.sheet].paragraphs.length - 1}
                onClick={() => setOpen({ sheet: shown.sheet, para: shown.para + 1 })}
              >
                Next
              </button>
              <button type="button" className="link" onClick={() => setOpen(null)}>
                Close
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
