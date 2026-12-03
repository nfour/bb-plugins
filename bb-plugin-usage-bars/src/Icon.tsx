// Registered as `ChartColumn`, so it is drawn wherever BB draws that icon, inside BB's own sized wrapper
// (`span[data-icon-root]`, which passes its own sizing class down). It always draws BB's own glyph; the bars
// ride along only once there is usage to show, and styles.css shows them (and hides the glyph) only inside BB's
// Provider usage footer button. Everywhere else the icon looks exactly like BB's.
import { memo } from "react";
import { useDrawn } from "./store.ts";

/** BB's ChartColumn glyph, copied path for path from BB 0.50.1. */
const GLYPH = ["M8 9V17", "M13 5V17", "M18 13V17", "M3 3V13C3 16.7712 3 18.6569 4.17157 19.8284C5.34315 21 7.22876 21 11 21H21"];

/** BB's icon registry takes only a plain function, so it renders this memoised body: BB re-renders the footer and
 * its menus often, and the icon changes only with its class or the store. */
export function ChartColumnIcon({ className }: { className?: string }) {
  return <Drawing className={className} />;
}

const Drawing = memo(function Drawing({ className }: { className?: string }) {
  const { layout, shapes } = useDrawn();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      color="currentColor"
      className={className}
      aria-hidden="true"
      data-usage-bars={shapes.length > 0 ? layout : undefined}
    >
      <g className="usage-bars-glyph">
        {GLYPH.map((d) => (
          <path key={d} d={d} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
        ))}
      </g>
      {shapes.length > 0 && (
        <g className="usage-bars-bars">
          {shapes.map(({ track, fill, colour }, i) => {
            const r = Math.min(1.25, Math.min(track.w, track.h) / 2);
            return (
              <g key={i}>
                <rect className="usage-bars-track" x={track.x} y={track.y} width={track.w} height={track.h} rx={r} />
                {fill && <rect className="usage-bars-fill" x={fill.x} y={fill.y} width={fill.w} height={fill.h} rx={r} style={{ fill: colour }} />}
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
});
