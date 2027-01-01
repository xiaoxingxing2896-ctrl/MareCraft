import type { TransitDocument, TransitStation } from './transit-schema';

function escapeXml(value: string | number): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function stationAria(station: TransitStation, lineNames: string[]): string {
  const kind = station.kind === 'junction' ? '岔路/支线节点' : '站点';
  const status = station.status === 'closed' ? '暂未运营' : '运营中';
  const lines = lineNames.length > 0 ? `，线路：${lineNames.join('、')}` : '';
  return `${station.name}，${kind}，${status}${lines}`;
}

const SVG_STYLE = `
  .transit-grid { fill: url(#transit-grid); }
  .route-halo { fill: none; stroke: #071518; stroke-width: 14; stroke-linecap: round; stroke-linejoin: round; }
  .route-line { fill: none; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; transition: stroke-width 160ms ease, opacity 160ms ease; }
  .transit-route { opacity: 1; transition: opacity 160ms ease; }
  .transit-route.is-dimmed { opacity: 0.16; }
  .transit-route.is-highlighted .route-line { stroke-width: 11; }
  .transit-route.is-highlighted .route-halo { stroke-width: 18; }
  .station-transfer-ring { fill: none; stroke: #f4f8f2; stroke-width: 3; opacity: 0.9; }
  .station-shape { fill: #0a1b1d; stroke: #f4f8f2; stroke-width: 4; }
  .station-junction .station-shape { fill: #16363b; }
  .station-closed .station-shape { stroke-dasharray: 3 3; opacity: 0.82; }
  .station-label { fill: #edf6ef; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; font-size: 13px; font-weight: 600; paint-order: stroke; stroke: #071518; stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
  .transit-station { cursor: pointer; outline: none; }
  .transit-station:hover .station-shape, .transit-station:focus-visible .station-shape { stroke: #f0b35c; }
  .transit-station.is-selected .station-shape { fill: #f0b35c; stroke: #fff7e2; }
  .transit-station.is-selected .station-label { fill: #ffd999; }
  .transit-station.is-dimmed { opacity: 0.36; }
  .transit-export-stamp { fill: rgba(240, 179, 92, 0.86); font-family: "Cascadia Code", Consolas, monospace; font-size: 12px; letter-spacing: 1px; }
`;

export function renderTransitSvg(document: TransitDocument): string {
  const { width, height } = document.canvas;
  const stationMap = new Map(document.stations.map((station) => [station.id, station]));
  const lineCounts = new Map<string, number>();
  const lineNames = new Map<string, string[]>();
  for (const line of document.lines) {
    for (const stationId of line.stationIds) {
      lineCounts.set(stationId, (lineCounts.get(stationId) ?? 0) + 1);
      const names = lineNames.get(stationId) ?? [];
      names.push(line.name);
      lineNames.set(stationId, names);
    }
  }

  const routes = document.lines
    .map((line) => {
      const points = line.stationIds
        .map((stationId) => stationMap.get(stationId))
        .filter((station): station is TransitStation => Boolean(station))
        .map((station) => `${station.x},${station.y}`)
        .join(' ');
      return `<g class="transit-route route-${escapeXml(line.kind)}" data-line-id="${escapeXml(line.id)}" role="group" aria-label="${escapeXml(line.name)}">
        <polyline class="route-halo" points="${points}"></polyline>
        <polyline class="route-line" points="${points}" stroke="${escapeXml(line.color)}"></polyline>
      </g>`;
    })
    .join('\n');

  const stations = document.stations
    .map((station) => {
      const transfer = (lineCounts.get(station.id) ?? 0) > 1;
      const labelY = station.y < 38 ? 26 : -16;
      const textAnchor = station.x > width - 82 ? 'end' : station.x < 82 ? 'start' : 'middle';
      const shape =
        station.kind === 'junction'
          ? `<rect class="station-shape" x="-9" y="-9" width="18" height="18" rx="4"></rect>`
          : `<circle class="station-shape" r="9"></circle>`;
      const ring = transfer ? `<circle class="station-transfer-ring" r="14"></circle>` : '';
      const classes = [
        'transit-station',
        `station-${station.kind}`,
        `station-${station.status}`,
        transfer ? 'is-transfer' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<g class="${classes}" data-station-id="${escapeXml(station.id)}" transform="translate(${station.x} ${station.y})" tabindex="0" role="button" aria-label="${escapeXml(stationAria(station, lineNames.get(station.id) ?? []))}">
        ${ring}${shape}
        <text class="station-label" x="0" y="${labelY}" text-anchor="${textAnchor}">${escapeXml(station.name)}</text>
      </g>`;
    })
    .join('\n');

  const demoStamp = document.isDemo
    ? `<text class="transit-export-stamp" x="20" y="${height - 18}" text-anchor="start">DEMO · 示例交通图 · 非真实线路</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="transit-svg" role="group" tabindex="0" aria-label="MareCraft 地狱交通示意图${document.isDemo ? '（DEMO 示例）' : ''}">
    <defs>
      <pattern id="transit-grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(150,205,194,0.09)" stroke-width="1"></path>
      </pattern>
    </defs>
    <style>${SVG_STYLE}</style>
    <rect width="${width}" height="${height}" fill="#071518"></rect>
    <rect class="transit-grid" width="${width}" height="${height}"></rect>
    <g class="transit-world" data-transit-world="1">
      ${routes}
      ${stations}
    </g>
    ${demoStamp}
  </svg>`;
}
