"use strict";

const pairing = document.querySelector("#pairing");
const pairingForm = document.querySelector("#pairing-form");
const pairingCode = document.querySelector("#pairing-code");
const deviceName = document.querySelector("#device-name");
const pairingError = document.querySelector("#pairing-error");
const appsSection = document.querySelector("#apps-section");
const workspaceButtons = document.querySelector("#workspace-buttons");
const workspaceControls = document.querySelector(".workspace-controls");
const connectionButton = document.querySelector("#connection-status");
const connectionLabel = document.querySelector("#connection-label");
const connectionDialog = document.querySelector("#connection-dialog");
const connectionState = document.querySelector("#connection-state");
const connectionLastHeard = document.querySelector("#connection-last-heard");
const connectionClose = document.querySelector("#connection-close");
const scratchpadButton = document.querySelector("#scratchpad-toggle");
const workspaceError = document.querySelector("#workspace-error");
const appsContainer = document.querySelector("#apps");
const appsTitle = document.querySelector("#apps-title");
const appsSubtitle = document.querySelector("#apps-subtitle");
const appError = document.querySelector("#app-error");
const configureButton = document.querySelector("#configure-toggle");
const configureIcon = document.querySelector("#configure-icon");
const configureDoneIcon = document.querySelector("#configure-done-icon");
const refreshButton = document.querySelector("#refresh");
const deckControls = document.querySelector(".deck-controls");
const deckModeButton = document.querySelector("#deck-mode-toggle");
const deckEnterIcon = document.querySelector("#deck-enter-icon");
const deckExitIcon = document.querySelector("#deck-exit-icon");
const preferenceError = document.querySelector("#preference-error");
const settings = document.querySelector("#settings");
const simpleUiToggle = document.querySelector("#simple-ui");
const cardSizeSelect = document.querySelector("#card-size");
const fullWidthToggle = document.querySelector("#full-width");
const centerCardsToggle = document.querySelector("#center-cards");
const confirmStopToggle = document.querySelector("#confirm-stop");
const showConnectionToggle = document.querySelector("#show-connection");
const showMediaToggle = document.querySelector("#show-media-controls");
const showMediaWindowedToggle = document.querySelector("#show-media-controls-windowed");
const mediaControls = document.querySelector("#media-controls");
const mediaInfo = document.querySelector("#media-info");
const mediaPrevious = document.querySelector("#media-previous");
const mediaPlayPause = document.querySelector("#media-play-pause");
const mediaNext = document.querySelector("#media-next");
const mediaVolumeDown = document.querySelector("#media-volume-down");
const mediaVolumeUp = document.querySelector("#media-volume-up");
const mediaPlayIcon = document.querySelector("#media-play-icon");
const mediaPauseIcon = document.querySelector("#media-pause-icon");
const installButton = document.querySelector("#install-app");
const installHelp = document.querySelector("#install-help");
const installStatus = document.querySelector("#install-status");
const appListTitle = document.querySelector("#app-list-title");
const appSearchGroup = document.querySelector("#app-search-group");
const appSearch = document.querySelector("#app-search");
const groupRow = document.querySelector("#group-row");
const groupTabs = document.querySelector("#group-tabs");
const orderStatus = document.querySelector("#order-status");
const presetsButton = document.querySelector("#presets-toggle");
const presetDialog = document.querySelector("#preset-dialog");
const presetClose = document.querySelector("#preset-close");
const presetLaunchList = document.querySelector("#preset-launch-list");
const presetStatus = document.querySelector("#preset-status");
const presetSettings = document.querySelector("#preset-settings");
const presetConfigList = document.querySelector("#preset-config-list");
const presetNew = document.querySelector("#preset-new");
const presetForm = document.querySelector("#preset-form");
const presetName = document.querySelector("#preset-name");
const presetApps = document.querySelector("#preset-apps");
const presetSave = document.querySelector("#preset-save");
const presetCancel = document.querySelector("#preset-cancel");
const presetError = document.querySelector("#preset-error");
const presetEditorHint = document.querySelector("#preset-editor-hint");

let token = "";
let pairingSecret = "";
let configuring = false;
let heartbeatTimer = 0;
let workspaceTimer = 0;
let workspaceLoading = false;
let workspaceSwitching = false;
let workspaceGeneration = 0;
let activeWorkspace = null;
let connectionInterrupted = false;
let lastContactAt = null;
let connectionStartedAt = null;
let connectionFailed = false;
let connectionTimer = 0;
let connectionRequestId = 0;
let lastContactRequestId = 0;
let deckMode = false;
let deckFullscreenActive = false;
let simpleUi = false;
let cardSize = "default";
let fullWidth = false;
let centerCards = false;
let confirmStop = false;
let showConnection = true;
let showMedia = false;
let showMediaWindowed = false;
let mediaTimer = 0;
let mediaLoading = false;
let mediaBusy = false;
let mediaGeneration = 0;
let latestApps = [];
let appRevision = null;
let appsLoadGeneration = 0;
let dragState = null;
let savingOrder = false;
let savingGroup = false;
let activeGroup = "all";
let latestPresets = [];
let presetDraft = null;
let presetBusy = false;
let deferredInstallPrompt = null;
let installBusy = false;
let installCompleted = false;
const cardSizes = ["smaller", "small", "default", "large", "larger", "largest"];
const cardScales = { smaller: 0.6, small: 0.8, large: 1.2, larger: 1.4, largest: 1.6 };
const appGroups = [
  ["all", "All"], ["", "Ungrouped"], ["work", "Work"], ["personal", "Personal"],
  ["games", "Games"], ["media", "Media"]
];

try {
  deckMode = localStorage.getItem("appdeck-deck-mode") === "true";
  simpleUi = localStorage.getItem("appdeck-simple-ui") === "true";
  const savedSize = localStorage.getItem("appdeck-card-size");
  if (cardSizes.includes(savedSize)) cardSize = savedSize;
  fullWidth = localStorage.getItem("appdeck-full-width") === "true";
  centerCards = localStorage.getItem("appdeck-center-cards") === "true";
  confirmStop = localStorage.getItem("appdeck-confirm-stop") === "true";
  showConnection = localStorage.getItem("appdeck-show-connection") !== "false";
  showMedia = localStorage.getItem("appdeck-show-media") === "true";
  showMediaWindowed = localStorage.getItem("appdeck-show-media-windowed") === "true";
  const savedGroup = localStorage.getItem("appdeck-active-group");
  if (appGroups.some(([id]) => id === savedGroup)) activeGroup = savedGroup;
} catch (error) {
  preferenceError.textContent = "Browser preferences could not be loaded.";
  preferenceError.hidden = false;
}
cardSizeSelect.value = cardSize;
simpleUiToggle.checked = simpleUi;
fullWidthToggle.checked = fullWidth;
centerCardsToggle.checked = centerCards;
confirmStopToggle.checked = confirmStop;
showConnectionToggle.checked = showConnection;
showMediaToggle.checked = showMedia;
showMediaWindowedToggle.checked = showMediaWindowed;
document.body.classList.toggle("full-width", fullWidth);
document.body.classList.toggle("center-cards", centerCards);
appsContainer.dataset.cardSize = cardSize;

function applyCardSize() {
  appsContainer.dataset.cardSize = cardSize;
  if (cardSize === "default" && !centerCards) {
    appsContainer.style.removeProperty("--card-width");
    return;
  }
  const width = appsContainer.getBoundingClientRect().width;
  if (width <= 0) return;
  const gap = 0.6 * parseFloat(window.getComputedStyle(document.documentElement).fontSize);
  const columns = Math.max(1, Math.floor((width + gap) / (88 + gap)));
  const defaultWidth = (width - gap * (columns - 1)) / columns;
  const scale = cardSize === "default" ? 1 : cardScales[cardSize];
  appsContainer.style.setProperty("--card-width", `${Math.min(width, defaultWidth * scale)}px`);
}

function updateDeckMode() {
  document.body.classList.toggle("deck-mode", deckMode && !appsSection.hidden);
  const controls = deckMode && !appsSection.hidden ? workspaceControls : deckControls;
  if (deckModeButton.parentElement !== controls) controls.append(deckModeButton);
  if (presetsButton.parentElement !== controls) controls.insertBefore(presetsButton, deckModeButton);
  const label = deckMode ? "Show controls" : "Enter Deck mode";
  deckModeButton.setAttribute("aria-label", label);
  deckModeButton.title = label;
  deckModeButton.setAttribute("aria-pressed", String(deckMode));
  deckEnterIcon.toggleAttribute("hidden", deckMode);
  deckExitIcon.toggleAttribute("hidden", !deckMode);
  deckModeButton.hidden = configuring;
  updatePresetVisibility();
  updateGroupPlacement();
  updateMediaVisibility();
}

function updateGroupPlacement() {
  const inline = deckMode && !appsSection.hidden && !configuring && !simpleUi &&
    document.fullscreenElement && window.matchMedia("(orientation: landscape)").matches;
  if (inline) {
    if (groupTabs.parentElement !== workspaceControls)
      workspaceControls.insertBefore(groupTabs, presetsButton);
  } else if (groupTabs.parentElement !== groupRow) {
    groupRow.append(groupTabs);
  }
}

function setDeckMode(enabled) {
  deckMode = enabled;
  updateDeckMode();
  try {
    localStorage.setItem("appdeck-deck-mode", String(deckMode));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Deck mode preference could not be saved.";
    preferenceError.hidden = false;
  }
}

function setConnected(value) {
  pairing.hidden = value;
  appsSection.hidden = !value;
  configureButton.hidden = !value;
  updateDeckMode();
  if (value) applyCardSize();
  else {
    resetDesktopAppearance();
    window.clearInterval(workspaceTimer);
    workspaceTimer = 0;
    workspaceGeneration++;
    workspaceButtons.replaceChildren();
    scratchpadButton.disabled = true;
    scratchpadButton.setAttribute("aria-pressed", "false");
    workspaceError.textContent = "";
    activeWorkspace = null;
    lastContactAt = null;
    connectionStartedAt = null;
    connectionFailed = false;
    if (connectionDialog.open) connectionDialog.close();
  }
  startConnectionUpdates();
}

function updateConnectionStatus() {
  const age = lastContactAt === null ? null : Math.max(0, Date.now() - lastContactAt);
  const silence = Date.now() - (lastContactAt ?? connectionStartedAt ?? Date.now());
  const state = navigator.onLine === false || silence >= 30000
    ? "disconnected"
    : lastContactAt === null || connectionFailed || age >= 15000 ? "reconnecting" : "connected";
  const label = state === "connected" ? "Connected" : state === "disconnected"
    ? "Disconnected" : lastContactAt === null && !connectionFailed ? "Connecting…" : "Reconnecting…";
  let heard = "Last heard from PC: not yet.";
  if (age !== null) {
    const seconds = Math.floor(age / 1000);
    const [count, unit] = seconds < 60 ? [seconds, "second"]
      : seconds < 3600 ? [Math.floor(seconds / 60), "minute"]
      : seconds < 86400 ? [Math.floor(seconds / 3600), "hour"]
      : [Math.floor(seconds / 86400), "day"];
    heard = seconds === 0 ? "Last heard from PC: just now."
      : `Last heard from PC: ${count} ${unit}${count === 1 ? "" : "s"} ago.`;
  }
  connectionButton.dataset.state = state;
  connectionButton.setAttribute("aria-label", `${label}. ${heard}`);
  connectionButton.title = `${label}. ${heard}`;
  connectionLabel.hidden = state === "connected";
  if (connectionLabel.textContent !== label) connectionLabel.textContent = label;
  if (connectionState.textContent !== label) connectionState.textContent = label;
  if (connectionLastHeard.textContent !== heard) connectionLastHeard.textContent = heard;
}

function startConnectionUpdates() {
  window.clearInterval(connectionTimer);
  connectionTimer = 0;
  connectionButton.hidden = !showConnection;
  if (!showConnection && connectionDialog.open) connectionDialog.close();
  if (token && !appsSection.hidden && connectionStartedAt === null) connectionStartedAt = Date.now();
  updateConnectionStatus();
  if (showConnection && token && !appsSection.hidden && !document.hidden)
    connectionTimer = window.setInterval(updateConnectionStatus, 1000);
}

connectionButton.addEventListener("click", () => {
  if (!showConnection || appsSection.hidden) return;
  updateConnectionStatus();
  connectionDialog.showModal();
});
connectionClose.addEventListener("click", () => connectionDialog.close());
window.addEventListener("offline", () => {
  if (token && !appsSection.hidden) connectionInterrupted = true;
  updateConnectionStatus();
});
window.addEventListener("online", () => {
  if (!token || appsSection.hidden) return;
  connectionFailed = true;
  updateConnectionStatus();
  sendHeartbeat();
});

function showPairingCodeFromUrl() {
  const fragment = window.location.hash.slice(1);
  if (!fragment) return;
  pairingSecret = fragment;
  window.history.replaceState(null, "", window.location.pathname);
  connect();
}

class RequestError extends Error {
  constructor(message, status, code, credential) {
    super(message);
    this.status = status;
    this.code = code;
    this.credential = credential;
  }
}

async function request(path, options = {}) {
  const requestToken = token;
  const requestId = ++connectionRequestId;
  const failed = () => {
    if (requestToken && requestToken === token && requestId > lastContactRequestId) {
      connectionFailed = true;
      updateConnectionStatus();
    }
  };
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        Authorization: `Bearer ${requestToken}`,
        ...(options.headers || {})
      },
      cache: "no-store"
    });
  } catch (error) {
    failed();
    throw error;
  }
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    failed();
    throw new Error("The PC returned an unreadable response.");
  }
  if ([502, 503, 504].includes(response.status)) failed();
  else if (requestToken && requestToken === token) {
    lastContactAt = Date.now();
    lastContactRequestId = Math.max(lastContactRequestId, requestId);
    connectionFailed = false;
    updateConnectionStatus();
  }
  if (!response.ok)
    throw new RequestError(payload.error || "Request failed.", response.status, payload.code, requestToken);
  return payload;
}

function updateMediaVisibility() {
  const enabled = document.fullscreenElement ? showMedia : showMediaWindowed;
  const visible = Boolean(enabled && token && !appsSection.hidden && !document.hidden);
  mediaControls.hidden = !visible;
  document.body.classList.toggle("media-visible", visible);
  window.clearInterval(mediaTimer);
  mediaTimer = 0;
  mediaGeneration++;
  if (visible) {
    refreshMedia();
    mediaTimer = window.setInterval(refreshMedia, 3000);
  }
}

function mediaMessage(message, error = false) {
  if (mediaInfo.textContent !== message) mediaInfo.textContent = message;
  mediaInfo.title = message;
  mediaInfo.classList.toggle("media-message", error);
}

async function refreshMedia() {
  if (mediaControls.hidden || mediaLoading || mediaBusy) return;
  mediaLoading = true;
  const generation = mediaGeneration;
  try {
    const data = await request("/api/media");
    if (generation !== mediaGeneration || mediaControls.hidden) return;
    if (!["hasPlayer", "playing", "canGoNext", "canGoPrevious", "canTogglePlaying"]
      .every((key) => typeof data[key] === "boolean") ||
      !["identity", "title", "artist"].every((key) => typeof data[key] === "string" && data[key].length <= 160)) {
      throw new Error("The PC returned invalid media status.");
    }
    const text = data.hasPlayer
      ? [data.title || data.identity || "Media player", data.artist].filter(Boolean).join(" — ")
      : "No media player";
    mediaMessage(text);
    mediaPrevious.disabled = !data.hasPlayer || !data.canGoPrevious;
    mediaNext.disabled = !data.hasPlayer || !data.canGoNext;
    mediaPlayPause.disabled = !data.hasPlayer;
    const label = data.playing ? "Pause" : "Play";
    mediaPlayPause.setAttribute("aria-label", label);
    mediaPlayPause.title = label;
    mediaPlayIcon.toggleAttribute("hidden", data.playing);
    mediaPauseIcon.toggleAttribute("hidden", !data.playing);
  } catch (error) {
    if (generation !== mediaGeneration || mediaControls.hidden) return;
    mediaPrevious.disabled = true;
    mediaPlayPause.disabled = true;
    mediaNext.disabled = true;
    mediaMessage(`Media unavailable: ${error.message}`, true);
  } finally {
    mediaLoading = false;
    if (generation !== mediaGeneration && !mediaBusy && !mediaControls.hidden) refreshMedia();
  }
}

async function runMediaAction(action) {
  if (mediaBusy || mediaControls.hidden) return;
  mediaBusy = true;
  const generation = ++mediaGeneration;
  try {
    await request(`/api/media/${action}`, { method: "POST" });
  } catch (error) {
    if (generation === mediaGeneration && !mediaControls.hidden)
      mediaMessage(`Media action failed: ${error.message}`, true);
    mediaBusy = false;
    if (generation !== mediaGeneration && !mediaControls.hidden) refreshMedia();
    return;
  }
  mediaBusy = false;
  refreshMedia();
}

for (const [button, action] of [
  [mediaPrevious, "previous"], [mediaPlayPause, "play-pause"], [mediaNext, "next"],
  [mediaVolumeDown, "volume-down"], [mediaVolumeUp, "volume-up"]
]) {
  button.addEventListener("click", () => runMediaAction(action));
}

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  parent.append(element);
  return element;
}

function renderApps(apps) {
  latestApps = apps;
  groupTabs.hidden = configuring || simpleUi;
  for (const button of groupTabs.children) {
    const active = button.dataset.group === activeGroup;
    button.classList.toggle("quiet", !active);
    button.setAttribute("aria-pressed", String(active));
  }
  appsContainer.replaceChildren();
  appsContainer.className = configuring ? "apps" : "apps deck";
  const query = configuring ? (appSearch.value || "").trim().toLocaleLowerCase() : "";
  const matches = query
    ? apps.filter((app) => app.name.toLocaleLowerCase().includes(query))
    : apps;
  const selectedApps = matches.filter((app) => app.selected);
  const visibleApps = configuring
    ? selectedApps.concat(matches.filter((app) => !app.selected))
    : selectedApps.filter((app) => simpleUi || activeGroup === "all" || (app.group || "") === activeGroup);
  if (visibleApps.length === 0) {
    addText(
      appsContainer,
      "p",
      "empty",
      configuring
        ? query && apps.length > 0 ? "No apps match your search." : "No launchable desktop apps were found."
        : selectedApps.length === 0
          ? "Choose apps in Configure to add them here."
          : "No apps in this group. Assign apps in Configure."
    );
    return;
  }

  for (const app of visibleApps) {
    const card = document.createElement(configuring ? "article" : "button");
    card.className = configuring ? "app-card" : `deck-card ${app.state === "running" ? "running" : "ready"}`;
    card.dataset.appId = app.id;

    if (!configuring) {
      card.type = "button";
      card.setAttribute("aria-label", `${app.state === "running" ? "Stop" : "Launch"} ${app.name}`);
      card.setAttribute("aria-describedby", "order-hint");
      const artwork = document.createElement("span");
      artwork.className = "deck-artwork";
      const fallback = addText(artwork, "span", "deck-fallback", app.name.trim().charAt(0).toUpperCase() || "?");
      if (app.icon) {
        const image = document.createElement("img");
        image.className = "deck-icon";
        image.alt = "";
        image.addEventListener("load", () => { fallback.hidden = true; });
        image.addEventListener("error", () => { image.hidden = true; });
        image.src = app.icon;
        artwork.append(image);
      }
      card.append(artwork);
    }

    const details = document.createElement(configuring ? "div" : "span");
    details.className = "app-details";
    addText(details, configuring ? "h3" : "span", configuring ? "" : "deck-name", app.name);
    if (configuring || app.state === "running")
      addText(details, configuring ? "p" : "span", "app-state", app.state === "running" ? "Running" : "Ready");
    card.append(details);

    if (configuring) {
      if (app.selected && !simpleUi) {
        const groupLabel = addText(details, "label", "app-group-label", "Group");
        const groupSelect = document.createElement("select");
        groupSelect.className = "app-group-select";
        groupSelect.setAttribute("aria-label", `Group for ${app.name}`);
        for (const [id, label] of appGroups.slice(1)) {
          const option = addText(groupSelect, "option", "", label);
          option.value = id;
        }
        groupSelect.value = app.group || "";
        groupSelect.disabled = appRevision === null || savingGroup;
        groupSelect.addEventListener("change", () => updateAppGroup(app.id, groupSelect, app.group || ""));
        groupLabel.append(groupSelect);
      }
      const favorite = document.createElement("button");
      favorite.type = "button";
      favorite.className = app.selected ? "selected" : "quiet";
      favorite.textContent = app.selected ? "Added" : "Add";
      favorite.setAttribute("aria-pressed", String(app.selected));
      favorite.addEventListener("click", () => updateFavorite(app.id, !app.selected));
      card.append(favorite);
    } else {
      addReorderHandlers(card);
      card.addEventListener("click", async (event) => {
        if (card.suppressClick || savingOrder) {
          if (event) event.preventDefault();
          card.suppressClick = false;
          return;
        }
        if (app.state === "running" && confirmStop &&
            !window.confirm(`Stop ${app.name}? Unsaved work may be lost.`)) return;
        card.disabled = true;
        await appAction(app.id, app.state === "running" ? "stop" : "launch");
        card.disabled = false;
      });
    }
    appsContainer.append(card);
  }
}

function addReorderHandlers(card) {
  function reducedMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  }

  function moveCard(x, y) {
    const target = document.elementFromPoint(x, y)?.closest(".deck-card");
    if (!target || target === card || target.parentElement !== appsContainer) return;
    const cards = Array.from(appsContainer.children);
    const positions = cards.map((item) => item.getBoundingClientRect());
    for (const item of cards) item.reorderAnimation?.cancel();
    const after = cards.indexOf(card) < cards.indexOf(target);
    appsContainer.insertBefore(card, after ? target.nextSibling : target);
    if (reducedMotion()) return;
    cards.forEach((item, index) => {
      if (item === card || typeof item.animate !== "function") return;
      const current = item.getBoundingClientRect();
      const dx = positions[index].left - current.left;
      const dy = positions[index].top - current.top;
      if (dx || dy) {
        item.reorderAnimation = item.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
          { duration: 180, easing: "ease-out" }
        );
      }
    });
  }

  function movePreview(state, x, y) {
    if (!state.preview) return;
    state.preview.style.left = `${x - state.offsetX}px`;
    state.preview.style.top = `${y - state.offsetY}px`;
  }

  function autoScroll(state, x, y) {
    state.pointerX = x;
    state.pointerY = y;
    const edge = 48;
    state.scrollSpeed = y < edge ? -12 : y > window.innerHeight - edge ? 12 : 0;
    if (!state.scrollSpeed || state.scrollFrame) return;
    function tick() {
      state.scrollFrame = 0;
      if (dragState !== state || !state.scrollSpeed) return;
      window.scrollBy(0, state.scrollSpeed);
      moveCard(state.pointerX, state.pointerY);
      state.scrollFrame = window.requestAnimationFrame(tick);
    }
    state.scrollFrame = window.requestAnimationFrame(tick);
  }

  function begin(x, y, kind, id) {
    if (dragState || savingOrder || savingGroup || appRevision === null) return;
    const state = { card, x, y, kind, id, active: false, initial: Array.from(appsContainer.children, (item) => item.dataset.appId) };
    dragState = state;
    state.timer = window.setTimeout(() => {
      if (dragState !== state) return;
      state.active = true;
      const bounds = card.getBoundingClientRect();
      state.offsetX = state.x - bounds.left;
      state.offsetY = state.y - bounds.top;
      state.preview = card.cloneNode(true);
      state.preview.classList.add("drag-preview");
      state.preview.setAttribute("aria-hidden", "true");
      state.preview.tabIndex = -1;
      state.preview.style.width = `${bounds.width}px`;
      state.preview.style.height = `${bounds.height}px`;
      movePreview(state, state.x, state.y);
      document.body.append(state.preview);
      card.classList.add("dragging");
      orderStatus.textContent = "Move the card, then release to save its position.";
    }, 500);
  }

  function move(x, y, event) {
    const state = dragState;
    if (!state || state.card !== card) return;
    if (!state.active) {
      if (Math.hypot(x - state.x, y - state.y) > 10) {
        window.clearTimeout(state.timer);
        dragState = null;
      }
      return;
    }
    if (event.cancelable) event.preventDefault();
    movePreview(state, x, y);
    moveCard(x, y);
    autoScroll(state, x, y);
  }

  function finish(event, cancelled = false) {
    const state = dragState;
    if (!state || state.card !== card) return;
    window.clearTimeout(state.timer);
    if (state.scrollFrame) window.cancelAnimationFrame(state.scrollFrame);
    dragState = null;
    if (!state.active) return;
    if (event.cancelable) event.preventDefault();
    state.preview.remove();
    card.classList.remove("dragging");
    card.suppressClick = true;
    window.setTimeout(() => { card.suppressClick = false; }, 500);
    const order = Array.from(appsContainer.children, (item) => item.dataset.appId);
    if (cancelled) {
      orderStatus.textContent = "Move cancelled.";
      renderApps(latestApps);
    } else if (order.some((id, index) => id !== state.initial[index])) {
      saveOrder(order);
    } else {
      orderStatus.textContent = "Card order unchanged.";
    }
  }

  card.addEventListener("contextmenu", (event) => event.preventDefault());
  card.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) {
      if (dragState?.card === card) finish(event, true);
      return;
    }
    const touch = event.touches[0];
    begin(touch.clientX, touch.clientY, "touch", touch.identifier);
  }, { passive: false });
  card.addEventListener("touchmove", (event) => {
    if (dragState?.kind !== "touch" || dragState.card !== card) return;
    if (event.touches.length !== 1) {
      finish(event, true);
      return;
    }
    const touch = Array.from(event.touches).find((item) => item.identifier === dragState.id);
    if (touch) move(touch.clientX, touch.clientY, event);
  }, { passive: false });
  card.addEventListener("touchend", (event) => {
    if (dragState?.kind === "touch" && Array.from(event.changedTouches).some((item) => item.identifier === dragState.id))
      finish(event);
  }, { passive: false });
  card.addEventListener("touchcancel", (event) => finish(event, true));

  card.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    card.setPointerCapture(event.pointerId);
    begin(event.clientX, event.clientY, "mouse", event.pointerId);
  });
  card.addEventListener("pointermove", (event) => {
    if (dragState?.kind === "mouse" && event.pointerId === dragState.id)
      move(event.clientX, event.clientY, event);
  });
  card.addEventListener("pointerup", (event) => {
    if (dragState?.kind === "mouse" && event.pointerId === dragState.id) finish(event);
  });
  card.addEventListener("pointercancel", (event) => finish(event, true));
  card.addEventListener("keydown", (event) => {
    if (!event.altKey || !["ArrowLeft", "ArrowRight"].includes(event.key) || savingOrder || savingGroup || appRevision === null) return;
    const cards = Array.from(appsContainer.children);
    const index = cards.indexOf(card);
    const next = index + (event.key === "ArrowLeft" ? -1 : 1);
    if (next < 0 || next >= cards.length) return;
    event.preventDefault();
    const order = cards.map((item) => item.dataset.appId);
    [order[index], order[next]] = [order[next], order[index]];
    saveOrder(order, card.dataset.appId);
  });
}

async function saveOrder(order, focusId) {
  savingOrder = true;
  appsLoadGeneration++;
  const visible = new Set(order);
  const replacements = order[Symbol.iterator]();
  const fullOrder = latestApps.filter((app) => app.selected).map((app) =>
    visible.has(app.id) ? replacements.next().value : app.id
  );
  orderStatus.textContent = "Saving card order…";
  let errorMessage = "";
  try {
    await request("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: fullOrder, revision: appRevision })
    });
  } catch (error) {
    errorMessage = error.message;
  } finally {
    savingOrder = false;
  }
  await loadApps();
  if (errorMessage) {
    appError.textContent = errorMessage;
    orderStatus.textContent = "Card order was not saved.";
  } else {
    orderStatus.textContent = "Card order saved.";
  }
  const card = Array.from(appsContainer.children).find((item) => item.dataset.appId === focusId);
  if (card) card.focus({ preventScroll: true });
}

async function loadApps() {
  if (dragState || savingOrder || savingGroup || presetBusy) return;
  const generation = ++appsLoadGeneration;
  appError.textContent = "";
  try {
    const data = await request("/api/apps");
    if (generation !== appsLoadGeneration || dragState || savingOrder || savingGroup || presetBusy) return;
    const presets = data.presets === undefined ? [] : data.presets;
    if (!Array.isArray(presets) || presets.length > 20 || !presets.every((item) =>
      item && typeof item.id === "string" && /^[a-f0-9]{16}$/.test(item.id) && typeof item.name === "string" &&
      item.name.length > 0 && item.name.length <= 64 && Array.isArray(item.apps) &&
      item.apps.length > 0 && item.apps.length <= 32 &&
      item.apps.every((id) => typeof id === "string" && /^[A-Za-z0-9._-]{1,200}$/.test(id)))) {
      throw new Error("The PC returned invalid launch presets.");
    }
    latestPresets = presets;
    appRevision = Number.isInteger(data.revision) ? data.revision : null;
    renderApps(data.apps);
    renderPresets();
    appError.textContent = data.iconError || "";
  } catch (error) {
    if (generation !== appsLoadGeneration) return;
    appError.textContent = error.message;
    if (!clearRejectedPairing(error)) {
      connectionInterrupted = true;
    }
  }
}

async function sendHeartbeat() {
  if (!token) return;
  try {
    const data = await request("/api/ping", { method: "POST" });
    if (connectionInterrupted || (Number.isInteger(data.revision) && data.revision !== appRevision)) {
      connectionInterrupted = false;
      await loadApps();
    }
    refreshDesktopAppearance();
  } catch (error) {
    appError.textContent = error.message;
    if (!clearRejectedPairing(error)) {
      connectionInterrupted = true;
    }
  }
}

function clearRejectedPairing(error) {
  if (!(error instanceof RequestError) || error.status !== 401 ||
      error.code !== "invalid_device_credential" || !token || error.credential !== token) return false;
  token = "";
  clearSavedPairing();
  window.clearInterval(heartbeatTimer);
  heartbeatTimer = 0;
  pairingError.textContent = error.message;
  setConnected(false);
  return true;
}

function clearSavedPairing() {
  try {
    sessionStorage.removeItem("appdeck-token");
    localStorage.removeItem("appdeck-token");
  } catch (error) {
    preferenceError.textContent = "Saved pairing could not be cleared. Clear this site's browser data before pairing again.";
    preferenceError.hidden = false;
  }
}

function startHeartbeat() {
  window.clearInterval(heartbeatTimer);
  sendHeartbeat();
  heartbeatTimer = window.setInterval(sendHeartbeat, 10000);
  startWorkspaceUpdates();
}

function startWorkspaceUpdates() {
  window.clearInterval(workspaceTimer);
  workspaceTimer = 0;
  if (!token || appsSection.hidden || document.hidden) return;
  loadWorkspaces();
  workspaceTimer = window.setInterval(loadWorkspaces, 2000);
}

async function loadWorkspaces() {
  if (!token || appsSection.hidden || document.hidden || workspaceLoading || workspaceSwitching) return;
  workspaceLoading = true;
  const generation = workspaceGeneration;
  try {
    const data = await request("/api/workspaces");
    if (generation !== workspaceGeneration || !token || appsSection.hidden || document.hidden) return;
    if (!Array.isArray(data.workspaces) || data.workspaces.length > 256 ||
        typeof data.scratchpadActive !== "boolean" ||
        !Number.isInteger(data.active) || !data.workspaces.every((item) =>
          Number.isInteger(item.id) && item.id > 0 && item.id <= 1000000 &&
          Number.isInteger(item.label) && item.label === item.id % 10)) {
      throw new Error("The PC returned invalid workspace data.");
    }
    const ids = data.workspaces.map((item) => String(item.id));
    const existing = Array.from(workspaceButtons.children);
    if (ids.length !== existing.length || ids.some((id, index) => existing[index].dataset.workspaceId !== id)) {
      workspaceButtons.replaceChildren();
      for (const item of data.workspaces) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.workspaceId = String(item.id);
        button.textContent = String(item.label);
        button.setAttribute("aria-label", `Workspace ${item.label}`);
        button.addEventListener("click", () => focusWorkspace(item.id));
        workspaceButtons.append(button);
      }
    }
    activeWorkspace = data.active;
    scratchpadButton.setAttribute("aria-pressed", String(data.scratchpadActive));
    scratchpadButton.disabled = false;
    for (const button of workspaceButtons.children) {
      const active = Number(button.dataset.workspaceId) === activeWorkspace;
      button.classList.toggle("workspace-inactive", !active);
      button.setAttribute("aria-pressed", String(active));
    }
    workspaceError.textContent = "";
  } catch (error) {
    if (generation !== workspaceGeneration || !token || appsSection.hidden) return;
    workspaceButtons.replaceChildren();
    scratchpadButton.disabled = true;
    scratchpadButton.setAttribute("aria-pressed", "false");
    activeWorkspace = null;
    workspaceError.textContent = `Workspaces unavailable: ${error.message}`;
  } finally {
    workspaceLoading = false;
    if (generation !== workspaceGeneration && !workspaceSwitching) loadWorkspaces();
  }
}

async function focusWorkspace(id) {
  if (workspaceSwitching || id === activeWorkspace) return;
  workspaceSwitching = true;
  workspaceGeneration++;
  workspaceError.textContent = "";
  try {
    await request(`/api/workspaces/${id}/focus`, { method: "POST" });
  } catch (error) {
    workspaceError.textContent = `Could not switch workspace: ${error.message}`;
    workspaceSwitching = false;
    return;
  }
  workspaceSwitching = false;
  loadWorkspaces();
}

scratchpadButton.addEventListener("click", async () => {
  if (workspaceSwitching || scratchpadButton.disabled) return;
  workspaceSwitching = true;
  workspaceGeneration++;
  scratchpadButton.disabled = true;
  workspaceError.textContent = "";
  try {
    await request("/api/scratchpad/toggle", { method: "POST" });
  } catch (error) {
    workspaceError.textContent = `Could not toggle scratchpad: ${error.message}`;
    scratchpadButton.disabled = false;
    workspaceSwitching = false;
    return;
  }
  workspaceSwitching = false;
  loadWorkspaces();
});

async function connect() {
  pairingError.textContent = "";
  try {
    if (!token) {
      const code = (pairingCode.value || "").trim();
      if (!pairingSecret && !/^[0-9]{4}-?[0-9]{4}$/.test(code))
        throw new Error("Enter the eight-digit pairing code from the PC.");
      const result = await request("/api/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(pairingSecret ? { secret: pairingSecret } : { code }), name: (deviceName.value || "").trim() || "Phone" })
      });
      token = result.token;
      pairingSecret = "";
    }
    sessionStorage.setItem("appdeck-token", token);
    try {
      localStorage.setItem("appdeck-token", token);
    } catch (error) {
      preferenceError.textContent = "Pairing could not be saved for future visits. Keep this session open or pair again next time.";
      preferenceError.hidden = false;
    }
    pairingCode.value = "";
    setConnected(true);
    await loadApps();
    if (token) startHeartbeat();
  } catch (error) {
    if (!clearRejectedPairing(error)) {
      if (token) {
        appError.textContent = error.message;
        connectionInterrupted = true;
        setConnected(true);
        startHeartbeat();
      } else {
        pairingError.textContent = error.message;
        setConnected(false);
      }
    }
  }
}

async function updateFavorite(id, enabled) {
  try {
    await request(`/api/apps/${encodeURIComponent(id)}/favorite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled })
    });
    await loadApps();
  } catch (error) {
    appError.textContent = error.message;
  }
}

async function updateAppGroup(id, select, previousGroup) {
  if (savingGroup || savingOrder || appRevision === null) {
    select.value = previousGroup;
    appError.textContent = "Wait for the current app change to finish, then try again.";
    return;
  }
  savingGroup = true;
  appsLoadGeneration++;
  select.disabled = true;
  let errorMessage = "";
  try {
    await request(`/api/apps/${encodeURIComponent(id)}/group`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ group: select.value, revision: appRevision })
    });
  } catch (error) {
    errorMessage = error.message;
    select.value = previousGroup;
  } finally {
    savingGroup = false;
    select.disabled = false;
  }
  const restoreFocus = document.activeElement === select;
  await loadApps();
  if (errorMessage) appError.textContent = `Group was not saved: ${errorMessage}`;
  if (restoreFocus && configuring) {
    const card = Array.from(appsContainer.children).find((item) => item.dataset.appId === id);
    card?.querySelector(".app-group-select")?.focus({ preventScroll: true });
  }
}

function updatePresetVisibility() {
  presetsButton.hidden = simpleUi || configuring || appsSection.hidden;
  presetSettings.hidden = simpleUi || !configuring || appsSection.hidden;
  if (presetsButton.hidden && presetDialog.open) presetDialog.close();
}

function renderPresets() {
  presetLaunchList.replaceChildren();
  presetConfigList.replaceChildren();
  if (latestPresets.length === 0) {
    addText(presetLaunchList, "p", "", "No presets yet. Create one in Configure.");
    addText(presetConfigList, "p", "", "No presets yet.");
  }
  for (const preset of latestPresets) {
    const summary = `${preset.name} (${preset.apps.length} ${preset.apps.length === 1 ? "app" : "apps"})`;
    const launch = addText(presetLaunchList, "button", "quiet", summary);
    launch.type = "button";
    launch.disabled = presetBusy;
    launch.addEventListener("click", () => launchPreset(preset));
    const row = document.createElement("div");
    row.className = "preset-config-item";
    addText(row, "span", "", summary);
    const actions = document.createElement("div");
    actions.className = "preset-actions";
    const edit = addText(actions, "button", "quiet", "Edit");
    edit.type = "button";
    edit.disabled = presetBusy;
    edit.setAttribute("aria-label", `Edit ${preset.name}`);
    edit.addEventListener("click", () => openPresetEditor(preset));
    const remove = addText(actions, "button", "quiet", "Delete");
    remove.type = "button";
    remove.disabled = presetBusy;
    remove.setAttribute("aria-label", `Delete ${preset.name}`);
    remove.addEventListener("click", () => deletePreset(preset));
    row.append(actions);
    presetConfigList.append(row);
  }
  presetNew.disabled = presetBusy || appRevision === null || latestPresets.length >= 20;
  presetSave.disabled = presetBusy;
  presetCancel.disabled = presetBusy;
  presetName.disabled = presetBusy;
  for (const label of presetApps.children) label.children[0].disabled = presetBusy;
}

function presetEditorMessage(message, error = false) {
  presetError.textContent = message;
  presetError.classList.toggle("error", error);
}

function openPresetEditor(preset = null) {
  if (presetBusy || simpleUi || appRevision === null) return;
  if (presetDraft && !window.confirm("Discard your unsaved preset changes?")) return;
  presetDraft = { id: preset?.id || null, apps: new Set(preset?.apps || []), revision: appRevision };
  presetName.value = preset?.name || "";
  presetApps.replaceChildren();
  const choices = latestApps.filter((app) => app.selected || presetDraft.apps.has(app.id));
  const known = new Set(choices.map((app) => app.id));
  for (const id of presetDraft.apps) {
    if (!known.has(id)) choices.push({ id, name: id, selected: false });
  }
  for (const app of choices) {
    const label = document.createElement("label");
    label.className = "setting-toggle";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = app.id;
    checkbox.checked = presetDraft.apps.has(app.id);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) presetDraft.apps.add(app.id);
      else presetDraft.apps.delete(app.id);
    });
    label.append(checkbox);
    addText(label, "span", "", `${app.name}${app.selected ? "" : " (not added or installed; remove from preset)"}`);
    presetApps.append(label);
  }
  presetEditorHint.hidden = latestApps.some((app) => app.selected);
  presetForm.hidden = false;
  presetEditorMessage("");
  presetName.focus();
}

function closePresetEditor() {
  presetDraft = null;
  presetForm.hidden = true;
}

async function savePreset(event) {
  event.preventDefault();
  if (presetBusy || !presetDraft) return;
  const name = presetName.value.trim();
  if (!name || name.length > 64 || presetDraft.apps.size < 1 || presetDraft.apps.size > 32) {
    presetEditorMessage("Use a name of up to 64 characters and choose 1 to 32 apps.", true);
    return;
  }
  presetBusy = true;
  appsLoadGeneration++;
  renderPresets();
  presetEditorMessage("Saving preset...");
  try {
    await request(presetDraft.id ? `/api/presets/${presetDraft.id}` : "/api/presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, apps: Array.from(presetDraft.apps), revision: presetDraft.revision })
    });
    closePresetEditor();
    presetEditorMessage("Preset saved.");
  } catch (error) {
    presetEditorMessage(`Preset was not saved: ${error.message}`, true);
  } finally {
    presetBusy = false;
  }
  await loadApps();
  renderPresets();
}

async function deletePreset(preset) {
  if (presetBusy || !window.confirm(`Delete preset "${preset.name}"? This will not stop any apps.`)) return;
  presetBusy = true;
  appsLoadGeneration++;
  renderPresets();
  try {
    await request(`/api/presets/${preset.id}/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision: appRevision })
    });
    if (presetDraft?.id === preset.id) closePresetEditor();
    presetEditorMessage("Preset deleted.");
  } catch (error) {
    presetEditorMessage(`Preset was not deleted: ${error.message}`, true);
  } finally {
    presetBusy = false;
  }
  await loadApps();
  renderPresets();
}

async function launchPreset(preset) {
  if (presetBusy || simpleUi || appsSection.hidden) return;
  presetBusy = true;
  appsLoadGeneration++;
  renderPresets();
  presetStatus.classList.remove("error");
  presetStatus.textContent = `Launching ${preset.name}...`;
  try {
    const result = await request(`/api/presets/${preset.id}/launch`, { method: "POST" });
    if (!["started", "running", "errors"].every((key) => Array.isArray(result[key]))) {
      throw new Error("The PC returned an invalid preset launch result.");
    }
    const summary = `${result.started.length} started, ${result.running.length} already running.`;
    if (result.errors.length) {
      const failures = result.errors.map((item) =>
        `${latestApps.find((app) => app.id === item.id)?.name || item.id}: ${item.error}`).join("; ");
      presetStatus.classList.add("error");
      presetStatus.textContent = `${summary} Could not start: ${failures}`;
    } else {
      presetStatus.textContent = summary;
    }
  } catch (error) {
    presetStatus.classList.add("error");
    presetStatus.textContent = `Preset launch failed: ${error.message}`;
  } finally {
    presetBusy = false;
  }
  await loadApps();
  renderPresets();
}

presetsButton.addEventListener("click", () => {
  if (simpleUi || configuring || appsSection.hidden) return;
  renderPresets();
  if (!presetBusy) presetStatus.textContent = "";
  presetDialog.showModal();
});
presetClose.addEventListener("click", () => presetDialog.close());
presetNew.addEventListener("click", () => openPresetEditor());
presetCancel.addEventListener("click", () => {
  if (!presetBusy) closePresetEditor();
});
presetForm.addEventListener("submit", savePreset);

for (const [id, label] of appGroups) {
  const button = addText(groupTabs, "button", "quiet", label);
  button.type = "button";
  button.dataset.group = id;
  button.addEventListener("click", () => {
    if (dragState || savingOrder || savingGroup || activeGroup === id) return;
    activeGroup = id;
    renderApps(latestApps);
    try {
      localStorage.setItem("appdeck-active-group", activeGroup);
      preferenceError.hidden = true;
    } catch (error) {
      preferenceError.textContent = "App group preference could not be saved.";
      preferenceError.hidden = false;
    }
  });
}

async function appAction(id, action) {
  appError.textContent = "";
  try {
    await request(`/api/apps/${encodeURIComponent(id)}/${action}`, { method: "POST" });
    await loadApps();
  } catch (error) {
    appError.textContent = error.message;
  }
}

pairingForm.addEventListener("submit", (event) => {
  event.preventDefault();
  token = "";
  connect();
});

configureButton.addEventListener("click", () => {
  configuring = !configuring;
  settings.hidden = !configuring;
  appListTitle.hidden = !configuring;
  appSearchGroup.hidden = !configuring;
  if (!configuring) appSearch.value = "";
  updateDeckMode();
  const label = configuring ? "Done configuring apps" : "Configure apps";
  configureButton.setAttribute("aria-label", label);
  configureButton.title = label;
  configureIcon.hidden = configuring;
  configureDoneIcon.hidden = !configuring;
  appsTitle.textContent = configuring ? "Configuration" : "Your apps";
  appsSubtitle.textContent = configuring
    ? "Added apps appear first. Choose apps for your launch deck."
    : "Tap to launch or stop. Hold and drag to reorder.";
  loadApps();
});

deckModeButton.addEventListener("click", async () => {
  const entering = !deckMode;
  appError.textContent = "";
  setDeckMode(entering);
  deckModeButton.disabled = true;
  try {
    if (entering && !document.fullscreenElement) {
      if (!document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== "function")
        throw new Error("Fullscreen unavailable");
      await document.documentElement.requestFullscreen();
      deckFullscreenActive = Boolean(document.fullscreenElement);
    } else if (entering) {
      deckFullscreenActive = true;
    } else if (!entering && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch (error) {
    appError.textContent = entering
      ? "Fullscreen is unavailable; Deck mode is still active."
      : "The browser could not exit fullscreen.";
  } finally {
    deckModeButton.disabled = false;
  }
});

refreshButton.addEventListener("click", loadApps);
appSearch.addEventListener("input", () => renderApps(latestApps));

function updateInstallButton() {
  const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  installButton.hidden = installed || installCompleted || (!deferredInstallPrompt && typeof navigator.install !== "function");
  installHelp.hidden = installed;
  if (installed) installStatus.textContent = "App Deck is running as an installed app.";
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installCompleted = true;
  installButton.hidden = true;
  installStatus.textContent = "App Deck was installed. Open it from your home screen and pair if prompted.";
});

installButton.addEventListener("click", async () => {
  if (installBusy) return;
  installBusy = true;
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    if (typeof navigator.install === "function") {
      await navigator.install();
      installCompleted = true;
      installStatus.textContent = "App Deck was installed or opened. Pair if prompted.";
    } else if (prompt) {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      installStatus.textContent = choice.outcome === "accepted"
        ? "Installation accepted. Open App Deck from your home screen and pair if prompted."
        : "Installation canceled.";
    }
  } catch (error) {
    installStatus.textContent = error.name === "AbortError"
      ? "Installation was canceled or could not complete."
      : "Installation could not start. Use your browser's installation menu.";
  } finally {
    installBusy = false;
    updateInstallButton();
  }
});

updateInstallButton();

document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement) {
    if (deckMode) deckFullscreenActive = true;
  } else if (deckFullscreenActive) {
    deckFullscreenActive = false;
    if (deckMode) setDeckMode(false);
  }
  updateGroupPlacement();
  updateMediaVisibility();
});

document.addEventListener("visibilitychange", () => {
  startConnectionUpdates();
  startWorkspaceUpdates();
  updateMediaVisibility();
  if (document.hidden) appearanceGeneration++;
  else refreshDesktopAppearance();
});

simpleUiToggle.addEventListener("change", () => {
  simpleUi = simpleUiToggle.checked;
  updatePresetVisibility();
  updateGroupPlacement();
  renderApps(latestApps);
  try {
    localStorage.setItem("appdeck-simple-ui", String(simpleUi));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Simple UI preference could not be saved.";
    preferenceError.hidden = false;
  }
});

cardSizeSelect.addEventListener("change", () => {
  if (!cardSizes.includes(cardSizeSelect.value)) {
    cardSizeSelect.value = cardSize;
    preferenceError.textContent = "Invalid card size.";
    preferenceError.hidden = false;
    return;
  }
  cardSize = cardSizeSelect.value;
  applyCardSize();
  try {
    localStorage.setItem("appdeck-card-size", cardSize);
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Card size preference could not be saved.";
    preferenceError.hidden = false;
  }
});

fullWidthToggle.addEventListener("change", () => {
  fullWidth = fullWidthToggle.checked;
  document.body.classList.toggle("full-width", fullWidth);
  applyCardSize();
  try {
    localStorage.setItem("appdeck-full-width", String(fullWidth));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Full-width preference could not be saved.";
    preferenceError.hidden = false;
  }
});

centerCardsToggle.addEventListener("change", () => {
  centerCards = centerCardsToggle.checked;
  document.body.classList.toggle("center-cards", centerCards);
  applyCardSize();
  try {
    localStorage.setItem("appdeck-center-cards", String(centerCards));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Card centering preference could not be saved.";
    preferenceError.hidden = false;
  }
});

confirmStopToggle.addEventListener("change", () => {
  confirmStop = confirmStopToggle.checked;
  try {
    localStorage.setItem("appdeck-confirm-stop", String(confirmStop));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Stop confirmation preference could not be saved.";
    preferenceError.hidden = false;
  }
});

showConnectionToggle.addEventListener("change", () => {
  showConnection = showConnectionToggle.checked;
  startConnectionUpdates();
  try {
    localStorage.setItem("appdeck-show-connection", String(showConnection));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Connection button preference could not be saved.";
    preferenceError.hidden = false;
  }
});

showMediaToggle.addEventListener("change", () => {
  showMedia = showMediaToggle.checked;
  updateMediaVisibility();
  try {
    localStorage.setItem("appdeck-show-media", String(showMedia));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Media controls preference could not be saved.";
    preferenceError.hidden = false;
  }
});

showMediaWindowedToggle.addEventListener("change", () => {
  showMediaWindowed = showMediaWindowedToggle.checked;
  updateMediaVisibility();
  try {
    localStorage.setItem("appdeck-show-media-windowed", String(showMediaWindowed));
    preferenceError.hidden = true;
  } catch (error) {
    preferenceError.textContent = "Media controls preference could not be saved.";
    preferenceError.hidden = false;
  }
});

window.addEventListener("resize", () => {
  applyCardSize();
  updateGroupPlacement();
});
if ("ResizeObserver" in window) {
  const cardSizeObserver = new ResizeObserver(applyCardSize);
  cardSizeObserver.observe(appsContainer);
}

if (window.location.protocol !== "https:") {
  sessionStorage.removeItem("appdeck-token");
  pairingError.textContent = "A trusted HTTPS connection is required. See the App Deck setup instructions.";
  pairingForm.querySelector("button").disabled = true;
  setConnected(false);
} else if (window.location.hash) {
  sessionStorage.removeItem("appdeck-token");
  setConnected(false);
  showPairingCodeFromUrl();
} else {
  try {
    token = localStorage.getItem("appdeck-token") || sessionStorage.getItem("appdeck-token") || "";
  } catch (error) {
    token = sessionStorage.getItem("appdeck-token") || "";
    preferenceError.textContent = "Saved pairing could not be loaded.";
    preferenceError.hidden = false;
  }
  if (token) {
    setConnected(true);
    loadApps();
    startHeartbeat();
  } else {
    setConnected(false);
  }
}
