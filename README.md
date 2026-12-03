# App Deck

Launch and manage selected Omarchy applications from a phone using a trusted
HTTPS connection.

App Deck is an Omarchy Quattro bar plugin with a small local Python service and
a mobile-friendly browser interface. On the phone, use **Configure** to choose
installed desktop apps, then tap a card to launch or stop an App Deck-managed
instance. Hold and drag a card to reorder it; the order is shared with paired
phones. Keyboard users can move a focused card with Alt+Left or Alt+Right.
The numbered **Workspaces** buttons switch the focused monitor's workspaces
and highlight its active workspace. Like Omarchy's built-in workspace widget,
App Deck shows the first five slots and adds other workspaces when they exist,
including visiting workspaces. For example, workspace 6 appears when you use
it and can disappear when it no longer exists. Third-party workspace widgets
such as Spaces may be configured to show more empty slots than App Deck.
The separate scratchpad button toggles Omarchy's scratchpad on the focused
monitor and highlights when it is visible. Add a window to the scratchpad
on the PC using Super+Alt+S; Super+S toggles it there.

The dot at the left of the workspace row shows **connection status**, including
in fullscreen and Simple UI. Tap it to see when this phone last heard from the
PC. Green means a recent response; amber means reconnecting after a failed
request or 15 seconds without contact. Red means the browser reports being
offline or there has been no contact for 30 seconds. The display uses existing
App Deck requests, not extra network polling, and recovers automatically.
Fullscreen keeps the indicator dot-only; outside fullscreen, reconnecting and
disconnected labels appear when space permits. A reachable PC can still report
an app or workspace error without being disconnected.
Turn off **Configure → Settings → Show connection button** to hide it in all
views. It is on by default and saved per browser; hiding it does not stop
automatic reconnection.

Use **Configure** to assign each added app to **Work**, **Personal**, **Games**,
or **Media**, or leave it **Ungrouped**. Choose a group above the cards to
filter the deck; **All** shows every added app. Existing apps start ungrouped.
Assignments are shared with paired devices, while the selected filter is saved
per browser. Removing and re-adding an app preserves its group. Reordering
within a filter changes those cards' positions in the shared All order without
moving the other cards. In landscape fullscreen, group buttons share the top
row with the workspaces and Deck mode exit button; in portrait fullscreen they
remain on the row below.

Create saved app sets under **Configure → Launch presets**. The stacked-apps
button beside Refresh opens a compact list of presets and app counts; in
fullscreen it sits immediately before the exit button. Tap a preset to launch
its apps without stopping anything. Presets are shared with paired devices;
save up to 20, each containing 1–32 added apps.

Apps already tracked as running by App Deck are left alone. Apps opened outside
App Deck cannot reliably be detected, so a preset may launch another instance.
If a preset contains an app that is no longer installed or added, nothing
launches until you edit it. Other launch failures are reported individually;
successfully started apps remain open, with no rollback.

Enable **Simple UI** under **Configure → Settings** to show all added apps
without group or preset controls. Connection status, workspace, scratchpad, and
optional media controls stay available. Group assignments, the selected filter,
and saved presets are preserved and return when Simple UI is turned off. This
setting is off by default and saved per browser.

![App Deck phone controls, fullscreen media, settings, launch presets, and Simple UI](preview.png)

*Previews use sample apps and media, original generic icons, and simulated
states. The fullscreen example has desktop colors, horizontal centering, and
media controls enabled.*

[Launch presets preview](screenshots/launch-presets.png) ·
[Simple UI fullscreen preview](screenshots/simple-ui-fullscreen.png)

Use **Deck mode** to hide the header and controls and request fullscreen.
In Deck mode, **Show controls** is right-aligned on the workspace row; it
restores the controls and exits fullscreen. The browser's exit
gesture also leaves Deck mode. Browsers require a fresh tap for fullscreen
after a page reload, even when Deck mode is remembered. Configuration also
offers six card sizes, a full-width option, and links to report bugs or request
features on GitHub.
Display preferences are saved in that browser.
Enable **Center cards horizontally** in Settings to center each row of app
cards, including a partially filled last row. It preserves the chosen card
size, existing gaps, and page padding, works with **Use full width**, and does
not affect the configuration list. It is off by default and saved per browser.
Enable **Confirm before stopping apps** in Settings to ask before stopping a
running app, with a warning about unsaved work. This option is off by default,
is saved in that browser, and does not affect launching apps.

Enable **Show media controls in fullscreen** and/or **Show media controls
outside fullscreen** in Settings to show a bottom row with previous,
play/pause, next, and volume controls in the desired views. Both preferences are
off by default and saved per browser; the fullscreen option applies only in
actual fullscreen. The row shows Omarchy's active media player and uses its
media-key routing, which may target another supported player when several are
open. Volume adjusts the desktop output in 5% steps. Media state refreshes
about every three seconds while visible; the track title and artist appear
when space permits. Unsupported track-skip buttons are disabled; a failed
action reports an error.

Under **Settings → Appearance**, **Follow desktop theme** mirrors the active
Omarchy palette, while **Use desktop wallpaper** shows the current still
wallpaper with adjustable **Background dimming** (65% initially). Both options
are off by default, preserving App Deck's original appearance; turn them off
to restore it. Choices are saved per browser.

When either option is enabled, App Deck checks for desktop appearance changes
about every 10 seconds while the paired page is visible. Wallpapers are resized
for phones and cropped to fill the screen. Any paired device can retrieve the
desktop palette and wallpaper; these options control display in that browser,
not access permissions. Pair only devices you trust, especially if your
wallpaper contains personal information. PNG, JPEG, and WebP still images
up to 32 MB are supported; videos and animated desktop effects are not mirrored.
Unavailable colors or images produce an error and use App Deck's default
appearance for that part without disabling app controls.

To add App Deck to your phone's home screen as a standalone app, open
**Configure → Home screen** and tap **Install App Deck** when available.
Otherwise, use your browser's menu (or Share on iPhone) and choose **Install
app** or **Add to Home Screen**. The wording and standalone support depend on
the browser; some browsers create a regular shortcut instead. The app opens the
connection address used to install it, so that address must still be reachable
and trusted. You may need to pair again in the installed app if it uses separate
storage from the browser tab. Pairing is remembered across visits until revoked
or the site's browser data is cleared.

![App Deck in fullscreen, full-width landscape Deck mode](screenshots/deck-mode-fullscreen.png)

![App Deck settings for card layout, stop confirmation, and desktop appearance](screenshots/settings.png)

> **Security:** A trusted HTTPS reverse proxy is required. Never bypass browser
> certificate warnings or expose App Deck to the public internet.

## Install and connect

On Omarchy Quattro, review the repository and then install and enable it:

```sh
omarchy plugin add https://github.com/kelmankenberg/AppDeck.git --enable
```

Click the App Deck bar icon and open **Connection setup**. Up to two HTTPS
addresses can be used at once; choose the appropriate connection in the popup
to display its QR code. Pairing survives service and shell restarts and browser
relaunches; a different connection address or browser profile requires its own
pairing.

- **Tailscale:** Connect Tailscale on the PC and phone and enable MagicDNS and
  HTTPS for your tailnet. Click **Set up Tailscale** to reuse an existing
  App Deck Serve route or add a new private route on an unused port. If the
  current user cannot change Serve, the setup panel provides the administrator
  command to run and then retry. HTTPS certificate provisioning publishes the
  device's DNS name in a public certificate transparency log. See
  [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve).
- **LAN HTTPS:** Set up an existing trusted reverse proxy, enter its HTTPS
  origin in the setup panel, and click **Add LAN address**. App Deck does not
  automatically discover, install, or configure the proxy or certificate.
  The phone's browser must trust the certificate for that exact hostname or IP.
  Use the proxy address reachable by the phone, not a Docker or VPN interface
  unless the phone can reach it. If the LAN IP changes, update the proxy,
  certificate, firewall and App Deck address as needed.

The proxy must forward requests to `http://127.0.0.1:8765`, preserve the
original `Host` header and restrict access to trusted devices. Do not expose
the HTTP backend on the network or enable public forwarding. Restrict a LAN
proxy's listener and firewall to the trusted LAN. Certificate issuance, phone
trust, renewal, and hostname resolution depend on your proxy and network.
Never bypass certificate warnings.

For example, a Caddy configuration using an already trusted certificate could
look like this (replace the hostname, LAN address, and certificate paths):

```caddyfile
https://deck.example:8443 {
    bind 192.168.1.10
    tls /path/to/certificate.pem /path/to/private-key.pem
    reverse_proxy 127.0.0.1:8765
}
```

After setup, scan the QR code or open the displayed HTTPS address and enter
the pairing code. Use the gear button to select apps. If the certificate is
not trusted or the proxy cannot reach the local backend, fix the proxy before
pairing.

**Only pair devices you trust.** A paired phone can change the shared app
selection and add and launch any discovered desktop app, not just apps already
shown on the deck. It can also stop App Deck-managed instances, switch the
focused monitor's workspace, toggle its scratchpad, control desktop media and
volume, and retrieve the desktop palette, wallpaper, and current media details.
Keep the pairing code and QR code private.

To manage access, open **Paired devices** in the PC's App Deck bar panel.
Each paired browser or installed-app profile has its own credential. Set a name
when pairing manually, or edit the label on the PC with **Save name**. Names
are user-supplied labels, not verified hardware identities. The list shows
recent activity or the last-seen time (updated at most every 30 seconds).
Tap **Disconnect** and **Confirm disconnect** to revoke just that entry;
other devices stay paired. A request already in progress may finish.
Device management is available only on the PC, not through the phone API.

Failed device-credential attempts share a limit when phones connect through the
same proxy. Already-paired phones with valid credentials continue to work even
when that limit is reached. Temporary failures do not erase saved pairings;
the phone asks to pair again when the service confirms its credential was
revoked or is invalid.

**Disconnect all phones** revokes every device and rotates the QR pairing
secret and manual code by restarting the service. Apps already launched by
App Deck are not stopped. Upgrading from the old shared-credential version
requires every phone to pair again once. Old QR codes must also be replaced.

The service needs Python 3.11 or newer. `qrencode` is optional for QR pairing; PyGObject,
GTK 4 and GdkPixbuf are optional for app icons. Without them, use manual
pairing or the initial-based icon placeholders respectively. Desktop wallpaper
previews also require PyGObject and GdkPixbuf with support for the image format.

## Remove

```sh
omarchy plugin remove kelmankenberg.appdeck
```

Removal unloads the plugin, but does not delete its selected-app and process
tracking data, paired devices, or connection settings in `~/.config/appdeck/` and
`~/.local/state/appdeck/`. Browser preferences are stored separately in each
browser. Removing an address in the setup panel or removing the plugin does
not remove its proxy route. Remove only the App Deck route separately; do not
reset unrelated Tailscale Serve or reverse-proxy routes.

## Development

The service uses Python 3.11 or newer and the standard library. `qrencode` is optional; when
installed, App Deck shows a QR code that opens and pairs the phone page. Without
it, enter the displayed address and pairing code manually.
App icons use PyGObject, GTK 4 and GdkPixbuf when available; missing icons fall
back to an initial.

Run the focused service tests with:

```sh
python3 -m unittest discover -s tests
```

Run the phone UI tests with:

```sh
node --test tests/test_ui.js
```

Validate the plugin from an Omarchy Quattro system with:

```sh
omarchy plugin validate .
```

## Security and behavior

- The backend binds only to `127.0.0.1:8765` and requires an HTTPS reverse
  proxy. It does not expose a shell endpoint. Other local processes on the PC
  are within the trust boundary.
- Manual pairing uses an eight-digit code, with a global limit of five failed
  attempts per five minutes. The pairing code changes when the service restarts.
  Manual and QR pairing issue separate random credentials for each pairing,
  with a maximum of 32 entries. Credential hashes and device labels are stored
  in private `~/.local/state/appdeck/devices.json`; the browser keeps its
  credential in local storage. The QR secret in `pairing.json` only authorizes
  new pairings, not app control. Anyone with a device credential and network
  access can control App Deck until it is revoked. The API only accepts
  discovered desktop-app IDs, supported app actions, workspace switches
  shown on the focused monitor's workspace bar, the scratchpad toggle, and
  fixed media and volume actions. Any paired device can read the current media
  details and use those actions; the media settings only control display.
- HTTPS protects the phone-to-proxy connection only when the certificate and
  hostname are trusted. The proxy-to-backend connection is local HTTP; local
  processes and proxy administrators remain within the trust boundary.
- App Deck launches the selected desktop entry's `Exec` command without a
  shell. Stop targets only the process group App Deck started. Apps that hand
  off to a pre-existing single-instance process may not be trackable or
  stoppable through App Deck.
- Selected app IDs, shared card order, group assignments, and launch presets are stored in
  `~/.config/appdeck/apps.json`. Tracked process IDs are stored in
  `~/.local/state/appdeck/runs.json` so a shell reload can retain stop controls.
- While a paired phone page is visible, it checks workspace state about every
  two seconds to reflect changes made on the desktop or another phone.

## License

App Deck is licensed under the [MIT License](LICENSE).
