// Renders index.html from data/. No dependencies, no network.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(join(root, f), "utf8");
const json = f => JSON.parse(read(f));
const REPO = "https://github.com/nickcarbone/exiles";

const stations = json("data/stations.json");
const timeline = json("data/timeline.json");
const excluded = json("data/excluded.json");
const changelog = json("data/changelog.json");
const season = json("data/season.json");

/* ---------- vocabulary ---------- */
const STATUS = { onair: ["●", "On air"], partial: ["◐", "Partially on air"], offair: ["○", "Off the air"], unknown: ["?", "Not confirmed"] };
const FUNDER = ["us-gov", "state-broadcaster", "party-or-movement", "diaspora", "donor", "private", "mixed", "unknown"];
const KIND = ["hls", "audio", "youtube", "page", "app", "shortwave", "satellite"];
const INSTRUMENT = {
  licence: "Licence refused or revoked", accreditation: "Accreditation refused", block: "Blocked online", jam: "Signal jammed", criminal: "Prosecution",
  undesirable: "Designated “undesirable”", extremist: "Designated “extremist”", terrorist: "Designated “terrorist”",
  hostile: "Listed as “hostile”", "cooperation-ban": "Ban on cooperating or watching", assets: "Asset seizure",
  closure: "Closed by order", carriage: "Removed from transmitters", ban: "Banned outright", other: "Other pressure",
};
const MEDIUM = { shortwave: "Shortwave", "medium-wave": "Medium wave", "satellite-tv": "Satellite TV", "satellite-radio": "Satellite radio", tv: "Television", web: "Online" };
const REGION = {
  russia: "Russia, Belarus and Azerbaijan", iran: "Iran", afghanistan: "Afghanistan", "east-asia": "China, Korea and Myanmar",
  africa: "Sudan, South Sudan and Eritrea", cuba: "Cuba", comparison: "Not exiles, same instruments", general: "Several countries",
};
const COUNTRY = { RU: "Russia", BY: "Belarus", AZ: "Azerbaijan", IR: "Iran", AF: "Afghanistan", CN: "China", KP: "North Korea", MM: "Myanmar", SD: "Sudan", SS: "South Sudan", ER: "Eritrea", CU: "Cuba", HU: "Hungary", QA: "Qatar", NL: "the Netherlands", DE: "Germany", CZ: "Czech Republic", PL: "Poland", GB: "UK", US: "US", NO: "Norway", KR: "South Korea", FR: "France" };
const BANDS = [["49 m", 5.9, 6.2], ["41 m", 7.2, 7.45], ["31 m", 9.4, 9.9], ["25 m", 11.6, 12.1], ["22 m", 13.57, 13.87], ["19 m", 15.1, 15.83], ["16 m", 17.48, 17.9], ["13 m", 21.45, 21.85]];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BANNED = /\bregimes?\b|\bfree world\b|\bthe West\b|\bWestern values\b/;

/* ---------- validation: a station that fails stops the build ---------- */
const errors = [];
const ids = new Set();
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const isUrl = u => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
for (const s of stations) {
  const bad = m => errors.push(`${s.id || "(no id)"}: ${m}`);
  if (!/^[a-z0-9-]+$/.test(s.id || "")) bad("id is missing or malformed");
  if (ids.has(s.id)) bad("duplicate id");
  ids.add(s.id);
  for (const k of ["name", "group", "region", "home", "profile"]) if (!s[k]) bad(`${k} is missing`);
  if (!REGION[s.region]) bad(`unknown region "${s.region}"`);
  if (!s.funder_note?.trim()) bad("funder_note is missing");
  if (!FUNDER.includes(s.funder)) bad(`unknown funder "${s.funder}"`);
  if (!STATUS[s.status]) bad(`unknown status "${s.status}"`);
  if (!isDate(s.verified)) bad("verified must be YYYY-MM-DD");
  if (!s.sources?.length || !s.sources.every(isUrl)) bad("needs at least one valid source URL");
  if (s.sources?.some(u => /wikipedia\.org/.test(u))) bad("Wikipedia can’t be a published source");
  if (!s.restrictions?.length && !s.restriction_note) bad("needs restrictions, or a restriction_note saying none was found");
  for (const r of s.restrictions || []) {
    if (!INSTRUMENT[r.instrument]) bad(`unknown instrument "${r.instrument}"`);
    if (!r.by || !r.date || !r.detail) bad("each restriction needs by, date and detail");
    if (!isUrl(r.source)) bad("each restriction needs a source URL");
  }
  if (!s.hear?.length) bad("hear is empty");
  for (const h of s.hear || []) {
    if (!KIND.includes(h.kind)) bad(`unknown hear kind "${h.kind}"`);
    if (["hls", "audio"].includes(h.kind) && !/^https:\/\//.test(h.url || "")) bad(`${h.label}: only https streams can play in the page`);
    if (["page", "youtube", "app"].includes(h.kind) && !isUrl(h.url)) bad(`${h.label}: needs a URL`);
    for (const t of h.slots || []) if (!t.khz?.every(Number.isFinite) || !(t.utc === "Varies" || /^\d\d:\d\d–\d\d:\d\d(, \d\d:\d\d–\d\d:\d\d)*$/.test(t.utc)) || !t.site) bad(`${h.label}: each slot needs khz, utc (HH:MM–HH:MM) and site`);
    if (["shortwave", "satellite"].includes(h.kind) && (!h.detail || !isDate(h.verified))) bad(`${h.label}: needs detail and its own verified date`);
  }
  if ((s.medium || []).some(m => !MEDIUM[m])) bad("unknown medium");
  const copy = [s.profile, s.funder_note, s.status_note, s.why_here, ...(s.restrictions || []).map(r => r.detail)].join(" ");
  if (BANNED.test(copy)) bad(`house style: "${copy.match(BANNED)[0]}"`);
}
for (const f of ["data/essay.html", "data/guide.html"]) {
  const text = read(f).replace(/<[^>]*>/g, " ");
  if (BANNED.test(text)) errors.push(`${f}: house style: "${text.match(BANNED)[0]}"`);
}
if (errors.length) {
  console.error(`Build stopped. ${errors.length} problem${errors.length > 1 ? "s" : ""}:\n  ` + errors.join("\n  "));
  process.exit(1);
}

/* ---------- helpers ---------- */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const date = d => {
  const m = /^(by )?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(d);
  if (!m) return d === "standing" ? "Continuing" : d;
  return (m[1] ? "By " : "") + [m[4] && +m[4], m[3] && MONTHS[m[3] - 1], m[2]].filter(Boolean).join(" ");
};
const ext = (url, text, cls = "") => `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" rel="noopener noreferrer">${text}</a>`;
const host = u => new URL(u).hostname.replace(/^www\./, "");
const names = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1);
const words = n => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] ?? String(n);
const band = khz => BANDS.find(([, a, b]) => khz / 1000 >= a - .3 && khz / 1000 <= b + .3)?.[0];

const desk = stations.filter(s => s.group === "desk");
const comparison = stations.filter(s => s.group === "comparison");
const sw = stations.map(s => ({ s, items: s.hear.filter(h => h.kind === "shortwave" && h.slots?.length).flatMap(h => h.slots) })).filter(x => x.items.length);
const verifiedDates = stations.map(s => s.verified).sort();
const verifiedLine = verifiedDates[0] === verifiedDates.at(-1) ? `Desk verified ${date(verifiedDates[0])}` : `Entries verified between ${date(verifiedDates[0])} and ${date(verifiedDates.at(-1))}`;

/* ---------- frequency strip ---------- */
const LO = 5.5, HI = 22;
const x = mhz => ((mhz - LO) / (HI - LO) * 100).toFixed(2) + "%";
const strip = sw.length < 8 ? "" : `
<section class="strip" aria-labelledby="strip-h">
  <h2 id="strip-h">On shortwave this winter</h2>
  <div class="dial" id="dial">
    <div class="row ruler" aria-hidden="true"><span></span><div class="track">${[6, 8, 10, 12, 14, 16, 18, 20, 22].map(m => `<i class="tick" style="left:${x(m)}"><b>${m}</b></i>`).join("")}</div></div>
    ${sw.map(({ s, items }) => `<div class="row"><a href="#${s.id}">${esc(s.name)}</a><div class="track" role="img" aria-label="${esc(items.flatMap(h => h.khz).sort((a, b) => a - b).join(", "))} kilohertz">${items.flatMap(h => h.khz.map(k => `<i class="mark" style="left:${x(k / 1000)}" data-utc="${esc(h.utc)}"${h.days ? ` data-days="${h.days.join("")}"` : ""} title="${k} kHz, ${/^\d/.test(h.utc) ? esc(h.utc) + " UTC" : "hours vary"}"></i>`)).join("")}</div></div>`).join("\n    ")}
  </div>
  <p class="note"><span id="dial-now">Each mark is a frequency in megahertz on which the station is scheduled.</span> Schedules are for season ${season.code}, which ends on ${date(season.ends)}. <a href="#schedule">Hours and sites are in the guide.</a></p>
</section>`;

/* ---------- cards ---------- */
const basedText = b => b.note || [b.city, COUNTRY[b.country]].filter(Boolean).join(", ");
const homeText = s => s.home_label || COUNTRY[s.home];
const pageOf = s => (s.hear.find(h => h.kind === "page") || s.hear.find(h => h.url))?.url || s.sources[0];
const srcLabel = u => {
  const h = host(u), p = new URL(u).pathname;
  const d = /\/(20\d\d)\/(\d\d)(?:\/|$)/.exec(p);
  return h + (d ? `, ${MONTHS[d[2] - 1]} ${d[1]}` : "");
};
const sourceList = urls => {
  const by = new Map();
  for (const u of urls) by.set(host(u), [...(by.get(host(u)) || []), u]);
  return [...by].map(([h, us]) => us.length === 1 ? ext(us[0], esc(h)) : `${esc(h)} ${us.map((u, i) => ext(u, `<span class="vh">${esc(h)} </span>${i + 1}`, "n")).join(" ")}`).join("; ");
};
const card = s => {
  const play = s.hear.filter(h => ["hls", "audio"].includes(h.kind));
  const links = s.hear.filter(h => ["page", "youtube", "app"].includes(h.kind));
  const air = s.hear.filter(h => ["shortwave", "satellite"].includes(h.kind));
  const bands = [...new Set(air.flatMap(h => (h.slots || []).flatMap(t => t.khz)).map(band).filter(Boolean))];
  const [icon, label] = STATUS[s.status];
  const sources = [...new Set([...s.restrictions.map(r => r.source), ...s.sources])];
  return `
<article class="card" id="${s.id}" tabindex="-1" data-region="${s.region}" data-status="${s.status}" data-medium="${s.medium.join(" ")}" data-bands="${bands.map(b => b.replace(" ", "")).join(" ")}" data-play="${play.length ? 1 : 0}">
  <header>
    <h4>${esc(s.name)}</h4>
    ${s.aka.length ? `<p class="aka">${s.aka.map(a => `<bdi>${esc(a)}</bdi>`).join(", ")}</p>` : ""}
    <p class="route"><span>For</span> ${esc(homeText(s))}<br><span>Made in</span> ${esc(basedText(s.based))}</p>
    ${s.parent ? `<p class="parent">Part of <a href="#rfe-rl">${esc(s.parent)}</a></p>` : ""}
    <div class="listen">
      ${play.map(h => `<button type="button" class="play" hidden data-id="${s.id}" data-name="${esc(s.name)}" data-kind="${h.kind}" data-url="${esc(h.url)}" data-label="${esc(h.label)}" data-page="${esc(pageOf(s))}"><span aria-hidden="true">▶</span> Play ${esc(h.label.replace(/^Live /, "live "))}<span class="vh"> from ${esc(s.name)}</span></button>`).join("\n      ")}
      ${links.map(h => ext(h.url, esc(h.label), "go")).join("\n      ")}
    </div>
    ${play.length ? "" : `<p class="why">${s.status === "offair" ? "There is nothing live to play." : "No stream we could confirm for this page. Use the station’s own links."}</p>`}
  </header>
  <div class="body">
    ${s.why_here ? `<p class="whyhere">${esc(s.why_here)}</p>` : ""}
    <p class="profile">${esc(s.profile)}</p>
    <dl>
      <dt>Who pays</dt><dd>${esc(s.funder_note)}</dd>
      <dt>What was done to it</dt><dd>${s.restrictions.length ? `<ul class="acts">${s.restrictions.map(r => `<li><strong>${esc(INSTRUMENT[r.instrument])}</strong>, ${esc(date(r.date).replace(/^By /, "by ").replace("Continuing", "continuing"))}. <span class="by">${esc(r.by)}.</span> ${esc(r.detail)} ${ext(r.source, "Source<span class=\"vh\">: " + esc(srcLabel(r.source)) + "</span>")}</li>`).join("")}</ul>` : esc(s.restriction_note)}</dd>
      <dt>Carried by</dt><dd>${s.medium.map(m => MEDIUM[m]).join(", ")}. In ${names(s.languages.map(esc))}.</dd>
      <dt>Status</dt><dd><span class="status ${s.status}"><span aria-hidden="true">${icon}</span> ${label}</span> ${esc(s.status_note)}</dd>
      ${air.length ? `<dt>Over the air</dt><dd><ul class="air">${air.map(h => `<li><strong>${esc(h.label)}.</strong> <span class="num">${esc(h.detail)}</span> <span class="chk">Checked ${date(h.verified)}.</span></li>`).join("")}</ul></dd>` : ""}
    </dl>
    <p class="foot"><strong>Verified ${date(s.verified)}</strong> from ${sourceList(sources)}.</p>
  </div>
</article>`;
};
const regions = Object.keys(REGION).filter(r => desk.some(s => s.region === r));
const deskHtml = regions.map(r => `<section class="group" data-group><h3>${REGION[r]}</h3>${desk.filter(s => s.region === r).map(card).join("")}</section>`).join("\n")
  + `\n<section class="group" data-group><h3>${REGION.comparison}</h3><p class="intro">These two aren’t in exile. They are here because the same instruments were used on them.</p>${comparison.map(card).join("")}</section>`;

const opt = (v, t) => `<option value="${v}">${t}</option>`;
const filters = `
<form class="filters" id="filters" hidden>
  <label>Aimed at <select name="region">${opt("", "Everywhere")}${[...regions, "comparison"].map(r => opt(r, REGION[r])).join("")}</select></label>
  <label>Carried by <select name="medium">${opt("", "Any medium")}${Object.entries(MEDIUM).filter(([k]) => stations.some(s => s.medium.includes(k))).map(([k, v]) => opt(k, v)).join("")}</select></label>
  <label>Shortwave band <select name="bands">${opt("", "Any band")}${BANDS.filter(([n]) => sw.some(q => q.items.some(h => h.khz.some(k => band(k) === n)))).map(([n, a, b]) => opt(n.replace(" ", ""), `${n}, near ${a.toFixed(1)}–${b.toFixed(1)} MHz`)).join("")}</select></label>
  <label>Status <select name="status">${opt("", "Any status")}${Object.entries(STATUS).map(([k, [, v]]) => opt(k, v)).join("")}</select></label>
  <label class="check"><input type="checkbox" name="play" value="1"> Plays on this page</label>
  <button type="reset">Clear filters</button>
  <p id="count" role="status"></p>
</form>`;

/* ---------- guide tables ---------- */
const bandTable = `<div class="scroll"><table><caption>The main shortwave broadcasting bands. Stations also use frequencies just outside them.</caption><thead><tr><th scope="col">Band</th><th scope="col">MHz</th><th scope="col">Usually best</th><th scope="col">On this desk</th></tr></thead><tbody>${BANDS.map(([n, a, b], i) => {
  const who = [...new Set(sw.filter(q => q.items.some(h => h.khz.some(k => band(k) === n))).map(q => q.s.name))];
  return `<tr><th scope="row">${n}</th><td class="num">${a.toFixed(2)}–${b.toFixed(2)}</td><td>${i < 2 ? "Night" : i < 4 ? "Night and early or late in the day" : "Day"}</td><td>${who.length ? who.map(esc).join(", ") : "None"}</td></tr>`;
}).join("")}</tbody></table></div>`;
const swTable = `<h4 id="schedule">Shortwave schedule, season ${season.code}</h4><p class="expired" id="expired" hidden>This season has ended. Treat every frequency below as out of date until the next check.</p><div class="scroll"><table><caption>Compared with HFCC and EiBi on 23 December 2026. All hours are UTC.</caption><thead><tr><th scope="col">Station</th><th scope="col">kHz</th><th scope="col">Hours, UTC</th><th scope="col">Days</th><th scope="col">Sent from</th></tr></thead><tbody>${sw.flatMap(({ s, items }) => items.map(h => `<tr><th scope="row"><a href="#${s.id}">${esc(s.name)}</a></th><td class="num">${h.khz.join(", ")}</td><td class="num hrs">${esc(h.utc).replace(", ", "<br>")}</td><td>${h.days ? DAYS[h.days[0]] + " to " + DAYS[h.days.at(-1)] : "Daily"}</td><td>${esc(h.site)}</td></tr>`)).join("")}</tbody></table></div>`;
const satTable = `<div class="scroll"><table><caption>Satellite positions confirmed for the desk</caption><thead><tr><th scope="col">Station</th><th scope="col">Satellite</th><th scope="col">Tuning</th></tr></thead><tbody>${stations.flatMap(s => s.hear.filter(h => h.kind === "satellite").map(h => `<tr><th scope="row"><a href="#${s.id}">${esc(s.name)}</a></th><td>${esc(h.label)}</td><td class="num">${esc(h.detail)}</td></tr>`)).join("")}</tbody></table></div>`;

const linkify = html => html.replace(/<a href="http/g, '<a rel="noopener noreferrer" href="http');
const essay = linkify(read("data/essay.html")).replace("{{DESK_COUNT}}", desk.length).replace("{{COMPARISON_COUNT}}", words(comparison.length)).replace("{{PARENT_COUNT}}", (n => n[0].toUpperCase() + n.slice(1))(words(desk.filter(s => s.parent === "RFE/RL").length + 1)));
const guide = linkify(read("data/guide.html")).replace("{{BANDS}}", bandTable).replace("{{SWTABLE}}", swTable).replace("{{SATTABLE}}", satTable);

const tlRegions = Object.keys(REGION).filter(r => timeline.some(t => t.region === r));
const timelineHtml = `
<form class="filters slim" id="tl-filter" hidden><label>Show <select name="tl">${opt("", "Everything")}${tlRegions.map(r => opt(r, REGION[r])).join("")}</select></label><p id="tl-count" role="status"></p></form>
<table class="timeline"><caption class="vh">Dates in exile broadcasting, 1950 to 2026</caption><thead class="vh"><tr><th scope="col">Date</th><th scope="col">Event</th></tr></thead><tbody>${timeline.map(t => `<tr data-region="${t.region}"><th scope="row">${esc(t.when)}</th><td>${esc(t.t)} ${ext(t.s, `Source<span class="vh">: ${esc(srcLabel(t.s))}</span>`)}</td></tr>`).join("")}</tbody></table>`;

const playable = stations.filter(s => s.hear.some(h => ["hls", "audio"].includes(h.kind))).length;
const method = `
<h3>How a station gets on the desk</h3>
<p>It has to be a broadcaster, in sound or pictures, that a state has banned, blocked, jammed, refused a licence or legally designated, and that works from somewhere else. We must be able to source what was done to it, who pays for it and where it can be heard. Two comparison cases fail the second test and are kept apart for that reason.</p>
<h3>What “verified” means</h3>
<p>On the date shown, the sources linked on the card were consulted, the station’s own site was visited where it allowed that, and the streams of the ${playable} stations that play here were tested and answered. It isn’t a judgement on a station’s journalism. Shortwave entries were compared with the HFCC and EiBi schedules. We didn’t receive the signals ourselves.</p>
<p>Wikipedia was used to find leads and is never cited. Sources are the stations, courts, regulators, company registers, press-freedom organisations and news reports. Where a claim is contested, the card says who makes it and who denies it. Where we looked for something and didn’t find it, the card says that too. Two sources, a US audit of Radio Martí and The Desk’s report on the auditors’ findings of December 2026, turned away our automated visit and were read only in excerpt.</p>
<p>The research, checking and drafting of this edition were done by Claude, an AI system made by Anthropic, working to the publisher’s brief.</p>
<h3>What we left out</h3>
<ul>${excluded.map(e => `<li><strong>${esc(e.n)}.</strong> ${esc(e.r)}</li>`).join("")}</ul>
<h3>Corrections</h3>
<p>Please report errors at ${ext(REPO + "/issues", "github.com/nickcarbone/exiles/issues")}. You need a free GitHub account, and reports there are public, so leave out anything that could identify you or someone else at risk.</p>
<h3>Changes</h3>
<ul>${changelog.map(c => `<li><strong>${date(c.date)}.</strong> ${esc(c.text)}</li>`).join("")}</ul>`;

const html = read("template.html")
  .replaceAll("{{REPO}}", REPO)
  .replace("{{VERIFIED_LINE}}", verifiedLine).replace("{{VERIFIED_ISO}}", verifiedDates[0])
  .replace("{{SEASON_ENDS}}", season.ends)
  .replace("{{STRIP}}", () => strip).replace("{{ESSAY}}", () => essay).replace("{{FILTERS}}", () => filters)
  .replace("{{DESK}}", () => deskHtml).replace("{{GUIDE}}", () => guide).replace("{{TIMELINE}}", () => timelineHtml).replace("{{METHOD}}", () => method);

/* ---------- internal links must land somewhere ---------- */
const anchors = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const dead = [...html.matchAll(/href="#([^"]+)"/g)].map(m => m[1]).filter(a => !anchors.has(a));
if (dead.length || /\{\{[A-Z_]+\}\}/.test(html)) { console.error("Build stopped. Dead anchors or unfilled slots:", [...new Set(dead)], html.match(/\{\{[A-Z_]+\}\}/g)); process.exit(1); }

writeFileSync(join(root, "index.html"), html);
console.log(`index.html written: ${desk.length} desk + ${comparison.length} comparison, ${playable} playable, ${sw.length} on shortwave, ${(html.length / 1024).toFixed(0)} KB`);
