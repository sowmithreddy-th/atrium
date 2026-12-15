# Clonaar Memory usage

`usage.csv` gets one row a day, written by the Usage workflow on `main`
(`.github/workflows/usage.yml`). Nothing in it identifies anyone: these are the public counts GitHub
keeps for this repository and its release files.

| Column | What it counts |
| --- | --- |
| date | The day the row was written (UTC). |
| servers_used | Downloads of `latest.json` since the row before: each server in use downloads it at most once a day for its check for a new version, so this is how many Clonaar Memory servers were used that day. Administrators can turn the check off, so it is a lower bound. |
| checks_total | All downloads of `latest.json`, from every release. |
| cloudflare_updates_total | All downloads of `clonaar-memory-cloudflare.zip` (and `atrium-cloudflare.zip`, its old name): each Cloudflare copy's weekly update downloads it once. |
| docker_installs_total | All downloads of `compose.yaml`: people starting Clonaar Memory with Docker. |
| stars, forks | This repository's stars and forks. |
| cloudflare_repo_forks | Forks of the repository the Deploy to Cloudflare button copies. Cloudflare's copies are new repositories, not forks, so this stays low. |
