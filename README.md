# Clonaar Memory usage

`usage.csv` gets one row a day, written by the Usage workflow on `main`
(`.github/workflows/usage.yml`). Nothing in it identifies anyone: these are the public counts GitHub
keeps for this repository and its release files.

| Column | What it counts |
| --- | --- |
| date | The day the row was written (UTC). |
| servers_used | Downloads of `latest.json` since the row before: each server in use downloads it at most once a day for its check for a new version, so this is how many Clonaar Memory servers were used that day. Administrators can turn the check off, so it is a lower bound. |
| checks_total | All downloads of `latest.json`, from every release. |
| cloudflare_updates_total | All downloads of `clonaar-memory-cloudflare.zip`: each Cloudflare copy's weekly update downloads it once. |
| docker_installs_total | All downloads of `compose.yaml`: people starting Clonaar Memory with Docker. |
| stars, forks | This repository's stars and forks. |
| cloudflare_repo_forks | Forks of the repository the Deploy to Cloudflare button copies. Cloudflare's copies are new repositories, not forks, so this stays low. |
| npm_filter_day, npm_client_day | npm downloads of `@clonaar/filter` and `@clonaar/client` on the day before the row's date. npm counts every download, robots and mirrors included. |
| pypi_day | PyPI downloads of `clonaar-memory` the day before, without known mirrors (pypistats.org). |
| pypi_day_with_os | The part of pypi_day that reported an operating system. `pip` always reports one, so this is the closer count of people. |
| hf_dataset_downloads_total, hf_dataset_likes | The Memory Sharing Benchmark on Hugging Face: all-time downloads and likes. |

A column left empty means its source did not answer that day. Rows written before a column existed are empty in it.
