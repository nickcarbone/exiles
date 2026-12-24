// Probes every playable stream in data/stations.json (kinds "hls" and "audio") and the programme files in data/channels.json.
// Adapted from nickcarbone/receiver. A stream only fails after three attempts,
// because big CDNs occasionally return a one-off error from a single node.
// Writes stream-report.md and exits 1 if anything is down.
//   node scripts/check-streams.mjs                 streams only
//   node scripts/check-streams.mjs --pages         also station pages (HTTP 200)
//   node scripts/check-streams.mjs other.json      use a different data file
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const withPages = args.includes("--pages");
const file = args.find(a => !a.startsWith("--")) || "data/stations.json";
const UA = "Exiles stream check (github.com/nickcarbone/exiles)";
const TIMEOUT = 15000, ATTEMPTS = 3;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const rows = JSON.parse(readFileSync(file, "utf8")).flatMap(s => s.hear
  .filter(h => ["hls", "audio"].includes(h.kind) || (withPages && h.kind === "page" && !h.refuses_robots))
  .map(h => ({ name: s.name, id: s.id, verified: s.verified, kind: h.kind, label: h.label, url: h.url })));

// Programme files have the date in their name. One published in the last five days counts as working.
if (file === "data/stations.json") {
  const latest = JSON.parse(readFileSync("data/latest.json", "utf8")), two = n => String(n).padStart(2, "0");
  for (const c of JSON.parse(readFileSync("data/channels.json", "utf8")).filter(c => c.programme)) {
    const p = c.programme, urls = [];
    if (p.latest) { const l = latest[p.latest]; if (Date.now() - Date.parse(l.day) < 6 * 864e5) urls.push(l.url); }
    else for (let i = 0; i < 6; i++) for (const t of p.times) {
      const d = new Date(Date.now() - i * 864e5);
      urls.push(p.url.replaceAll("{YYYY}", d.getUTCFullYear()).replaceAll("{MM}", two(d.getUTCMonth() + 1)).replaceAll("{DD}", two(d.getUTCDate())).replaceAll("{T}", t));
    }
    rows.push({ name: c.name || c.id, id: c.id, verified: "", kind: "programme", label: "Programme", url: p.url || `data/latest.json, ${latest[p.latest].day}`, urls });
  }
}

async function get(url, limit) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "user-agent": UA } });
    const type = (r.headers.get("content-type") || "").toLowerCase();
    const chunks = []; let bytes = 0;
    if (r.ok && r.body && limit) {
      const reader = r.body.getReader();
      while (bytes < limit) { const { value, done } = await reader.read(); if (done) break; chunks.push(value); bytes += value.length; }
    }
    ctl.abort();
    return { status: r.status, ok: r.ok, type, bytes, url: r.url, text: () => Buffer.concat(chunks).toString("utf8") };
  } finally { clearTimeout(timer); }
}

async function playlist(url, depth = 0) {
  const r = await get(url, 512 * 1024);
  if (!r.ok) return `HTTP ${r.status}`;
  const text = r.text();
  if (!text.trimStart().startsWith("#EXTM3U")) return "playlist without #EXTM3U";
  const uris = text.split(/\r?\n/).filter(l => l && !l.startsWith("#"));
  if (text.includes("#EXT-X-STREAM-INF")) {
    if (depth) return "variant is itself a master playlist";
    return uris.length ? playlist(new URL(uris[0], r.url).href, 1) : "master playlist lists no variants";
  }
  if (!uris.length) return "playlist lists no segments";
  if (text.includes("#EXT-X-ENDLIST")) return "recording, not a live stream";
  return null;
}

async function probeOnce({ kind, url, urls }) {
  try {
    if (kind === "programme") {
      for (const u of urls) { const r = await get(u, 8192); if (r.ok && /^audio\//.test(r.type) && r.bytes >= 2048) return null; }
      return "no programme file from the last five days";
    }
    if (kind === "hls") return await playlist(url);
    if (kind === "page") { const r = await get(url, 0); return r.status === 200 ? null : `HTTP ${r.status}`; }
    const r = await get(url, 8192);
    if (!r.ok) return `HTTP ${r.status}`;
    if (!/^audio\/|application\/ogg|application\/octet-stream/.test(r.type)) return `unexpected content-type "${r.type}"`;
    return r.bytes < 2048 ? `only ${r.bytes} bytes` : null;
  } catch (e) { return e.name === "AbortError" ? "timed out" : (e.cause?.code || e.message); }
}

async function probe(row) {
  let err;
  for (let i = 0; i < ATTEMPTS; i++) {
    err = await probeOnce(row);
    if (!err) return { ...row, ok: true };
    if (i < ATTEMPTS - 1) await sleep(3000 * (i + 1));
  }
  return { ...row, ok: false, err };
}

if (!rows.length) { console.error(`No streams found in ${file}.`); process.exit(1); }
const results = [];
for (let i = 0; i < rows.length; i += 8) results.push(...await Promise.all(rows.slice(i, i + 8).map(probe)));
const bad = results.filter(r => !r.ok);
const report = [
  `Checked ${results.length} ${withPages ? "streams and pages" : "streams"} on ${new Date().toISOString().slice(0, 10)}. ${bad.length} failing after ${ATTEMPTS} attempts each.`,
  "",
  ...(bad.length ? ["| Station | Kind | Failure | URL | Last verified |", "|---|---|---|---|---|",
    ...bad.map(b => `| ${b.name} (\`${b.id}\`) | ${b.kind} | ${b.err} | ${b.url} | ${b.verified} |`),
    "", "Re-check the station, edit `data/stations.json` or `data/channels.json`, run `node build.mjs` and commit the data with `index.html` and `story.html`."] : ["Everything answered."]),
].join("\n");
writeFileSync("stream-report.md", report + "\n");
console.log(report);
process.exit(bad.length ? 1 : 0);
