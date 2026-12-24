// Renders index.html (the player) and story.html (the feature) from data/. No dependencies, no network.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(join(root, f), "utf8");
const json = f => JSON.parse(read(f));
const REPO = "https://github.com/nickcarbone/exiles";

const stations = json("data/stations.json");
const channels = json("data/channels.json");
const latest = json("data/latest.json");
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
const MEDIUM = { fm: "FM", shortwave: "Shortwave", "medium-wave": "Medium wave", "satellite-tv": "Satellite TV", "satellite-radio": "Satellite radio", tv: "Television", web: "Online" };
const REGION = {
  russia: "Russia, Belarus and Azerbaijan", iran: "Iran", afghanistan: "Afghanistan", "east-asia": "China, Korea and Myanmar",
  turkey: "Turkey", egypt: "Egypt", africa: "Sudan, South Sudan, Eritrea and Burundi", cuba: "Cuba and Nicaragua", comparison: "Not exiles, same instruments", general: "Several countries",
};
const COUNTRY = { RU: "Russia", BY: "Belarus", AZ: "Azerbaijan", IR: "Iran", AF: "Afghanistan", CN: "China", KP: "North Korea", MM: "Myanmar", SD: "Sudan", SS: "South Sudan", ER: "Eritrea", CU: "Cuba", HU: "Hungary", TR: "Turkey", EG: "Egypt", BI: "Burundi", NI: "Nicaragua", VE: "Venezuela", BE: "Belgium", CO: "Colombia", QA: "Qatar", NL: "the Netherlands", DE: "Germany", CZ: "Czech Republic", PL: "Poland", GB: "UK", US: "US", NO: "Norway", KR: "South Korea", FR: "France" };
/* where the player's channels are aimed, in page order: heading, a phrase for "X, for Y", a city and its time zone */
const TO = {
  russia: ["Russia", "Moscow", "Europe/Moscow"], belarus: ["Belarus", "Minsk", "Europe/Minsk"], azerbaijan: ["Azerbaijan", "Baku", "Asia/Baku"],
  iran: ["Iran", "Tehran", "Asia/Tehran"], afghanistan: ["Afghanistan", "Kabul", "Asia/Kabul"], china: ["China and Tibet", "Beijing", "Asia/Shanghai"],
  korea: ["North Korea", "Pyongyang", "Asia/Pyongyang"], myanmar: ["Myanmar", "Yangon", "Asia/Yangon"], turkey: ["Turkey", "Diyarbakır", "Europe/Istanbul"],
  egypt: ["Egypt", "Cairo", "Africa/Cairo"], sudan: ["Sudan and South Sudan", "Khartoum", "Africa/Khartoum"], burundi: ["Burundi", "Bujumbura", "Africa/Bujumbura"],
  cuba: ["Cuba", "Havana", "America/Havana"], nicaragua: ["Nicaragua", "Managua", "America/Managua"], comparison: ["Not exiles, shut out the same way"],
};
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
const stationById = Object.fromEntries(stations.map(s => [s.id, s]));
const seen = new Set();
for (const c of channels) {
  const bad = m => errors.push(`channel ${c.id || "(no id)"}: ${m}`), s = stationById[c.station];
  if (!/^[a-z0-9-]+$/.test(c.id || "") || seen.has(c.id)) bad("id is missing, malformed or repeated");
  seen.add(c.id);
  if (!s) { bad(`no station "${c.station}" in stations.json`); continue; }
  if (!TO[c.to]) bad(`unknown destination "${c.to}"`);
  if (!c.line) bad("line is missing");
  if (BANNED.test(c.line)) bad("house style in line");
  for (const l of [...(c.radio || []), ...(c.tv ? [c.tv] : [])]) if (!s.hear.some(h => ["hls", "audio"].includes(h.kind) && h.label === l)) bad(`the station has no stream labelled "${l}"`);
  if (c.youtube && !/^UC[\w-]{22}$/.test(c.youtube.channel)) bad("youtube.channel must be a UC… channel id");
  if (c.programme && !(c.programme.latest ? latest[c.programme.latest] : /^https:\/\//.test(c.programme.url || "") && c.programme.times?.length)) bad("programme needs an https url with times, or an entry in latest.json");
  if (!c.radio && !c.tv && !c.youtube && !c.programme) bad("nothing to play");
  if (c.act && !s.restrictions[c.act]) bad("act points at a restriction that isn’t there");
}
for (const [k, l] of Object.entries(latest)) if (!/^https:\/\//.test(l.url) || !isDate(l.day)) errors.push(`latest.json: ${k} needs an https url and a day`);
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
  const play = channels.filter(c => c.station === s.id);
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
      ${play.map(c => `<a class="play" href="index.html#${c.id}">Play ${esc(c.name || s.name)}</a>`).join("\n      ")}
      ${links.map(h => ext(h.url, esc(h.label), "go")).join("\n      ")}
    </div>
    ${play.length ? "" : `<p class="why">${s.status === "offair" ? "There is nothing live to play." : "No feed we could confirm for the player. Use the station’s own links."}</p>`}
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
  + `\n<section class="group" data-group><h3>${REGION.comparison}</h3><p class="intro">These aren’t in exile. They are here because the same instruments were used on them.</p>${comparison.map(card).join("")}</section>`;

const opt = (v, t) => `<option value="${v}">${t}</option>`;
const filters = `
<form class="filters" id="filters" hidden>
  <label>Aimed at <select name="region">${opt("", "Everywhere")}${[...regions, "comparison"].map(r => opt(r, REGION[r])).join("")}</select></label>
  <label>Carried by <select name="medium">${opt("", "Any medium")}${Object.entries(MEDIUM).filter(([k]) => stations.some(s => s.medium.includes(k))).map(([k, v]) => opt(k, v)).join("")}</select></label>
  <label>Shortwave band <select name="bands">${opt("", "Any band")}${BANDS.filter(([n]) => sw.some(q => q.items.some(h => h.khz.some(k => band(k) === n)))).map(([n, a, b]) => opt(n.replace(" ", ""), `${n}, near ${a.toFixed(1)}–${b.toFixed(1)} MHz`)).join("")}</select></label>
  <label>Status <select name="status">${opt("", "Any status")}${Object.entries(STATUS).map(([k, [, v]]) => opt(k, v)).join("")}</select></label>
  <label class="check"><input type="checkbox" name="play" value="1"> Has something in the player</label>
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

const feeds = stations.flatMap(s => s.hear.filter(h => ["hls", "audio"].includes(h.kind))).length;
const method = `
<h3>How a station gets on the desk</h3>
<p>It has to be a broadcaster, in sound or pictures, that a state has banned, blocked, jammed, refused a licence or legally designated, and that works from somewhere else. We must be able to source what was done to it, who pays for it and where it can be heard. ${(n => n[0].toUpperCase() + n.slice(1))(words(comparison.length))} comparison cases fail the second test and are kept apart for that reason.</p>
<h3>What “verified” means</h3>
<p>On the date shown, the sources linked on the card were consulted, the station’s own site was visited where it allowed that, and each of the ${feeds} live feeds in the player was tested: we looked at the picture, or listened, and checked the language by machine. Several services share feeds or fill gaps with a repeated identification, so a stream’s address isn’t proof of what is on it. It isn’t a judgement on a station’s journalism. Shortwave entries were compared with the HFCC and EiBi schedules. We didn’t receive the signals ourselves.</p>
<p>Wikipedia was used to find leads and is never cited. Sources are the stations, courts, regulators, company registers, press-freedom organisations and news reports. Where a claim is contested, the card says who makes it and who denies it. Where we looked for something and didn’t find it, the card says that too. Some sources were read only in excerpt, because they turned away our automated visit or came to us through a search engine. They include a US audit of Radio Martí, The Desk’s report on the auditors’ findings of December 2026, the reports of the Egyptian ruling of April 2026, and most sources for the eleven stations added with the player.</p>
<p>The research, checking and drafting of this edition were done by Claude, an AI system made by Anthropic, working to the publisher’s brief.</p>
<h3>What we left out</h3>
<ul>${excluded.map(e => `<li><strong>${esc(e.n)}.</strong> ${esc(e.r)}</li>`).join("")}</ul>
<h3>Corrections</h3>
<p>Please report errors at ${ext(REPO + "/issues", "github.com/nickcarbone/exiles/issues")}. You need a free GitHub account, and reports there are public, so leave out anything that could identify you or someone else at risk.</p>
<h3>Changes</h3>
<ul>${changelog.map(c => `<li><strong>${date(c.date)}.</strong> ${esc(c.text)}</li>`).join("")}</ul>`;

const html = read("story.template.html")
  .replaceAll("{{REPO}}", REPO)
  .replace("{{VERIFIED_LINE}}", verifiedLine).replace("{{VERIFIED_ISO}}", verifiedDates[0])
  .replace("{{SEASON_ENDS}}", season.ends)
  .replace("{{STRIP}}", () => strip).replace("{{ESSAY}}", () => essay).replace("{{FILTERS}}", () => filters)
  .replace("{{DESK}}", () => deskHtml).replace("{{GUIDE}}", () => guide).replace("{{TIMELINE}}", () => timelineHtml).replace("{{METHOD}}", () => method);

/* ---------- the player ---------- */
const actText = r => `${INSTRUMENT[r.instrument]}, ${date(r.date).replace(/^By /, "by ").replace("Continuing", "continuing")} (${r.by.replace(/^(The|A|An) /, m => m.toLowerCase())}). ${r.detail}`;
const YT = "https://www.youtube-nocookie.com/embed/";
const modesOf = (c, s) => {
  const h = l => s.hear.find(x => x.label === l), out = [];
  (c.radio || []).forEach((l, i) => out.push({ key: i ? `radio-${i + 1}` : "radio", kind: "radio", label: c.radio.length > 1 ? l.split(",")[0] : "Radio", type: h(l).kind, url: h(l).url }));
  if (c.tv) out.push({ key: "tv", kind: "tv", label: "TV", type: h(c.tv).kind, url: h(c.tv).url });
  if (c.programme) { const p = c.programme, l = p.latest && latest[p.latest]; out.push({ key: "programme", kind: "programme", label: "Programme", what: p.label, ...(l ? { url: l.url, day: l.day } : { pattern: p.url, times: p.times, ahead: p.ahead }) }); }
  if (c.youtube?.live) out.push({ key: "live", kind: "tv-youtube", label: "YouTube live", url: `${YT}live_stream?channel=${c.youtube.channel}&autoplay=1` });
  if (c.youtube) out.push({ key: "videos", kind: "youtube", label: c.youtube.live ? "Videos" : "YouTube", url: `${YT}videoseries?list=UU${c.youtube.channel.slice(2)}&autoplay=1` });
  return out.map(m => m.kind === "tv-youtube" ? { ...m, kind: "youtube" } : m);
};
const order = Object.keys(TO);
const sites = (c, s) => c.page || s.hear.find(h => h.kind === "page")?.url || "";
const list = channels.map(c => {
  const s = stationById[c.station], home = c.to === "comparison" ? homeText(s) : TO[c.to][0];
  return {
    id: c.id, station: s.id, to: c.to, name: c.name || s.name, native: c.native ? [c.native, c.script] : null, line: c.line, for: c.to === "comparison" ? `made in ${COUNTRY[s.based.country]}` : `for ${home}`,
    made: basedText(s.based), lang: names(c.languages || s.languages), pays: s.funder_note, done: s.restrictions.length ? actText(s.restrictions[c.act || 0]) : s.restriction_note, site: sites(c, s), modes: modesOf(c, s),
  };
});
const has = (c, k) => c.modes.some(m => m.kind === k);
const count = k => list.filter(c => has(c, k)).length;
const both = list.filter(c => has(c, "radio") && has(c, "tv")).length;
/* in the list, YouTube is offered only where there is nothing more direct */
const direct = c => { const d = c.modes.filter(m => m.kind !== "youtube"); return d.length ? d : c.modes.slice(0, 1); };
const seg = (v, t, on) => `<label class="seg"><input type="radio" name="kind" value="${v}"${on ? " checked" : ""}><span>${t}</span></label>`;
const tos = order.filter(k => list.some(c => c.to === k));
const filterHtml = `<form class="filter" id="filter" hidden>
  <fieldset><legend class="vh">Show stations with</legend>${seg("", "Everything", true)}${seg("radio", "Radio")}${seg("tv", "TV")}${seg("both", "Both")}</fieldset>
  <label><span class="vh">For</span> <select name="to">${opt("", "All countries")}${tos.map(k => opt(k, TO[k][0])).join("")}</select></label>
</form>
<p id="count" role="status"></p>`;
const listHtml = tos.map(k => `<section class="dest"><h2>${k === "comparison" ? TO[k][0] : "For " + TO[k][0]}</h2><ul>${list.filter(c => c.to === k).map(c => `
<li class="st" data-id="${c.id}"><div><h3>${esc(c.name)}</h3><p>${esc(c.line)}</p></div><div class="go">${direct(c).map(m => `<button type="button" hidden aria-pressed="false" data-key="${m.key}">${m.label}<span class="vh">, ${esc(c.name)}</span></button>`).join("")}${ext(c.site || c.modes.find(m => m.kind === "youtube")?.url.replace(/&.*/, "") || "story.html#" + c.station, "Its own site")}</div></li>`).join("")}</ul></section>`).join("\n");
const missing = stations.filter(s => !channels.some(c => c.station === s.id));
const player = read("player.template.html")
  .replace("{{TOTALS}}", `${list.length} stations: ${count("radio")} with live radio, ${count("tv")} with live television, ${both} with both.`)
  .replace("{{FILTER}}", () => filterHtml).replace("{{LIST}}", () => listHtml)
  .replace("{{MISSING}}", () => missing.length ? `We found no feed that works here for ${names(missing.map(s => `<a href="story.html#${s.id}">${esc(s.name)}</a>`))}.` : "")
  .replace("{{CHECKED}}", `Feeds checked ${date(verifiedDates.at(-1))}.`)
  .replace("{{DATA}}", () => JSON.stringify({ channels: list, places: Object.fromEntries(tos.map(k => [k, { city: TO[k][1], tz: TO[k][2] }])) }).replace(/</g, "\\u003c"));

/* ---------- internal links must land somewhere ---------- */
const idsIn = h => new Set([...h.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const at = { "index.html": new Set([...idsIn(player), ...list.map(c => c.id)]), "story.html": idsIn(html) };
for (const [file, h] of [["index.html", player], ["story.html", html]]) {
  const dead = [...h.matchAll(/href="((?:index|story)\.html)?#([^"]+)"/g)].filter(m => !at[m[1] || file].has(m[2])).map(m => m[0]);
  const slots = h.match(/\{\{[A-Z_]{3,}\}\}/g);
  if (dead.length || slots) { console.error(`Build stopped. ${file} has dead links or unfilled slots:`, [...new Set(dead)], slots); process.exit(1); }
}

writeFileSync(join(root, "index.html"), player);
writeFileSync(join(root, "story.html"), html);
console.log(`index.html: ${list.length} channels, ${count("radio")} radio, ${count("tv")} television, ${both} both, ${(player.length / 1024).toFixed(0)} KB`);
console.log(`story.html: ${desk.length} desk + ${comparison.length} comparison, ${sw.length} on shortwave, ${(html.length / 1024).toFixed(0)} KB`);
