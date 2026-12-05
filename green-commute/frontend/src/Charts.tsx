/* Lightweight pure-SVG data visualizations using existing GreenGo API payloads. */
export interface BarDatum {
  key: string;
  label: string;
  value: number;
  highlight?: boolean;
}

export interface SliceDatum {
  key: string;
  label: string;
  value: number;
  color: string;
  display?: string;
}

export interface FunnelItem {
  label: string;
  value: number;
  percent: number;
  color: string;
  detail?: string;
}

export function PointsBarChart({ data, unit = '分' }: { data: BarDatum[]; unit?: string }) {
  const width = 520;
  const height = 210;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const rawMax = Math.max(...data.map(item => item.value), 0);
  const max = rawMax === 0 ? 10 : Math.ceil(rawMax / 5) * 5;
  const ticks = [0, Math.round(max / 2), max];
  const slot = plotW / Math.max(data.length, 1);
  const barW = Math.min(34, slot * 0.46);

  const points = data.map((item, idx) => {
    const cx = padLeft + slot * idx + slot / 2;
    const h = item.value > 0 ? Math.max(6, (item.value / max) * plotH) : 0;
    const y = padTop + plotH - h;
    return { ...item, cx, h, y };
  });

  const polyline = points.map(p => `${p.cx.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return <div className="viz-svg-wrap">
    <svg className="viz-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="近 7 天积分趋势图">
      <defs>
        <linearGradient id="gg-bar-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id="gg-area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {ticks.map(tick => {
        const y = padTop + plotH - (tick / max) * plotH;
        return <g key={tick}>
          <line className="viz-grid-line" x1={padLeft} y1={y} x2={width - padRight} y2={y} />
          <text className="viz-axis-text" x={padLeft - 8} y={y + 4} textAnchor="end">{tick}</text>
        </g>;
      })}
      {points.length > 1 && rawMax > 0 && <polygon
        fill="url(#gg-area-grad)"
        points={`${points[0].cx},${padTop + plotH} ${polyline} ${points[points.length - 1].cx},${padTop + plotH}`}
      />}
      {points.map(item => <g key={item.key}>
        <rect className="viz-bar-track" x={item.cx - barW / 2} y={padTop} width={barW} height={plotH} rx={0} />
        {item.h > 0 && <rect className="viz-bar" x={item.cx - barW / 2} y={item.y} width={barW} height={item.h} rx={0} fill="url(#gg-bar-grad)">
          <title>{`${item.label}：${item.value} ${unit}`}</title>
        </rect>}
        {item.value > 0 && <text className="viz-val-text" x={item.cx} y={Math.max(13, item.y - 7)} textAnchor="middle">{item.value}</text>}
        <text className={item.highlight ? 'viz-axis-text today' : 'viz-axis-text'} x={item.cx} y={height - 8} textAnchor="middle">
          {item.label}
        </text>
      </g>)}
      {points.length > 1 && rawMax > 0 && <>
        <polyline className="viz-line" points={polyline} />
        {points.map(item => <circle key={item.key} className="viz-dot" cx={item.cx} cy={item.y} r={3.5}>
          <title>{`${item.label}：${item.value} ${unit}`}</title>
        </circle>)}
      </>}
    </svg>
  </div>;
}

export function DonutChart({ slices, centerValue, centerLabel, emptyText = '暂无数据' }: {
  slices: SliceDatum[]; centerValue: string; centerLabel: string; emptyText?: string;
}) {
  const total = slices.reduce((sum, item) => sum + item.value, 0);
  const size = 158;
  const radius = 58;
  const stroke = 18;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return <div className="donut-wrap">
    <div className="donut-figure">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={centerLabel}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef2f6" strokeWidth={stroke} />
        {total > 0 && slices.filter(item => item.value > 0).map(item => {
          const ratio = item.value / total;
          const length = ratio * circumference;
          const dashOffset = -offset;
          offset += length;
          return <circle
            key={item.key}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={item.color}
            strokeWidth={stroke}
            strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="butt"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          >
            <title>{`${item.label}：${item.display ?? item.value} (${Math.round(ratio * 100)}%)`}</title>
          </circle>;
        })}
      </svg>
      <div className="donut-center">
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
    <div className="donut-legend">
      {total > 0 ? slices.map(item => {
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
        return <div className="legend-item" key={item.key}>
          <span className="legend-left">
            <span className="legend-dot" style={{ background: item.color }} />
            {item.label}
          </span>
          <span className="legend-right">
            {item.display ?? item.value}
            <span className="legend-pct">{pct}%</span>
          </span>
        </div>;
      }) : <p className="hint" style={{ margin: 0 }}>{emptyText}</p>}
    </div>
  </div>;
}

export function FunnelBars({ items }: { items: FunnelItem[] }) {
  return <div className="funnel-list">
    {items.map(item => <div key={item.label}>
      <div className="funnel-head">
        <strong>{item.label}</strong>
        <span>{item.detail ?? item.value}</span>
      </div>
      <div className="funnel-track">
        <div className="funnel-fill" style={{ width: `${Math.max(item.value > 0 ? 4 : 0, Math.min(100, item.percent))}%`, background: item.color }} />
      </div>
    </div>)}
  </div>;
}

export function RatioStrip({ items }: { items: SliceDatum[] }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return null;
  return <div className="ratio-strip">
    <div className="ratio-bar">
      {items.filter(item => item.value > 0).map(item => <div
        key={item.key}
        className="ratio-seg"
        style={{ width: `${(item.value / total) * 100}%`, background: item.color }}
        title={`${item.label}：${item.display ?? item.value}`}
      />)}
    </div>
    <div className="ratio-legend">
      {items.map(item => <span key={item.key}>
        <i className="legend-dot" style={{ background: item.color }} />
        {item.label} {item.display ?? item.value}（{Math.round((item.value / total) * 100)}%）
      </span>)}
    </div>
  </div>;
}
