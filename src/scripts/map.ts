import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface TileEntry {
  id: string;
  layer: 'base' | 'overlay';
  x: number;
  z: number;
  width: number;
  height: number;
  isDemo: boolean;
  url: string;
}

interface MarkerEntry {
  id: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  symbol: string;
  icon: string;
  x: number;
  z: number;
  ownerId: string;
  ownerUsername: string;
  isDemo: boolean;
  isPublic: boolean;
  row: HTMLElement;
  marker?: L.Marker;
}

const mapElement = document.querySelector<HTMLElement>('#map');

if (mapElement) {
  const world = mapElement.dataset.world ?? 'overworld';
  const worldLabel = mapElement.dataset.worldLabel ?? world;
  const csrfToken = mapElement.dataset.csrfToken ?? '';
  const userId = mapElement.dataset.userId ?? '';
  const searchInput = document.querySelector<HTMLInputElement>('#marker-search');
  const categoryFilter = document.querySelector<HTMLSelectElement>('#marker-filter-category');
  const visibilityFilter = document.querySelector<HTMLSelectElement>('#marker-filter-visibility');
  const mineFilter = document.querySelector<HTMLInputElement>('#marker-mine-filter');
  const filterNote = document.querySelector<HTMLElement>('#marker-filter-note');
  const visibleCount = document.querySelector<HTMLElement>('#marker-visible-count');
  const emptyMessage = document.querySelector<HTMLElement>('#marker-empty');
  const cursorElement = document.querySelector<HTMLElement>('#map-cursor-coords');
  const centerElement = document.querySelector<HTMLElement>('#map-center-coords');
  const tileStatus = document.querySelector<HTMLElement>('#map-tile-status');
  const healthElement = document.querySelector<HTMLElement>('#map-health');
  const loadingElement = document.querySelector<HTMLElement>('#map-loading');
  const jumpForm = document.querySelector<HTMLFormElement>('#map-jump');
  const jumpX = document.querySelector<HTMLInputElement>('#jump-x');
  const jumpZ = document.querySelector<HTMLInputElement>('#jump-z');
  const jumpMessage = document.querySelector<HTMLElement>('#map-jump-message');
  const resetButton = document.querySelector<HTMLButtonElement>('#map-reset');
  const addButton = document.querySelector<HTMLButtonElement>('#marker-add');
  const markerList = document.querySelector<HTMLElement>('#marker-list');
  const dialog = document.querySelector<HTMLDialogElement>('#marker-dialog');
  const form = document.querySelector<HTMLFormElement>('#marker-form');
  const formTitle = document.querySelector<HTMLElement>('#marker-dialog-title');
  const formError = document.querySelector<HTMLElement>('#marker-form-error');
  const markerIdInput = document.querySelector<HTMLInputElement>('#marker-id');
  const markerWorldInput = document.querySelector<HTMLInputElement>('#marker-world');
  const titleInput = document.querySelector<HTMLInputElement>('#marker-title');
  const xInput = document.querySelector<HTMLInputElement>('#marker-x');
  const zInput = document.querySelector<HTMLInputElement>('#marker-z');
  const categoryInput = document.querySelector<HTMLSelectElement>('#marker-category');
  const iconInput = document.querySelector<HTMLInputElement>('#marker-icon');
  const descriptionInput = document.querySelector<HTMLTextAreaElement>('#marker-description');
  const publicInput = document.querySelector<HTMLInputElement>('#marker-public');
  const closeButton = document.querySelector<HTMLButtonElement>('#marker-close');
  const cancelButton = document.querySelector<HTMLButtonElement>('#marker-cancel');

  const entries = new Map<string, MarkerEntry>();
  const activeTileLayers = new Map<string, L.ImageOverlay>();
  let tiles: TileEntry[] = [];
  let dataBounds: L.LatLngBounds | null = null;

  const map = L.map(mapElement, {
    crs: L.CRS.Simple,
    minZoom: -4,
    maxZoom: 5,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    // Instant zoom avoids Leaflet ignoring a reset click while a zoom transition is active.
    zoomAnimation: false,
  });
  map.setView([0, 0], 0);

  function tileBounds(tile: TileEntry): L.LatLngBounds {
    return L.latLngBounds(
      [-(tile.z + tile.height), tile.x],
      [-tile.z, tile.x + tile.width],
    );
  }

  function readMarkerRow(row: HTMLElement): MarkerEntry {
    const n = (value: string | undefined) => Number(value ?? 0);
    return {
      id: row.dataset.markerId ?? '',
      title: row.dataset.title ?? '',
      description: row.dataset.description ?? '',
      category: row.dataset.category ?? 'other',
      categoryLabel: row.dataset.categoryLabel ?? '其他',
      symbol: row.dataset.symbol ?? '◆',
      icon: row.dataset.icon ?? '',
      x: n(row.dataset.x),
      z: n(row.dataset.z),
      ownerId: row.dataset.ownerId ?? '',
      ownerUsername: row.dataset.ownerUsername ?? '',
      isDemo: row.dataset.demo === '1',
      isPublic: row.dataset.public !== '0',
      row,
    };
  }

  function buildPopup(entry: MarkerEntry): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'map-popup';

    const heading = document.createElement('div');
    heading.className = 'map-popup-heading';
    const title = document.createElement('strong');
    title.textContent = entry.title;
    heading.append(title);
    if (entry.isDemo) {
      const badge = document.createElement('span');
      badge.className = 'demo-badge';
      badge.textContent = 'DEMO';
      heading.append(badge);
    }

    const meta = document.createElement('p');
    meta.className = 'map-popup-meta';
    meta.textContent = `${entry.categoryLabel} · ${entry.ownerUsername} · X ${entry.x} / Z ${entry.z}`;

    wrapper.append(heading, meta);
    if (entry.description) {
      const description = document.createElement('p');
      description.className = 'map-popup-description';
      description.textContent = entry.description;
      wrapper.append(description);
    }
    return wrapper;
  }

  function makeMarker(entry: MarkerEntry): L.Marker {
    const pin = document.createElement('div');
    pin.className = `map-pin category-${entry.category}`;
    const glyph = document.createElement('span');
    glyph.className = 'map-pin-glyph';
    glyph.textContent = entry.icon || entry.symbol;
    pin.append(glyph);
    const icon = L.divIcon({
      className: 'map-pin-wrap',
      html: pin,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -18],
    });
    const marker = L.marker([-entry.z, entry.x], {
      icon,
      title: entry.title,
      alt: entry.title,
      riseOnHover: true,
    });
    marker.bindPopup(buildPopup(entry), { className: 'map-popup-shell' });
    marker.on('click', () => setActiveMarker(entry.id, true));
    return marker;
  }

  const rows = Array.from(document.querySelectorAll<HTMLElement>('.marker-row'));
  for (const row of rows) {
    const entry = readMarkerRow(row);
    if (!entry.id) continue;
    entry.marker = makeMarker(entry);
    entry.marker.addTo(map);
    entries.set(entry.id, entry);
  }

  function setActiveMarker(id: string, fromMap = false): void {
    for (const [entryId, entry] of entries) {
      entry.row.classList.toggle('is-active', entryId === id);
      entry.marker?.getElement()?.classList.toggle('is-active', entryId === id);
    }
    const entry = entries.get(id);
    if (!entry) return;
    if (fromMap) {
      entry.row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else {
      entry.marker?.addTo(map);
      entry.marker?.openPopup();
      map.panTo(entry.marker!.getLatLng(), { animate: true });
    }
  }

  function applyFilters(): void {
    const query = (searchInput?.value ?? '').trim().toLocaleLowerCase('zh-CN');
    const category = categoryFilter?.value ?? 'all';
    const visibility = visibilityFilter?.value ?? 'all';
    const onlyMine = mineFilter?.checked ?? false;
    let shown = 0;

    for (const entry of entries.values()) {
      const haystack = `${entry.title} ${entry.description} ${entry.ownerUsername} ${entry.categoryLabel}`.toLocaleLowerCase('zh-CN');
      const matches =
        (category === 'all' || entry.category === category) &&
        (visibility === 'all' || (visibility === 'public' ? entry.isPublic : !entry.isPublic)) &&
        (!onlyMine || entry.ownerId === userId) &&
        (query.length === 0 || haystack.includes(query));

      entry.row.hidden = !matches;
      if (matches) {
        shown += 1;
        if (entry.marker) {
          if (!map.hasLayer(entry.marker)) entry.marker.addTo(map);
        }
      } else if (entry.marker && map.hasLayer(entry.marker)) {
        entry.marker.removeFrom(map);
      }
    }

    if (filterNote) filterNote.textContent = `显示 ${shown} / ${entries.size} 条标注`;
    if (visibleCount) visibleCount.textContent = String(shown);
    if (emptyMessage) {
      emptyMessage.hidden = shown > 0;
      emptyMessage.textContent = shown > 0 ? '' : entries.size === 0 ? '当前维度还没有可见标注。' : '当前筛选没有匹配的标注。';
    }
  }

  function addVisibleTiles(): void {
    const viewport = map.getBounds().pad(0.3);
    const wanted = new Set<string>();
    for (const tile of tiles) {
      if (tileBounds(tile).intersects(viewport)) wanted.add(tile.id);
    }
    for (const [id, overlay] of activeTileLayers) {
      if (!wanted.has(id)) {
        map.removeLayer(overlay);
        activeTileLayers.delete(id);
      }
    }
    for (const tile of tiles) {
      if (wanted.has(tile.id) && !activeTileLayers.has(tile.id)) {
        const overlay = L.imageOverlay(tile.url, tileBounds(tile), {
          alt: `${tile.isDemo ? 'DEMO ' : ''}${worldLabel} 地图瓦片`,
          zIndex: tile.layer === 'overlay' ? 450 : 400,
          interactive: false,
        }).addTo(map);
        overlay.getElement()?.setAttribute('data-tile-id', tile.id);
        overlay.getElement()?.setAttribute('data-tile-layer', tile.layer);
        activeTileLayers.set(tile.id, overlay);
      }
    }
  }

  function updateCenterReadout(): void {
    const center = map.getCenter();
    mapElement!.dataset.centerX = String(Math.round(center.lng));
    mapElement!.dataset.centerZ = String(Math.round(-center.lat));
    mapElement!.dataset.zoom = String(map.getZoom());
    if (centerElement) {
      centerElement.textContent = `X ${Math.round(center.lng)} / Z ${Math.round(-center.lat)}`;
    }
  }

  map.on('moveend zoomend', () => {
    updateCenterReadout();
    addVisibleTiles();
  });
  map.on('mousemove', (event: L.LeafletMouseEvent) => {
    const x = Math.round(event.latlng.lng);
    const z = Math.round(-event.latlng.lat);
    if (cursorElement) cursorElement.textContent = `X ${x} / Z ${z}`;
  });
  map.on('click', (event: L.LeafletMouseEvent) => {
    const x = Math.round(event.latlng.lng);
    const z = Math.round(-event.latlng.lat);
    if (cursorElement) cursorElement.textContent = `X ${x} / Z ${z}`;
  });
  mapElement.addEventListener('mouseleave', () => {
    if (cursorElement) cursorElement.textContent = 'X — / Z —';
  });

  searchInput?.addEventListener('input', applyFilters);
  categoryFilter?.addEventListener('change', applyFilters);
  visibilityFilter?.addEventListener('change', applyFilters);
  mineFilter?.addEventListener('change', applyFilters);

  markerList?.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const action = target.closest<HTMLButtonElement>('[data-action]');
    const row = target.closest<HTMLElement>('.marker-row');
    if (!action || !row?.dataset.markerId) return;
    const id = row.dataset.markerId;
    const name = action.dataset.action;
    if (name === 'focus') {
      setActiveMarker(id);
    } else if (name === 'edit') {
      openMarkerDialog(row);
    } else if (name === 'delete') {
      void deleteMarker(id, row.dataset.title ?? '');
    }
  });

  function showFormError(message: string): void {
    if (!formError) return;
    formError.textContent = message;
    formError.hidden = false;
  }

  function openMarkerDialog(row?: HTMLElement): void {
    if (!dialog || !form || !titleInput || !xInput || !zInput || !categoryInput || !iconInput || !descriptionInput || !publicInput || !markerIdInput) {
      return;
    }
    form.reset();
    if (formError) {
      formError.hidden = true;
      formError.textContent = '';
    }
    if (markerWorldInput) markerWorldInput.value = world;
    const entry = row?.dataset.markerId ? entries.get(row.dataset.markerId) : undefined;
    if (formTitle) formTitle.textContent = entry ? '编辑标注' : '新增标注';
    markerIdInput.value = entry?.id ?? '';
    titleInput.value = entry?.title ?? '';
    const center = map.getCenter();
    xInput.value = String(entry?.x ?? Math.round(center.lng));
    zInput.value = String(entry?.z ?? Math.round(-center.lat));
    categoryInput.value = entry?.category ?? 'other';
    iconInput.value = entry?.icon ?? '';
    descriptionInput.value = entry?.description ?? '';
    publicInput.checked = entry?.isPublic ?? true;
    dialog.showModal();
    titleInput.focus();
  }

  addButton?.addEventListener('click', () => openMarkerDialog());
  closeButton?.addEventListener('click', () => dialog?.close());
  cancelButton?.addEventListener('click', () => dialog?.close());
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  async function markerRequest(url: string, method: string, payload?: Record<string, unknown>): Promise<void> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    };
    if (payload) headers['content-type'] = 'application/json';
    const response = await fetch(url, {
      method,
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (response.ok) return;
    let message = '操作没有成功，请稍后重试。';
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch {
      // Keep the generic message when the server did not return JSON.
    }
    if (response.status === 401) message = '登录状态已失效，请重新登录。';
    throw new Error(message);
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!csrfToken) {
      showFormError('登录状态已失效，请刷新并重新登录。');
      return;
    }
    if (!titleInput || !xInput || !zInput || !categoryInput || !iconInput || !descriptionInput || !publicInput) return;
    const id = markerIdInput?.value.trim() ?? '';
    const x = Number(xInput.value);
    const z = Number(zInput.value);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)) {
      showFormError('X 与 Z 坐标必须是整数。');
      return;
    }
    const payload = {
      world,
      x,
      z,
      title: titleInput.value,
      description: descriptionInput.value,
      category: categoryInput.value,
      icon: iconInput.value,
      isPublic: publicInput.checked,
    };
    try {
      await markerRequest(id ? `/api/map/markers/${encodeURIComponent(id)}` : '/api/map/markers', id ? 'PATCH' : 'POST', payload);
      dialog?.close();
      window.location.reload();
    } catch (error) {
      showFormError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
    }
  });

  async function deleteMarker(id: string, title: string): Promise<void> {
    if (!window.confirm(`删除标注“${title}”？此操作不可撤销。`)) return;
    try {
      await markerRequest(`/api/map/markers/${encodeURIComponent(id)}`, 'DELETE');
      window.location.reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '删除失败，请稍后重试。');
    }
  }

  jumpForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const x = Number(jumpX?.value);
    const z = Number(jumpZ?.value);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)) {
      if (jumpMessage) jumpMessage.textContent = '请输入整数 X 与 Z 坐标。';
      return;
    }
    map.setView([-z, x], Math.max(map.getZoom(), 1), { animate: false });
    if (jumpMessage) jumpMessage.textContent = `已跳转到 X ${x} / Z ${z}`;
  });

  resetButton?.addEventListener('click', () => {
    if (dataBounds) {
      map.stop();
      map.fitBounds(dataBounds, { padding: [16, 16], maxZoom: 1, animate: false });
      if (jumpMessage) jumpMessage.textContent = '已回到瓦片范围。';
    } else if (jumpMessage) {
      jumpMessage.textContent = '当前维度还没有可显示的瓦片。';
    }
  });

  async function loadTiles(): Promise<void> {
    try {
      const response = await fetch(`/api/map/tiles?world=${encodeURIComponent(world)}`, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error('tile manifest request failed');
      const body = (await response.json()) as { tiles?: TileEntry[] };
      tiles = Array.isArray(body.tiles) ? body.tiles : [];
      if (tileStatus) tileStatus.textContent = `有效瓦片 ${tiles.length} 张`;
      if (loadingElement) loadingElement.hidden = true;
      if (!dataBounds) dataBounds = L.latLngBounds([]);
      for (const tile of tiles) dataBounds.extend(tileBounds(tile));
      if (tiles.length > 0) {
        map.fitBounds(dataBounds, { padding: [16, 16], maxZoom: 1, animate: false });
      } else if (tileStatus) {
        tileStatus.textContent = '暂无地图瓦片';
      }
      addVisibleTiles();
    } catch {
      if (loadingElement) {
        loadingElement.hidden = false;
        loadingElement.textContent = '瓦片清单加载失败，可刷新页面重试。';
      }
      if (tileStatus) tileStatus.textContent = '瓦片加载失败';
    }
  }

  async function loadHealth(): Promise<void> {
    try {
      const response = await fetch('/api/health', { headers: { accept: 'application/json' } });
      const body = (await response.json()) as { status?: string; database?: string };
      if (response.ok && body.status === 'ok' && body.database === 'ok') {
        if (healthElement) healthElement.textContent = '站点健康：正常（数据库可用）';
      } else if (healthElement) {
        healthElement.textContent = '站点健康：异常';
      }
    } catch {
      if (healthElement) healthElement.textContent = '站点健康：暂不可用';
    }
  }

  applyFilters();
  void loadTiles();
  void loadHealth();
  updateCenterReadout();
  requestAnimationFrame(() => map.invalidateSize());
}
