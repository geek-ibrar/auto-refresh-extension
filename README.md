# Multi-Tab Auto Refresh — Chrome Extension

Refresh multiple browser tabs simultaneously at custom intervals. No limits, no subscriptions.

<br/>
<img src="screenshot.png" width="400px"/>

## Installation (3 steps)

1. Open Chrome and go to: `chrome://extensions/`
2. Enable **Developer mode** (toggle in the top-right corner)
3. Click **"Load unpacked"** → select the `auto-refresh-extension` folder

That's it. The extension icon will appear in your toolbar.

## How to Use

1. Click the extension icon in the toolbar
2. Select any open tab from the dropdown (or click **Current** to use the active tab)
3. Set your refresh interval using the input or quick-preset buttons (10s, 30s, 1m, 5m…)
4. Click **Add** — the tab will now auto-refresh at your chosen interval
5. Repeat for as many tabs as you want
6. Click **✕** on any card to stop that tab, or **Stop All** to stop everything

## Features

- ✅ Unlimited tabs refreshing simultaneously
- ✅ Per-tab custom intervals (seconds, minutes, or hours)
- ✅ Quick preset buttons for common intervals
- ✅ Live refresh counter per tab
- ✅ Persists across browser restarts
- ✅ Cleans up automatically when tabs are closed
- ✅ No account, no ads, no limits

## Files

```
auto-refresh-extension/
├── manifest.json     ← Extension config
├── background.js     ← Service worker (manages alarms & tab refreshing)
├── popup.html        ← Extension popup UI
├── popup.css         ← Styles
├── popup.js          ← Popup logic
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## Planned Features / ToDo

The following features are planned and need implementation:

1. Auto-click links & submit forms
2. Schedule refresh at specific times
3. Randomized intervals

This extension is a free alternative of Easy-Auto-Refresh: https://www.dummysoftware.com/easy-auto-refresh/
