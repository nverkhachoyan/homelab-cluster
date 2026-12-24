# Decypharr (Real-Debrid)

Decypharr streams Real-Debrid content instead of downloading it. Sonarr and
Radarr see it as a qBittorrent download client; it adds the torrent to
Real-Debrid and creates symlinks that point into a FUSE mount of the
Real-Debrid library. Jellyfin follows the symlinks and streams on demand.

## Layout

| Path | What |
|---|---|
| `/mnt/debrid` (k3s node) | Plain host directory shared with consumers. Never a mountpoint itself |
| `/mnt/debrid/rd` | Decypharr's FUSE mount (`dfs`) of the Real-Debrid library |
| `/mnt/longhorn/media` (k3s node, mounted at `/data`) | Local symlink tree (`/data/data/debrid/<category>/` and `/data/data/media/*-debrid`) on the 100 GB data disk |
| `/mnt/longhorn/decypharr-cache` (k3s node) | Streaming read cache, 40 GB cap, on the 100 GB data disk |

Consumers (Jellyfin, Sonarr, Radarr) mount the host directory `/mnt/debrid`
read-only with `mountPropagation: HostToContainer`, at the same path, so symlink
targets resolve everywhere. Binding the parent instead of the FUSE mount means a
remount after a Decypharr restart shows up in consumers without restarting them.

## Configuration

- `config.json` is a seed: the init container copies it to the config volume on
  first start only, so web UI changes persist. It fills in the Real-Debrid key
  from the `realdebrid-secrets` Secret (`REALDEBRID_API_TOKEN` in `.env`).
- Auth is token-only. The init container creates `/app/auth.json` with a random
  token and `token_only: true`. That token is the web UI password and the
  Sonarr/Radarr download client password:

  ```sh
  kubectl -n media exec deploy/decypharr -c decypharr -- cat /app/auth.json
  ```

- The public Hearsay network is disabled (`participate`/`publish` off): it would
  publish torrent hashes and relay data from the home IP, outside the VPN.
- Decypharr runs without the VPN on purpose; Real-Debrid expects a stable IP.
- Only cached torrents are accepted (`download_uncached: false`), so Sonarr and
  Radarr move on to another release instead of waiting.

To re-seed after changing `config.json` (or rotating the API key), delete
`/app/config.json` in the pod and restart the deployment.

## Arr wiring

Configured through the Radarr, Sonarr, Jellyseerr, and Decypharr APIs (not in git, since they hold API keys):

- Radarr download client "Decypharr (Real-Debrid)": qBittorrent type, host
  `decypharr:8282`, username `decypharr`, password = Decypharr token, category
  `radarr`, untagged (default client for all movies), remove completed downloads.
- Radarr root folder `/data/data/media/movies-debrid`; Jellyfin's Movies library
  points to it.
- Radarr → Jellyfin connection (Emby/Jellyfin type) refreshes the library on
  import.
- Decypharr has Radarr registered under Settings → Arrs (`http://radarr-service:7878`
  plus Radarr's API key). Queue cleanup needs this.
- Sonarr mirrors all of the above: Decypharr client with category `sonarr`
  (untagged), root folder `/data/data/media/tv-debrid` (Jellyfin's Shows library),
  Jellyfin connection, and `http://sonarr-service:8989` registered in Decypharr.
- Jellyseerr's Radarr and Sonarr servers point to the debrid root folders
  (anime too) with no tags required.

## Blocked files (`infringing_file`)

Real-Debrid can report a torrent as cached yet refuse to generate a download link
for it (`infringing_file`, error 35, a takedown block). The symlink then points at
an unreadable file, and Decypharr's link repair re-adds the torrent in a loop.
The queue cleanup rule in `config.json` handles it: when Radarr reports "Unable to
determine if file is a sample" (it can't probe the file), Decypharr blocklists the
release and triggers a new search, which picks a different release.

## Access

The web UI is cluster-internal:

```sh
kubectl -n media port-forward svc/decypharr 8282:8282
```

Then open http://localhost:8282 and log in with the token.

## Gotchas

- `enableServiceLinks: false` is required: the Service is named `decypharr`, so
  Kubernetes would inject `DECYPHARR_PORT=tcp://...`, which Decypharr reads as
  its own port setting.
- The pod is privileged (FUSE and `Bidirectional` mount propagation). Consumers
  are not.
- The API's delete parameter is `hashes`, not `hash` as the upstream docs say.
