# NODE TV

A retro TV website by NODE Development.

- `checker/check.py` tests which channels from [iptv-org](https://github.com/iptv-org/iptv) can play on this website.
- It runs daily through GitHub Actions (**Actions > Check channels > Run workflow** to run it now).
- Results: `data/channels.json` (working channels) and `data/report.json` (failed ones, with the reason).

No video is stored here. Streams belong to their broadcasters.
