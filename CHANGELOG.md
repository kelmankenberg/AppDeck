# Changelog

## 0.3.2 - 2026-12-03

- Fixed authentication through shared HTTPS proxies: verified phones remain
  usable when failed attempts are limited, and transient errors no longer
  erase saved pairings. Confirmed device revocation still requires re-pairing.

## 0.3.1 - 2026-12-03

- Limited concurrent media commands to two across all paired phones and
  capped captured output during reads. Excess requests return a busy error;
  timed-out or oversized commands are terminated and cleaned up.

## 0.3.0 - 2026-11-30

- Refreshed the marketplace preview to show the normal phone deck, fullscreen
  media controls, settings, shared launch presets, and Simple UI using sample
  data and original generic icons.

- Added a browser-saved **Show connection button** setting, enabled by default,
  to show or hide the indicator in normal, fullscreen, and Simple UI modes
  without affecting automatic reconnection.
- Added a connection-status indicator at the left of the workspace row,
  including fullscreen and Simple UI. Tap for live last-contact details;
  green, amber, and red distinguish connected, reconnecting, and disconnected
  states using existing requests, with automatic recovery.
- Added shared launch presets with a stacked-apps launcher beside Refresh,
  moving before the exit button in fullscreen. Create, edit, and delete saved
  app sets under Configure; launching skips App Deck-tracked running apps and
  reports individual failures without stopping apps. Simple UI hides preset
  controls without deleting saved presets.
- Kept the scratchpad button beside the workspace buttons in landscape
  fullscreen, matching the other layouts, while right-aligning group buttons
  with space before the fullscreen exit button.
- Added an optional Simple UI that shows all apps without group controls while
  retaining workspace, scratchpad, and media controls.
- Moved the group buttons into the workspace row in landscape fullscreen;
  portrait fullscreen keeps them on the next row.
- Added Work, Personal, Games, and Media groups with shared app assignments
  and per-browser group filters.
- Added an independent setting to show media controls outside fullscreen.
- Added Small and Smaller card sizes below the existing default size.
- Added an opt-in fullscreen media row using Omarchy's media-key routing, with
  previous, play/pause, next, and desktop output volume controls. Verified on
  the phone.
- Moved the Deck mode exit button to the right end of the workspace row,
  freeing the space previously reserved at the bottom of the screen.
- Added a scratchpad toggle beside the workspace buttons, with a visible-state
  highlight that follows the focused desktop monitor.

## 0.2.0 - 2026-11-25

- Use the `kelmankenberg` author handle in the plugin manifest.
- Refreshed the marketplace preview and phone screenshots for workspace
  controls, optional desktop colors, centered cards, and the expanded settings.
- Added optional horizontal card centering, including partially filled rows,
  while preserving card sizes, gaps, and page padding. Verified on the phone.
- Added optional desktop theme colors, desktop wallpaper, and adjustable
  background dimming. The original appearance remains the default; enabled
  desktop appearance follows changes while the phone page is visible. Verified
  colors, wallpaper, and dimming on the phone.
- Added PC-only paired-device listing, names, last-seen activity, and individual
  revocation with separate credentials. Pairings now survive browser relaunches.
  Upgrading from shared credentials requires one-time re-pairing. Verified
  phone re-pairing, naming, and individual disconnect.
- Added an optional browser-saved confirmation before stopping apps to help
  prevent accidental closings.
- Added an installable standalone home-screen app with browser install
  controls and fallback instructions in settings; verified installation and
  standalone launch on Android.
- Added workspace buttons that follow the focused monitor's Omarchy workspace
  bar, switch workspaces, and highlight the active workspace; verified on Android
  in normal and fullscreen modes.
- Smoothed card reordering with a finger-following preview and animated card
  movement, respecting reduced-motion preferences.
- Added long-press card reordering with a shared order across paired phones and
  keyboard support; verified drag, persistence, and shared order on Android.
- Verified Android app control through both LAN HTTPS and Tailscale while
  Docker and Tailscale interfaces were present.
- Kept pairings across service and shell restarts and automatically restored
  the app list after a temporary connection interruption. Verified on Android
  across a shell restart without refreshing or re-pairing.
- Added a confirmed **Disconnect all phones** control that rotates pairing
  credentials by restarting the App Deck service; verified disconnect and
  re-pairing on Android.
- Documented that a paired phone can change the shared app selection and
  launch any discovered desktop app.
- Tested Android LAN reconnection in Brave after toggling Wi-Fi; the existing
  tab reconnected without re-pairing and launched and stopped Foot.
