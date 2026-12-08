'use client';

import { useState } from 'react';
import PEMS from '../lib/data.js';

export default function TrendChart({ points, mode }) {
  const [hovered, setHovered] = useState(null);

  const hasAnySpend = points.some((p) => p.amountPaise > 0);
  if (!points.length || !hasAnySpend) {
    return <p className="chart-empty">No spending trend for this period.</p>;
  }

  let peak = points[0];
  points.forEach((pt) => {
    if (pt.amountPaise > peak.amountPaise) {
      peak = pt;
    }
  });

  const activePoint = hovered || peak;
  const readoutLabel = hovered ? activePoint.fullLabel : `Peak: ${activePoint.fullLabel}`;

  const width = 520;
  const height = 188;
  const padLeft = 58;
  const padRight = 10;
  const padTop = 10;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const axis = PEMS.computeNiceAxis(peak.amountPaise);
  const maxPaise = axis.maxPaise;
  const steps = axis.steps;
  const count = points.length;
  const slotW = plotW / count;
  const barW = Math.min(24, Math.max(4, slotW * 0.62));
  const labelStep = count > 20 ? 5 : count > 10 ? 2 : 1;

  return (
    <div className="trend-wrap">
      <div className="trend-readout">
        <span className="trend-readout__label">{readoutLabel}</span>
        <span className="trend-readout__val num">{PEMS.formatINR(activePoint.amountPaise)}</span>
      </div>

      <svg
        className="trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${mode === 'daily' ? 'Daily' : 'Weekly'} spending trend chart`}
      >
        {Array.from({ length: steps + 1 }, (_, i) => {
          const val = axis.stepPaise * i;
          const y = padTop + plotH - (plotH * i) / steps;
          return (
            <g key={i}>
              <line
                className={i === 0 ? 'trend-baseline' : 'trend-gridline'}
                x1={padLeft}
                y1={y.toFixed(1)}
                x2={width - padRight}
                y2={y.toFixed(1)}
              />
              <text
                className="trend-axis-label"
                x={padLeft - 8}
                y={(y + 3.5).toFixed(1)}
                textAnchor="end"
              >
                {PEMS.formatINRCompact(val)}
              </text>
            </g>
          );
        })}

        {points.map((pt, idx) => {
          const xCenter = padLeft + slotW * idx + slotW / 2;
          const barH = pt.amountPaise > 0 ? Math.max(2, (pt.amountPaise / maxPaise) * plotH) : 0;
          const x = xCenter - barW / 2;
          const y = padTop + plotH - barH;
          const isLast = idx === count - 1;
          const showLabel = idx % labelStep === 0 || (isLast && count <= 14);

          return (
            <g key={pt.key}>
              {barH > 0 && (
                <rect
                  className="trend-bar"
                  x={x.toFixed(1)}
                  y={y.toFixed(1)}
                  width={barW.toFixed(1)}
                  height={barH.toFixed(1)}
                  rx={2}
                  tabIndex={0}
                  aria-label={`${pt.fullLabel}: ${PEMS.formatINR(pt.amountPaise)}`}
                  onPointerEnter={() => setHovered(pt)}
                  onFocus={() => setHovered(pt)}
                  onPointerLeave={() => setHovered(null)}
                  onBlur={() => setHovered(null)}
                />
              )}
              {showLabel && (
                <text
                  className="trend-axis-label"
                  x={xCenter.toFixed(1)}
                  y={height - 6}
                  textAnchor="middle"
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
