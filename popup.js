// popup.js

let allTabs = [];
let schedules = {};

// ── Init ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupEventListeners();
  // Refresh every 3 seconds to update counts
  setInterval(loadData, 3000);
});

async function loadData() {
  try {
    const [tabsRes, schedulesRes] = await Promise.all([
      sendMessage({ type: 'GET_ALL_TABS' }),
      sendMessage({ type: 'GET_SCHEDULES' })
    ]);
    allTabs = tabsRes.tabs || [];
    schedules = schedulesRes.schedules || {};
    populateTabSelect();
    renderActiveList();
  } catch (e) {
    console.error('Load error:', e);
  }
}

// ── Messaging ─────────────────────────────────────────────────────────────
function sendMessage(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(res || {}));
  });
}

// ── Tab Select ────────────────────────────────────────────────────────────
function populateTabSelect() {
  const select = document.getElementById('tabSelect');
  const currentVal = select.value;

  select.innerHTML = '';

  // Group: active vs available
  const activeTabs = allTabs.filter(t => schedules[t.id]);
  const availableTabs = allTabs.filter(t => !schedules[t.id]);

  if (availableTabs.length === 0 && activeTabs.length === 0) {
    select.innerHTML = '<option value="">No tabs found</option>';
    return;
  }

  if (availableTabs.length > 0) {
    const group = document.createElement('optgroup');
    group.label = 'Available Tabs';
    availableTabs.forEach(tab => {
      const opt = document.createElement('option');
      opt.value = tab.id;
      opt.textContent = truncate(tab.title || tab.url, 48);
      group.appendChild(opt);
    });
    select.appendChild(group);
  }

  if (activeTabs.length > 0) {
    const group = document.createElement('optgroup');
    group.label = 'Already Refreshing';
    activeTabs.forEach(tab => {
      const opt = document.createElement('option');
      opt.value = tab.id;
      opt.textContent = '↻ ' + truncate(tab.title || tab.url, 46);
      group.appendChild(opt);
    });
    select.appendChild(group);
  }

  // Restore selection if still valid
  if (currentVal && select.querySelector(`option[value="${currentVal}"]`)) {
    select.value = currentVal;
  }
}

// ── Event Listeners ───────────────────────────────────────────────────────
function setupEventListeners() {
  // Use current tab
  document.getElementById('useCurrentBtn').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      const select = document.getElementById('tabSelect');
      const option = select.querySelector(`option[value="${tab.id}"]`);
      if (option) {
        select.value = tab.id;
        showToast('Current tab selected', 'success');
      } else {
        showToast('Tab not available', 'error');
      }
    }
  });

  // Preset buttons
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const seconds = parseInt(btn.dataset.seconds);
      setIntervalUI(seconds);
    });
  });

  // Add button
  document.getElementById('addBtn').addEventListener('click', addRefresh);

  // Stop all
  document.getElementById('stopAllBtn').addEventListener('click', async () => {
    await sendMessage({ type: 'STOP_ALL' });
    await loadData();
    showToast('All refreshes stopped', 'success');
  });

  // Listen for background updates
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'TAB_REFRESHED') {
      // Update count in UI without full reload
      const countEl = document.querySelector(`.tab-card[data-tab-id="${msg.tabId}"] .tab-card-count`);
      if (countEl) {
        countEl.textContent = `${msg.refreshCount} refresh${msg.refreshCount !== 1 ? 'es' : ''}`;
      }
    }
  });
}

function setIntervalUI(seconds) {
  const valInput = document.getElementById('intervalValue');
  const unitSelect = document.getElementById('intervalUnit');

  if (seconds < 60) {
    valInput.value = seconds;
    unitSelect.value = '1';
  } else if (seconds < 3600) {
    valInput.value = seconds / 60;
    unitSelect.value = '60';
  } else {
    valInput.value = seconds / 3600;
    unitSelect.value = '3600';
  }
}

async function addRefresh() {
  const tabId = parseInt(document.getElementById('tabSelect').value);
  const intervalValue = parseFloat(document.getElementById('intervalValue').value);
  const unitMultiplier = parseInt(document.getElementById('intervalUnit').value);

  if (!tabId) {
    showToast('Please select a tab', 'error');
    return;
  }

  if (!intervalValue || intervalValue <= 0) {
    showToast('Please enter a valid interval', 'error');
    return;
  }

  const intervalSeconds = Math.round(intervalValue * unitMultiplier);

  if (intervalSeconds < 5) {
    showToast('Minimum interval is 5 seconds', 'error');
    return;
  }

  const tab = allTabs.find(t => t.id === tabId);
  if (!tab) {
    showToast('Tab not found', 'error');
    return;
  }

  await sendMessage({
    type: 'START_REFRESH',
    tabId,
    intervalSeconds,
    tabTitle: tab.title,
    tabUrl: tab.url
  });

  await loadData();
  showToast(`Refreshing every ${formatInterval(intervalSeconds)}`, 'success');
}

// ── Render Active List ────────────────────────────────────────────────────
function renderActiveList() {
  const list = document.getElementById('activeList');
  const empty = document.getElementById('emptyState');
  const countBadge = document.getElementById('activeCount');

  const activeEntries = Object.entries(schedules).filter(([, s]) => s.active);
  countBadge.textContent = activeEntries.length;

  if (activeEntries.length === 0) {
    list.innerHTML = '';
    list.appendChild(empty);
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';

  // Preserve existing cards, update counts
  const existingIds = new Set([...list.querySelectorAll('.tab-card')].map(c => c.dataset.tabId));
  const newIds = new Set(activeEntries.map(([id]) => id));

  // Remove cards no longer active
  existingIds.forEach(id => {
    if (!newIds.has(id)) {
      list.querySelector(`.tab-card[data-tab-id="${id}"]`)?.remove();
    }
  });

  activeEntries.forEach(([tabId, schedule]) => {
    const tab = allTabs.find(t => t.id === parseInt(tabId));
    const title = schedule.tabTitle || tab?.title || 'Unknown Tab';
    const favIconUrl = tab?.favIconUrl;
    const count = schedule.refreshCount || 0;

    let card = list.querySelector(`.tab-card[data-tab-id="${tabId}"]`);

    if (!card) {
      card = createTabCard(tabId, title, favIconUrl, schedule.intervalSeconds, count);
      list.appendChild(card);
    } else {
      // Update count
      const countEl = card.querySelector('.tab-card-count');
      if (countEl) countEl.textContent = `${count} refresh${count !== 1 ? 'es' : ''}`;
    }
  });
}

function createTabCard(tabId, title, favIconUrl, intervalSeconds, count) {
  const card = document.createElement('div');
  card.className = 'tab-card';
  card.dataset.tabId = tabId;

  const faviconHTML = favIconUrl
    ? `<img class="tab-card-favicon" src="${favIconUrl}" onerror="this.style.display='none'" />`
    : `<div class="tab-card-favicon-placeholder">🌐</div>`;

  card.innerHTML = `
    <div class="tab-card-indicator"></div>
    ${faviconHTML}
    <div class="tab-card-info">
      <div class="tab-card-title">${escapeHtml(truncate(title, 38))}</div>
      <div class="tab-card-meta">
        <span class="tab-card-interval">↻ ${formatInterval(intervalSeconds)}</span>
        <span class="tab-card-count">${count} refresh${count !== 1 ? 'es' : ''}</span>
      </div>
    </div>
    <button class="tab-card-stop" title="Stop refreshing this tab">✕</button>
  `;

  card.querySelector('.tab-card-stop').addEventListener('click', async (e) => {
    e.stopPropagation();
    await sendMessage({ type: 'STOP_REFRESH', tabId: parseInt(tabId) });
    card.style.opacity = '0.4';
    card.style.pointerEvents = 'none';
    await loadData();
    showToast('Refresh stopped', 'success');
  });

  return card;
}

// ── Helpers ───────────────────────────────────────────────────────────────
function formatInterval(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const m = seconds / 60;
    return m === Math.floor(m) ? `${m}m` : `${(seconds / 60).toFixed(1)}m`;
  }
  const h = seconds / 3600;
  return h === Math.floor(h) ? `${h}h` : `${h.toFixed(1)}h`;
}

function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max) + '…' : str;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

let toastTimer;
function showToast(message, type = '') {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast ${type}`;
  requestAnimationFrame(() => { toast.classList.add('show'); });
  toastTimer = setTimeout(() => { toast.classList.remove('show'); }, 2000);
}
