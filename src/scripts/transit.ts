import { renderTransitSvg } from '../lib/transit-render';
import {
  lineIdsForStation,
  stationsById,
  type TransitDocument,
  type TransitLine,
  type TransitStation,
} from '../lib/transit-schema';

const app = document.querySelector<HTMLElement>('#transit-app');
if (app) {
  const root = app;
  const host = document.querySelector<HTMLElement>('#transit-svg-host');
  const stationList = document.querySelector<HTMLElement>('#transit-station-list');
  const detail = document.querySelector<HTMLElement>('#transit-station-detail');
  const editorMode = root.dataset.transitEdit === '1';
  const csrfToken = root.dataset.transitCsrf ?? '';
  const initial = JSON.parse(root.dataset.transitDocument ?? '{}') as TransitDocument;
  let documentData: TransitDocument = JSON.parse(JSON.stringify(initial));
  let savedDocument: TransitDocument = JSON.parse(JSON.stringify(initial));
  let version = Number(root.dataset.transitVersion ?? '0');
  let selectedStationId: string | null = null;
  let hoveredStationId: string | null = null;
  const undoStack: string[] = [];
  const view = { x: 0, y: 0, k: 1 };
  let svg: SVGSVGElement | null = null;
  let world: SVGGElement | null = null;
  let dragState: {
    stationId: string;
    pointerId: number;
    baseline: string;
    moved: boolean;
  } | null = null;
  let lastDragEndAt = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let panStart: { pointerId: number; startX: number; startY: number; viewX: number; viewY: number } | null = null;
  let pinchStart: { distance: number; midpoint: { x: number; y: number }; k: number; viewX: number; viewY: number } | null = null;

  const stationInput = document.querySelector<HTMLInputElement>('#transit-node-name');
  const kindInput = document.querySelector<HTMLSelectElement>('#transit-node-kind');
  const statusInput = document.querySelector<HTMLSelectElement>('#transit-node-status');
  const addLineInput = document.querySelector<HTMLSelectElement>('#transit-add-line');
  const deleteNodeButton = document.querySelector<HTMLButtonElement>('#transit-delete-node');
  const undoButton = document.querySelector<HTMLButtonElement>('#transit-undo');
  const resetButton = document.querySelector<HTMLButtonElement>('#transit-reset');
  const saveButton = document.querySelector<HTMLButtonElement>('#transit-save');
  const addNodeButton = document.querySelector<HTMLButtonElement>('#transit-add-node');
  const reloadButton = document.querySelector<HTMLButtonElement>('#transit-reload');
  const versionLabel = document.querySelector<HTMLElement>('#transit-version');
  const metaVersionLabel = document.querySelector<HTMLElement>('#transit-meta-version');
  const editorStatus = document.querySelector<HTMLElement>('#transit-editor-status');
  const editorError = document.querySelector<HTMLElement>('#transit-editor-error');
  const zoomInButton = document.querySelector<HTMLButtonElement>('#transit-zoom-in');
  const zoomOutButton = document.querySelector<HTMLButtonElement>('#transit-zoom-out');
  const zoomResetButton = document.querySelector<HTMLButtonElement>('#transit-zoom-reset');

  function setEditorStatus(message: string): void {
    if (editorStatus) editorStatus.textContent = message;
  }

  function setEditorError(message: string): void {
    if (!editorError) return;
    editorError.textContent = message;
    editorError.hidden = message.length === 0;
  }

  function clampView(): void {
    const maxX = documentData.canvas.width * view.k * 0.8;
    const maxY = documentData.canvas.height * view.k * 0.8;
    view.x = Math.max(-maxX, Math.min(maxX, view.x));
    view.y = Math.max(-maxY, Math.min(maxY, view.y));
  }

  function applyView(): void {
    if (world) world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    root.dataset.transitZoom = view.k.toFixed(3);
    root.dataset.transitPanX = view.x.toFixed(2);
    root.dataset.transitPanY = view.y.toFixed(2);
  }

  function resetView(): void {
    view.x = 0;
    view.y = 0;
    view.k = 1;
    applyView();
  }

  function clientToViewBox(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const mapped = point.matrixTransform(matrix.inverse());
    return { x: mapped.x, y: mapped.y };
  }

  function viewBoxToWorld(point: { x: number; y: number }): { x: number; y: number } {
    return { x: (point.x - view.x) / view.k, y: (point.y - view.y) / view.k };
  }

  function zoomAt(factor: number, viewX: number, viewY: number): void {
    const nextK = Math.min(4, Math.max(0.55, view.k * factor));
    if (nextK === view.k) return;
    view.x = viewX - (viewX - view.x) * (nextK / view.k);
    view.y = viewY - (viewY - view.y) * (nextK / view.k);
    view.k = nextK;
    clampView();
    applyView();
  }

  function zoomAroundCenter(factor: number): void {
    zoomAt(factor, documentData.canvas.width / 2, documentData.canvas.height / 2);
  }

  function stationById(id: string | null): TransitStation | undefined {
    return id ? documentData.stations.find((station) => station.id === id) : undefined;
  }

  function lineById(id: string): TransitLine | undefined {
    return documentData.lines.find((line) => line.id === id);
  }

  function applyHighlight(stationId: string | null): void {
    if (!svg) return;
    const selected = stationById(stationId);
    const selectedLineIds = new Set(selected ? lineIdsForStation(documentData, selected.id) : []);
    const selectedStations = new Set<string>();
    if (selected) {
      for (const line of documentData.lines) {
        if (!selectedLineIds.has(line.id)) continue;
        for (const id of line.stationIds) selectedStations.add(id);
      }
    }
    for (const route of svg.querySelectorAll<SVGGElement>('.transit-route')) {
      const id = route.dataset.lineId ?? '';
      const highlighted = selectedLineIds.has(id);
      route.classList.toggle('is-highlighted', highlighted);
      route.classList.toggle('is-dimmed', Boolean(selected) && !highlighted);
    }
    for (const node of svg.querySelectorAll<SVGGElement>('.transit-station')) {
      const id = node.dataset.stationId ?? '';
      node.classList.toggle('is-selected', id === stationId);
      node.classList.toggle('is-dimmed', Boolean(selected) && !selectedStations.has(id));
    }
  }

  function updateDetail(station: TransitStation | undefined): void {
    if (!detail) return;
    detail.replaceChildren();
    const kicker = window.document.createElement('p');
    kicker.className = 'eyebrow eyebrow-tight';
    kicker.textContent = 'STATION DETAIL';
    detail.append(kicker);
    if (!station) {
      const heading = document.createElement('h2');
      heading.textContent = '选择一个站点';
      const copy = document.createElement('p');
      copy.textContent = '点击图中的站点，或使用站点列表，查看线路归属与运营状态。';
      detail.append(heading, copy);
      return;
    }

    const heading = document.createElement('h2');
    heading.textContent = station.name;
    const tags = document.createElement('div');
    tags.className = 'transit-detail-tags';
    const kind = document.createElement('span');
    kind.className = 'status-pill';
    kind.textContent = station.kind === 'junction' ? '岔路 / 支线节点' : '站点';
    const state = document.createElement('span');
    state.className = `status-pill ${station.status === 'closed' ? 'transit-status-closed' : 'transit-status-open'}`;
    state.textContent = station.status === 'closed' ? '暂未运营' : '运营中';
    tags.append(kind, state);
    const lines = window.document.createElement('ul');
    lines.className = 'transit-detail-lines';
    for (const line of documentData.lines) {
      if (!line.stationIds.includes(station.id)) continue;
      const item = window.document.createElement('li');
      const chip = document.createElement('span');
      chip.className = 'transit-line-chip';
      chip.style.setProperty('--line-color', line.color);
      chip.textContent = line.name;
      item.append(chip);
      lines.append(item);
    }
    const meta = document.createElement('p');
    meta.className = 'transit-detail-meta';
    meta.textContent = `坐标 X ${Math.round(station.x)} / Y ${Math.round(station.y)} · ${lineIdsForStation(documentData, station.id).length} 条线路`;
    detail.append(heading, tags, lines, meta);
  }

  function selectStation(stationId: string | null): void {
    selectedStationId = stationId && stationById(stationId) ? stationId : null;
    applyHighlight(hoveredStationId ?? selectedStationId);
    updateStationList();
    updateDetail(stationById(selectedStationId));
    updateInspector();
  }

  function updateStationList(): void {
    if (!stationList) return;
    stationList.replaceChildren();
    for (const station of documentData.stations) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'transit-station-button';
      button.dataset.stationId = station.id;
      button.classList.toggle('is-active', station.id === selectedStationId);
      const name = document.createElement('span');
      name.className = 'transit-station-name';
      name.textContent = station.name;
      const meta = document.createElement('span');
      meta.className = 'transit-station-meta';
      const lineNames = documentData.lines
        .filter((line) => line.stationIds.includes(station.id))
        .map((line) => line.name);
      meta.textContent = `${station.status === 'closed' ? '暂未运营' : '运营中'} · ${lineNames.join(' / ')}`;
      button.append(name, meta);
      button.addEventListener('click', () => selectStation(station.id));
      item.append(button);
      stationList.append(item);
    }
  }

  function updateInspector(): void {
    if (!editorMode) return;
    const station = stationById(selectedStationId);
    for (const input of [stationInput, kindInput, statusInput, deleteNodeButton]) {
      if (input) input.disabled = !station;
    }
    if (!stationInput || !kindInput || !statusInput) return;
    if (!station) {
      stationInput.value = '';
      return;
    }
    stationInput.value = station.name;
    kindInput.value = station.kind;
    statusInput.value = station.status;
  }

  function updateVersionLabel(): void {
    if (versionLabel) versionLabel.textContent = `v${version}`;
    if (metaVersionLabel) metaVersionLabel.textContent = `v${version}`;
    root.dataset.transitVersion = String(version);
  }

  function updateGeometryDom(): void {
    if (!svg) return;
    const map = stationsById(documentData);
    for (const node of svg.querySelectorAll<SVGGElement>('.transit-station')) {
      const station = map.get(node.dataset.stationId ?? '');
      if (station) node.setAttribute('transform', `translate(${station.x} ${station.y})`);
    }
    for (const route of svg.querySelectorAll<SVGGElement>('.transit-route')) {
      const line = lineById(route.dataset.lineId ?? '');
      if (!line) continue;
      const points = line.stationIds
        .map((stationId) => map.get(stationId))
        .filter((station): station is TransitStation => Boolean(station))
        .map((station) => `${station.x},${station.y}`)
        .join(' ');
      for (const polyline of route.querySelectorAll('polyline')) polyline.setAttribute('points', points);
    }
  }

  function beginEditSnapshot(): string {
    return JSON.stringify(documentData);
  }

  function pushUndo(snapshot: string): void {
    undoStack.push(snapshot);
    if (undoStack.length > 50) undoStack.shift();
  }

  function renderSvg(): void {
    if (!host) return;
    host.innerHTML = renderTransitSvg(documentData);
    svg = host.querySelector<SVGSVGElement>('svg');
    world = svg?.querySelector<SVGGElement>('[data-transit-world]') ?? null;
    pointers.clear();
    panStart = null;
    pinchStart = null;
    applyView();
    bindSvgEvents();
    applyHighlight(hoveredStationId ?? selectedStationId);
  }

  function renderAll(): void {
    renderSvg();
    updateStationList();
    updateDetail(stationById(selectedStationId));
    updateInspector();
    updateVersionLabel();
  }

  function bindSvgEvents(): void {
    if (!svg) return;
    svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      const point = clientToViewBox(event.clientX, event.clientY);
      if (point) zoomAt(event.deltaY < 0 ? 1.16 : 1 / 1.16, point.x, point.y);
    }, { passive: false });

    svg.addEventListener('pointerdown', (event) => {
      if ((event.target as Element).closest('.transit-station')) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      svg?.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        const point = clientToViewBox(event.clientX, event.clientY);
        if (point) {
          panStart = {
            pointerId: event.pointerId,
            startX: point.x,
            startY: point.y,
            viewX: view.x,
            viewY: view.y,
          };
        }
        pinchStart = null;
      } else if (pointers.size === 2) {
        panStart = null;
        startPinch();
      }
    });

    svg.addEventListener('pointermove', (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        updatePinch();
      } else if (panStart && panStart.pointerId === event.pointerId) {
        const point = clientToViewBox(event.clientX, event.clientY);
        if (!point) return;
        view.x = panStart.viewX + (point.x - panStart.startX);
        view.y = panStart.viewY + (point.y - panStart.startY);
        clampView();
        applyView();
      }
    });

    const endPointer = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      pinchStart = null;
      if (pointers.size === 1) {
        const [id, remaining] = [...pointers.entries()][0];
        const point = clientToViewBox(remaining.x, remaining.y);
        panStart = point
          ? { pointerId: id, startX: point.x, startY: point.y, viewX: view.x, viewY: view.y }
          : null;
      } else if (pointers.size === 0) {
        panStart = null;
      }
    };
    svg.addEventListener('pointerup', endPointer);
    svg.addEventListener('pointercancel', endPointer);

    svg.addEventListener('keydown', (event) => {
      if (event.target !== svg) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const step = 36;
        if (event.key === 'ArrowLeft') view.x -= step;
        if (event.key === 'ArrowRight') view.x += step;
        if (event.key === 'ArrowUp') view.y -= step;
        if (event.key === 'ArrowDown') view.y += step;
        clampView();
        applyView();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomAroundCenter(1.2);
      } else if (event.key === '-') {
        event.preventDefault();
        zoomAroundCenter(1 / 1.2);
      } else if (event.key === '0') {
        event.preventDefault();
        resetView();
      }
    });

    for (const node of svg.querySelectorAll<SVGGElement>('.transit-station')) {
      const stationId = node.dataset.stationId ?? '';
      node.addEventListener('pointerenter', () => {
        if (dragState) return;
        hoveredStationId = stationId;
        applyHighlight(hoveredStationId ?? selectedStationId);
      });
      node.addEventListener('pointerleave', () => {
        if (hoveredStationId === stationId) hoveredStationId = null;
        applyHighlight(hoveredStationId ?? selectedStationId);
      });
      node.addEventListener('click', () => {
        if (performance.now() - lastDragEndAt < 150) return;
        selectStation(stationId);
      });
      node.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectStation(stationId);
        }
      });
      node.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        if (!editorMode || event.button !== 0) return;
        selectStation(stationId);
        node.setPointerCapture(event.pointerId);
        dragState = {
          stationId,
          pointerId: event.pointerId,
          baseline: beginEditSnapshot(),
          moved: false,
        };
      });
      node.addEventListener('pointermove', (event) => {
        if (!dragState || dragState.pointerId !== event.pointerId) return;
        const point = clientToViewBox(event.clientX, event.clientY);
        const station = stationById(dragState.stationId);
        if (!point || !station) return;
        const worldPoint = viewBoxToWorld(point);
        const x = Math.round(Math.max(0, Math.min(documentData.canvas.width, worldPoint.x)) * 100) / 100;
        const y = Math.round(Math.max(0, Math.min(documentData.canvas.height, worldPoint.y)) * 100) / 100;
        if (x === station.x && y === station.y) return;
        station.x = x;
        station.y = y;
        dragState.moved = true;
        updateGeometryDom();
        updateDetail(station);
      });
      const endDrag = (event: PointerEvent) => {
        if (!dragState || dragState.pointerId !== event.pointerId) return;
        const { moved, baseline } = dragState;
        dragState = null;
        if (moved) {
          pushUndo(baseline);
          lastDragEndAt = performance.now();
          renderAll();
          setEditorStatus('节点位置已修改；可撤销或保存。');
        }
      };
      node.addEventListener('pointerup', endDrag);
      node.addEventListener('pointercancel', endDrag);
    }
  }

  function startPinch(): void {
    if (pointers.size !== 2) return;
    const [first, second] = [...pointers.values()];
    const firstPoint = clientToViewBox(first.x, first.y);
    const secondPoint = clientToViewBox(second.x, second.y);
    if (!firstPoint || !secondPoint) return;
    pinchStart = {
      distance: Math.hypot(second.x - first.x, second.y - first.y),
      midpoint: { x: (firstPoint.x + secondPoint.x) / 2, y: (firstPoint.y + secondPoint.y) / 2 },
      k: view.k,
      viewX: view.x,
      viewY: view.y,
    };
  }

  function updatePinch(): void {
    if (!pinchStart || pointers.size !== 2) return;
    const [first, second] = [...pointers.values()];
    const firstPoint = clientToViewBox(first.x, first.y);
    const secondPoint = clientToViewBox(second.x, second.y);
    if (!firstPoint || !secondPoint) return;
    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    if (pinchStart.distance <= 0) return;
    const nextK = Math.min(4, Math.max(0.55, pinchStart.k * (distance / pinchStart.distance)));
    const midpoint = { x: (firstPoint.x + secondPoint.x) / 2, y: (firstPoint.y + secondPoint.y) / 2 };
    const anchorX = (pinchStart.midpoint.x - pinchStart.viewX) / pinchStart.k;
    const anchorY = (pinchStart.midpoint.y - pinchStart.viewY) / pinchStart.k;
    view.k = nextK;
    view.x = midpoint.x - anchorX * nextK;
    view.y = midpoint.y - anchorY * nextK;
    clampView();
    applyView();
  }

  function uniqueStationName(base: string): string {
    const names = new Set(documentData.stations.map((station) => station.name));
    if (!names.has(base)) return base;
    let index = 2;
    while (names.has(`${base} ${index}`)) index += 1;
    return `${base} ${index}`;
  }

  function addNode(): void {
    if (!editorMode) return;
    const line = lineById(addLineInput?.value ?? '') ?? documentData.lines[0];
    if (!line) return;
    const last = stationById(line.stationIds[line.stationIds.length - 1]);
    const station: TransitStation = {
      id: `node-${crypto.randomUUID().slice(0, 8)}`,
      name: uniqueStationName(`新节点 ${documentData.stations.length + 1}`),
      x: Math.round(Math.min(documentData.canvas.width - 20, Math.max(20, (last?.x ?? documentData.canvas.width / 2) + 54))),
      y: Math.round(Math.min(documentData.canvas.height - 20, Math.max(20, (last?.y ?? documentData.canvas.height / 2) + 46))),
      kind: 'station',
      status: 'open',
    };
    pushUndo(beginEditSnapshot());
    documentData.stations.push(station);
    line.stationIds.push(station.id);
    selectedStationId = station.id;
    setEditorStatus(`已新增节点「${station.name}」，请拖动定位或修改属性。`);
    renderAll();
  }

  function deleteNode(): void {
    const station = stationById(selectedStationId);
    if (!station) return;
    const containing = documentData.lines.filter((line) => line.stationIds.includes(station.id));
    if (containing.some((line) => line.stationIds.length <= 2)) {
      setEditorError('删除后某条线路会少于 2 个站点，已阻止操作。');
      return;
    }
    pushUndo(beginEditSnapshot());
    for (const line of containing) {
      line.stationIds = line.stationIds.filter((id) => id !== station.id);
    }
    documentData.stations = documentData.stations.filter((item) => item.id !== station.id);
    selectedStationId = null;
    hoveredStationId = null;
    setEditorError('');
    setEditorStatus(`已删除节点「${station.name}」；可撤销。`);
    renderAll();
  }

  function undo(): void {
    const snapshot = undoStack.pop();
    if (!snapshot) {
      setEditorStatus('没有可以撤销的修改。');
      return;
    }
    documentData = JSON.parse(snapshot) as TransitDocument;
    if (selectedStationId && !stationById(selectedStationId)) selectedStationId = null;
    setEditorError('');
    setEditorStatus('已撤销上一步修改。');
    renderAll();
  }

  function resetToSaved(): void {
    documentData = JSON.parse(JSON.stringify(savedDocument));
    undoStack.length = 0;
    if (selectedStationId && !stationById(selectedStationId)) selectedStationId = null;
    setEditorError('');
    setEditorStatus(`已重置为服务器已保存的版本 v${version}。`);
    renderAll();
  }

  async function saveDocument(): Promise<void> {
    if (!editorMode || !saveButton) return;
    if (!csrfToken) {
      setEditorError('缺少 CSRF 令牌，请刷新页面后重试。');
      return;
    }
    setEditorError('');
    setEditorStatus('正在保存到 D1…');
    saveButton.disabled = true;
    try {
      const response = await fetch('/api/transit', {
        method: 'PUT',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version, data: documentData }),
      });
      const body = (await response.json().catch(() => null)) as {
        document?: TransitDocument;
        version?: number;
        error?: { message?: string; fields?: Record<string, string>; errors?: string[] };
      } | null;
      if (!response.ok) {
        if (response.status === 409) {
          setEditorError(
            `保存冲突：服务器当前版本 v${body?.error?.fields?.currentVersion ?? '?'}。请刷新页面加载最新数据后再编辑。`,
          );
        } else {
          const detail = body?.error?.errors?.join('；') ?? '';
          setEditorError([body?.error?.message ?? '保存失败，请稍后重试。', detail].filter(Boolean).join(' '));
        }
        setEditorStatus('未保存；当前编辑内容仍保留。');
        return;
      }
      version = body?.version ?? version + 1;
      if (body?.document) {
        documentData = body.document;
        savedDocument = JSON.parse(JSON.stringify(body.document));
      } else {
        savedDocument = JSON.parse(JSON.stringify(documentData));
      }
      undoStack.length = 0;
      updateVersionLabel();
      renderAll();
      setEditorStatus(`已保存到 D1，版本 v${version}。`);
    } catch (error) {
      setEditorError('网络错误，保存没有完成；当前编辑内容仍保留。');
      setEditorStatus('未保存。');
    } finally {
      saveButton.disabled = false;
    }
  }

  function downloadBlob(filename: string, blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportJson(): void {
    downloadBlob(
      `marecraft-transit-v${version}.json`,
      new Blob([JSON.stringify(documentData, null, 2)], { type: 'application/json;charset=utf-8' }),
    );
    setEditorStatus('已导出 JSON（当前编辑结果）。');
  }

  function exportSvg(): void {
    downloadBlob(
      `marecraft-transit-v${version}.svg`,
      new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${renderTransitSvg(documentData)}`], {
        type: 'image/svg+xml;charset=utf-8',
      }),
    );
    setEditorStatus('已导出 SVG（当前编辑结果）。');
  }

  function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('无法把当前 SVG 转换为 PNG。'));
      image.src = url;
    });
  }

  async function exportPng(): Promise<void> {
    try {
      const svgSource = renderTransitSvg(documentData);
      const svgBlob = new Blob([svgSource], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      try {
        const image = await loadImage(url);
        const canvas = document.createElement('canvas');
        canvas.width = documentData.canvas.width * 2;
        canvas.height = documentData.canvas.height * 2;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('浏览器不支持画布导出。');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error('PNG 导出失败。');
        downloadBlob(`marecraft-transit-v${version}.png`, png);
        setEditorStatus('已导出 PNG（当前编辑结果）。');
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : 'PNG 导出失败。');
    }
  }

  function bindEditorEvents(): void {
    if (!editorMode) return;
    addNodeButton?.addEventListener('click', addNode);
    deleteNodeButton?.addEventListener('click', deleteNode);
    undoButton?.addEventListener('click', undo);
    resetButton?.addEventListener('click', resetToSaved);
    saveButton?.addEventListener('click', () => void saveDocument());
    reloadButton?.addEventListener('click', () => window.location.reload());
    document.querySelector('#transit-export-json')?.addEventListener('click', exportJson);
    document.querySelector('#transit-export-svg')?.addEventListener('click', exportSvg);
    document.querySelector('#transit-export-png')?.addEventListener('click', () => void exportPng());

    stationInput?.addEventListener('change', () => {
      const station = stationById(selectedStationId);
      if (!station) return;
      const name = stationInput.value.trim();
      if (!name || Array.from(name).length > 60) {
        setEditorError('站点名称不能为空且最多 60 个字符。');
        stationInput.value = station.name;
        return;
      }
      if (name !== station.name) {
        pushUndo(beginEditSnapshot());
        station.name = name;
        setEditorError('');
        renderAll();
        setEditorStatus('站点名称已修改；可撤销或保存。');
      }
    });
    kindInput?.addEventListener('change', () => {
      const station = stationById(selectedStationId);
      if (!station || (kindInput.value !== 'station' && kindInput.value !== 'junction')) return;
      if (kindInput.value !== station.kind) {
        pushUndo(beginEditSnapshot());
        station.kind = kindInput.value;
        renderAll();
        setEditorStatus('站点类型已修改；可撤销或保存。');
      }
    });
    statusInput?.addEventListener('change', () => {
      const station = stationById(selectedStationId);
      if (!station || (statusInput.value !== 'open' && statusInput.value !== 'closed')) return;
      if (statusInput.value !== station.status) {
        pushUndo(beginEditSnapshot());
        station.status = statusInput.value;
        renderAll();
        setEditorStatus('站点状态已修改；可撤销或保存。');
      }
    });
  }

  zoomInButton?.addEventListener('click', () => zoomAroundCenter(1.2));
  zoomOutButton?.addEventListener('click', () => zoomAroundCenter(1 / 1.2));
  zoomResetButton?.addEventListener('click', resetView);
  bindEditorEvents();
  renderAll();
}
