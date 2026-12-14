---
"@atrium-memory/server": patch
---

`compose.yaml` now runs the published image, `ghcr.io/sowmithreddy-th/atrium`, instead of building
Atrium on your computer. To update, run `docker compose pull` and `docker compose up --detach`. To
stay on one version, set `ATRIUM_VERSION` in `.env`. Each server release carries `compose.yaml`, so a
new server needs only that one file. To build from a checkout, add `compose.build.yaml`.
