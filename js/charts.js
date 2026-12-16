// js/charts.js — Pure crisp SVG Donut & Bar charts (zero external chart libraries)

import { formatVND, escapeHTML } from './utils.js';

/**
 * Render an interactive SVG Donut Chart.
 * segments: [{ id, label, value, color, icon }]
 */
export function renderDonutChartSVG(segments, total, centerLabel = 'Tổng chi') {
  const size = 200;
  const cx = size / 2;
  const cy = size / 2;
  const r = 74;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * r;

  if (!total || total <= 0 || !segments.length) {
    return `
      <div class="chart-empty">
        <svg viewBox="0 0 ${size} ${size}" width="180" height="180">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${strokeWidth}"/>
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="donut-center-label">${escapeHTML(centerLabel)}</text>
          <text x="${cx}" y="${cy + 18}" text-anchor="middle" class="donut-center-value">0 ₫</text>
        </svg>
      </div>
    `;
  }

  let cumulative = 0;
  const gap = segments.length > 1 ? 2.5 : 0;
  const circles = segments
    .map((seg) => {
      const ratio = seg.value / total;
      const rawLen = ratio * circumference;
      const segLen = Math.max(0.5, rawLen - gap);
      const offset = -cumulative * circumference;
      cumulative += ratio;
      return `
        <circle
          class="donut-seg"
          data-cat-id="${escapeHTML(seg.id)}"
          cx="${cx}" cy="${cy}" r="${r}"
          fill="none"
          stroke="${escapeHTML(seg.color)}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"
          stroke-linecap="butt"
          transform="rotate(-90 ${cx} ${cy})"
        ><title>${escapeHTML(seg.label)}: ${formatVND(seg.value)}</title></circle>
      `;
    })
    .join('');

  return `
    <div class="donut-wrap">
      <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="${escapeHTML(centerLabel)}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="${strokeWidth}"/>
        ${circles}
        <text x="${cx}" y="${cy - 8}" text-anchor="middle" class="donut-center-label">${escapeHTML(centerLabel)}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" class="donut-center-value">${formatVND(total, { compact: true })}</text>
      </svg>
    </div>
  `;
}

/**
 * Render a clean responsive SVG Dual Bar Chart (Income vs Expense).
 * bars: [{ label, income, expense }]
 */
export function renderBarChartSVG(bars) {
  const w = 360;
  const h = 165;
  const padTop = 18;
  const padBottom = 26;
  const padLeft = 8;
  const padRight = 8;
  const chartW = w - padLeft - padRight;
  const chartH = h - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...bars.map((b) => Math.max(b.income || 0, b.expense || 0))
  );

  const count = Math.max(1, bars.length);
  const slotW = chartW / count;
  const barW = Math.min(14, Math.max(4, slotW * 0.32));
  const pairGap = Math.min(3, Math.max(1, slotW * 0.06));

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padTop + chartH * (1 - f);
      return `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${w - padRight}" y2="${y.toFixed(1)}" class="bar-grid-line"/>`;
    })
    .join('');

  const items = bars
    .map((b, i) => {
      const center = padLeft + slotW * i + slotW / 2;
      const incH = b.income > 0 ? Math.max(3, (b.income / maxVal) * chartH) : 0;
      const expH = b.expense > 0 ? Math.max(3, (b.expense / maxVal) * chartH) : 0;
      const incX = center - barW - pairGap / 2;
      const expX = center + pairGap / 2;
      const baseY = padTop + chartH;

      return `
        <g>
          ${incH > 0 ? `<rect x="${incX.toFixed(1)}" y="${(baseY - incH).toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="3" class="bar-income"><title>${escapeHTML(b.label)} — Thu: ${formatVND(b.income)}</title></rect>` : ''}
          ${expH > 0 ? `<rect x="${expX.toFixed(1)}" y="${(baseY - expH).toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="3" class="bar-expense"><title>${escapeHTML(b.label)} — Chi: ${formatVND(b.expense)}</title></rect>` : ''}
          <text x="${center.toFixed(1)}" y="${h - 7}" text-anchor="middle" class="bar-label">${escapeHTML(b.label)}</text>
        </g>
      `;
    })
    .join('');

  const topLabel = maxVal > 1 ? formatVND(maxVal, { compact: true }) : '';

  return `
    <div class="bar-chart-wrap">
      <div class="bar-legend">
        <span><i class="legend-dot income"></i>Thu nhập</span>
        <span><i class="legend-dot expense"></i>Chi tiêu</span>
        ${topLabel ? `<span class="bar-max">Đỉnh: ${escapeHTML(topLabel)}</span>` : ''}
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="bar-svg" preserveAspectRatio="xMidYMid meet">
        ${gridLines}
        <line x1="${padLeft}" y1="${padTop + chartH}" x2="${w - padRight}" y2="${padTop + chartH}" class="bar-axis-line"/>
        ${items}
      </svg>
    </div>
  `;
}
