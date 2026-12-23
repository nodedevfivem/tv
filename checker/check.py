"""NODE TV channel checker.
Reads the iptv-org lists, tests every stream the way a browser on our site would,
and writes data/channels.json (what viewers can watch) and data/report.json."""
import asyncio, collections, csv, io, json, os, re, sys, time
from pathlib import Path
from urllib.parse import urljoin
import aiohttp

ORIGIN = os.environ.get("SITE_ORIGIN", "https://node-tv.nodedevelopmentfivem.workers.dev")
STREAMS = Path(os.environ.get("STREAMS_DIR", "iptv/streams"))
DB = os.environ.get("DB_DIR", "database/data")
OUT = Path(os.environ.get("OUT_DIR", "data"))
LIMIT = int(os.environ.get("CONCURRENCY", "120"))
ALLOW_HTTP = os.environ.get("ALLOW_HTTP") == "1"      # only for the local test
HIDE = re.compile("|".join(l.strip() for l in Path(__file__).with_name("hide.txt").read_text("utf8").splitlines() if l.strip() and l[0] != "#"))
KEEP_FAILS = 2                                        # drop a channel after this many failed checks in a row
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"


class Bad(Exception):
    """Why a stream can't be used."""


def table(name):
    return list(csv.DictReader(io.StringIO(Path(DB, name).read_text(encoding="utf8"))))


def quality(label):
    m = re.search(r"\((\d{3,4})[pi]\)", label)
    return int(m[1]) if m else 0


def read_streams():
    """channel id -> list of streams, best quality first, minus what a website can never play."""
    info = {c["id"]: c for c in table("channels.csv")}
    blocked = {b["channel"] for b in table("blocklist.csv")}
    out, why = collections.defaultdict(list), collections.Counter()
    for f in sorted(STREAMS.glob("*.m3u")):
        label, special = None, False
        for line in f.read_text(encoding="utf8").splitlines():
            line = line.strip()
            if line.startswith("#EXTINF"):
                label, special = line, False
            elif line.startswith("#EXTVLCOPT"):
                special = True
            elif line and not line.startswith("#") and label:
                m = re.search(r'tvg-id="([^"@]*)', label)
                c = info.get(m[1] if m else "")
                if not c: why["not in the channel database"] += 1
                elif c["is_nsfw"] == "TRUE" or c["id"] in blocked: why["adult or takedown list"] += 1
                elif HIDE.match(c["id"]) and "Pluto TV" not in c["network"]: why["hidden pay-TV"] += 1
                elif c["closed"]: why["channel has closed"] += 1
                elif special: why["needs a special player"] += 1
                elif not line.startswith("https://") and not ALLOW_HTTP: why["insecure http link"] += 1
                elif ".m3u8" not in line.lower(): why["not a web video format"] += 1
                else: out[c["id"]].append((quality(label), line, "Geo-blocked" in label))
                label = None
    for v in out.values():
        v.sort(key=lambda s: (s[2], -s[0]))
    return info, out, why


async def get(s, url, limit):
    """Fetch like a browser would: secure all the way, and the server must allow other websites."""
    if not url.startswith("https://") and not ALLOW_HTTP:
        raise Bad("insecure http inside the stream")
    async with s.get(url) as r:
        for h in (*r.history, r):
            if h.url.scheme != "https" and not ALLOW_HTTP: raise Bad("insecure http inside the stream")
        if r.status in (401, 403, 451): raise Bad("refused, maybe country-locked")
        if r.status >= 400: raise Bad("offline")
        for h in (*r.history, r):
            if h.headers.get("Access-Control-Allow-Origin", "").strip() not in ("*", ORIGIN):
                raise Bad("not allowed on other websites")
        buf = b""
        async for part in r.content.iter_chunked(16384):
            buf += part
            if len(buf) >= limit: break
        return buf, str(r.url)


async def playlist(s, url):
    raw, base = await get(s, url, 2_000_000)
    text = raw.decode("utf8", "replace").lstrip("\ufeff \r\n")
    if not text.startswith("#EXTM3U"): raise Bad("not a video playlist")
    return text, base


async def test(s, url):
    text, base = await playlist(s, url)
    if "#EXT-X-STREAM-INF" in text:
        found = re.findall(r"#EXT-X-STREAM-INF:([^\r\n]*)[\r\n]+(?:#[^\r\n]*[\r\n]+)*([^#\r\n][^\r\n]*)", text)
        ok = [(int((re.search(r"(?<!-)BANDWIDTH=(\d+)", a) or [0, 0])[1]), u.strip()) for a, u in found
              if not re.search(r'CODECS="[^"]*(hvc1|hev1|dvh1)', a)]
        if not found: raise Bad("not a video playlist")
        if not ok: raise Bad("video type most browsers can't play")
        text, base = await playlist(s, urljoin(base, min(ok)[1]))
    if re.search(r"METHOD=SAMPLE-AES", text): raise Bad("copy-protected")
    key = re.search(r'#EXT-X-KEY:METHOD=AES-128[^\r\n]*URI="([^"]+)"', text)
    if key: await get(s, urljoin(base, key[1]), 16)
    if "#EXT-X-ENDLIST" in text: raise Bad("a recording, not live")
    seg = [l.strip() for l in text.splitlines() if l.strip() and not l.startswith("#")]
    if not seg: raise Bad("no video in the stream")
    data, _ = await get(s, urljoin(base, seg[-1]), 2048)
    if len(data) < 188 or data.lstrip()[:1] == b"<": raise Bad("no video in the stream")


async def check_channel(s, gate, streams):
    first = None
    for q, url, geo in streams[:4]:
        async with gate:
            try:
                await asyncio.wait_for(test(s, url), 25)
                return q, url, None
            except Bad as e: reason = str(e)
            except asyncio.TimeoutError: reason = "too slow or offline"
            except (aiohttp.ClientError, OSError, ValueError): reason = "offline"
        first = first or reason
    return 0, None, first


async def main():
    t0 = time.time()
    info, streams, why = read_streams()
    OUT.mkdir(exist_ok=True)
    old = OUT / "channels.json"
    prev = {c["id"]: c for c in json.loads(old.read_text("utf8"))["channels"]} if old.exists() else {}
    gate = asyncio.Semaphore(LIMIT)
    conn = aiohttp.TCPConnector(limit=LIMIT * 2, limit_per_host=8)
    head = {"User-Agent": UA, "Origin": ORIGIN, "Referer": ORIGIN + "/"}
    async with aiohttp.ClientSession(connector=conn, headers=head, max_line_size=32768, max_field_size=32768,
                                     timeout=aiohttp.ClientTimeout(total=15, connect=8)) as s:
        ids = sorted(streams)
        res = await asyncio.gather(*(check_channel(s, gate, streams[i]) for i in ids))
    good, bad, reasons = [], [], collections.Counter()
    for i, (q, url, reason) in zip(ids, res):
        c, fails = info[i], 0
        if not url:
            reasons[reason] += 1
            bad.append({"id": i, "name": c["name"], "country": c["country"], "why": reason})
            p = prev.get(i)
            still = p and any(p["url"] == x[1] for x in streams[i])
            fails = p.get("fails", 0) + 1 if still else KEEP_FAILS
            if fails >= KEEP_FAILS: continue
            q, url = p["q"], p["url"]
        row = {"id": i, "name": c["name"], "country": c["country"], "cat": [x for x in c["categories"].split(";") if x] or ["general"], "q": q, "url": url}
        if fails: row["fails"] = fails
        good.append(row)
    # A bad network day must not empty the TV.
    if prev and len(good) < len(prev) * 0.4:
        sys.exit(f"Only {len(good)} of {len(prev)} channels passed. Keeping the old list.")
    good.sort(key=lambda c: (c["country"], c["name"].lower()))
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    names = {r["code"]: r["name"] for r in table("countries.csv")}
    used = {c["country"] for c in good}
    def rows(items): return "[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in items) + "\n]"
    old.write_text(f'{{"checked":"{stamp}","countries":{json.dumps({k: names.get(k, k) for k in sorted(used)}, ensure_ascii=False)},"channels":{rows(good)}}}\n', "utf8")
    summary = {"checked": stamp, "tested": len(ids), "working": len(good), "skipped_before_test": dict(why.most_common()), "failed": dict(reasons.most_common())}
    (OUT / "report.json").write_text(f'{{"summary":{json.dumps(summary, indent=1)},"failed":{rows(bad)}}}\n', "utf8")
    top = collections.Counter(c["country"] for c in good).most_common(15)
    md = f"## NODE TV channel check\n\n**{len(good)} of {len(ids)}** channels play on the website ({time.time()-t0:.0f}s).\n\nPhilippines: **{sum(c['country']=='PH' for c in good)}**\n\n| Reason | Channels |\n|---|---|\n"
    md += "".join(f"| {k} | {v} |\n" for k, v in reasons.most_common()) + "\n| Country | Working |\n|---|---|\n" + "".join(f"| {names.get(k,k)} | {v} |\n" for k, v in top)
    print(md)
    if os.environ.get("GITHUB_STEP_SUMMARY"): Path(os.environ["GITHUB_STEP_SUMMARY"]).write_text(md, "utf8")


if __name__ == "__main__":
    asyncio.run(main())
