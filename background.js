// background.js - Service Worker for Multi-Tab Auto Refresh

// NOTE: Service workers can be killed by Chrome at any time between events.
// We NEVER rely on in-memory state surviving between alarm firings.
// All state is read fresh from chrome.storage.local on every event.

// ── Storage helpers ────────────────────────────────────────────────────────

async function getSchedules() {
  const data = await chrome.storage.local.get('refreshSchedules');
  return data.refreshSchedules || {};
}

async function setSchedules(schedules) {
  await chrome.storage.local.set({ refreshSchedules: schedules });
}

// ── Alarm helpers ──────────────────────────────────────────────────────────

function alarmName(tabId) {
  return `refresh_tab_${tabId}`;
}

function createAlarm(tabId, intervalSeconds) {
  // Chrome minimum alarm period is 1 second (periodInMinutes >= 1/60)
  const periodInMinutes = Math.max(intervalSeconds / 60, 1 / 60);
  chrome.alarms.create(alarmName(tabId), { periodInMinutes });
}

function clearAlarm(tabId) {
  chrome.alarms.clear(alarmName(tabId));
}

// ── On install / startup: restore alarms from storage ─────────────────────

async function restoreAlarms() {
  const schedules = await getSchedules();
  for (const [tabId, schedule] of Object.entries(schedules)) {
    if (schedule.active) {
      // Only create if alarm doesn't already exist
      const existing = await chrome.alarms.get(alarmName(parseInt(tabId)));
      if (!existing) {
        createAlarm(parseInt(tabId), schedule.intervalSeconds);
      }
    }
  }
}

chrome.runtime.onInstalled.addListener(restoreAlarms);
chrome.runtime.onStartup.addListener(restoreAlarms);

// ── Alarm handler ──────────────────────────────────────────────────────────
// This is the core. Always read from storage — never trust in-memory state.

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('refresh_tab_')) return;

  const tabId = parseInt(alarm.name.replace('refresh_tab_', ''));

  // Always load fresh from storage (service worker may have been killed)
  const schedules = await getSchedules();
  const schedule = schedules[tabId];

  if (!schedule || !schedule.active) {
    // No longer active — clear the alarm and bail
    clearAlarm(tabId);
    return;
  }

  // Try to refresh the tab
  try {
    // Verify tab exists before reloading
    await chrome.tabs.get(tabId); // throws if tab doesn't exist
    chrome.tabs.reload(tabId);    // fire and forget — don't await (avoids errors during page load)

    // Update stats in storage
    schedules[tabId].lastRefresh = Date.now();
    schedules[tabId].refreshCount = (schedule.refreshCount || 0) + 1;
    await setSchedules(schedules);

    // Notify popup if it happens to be open
    chrome.runtime.sendMessage({
      type: 'TAB_REFRESHED',
      tabId,
      refreshCount: schedules[tabId].refreshCount
    }).catch(() => {}); // Ignore — popup is likely closed

  } catch (e) {
    // Tab no longer exists — clean up
    delete schedules[tabId];
    clearAlarm(tabId);
    await setSchedules(schedules);
  }
});

// ── Tab removed: clean up its schedule ────────────────────────────────────

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const schedules = await getSchedules();
  if (schedules[tabId]) {
    clearAlarm(tabId);
    delete schedules[tabId];
    await setSchedules(schedules);
  }
});

// ── Message handler (from popup) ───────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((err) => sendResponse({ error: err.message }));
  return true; // Required to keep the channel open for async response
});

async function handleMessage(message) {
  switch (message.type) {

    case 'START_REFRESH': {
      const { tabId, intervalSeconds, tabTitle, tabUrl } = message;

      const schedules = await getSchedules();

      // Clear any existing alarm for this tab first
      clearAlarm(tabId);

      schedules[tabId] = {
        active: true,
        intervalSeconds,
        tabTitle,
        tabUrl,
        startTime: Date.now(),
        lastRefresh: null,
        refreshCount: 0
      };

      await setSchedules(schedules);
      createAlarm(tabId, intervalSeconds);

      return { success: true };
    }

    case 'STOP_REFRESH': {
      const { tabId } = message;
      const schedules = await getSchedules();

      clearAlarm(tabId);
      delete schedules[tabId];
      await setSchedules(schedules);

      return { success: true };
    }

    case 'STOP_ALL': {
      const schedules = await getSchedules();

      for (const tabId of Object.keys(schedules)) {
        clearAlarm(parseInt(tabId));
      }
      await setSchedules({});

      return { success: true };
    }

    case 'GET_SCHEDULES': {
      const schedules = await getSchedules();
      return { schedules };
    }

    case 'GET_ALL_TABS': {
      const tabs = await chrome.tabs.query({});
      return {
        tabs: tabs.map(t => ({
          id: t.id,
          title: t.title,
          url: t.url,
          favIconUrl: t.favIconUrl
        }))
      };
    }

    default:
      return { error: 'Unknown message type' };
  }
}
