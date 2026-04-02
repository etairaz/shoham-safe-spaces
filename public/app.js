const SHOHAM_CENTER = [31.9984, 34.9458];
const SHOHAM_ZOOM = 14;
const ENABLE_PRIVATE_HOMES_TOGGLE = false;

const categoryMeta = {
  public_building: { label: 'מבנה ציבור', emoji: '🏢' },
  private_business: { label: 'עסק פרטי', emoji: '🏬' },
  private_home: { label: 'בית פרטי', emoji: '🏠' },
  migunit: { label: 'מיגונית', emoji: '🛡️' },
  other: { label: 'אחר', emoji: '📍' }
};

const map = L.map('map', {
  zoomControl: false,
  preferCanvas: true
}).setView(SHOHAM_CENTER, SHOHAM_ZOOM);

L.control.zoom({ position: 'bottomleft' }).addTo(map);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const markerLayer = L.layerGroup().addTo(map);
let userMarker = null;
let spacesCache = [];
let markerById = new Map();
let userLocation = null;
let nearestSpaceId = null;
let showPrivateHomes = false;

const topPanel = document.getElementById('top-panel');
const locateBtn = document.getElementById('locate-btn');
const topPanelToggle = document.getElementById('top-panel-toggle');
const refreshBtn = document.getElementById('refresh-btn');
const statusLine = document.getElementById('status-line');
const updateLink = document.getElementById('update-link');

const plannerPopover = document.getElementById('planner-popover');
const plannerCloseBtn = document.getElementById('planner-close');
const plannerWeekdayInput = document.getElementById('planner-weekday');
const plannerTimeInput = document.getElementById('planner-time');
const plannerApplyBtn = document.getElementById('planner-apply');
const plannerNowBtn = document.getElementById('planner-now');

const nearestCard = document.getElementById('nearest-card');
const nearestName = document.getElementById('nearest-name');
const nearestMeta = document.getElementById('nearest-meta');
const nearestNav = document.getElementById('nearest-nav');
const privateHomesToggle = document.getElementById('private-homes-toggle');

let previewSelection = null;
let currentEvaluation = null;
let isTopPanelCollapsed = false;

function syncTopPanelToggle() {
  const label = isTopPanelCollapsed ? 'הצג את הלוח העליון' : 'הסתר את הלוח העליון';
  topPanelToggle.setAttribute('aria-expanded', String(!isTopPanelCollapsed));
  topPanelToggle.setAttribute('aria-label', label);
  topPanelToggle.title = label;
  topPanelToggle.classList.toggle('is-collapsed', isTopPanelCollapsed);
}

function invalidateMapSize() {
  map.invalidateSize({ pan: false });
}

function setTopPanelCollapsed(nextCollapsed) {
  if (isTopPanelCollapsed === nextCollapsed) return;

  isTopPanelCollapsed = nextCollapsed;
  topPanel.classList.toggle('is-collapsed', isTopPanelCollapsed);
  syncTopPanelToggle();

  requestAnimationFrame(() => {
    invalidateMapSize();
  });
}

function syncPrivateHomesToggle() {
  if (!privateHomesToggle || !ENABLE_PRIVATE_HOMES_TOGGLE) return;
  privateHomesToggle.setAttribute('aria-pressed', String(showPrivateHomes));
  privateHomesToggle.textContent = showPrivateHomes ? 'הסתר בתים\nפרטיים' : 'הצג בתים\nפרטיים';
}

function setStatus(message) {
  statusLine.textContent = message;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function openPlanner() {
  plannerPopover.classList.remove('hidden');
}

function closePlanner() {
  plannerPopover.classList.add('hidden');
}

function isPlannerOpen() {
  return !plannerPopover.classList.contains('hidden');
}

function syncPlannerInputsFromEvaluation() {
  if (!currentEvaluation) return;
  plannerWeekdayInput.value = String(currentEvaluation.weekday);
  plannerTimeInput.value = currentEvaluation.time;
}

function buildPublicSpacesUrl() {
  if (!previewSelection) return '/api/public/spaces';

  const query = new URLSearchParams({
    weekday: String(previewSelection.weekday),
    time: previewSelection.time
  });

  return `/api/public/spaces?${query.toString()}`;
}

function formatEvaluationLabel(evaluation, generatedAt, timeZone) {
  if (evaluation?.weekdayLabel && evaluation?.time) {
    return `מעודכן ל${evaluation.weekdayLabel} ${evaluation.time}`;
  }

  const date = new Date(generatedAt);
  const weekday = date.toLocaleDateString('he-IL', {
    weekday: 'long',
    timeZone
  });
  const time = date.toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone
  });

  return `מעודכן ל${weekday} ${time}`;
}

function markerIcon(category, isNearest = false) {
  const meta = categoryMeta[category] ?? categoryMeta.other;
  const extraClass = isNearest ? 'nearest' : '';

  return L.divIcon({
    className: 'space-icon',
    html: `<div class="category-marker category-${category} ${extraClass}" aria-hidden="true">${meta.emoji}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -28]
  });
}

function popupHtml(space) {
  const safeName = escapeHtml(space.name);
  const safeCategory = escapeHtml(space.categoryLabel || categoryMeta[space.category]?.label || 'אחר');
  const safeDescription = escapeHtml(space.description);
  const safeOpeningSummary = escapeHtml(space.openingSummary || 'לא הוגדר');

  return `
    <div class="popup-card">
      <div class="popup-title">${safeName}</div>
      <div class="popup-meta">${safeCategory}</div>
      <div class="popup-meta">${safeOpeningSummary}</div>
      <div class="popup-description">${safeDescription}</div>
    </div>
  `;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(distanceMeters) {
  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} מטר`;
  }
  return `${(distanceMeters / 1000).toFixed(2)} ק"מ`;
}

function getVisibleSpaces() {
  if (showPrivateHomes) return spacesCache;
  return spacesCache.filter((s) => s.category !== 'private_home');
}

function applyNearestHighlight() {
  markerById.forEach((marker, id) => {
    const space = spacesCache.find((entry) => entry.id === id);
    if (!space) return;
    marker.setIcon(markerIcon(space.category, id === nearestSpaceId));
  });
}

function updateNearestCard() {
  if (!userLocation || !spacesCache.length) {
    nearestCard.classList.add('hidden');
    return;
  }

  let nearest = null;

  getVisibleSpaces().forEach((space) => {
    const distance = haversineMeters(
      userLocation.latitude,
      userLocation.longitude,
      space.latitude,
      space.longitude
    );

    if (!nearest || distance < nearest.distance) {
      nearest = { space, distance };
    }
  });

  if (!nearest) {
    nearestCard.classList.add('hidden');
    return;
  }

  nearestSpaceId = nearest.space.id;
  applyNearestHighlight();

  nearestName.textContent = nearest.space.name;
  nearestMeta.textContent = `${nearest.space.categoryLabel} | ${formatDistance(nearest.distance)}`;
  nearestNav.href = `https://www.google.com/maps/dir/?api=1&destination=${nearest.space.latitude},${nearest.space.longitude}`;

  nearestCard.classList.remove('hidden');
}

function renderSpaces(spaces) {
  markerLayer.clearLayers();
  markerById = new Map();

  spaces.forEach((space) => {
    const marker = L.marker([space.latitude, space.longitude], {
      icon: markerIcon(space.category, false)
    }).bindPopup(popupHtml(space), {
      closeButton: false,
      minWidth: 190,
      maxWidth: 260
    });

    marker.addTo(markerLayer);
    markerById.set(space.id, marker);
  });
}

async function loadSpaces({ showLoading = true } = {}) {
  if (showLoading) {
    setStatus('טוען מרחבים פתוחים...');
  }

  try {
    const response = await fetch(buildPublicSpacesUrl(), {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error(`Request failed with ${response.status}`);
    }

    const payload = await response.json();
    currentEvaluation = payload.evaluation ?? null;
    spacesCache = payload.spaces ?? [];

    renderSpaces(getVisibleSpaces());
    updateNearestCard();
    syncPlannerInputsFromEvaluation();

    updateLink.textContent = formatEvaluationLabel(payload.evaluation, payload.generatedAt, payload.timeZone);
    setStatus(`נמצאו ${spacesCache.length} מרחבים פתוחים`);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(error);
    setStatus('לא ניתן לטעון נתונים כרגע. נסו לרענן.');
    updateLink.textContent = 'מעודכן ל...';
  }
}

function updateUserMarker() {
  if (!userLocation) return;

  if (!userMarker) {
    userMarker = L.marker([userLocation.latitude, userLocation.longitude], {
      icon: L.divIcon({
        className: 'user-icon-wrapper',
        html: '<div class="user-pin" aria-hidden="true"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      })
    }).addTo(map);

    return;
  }

  userMarker.setLatLng([userLocation.latitude, userLocation.longitude]);
}

function locateUser() {
  if (!navigator.geolocation) {
    setStatus('המכשיר אינו תומך באיכון מיקום.');
    return;
  }

  setStatus('מאתר את המיקום שלך...');

  navigator.geolocation.getCurrentPosition(
    (position) => {
      userLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      };

      setTopPanelCollapsed(true);
      updateUserMarker();
      map.flyTo([userLocation.latitude, userLocation.longitude], 16, {
        duration: 0.8
      });
      updateNearestCard();
      setStatus('המיקום אותר בהצלחה.');
    },
    () => {
      setStatus('לא הצלחנו לאתר מיקום. אפשר להמשיך לבחור נקודה במפה.');
    },
    {
      enableHighAccuracy: true,
      timeout: 7000,
      maximumAge: 15000
    }
  );
}

function applyPlannerSelection() {
  const weekday = Number(plannerWeekdayInput.value);
  const time = plannerTimeInput.value;

  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || !/^\d{2}:\d{2}$/.test(time)) {
    setStatus('יש לבחור יום ושעה תקינים');
    return;
  }

  previewSelection = { weekday, time };
  closePlanner();
  void loadSpaces({ showLoading: true });
}

function resetPlannerSelection() {
  previewSelection = null;
  closePlanner();
  void loadSpaces({ showLoading: true });
}

function refreshToCurrentTime() {
  previewSelection = null;
  void loadSpaces({ showLoading: true });
}

topPanel.addEventListener('transitionend', (event) => {
  if (event.propertyName === 'max-height') {
    invalidateMapSize();
  }
});

if (!ENABLE_PRIVATE_HOMES_TOGGLE) {
  privateHomesToggle?.classList.add('hidden');
} else {
  privateHomesToggle?.addEventListener('click', () => {
    showPrivateHomes = !showPrivateHomes;
    syncPrivateHomesToggle();
    renderSpaces(getVisibleSpaces());
    updateNearestCard();
  });
}

topPanelToggle.addEventListener('click', () => {
  setTopPanelCollapsed(!isTopPanelCollapsed);
});

locateBtn.addEventListener('click', locateUser);
refreshBtn.addEventListener('click', refreshToCurrentTime);
updateLink.addEventListener('click', () => {
  syncPlannerInputsFromEvaluation();
  if (isPlannerOpen()) {
    closePlanner();
  } else {
    openPlanner();
  }
});

plannerCloseBtn.addEventListener('click', closePlanner);
plannerApplyBtn.addEventListener('click', applyPlannerSelection);
plannerNowBtn.addEventListener('click', resetPlannerSelection);

document.addEventListener('click', (event) => {
  if (!isPlannerOpen()) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (plannerPopover.contains(target) || updateLink.contains(target)) return;
  closePlanner();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closePlanner();
  }
});

syncPrivateHomesToggle();
syncTopPanelToggle();
loadSpaces({ showLoading: true });
setInterval(() => loadSpaces({ showLoading: false }), 60_000);
