// Data for the Enemy Builder (docs/tools/enemy-builder.md): weapons (simple, martial, exotic, eastern, firearms) and armor read from the wiki's equipment tables,
// every feat name, and what each spell of tools/spell-rolls.js does at caster levels 1-20 (damage, healing, rays,
// effects), so the builder's spell buttons roll the same as the generated monster pages.
// Writes docs/tools/enemy-builder-data.json. Run: node tools/build-enemy-builder.js
'use strict';
const fs = require('fs');
const path = require('path');
const { spellRoll, SPELL_TABLE } = require('./spell-rolls');

const DOCS = path.join(__dirname, '..', 'docs');
const read = f => fs.readFileSync(path.join(DOCS, f), 'utf8');
const clean = s => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();
const cells = line => line.split('|').slice(1, -1).map(c => clean(c));

// ---- weapons: "| (Martial) One-Handed Melee Weapons | Cost | Dmg (S) | Dmg (M) | Critical | Range | Weight | Type | Special |"
function crit(s) {
  s = s.replace(/×/g, 'x').replace(/[–—]/g, '-');
  const m = s.match(/(?:(\d+)-20\/)?x(\d)/);
  if (!m) return { threat: 20, mult: 2 };
  return { threat: m[1] ? +m[1] : 20, mult: +m[2] };
}
const weapons = [];
// (the eastern table says the proficiency in each header: "(Martial – Eastern) Light Melee Weapons")
// all the weapon tables are in equipment/weapons.md; the proficiency is read from each table's header
for (const [file, fixed] of [['weapons.md', null]]) {
  let prof = fixed;
  let cat = null;
  for (const line of read('equipment/' + file).split('\n')) {
    if (!line.startsWith('|')) { cat = null; continue; }
    const head = line.match(/^\|\s*\((\w+)(?:\s*[–-]\s*\w+)?\)\s*([\w-]+(?: Melee)?) (?:Melee )?Weapons\s*\|\s*Cost/i);
    if (head) { if (!fixed) prof = head[1].toLowerCase(); const h = head[2].toLowerCase(); cat = /ranged/.test(line.toLowerCase()) ? 'ranged' : /two/.test(h) ? 'two-handed' : /one/.test(h) ? 'one-handed' : 'light'; continue; }
    if (!cat || /^\|\s*-/.test(line)) continue;
    const c = cells(line);
    if (c.length < 9 || !c[0] || !/\d+d\d+|^1$|^\d+$/.test(c[3])) continue;
    const name = c[0].replace(/\s+,/g, ',').replace(/\s*\d+$/, '');
    if (weapons.some(w => w.n.toLowerCase() === name.toLowerCase())) continue;
    const dM = (c[3].match(/\d+d\d+|^\d+$/) || [''])[0];
    const k = crit(c[4]);
    const range = (c[5].match(/(\d+) ft/) || [])[1];
    weapons.push({ n: name, p: prof, c: cat, d: dM, t: k.threat, x: k.mult, r: range ? +range : 0, ty: c[7], sp: /—|^-$/.test(c[8]) ? '' : c[8] });
  }
}
// firearms: "| **(Early) One-Handed Firearms** | Cost | Dmg (S) | Dmg (M) | Critical | Range | Misfire | Capacity | Weight | Type | Special |"
{
  let on = false;
  for (const line of read('equipment/weapons.md').split('\n')) {
    if (!line.startsWith('|')) { on = false; continue; }
    if (/Firearms\**\s*\|\s*\**Cost/.test(line)) { on = true; continue; }
    const c = cells(line);
    if (!on || c.length < 10 || !c[0] || !/\d+d\d+/.test(c[3])) continue;
    const name = c[0].replace(/\s*\d+$/, '');
    if (weapons.some(w => w.n.toLowerCase() === name.toLowerCase())) continue;
    const k = crit(c[4]), range = (c[5].match(/(\d+) ft/) || [])[1];
    weapons.push({ n: name, p: 'exotic', c: 'ranged', d: (c[3].match(/\d+d\d+/) || [''])[0], t: k.threat, x: k.mult, r: range ? +range : 0, ty: c[9],
      sp: 'firearm' + (c[10] && !/^(—|-)$/.test(c[10]) ? ', ' + c[10] : '') });
  }
}
weapons.sort((a, b) => a.n.localeCompare(b.n));

// ---- fighter weapon groups (the wiki's Weapon Focus takes a group): the fighter's expanded lists and the new weapons'
// "- **Blades, Heavy**: bastard sword, ..." -> group "heavy blades"; each weapon gets g: [groups]
const groupName = g => g.toLowerCase().replace(/^(\w+), (\w+)$/, '$2 $1');
// a weapon name as a sorted word set: "Longbow, composite" = "composite longbow"; loose: no hyphens, no plural s,
// no race word, so "Sea-knife" = "seaknife", "Bola" = "bolas", "Kobold tail attachment, (pounder)" = "pounder tail attachment"
const wkey = (n, loose) => {
  let s = n.replace(/(AA|AG|UE|APG|ARG)\d*$/, '').toLowerCase().replace(/[’']/g, '').replace(/[()]/g, ' ').replace(/^(.*?), (.*)$/, '$2 $1').replace(/\b(steel|wooden)\b/g, '');
  if (loose) s = s.replace(/-/g, '').replace(/\b(dwarven|elven|gnome|halfling|kobold|orc|ratfolk|sword)\b/g, '');
  let w = s.split(/[\s,-]+/).filter(Boolean);
  if (loose) w = w.map(x => x.replace(/([^s])s$/, '$1').replace(/(\w)\1/g, '$1')); // "Ammentum" (the table's spelling) = "amentum"
  return w.sort().join(' ');
};
const GROUPS = {};
for (const [file, head] of [['characters/classes/fighter-archetypes.md', 'Expanded Weapon Groups'], ['equipment/weapons-aa2.md', 'Fighter Weapon Groups'],
  ['characters/classes/legendary/legendary-fighter-options.md', 'Legendary Fighter Weapon Groups']]) {
  // the legendary list ends where it gives examples of groups a GM could add (Pirate, Tribal)
  const sec = ((read(file).split(/^#{2,3} /m).find(s => s.startsWith(head)) || '').split(/^GMs may add other weapons/m))[0];
  for (const m of sec.matchAll(/^(?:- )?\*\*([^*]+)\*\*:\s*(.+)$/gm)) {
    const g = groupName(m[1].trim().replace(/^Siege Weapons$/, 'Siege Engines'));
    m[2].replace(/\.$/, '').replace(/\*/g, '').replace(/\s*\([^)]*\)/g, '').split(/,\s*(?:and\s+)?|\s+and\s+/).map(s => s.trim()).filter(s => s && !/^all /.test(s))
      .forEach(w => { [wkey(w), '~' + wkey(w, true)].forEach(k => (GROUPS[k] = GROUPS[k] || new Set()).add(g)); });
  }
}
// a weapon description that names its group: "**Double Spear (Spears Group)**:"
for (const f of fs.readdirSync(path.join(DOCS, 'equipment', 'weapons')).filter(x => x.endsWith('.md'))) {
  // each weapon's page: "# Double spear" ... "**Weapon group:** Spears"
  const page = read('equipment/weapons/' + f), nm = (page.match(/^# (.+)$/m) || [])[1];
  for (const m of page.matchAll(/^\*\*Weapon group:\*\* (.+)$/gm))
    m[1].split(/,\s*|\s+and\s+/).forEach(g => { const k = wkey(nm); (GROUPS[k] = GROUPS[k] || new Set()).add(groupName(g.trim().replace(/^Blades, (\w+)$/, 'Blades, $1').replace(/^(Heavy|Light) Blades$/, 'Blades, $1'))); });
}
let grouped = 0;
for (const w of weapons) {
  // the name as listed, then without a variant in parentheses, then without heavy/light
  const bare = w.n.replace(/\s*\([^)]*\)/g, ''), keys = [wkey(w.n), wkey(bare), '~' + wkey(w.n, true), '~' + wkey(bare, true),
    wkey(bare).split(' ').filter(x => !/^(heavy|light|crank)$/.test(x)).join(' ')];
  const g = new Set(GROUPS[keys.find(k => GROUPS[k])] || []);
  if (/firearm|pistol|musket|rifle|blunderbuss|pepperbox|shotgun|revolver|culverin|axe-musket|dragon pistol/i.test(w.n) || /firearm/i.test(w.sp)) g.add('firearms');
  if (g.size) { w.g = [...g].sort(); grouped++; }
}

// ---- armor: the first table of equipment/armor.md (light, medium, heavy, shields)
const armors = [];
{
  let kind = null;
  for (const line of read('equipment/armor.md').split('\n')) {
    const bold = line.match(/^\|\s*\*\*(Light armor|Medium armor|Heavy armor|Shields|Extras)\*\*/);
    if (bold) { kind = bold[1] === 'Extras' ? 'stop' : bold[1].split(' ')[0].toLowerCase().replace('shields', 'shield'); continue; }
    if (kind === 'stop') break;
    if (!kind || !line.startsWith('|')) continue;
    const c = cells(line);
    const bonus = parseInt(c[2], 10);
    if (!c[0] || isNaN(bonus)) continue;
    const num = s => { const n = parseInt(String(s).replace(/[–—−]/g, '-'), 10); return isNaN(n) ? null : n; };
    armors.push({ n: c[0], k: kind, b: bonus, md: num(c[3]), acp: num(c[4]) || 0, sp: (c[6].match(/\d+/) || [''])[0] });
  }
}

// ---- feats: every page title of rules/feats, with its slug
const feats = fs.readdirSync(path.join(DOCS, 'rules', 'feats')).filter(f => f.endsWith('.md') && f !== 'index.md').map(f => {
  const text = read('rules/feats/' + f), t = (text.match(/^# (.+)$/m) || [])[1];
  // "This feat no longer exists on its own: it is now part of [X]": gone (gone: X), kept only to explain it
  const into = (text.split(/^\?\?\? /m)[0].match(/no longer exists on its own[^[]*\[([^\]]+)\]/i) || [])[1];
  return t ? Object.assign({ n: t.trim(), u: f.replace(/\.md$/, '') }, into ? { gone: into } : {}) : null;
}).filter(Boolean);
// the monster feats (monsters/monster-feats.md, one "## Name" each): u is their link from the site root
for (const m of read('monsters/monster-feats.md').matchAll(/^## (.+)$/gm)) {
  const n = m[1].trim(), anchor = n.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
  if (!feats.some(f => f.n.toLowerCase() === n.toLowerCase())) feats.push({ n, u: 'monsters/monster-feats/#' + anchor });
}
feats.sort((a, b) => a.n.localeCompare(b.n));

// ---- spell rolls at CL 1-20 (the duration is worked out in the page, from spell-data.json)
const rolls = {};
for (const slug of Object.keys(SPELL_TABLE)) {
  rolls[slug] = [];
  for (let cl = 1; cl <= 20; cl++) {
    const s = { name: slug };
    spellRoll(s, slug, cl);
    delete s.name; delete s.duration;
    rolls[slug].push(s);
  }
}

// ---- classes: every class with archetype data (tools/build-archetypes.js) and the NPC classes. From each class page:
// Hit Die, skill ranks, class skills, BAB and saves by level (the class table) and the opening text of each class
// feature section. The features by level and the archetypes come from docs/tools/archetypes/<class>.json in the page.
const anchor = s => s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
const DIE = { inquisitor: 8, oracle: 8, cleric: 8, druid: 8, bard: 8, rogue: 8, monk: 8, sorcerer: 6, wizard: 6, witch: 6, arcanist: 6, psychic: 6, shaman: 8 };
function plain(md) {
  return md.replace(/^\?\?\?[^\n]*\n(?:(?: {4}|\t)[^\n]*\n|\s*\n)*/gm, '') // "??? note" blocks (the original rule)
    .split('\n').filter(l => !/^\s*\|/.test(l) && !/^#/.test(l)).join(' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
function short(t, n) {
  if (t.length <= n) return t;
  const cut = t.slice(0, n), dot = cut.lastIndexOf('. ');
  return (dot > n / 2 ? cut.slice(0, dot + 1) : cut.replace(/\s+\S*$/, '') + '…');
}
function classSkills(text) {
  // some pages break the sentence into two paragraphs, so it may run over blank lines
  if (/treats all skills as class skills/i.test(text)) return ['*'];
  let m = text.match(/class skills[^.\n]*? are ([\s\S]*?\))\.(?:\s|$)/i);
  if (!m) return [];
  m = [m[0], m[1].replace(/\s+/g, ' ').replace(/\(all skills taken individually\)/i, '(all)')];
  const out = [];
  m[1].replace(/\band\b/g, ',').split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
    const k = s.match(/^Knowledge \(([^)]*)\)/i);
    if (k) { (/all/i.test(k[1]) ? ['arcana', 'dungeoneering', 'engineering', 'geography', 'history', 'local', 'nature', 'nobility', 'planes', 'religion'] : k[1].split(/\s*,\s*|\s+or\s+/)).forEach(x => out.push('Knowledge (' + x.trim().toLowerCase() + ')')); return; }
    out.push(s.replace(/\s*\([^)]*\)\s*$/, '').trim());
  });
  return out;
}
function classTable(text) {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const head = /^\|\s*Level\s*\|/i.test(lines[i]) ? cells(lines[i]).map(c => c.toLowerCase()) : null;
    if (!head) continue;
    const col = re => head.findIndex(c => re.test(c));
    const b = col(/^(bab|base attack)/), f = col(/^fort/), r = col(/^ref/), w = col(/^will/), sp = col(/^special/);
    if (b < 0 || f < 0) continue;
    const rows = [], special = [];
    for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
      const c = cells(lines[j]), n = s => parseInt(String(s).replace(/[–—−]/g, '-'), 10) || 0;
      rows.push([n(c[b]), n(c[f]), n(c[r]), n(c[w])]);
      special.push(sp >= 0 ? c[sp] : '');
    }
    return { rows, special };
  }
  return null;
}
function sections(text) {
  const out = {}, parts = text.split(/^(#{2,4} .+)$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const t = short(plain(parts[i + 1] || ''), 700);
    if (t) out[anchor(parts[i].replace(/^#+\s*/, ''))] = t;
  }
  return out;
}
function classEntry(slug, file, text, archetypes) {
  const t = classTable(text);
  if (!t) return null;
  return {
    s: slug, n: (text.match(/^#{1,3} (.+)$/m) || [])[1].trim(), page: file.replace(/\.md$/, '/'),
    die: +((text.match(/Hit Die\**:?\**\s*d(\d+)/i) || [])[1] || DIE[slug] || 8),
    ranks: +((text.match(/Skill Ranks per Level\**:?\**\s*(\d+)/i) || [])[1] || 2),
    skills: classSkills(text), table: t.rows, special: archetypes ? undefined : t.special, sec: sections(text), arch: archetypes
  };
}
const classes = [];
for (const f of fs.readdirSync(path.join(DOCS, 'tools', 'archetypes')).filter(f => f.endsWith('.json'))) {
  const slug = f.replace(/\.json$/, '');
  const file = ['characters/classes/' + slug + '.md', 'characters/classes/legendary/' + slug + '.md'].find(p => fs.existsSync(path.join(DOCS, p)));
  const c = file && classEntry(slug, file, read(file), true);
  if (c) classes.push(c); else console.warn('no class table:', slug);
}
// NPC classes: one page, one section each
{
  const file = 'gamemastering/npcs/npc-classes.md', text = read(file);
  text.split(/^#{2,3} (?=(?:Adept|Aristocrat|Commoner|Expert|Warrior)\s*$)/m).slice(1).forEach(part => {
    const name = part.split('\n')[0].trim(), c = classEntry(anchor(name), file, '## ' + part, false);
    if (c) { c.page = file.replace(/\.md$/, '/') + '#' + anchor(name); c.npc = true; classes.push(c); }
  });
}
classes.sort((a, b) => (a.npc ? 1 : 0) - (b.npc ? 1 : 0) || a.n.localeCompare(b.n));

// ---- mythic: the table's Unbound Path (rules/mythic/unbound-path.md): 2 mythic points per tier, spent on path
// abilities of any path ("### Name (Ex) \[2\]" under "## 3rd-Tier Champion Path Abilities") or mythic feats (1 point each)
const mythic = { abilities: [], feats: feats.filter(f => /\(Mythic\)$/.test(f.n)).map(f => f.n) };
{
  const page = read('rules/mythic/unbound-path.md').replace(/\r/g, '');
  let tier = 1, pathName = 'Universal';
  for (const part of page.split(/^(?=#{2,3} )/m)) {
    const sec = part.match(/^## (\d+)\w*-Tier (\w+) Path Abilities/);
    if (sec) { tier = +sec[1]; pathName = sec[2]; continue; }
    // "\[1\]", "\[3\] \[2\] (costs 3 the first time, then 2...)", "\[0,5\] (each mythic point buys two selections)"
    const m = part.match(/^### (.+?)\s*\\\[([\d,]+)\\\]([^\n]*)\n([\s\S]*)$/);
    if (!m || /not available/i.test(m[3])) continue;
    const head = m[1].trim(), type = (head.match(/\(((?:Ex|Su|Sp)(?:, (?:Ex|Su|Sp))?)\)$/) || [])[1] || '', note = m[3].replace(/\\\[|\\\]/g, '').trim();
    mythic.abilities.push({ n: head.replace(/\s*\((?:Ex|Su|Sp)(?:, (?:Ex|Su|Sp))?\)$/, ''), type, cost: +m[2].replace(',', '.'), tier, path: pathName,
      u: anchor(head + ' ' + m[2] + ' ' + note), text: short(plain(m[4]), 500), note: (note.match(/\(([^)]*)\)/) || [])[1] || note || undefined });
  }
}

// ---- rage powers for a random barbarian: the barbarian's own list, plus the unchained barbarian's stances and the
// powers used in a stance (the table allows a barbarian to take them). [name, type, level, needs, text, link]
const ragePowers = [];
{
  const add = (file, re) => {
    // the list: its own "## Rage Powers" section (unchained), else the class feature's "### Rage Powers (Ex)"
    const page = read('characters/classes/' + file).replace(/\r/g, ''), own = page.search(/^## Rage Powers/m);
    const at = own >= 0 ? own : page.search(/^### Rage Powers/m);
    if (at < 0) return;
    const body = page.slice(at).split(own >= 0 ? /\n(?=## (?!Rage Powers)|### Unmodified)/ : /\n(?=###? (?!Rage Powers))/)[0];
    for (const m of body.matchAll(re)) {
      const name = m[1].trim(), type = m[2], text = plain(m[3]);
      if (file !== 'barbarian.md' && !/stance/i.test(name + ' ' + text.slice(0, 120))) continue;
      if (ragePowers.some(p => p.n.toLowerCase() === name.toLowerCase())) continue;
      const lvl = +((text.match(/at least (\d+)(?:st|nd|rd|th) level/) || [])[1] || 2);
      const needs = ((text.match(/must have the (.+?) rage powers?/) || [])[1] || '').split(/,\s*|\s+and\s+/).filter(Boolean);
      ragePowers.push({ n: name, type, lvl: Math.max(2, lvl), needs, text: short(text, 400), link: 'characters/classes/' + file.replace(/\.md$/, '/') + '#rage-powers-ex' });
    }
  };
  // "*Animal Fury (Ex)*: ..." or "*Guarded Stance* *(Ex)*: ..."
  add('barbarian.md', /^\*([^*\n]+?)(?:\*\s*\*)?\s*\((Ex|Su|Sp)\)\*:\s*(.+)$/gm);
  // "**Accurate Stance (Ex)**: ..."
  add('unchained-barbarian.md', /^\*\*([^*\n]+?)\s*\((Ex|Su|Sp)\)\*\*:\s*(.+)$/gm);
}

// ---- the kineticist: its wild talents (characters/classes/kineticist-wild-talents.md: "### Fire Blast" then
// "**Element** fire; **Type** simple blast (Sp); **Level** —; **Burn** 0" and "**Blast Type** energy; **Damage** fire")
// and each element's list on the class page ("**Wild Talents**: 1st—basic pyrokinesis, burning infusion†, ...")
const kineticist = { talents: {}, elements: {} };
{
  // the general page first, then the element/theme pages (same format); a talent keeps the link to its own page
  const wtPages = ['kineticist-wild-talents', 'kineticist-wood', 'kineticist-void', 'kineticist-horror', 'kineticist-intrigue', 'kineticist-occult', 'kineticist-planar'];
  for (const page of wtPages)
  for (const part of read('characters/classes/' + page + '.md').replace(/\r/g, '').split(/^(?=### )/m).slice(1)) {
    const name = part.split('\n')[0].replace(/^###\s*/, '').trim();
    if (kineticist.talents[name.toLowerCase()]) continue;
    const meta = part.match(/\*\*Elements?\*\*\s*([^;]+);\s*\*\*Type\*\*\s*([^;]+);\s*\*\*Level\*\*\s*([^;]+);\s*\*\*Burn\*\*\s*([^\n]+)/);
    if (!meta) continue;
    const bt = part.match(/\*\*Blast Type\*\*\s*([^;\n]+);\s*\*\*Damage\*\*\s*([^\n]+)/), pre = (part.match(/\*\*Prerequisites\*\*\s*([^\n]+)/) || [])[1] || '';
    const desc = plain(part.split('\n').slice(1).filter(l => !/^\*\*(Elements?|Blast Type|Prerequisites|Associated Blasts|Saving Throw)\*\*/.test(l)).join('\n'));
    kineticist.talents[name.toLowerCase()] = { n: name, element: meta[1].trim(), type: meta[2].trim(), level: parseInt(meta[3], 10) || 0, burn: meta[4].trim(),
      blast: bt ? bt[1].trim() : '', damage: bt ? clean(bt[2]) : '', pre: clean(pre), only: /available only to/i.test(desc), text: short(desc, 350), u: anchor(name), page };
  }
  const cls = read('characters/classes/kineticist.md').replace(/\r/g, '');
  for (const part of cls.split(/^(?=### )/m)) {
    const el = (part.match(/^### (Aether|Air|Earth|Fire|Water|Universal)\s*$/m) || [])[1];
    const line = (part.match(/\*\*Wild Talents\*\*:\s*([^\n]+)/) || [])[1];
    if (!el || !line) continue;
    const list = [];
    for (const m of line.matchAll(/(\d+)(?:st|nd|rd|th)—([^;]+)/g))
      // "telekinetic globe." and "air shroud (greater)" (the page: "Air Shroud, Greater")
      m[2].split(/,\s*/).forEach(t => { const inf = /†/.test(t), n = t.replace(/†/g, '').trim().replace(/\.$/, '').replace(/^(.*) \(greater\)$/, '$1, greater'); if (n) list.push({ n, lvl: +m[1], inf }); });
    kineticist.elements[el.toLowerCase()] = list;
  }
}

// ---- the alchemist's discoveries (characters/classes/alchemist.md, under "### Discovery"): "#### Fast bombs" sections
// and inline ones ("Acid bomb*: When the alchemist..."); * marks a bomb discovery (only one per bomb)
const alchemist = { discoveries: [] };
{
  const page = read('characters/classes/alchemist.md').replace(/\r/g, '');
  const sec = (page.split(/^### Discovery/m)[1] || '').split(/^### (?!Discovery)/m)[0];
  const push = (name, body) => {
    const n = name.replace(/\\?\*$/, '').trim(), text = plain(body);
    if (!n || alchemist.discoveries.some(d => d.n.toLowerCase() === n.toLowerCase())) return;
    const lvl = +((text.match(/at least (\d+)(?:st|nd|rd|th) level/) || [])[1] || 2);
    const needs = ((text.match(/must (?:possess|have) the (.+?) discovery/) || [])[1] || '').split(/\s+and\s+/).filter(Boolean);
    alchemist.discoveries.push({ n, bomb: /\*$/.test(name) || /bomb/i.test(n), lvl, needs, text: short(text, 350) });
  };
  // each "#### Name" or inline "Name*: text" starts a discovery, which keeps the paragraphs until the next one
  let cur = null;
  const done = () => { if (cur) push(cur.name, cur.lines.join('\n')); cur = null; };
  for (const line of sec.split('\n')) {
    const head = line.match(/^#### (.+)$/), inline = line.match(/^([A-Z][a-z]+(?: [a-z]+){0,3})(\\?\*)?:\s+(.+)$/);
    if (head) { done(); cur = { name: head[1], lines: [] }; }
    else if (inline) { done(); cur = { name: inline[1] + (inline[2] ? '*' : ''), lines: [inline[3]] }; }
    else if (cur) cur.lines.push(line);
  }
  done();
}
// ---- the Canefinder shifter's aspects (characters/classes/shifter.md, "### Bear" with "**Minor Form**" and "**Major Form**")
const shifterAspects = [];
{
  const page = read('characters/classes/shifter.md').replace(/\r/g, '');
  const sec = (page.split(/^## Shifter Aspects/m)[1] || '').split(/^## (?!Shifter Aspects)/m)[0];
  for (const part of sec.split(/^(?=### )/m).slice(1)) {
    const n = part.split('\n')[0].replace(/^###\s*/, '').trim();
    const minor = (part.match(/\*\*Minor Form\*\*:?\s*([^\n]+)/) || [])[1], major = (part.match(/\*\*Major Form\*\*:?\s*([^\n]+)/) || [])[1];
    if (minor) shifterAspects.push({ n, minor: short(plain(minor), 260), major: short(plain(major || ''), 300) });
  }
}

// ---- the oathbound paladin's oaths (characters/classes/paladin-archetypes.md, "### Oath of Vengeance" under "## Oaths"):
// each oath's abilities, "**Channel Wrath (Su)**: When an oathbound paladin reach 4th level, ..."
const oaths = {};
{
  const page = read('characters/classes/paladin-archetypes.md').replace(/\r/g, '');
  const sec = (page.split(/^## Oaths\s*$/m)[1] || '').split(/^## (?!Oaths)/m)[0];
  for (const part of sec.split(/^(?=### )/m).slice(1)) {
    const name = part.split('\n')[0].replace(/^###\s*/, '').trim(), list = [];
    for (const m of part.matchAll(/^\*\*([^*]+?)\s*\((Ex|Su|Sp)\)\*\*:\s*(.+)$/gm)) {
      const text = plain(m[3]), lvl = +((text.match(/(\d+)(?:st|nd|rd|th) level/) || [])[1] || 1);
      list.push({ n: m[1].trim(), type: m[2], lvl, text: short(text, 350) });
    }
    if (list.length) oaths[name] = list;
  }
}

// ---- races (characters/races/*.md): each page's standard racial traits (before its alternate ones): the ability score
// modifiers ("**+2 Constitution, +2 Wisdom, –2 Charisma**", "**+2 to One Ability Score**"), size, base speed, type and
// subtypes ("Dwarves are humanoids with the dwarf subtype") and senses. The builder adds the modifiers on top of the scores.
const races = [];
{
  const AB = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };
  const ABW = '(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)';
  // the core races say no type line: they are humanoids, with these subtypes
  const SUBS = { dwarves: 'dwarf', elves: 'elf', 'aquatic-elves': 'aquatic, elf', 'drow-nobles': 'elf', gnomes: 'gnome', 'half-elves': 'elf, human',
    'half-orcs': 'human, orc', halflings: 'halfling', humans: 'human', 'primitive-humans': 'human', 'monkey-goblins': 'goblinoid', 'deep-one-hybrid': 'deep one' };
  const abilities = s => {
    s = s.replace(/[–−]/g, '-').replace(/\+(\d+) to one [^,:.]*while [^,:.]*/gi, ''); // skinwalker: only while shapechanged
    const adj = {}; let any = null, m;
    if ((m = s.match(/\+(\d+) to one ability score/i))) { any = { v: +m[1] }; s = s.replace(m[0], ''); }
    else if ((m = s.match(new RegExp('\\+(\\d+) to ((?:' + ABW + '(?:,\\s*(?:or\\s+)?|\\s+or\\s+)?){2,})', 'i')))) {
      any = { v: +m[1], from: m[2].match(new RegExp(ABW, 'gi')).map(x => AB[x.slice(0, 3).toLowerCase()]) }; s = s.replace(m[0], '');
    }
    for (const x of s.matchAll(/([+-]\d+)\s+(Str|Dex|Con|Int|Wis|Cha)[a-z]*/gi)) adj[AB[x[2].toLowerCase()]] = (adj[AB[x[2].toLowerCase()]] || 0) + +x[1];
    return { adj, any };
  };
  for (const f of fs.readdirSync(path.join(DOCS, 'characters', 'races')).filter(f => f.endsWith('.md') && f !== 'index.md').sort()) {
    const text = read('characters/races/' + f).replace(/\r/g, ''), slug = f.replace(/\.md$/, '');
    const n = ((text.match(/^# (.+)$/m) || [])[1] || '').trim();
    const std = text.split(/^#{2,3} .*\b(?:Alternate|Favored|Variant|Heritages?)\b/mi)[0];
    // the ability score line: a bold "+2 ..." or "Ability Score Modifiers: +2 ..."
    let ab = null;
    for (const m of std.matchAll(/^(?:- )?\*\*([^*\n]+?)\*\*[:.]?\s*([^\n]*)$/gm)) {
      const b = m[1].replace(/[:.]$/, '').trim();
      if (/^[+\-–−]\d/.test(b)) { ab = abilities(b); break; }
      if (/^ability score/i.test(b)) { ab = abilities(m[2].split(/[.:](?:\s|$)/)[0]); break; }
    }
    if (!n || !ab || (!Object.keys(ab.adj).length && !ab.any)) continue;
    const size = (std.match(/\b(?:are|is) (Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan) creatures?/) || [])[1] || 'Medium';
    // "a base speed of 30 feet ... a fly speed of 60 feet (average)" on the same line
    let speed = '30 ft.';
    const sl = std.split('\n').find(l => /base (?:land )?speed of (?:only )?\d+ feet/i.test(l));
    if (sl) {
      speed = sl.match(/base (?:land )?speed of (?:only )?(\d+) feet/i)[1] + ' ft.';
      for (const x of sl.matchAll(/(fly|swim|climb|burrow) speed of (\d+) feet(?: \((\w+)\))?/gi)) speed += ', ' + x[1].toLowerCase() + ' ' + x[2] + ' ft.' + (x[3] ? ' (' + x[3].toLowerCase() + ')' : '');
    }
    let type = 'humanoid', sub = SUBS[slug] || slug.replace(/-/g, ' ').replace(/ies$/, 'y').replace(/s$/, '');
    const tm = std.match(/are (native )?(aberration|construct|fey|monstrous humanoid|humanoid|outsider|plant|undead)s? with the ([\w\s,-]+?) subtypes?\b/i);
    if (tm) { type = tm[2].toLowerCase(); sub = (tm[1] ? ['native'] : []).concat(tm[3].split(/,\s*|\s+and\s+/).map(s => s.trim().toLowerCase())).filter((x, i, a) => x && a.indexOf(x) === i).join(', '); }
    else {
      // "Trox are monstrous humanoids.", "Ghorans have the plant type but..."
      const t2 = std.match(/\b(?:are (?:native )?(aberration|construct|fey|monstrous humanoid|humanoid|outsider|plant|undead)s?[.,]|have the (aberration|construct|fey|monstrous humanoid|humanoid|outsider|plant|undead) type)/i);
      if (t2) { type = (t2[1] || t2[2]).toLowerCase(); if (type !== 'humanoid' && !SUBS[slug]) sub = ''; }
    }
    const senses = [];
    const dv = std.match(/^(?:- )?\*\*(Superior )?Darkvision\*\*[^\n]*?(\d+) feet/mi);
    if (dv) senses.push('darkvision ' + dv[2] + ' ft.');
    if (/^(?:- )?\*\*Low-Light Vision\*\*/mi.test(std)) senses.push('low-light vision');
    races.push(Object.assign({ n, u: 'characters/races/' + slug + '/', adj: ab.adj, size, speed, type, sub, senses: senses.join(', ') }, ab.any ? { any: ab.any } : {}));
  }
}

const out = path.join(DOCS, 'tools', 'enemy-builder-data.json');
// ---- choice lists: the class features that are "pick N from a list" (rogue talents, ninja tricks, slayer talents, rage
// powers, discoveries, infusions, utility wild talents). The builders open a box to pick them when an enemy has the
// feature (docs/javascripts/enemy-builder.js, CHOICE_RULES). Each option: { n, t (Ex/Su/Sp), lvl (lowest class level),
// adv (an advanced talent or master trick: from 10th level), pre (prerequisites), text, link }.
// A page section's options are its "#### Name (Ex)" headings, its "**Name (Ex)**: text" or "*Name* *(Ex)*: text"
// paragraphs, and its table rows (| Talent | Prerequisites | Benefit |). Sections whose heading says Advanced or
// Master are the advanced options.
// With keepSec, each option also carries `sec`: the text of the heading it sits under (e.g. "Battle Mystery").
function sectionOptions(file, take, keepSec) {
  const page = read('characters/classes/' + file).replace(/\r/g, ''), link = 'characters/classes/' + file.replace(/\.md$/, '/');
  const out = [], stack = [];
  let cur = null, head = null;
  const inSection = () => stack.some(hd => take(hd.text, hd.depth));
  const adv = () => stack.some(hd => /advanced|master tricks|masterful tricks|greater exploits/i.test(hd.text));
  const sec = () => stack.length ? stack[stack.length - 1].text : '';
  const done = () => {
    if (!cur) return;
    const text = plain(cur.lines.join('\n'));
    const type = (cur.name.match(/\((Ex|Su|Sp)\)/) || [])[1] || '';
    const n = cur.name.replace(/\s*\((Ex|Su|Sp)(?:,\s*(?:Ex|Su|Sp))*\)\s*/g, ' ').replace(/\\?\*+/g, '').replace(/\s+/g, ' ').trim();
    const lvl = +((text.match(/(?:at least|of at least) (\d+)(?:st|nd|rd|th) level/i) || [])[1] || 0);
    if (n && !/^(advanced talents|master tricks)$/i.test(n) && text) out.push(Object.assign({ n, t: type, lvl, adv: cur.adv, pre: cur.pre || '', text: short(text, 400), link: link + '#' + cur.anchor }, keepSec ? { sec: cur.sec } : {}));
    cur = null;
  };
  let table = null;
  for (const line of page.split('\n')) {
    const h = line.match(/^(#+)\s+(.+?)\s*$/);
    if (h) {
      done(); table = null;
      const depth = h[1].length;
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
      // a "####" under a talents section is one option; anything else is a section
      const parent = stack.length && inSection();
      if (depth >= 4 && parent) { cur = { name: h[2], lines: [], adv: adv(), anchor: anchor(clean(h[2])), sec: sec() }; continue; }
      stack.push({ depth, text: clean(h[2]) }); head = anchor(clean(h[2]));
      continue;
    }
    if (!inSection()) continue;
    if (/^\|/.test(line)) {
      done();
      const c = cells(line);
      if (!table) { table = /^(talent|trick|name)$/i.test(c[0]) ? { pre: c.findIndex(x => /prereq/i.test(x)), ben: c.findIndex(x => /benefit|description/i.test(x)) } : false; continue; }
      if (!table || /^-+$/.test(c[0]) || !c[0]) continue;
      cur = { name: c[0], lines: [c[table.ben >= 0 ? table.ben : 1] || ''], pre: table.pre >= 0 && !/^[—–-]$/.test(c[table.pre]) ? c[table.pre] : '', adv: adv(), anchor: head, sec: sec() };
      done();
      continue;
    }
    table = null;
    const para = line.match(/^\*\*((?:[^*]|\\\*)+?)\*\*\s*:?\s*(.*)$/) || line.match(/^\*([^*]+?)\**\s*\*?\((Ex|Su|Sp)\)\*?\s*:\s*(.*)$/);
    if (para && /:/.test(line.slice(0, line.indexOf(para[para.length - 1]) + 1))) {
      done();
      const name = para.length === 4 ? para[1] + ' (' + para[2] + ')' : para[1].replace(/:$/, '');
      cur = { name, lines: [para[para.length - 1]], adv: adv(), anchor: head, sec: sec() };
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  done();
  return out;
}
const sectionIs = (...names) => text => names.some(n => n instanceof RegExp ? n.test(text) : text.replace(/\s*\((Ex|Su|Sp)\)$/, '') === n);
// options that can't be taken before class level `min`
const atLevel = (opts, min) => opts.map(o => Object.assign({}, o, { lvl: Math.max(o.lvl, min) }));
function mergeOptions(...lists) {
  const seen = new Set(), out = [];
  for (const o of lists.flat()) {
    const k = o.n.toLowerCase().replace(/’/g, "'");
    if (seen.has(k)) continue;
    seen.add(k); out.push(o);
  }
  return out.sort((a, b) => a.n.localeCompare(b.n));
}
// the options of a list whose names are in `names` (case-insensitive), as non-advanced options
const pickFrom = (opts, names) => opts.filter(o => names.includes(o.n.toLowerCase().replace(/’/g, "'"))).map(o => Object.assign({}, o, { adv: false }));
// a wild talent of spell level N can be learned at kineticist level 2N - 1
const wildTalents = re => Object.values(kineticist.talents).filter(t => re.test(t.type)).map(t => ({
  n: t.n, t: (t.type.match(/\((Ex|Su|Sp)\)/) || [])[1] || (/infusion/.test(t.type) ? 'Su' : ''), lvl: Math.max(1, 2 * t.level - 1), adv: false,
  pre: t.pre, el: t.element, text: (t.element ? capitalize(t.element) + ' ' + t.type + ', level ' + t.level + ', burn ' + t.burn + '. ' : '') + t.text,
  link: 'characters/classes/' + t.page + '/#' + t.u }));
// oracle revelations: the paragraphs of a mystery section that are not revelations are dropped; each mystery's Final
// Revelation is an advanced option (20th level) named after its mystery, so they don't merge into one.
const revelations = (file, take) => sectionOptions(file, take, true)
  .filter(o => !/^(typical deities|class skills|bonus spells|revelations)$/i.test(o.n))
  .map(o => {
    const { sec, ...rest } = o;
    if (!/^final revelation$/i.test(o.n)) return rest;
    const m = sec.replace(/\s*Mystery$/i, '');
    return Object.assign(rest, { n: 'Final Revelation' + (m && !/revelation/i.test(m) ? ' (' + m + ')' : ''), adv: true, lvl: 20 });
  });
// the qinggong monk's ki powers (monk-archetypes.md): one "**4th-Level Ki Powers**: name (cost), ..." paragraph per level
function qinggongKiPowers() {
  const page = read('characters/classes/monk-archetypes.md').replace(/\r/g, '');
  const out = [];
  for (const line of page.split('\n')) {
    const m = line.match(/^\*\*(\d+)(?:st|nd|rd|th)-Level Ki Powers\*\*:\s*(.+)$/);
    if (!m) continue;
    const items = []; let depth = 0, buf = '';
    for (const ch of m[2].replace(/\.\s*$/, '')) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { items.push(buf); buf = ''; } else buf += ch;
    }
    items.push(buf);
    for (const it of items) {
      const s = it.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\\?\*+/g, '').replace(/†/g, '').trim();
      const nm = s.match(/^(.+?)\s*(?:\((.*)\))?\s*,?\s*$/);
      if (!nm || !nm[1]) continue;
      const n = nm[1].replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
      out.push({ n: capitalize(n), t: 'Su', lvl: +m[1], adv: false, pre: '', text: 'Qinggong monk ki power' + (nm[2] ? ' (' + nm[2] + ')' : '') + '.', link: 'characters/classes/monk-archetypes/#ki-powers' });
    }
  }
  return out;
}
// paladin mercies and antipaladin cruelties: one bullet ("- *Name*: text" or "• [Name](link): text") per option, under
// "At Nth level, ... adds the following ..." lines (sometimes run onto the end of the previous bullet) or under
// "Nth-Level Mercies" headings. `take` picks the headings whose bullets are options; `sub` is the class word ("paladin").
function bulletOptions(file, take, sub, kind) {
  const page = read('characters/classes/' + file).replace(/\r/g, ''), link = 'characters/classes/' + file.replace(/\.md$/, '/');
  const out = [], levelRe = new RegExp('At (\\d+)(?:st|nd|rd|th) level, an? ' + sub + ' adds the following[^.]*\\.', 'i');
  let on = false, lvl = 3, anc = '';
  for (const line of page.split('\n')) {
    const h = line.match(/^(#+)\s+(.+?)\s*$/);
    if (h) {
      on = take(clean(h[2]), h[1].length);
      if (on) { anc = anchor(clean(h[2])); lvl = +((clean(h[2]).match(/^(\d+)(?:st|nd|rd|th)-Level/) || [])[1] || 3); }
      continue;
    }
    if (!on) continue;
    const lm = line.match(/^At (\d+)(?:st|nd|rd|th) level, an? \w+ adds the following/i);
    if (lm) { lvl = +lm[1]; continue; }
    const b = line.match(/^(?:- |• )\s*(?:\*([^*]+)\*|\[([^\]]+)\]\([^)]*\)|([A-Z][\w' -]*?))\s*:\s*(.*)$/);
    if (!b) continue;
    let text = b[4].replace(/\s*These abilities are (?:not )?cumulative\..*$/i, '');
    const next = text.match(levelRe);
    text = text.replace(levelRe, '').trim();
    const pm = text.match(new RegExp('must have the (\\w+) ' + kind, 'i'));
    out.push({ n: capitalize((b[1] || b[2] || b[3]).trim()), t: 'Su', lvl, adv: false, pre: pm ? capitalize(pm[1]) + ' ' + kind : '', text: short(plain(text), 400), link: link + '#' + anc });
    if (next) lvl = +next[1];
  }
  return out;
}
// ranger combat styles (ranger.md, "Combat Style Feat"): one "**Style**: feats. At 6th level, add feats. At 10th level,
// add feats." paragraph per style; each feat is an option named "Style: Feat", open from the level that style grants it
function combatStyleFeats() {
  const page = read('characters/classes/ranger.md').replace(/\r/g, ''), link = 'characters/classes/ranger/';
  const out = [];
  let on = false, anc = '';
  for (const line of page.split('\n')) {
    const h = line.match(/^(#+)\s+(.+?)\s*$/);
    if (h) { on = /^Combat Style Feat/i.test(clean(h[2])); if (on) anc = anchor(clean(h[2])); continue; }
    if (!on) continue;
    const m = line.match(/^\*\*([^*]+)\*\*:\s*(.+)$/);
    if (!m || !/At 6th level, add/i.test(m[2])) continue;
    const style = m[1].trim();
    const parts = m[2].split(/At (\d+)(?:st|nd|rd|th) level, add\s*/i);
    // parts: [first-list, '6', second-list, '10', third-list]
    for (let i = 0; i < parts.length; i += i ? 2 : 1) {
      const lvl = i ? +parts[i - 1] : 2;
      // the list ends at the first sentence end (a note such as "If you choose Combat Expertise..." follows it)
      const list = parts[i].split(/\.(?:\s|$)/)[0];
      for (const raw of list.split(/,\s*(?:and\s+)?|\s+and\s+(?=\[)/)) {
        const lk = raw.match(/\[([^\]]+)\]\(([^)]*)\)/);
        const name = (lk ? lk[1] : raw).replace(/^\s*and\s+/i, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
        if (!name) continue;
        const featLink = lk && /rules\/feats\//.test(lk[2]) ? lk[2].replace(/^(?:\.\.\/)+/, '').replace(/\.md$/, '/') : link + '#' + anc;
        out.push({ n: style + ': ' + name, t: 'Ex', lvl, adv: false, pre: '', text: name + ' (' + style + ' combat style, from ' + lvl + (lvl === 2 ? 'nd' : 'th') + ' level).', link: featLink });
      }
    }
  }
  return out;
}
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
const choices = {
  'rogue-talent': { n: 'Rogue talents', opts: mergeOptions(
    sectionOptions('rogue.md', sectionIs('Rogue Talents', 'Advanced Talents')),
    sectionOptions('unchained-rogue.md', sectionIs('Rogue Talents', 'Advanced Rogue Talents', 'Unmodified Rogue Talents')),
    sectionOptions('rogue-talents.md', (t, d) => d === 1)) },
  'ninja-trick': { n: 'Ninja tricks', opts: mergeOptions(sectionOptions('ninja.md', sectionIs('Ninja Tricks', 'Master Tricks', 'More Ninja Tricks'))) },
  'slayer-talent': { n: 'Slayer talents', opts: mergeOptions(sectionOptions('slayer.md', sectionIs('Slayer Talents', 'Advanced Talents', 'Poisoner Slayer Talents', 'Samsaran Slayer Talents'))) },
  'investigator-talent': { n: 'Investigator talents', opts: mergeOptions(
    sectionOptions('investigator.md', sectionIs(/^Investigator Talent/, /^Adventurer.s Guide Investigator Talents$/, /^Intrigue Investigator Talents$/))
      .filter(o => !/^(alchemist discovery|rogue talent)$/i.test(o.n)),
    // the alchemist discoveries and rogue talents an investigator can take as talents (investigator.md names them)
    pickFrom(alchemist.discoveries.map(d => ({ n: d.n, t: 'Su', lvl: d.lvl, adv: false, pre: d.needs.join(', '), text: d.text, link: 'characters/classes/alchemist/#discovery-su' })),
      ['combine extracts', 'concentrate poison', 'dilution', 'elixir of life', 'enhance potion', 'eternal potion', 'extend potion', 'infusion', 'mutagen', 'poison conversion']),
    pickFrom(mergeOptions(
      sectionOptions('rogue.md', sectionIs('Rogue Talents')),
      sectionOptions('unchained-rogue.md', sectionIs('Rogue Talents', 'Unmodified Rogue Talents')),
      sectionOptions('rogue-talents.md', (t, d) => d === 1)),
      ['assault leader', 'black market connections', 'camouflage', 'canny observer', 'charmer', 'coax information', 'combat swipe', 'convincing liar', 'cunning trigger', 'deft palm', 'expert leaper', 'fast fingers', 'fast getaway', 'fast picks', 'fast stealth', 'firearm training', 'guileful polyglot', 'grit', 'hard to fool', 'hold breath', 'honeyed words', 'iron guts', 'lasting poison', 'ledge walker', 'major magic', 'minor magic', 'nimble climber', 'peerless maneuver', 'quick disable', 'quick disguise', 'quick trapsmith', 'resilience', 'rogue crawl', 'rope master', 'stand up', 'strong stroke', 'terrain master', 'trap spotter', 'wall scrambler'])) },
  'arcanist-exploit': { n: 'Arcanist exploits', opts: mergeOptions(
    sectionOptions('arcanist.md', sectionIs('Arcanist Exploits', 'Greater Exploits')),
    sectionOptions('arcanist-horror.md', (t, d) => d === 1),
    sectionOptions('arcanist-philanthropic.md', (t, d) => d === 1)) },
  // hexes of the witch and the shaman; major hexes are from 10th level, grand hexes from 18th
  'hex': { n: 'Hexes', opts: mergeOptions(
    sectionOptions('witch.md', sectionIs('Hex')),
    atLevel(sectionOptions('witch.md', sectionIs('Major Hex')), 10),
    atLevel(sectionOptions('witch.md', sectionIs('Grand Hex')), 18),
    sectionOptions('witch-archetypes.md', sectionIs('Hexes')),
    atLevel(sectionOptions('witch-archetypes.md', sectionIs('Major Hexes')), 10),
    atLevel(sectionOptions('witch-archetypes.md', sectionIs('Grand Hexes')), 18),
    sectionOptions('shaman.md', sectionIs('Hex')),
    sectionOptions('shaman-archetypes.md', sectionIs('Hexes'))) },
  // oracle revelations (from the oracle page, the new mysteries in oracle-archetypes.md and the mystery pages)
  'oracle-revelation': { n: 'Oracle revelations', opts: mergeOptions(
    revelations('oracle.md', sectionIs('Revelation', 'Final Revelation')),
    revelations('oracle-archetypes.md', sectionIs('Mysteries')),
    revelations('oracle-mysteries.md', (t, d) => d === 2)) },
  'magus-arcana': { n: 'Magus arcana', opts: mergeOptions(
    sectionOptions('magus.md', sectionIs('Magus Arcana')),
    sectionOptions('magus-archetypes.md', sectionIs('New Magus Arcana', 'Ultimate Combat Magus Arcana'))) },
  // mesmerist tricks; the masterful tricks are advanced options, from 12th level (Manifold Tricks has no entries of its own)
  'mesmerist-trick': { n: 'Mesmerist tricks', opts: mergeOptions(
    sectionOptions('mesmerist.md', sectionIs('Mesmerist Tricks')),
    atLevel(sectionOptions('mesmerist.md', sectionIs('Masterful Tricks')), 12)) },
  // vigilante talents and social talents (vigilante.md); talents with a minimum level of 10th or more are advanced options
  'vigilante-talent': { n: 'Vigilante talents', opts: mergeOptions(
    sectionOptions('vigilante.md', sectionIs('Vigilante Talent', 'Vigilante Talents')).map(o => Object.assign(o, { adv: o.adv || o.lvl >= 10 }))) },
  'social-talent': { n: 'Social talents', opts: mergeOptions(
    sectionOptions('vigilante.md', sectionIs('Social Talent', 'Social Talents')).map(o => Object.assign(o, { adv: o.adv || o.lvl >= 10 }))) },
  // monk ki powers: the unchained monk's (with the Wind and Wave powers) and the qinggong monk's; the classic monk page has no list
  'ki-power': { n: 'Monk ki powers', opts: mergeOptions(
    sectionOptions('unchained-monk.md', sectionIs('Ki Powers')),
    sectionOptions('unchained-monk.md', sectionIs('Wind and Wave Ki Powers')),
    qinggongKiPowers()) },
  // paladin mercies (with the new mercies in paladin-archetypes.md) and antipaladin cruelties
  'paladin-mercy': { n: 'Paladin mercies', opts: mergeOptions(
    bulletOptions('paladin.md', t => /^Mercy( \(Su\))?$/.test(t), 'paladin', 'mercy'),
    bulletOptions('paladin-archetypes.md', t => /^\d+(?:st|nd|rd|th)-Level Mercies$/.test(t), 'paladin', 'mercy')) },
  'antipaladin-cruelty': { n: 'Antipaladin cruelties', opts: mergeOptions(
    bulletOptions('antipaladin.md', t => /^Cruelty( \(Su\))?$/.test(t), 'antipaladin', 'cruelty')) },
  // warpriest blessings (warpriest-blessings.md, with the focused blessings): one "**Name (minor)**:" / "**Name (major)**:"
  // paragraph per power under each "X Blessing" heading; minor blessings are from 1st level, major ones from 10th
  'warpriest-blessing': { n: 'Warpriest blessings', opts: mergeOptions(
    sectionOptions('warpriest-blessings.md', (t, d) => d === 1, true)
      .filter(o => /\((minor|major)\)/i.test(o.n))
      .map(o => {
        const major = /\(major\)/i.test(o.n), { sec, ...rest } = o;
        return Object.assign(rest, { t: 'Su', lvl: major ? 10 : 1, adv: false, n: sec.replace(/\s*Blessing$/i, '') + ': ' + o.n });
      })) },
  // ranger combat styles: the feats each style gives at 2nd, 6th and 10th level, as "Style: Feat" options
  'combat-style-feat': { n: 'Ranger combat style feats', opts: mergeOptions(combatStyleFeats()) },
  'rage-power': { n: 'Rage powers', opts: ragePowers.map(p => ({ n: p.n, t: p.type, lvl: p.lvl, adv: false, pre: p.needs.join(', '), text: p.text, link: p.link })) },
  'discovery': { n: 'Discoveries', opts: alchemist.discoveries.map(d => ({ n: d.n, t: 'Su', lvl: d.lvl, adv: false, pre: d.needs.join(', '), text: d.text, link: 'characters/classes/alchemist/#discovery-su' })) },
  'infusion': { n: 'Infusions', opts: mergeOptions(wildTalents(/infusion/)) },
  'utility-talent': { n: 'Utility wild talents', opts: mergeOptions(wildTalents(/^(utility|defense)/)) }
};

fs.writeFileSync(out, JSON.stringify({ weapons, armors, feats, rolls, classes, mythic, ragePowers, kineticist, alchemist, shifterAspects, oaths, races, choices }));
console.log('choices:', Object.entries(choices).map(([k, v]) => k + ' ' + v.opts.length + (v.opts.some(o => o.adv) ? ' (' + v.opts.filter(o => o.adv).length + ' advanced)' : '')).join(', '));
console.log('races:', races.length, '(' + races.filter(r => r.any).length + ' with a +2 of their choice)');
console.log('oaths:', Object.keys(oaths).length, '(' + (oaths['Oath of Vengeance'] || []).map(o => o.n + ' ' + o.lvl).join(', ') + ')');
console.log('alchemist:', alchemist.discoveries.length, 'discoveries; shifter:', shifterAspects.length, 'aspects');
console.log('kineticist:', Object.keys(kineticist.talents).length, 'wild talents,', Object.keys(kineticist.elements).map(e => e + ' ' + kineticist.elements[e].length).join(', '));
console.log('rage powers:', ragePowers.length, '(' + ragePowers.filter(p => /stance/i.test(p.n)).length + ' stances)');
console.log('mythic:', mythic.abilities.length, 'Unbound Path abilities,', mythic.feats.length, 'mythic feats');
console.log('enemy-builder-data.json:', weapons.length, 'weapons (' + grouped + ' in a weapon group),', armors.length, 'armor,', feats.length, 'feats,', Object.keys(rolls).length, 'spell rolls,', classes.length, 'classes');
