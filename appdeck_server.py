#!/usr/bin/env python3
"""Local-network App Deck service for launching selected desktop applications."""

from __future__ import annotations

import configparser
from contextlib import contextmanager
import fcntl
import hashlib
import hmac
import http.server
import ipaddress
import json
import os
import re
import secrets
import selectors
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from appearance import DesktopAppearance


PORT = 8765
PHONE_TIMEOUT_SECONDS = 45
PAIRING_ATTEMPTS = 5
PAIRING_WINDOW_SECONDS = 300
MAX_CONFIG_BYTES = 64 * 1024
MAX_REQUEST_BYTES = 1024
AUTH_FAILURE_LIMIT = 10
AUTH_FAILURE_WINDOW_SECONDS = 60
APP_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,200}$")
FIELD_CODE_PATTERN = re.compile(r"%([A-Za-z%])")
APP_GROUPS = frozenset(("work", "personal", "games", "media"))
PRESET_ID_PATTERN = re.compile(r"^[a-f0-9]{16}$")
MAX_PRESETS = 20
MAX_PRESET_APPS = 32
MAX_MEDIA_COMMANDS = 2
MAX_MEDIA_OUTPUT_BYTES = 64 * 1024
MEDIA_COMMAND_TIMEOUT_SECONDS = 4
MEDIA_COMMAND_SLOTS = threading.BoundedSemaphore(MAX_MEDIA_COMMANDS)


class PresetConflict(RuntimeError):
    pass


class MediaBusy(RuntimeError):
    pass


def config_home() -> Path:
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))


def state_home() -> Path:
    return Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local/state"))


def desktop_dirs() -> list[Path]:
    data_home = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share"))
    data_dirs = os.environ.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":")
    return [data_home / "applications"] + [
        Path(path) / "applications" for path in data_dirs if path
    ]


def parse_exec(exec_string: str, name: str, desktop_path: Path, icon: str = "") -> list[str]:
    """Parse a desktop Exec value without invoking a shell."""
    try:
        words = shlex.split(exec_string, posix=True)
    except ValueError as error:
        raise ValueError("Invalid desktop Exec value") from error

    argv: list[str] = []
    for word in words:
        if word in ("%f", "%F", "%u", "%U"):
            continue
        if word == "%i":
            if icon:
                argv.extend(["--icon", icon])
            continue

        def substitute(match: re.Match[str]) -> str:
            code = match.group(1)
            replacements = {
                "%": "%",
                "c": name,
                "k": str(desktop_path),
            }
            if code not in replacements:
                raise ValueError(f"Unsupported desktop field code %{code}")
            return replacements[code]

        argv.append(FIELD_CODE_PATTERN.sub(substitute, word))

    if not argv or not argv[0]:
        raise ValueError("Desktop entry has no launch command")
    return argv


def _read_desktop_entry(app_id: str, path: Path) -> dict[str, Any] | None:
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        parser.read(path, encoding="utf-8")
        entry = parser["Desktop Entry"]
    except (OSError, KeyError, configparser.Error, UnicodeError):
        return None

    if entry.get("Type", "Application") != "Application":
        return None
    try:
        hidden = entry.getboolean("Hidden", fallback=False)
        no_display = entry.getboolean("NoDisplay", fallback=False)
        terminal = entry.getboolean("Terminal", fallback=False)
    except ValueError:
        return None
    if hidden or no_display or terminal:
        return None

    name = entry.get("Name", "").strip()
    exec_string = entry.get("Exec", "").strip()
    if not name or not exec_string:
        return None

    try:
        argv = parse_exec(exec_string, name, path, entry.get("Icon", ""))
    except ValueError:
        return None

    try_exec = entry.get("TryExec", "").strip()
    if try_exec and shutil.which(try_exec) is None and not Path(try_exec).is_file():
        return None
    executable = argv[0]
    if shutil.which(executable) is None and not Path(executable).is_file():
        return None

    return {"id": app_id, "name": name, "argv": argv, "icon": entry.get("Icon", "")}


def resolve_app_icons(apps: dict[str, dict[str, Any]]) -> tuple[dict[str, str], str]:
    icons = {app_id: app.get("icon", "") for app_id, app in apps.items() if app.get("icon")}
    if not icons:
        return {}, ""
    try:
        result = subprocess.run(
            [sys.executable, str(Path(__file__).parent / "icon_helper.py")],
            input=json.dumps(icons),
            capture_output=True,
            text=True,
            check=True,
            timeout=10,
        )
        resolved = json.loads(result.stdout)
        if not isinstance(resolved, dict):
            raise ValueError("Invalid icon helper response")
        return resolved, ""
    except (OSError, subprocess.SubprocessError, ValueError):
        return {}, "App icons are unavailable; showing placeholders."


def discover_apps() -> dict[str, dict[str, Any]]:
    apps: dict[str, dict[str, Any]] = {}
    for directory in desktop_dirs():
        if not directory.is_dir():
            continue
        for root, dirs, filenames in os.walk(directory, followlinks=False):
            dirs.sort()
            for filename in sorted(filenames):
                if not filename.endswith(".desktop"):
                    continue
                path = Path(root) / filename
                try:
                    relative = path.relative_to(directory)
                except ValueError:
                    continue
                app_id = str(relative).replace(os.sep, "-")
                if not APP_ID_PATTERN.fullmatch(app_id) or app_id in apps:
                    continue
                app = _read_desktop_entry(app_id, path)
                if app:
                    apps[app_id] = app
    return apps


def _read_json(path: Path, fallback: Any) -> Any:
    try:
        if path.stat().st_size > MAX_CONFIG_BYTES:
            return fallback
        with path.open("r", encoding="utf-8") as file:
            return json.load(file)
    except (OSError, ValueError, UnicodeError):
        return fallback


def _atomic_write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    payload = (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    descriptor, temporary_name = tempfile.mkstemp(prefix=".appdeck-", dir=path.parent)
    temporary_path = Path(temporary_name)
    try:
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, "wb") as file:
            file.write(payload)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary_path, path)
    except Exception:
        try:
            os.close(descriptor)
        except OSError:
            pass
        temporary_path.unlink(missing_ok=True)
        raise


def pairing_token(rotate: bool = False) -> str:
    path = state_home() / "appdeck/pairing.json"
    if not rotate:
        try:
            with path.open("r", encoding="utf-8") as file:
                if os.fstat(file.fileno()).st_mode & 0o077:
                    raise RuntimeError("App Deck pairing file must be private.")
                data = json.loads(file.read(1025))
        except FileNotFoundError:
            token = secrets.token_urlsafe(24)
            _atomic_write_json(path, {"version": 2, "token": token})
            return token
        except (OSError, ValueError, UnicodeError) as error:
            raise RuntimeError("Could not read the App Deck pairing file.") from error
        token = data.get("token") if isinstance(data, dict) else None
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{32}", token):
            raise RuntimeError("The App Deck pairing file is invalid.")
        if "version" not in data:
            return pairing_token(rotate=True)
        if data["version"] != 2:
            raise RuntimeError("The App Deck pairing file version is unsupported.")
        return token
    token = secrets.token_urlsafe(24)
    _atomic_write_json(path, {"version": 2, "token": token})
    return token


class DeviceStore:
    def __init__(self) -> None:
        self.path = state_home() / "appdeck/devices.json"

    @contextmanager
    def locked(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with (self.path.parent / "devices.lock").open("a", encoding="utf-8") as lock:
            os.chmod(lock.name, 0o600)
            fcntl.flock(lock, fcntl.LOCK_EX)
            try:
                try:
                    with self.path.open(encoding="utf-8") as file:
                        if os.fstat(file.fileno()).st_mode & 0o077:
                            raise RuntimeError("App Deck device file must be private.")
                        payload = file.read(MAX_CONFIG_BYTES + 1)
                        if len(payload) > MAX_CONFIG_BYTES:
                            raise ValueError("Device file too large")
                        data = json.loads(payload)
                except FileNotFoundError:
                    data = []
                if not isinstance(data, list) or len(data) > 32:
                    raise ValueError("Invalid device list")
                for device in data:
                    if (
                        not isinstance(device, dict)
                        or not re.fullmatch(r"[a-f0-9]{32}", str(device.get("id", "")))
                        or not re.fullmatch(r"[a-f0-9]{64}", str(device.get("hash", "")))
                        or not isinstance(device.get("name"), str)
                        or not 1 <= len(device["name"]) <= 64
                        or type(device.get("lastSeen")) not in (int, float)
                    ):
                        raise ValueError("Invalid device record")
                yield data
            except (OSError, ValueError, UnicodeError) as error:
                raise RuntimeError("Could not read or save paired devices.") from error

    @staticmethod
    def name(value: Any) -> str:
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= 64 or any(ord(c) < 32 for c in value):
            raise RuntimeError("Use a device name between 1 and 64 characters without control characters.")
        return value.strip()

    def pair(self, name: str) -> str:
        name = self.name(name)
        token = secrets.token_urlsafe(32)
        with self.locked() as devices:
            if len(devices) >= 32:
                raise RuntimeError("The 32-device limit was reached. Disconnect an old device on the PC.")
            devices.append({
                "id": secrets.token_hex(16), "name": name,
                "hash": hashlib.sha256(token.encode()).hexdigest(),
                "lastSeen": time.time(),
            })
            _atomic_write_json(self.path, devices)
        return token

    def authorize(self, token: str) -> bool:
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            return False
        digest = hashlib.sha256(token.encode()).hexdigest()
        with self.locked() as devices:
            for device in devices:
                if hmac.compare_digest(device["hash"], digest):
                    now = time.time()
                    if now - device["lastSeen"] >= 30:
                        device["lastSeen"] = now
                        _atomic_write_json(self.path, devices)
                    return True
        return False

    def list(self) -> list[dict[str, Any]]:
        with self.locked() as devices:
            return [{key: item[key] for key in ("id", "name", "lastSeen")} for item in devices]

    def update(self, device_id: str, name: str | None = None) -> None:
        if name is not None:
            name = self.name(name)
        with self.locked() as devices:
            target = next((item for item in devices if item["id"] == device_id), None)
            if target is None:
                raise RuntimeError("That paired device no longer exists.")
            if name is None:
                devices.remove(target)
            else:
                target["name"] = name
            _atomic_write_json(self.path, devices)

    def revoke_all(self) -> None:
        with self.locked():
            _atomic_write_json(self.path, [])


def hyprctl(*args: str) -> str:
    executable = shutil.which("hyprctl")
    if not executable:
        raise RuntimeError("Hyprland workspace controls are unavailable.")
    try:
        result = subprocess.run(
            [executable, *args], capture_output=True, text=True, timeout=3, check=False
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError("Could not communicate with Hyprland.") from error
    if result.returncode or len(result.stdout) > 1024 * 1024:
        raise RuntimeError("Could not communicate with Hyprland.")
    return result.stdout


def workspace_snapshot() -> dict[str, Any]:
    try:
        monitors = json.loads(hyprctl("-j", "monitors"))
        workspaces = json.loads(hyprctl("-j", "workspaces"))
        if not isinstance(monitors, list) or not isinstance(workspaces, list):
            raise ValueError("Invalid Hyprland response")
        focused = next((item for item in monitors if isinstance(item, dict) and item.get("focused") is True), None)
        if not focused:
            raise ValueError("No focused monitor")
        monitor = focused.get("name")
        active = focused.get("activeWorkspace", {}).get("id")
        special = focused.get("specialWorkspace")
        if (
            not isinstance(monitor, str)
            or not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", monitor)
            or type(active) is not int
            or not 1 <= active <= 1_000_000
            or not isinstance(special, dict)
            or not isinstance(special.get("name"), str)
        ):
            raise ValueError("Invalid focused monitor")
        block = (active - 1) // 10
        path = state_home() / "omarchy/monitors/workspaces"
        try:
            with path.open(encoding="utf-8") as file:
                mapping = file.read(MAX_CONFIG_BYTES + 1)
            if len(mapping) > MAX_CONFIG_BYTES:
                raise ValueError("Workspace mapping too large")
            for line in mapping.splitlines():
                fields = line.split("\t")
                if len(fields) >= 3 and fields[1] == monitor:
                    block = int(fields[0])
                    if not 0 <= block <= 99_999:
                        raise ValueError("Invalid monitor block")
        except FileNotFoundError:
            pass
        own = set(range(block * 10 + 1, block * 10 + 6))
        guests = set()
        occupied = set()
        for item in workspaces:
            if not isinstance(item, dict):
                continue
            workspace_id = item.get("id")
            if type(workspace_id) is not int or not 1 <= workspace_id <= 1_000_000:
                continue
            if isinstance(item.get("windows"), int) and item["windows"] > 0:
                occupied.add(workspace_id)
            if (workspace_id - 1) // 10 == block:
                own.add(workspace_id)
            elif item.get("monitor") == monitor:
                guests.add(workspace_id)
        ids = sorted(own) + sorted(guests)
        if len(ids) > 256:
            raise ValueError("Too many workspaces")
        return {
            "monitor": monitor,
            "block": block,
            "active": active,
            "scratchpadActive": special["name"] == "special:scratchpad",
            "workspaces": [
                {"id": workspace_id, "label": workspace_id % 10, "occupied": workspace_id in occupied}
                for workspace_id in ids
            ],
        }
    except (OSError, ValueError, TypeError, AttributeError) as error:
        raise RuntimeError("Could not read Hyprland workspaces.") from error


def focus_workspace(workspace_id: int) -> None:
    snapshot = workspace_snapshot()
    if workspace_id not in {item["id"] for item in snapshot["workspaces"]}:
        raise RuntimeError("That workspace is no longer available. Try again.")
    block = (workspace_id - 1) // 10
    if block == snapshot["block"]:
        slot = (workspace_id - 1) % 10 + 1
        expression = f'o.workspaces.focus({slot}, "{snapshot["monitor"]}")'
    else:
        expression = f'hl.dsp.focus({{ workspace = "{workspace_id}" }})'
    if hyprctl("dispatch", expression).strip() != "ok":
        raise RuntimeError("Hyprland could not switch workspaces.")


def toggle_scratchpad() -> None:
    if hyprctl("dispatch", 'hl.dsp.workspace.toggle_special("scratchpad")').strip() != "ok":
        raise RuntimeError("Hyprland could not toggle the scratchpad.")


def omarchy_command(*args: str) -> str:
    executable = shutil.which("omarchy")
    if not executable:
        raise RuntimeError("Omarchy media controls are unavailable.")
    if not MEDIA_COMMAND_SLOTS.acquire(blocking=False):
        raise MediaBusy("Media controls are busy. Try again.")
    try:
        try:
            process = subprocess.Popen(
                [executable, *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, start_new_session=True,
            )
        except OSError as error:
            raise RuntimeError("Could not communicate with Omarchy media controls.") from error
        deadline = time.monotonic() + MEDIA_COMMAND_TIMEOUT_SECONDS
        output = bytearray()
        completed = False
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(process.stdout, selectors.EVENT_READ)
                while selector.get_map():
                    remaining = deadline - time.monotonic()
                    if remaining <= 0 or not selector.select(remaining):
                        raise RuntimeError("Omarchy media controls timed out.")
                    chunk = os.read(process.stdout.fileno(), min(8192, MAX_MEDIA_OUTPUT_BYTES + 1 - len(output)))
                    if not chunk:
                        selector.unregister(process.stdout)
                    else:
                        output.extend(chunk)
                        if len(output) > MAX_MEDIA_OUTPUT_BYTES:
                            raise RuntimeError("Omarchy media controls returned too much output.")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise RuntimeError("Omarchy media controls timed out.")
            try:
                returncode = process.wait(timeout=remaining)
            except subprocess.TimeoutExpired as error:
                raise RuntimeError("Omarchy media controls timed out.") from error
            if returncode:
                raise RuntimeError("Omarchy media controls could not complete the request.")
            try:
                result = output.decode("utf-8").strip()
            except UnicodeError as error:
                raise RuntimeError("Omarchy media controls returned invalid output.") from error
            completed = True
            return result
        finally:
            if not completed:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            process.wait()
            process.stdout.close()
    except OSError as error:
        raise RuntimeError("Could not communicate with Omarchy media controls.") from error
    finally:
        MEDIA_COMMAND_SLOTS.release()


def media_snapshot() -> dict[str, Any]:
    try:
        data = json.loads(omarchy_command("shell", "media", "status"))
        booleans = ("hasPlayer", "playing", "canGoNext", "canGoPrevious", "canTogglePlaying")
        strings = ("identity", "title", "artist")
        if (not isinstance(data, dict)
            or any(type(data.get(key)) is not bool for key in booleans)
            or any(not isinstance(data.get(key), str) for key in strings)):
            raise ValueError("Invalid media status")
        result = {key: data[key] for key in booleans}
        result.update({
            key: "".join(char for char in data[key] if char.isprintable())[:160]
            for key in strings
        })
        return result
    except (ValueError, TypeError) as error:
        raise RuntimeError("Omarchy returned invalid media status.") from error


def media_action(action: str) -> None:
    controls = {"previous": "previous", "play-pause": "playPause", "next": "next"}
    volume = {"volume-down": "-5", "volume-up": "+5"}
    if action in controls:
        if omarchy_command("shell", "media", controls[action]) != "ok":
            raise RuntimeError("No media player handled that action.")
    elif action in volume:
        omarchy_command("audio", "output", "volume", volume[action])
    else:
        raise RuntimeError("Invalid media action.")


def _proc_start_time(pid: int) -> str | None:
    try:
        content = Path(f"/proc/{pid}/stat").read_text(encoding="ascii")
        closing_paren = content.rfind(")")
        fields = content[closing_paren + 2 :].split()
        return fields[19]
    except (OSError, IndexError, ValueError):
        return None


class AppController:
    def __init__(self) -> None:
        self.config_path = config_home() / "appdeck/apps.json"
        self.runs_path = state_home() / "appdeck/runs.json"
        self.lock = threading.RLock()
        self.revision = 0
        self.processes: dict[str, subprocess.Popen[bytes]] = {}
        self.runs: dict[str, dict[str, Any]] = {}
        self._load_runs()

    def selected_ids(self, catalog: dict[str, dict[str, Any]]) -> set[str]:
        data = _read_json(self.config_path, {})
        values = data.get("apps", []) if isinstance(data, dict) else []
        if not isinstance(values, list):
            return set()
        return {
            value
            for value in values
            if isinstance(value, str) and APP_ID_PATTERN.fullmatch(value) and value in catalog
        }

    def ordered_ids(self, catalog: dict[str, dict[str, Any]]) -> list[str]:
        with self.lock:
            data = _read_json(self.config_path, {})
            selected = self.selected_ids(catalog)
            saved = data.get("order", []) if isinstance(data, dict) else []
            if not isinstance(saved, list):
                saved = []
            ordered = []
            seen = set()
            for app_id in saved:
                if isinstance(app_id, str) and app_id in selected and app_id not in seen:
                    ordered.append(app_id)
                    seen.add(app_id)
            ordered.extend(sorted(selected - seen, key=lambda app_id: (catalog[app_id]["name"].casefold(), app_id)))
            return ordered

    def app_groups(self) -> dict[str, str]:
        data = _read_json(self.config_path, {})
        groups = data.get("groups", {}) if isinstance(data, dict) else {}
        if not isinstance(groups, dict):
            return {}
        return {
            app_id: group for app_id, group in groups.items()
            if isinstance(app_id, str) and APP_ID_PATTERN.fullmatch(app_id)
            and isinstance(group, str) and group in APP_GROUPS
        }

    def presets(self) -> list[dict[str, Any]]:
        data = _read_json(self.config_path, {})
        values = data.get("presets", []) if isinstance(data, dict) else []
        if not isinstance(values, list):
            raise RuntimeError("The saved launch presets are invalid.")
        presets = []
        seen = set()
        for item in values:
            if (not isinstance(item, dict)
                or not isinstance(item.get("id"), str) or not PRESET_ID_PATTERN.fullmatch(item["id"])
                or item["id"] in seen or not isinstance(item.get("name"), str)
                or not item["name"].strip() or len(item["name"]) > 64
                or not item["name"].isprintable()
                or not isinstance(item.get("apps"), list)
                or not 1 <= len(item["apps"]) <= MAX_PRESET_APPS
                or not all(isinstance(app_id, str) and APP_ID_PATTERN.fullmatch(app_id) for app_id in item["apps"])
                or len(set(item["apps"])) != len(item["apps"])):
                raise RuntimeError("The saved launch presets are invalid.")
            seen.add(item["id"])
            presets.append({"id": item["id"], "name": item["name"], "apps": item["apps"]})
        if len(presets) > MAX_PRESETS:
            raise RuntimeError("The saved launch presets are invalid.")
        return presets

    def _save_selection(self, ordered: list[str], groups: dict[str, str] | None = None,
                        presets: list[dict[str, Any]] | None = None) -> None:
        value = {"apps": sorted(ordered), "order": ordered,
                 "groups": self.app_groups() if groups is None else groups,
                 "presets": self.presets() if presets is None else presets}
        if len((json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")) > MAX_CONFIG_BYTES:
            raise RuntimeError("App Deck configuration is too large to save.")
        _atomic_write_json(self.config_path, value)
        self.revision += 1

    def set_selected(self, app_id: str, enabled: bool, catalog: dict[str, dict[str, Any]]) -> None:
        if app_id not in catalog:
            raise KeyError("App is not installed")
        with self.lock:
            ordered = self.ordered_ids(catalog)
            if enabled and app_id not in ordered:
                ordered.append(app_id)
                self._save_selection(ordered)
            elif not enabled and app_id in ordered:
                ordered.remove(app_id)
                self._save_selection(ordered)

    def set_order(self, ordered: list[str], revision: int, catalog: dict[str, dict[str, Any]]) -> None:
        with self.lock:
            current = self.ordered_ids(catalog)
            if revision != self.revision or len(ordered) != len(current) or set(ordered) != set(current):
                raise RuntimeError("App selection or order changed. Refresh and try again.")
            if ordered != current:
                self._save_selection(ordered)

    def set_group(self, app_id: str, group: str, revision: int, catalog: dict[str, dict[str, Any]]) -> None:
        if app_id not in catalog:
            raise KeyError("App is not installed")
        if group and group not in APP_GROUPS:
            raise ValueError("Invalid app group")
        with self.lock:
            ordered = self.ordered_ids(catalog)
            if revision != self.revision or app_id not in ordered:
                raise RuntimeError("App selection or group changed. Refresh and try again.")
            groups = self.app_groups()
            if groups.get(app_id, "") == group:
                return
            if group:
                groups[app_id] = group
            else:
                groups.pop(app_id, None)
            self._save_selection(ordered, groups)

    def save_preset(self, preset_id: str | None, name: str, app_ids: list[str], revision: int,
                    catalog: dict[str, dict[str, Any]]) -> str:
        if (not isinstance(name, str) or not name.strip() or len(name) > 64 or not name.isprintable()
            or not isinstance(app_ids, list) or not 1 <= len(app_ids) <= MAX_PRESET_APPS
            or not all(isinstance(app_id, str) and APP_ID_PATTERN.fullmatch(app_id) for app_id in app_ids)
            or len(set(app_ids)) != len(app_ids)):
            raise ValueError("Use a name of up to 64 characters and choose 1 to 32 different apps.")
        with self.lock:
            if revision != self.revision:
                raise PresetConflict("Apps or presets changed. Cancel and reopen the preset editor.")
            ordered = self.ordered_ids(catalog)
            if not set(app_ids).issubset(ordered):
                raise ValueError("Presets can only contain installed apps added to App Deck.")
            presets = self.presets()
            if preset_id is None:
                if len(presets) >= MAX_PRESETS:
                    raise ValueError("The limit of 20 launch presets has been reached.")
                preset_id = secrets.token_hex(8)
                presets.append({"id": preset_id, "name": name.strip(), "apps": app_ids})
            else:
                preset = next((item for item in presets if item["id"] == preset_id), None)
                if preset is None:
                    raise KeyError("Preset not found")
                preset.update(name=name.strip(), apps=app_ids)
            self._save_selection(ordered, presets=presets)
            return preset_id

    def delete_preset(self, preset_id: str, revision: int, catalog: dict[str, dict[str, Any]]) -> None:
        with self.lock:
            if revision != self.revision:
                raise PresetConflict("Apps or presets changed. Refresh and try again.")
            presets = self.presets()
            remaining = [item for item in presets if item["id"] != preset_id]
            if len(remaining) == len(presets):
                raise KeyError("Preset not found")
            self._save_selection(self.ordered_ids(catalog), presets=remaining)

    def launch_preset(self, preset_id: str, catalog: dict[str, dict[str, Any]]) -> dict[str, Any]:
        with self.lock:
            preset = next((item for item in self.presets() if item["id"] == preset_id), None)
            if preset is None:
                raise KeyError("Preset not found")
            selected = self.selected_ids(catalog)
            if not set(preset["apps"]).issubset(selected):
                raise RuntimeError("Some preset apps are no longer installed or added. Edit the preset before launching.")
            started = []
            running = []
            errors = []
            for app_id in preset["apps"]:
                try:
                    if self._is_running(app_id):
                        running.append(app_id)
                    else:
                        self.launch(app_id, catalog)
                        started.append(app_id)
                except (RuntimeError, OSError) as error:
                    errors.append({"id": app_id, "error": str(error)})
            return {"started": started, "running": running, "errors": errors}

    def _load_runs(self) -> None:
        data = _read_json(self.runs_path, {})
        records = data.get("runs", []) if isinstance(data, dict) else []
        if not isinstance(records, list):
            return
        for item in records:
            if not isinstance(item, dict):
                continue
            app_id = item.get("id")
            pid = item.get("pid")
            started = item.get("startTime")
            if (
                isinstance(app_id, str)
                and APP_ID_PATTERN.fullmatch(app_id)
                and isinstance(pid, int)
                and pid > 1
                and isinstance(started, str)
                and _proc_start_time(pid) == started
            ):
                self.runs[app_id] = {"id": app_id, "pid": pid, "startTime": started}
        self._save_runs()

    def _save_runs(self) -> None:
        _atomic_write_json(self.runs_path, {"runs": list(self.runs.values())})

    def _is_running(self, app_id: str) -> bool:
        record = self.runs.get(app_id)
        if not record:
            return False
        pid = record["pid"]
        if _proc_start_time(pid) != record["startTime"]:
            self.runs.pop(app_id, None)
            self.processes.pop(app_id, None)
            self._save_runs()
            return False
        try:
            return os.getpgid(pid) == pid
        except ProcessLookupError:
            self.runs.pop(app_id, None)
            self.processes.pop(app_id, None)
            self._save_runs()
            return False

    def launch(self, app_id: str, catalog: dict[str, dict[str, Any]]) -> None:
        with self.lock:
            if app_id not in catalog:
                raise KeyError("App is not installed")
            if not self._is_running(app_id):
                app = catalog[app_id]
                try:
                    process = subprocess.Popen(
                        app["argv"],
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        start_new_session=True,
                    )
                except OSError as error:
                    raise RuntimeError("The app could not be started") from error

                started = None
                for _ in range(10):
                    started = _proc_start_time(process.pid)
                    if started is not None:
                        break
                    time.sleep(0.01)
                if started is None:
                    process.poll()
                    raise RuntimeError("The app exited before it could be tracked")
                self.processes[app_id] = process
                self.runs[app_id] = {
                    "id": app_id,
                    "pid": process.pid,
                    "startTime": started,
                }
                self._save_runs()

    def stop(self, app_id: str) -> None:
        with self.lock:
            if not self._is_running(app_id):
                return
            pid = self.runs[app_id]["pid"]
            try:
                os.killpg(pid, signal.SIGTERM)
            except ProcessLookupError:
                pass

            deadline = time.monotonic() + 2.0
            while time.monotonic() < deadline:
                try:
                    os.killpg(pid, 0)
                except ProcessLookupError:
                    break
                time.sleep(0.05)

            try:
                os.killpg(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

            process = self.processes.pop(app_id, None)
            if process is not None:
                try:
                    process.wait(timeout=0.1)
                except subprocess.TimeoutExpired:
                    pass
            self.runs.pop(app_id, None)
            self._save_runs()

    def state(self, app_id: str) -> str:
        return "running" if self._is_running(app_id) else "stopped"


def normalize_origin(origin: str) -> str:
    try:
        if not isinstance(origin, str) or origin != origin.strip():
            raise ValueError("invalid origin")
        parsed = urlsplit(origin)
        port = parsed.port
        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
            or any(char.isspace() for char in parsed.netloc)
            or port == 0
        ):
            raise ValueError("invalid origin")
        host = parsed.hostname.lower()
        try:
            address = ipaddress.ip_address(host)
            host = f"[{address}]" if address.version == 6 else str(address)
        except ValueError:
            if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host):
                raise ValueError("invalid hostname")
        return f"https://{host}" + (f":{port}" if port and port != 443 else "")
    except (ValueError, TypeError) as error:
        raise ValueError("Enter an HTTPS origin without a path, query, or credentials.") from error


def public_origins() -> list[str]:
    path = config_home() / "appdeck/connection.json"
    try:
        with path.open("r", encoding="utf-8") as file:
            data = json.load(file)
        origins = data.get("origins", [data["origin"]] if "origin" in data else [])
        if not isinstance(origins, list) or not origins or len(origins) > 2:
            raise ValueError("Expected one or two HTTPS origins")
        normalized = [normalize_origin(origin) for origin in origins]
        if len(set(normalized)) != len(normalized):
            raise ValueError("Duplicate origins")
        return normalized
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise RuntimeError(
            "Configure a trusted HTTPS connection using the App Deck setup panel."
        ) from error


def public_origin() -> str:
    return public_origins()[0]


class AppDeckServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], token: str, controller: AppController, origin: str | list[str] | None = None) -> None:
        super().__init__(address, AppDeckHandler)
        self.token = token
        self.devices = DeviceStore()
        self.appearance = DesktopAppearance(state_home(), config_home())
        self.pairing_code = f"{secrets.randbelow(100_000_000):08d}"
        self.pairing_failures: list[float] = []
        self.pairing_lock = threading.Lock()
        self.controller = controller
        self.origins = [origin] if isinstance(origin, str) else origin or [
            f"http://{self.server_address[0]}:{self.server_address[1]}"
        ]
        self.origin = self.origins[0]
        self.failed_auth: dict[str, list[float]] = {}
        self.auth_lock = threading.Lock()
        self.phone_lock = threading.Lock()
        self.phone_connected = False
        self.last_phone_activity: float | None = None
        self.workspace_lock = threading.Lock()
        self.workspace_cache: dict[str, Any] | None = None
        self.workspace_cache_time = 0.0

    def workspaces(self) -> dict[str, Any]:
        with self.workspace_lock:
            now = time.monotonic()
            if self.workspace_cache is None or now - self.workspace_cache_time >= 1:
                self.workspace_cache = workspace_snapshot()
                self.workspace_cache_time = time.monotonic()
            return self.workspace_cache

    def clear_workspaces(self) -> None:
        with self.workspace_lock:
            self.workspace_cache = None

    def mark_phone_activity(self, now: float | None = None) -> None:
        with self.phone_lock:
            changed = not self.phone_connected
            self.phone_connected = True
            self.last_phone_activity = time.monotonic() if now is None else now
        if changed:
            self._emit_phone_status(True)

    def expire_phone_connection(self, now: float | None = None) -> bool:
        with self.phone_lock:
            current_time = time.monotonic() if now is None else now
            if (
                not self.phone_connected
                or self.last_phone_activity is None
                or current_time - self.last_phone_activity < PHONE_TIMEOUT_SECONDS
            ):
                return False
            self.phone_connected = False
            self.last_phone_activity = None
        self._emit_phone_status(False)
        return True

    @staticmethod
    def _emit_phone_status(connected: bool) -> None:
        print(
            json.dumps({"type": "phone-status", "connected": connected}),
            flush=True,
        )


class AppDeckHandler(http.server.BaseHTTPRequestHandler):
    server: AppDeckServer
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, value: Any) -> None:
        self._send(status, json.dumps(value, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _host_is_valid(self) -> bool:
        host = self.headers.get("Host", "").lower()
        origin = self.headers.get("Origin")
        return any(
            host == urlsplit(allowed).netloc and (not origin or origin == allowed)
            for allowed in self.server.origins
        )

    def _authorized(self) -> bool | None:
        supplied = self.headers.get("Authorization", "")
        try:
            valid = supplied.startswith("Bearer ") and self.server.devices.authorize(supplied[7:])
        except RuntimeError as error:
            self.close_connection = True
            self._json(503, {"error": str(error)})
            return None
        if valid:
            return True
        now = time.monotonic()
        address = self.client_address[0]
        with self.server.auth_lock:
            recent = [
                stamp for stamp in self.server.failed_auth.get(address, [])
                if now - stamp < AUTH_FAILURE_WINDOW_SECONDS
            ]
            if len(recent) >= AUTH_FAILURE_LIMIT:
                self.server.failed_auth[address] = recent
                limited = True
            else:
                recent.append(now)
                self.server.failed_auth[address] = recent
                limited = False
        if limited:
            self.close_connection = True
            self._json(429, {"error": "Too many failed authentication attempts. Try again shortly."})
            return None
        return False

    def _require_request(self) -> bool:
        if not self._host_is_valid():
            self.close_connection = True
            self._json(403, {"error": "Invalid host"})
            return False
        authorized = self._authorized()
        if authorized is None:
            return False
        if not authorized:
            self.close_connection = True
            self._json(401, {"error": "Pairing code required", "code": "invalid_device_credential"})
            return False
        self.server.mark_phone_activity()
        return True

    def _catalog(self) -> dict[str, dict[str, Any]]:
        return discover_apps()

    def do_GET(self) -> None:
        if not self._host_is_valid():
            self._json(403, {"error": "Invalid host"})
            return
        path = urlsplit(self.path).path
        if path == "/":
            self._send(200, (Path(__file__).parent / "web/index.html").read_bytes(), "text/html; charset=utf-8")
        elif path == "/app.js":
            self._send(200, (Path(__file__).parent / "web/app.js").read_bytes(), "text/javascript; charset=utf-8")
        elif path == "/appearance.js":
            self._send(200, (Path(__file__).parent / "web/appearance.js").read_bytes(), "text/javascript; charset=utf-8")
        elif path == "/style.css":
            self._send(200, (Path(__file__).parent / "web/style.css").read_bytes(), "text/css; charset=utf-8")
        elif path == "/app.webmanifest":
            self._send(200, (Path(__file__).parent / "web/app.webmanifest").read_bytes(), "application/manifest+json")
        elif path in ("/app-icon-192.png", "/app-icon-512.png"):
            self._send(200, (Path(__file__).parent / "web" / path[1:]).read_bytes(), "image/png")
        elif path == "/api/apps":
            if not self._require_request():
                return
            catalog = self._catalog()
            with self.server.controller.lock:
                ordered = self.server.controller.ordered_ids(catalog)
                groups = self.server.controller.app_groups()
                try:
                    presets = self.server.controller.presets()
                except RuntimeError as error:
                    self._json(503, {"error": str(error)})
                    return
                revision = self.server.controller.revision
            selected = set(ordered)
            icons, icon_error = resolve_app_icons({app_id: catalog[app_id] for app_id in selected})
            remaining = sorted(set(catalog) - selected, key=lambda app_id: (catalog[app_id]["name"].casefold(), app_id))
            apps = [
                {
                    "id": app_id,
                    "name": catalog[app_id]["name"],
                    "selected": app_id in selected,
                    "group": groups.get(app_id, ""),
                    "state": self.server.controller.state(app_id),
                    "icon": icons.get(app_id, ""),
                }
                for app_id in ordered + remaining
            ]
            self._json(200, {"apps": apps, "presets": presets, "iconError": icon_error, "revision": revision})
        elif path == "/api/workspaces":
            if not self._require_request():
                return
            try:
                self._json(200, self.server.workspaces())
            except RuntimeError as error:
                self._json(503, {"error": str(error)})
        elif path == "/api/media":
            if not self._require_request():
                return
            try:
                self._json(200, media_snapshot())
            except MediaBusy as error:
                self._json(429, {"error": str(error)})
            except RuntimeError as error:
                self._json(503, {"error": str(error)})
        elif path == "/api/appearance":
            if not self._require_request():
                return
            self._json(200, self.server.appearance.snapshot())
        elif path == "/api/wallpaper":
            if not self._require_request():
                return
            try:
                self._send(200, self.server.appearance.wallpaper(), "image/jpeg")
            except RuntimeError as error:
                self._json(503, {"error": str(error)})
        else:
            self._json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = urlsplit(self.path).path
        if path == "/api/pair":
            self._pair()
            return
        if not self._require_request():
            return

        try:
            if path == "/api/ping":
                with self.server.controller.lock:
                    revision = self.server.controller.revision
                self._json(200, {"ok": True, "revision": revision})
                return

            media_match = re.fullmatch(r"/api/media/(previous|play-pause|next|volume-down|volume-up)", path)
            if media_match:
                if self.headers.get("Content-Length", "0") != "0":
                    self.close_connection = True
                    self._json(400, {"error": "Invalid request"})
                    return
                media_action(media_match.group(1))
                self._json(200, {"ok": True})
                return

            workspace_match = re.fullmatch(r"/api/workspaces/([1-9][0-9]{0,6})/focus", path)
            if workspace_match or path == "/api/scratchpad/toggle":
                if self.headers.get("Content-Length", "0") != "0":
                    self.close_connection = True
                    self._json(400, {"error": "Invalid request"})
                    return
                if workspace_match:
                    focus_workspace(int(workspace_match.group(1)))
                else:
                    toggle_scratchpad()
                self.server.clear_workspaces()
                self._json(200, {"ok": True})
                return

            if path == "/api/order":
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > MAX_CONFIG_BYTES:
                    self.close_connection = True
                    self._json(413, {"error": "Invalid request size"})
                    return
                try:
                    payload = json.loads(self.rfile.read(length))
                except (ValueError, UnicodeError):
                    self._json(400, {"error": "Invalid request"})
                    return
                if (
                    not isinstance(payload, dict)
                    or not isinstance(payload.get("order"), list)
                    or not all(isinstance(item, str) and APP_ID_PATTERN.fullmatch(item) for item in payload["order"])
                    or type(payload.get("revision")) is not int
                ):
                    self._json(400, {"error": "Invalid request"})
                    return
                try:
                    self.server.controller.set_order(payload["order"], payload["revision"], self._catalog())
                except RuntimeError as error:
                    self._json(409, {"error": str(error)})
                    return
                self._json(200, {"ok": True})
                return

            preset_match = re.fullmatch(r"/api/presets/([a-f0-9]{16})(?:/(delete|launch))?", path)
            if path == "/api/presets" or preset_match:
                preset_id = preset_match.group(1) if preset_match else None
                action = preset_match.group(2) if preset_match else None
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = -1
                if length < 0 or length > MAX_CONFIG_BYTES:
                    self.close_connection = True
                    self._json(413, {"error": "Invalid request size"})
                    return
                if action == "launch":
                    if length:
                        self.close_connection = True
                        self._json(400, {"error": "Invalid request"})
                        return
                    try:
                        result = self.server.controller.launch_preset(preset_id, self._catalog())
                    except KeyError:
                        self._json(404, {"error": "Preset not found"})
                        return
                    self._json(200, result)
                    return
                try:
                    payload = json.loads(self.rfile.read(length)) if length else None
                except (ValueError, UnicodeError):
                    payload = None
                if not isinstance(payload, dict) or type(payload.get("revision")) is not int:
                    self._json(400, {"error": "Invalid request"})
                    return
                try:
                    if action == "delete":
                        self.server.controller.delete_preset(preset_id, payload["revision"], self._catalog())
                        result = {"ok": True}
                    else:
                        saved_id = self.server.controller.save_preset(
                            preset_id, payload.get("name"), payload.get("apps"), payload["revision"], self._catalog()
                        )
                        result = {"ok": True, "id": saved_id}
                except PresetConflict as error:
                    self._json(409, {"error": str(error)})
                    return
                except ValueError as error:
                    self._json(400, {"error": str(error)})
                    return
                except KeyError:
                    self._json(404, {"error": "Preset not found"})
                    return
                self._json(200, result)
                return

            parts = path.split("/")
            if len(parts) != 5 or parts[1] != "api" or parts[2] != "apps":
                self._json(404, {"error": "Not found"})
                return

            app_id = unquote(parts[3])
            if not APP_ID_PATTERN.fullmatch(app_id):
                self._json(404, {"error": "App not found"})
                return

            length = int(self.headers.get("Content-Length", "0"))
            if length < 0 or length > MAX_REQUEST_BYTES:
                self._json(413, {"error": "Request too large"})
                return
            body = self.rfile.read(length) if length else b""

            catalog = self._catalog()
            if app_id not in catalog:
                self._json(404, {"error": "App not found"})
                return

            action = parts[4]
            if action == "favorite":
                try:
                    payload = json.loads(body or b"{}")
                except (ValueError, UnicodeError):
                    self._json(400, {"error": "Invalid request"})
                    return
                if not isinstance(payload, dict) or not isinstance(payload.get("enabled"), bool):
                    self._json(400, {"error": "Invalid request"})
                    return
                self.server.controller.set_selected(app_id, payload["enabled"], catalog)
                self._json(200, {"ok": True})
            elif action == "group":
                try:
                    payload = json.loads(body or b"{}")
                except (ValueError, UnicodeError):
                    self._json(400, {"error": "Invalid request"})
                    return
                if (not isinstance(payload, dict) or not isinstance(payload.get("group"), str)
                    or (payload["group"] and payload["group"] not in APP_GROUPS)
                    or type(payload.get("revision")) is not int):
                    self._json(400, {"error": "Invalid request"})
                    return
                try:
                    self.server.controller.set_group(app_id, payload["group"], payload["revision"], catalog)
                except RuntimeError as error:
                    self._json(409, {"error": str(error)})
                    return
                self._json(200, {"ok": True})
            elif action == "launch":
                if app_id not in self.server.controller.selected_ids(catalog):
                    self._json(403, {"error": "Configure this app before launching it"})
                    return
                self.server.controller.launch(app_id, catalog)
                self._json(200, {"ok": True})
            elif action == "stop":
                self.server.controller.stop(app_id)
                self._json(200, {"ok": True})
            else:
                self._json(404, {"error": "Not found"})
        except MediaBusy as error:
            self._json(429, {"error": str(error)})
        except KeyError:
            self._json(404, {"error": "App not found"})
        except RuntimeError as error:
            self._json(422, {"error": str(error)})
        except (OSError, ValueError, json.JSONDecodeError):
            self._json(500, {"error": "App Deck could not complete the request"})

    def _pair(self) -> None:
        if (
            not self._host_is_valid()
            or self.headers.get("Origin") not in self.server.origins
            or self.headers.get_content_type() != "application/json"
        ):
            self.close_connection = True
            self._json(403, {"error": "Invalid pairing request"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_REQUEST_BYTES:
            self.close_connection = True
            self._json(400, {"error": "Invalid pairing request"})
            return
        try:
            payload = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError):
            payload = None
        code = payload.get("code") if isinstance(payload, dict) else None
        secret = payload.get("secret") if isinstance(payload, dict) else None
        name = payload.get("name", "Phone") if isinstance(payload, dict) else "Phone"
        valid_format = isinstance(code, str) and re.fullmatch(r"[0-9]{4}-?[0-9]{4}", code)
        normalized = code.replace("-", "") if valid_format else ""

        with self.server.pairing_lock:
            now = time.monotonic()
            self.server.pairing_failures = [
                stamp for stamp in self.server.pairing_failures
                if now - stamp < PAIRING_WINDOW_SECONDS
            ]
            if len(self.server.pairing_failures) >= PAIRING_ATTEMPTS:
                status, result = 429, {"error": "Too many pairing attempts. Try again in five minutes."}
            elif not (
                hmac.compare_digest(normalized, self.server.pairing_code)
                or (isinstance(secret, str) and secret.isascii() and len(secret) == 32
                    and hmac.compare_digest(secret, self.server.token))
            ):
                self.server.pairing_failures.append(now)
                status, result = 401, {"error": "Incorrect pairing code"}
            else:
                try:
                    status, result = 200, {"token": self.server.devices.pair(name)}
                except RuntimeError as error:
                    status, result = 422, {"error": str(error)}
        self._json(status, result)


def create_qr_file(url: str, runtime_dir: Path, index: int = 0) -> str:
    executable = shutil.which("qrencode")
    if not executable:
        return ""
    runtime_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(runtime_dir, 0o700)
    qr_path = runtime_dir / ("pairing.png" if index == 0 else f"pairing-{index}.png")
    result = subprocess.run(
        [executable, "-o", str(qr_path), "-s", "6", "-m", "2"],
        input=url.encode("utf-8"),
        capture_output=True,
        timeout=5,
    )
    if result.returncode != 0:
        return ""
    os.chmod(qr_path, 0o600)
    return str(qr_path)


def main() -> int:
    origins = public_origins()
    token = pairing_token()
    controller = AppController()
    server = AppDeckServer(("127.0.0.1", PORT), token, controller, origins)

    runtime_base = Path(os.environ.get("XDG_RUNTIME_DIR", tempfile.gettempdir()))
    runtime_dir = runtime_base / f"appdeck-{os.getuid()}"
    qr_files = [create_qr_file(f"{origin}/#{token}", runtime_dir, index) for index, origin in enumerate(origins)]

    print(
        json.dumps(
            {
                "urls": origins,
                "pairingCode": server.pairing_code[:4] + "-" + server.pairing_code[4:],
                "qrFiles": qr_files,
            }
        ),
        flush=True,
    )

    stop_monitor = threading.Event()
    monitor = threading.Thread(
        target=lambda: _monitor_phone(server, stop_monitor),
        daemon=True,
    )
    monitor.start()
    signal.signal(signal.SIGTERM, lambda signum, frame: sys.exit(0))
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        stop_monitor.set()
        server.server_close()
        for qr_file in qr_files:
            if qr_file:
                Path(qr_file).unlink(missing_ok=True)
        try:
            runtime_dir.rmdir()
        except OSError:
            pass
    return 0


def _monitor_phone(server: AppDeckServer, stop: threading.Event) -> None:
    while not stop.wait(5):
        server.expire_phone_connection()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"App Deck: {error}", file=sys.stderr, flush=True)
        raise SystemExit(1)
