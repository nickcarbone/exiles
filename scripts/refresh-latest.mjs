// Finds the newest programme file for stations whose file names can't be worked out from the date.
// Writes data/latest.json. Leaves the last good entry alone if anything looks wrong.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = "data/latest.json", UA = "Exiles programme check (github.com/nickcarbone/exiles)";
const get = async u => { const r = await fetch(u, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`HTTP ${r.status} from ${u}`); return r.text(); };

const finders = {
  async "free-north-korea-radio"() {
    const site = "https://www.fnkradio.com", board = await get(`${site}/bbs/board.php?bo_table=radio`);
    const id = Math.max(...[...board.matchAll(/wr_id=(\d+)/g)].map(m => +m[1]));
    if (!Number.isFinite(id)) throw new Error("no posts on the board");
    const post = await get(`${site}/bbs/board.php?bo_table=radio&wr_id=${id}`);
    const file = /\/data\/file\/radio\/[\w.-]+\.mp3/.exec(post)?.[0], d = /(20\d\d)[.년]\s*(\d{1,2})[.월]\s*(\d{1,2})/.exec(post.replace(/<[^>]+>/g, " "));
    if (!file || !d) throw new Error("no file or date in the newest post");
    return { url: site + file, day: `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` };
  },
};

const now = JSON.parse(readFileSync(FILE, "utf8")); let failed = false;
for (const [id, find] of Object.entries(finders)) {
  try {
    const l = await find(), r = await fetch(l.url, { method: "HEAD", headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok || !/^audio\//.test(r.headers.get("content-type") || "")) throw new Error(`the file answered ${r.status} ${r.headers.get("content-type")}`);
    if (l.day < (now[id]?.day || "")) throw new Error(`found ${l.day}, older than ${now[id].day}`);
    now[id] = l; console.log(`${id}: ${l.day}`);
  } catch (e) { failed = true; console.error(`${id}: ${e.message}. Keeping ${now[id]?.day}.`); }
}
writeFileSync(FILE, JSON.stringify(now, null, 1) + "\n");
process.exit(failed ? 1 : 0);
