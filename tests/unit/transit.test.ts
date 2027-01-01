import { describe, expect, it } from 'vitest';
import { demoTransitDocument, validateTransitDocument } from '../../src/lib/transit-schema';
import { renderTransitSvg } from '../../src/lib/transit-render';

function cloneDemo() {
  return JSON.parse(JSON.stringify(demoTransitDocument));
}

describe('transit document validation and rendering', () => {
  it('accepts the bundled 9-line, 23-station DEMO network', () => {
    const result = validateTransitDocument(cloneDemo());
    expect(result.errors).toEqual([]);
    expect(result.value?.isDemo).toBe(true);
    expect(result.value?.lines).toHaveLength(9);
    expect(result.value?.stations).toHaveLength(23);
    expect(result.value?.lines.filter((line) => line.kind === 'branch')).toHaveLength(2);
    expect(result.value?.stations.some((station) => station.status === 'closed')).toBe(true);
  });

  it('rejects orphan stations, short or duplicate lines, bad colors and out-of-bounds nodes', () => {
    const orphan = cloneDemo();
    orphan.stations.push({ id: 'orphan', name: '孤立站', x: 20, y: 20, kind: 'station', status: 'open' });
    expect(validateTransitDocument(orphan).errors.some((error) => error.includes('没有属于任何线路'))).toBe(true);

    const shortLine = cloneDemo();
    shortLine.lines[0].stationIds = [shortLine.lines[0].stationIds[0]];
    expect(validateTransitDocument(shortLine).value).toBeUndefined();

    const duplicateLineStation = cloneDemo();
    duplicateLineStation.lines[0].stationIds = ['central', 'central'];
    expect(validateTransitDocument(duplicateLineStation).errors.some((error) => error.includes('重复使用了站点'))).toBe(true);

    const badColor = cloneDemo();
    badColor.lines[0].color = 'red';
    expect(validateTransitDocument(badColor).value).toBeUndefined();

    const outOfBounds = cloneDemo();
    const station = outOfBounds.stations.find((item: { id: string }) => item.id === 'central');
    station.x = 5000;
    expect(validateTransitDocument(outOfBounds).errors.some((error) => error.includes('超出画布'))).toBe(true);
  });

  it('renders the current document as escaped SVG with lines, stations and a DEMO stamp', () => {
    const documentData = cloneDemo();
    const station = documentData.stations.find((item: { id: string }) => item.id === 'central');
    station.name = '<script>alert(1)</script>';
    documentData.lines[0].name = 'Demo <img onerror=alert(1)>';
    const svg = renderTransitSvg(documentData);
    expect(svg).toContain('<svg');
    expect(svg).toContain('data-station-id="central"');
    expect(svg).toContain('data-line-id="demo-line-1"');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(svg).not.toContain('<script>alert(1)</script>');
    expect(svg).toContain('DEMO · 示例交通图');
  });
});

