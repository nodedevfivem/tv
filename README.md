# NODE TV

A retro TV website by NODE Development.

- **Website:** `index.html`, `app.js` (TV), `account.js` (sign in, home, watch time), `admin.js` (admin panel)
- **Backend:** `worker/` is a Cloudflare Worker with a D1 database
- **Channels:** `checker/check.py` tests [iptv-org](https://github.com/iptv-org/iptv) channels every day. Results are in `data/`.
- **Deploy:** automatic on every push. Needs two repository secrets: `CLOUDFLARE_API_TOKEN` and `SETUP_CODE`.

No video is stored here. Streams belong to their broadcasters.
