# Proxmox Node Configuration (Ansible)

OpenTofu in `proxmox/` manages what the Proxmox API exposes: VMs, SDN and
storage. This directory manages the node operating systems underneath, which
the API can't reach: files under `/etc`, kernel command line options, host
services.

Settings here survive reboots and package upgrades on their own. Re-run the
playbook after reinstalling a node or adding a new one, or to check for drift.

## Requirements

Run from a machine on the home LAN with root SSH access to the nodes. Ansible
doesn't need to be installed; `uvx` runs it on demand:

```sh
cd proxmox/ansible
uvx --from ansible-core ansible-playbook site.yml --check --diff   # preview
uvx --from ansible-core ansible-playbook site.yml                  # apply
uvx --from ansible-core ansible-playbook site.yml --limit athena   # one node
```

The inventory uses IPs because node hostnames don't resolve on the LAN.

## Roles

### `pinned_neighbors`

Pins every other node's MAC address on each node. Without it, any device on the
LAN that announces a node's IP takes over that node's traffic for about 9
seconds, long enough for the node to drop out of the cluster. A Tuya device
that wakes up claiming 192.168.1.80 did this to zeus several times a day.

- Persistent: `/etc/network/if-up.d/pinned-neighbors` runs whenever `vmbr0`
  comes up.
- Live: runs the same script when a pin is missing. No network restart.

The MAC addresses are `lan_mac` in `inventory.yml`. The role stops if a node's
own MAC doesn't match. After replacing a node or its network card, update
`lan_mac` and run `site.yml --tags pinned_neighbors` on all nodes. Until then
the other nodes can't reach it. To unpin one by hand:
`ip neigh del <ip> dev vmbr0`.

Only the nodes are protected. Guests, phones and laptops still believe a false
announcement.

### `headless_display`

Keeps a display output driven with no monitor attached, so Intel AMT KVM
(remote screen) has an active display pipe to capture. Without it the i915
driver turns every output off on a headless node and AMT shows a black screen.

- Persistent: writes `/etc/default/grub.d/headless-display.cfg`, which appends
  `video=DP-1:1920x1080@60e` to the kernel command line, then runs
  `update-grub`. The trailing `e` forces the output on.
- Live: marks the connector as connected through sysfs, so no reboot is needed.

This only covers Linux. Firmware screens (HP logo, F10 setup, GRUB) need a
DisplayPort EDID dummy plug. If a plug ends up on a port other than DP-1, set
`headless_display_connector` for that host in `inventory.yml`.

On poseidon the iGPU belongs to the Frigate VM while that VM runs, so the node
has no output to force and AMT KVM can't show its screen. AMT power control
still works. The role skips the live step there.

### `virgl_host`

Installs `libgl1` and `libegl1`, which QEMU needs to start a VM with
`vga: virtio-gl` (VirGL: the guest's OpenGL is rendered on the node's iGPU).
They do nothing until a VM uses them; having them on every node lets a VirGL VM
migrate or be restored anywhere.

Only enable `virtio-gl` on desktop VMs. Server VMs gain nothing from it,
FreeBSD (pfSense) has no VirGL guest driver, and the Windows virtio-gpu driver
has no 3D support.

### `proxmorph`

Installs [ProxMorph](https://github.com/IT-BAER/proxmorph), which adds about
two dozen extra themes (UniFi, Dracula, Catppuccin, Nord, Tokyo Night and
others) to the web UI's Color Theme dialog (username menu, top right). Each
node serves its own UI, so every node gets it.

- Downloads the release pinned in `proxmorph_version`, verifies it against the
  release's `SHA256SUMS`, and runs its installer from the extracted files.
- Skips the node when `/opt/proxmorph/.version` already matches and the patches
  to `proxmoxlib.js` and `index.html.tpl` are in place.
- The installer leaves an APT hook (`/etc/apt/apt.conf.d/99proxmorph`) that
  re-applies the patches from `/opt/proxmorph` after Proxmox upgrades, so the
  themes survive `apt upgrade` without re-running the playbook.

It also turns on three optional extras, each controlled by a variable in
`roles/proxmorph/defaults/main.yml`:

- `proxmorph_auto_theme`: "(Auto)" entries in the Color Theme dialog that
  follow the browser's light/dark setting (UniFi, UniFi OLED, Nord, Gruvbox,
  Solarized, Catppuccin).
- `proxmorph_sensors`: CPU and NVMe temperatures plus NUT UPS status on each
  node's Summary page. Installs `lm-sensors` and patches `Nodes.pm` so the node
  status API returns `sensors -j` output. In a cluster the installer offers to
  copy its `Nodes.pm` to the other nodes; the role declines, since every node
  patches its own.
- `proxmorph_font_family` / `proxmorph_font_url`: the UI text font (Inter by
  default). The variable-weight file is downloaded once, checked against
  `proxmorph_font_checksum`, and embedded into a stylesheet, so browsers load
  nothing from the internet. Set the family to `""` to go back to the default.

The APT hook re-applies the sensors patch and font link after upgrades too.

To upgrade, bump `proxmorph_version` in `roles/proxmorph/defaults/main.yml`
and run `ansible-playbook site.yml --tags proxmorph`. Other subcommands
(`status`, `default-theme <key>`, `auto-theme enable`, `uninstall`) are run on a
node with `/opt/proxmorph/install.sh`.

### `gvt_host` (hosts in `gvt_hosts`: zeus)

Enables Intel GVT-g so the iGPU is split into mediated virtual GPUs (mdev) for
VMs while the host keeps the display for AMT KVM. Adds `i915.enable_gvt=1` to
the kernel command line and loads `kvmgt` at boot. Needs a node reboot to take
effect.

After the reboot, the available types are listed under
`/sys/bus/pci/devices/0000:00:02.0/mdev_supported_types/`. On zeus (256 MB
aperture) that's `i915-GVTg_V5_4` (1 instance) and `i915-GVTg_V5_8` (2). The
k3s VM uses `V5_4` for Jellyfin Quick Sync through the `igpu` mapping in
`../hardware-mappings.tf`.

### `nut_server` (zeus) and `nut_client` (the other nodes)

The CyberPower UPS is connected to zeus over USB. zeus runs the NUT driver,
`upsd` and a primary `upsmon`; that base setup predates this playbook and
shuts zeus down at low battery.

- `nut_server` adds a secondary account (`upsmon_remote`) to
  `/etc/nut/upsd.users`. Its password is generated on zeus on the first run
  (`/etc/nut/upsmon_remote.password`) and read back on every run, so it never
  sits in the repo or `.env`.
- `nut_client` installs `nut-client` on apollo, athena, hera and poseidon and
  points `upsmon` at zeus. An `upssched` timer shuts each client down
  `nut_onbatt_shutdown_seconds` (default 300) after the UPS switches to battery,
  and cancels if power comes back. The clients finish shutting down well before
  zeus, which hosts the gateway, reaches low battery.

Check: `upsc -c cyberpower` on zeus lists the logged-in clients, and
`upsc cyberpower@192.168.1.11` on any node shows the UPS status (`OL` on mains
power, `OB` on battery).

The nodes don't power back on by themselves when mains power returns, because
the UPS never cut their power. Use AMT to power them on.

## Frigate VM

`frigate.yml` configures the `frigate` guest VM (camera recorder) and is
separate from `site.yml`, which only covers the nodes:

```sh
uvx --from ansible-core ansible-playbook frigate.yml
```

It logs in as `nverk` with the default SSH key, so unlock that first
(`ssh-add ~/.ssh/id_ed25519`). It installs Docker, formats the recordings disk
if it's blank, and runs the release pinned in
`roles/frigate/defaults/main.yml`.

Camera logins are not in the repo. Create `/opt/frigate/.env` on the VM (mode
0600, owned by root) with `FRIGATE_DOORBELL_USER` and
`FRIGATE_DOORBELL_PASSWORD`, URL-encoded because they go into stream URLs, and
`FRIGATE_MQTT_PASSWORD` (matching `MQTT_FRIGATE_PASSWORD` for Mosquitto on k3s).
Without it, the playbook's config check fails.

Pressing the doorbell raises a `doorbell` alert in Frigate. The doorbell POSTs
its webhook to the small `doorbell-ring` container on port 8080, which creates
the Frigate event. Its URL is `http://<vm>:8080/ring/<token>`, with the token
from `/opt/frigate/ring.env`. The URL is stored in the doorbell (web interface:
Settings > Surveillance > Push > For developers), so it has to be entered again
after a doorbell reset or a rebuild of the VM. To see what arrives, run
`docker logs doorbell-ring`.

Frigate is patched for this (`files/doorbell-alert.patch`): on its own it only
announces API events when they end, about a minute late, and folds a ring into
any alert already in progress. The patch must fit the pinned release exactly. To
upgrade, bump `frigate_version` and run the playbook. If the patch step fails,
Frigate keeps running the old release; redo the patch against the new
`frigate/review/maintainer.py`, or drop it if Frigate has fixed this.

Frigate publishes events over Tailscale to the Mosquitto MQTT broker on
`k3s-server-01` (`100.115.227.90:31883`) using the `frigate` login, where
`homelab-hub` subscribes to doorbell ring events to announce them on the Echo.

Face recognition downloads its models the first time Frigate starts with it
enabled, but only loads them at startup. After a rebuild, restart Frigate once
the files are in `/opt/frigate/config/model_cache/facedet`, or nobody is ever
recognized. The taught faces are in `clips/faces` on the recordings disk.

Phones reach Frigate away from home over Tailscale. The machine is shared with
family members' own Tailscale accounts, so `tailscale-ports.nft.j2` allows only
ports 8971 and 8555 on that interface; SSH works from the LAN only. Signing in
is manual after a rebuild: run
`sudo tailscale up --accept-dns=false --hostname=frigate` on the VM, disable key
expiry in the admin console, and update `frigate_tailscale_ip` if it changed.

The web UI's self-signed certificate lives in `/opt/frigate/certs`. Phone apps
remember it, so replacing it means reconnecting every phone.

Frigate's web UI writes to `/opt/frigate/config/config.yml`, so the role only
creates that file when it's missing. Later edits to `config.yml.j2` don't reach
an existing install.

## Adding a Role

Create `roles/<name>/` with `tasks/main.yml` (plus `defaults/`, `templates/`,
`handlers/` as needed) and list it in `site.yml`. Keep secrets out of the repo;
read them from environment variables loaded by direnv, as the other tooling
here does.

### `ble_bridge`

Runs the attic diffuser's Bluetooth to MQTT bridge (`apps/hub/plugins/vangogh-diffuser/bridge`)
as a systemd service. It has its own playbook, so `site.yml` doesn't start it.
Needs `pnpm` locally and `MQTT_HUB_PASSWORD` from `.env`.

Check that the node can hear the diffuser before moving the bridge there:

```sh
ssh root@192.168.1.13 'bluetoothctl --timeout 20 scan le | grep E0:24:01:B3:70:12'
```

Then stop the current bridge and deploy:

```sh
systemctl --user disable --now ble-bridge   # on hal9000
uvx --from ansible-core ansible-playbook ble_bridge.yml
```

### `matter_server` (matter-pi) and `matter_backup` (athena)

Run by `matter.yml`. The first runs the Matter server in Podman on the Raspberry Pi
and lets only `k3s-server-01` reach it. The second copies the pairing keys to the
backup server every night.

The Pi runs Raspberry Pi OS Lite and needs SSH access and `sudo` for `nverk`. Give
it a fixed IP in UniFi, and power it only with the original Raspberry Pi supply:
others have made it restart.

To use the server from another machine, open a tunnel:
`ssh -L 5580:127.0.0.1:5580 nverk@192.168.1.16`.

To restore the keys after replacing the Pi, run `matter.yml`, then on athena:

```sh
export PBS_REPOSITORY='backup@pbs!pve@localhost:main' PBS_PASSWORD_FILE=/root/backup-tokens/pve
proxmox-backup-client restore host/matter-pi matter-server.pxar /tmp/matter-restore
scp /tmp/matter-restore/matter-server.tar nverk@192.168.1.16:/tmp/
ssh nverk@192.168.1.16 'sudo systemctl stop matter-server &&
  sudo find /var/lib/matter-server -mindepth 1 -delete &&
  sudo tar -xpf /tmp/matter-server.tar -C /var/lib/matter-server &&
  sudo systemctl start matter-server && rm /tmp/matter-server.tar'
rm -r /tmp/matter-restore
```

### `backup_server` (athena) and `backup_client` (zeus)

Run by `backups.yml`. The first installs Proxmox Backup Server with its own
volume; the second adds it to the cluster and schedules the nightly job. To back
up another VM, add its ID to `backup_client_vms`.

Access tokens are created once and stay in `athena:/root/backup-tokens/`. The
`hub` token can only list backups; copy it to `BACKUP_TOKEN` in `.env`.
