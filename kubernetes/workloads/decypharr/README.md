# Decypharr (Real-Debrid)

Decypharr streams Real-Debrid content instead of downloading it. Sonarr and
Radarr see it as a qBittorrent download client; it adds the torrent to
Real-Debrid and creates symlinks that point into a FUSE mount of the
Real-Debrid library. Jellyfin follows the symlinks and streams on demand.

qBittorrent (with its VPN) stays in place for titles you want to keep locally.

## Layout

| Path | What |
|---|---|
| `/mnt/debrid` (k3s node) | Plain host directory shared with consumers. Never a mountpoint itself |
| `/mnt/debrid/rd` | Decypharr's FUSE mount (`dfs`) of the Real-Debrid library |
| `/data/data/debrid/<category>/` | Symlinks for Sonarr/Radarr to import (NFS media volume) |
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

Configured through the Radarr and Decypharr APIs (not in git, since they hold API keys):

- Radarr tags `local` and `debrid`. **Every** download client has a tag: a client
  with no tag serves every title, which would break the routing. Existing movies
  were tagged `local`; new titles need one of the two tags or no client applies.
- Radarr download client "Decypharr (Real-Debrid)": qBittorrent type, host
  `decypharr:8282`, username `decypharr`, password = Decypharr token, category
  `radarr`, tag `debrid`, remove completed downloads.
- Radarr root folder `/data/data/media/movies-debrid`; Jellyfin's Movies library
  includes it next to `/data/data/media/movies`. After adding a library folder,
  run a full library scan once so Jellyfin registers it.
- Radarr → Jellyfin connection (Emby/Jellyfin type) refreshes the library on
  import, since real-time monitoring doesn't work over NFS.
- Decypharr has Radarr registered under Settings → Arrs (`http://radarr-service:7878`
  plus Radarr's API key). Queue cleanup needs this.
- Sonarr mirrors all of the above: tags `local`/`debrid` (existing series tagged
  `local`), Decypharr client with category `sonarr`, root folder
  `/data/data/media/tv-debrid` (added to Jellyfin's Shows library), Jellyfin
  connection, and `http://sonarr-service:8989` registered in Decypharr.
- Jellyseerr's Radarr and Sonarr servers default to the debrid root folders and
  the `debrid` tag (anime too), so requests stream from Real-Debrid by default.

### Choosing local vs Real-Debrid per title

- New requests through Jellyseerr go to Real-Debrid.
- Adding a title directly in Radarr/Sonarr: pick the root folder **and** tag
  together: `movies`/`tv` + `local` (qBittorrent) or `movies-debrid`/`tv-debrid`
  + `debrid` (Decypharr). A title with neither tag has no download client.
- To keep a streamed title locally: change its tag to `local`, move it to the
  local root folder, and search again; qBittorrent downloads a real copy.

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
