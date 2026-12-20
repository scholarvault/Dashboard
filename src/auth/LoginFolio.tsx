import { useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useDisplay } from "@/app/display";
import type { Space } from "./LoginParts";
import "./folio.css";

const catalog = {
  researcher: [
    ["Canopy dynamics", "Forest ecology", "terrain", "Research Vault", "Keep your papers and their references together."],
    ["Leaf architecture", "Plant science", "fern", "Citation audit", "Check references against publication records."],
    ["Orbital patterns", "Astrophysics", "sky", "Ask AI", "Explore a question across research papers."],
  ],
  reviewer: [
    ["Canopy dynamics", "Peer review", "review", "Review a manuscript", "Assess the methods and explain your recommendation."],
    ["Field observations", "Reviewer notes", "fern", "Draft feedback", "Return to your notes as you work through the paper."],
    ["Review record", "Contribution", "seal", "Keep the credit", "Add completed reviews to ORCID with your permission."],
  ],
  organizer: [
    ["Research forum", "Conference pass", "badge", "Conference access", "Manage registrations and check in delegates."],
    ["Day programme", "Virtual Stage", "agenda", "Virtual Stage", "Bring speakers and sessions into one programme."],
    ["Presentation", "Certificate", "seal", "Issue certificates", "Give participants a record they can share."],
  ],
} as const;

type Entry = (typeof catalog)[Space][number];
const series = (count: number, fn: (i: number) => number) =>
  Array.from({ length: count }, (_, i) => (i ? "L" : "M") + ((i * 240) / (count - 1)).toFixed(1) + " " + fn(i).toFixed(2)).join("");

// A topographic plate, built from a family of offset cross sections.
function Terrain() {
  return (
    <>
      <rect width="240" height="143" fill="#f6e9d1" />
      <circle cx="174" cy="48" r="31" fill="#e89c4f" />
      {Array.from({ length: 33 }, (_, i) => {
        const d = series(
          81,
          (x) => 82 + i * 1.88 - (48 - i * 0.85) * Math.exp(-(((x - 26 - i * 0.76) / 12) ** 2)) - 14 * Math.sin(x / 10 + i / 7) - 3 * Math.sin(x / 2.6 + i / 5),
        );
        return (
          <path
            key={i}
            d={d + " V160 H0Z"}
            fill={i < 9 ? "#e1bc88" : i < 17 ? "#90af9e" : i < 24 ? "#3f8378" : "#154d4b"}
            stroke={i < 17 ? "#685035" : "#d6e6cf"}
            strokeWidth=".62"
            className="folio-stratum"
            style={{ animationDelay: i * 22 + "ms" }}
          />
        );
      })}
      <path d="M42 0V143M0 100H240" stroke="#283a31" strokeDasharray="2 4" strokeWidth=".65" />
      <circle cx="42" cy="100" r="4" fill="#fcf8ee" stroke="#16453b" strokeWidth="1.8" />
    </>
  );
}

function BotanicalPlate() {
  return (
    <>
      <path d="M53 210 Q140 116 152 12" fill="none" stroke="#c6db95" strokeWidth="2" />
      {Array.from({ length: 25 }, (_, i) => {
        const t = i / 25;
        const x = 53 + 174 * t - 75 * t * t,
          y = 210 - 188 * t - 10 * t * t;
        const w = 82 * Math.sin(Math.PI * (0.14 + t * 0.84)) ** 0.9;
        return [-1, 1].map((side) => (
          <g key={i + ":" + side} transform={"translate(" + x + " " + y + ") rotate(" + (40 - 34 * t) + ") scale(" + (side * w) / 80 + " 1)"}>
            <path d="M0 0Q22 -17 48 -15Q63 -15 80 -27Q60 -7 36 -9Q12 -8 0 0" fill={side === 1 ? "#bcda95" : "#8cb995"} />
            <path d="M0 0Q22 -12 45 -12T78 -26" stroke="#1c4b41" fill="none" strokeWidth=".6" />
          </g>
        ));
      })}
      <path d="M14 211h40m-40 -4v8m40 -8v8" stroke="currentColor" />
    </>
  );
}

function Sky() {
  return (
    <>
      {Array.from({ length: 105 }, (_, i) => (
        <circle key={i} cx={(i * 179.3) % 238} cy={((i + 41) * i * 3.52) % 216} r={i % 7 === 0 ? 1.4 : 0.5} fill="currentColor" opacity=".65" />
      ))}
      <g transform="rotate(-32 120 110)" fill="none" stroke="currentColor" strokeWidth=".7">
        {Array.from({ length: 9 }, (_, i) => (
          <ellipse key={i} cx="120" cy="110" rx={40 + i * 13} ry={15 + i * 7} opacity={1 - i * 0.08} />
        ))}
        <circle cx="120" cy="110" r="26" fill="#ecbb78" stroke="none" />
        <circle cx="199" cy="110" r="6" fill="#fcf7e9" />
      </g>
    </>
  );
}

function Seal() {
  return (
    <g transform="translate(120 99)" fill="none" stroke="currentColor">
      {Array.from({ length: 36 }, (_, i) => (
        <ellipse key={i} rx="74" ry="40" transform={"rotate(" + 5 * i + ")"} strokeWidth=".7" />
      ))}
      <circle r="34" />
      <path d="M-15 0l11 11 20-25" strokeWidth="5" strokeLinecap="round" />
      <path d="M-40 58l-17 51 23-10 14 15 10-45M40 58l17 51-23-10-14 15-10-45" />
    </g>
  );
}

function TextLines({ y, cols = 1 }: { y: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: cols }, (_, i) => (
        <g key={i} transform={"translate(" + i * 126 + " " + y + ")"} fill="currentColor" opacity=".45">
          {[0.98, 0.91, 1, 0.86, 0.97, 0.6].map((w, j) => (
            <rect key={j} y={j * 6} width={w * (cols === 1 ? 238 : 110)} height="1.8" rx=".9" />
          ))}
        </g>
      ))}
    </>
  );
}

function Markup() {
  return (
    <>
      <TextLines y={1} />
      <rect x="0" y="49" width="240" height="91" fill="#e2e8df" />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={series(61, (x) => 111 - i * 10 - 14 * Math.sin(x / 8 + i * 0.8) - x * 0.42 + 3 * Math.cos(x * 1.2))}
          stroke={["#72896f", "#264f49", "#c88945"][i]}
          strokeWidth="1.8"
          fill="none"
        />
      ))}
      <TextLines y={160} cols={2} />
      <path className="folio-stroke" pathLength="1" d="M12 14H122 M0 165h89" stroke="#fbc252" strokeWidth="10" opacity=".55" />
      <path
        className="folio-stroke"
        pathLength="1"
        d="M130 65C61 66 74 131 149 122S196 48 111 66 M156 119Q182 151 215 144l-8-5m8 5-8 7M169 179l10 10 27-29"
        fill="none"
        stroke="#c24b36"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  );
}

function Programme() {
  return (
    <>
      {["Opening address", "Research talks", "Panel discussion", "Closing session"].map((s, i) => (
        <g key={s} transform={"translate(0 " + i * 51 + ")"}>
          <path d="M0 0H240" stroke="currentColor" opacity=".35" />
          <text y="24" fontSize="12" className="num">
            {["09", "10", "13", "16"][i]}.00
          </text>
          <circle cx="62" cy="20" r="4" fill="#f8b653" />
          <text x="78" y="24" fontSize="15" fontWeight="550">
            {s}
          </text>
          <path d="M79 34h82" stroke="currentColor" opacity=".4" strokeWidth="2" />
        </g>
      ))}
    </>
  );
}

function Pass() {
  return (
    <>
      <circle cx="178" cy="63" r="45" fill="#ffce81" />
      {Array.from({ length: 13 }, (_, i) => (
        <path key={i} d={"M" + i * 8 + " 147v-62a69 69 0 0 1 138 0v62Z"} fill={i < 7 ? "#a94724" : "#7e2b1d"} stroke="#ffcc8d" strokeWidth="1.25" />
      ))}
      <path d="M0 161H240" stroke="currentColor" strokeDasharray="5 4" />
      {Array.from({ length: 55 }, (_, i) => (
        <rect key={i} x={i * 2.7} y="177" width={i % 3 === 0 ? 2 : 1} height="28" fill="currentColor" />
      ))}
      <text x="240" y="198" textAnchor="end" fontSize="16" fontWeight="600">
        Access
      </text>
    </>
  );
}

function Sheet({ entry, number }: { entry: Entry; number: number }) {
  const [title, subject, kind] = entry;
  const dark = kind === "fern" || kind === "sky" || kind === "agenda" || kind === "badge";
  const background = { fern: "#174e43", sky: "#253e66", badge: "#d36133", agenda: "#292938", seal: "#f5dfaa", review: "#fffdf6", terrain: "#fffdf8" }[kind];
  return (
    <svg viewBox="0 0 288 358" className="folio-sheet" style={{ background, color: dark ? "#fff6df" : "#252f2a" }} aria-hidden="true">
      <g fill="currentColor" transform="translate(24 24)">
        <g fontSize="9.5" className="num" letterSpacing="1.1">
          <text y="6">{subject.toUpperCase()}</text>
          <text x="240" y="6" textAnchor="end">
            0{number} / 03
          </text>
        </g>
        <path d="M0 18H240" stroke="currentColor" opacity=".5" />
        <text y="50" fontWeight="650" fontSize="24" letterSpacing="-1">
          {title}
        </text>
        <g transform="translate(0 70)">
          {kind === "terrain" && (
            <>
              <Terrain />
              <TextLines y={163} cols={2} />
            </>
          )}
          {kind === "review" && <Markup />}
          {kind === "sky" && <Sky />}
          {kind === "fern" && <BotanicalPlate />}
          {kind === "seal" && <Seal />}
          {kind === "badge" && <Pass />}
          {kind === "agenda" && <Programme />}
        </g>
        <path d="M0 309H240" stroke="currentColor" opacity=".4" />
        <text y="328" fontSize="10" fontWeight="650">
          ScholarVault
        </text>
        <text x="240" y="328" fontSize="9" className="num" textAnchor="end" letterSpacing="1.3">
          SAMPLE
        </text>
      </g>
    </svg>
  );
}

export function LoginFolio({ role }: { role: Space }) {
  const systemReduce = useReducedMotion();
  const reduce = useDisplay().motion || systemReduce;
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { amount: 0.5 });
  const [at, setAt] = useState(0);
  const entries = catalog[role];
  return (
    <div ref={ref} className="folio" data-paused={!visible}>
      <div className="folio-stack" aria-hidden="true">
        {entries.map((entry, i) => {
          const pos = (i - at + entries.length) % entries.length;
          return (
            <motion.div
              className="folio-leaf"
              key={entry[0]}
              initial={reduce ? false : { opacity: 0, y: 18, rotate: 0, scale: 0.86 }}
              animate={{
                x: ["0%", "-55%", "55%"][pos],
                y: ["0%", "6%", "2%"][pos],
                rotate: [-4, -18, 14][pos],
                scale: [1, 0.84, 0.86][pos],
                opacity: 1,
                zIndex: [3, 2, 1][pos],
              }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 155, damping: 21, zIndex: { duration: 0 } }}
            >
              <Sheet entry={entry} number={i + 1} />
              {pos === 0 && (
                <>
                  {!reduce && (
                    <div className="folio-analysis">
                      <div
                        className="folio-sweep"
                        onAnimationEnd={(event) => {
                          if (event.animationName === "folio-read") setAt((i) => (i + 1) % entries.length);
                        }}
                      />
                      <div className="folio-frame" />
                    </div>
                  )}
                  <span className="folio-clip" />
                </>
              )}
            </motion.div>
          );
        })}
      </div>
      <div className="folio-caption" aria-live="off">
        <p className="text-sm font-semibold">{entries[at][3]}</p>
        <p className="mt-1 text-balance text-xs text-ink-2">{entries[at][4]}</p>
      </div>
    </div>
  );
}
