// Studio 95: baut das Klangwerk auf Knopfdruck auf und verbindet Geräte, Speicher und Oberfläche.
import { beschrifte, TEILE, dialog, fader, h, knopf, lernen, pegelleiste, sage, taster, zeit } from './ui/teile.mjs'
import { Klangwerk } from './geraete/klangwerk.mjs'
import { Rille } from './geraete/rille.mjs'
import { Klaenge, Klotz, rechneWav } from './geraete/klotz.mjs'
import { KITS } from './kern/trommeln.mjs'
import { Verlauf, neueId, neuesPad, neuesProjekt, wav } from './kern/projekt.mjs'
import { Abend, letzterStand } from './geraete/abend.mjs'
import { AbendAnsicht } from './ui/abend.mjs'
import { Absage, BeamerSeite, FensterSeite, TonSeite, ersatzschloss } from './kern/leitung.mjs'
import { Leitstelle } from './geraete/leitstelle.mjs'
import { Bedienfenster } from './ui/fenster.mjs'
import { Beamer } from './ui/beamer.mjs'
import { Pult } from './ui/pult.mjs'
import { Plattenkiste } from './ui/musik.mjs'
import { KlotzAnsicht } from './ui/klotz.mjs'
import { BassAnsicht } from './ui/bass.mjs'
import { BandAnsicht } from './ui/band.mjs'
import { Helfer } from './ui/helfer.mjs'
import { stufenwahl, zeigeStufe } from './ui/stufen.mjs'
import { Schule } from './ui/schule.mjs'
import { Midi } from './ui/midi.mjs'
import * as quelle from './quelle.mjs'
import * as speicher from './speicher.mjs'
import { entpacke, packe } from './kern/beatcode.mjs'
import { UEBUNG, istEigenes, stummeSpuren, uebungsprojekt, PADS } from './kern/rhythmus.mjs'

const NAMEN = { pult: 'Plattenspieler', klotz: 'Beatbox', bass: 'Bass', band: 'Stimme & Band' }
const $ = (s) => document.querySelector(s)
const ORTE = { pult: ['Platten', 'platten'], klotz: ['Beatbox', 'pads'], bass: ['Bass', 'bass'], band: ['Stimme', 'mikro'] }
const bildschirmTeile = [['pult', 'Pult', 'mischer'], ['rille-a', 'Rille A', ''], ['mischpult', 'Mischer', 'mischer'], ['rille-b', 'Rille B', ''], ['kiste', 'Musik', 'musik'], ['abend', 'Abend', 'mond']]
const S = { umschalt: false, ansichten: {}, ansicht: 'pult' }
if (['localhost', '127.0.0.1'].includes(location.hostname) || location.hostname.endsWith('.invalid')) globalThis.STUDIO = S // nur für die Prüfung am eigenen Rechner

// ---- Rechnen im Hintergrund ----
let arbeiter, auftragNr = 0
const auftraege = new Map()
function analysiere(l, r, rate) {
	if (!arbeiter) {
		arbeiter = new Worker(new URL('kern/analyse-worker.js', import.meta.url), { type: 'module' })
		arbeiter.onmessage = ({ data: d }) => { const [ja, nein] = auftraege.get(d.id) || []; auftraege.delete(d.id); if (d.fehler || !d.analyse) nein?.(new Error(d.fehler || 'Analyse fehlgeschlagen')); else ja?.(d) }
		arbeiter.onerror = () => { for (const [, nein] of auftraege.values()) nein(new Error('Analyse fehlgeschlagen')); auftraege.clear(); arbeiter = null }
	}
	return new Promise((ja, nein) => {
		const id = ++auftragNr, a = l.slice(), b = r === l ? a : r.slice()
		auftraege.set(id, [ja, nein])
		arbeiter.postMessage({ id, links: a, rechts: b, rate }, b === a ? [a.buffer] : [a.buffer, b.buffer])
	})
}

// ---- Platten ----
// Ohne Rückfragen und Meldungen: Das brauchen Hand und Automatik gleichermaßen. Fehler wirft es, `false` heißt: überholt.
S.ladeAuf = async (n, t, { bytes, auto = false } = {}) => {
	const r = S.rillen[n], nr = (r.ladeNr = (r.ladeNr || 0) + 1)
	r.abbruch?.abort(); const { signal } = (r.abbruch = new AbortController())
	try {
		r.laedt(0.02)
		bytes ??= t.datei ? await t.datei.arrayBuffer() : await quelle.ton(t.id, (x) => { if (nr === r.ladeNr) r.laedt(x) }, signal, auto)
		if (nr !== r.ladeNr) return false
		const alt = t.id && await speicher.titelHolen(t.id).catch(() => null)
		const da = (x) => { if (x.detail === 'geladen' && nr === r.ladeNr) r.laedt(null) }
		r.addEventListener('stand', da)
		// Eine laufende Platte tauscht nur der DJ selbst aus, nie die Automatik.
		try { if (!await r.lade(t, bytes, analysiere, () => nr === r.ladeNr && !(auto && r.motor))) { if (nr === r.ladeNr) r.laedt(null); return false } } finally { r.removeEventListener('stand', da) }
		if (alt && r.titel === t) { if (alt.gitter) r.gitter = alt.gitter; r.hotcues = r.hotcues.map((x, i) => x ?? alt.hotcues?.[i] ?? null); r.cue = alt.cue ?? r.cue; if (!r.motor) r.springe(r.cue); r.melde('gemerkt'); S.titelMerken(r) }
		return r.titel === t
	} catch (e) {
		if (nr !== r.ladeNr) return false
		r.laedt(null); throw e
	}
}
S.auflegen = async (n, t) => {
	const fuer = S.kiste.fuer
	const r = S.rillen[n]
	if (r.motor && S.werk.kanaele[n].werte.fader > 0.05 && !(await frage(`Rille ${n.toUpperCase()} läuft gerade.`, 'Trotzdem wechseln'))) return
	S.abend.vonHand(n); const mein = r.vonHand = (r.vonHand || 0) + 1
	try {
		// Bricht eine Umwandlung ab, sieht das für den Browser wie ein kurzer, fertiger Titel aus.
		if (!(await S.ladeAuf(n, t))) return
		// Zurück zur Platte erst, wenn der Titel liegt, und nie mitten aus der nächsten Suche heraus.
		if (fuer && S.kiste.fuer === fuer && !document.activeElement?.matches('.kiste input')) S.zeigeTeil('rille-' + n)
		if (t.dauer && r.dauer < t.dauer * 0.9 - 2) sage('Von diesem Titel ist nur ein Teil angekommen. Lade ihn noch einmal.', 'fehler')
	} catch (e) {
		sage(e.name === 'EncodingError' ? 'Diese Datei kann der Browser nicht abspielen.' : e.message, 'fehler')
	} finally { if (r.vonHand === mein) r.vonHand = 0 }
}
// Eine Automatik, die auf einen zugedrehten Kanal blendet, macht Stille.
S.freimachen = (n) => {
	const w = S.werk.kanaele[n].werte, setze = (was, x) => { TEILE.get(`mix-${n}-${was}`).setzeWert(x) }
	if (w.fader < 0.5) setze('fader', 0.85)
	if (Math.abs(w.filter) > 0.03) setze('filter', 0)
	for (const b of ['tief', 'mitte', 'hoch']) { if (w.kill[b]) TEILE.get(`mix-${n}-aus-${b}`).druecke(true); if (w[b] < -0.3) setze(b, 0) }
}
S.titelMerken = (r) => { if (r.titel?.id && r.gitter) speicher.titelMerken(r.titel.id, { gitter: r.gitter, hotcues: r.hotcues, cue: r.cue }).catch(() => {}) }

// ---- Pads und Samples ----
S.neuesSample = async ({ l, r = null, rate, name }, streng = false) => {
	const s = { id: neueId('s'), name: String(name).slice(0, 60), rate, l, r }
	await speicher.sampleSichern(s).catch((e) => { if (streng) throw e; sage('Der Speicher des Browsers ist voll. Exportiere dein Projekt als Datei.', 'fehler') })
	S.klaenge.setze(s)
	return { art: 'sample', id: s.id }
}
S.freiesPad = () => { const p = S.projekt.pads, von = S.ansichten.klotz.bank * 16; for (let i = 0; i < 64; i++) { const n = (von + i) % 64; if (!p[n].ton) return n } return S.projekt.pads.findIndex((x, i) => i >= 48 && x.ton?.art === 'kit' && !S.projekt.sequenzen.some((q) => q.ereignisse.some((e) => e.pad === i))) }
S.legeAufPad = async (n, daten) => {
	let spitze = 0
	for (const k of [daten.l, daten.r]) if (k) for (const x of k) spitze = Math.max(spitze, Math.abs(x))
	if (spitze < 0.001) return sage('Da war nichts zu hören.', 'fehler')
	const g = Math.min(8, 0.9 / spitze); if (Math.abs(g - 1) > 0.05) for (const k of [daten.l, daten.r]) if (k) for (let i = 0; i < k.length; i++) k[i] *= g
	S.projekt.pads[n] = neuesPad(await S.neuesSample(daten))
	S.geaendert(); S.ansichten.klotz.neu(); S.ansichten.klotz.waehle(n)
	S.ereignis('sample')
}
S.aufsPad = async (r, n) => {
	if (!r.titel) return sage(`Auf Rille ${r.name.toUpperCase()} liegt keine Platte.`)
	n ??= S.freiesPad(); if (n < 0) return sage('Es ist kein Pad mehr frei.', 'fehler')
	const takt = r.gitter
	const von = r.loop ? r.loop.von : takt ? r.schlag(r.stelle) : r.stelle, bis = r.loop ? r.loop.bis : von + (takt ? 8 * 60 / takt.bpm : 4)
	await S.legeAufPad(n, { ...(await r.ausschnitt(von, bis)), name: r.titel.titel })
	sage(`Liegt auf Pad ${'ABCD'[Math.floor(n / 16)]}${n % 16 + 1}. Du findest es unter „Beatbox“.`)
}
S.dateiAufsPad = async (f, n = S.freiesPad()) => {
	if (n < 0) return sage('Es ist kein Pad mehr frei.', 'fehler')
	try {
		const b = await S.werk.ctx.decodeAudioData(await f.arrayBuffer()), L = Math.min(b.length, 60 * b.sampleRate)
		await S.legeAufPad(n, { l: b.getChannelData(0).slice(0, L), r: b.numberOfChannels > 1 ? b.getChannelData(1).slice(0, L) : null, rate: b.sampleRate, name: f.name.replace(/\.[^.]+$/, '') })
		sage(b.length > L ? 'Geladen, die ersten 60 Sekunden.' : 'Geladen.')
	} catch { sage('Diese Datei kann der Browser nicht abspielen.', 'fehler') }
}

// ---- Projekt ----
let sicherUhr
S.geaendert = () => {
	if (!S.verlauf.merke(S.projekt)) return
	zeigeStand(); clearTimeout(sicherUhr); sicherUhr = setTimeout(S.sichern, 600)
}
// Aus der Übung wird ein eigenes Projekt. Auch der letzte Stand im Verlauf bekommt die neue Kennung.
function behalteUebung() { const p = S.projekt; p.id = neueId('p'); if (p.name === 'Rhythmus üben') p.name = 'Mein Rhythmus'; S.uebungAn = null; S.verlauf.jetzt = JSON.stringify(p) }
// Sagt, ob es geklappt hat. Wer danach das Projekt wechselt, muss das prüfen.
S.sichern = async () => { clearTimeout(sicherUhr); sicherUhr = null; if (S.projekt.id === UEBUNG && istEigenes(S.projekt)) { behalteUebung(); zeigeStand(); sage(`Das ist jetzt dein eigenes Projekt: „${S.projekt.name}“.`) } try { await speicher.sichern(S.projekt); localStorage.setItem('studio95.zuletzt', S.projekt.id); return true } catch { sage('Speichern hat nicht geklappt. Exportiere dein Projekt als Datei.', 'fehler'); return false } }
S.setzeProjekt = (p, neuerVerlauf = true) => {
	const lief = S.klotz.laeuft && neuerVerlauf; if (lief) S.klotz.stopp()
	S.projekt = S.klotz.projekt = p; if (neuerVerlauf) { S.verlauf = new Verlauf(p); S.klotz.stumm.clear(); S.uebungAn = null } // „M“ gehört zum vorigen Projekt
	for (const a of Object.values(S.ansichten)) a.neu?.()
	zeigeStand(); S.formen?.() // ein anderer Swing oder ein Beat mehr kann Knöpfe in der Leiste zeigen
}
function rueckgaengig(wieder) {
	if (S.ansichten.band.lauf?.aufnahme) throw new Error('Stopp zuerst die Aufnahme.')
	const p = wieder ? S.verlauf.wieder() : S.verlauf.rueck(); if (!p) return false
	p.id = S.projekt.id // Ältere Stände können noch die Kennung der Übung tragen.
	S.setzeProjekt(p, false); S.sichern(); return true
}
const versuche = (f) => { try { f() } catch (e) { sage(e.message) } }
S.rueckgaengig = () => rueckgaengig(false)
S.ereignis = (was) => S.schule?.ereignis(was)

function speichereDatei(daten, name) { const a = h('a', { href: URL.createObjectURL(daten instanceof Blob ? daten : new Blob([daten], { type: 'audio/wav' })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) }
const dateiname = (x) => x.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 50) || 'Beat'

function frage(text, ja, titel = 'Sicher?') {
	return new Promise((ok) => { let a = false; const d = dialog(titel, h('p', { text }), [h('button.taster', { type: 'button', text: 'Abbrechen', onclick: () => d.close() }), h('button.taster.haupt', { type: 'button', text: ja, onclick: () => { a = true; d.close() } })]); d.addEventListener('close', () => ok(a)) })
}
S.frage = frage
S.speichereDatei = speichereDatei

S.exportieren = () => {
	const wahl = S.projekt.lied.length > 0, lauf = async (spuren) => {
		d.close(); sage('Der WAV-Export rechnet …')
		try {
			for (const nur of spuren ? ['klotz', 'bass', 'band'] : [null]) {
				const k = await rechneWav(S.projekt, S.klaenge, S.werk, { lied: wahl, seq: S.klotz.seq, runden: 2, nur, stumm: S.klotz.stumm, fortschritt: (x) => sage(`Der WAV-Export rechnet … ${Math.round(x * 100)} %`) })
				if (nur && !k[0].some((x) => Math.abs(x) > 0.0005)) continue
				speichereDatei(wav(k, 44100), `${dateiname(S.projekt.name)}${nur ? '_' + nur : ''}_${Math.round(S.projekt.bpm)}bpm.wav`)
			}
			sage('Fertig. Die Datei liegt bei deinen Downloads.'); S.ereignis('export')
		} catch (e) { sage(e.message, 'fehler') }
	}
	const d = dialog('Als WAV speichern', h('p', { text: wahl ? 'Gespeichert wird das ganze Lied.' : `Gespeichert wird Sequenz ${S.klotz.seq + 1}, zweimal hintereinander. Für mehr baust du unter „Lied“ einen Ablauf.` }), [h('button.taster', { type: 'button', text: 'Einzelne Spuren', title: 'Trommeln, Bass und Band als eigene Dateien, zum Weitermischen', onclick: () => lauf(true) }), h('button.taster.haupt', { type: 'button', text: 'Fertige Mischung', onclick: () => lauf(false) })])
}

// ---- Weitergeben und Herholen ----
const VOR_UEBUNG = 'studio95.vor-uebung'
const nimmtAuf = () => { const k = S.ansichten.klotz; if (!S.ansichten.band.lauf?.aufnahme && !S.klotz.aufnahme && !k.mitschnitt && !k.anfrage) return false; sage('Stopp zuerst die Aufnahme.'); return true }
S.nimmtAuf = nimmtAuf
async function neuesOffen(p, text) {
	if (nimmtAuf() || !(await S.sichern()) || nimmtAuf()) return false // Während der Rückfrage kann eine Aufnahme begonnen haben.
	S.klotz.seq = 0; S.klotz.modus = 'sequenz'; S.setzeProjekt(p); S.zeige('klotz')
	if (await S.sichern()) sage(text)
	return true
}
// Ein fremder Beat kommt immer als eigenes Projekt, nie in das offene hinein.
S.oeffneCode = async (eingabe) => {
	if (nimmtAuf()) return false
	try {
		const p = entpacke(eingabe), s = p.sequenzen[0]
		if (!(await frage(`Ein Beat mit ${Math.round(p.bpm)} BPM, ${s.takte === 1 ? '1 Takt' : s.takte + ' Takte'}, ${new Set(s.ereignisse.map((e) => e.pad)).size} Klänge. Er kommt als neues Projekt, deins bleibt, wie es ist.`, 'Öffnen', 'Beat öffnen?'))) return false
		return await neuesOffen(p, 'Der Beat ist da. Drück auf ▶.')
	} catch (e) { sage(e.message, 'fehler'); return false }
}
function teile() {
	try {
		const { code, ohne } = packe(S.projekt, S.klotz.seq), feld = h('textarea.beatcode', { readOnly: true, rows: 4, value: code, 'aria-label': 'Beat-Code', spellcheck: false, onfocus: () => feld.select() })
		const kopiere = (text, was) => async () => { try { await navigator.clipboard.writeText(text); sage(was + ' ist kopiert.') } catch { feld.value = text; feld.focus(); feld.select(); sage('Halt den Text gedrückt und kopier ihn von Hand.') } }
		dialog('Beat teilen', h('div', {}, h('p', { text: `Sequenz ${S.klotz.seq + 1} als Text. Im anderen Studio geht es unter „Projekte“ mit „Code öffnen“ weiter.` }), feld, ohne > 0 && h('p.hinweis', { text: `${ohne === 1 ? 'Ein Pad' : ohne + ' Pads'} mit eigenen Aufnahmen passen nicht in den Code. Dafür gibt es „Als Datei sichern“.` })),
			[h('button.taster', { type: 'button', text: 'Link kopieren', onclick: kopiere(`${location.origin}${location.pathname}#beat=${code}`, 'Der Link') }), h('button.taster.haupt', { type: 'button', text: 'Code kopieren', onclick: kopiere(code, 'Der Code') })])
	} catch (e) { sage(e.message) }
}
function codeOeffnen() {
	const feld = h('textarea.beatcode', { rows: 4, 'aria-label': 'Beat-Code oder Link', spellcheck: false, autocapitalize: 'off', autocomplete: 'off', maxLength: 12500 })
	const d = dialog('Code öffnen', h('div', {}, h('p', { text: 'Füg den Code oder den Link ein.' }), feld), [h('button.taster.haupt', { type: 'button', text: 'Weiter', onclick: async () => { if (await S.oeffneCode(feld.value)) d.close() } })])
	feld.focus()
}
// Rhythmus-Aufgaben haben ein eigenes Projekt. Wohin es danach zurückgeht, übersteht auch ein Neuladen.
S.uebe = async (a) => {
	S.zeige('klotz'); if (nimmtAuf()) return
	const wahl = S.uebeWahl = {}, geklappt = await S.sichern()
	if (wahl !== S.uebeWahl || !geklappt || nimmtAuf()) return
	if (S.projekt.id !== UEBUNG) localStorage.setItem(VOR_UEBUNG, S.projekt.id)
	const k = S.ansichten.klotz
	S.klotz.seq = 0; S.klotz.modus = 'sequenz'; k.kreis = true; k.seite = 'raster'; k.takt = 0; k.pad = PADS[a.waehle]; k.bank = 0
	S.setzeProjekt(uebungsprojekt(a)); for (const n of stummeSpuren(a)) S.klotz.stumm.add(n)
	S.uebungAn = a.id; k.rasterNeu = true; S.sichern()
}
S.uebeNicht = async () => {
	const wahl = S.uebeWahl = {}
	if (S.projekt.id !== UEBUNG || nimmtAuf()) return
	await S.sichern(); if (S.projekt.id !== UEBUNG) return // gerade zum eigenen Projekt geworden
	const da = await speicher.liste().catch(() => []), id = [localStorage.getItem(VOR_UEBUNG), ...da.map((x) => x.id)].find((x) => x !== UEBUNG && da.some((y) => y.id === x)), p = (id && await speicher.laden(id, S.klaenge).catch(() => null)) || neuesProjekt(KITS)
	if (wahl !== S.uebeWahl || S.projekt.id !== UEBUNG) return
	S.klotz.seq = 0; S.setzeProjekt(p); localStorage.removeItem(VOR_UEBUNG); await S.sichern()
}
// Ein Beat-Link: im Ton-Tab gleich öffnen, aus einem Bedienfenster hinüberreichen.
const LINK = globalThis.BroadcastChannel && !new URLSearchParams(location.search).has('beamer') ? new BroadcastChannel('studio95-beat') : null
const nimmLink = () => { if (!location.hash.startsWith('#beat=')) return ''; const x = location.hash; history.replaceState(null, '', location.pathname + location.search); return x }

async function projekte() {
	await S.sichern()
	const alle = await speicher.liste().catch(() => []), name = h('input', { value: S.projekt.name, maxLength: 60, 'aria-label': 'Name des Projekts', onchange: () => { S.projekt.name = name.value.trim() || 'Ohne Namen'; if (S.projekt.id === UEBUNG) behalteUebung(); S.geaendert(); zeigeStand() } })
	const ein = h('input', { type: 'file', accept: '.studio95', hidden: true, onchange: () => oeffne(ein.files[0], 'Projekt geladen.') })
	// Jede Datei kommt als eigene Kopie herein.
	const oeffne = async (datei, text) => { try { await S.sichern(); const p = await speicher.entpacke(await datei, S.klaenge); p.id = neueId('p'); S.setzeProjekt(p); await S.sichern(); d.close(); sage(text) } catch (e) { sage(e.message, 'fehler') } }
	const zeile = (x) => h('li', {}, h('button.taster.klein.breit', { type: 'button', text: `${x.name} · ${Math.round(x.bpm)} BPM`, disabled: x.id === S.projekt.id, onclick: async () => { await S.sichern(); const p = await speicher.laden(x.id, S.klaenge); if (p) { S.setzeProjekt(p); await S.sichern(); d.close() } } }), x.id !== S.projekt.id && taster({ name: `${x.name} löschen`, schild: '×', art: 'klein rund', tu: async (t) => { if (await frage(`„${x.name}“ wird gelöscht. Das lässt sich nicht zurückholen.`, 'Löschen')) { await speicher.loeschen(x.id); t.closest('li').remove() } } }))
	const knopf_ = (t, tu, art = '') => h('button.taster' + art, { type: 'button', text: t, onclick: tu })
	const d = dialog('Projekte', h('div', {}, h('label', {}, 'Dieses Projekt heißt', name), h('ul.projekte', {}, alle.map(zeile)), h('div.zeile', {}, taster({ name: 'Beat teilen', art: 'klein', tu: () => { d.close(); teile() } }), taster({ name: 'Code öffnen', art: 'klein', tu: () => { d.close(); codeOeffnen() } })), h('p.hinweis', { text: 'Projekte liegen nur in diesem Browser. Als Datei kannst du sie sichern oder mitnehmen.' }), ein), [
		knopf_('Alles löschen', async () => { if (await frage('Alle Projekte, Aufnahmen und deine Plattenkiste werden aus diesem Browser gelöscht. Deine Dateien auf dem Gerät bleiben.', 'Alles löschen')) { clearTimeout(sicherUhr); sicherUhr = null; loescht = true; try { await quelle.allesLoeschen(); await speicher.allesLoeschen() } catch { loescht = false; return sage('Es ließ sich nicht alles löschen. Schließ das Studio in anderen Tabs und versuch es noch einmal.', 'fehler') } for (const k of ['studio95.zuletzt', 'studio95.stufe', VOR_UEBUNG, 'studio95.midi', 'studio95.schule', 'studio95.start']) localStorage.removeItem(k); location.reload() } }),
		knopf_('Datei öffnen', () => ein.click()), knopf_('Als Datei sichern', () => speichereDatei(speicher.packe(S.projekt, S.klaenge), dateiname(S.projekt.name) + '.studio95')), knopf_('Neues Projekt', async () => { await S.sichern(); S.setzeProjekt(neuesProjekt(KITS, 'Neuer Beat')); S.sichern(); d.close() }, '.haupt')])
}

async function kopfhoerer() {
	const w = S.werk, zu = async (art, g) => { try { await w.vorhoeren(art, g); d.close(); sage(art === 'aus' ? 'Vorhören ist aus.' : 'Drück am Mischpult auf den Kopfhörer, dann hörst du den Kanal vor.') } catch { sage('Dieser Ausgang lässt sich nicht öffnen.', 'fehler') } }
	const geraete = 'setSinkId' in HTMLMediaElement.prototype ? (await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || []).filter((g) => g.kind === 'audiooutput' && g.deviceId && g.deviceId !== 'default') : []
	const zeile = (t, was, tu) => h('li', {}, h('button.taster.klein.breit', { type: 'button', text: t, onclick: tu }), h('small', { text: was }))
	const d = dialog('Kopfhörer zum Vorhören', h('ul.projekte', {}, zeile('Aus', 'Alles kommt aus einem Ausgang.', () => zu('aus')), zeile('Geteiltes Kabel', 'Links Kopfhörer, rechts Anlage. Dafür gibt es Y-Kabel für wenige Euro.', () => zu('geteilt')), geraete.map((g, i) => zeile(g.label || `Ausgang ${i + 1}`, 'Zweite Soundkarte oder USB-Kopfhörer.', () => zu('zweit', g.deviceId)))))
}

// ---- Kopfzeile ----
let zeigeStand = () => {}
// Alles passt auf den Bildschirm. Wie viel gleichzeitig zu sehen ist, hängt von Breite und Höhe ab (css/flaeche.css).
function formen() {
	// Wer mit der Tastatur auf einem Knopf steht, bleibt dort, auch wenn der Knopf in eine andere Zeile wandert.
	const fokus = document.activeElement
	const b = innerWidth, k = innerHeight
	const alt = document.body.dataset.flaeche
	// Mit offener Schule bleibt am Rechner nur bei viel Breite Platz für alles.
	document.body.dataset.flaeche = b >= (document.body.classList.contains('mit-schule') ? 1700 : 1360) && k >= 800 ? 'gross' : b >= 1000 ? 'quer' : b >= 680 && k >= 900 ? 'hoch' : 'schmal'
	document.body.classList.toggle('flach', k < 620); document.body.classList.toggle('knapp', k < 700)
	// Tablet quer und Rechner: Orte, Werkzeuge und Hilfe teilen sich eine Zeile. Die Hilfe steht dann ganz rechts.
	if (alt !== document.body.dataset.flaeche) (/gross|quer/.test(document.body.dataset.flaeche) ? $('#leiste') : $('#kopf')).append(S.helfer.taste, S.schule.schalter)
	S.falte?.()
	haltFokus(fokus)
}
function haltFokus(e) {
	if (e === document.activeElement || !e?.closest?.('#leiste,#kopf')) return
	(e.checkVisibility() ? e : $('.mehrknopf'))?.focus({ preventScroll: true })
}
function leiste() {
	const k = S.klotz
	const start = taster({ id: 'start', name: 'Start und Stopp', zeichen: 'an', art: 'transport', schalter: true, tu: () => { if (k.laeuft) k.stopp(); else { if (k.modus === 'lied' && S.ansichten.klotz.seite !== 'lied') k.modus = 'sequenz'; k.start(anAnker()) } } })
	const rec = taster({ id: 'aufnahme', name: 'Aufnahme', zeichen: 'aufnahme', art: 'transport rec', schalter: true, hilfe: 'Spielt einen Takt vor und nimmt dann deine Pads auf', tu: () => { k.aufnahme = !k.aufnahme; k.modus = 'sequenz'; if (k.aufnahme && !k.laeuft) k.start({ ...anAnker(), einzaehlen: k.klick }); if (!k.aufnahme) k.melde('fertig'); k.melde('lauf') } })
	const klick = taster({ id: 'klick', name: 'Metronom bei der Aufnahme', schild: 'Klick', zeichen: 'uhr', schalter: true, tu: () => { k.klick = !k.klick; klick.setze(k.klick) } }); klick.setze(true)
	const bpm = h('input.bpmfeld', { type: 'number', min: 50, max: 200, step: 0.1, 'aria-label': 'Tempo in BPM', onchange: () => { if (Number(bpm.value)) { k.tempo(Number(bpm.value)); S.geaendert() } zeigeStand() } })
	let tipps = []
	const tap = taster({ id: 'tap', name: 'Tempo tippen', schild: 'Tap', art: 'klein', tu: () => { const t = performance.now(); tipps = t - (tipps.at(-1) || 0) < 2000 ? [...tipps.slice(-7), t] : [t]; if (tipps.length > 3) { k.tempo(Math.round(600000 / ((t - tipps[0]) / (tipps.length - 1))) / 10); S.geaendert(); zeigeStand() } } })
	const vonPlatte = taster({ id: 'tempo-platte', name: 'Tempo von der laufenden Platte übernehmen', schild: 'Wie Platte', zeichen: 'platten', hilfe: 'Beatbox und Bass laufen im Tempo der Platte und starten auf ihrem Taktanfang', tu: () => { const r = laufende(); if (!r) return sage('Lass zuerst eine Platte mit erkanntem Tempo laufen.'); k.tempo(r.bpm); S.anker = r; vonPlatte.setze(true); S.geaendert(); zeigeStand(); if (k.laeuft) { k.stopp(); k.start(anAnker()) } sage('Beatbox und Bass folgen jetzt der Platte.') } })
	const swing = knopf({ id: 'swing', name: 'Swing', schild: 'Swing', min: 50, max: 75, grund: 50, schritt: 1, wert: S.projekt.swing, zeige: (x) => x + ' %', tu: (x) => { S.projekt.swing = x }, fertig: () => S.geaendert() })
	const laut = knopf({ id: 'gesamt', name: 'Gesamtlautstärke', zeichen: 'laut', min: 0, max: 1, grund: 0.8, zeige: (x) => Math.round(x * 100) + ' %', tu: (x) => S.werk.ende.laut.gain.setTargetAtTime(x ** 1.5 * 1.1, S.werk.ctx.currentTime, 0.02) })
	const pegel = pegelleiste(S.werk.masterPegel, 'Gesamtpegel'); S.masterMale = pegel.male
	const zurueck = taster({ name: 'Rückgängig', zeichen: 'zurueck', art: 'klein rund', tu: () => versuche(() => rueckgaengig(false)) }), wieder = taster({ name: 'Wiederholen', zeichen: 'vor', art: 'klein rund', tu: () => versuche(() => rueckgaengig(true)) })
	const name = taster({ name: 'Projekte', schild: S.projekt.name, zeichen: 'ordner', art: 'projektname', tu: projekte })
	const mit = taster({ id: 'mitschnitt', name: 'Alles mitschneiden', schild: 'Mitschnitt', zeichen: 'aufnahme', art: 'rec mitschnitt', schalter: true, hilfe: 'Nimmt alles auf, was aus dem Studio kommt, zum Beispiel deinen Mix', tu: async () => {
		if (S.mitschnitt) { S.mitschnitt.stopp(); return }
		S.mitschnitt = S.werk.mitschneiden(S.werk.haupt, { hoechstens: 1800, datei: true }); mit.setze(true); sage('Mitschnitt läuft, höchstens 30 Minuten.')
		const d = await S.mitschnitt.ende; S.mitschnitt = null; mit.setze(false); beschrifte(mit, 'aufnahme', 'Mitschnitt')
		speichereDatei(d.blob, `Mix_${new Date().toISOString().slice(0, 10)}.wav`); sage('Dein Mix liegt bei den Downloads.')
	} })
	S.leistenTakt = () => { if (S.mitschnitt) { const s = Math.floor(S.mitschnitt.sekunden); beschrifte(mit, 'halt', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`) } }
	zeigeStand = () => { bpm.value = S.projekt.bpm.toFixed(1); swing.setze(S.projekt.swing); beschrifte(name, 'ordner', S.projekt.name); name.setAttribute('aria-label', 'Projekte: ' + S.projekt.name); zurueck.disabled = !S.verlauf.zurueck.length; wieder.disabled = !S.verlauf.vor.length }
	k.addEventListener('lauf', () => { start.setze(k.laeuft); beschrifte(start, k.laeuft ? 'halt' : 'an'); document.body.classList.toggle('beat-laeuft', k.laeuft); rec.setze(k.aufnahme); S.falte?.() }); k.addEventListener('tempo', () => zeigeStand())
	for (const r of Object.values(S.rillen)) r.addEventListener('stand', (x) => { if (S.anker === r && x.detail === 'pitch' && r.gitter) k.tempo(r.bpm); if (S.anker === r && x.detail === 'geladen') { S.anker = null; vonPlatte.setze(false) } })
	// Auf dem Tablet nimmt der Browser sonst ein Viertel der Höhe weg.
	const voll = document.fullscreenEnabled && taster({ name: 'Vollbild', schild: 'Vollbild', zeichen: 'voll', schalter: true, tu: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => sage('Vollbild geht hier nicht.')) })
	const mehr = taster({ name: 'Mehr Einstellungen', zeichen: 'mehr', art: 'klein rund mehrknopf', tu: () => zu(!$('#leiste').classList.contains('offen')) })
	if (voll) document.addEventListener('fullscreenchange', () => voll.setze(!!document.fullscreenElement))
	$('#leiste').append(h('div.zeile.bauzeile', {}, start, rec, h('label.bpmplatz', {}, bpm, h('small', { text: 'BPM' })), tap, swing), h('div.zeile.rechts', {}, zurueck, wieder, mit, mehr,
		h('div.mehrfeld', {}, vonPlatte, klick, name, taster({ name: 'Kopfhörer', schild: 'Kopfhörer', zeichen: 'ohr', art: 'nur-2', tu: kopfhoerer }), taster({ name: 'Ansicht: wie viel du siehst', schild: 'Ansicht', zeichen: 'auge', art: 'ansichtknopf', tu: () => dialog('Ansicht', stufenwahl()) }), taster({ name: 'MIDI-Geräte', schild: 'MIDI', zeichen: 'stecker', art: 'nur-3', tu: () => S.midi.dialog() }), voll, S.fensterknopf), laut, pegel))
	// Was nicht mehr in die Zeile passt, wandert hinter „⋯“: erst der Mitschnitt, dann Rückgängig, zuletzt Tap und Swing.
	const zeile = $('#leiste'), feld = zeile.querySelector('.mehrfeld')
	S.falte = () => {
		if (zeile.querySelector('.fasst')) return // nie umhängen, was gerade jemand zieht
		const fokus = document.activeElement
		mehr.before(zurueck, wieder, mit); zeile.querySelector('.bpmplatz').after(tap, swing)
		for (const gruppe of [[mit], [zurueck, wieder], [tap, swing]]) if (zeile.scrollWidth > zeile.clientWidth + 1) feld.prepend(...gruppe)
		haltFokus(fokus)
	}
	const zu = S.klappeMehr = (an) => { if (!an && feld.contains(document.activeElement)) mehr.focus({ preventScroll: true }); mehr.setze(an); mehr.setAttribute('aria-expanded', String(an)); zeile.classList.toggle('offen', an) }
	zu(false)
	addEventListener('pointerdown', (x) => { if (!x.target.closest?.('.mehrfeld,.mehrknopf')) zu(false) }, true)
	addEventListener('keydown', (x) => { if (x.key === 'Escape') zu(false) })
	feld.addEventListener('click', () => { if (document.querySelector('dialog[open]')) zu(false) })
}
const laufende = () => ['a', 'b'].map((n) => S.rillen[n]).filter((r) => r.motor && r.gitter).sort((x, y) => S.werk.kanaele[y.name].kreuz.gain.value - S.werk.kanaele[x.name].kreuz.gain.value)[0]
// Startzeit auf dem nächsten Taktanfang der Platte, der wir folgen
function anAnker() {
	const r = S.anker; if (!r?.motor || !r.gitter) return {}
	const d = 240 / r.gitter.bpm, rest = (((r.gitter.versatz - r.stelle) % d) + d) % d / r.pitch
	return { zeit: S.werk.ctx.currentTime + (rest < 0.09 ? rest + d / r.pitch : rest), einzaehlen: false }
}

function zeige(a) {
	if (S.ansicht !== a) S.ansichten[S.ansicht]?.verlassen?.()
	S.ansicht = a; document.body.dataset.ansicht = a
	for (const [k, v] of Object.entries(S.ansichten)) v.e.hidden = k !== a
	document.querySelectorAll('#reiter button').forEach((b) => b.setAttribute('aria-current', b.dataset.ziel === a ? 'page' : 'false'))
	S.falte?.()
}
S.zeige = zeige
// Von der leeren Platte zur Musik und nach dem Auflegen wieder zurück.
S.musikFuer = (n) => { zeige('pult'); S.zeigeTeil('kiste'); S.kiste.fuer = n; S.kiste.liste.focus({ preventScroll: true }) }

function tasten() {
	const feld = (x) => x.target.closest?.('input,select,textarea,dialog')
	addEventListener('keydown', (x) => {
		S.umschalt = x.shiftKey
		if (feld(x)) return
		if ((x.ctrlKey || x.metaKey) && x.code === 'KeyZ') { x.preventDefault(); versuche(() => rueckgaengig(x.shiftKey)); return }
		if (x.code === 'Space' && !x.target.closest?.('button,[role=slider]')) { x.preventDefault(); $('#leiste .transport').click(); return }
		if (S.ansicht === 'klotz' && S.ansichten.klotz.taste(x, true)) { x.preventDefault(); return }
		if (S.ansicht === 'bass' && S.ansichten.bass.taste?.(x, true)) x.preventDefault()
	})
	addEventListener('keyup', (x) => { S.umschalt = x.shiftKey; if (feld(x)) return; if (S.ansicht === 'klotz') S.ansichten.klotz.taste(x, false); if (S.ansicht === 'bass') S.ansichten.bass.taste?.(x, false) })
	addEventListener('blur', () => { S.umschalt = false; S.ansichten.klotz.allesLos() })
	addEventListener('beforeunload', (x) => {
		if (S.mitschnitt || S.ansichten.band.lauf?.aufnahme || (!loescht && S.abend.laeuftGerade)) x.preventDefault()
	})
}

zeigeStufe()
if (!new URLSearchParams(location.search).has('beamer')) $('#einschalten').before(stufenwahl())

// ---- Mehrere Tabs ----
// Genau ein Tab macht Ton und speichert. Jeder weitere ist ein Bedienfenster und spricht mit ihm über diesen Kanal.
const SCHLOSS = 'studio95', ANZEIGE = 'studio95-anzeige', BEAMER = new URLSearchParams(location.search).has('beamer')
const kanal = (name = SCHLOSS) => globalThis.BroadcastChannel ? new BroadcastChannel(name) : { postMessage() {}, close() {} }
let startet = false, fenster = null, versuch = null, loescht = false
// Der Beamer steht oft vor Gästen: Er hängt nur an der Anzeige, nicht an den Listen und Befehlen.
let leitung = S.leitung = BEAMER ? new BeamerSeite({ kanal: kanal(ANZEIGE) }) : new FensterSeite({ kanal: kanal(), anzeige: kanal(ANZEIGE), von: neueId('f'), schlossBelegt: async () => !!(await navigator.locks?.query())?.held.some((x) => x.name === SCHLOSS) })
leitung.addEventListener('lage', () => { if (leitung.lage === 'da' && !startet) alsFenster() })
const fensterTakt = setInterval(() => leitung.takt(), 500)
if (!BEAMER) for (const a of ['pointerdown', 'keydown']) addEventListener(a, () => leitung.bediene(), { capture: true, passive: true })

function alsFenster() {
	if (fenster) return
	versuch = null
	document.title = `${BEAMER ? 'Beamer' : 'Bedienfenster'} · Studio 95`
	$('#auftakt').hidden = true
	fenster = BEAMER ? new Beamer(leitung) : new Bedienfenster(leitung, uebernehmen)
	document.body.dataset.fenster = BEAMER ? 'beamer' : 'plan'
	$('#auftakt').after(fenster.e)
	const reiche = () => { const x = nimmLink(); if (x && LINK) { LINK.postMessage(x); sage('Der Beat wartet im anderen Tab, dort läuft das Studio.') } }
	if (!BEAMER) { reiche(); addEventListener('hashchange', reiche) }
	if (BEAMER) for (const x of ['#kopf', '#leiste', '#auftakt']) $(x).remove()
}
// Nur auf Knopfdruck. Ob der Ton wirklich frei ist, entscheidet in `los` das Schloss, nicht der ausgebliebene Puls.
async function uebernehmen() {
	const stand = await letzterStand()
	document.title = 'Studio 95'
	fenster.weg(); fenster = null; delete document.body.dataset.fenster
	$('#auftakt').hidden = false; document.querySelector('.weiter')?.remove()
	await los(stand)
}
function tonAnschliessen() {
	const zentrale = new Leitstelle(S.abend, { beschaeftigt: () => !!document.querySelector('dialog') })
	clearInterval(fensterTakt); leitung.schliesse()
	leitung = S.leitung = new TonSeite({ kanal: kanal(), anzeige: kanal(ANZEIGE), lauf: neueId('t'), befehle: zentrale.befehle, puls: () => zentrale.puls(), liste: () => zentrale.liste() })
	let kiste = S.abend.kiste.id
	S.abend.addEventListener('liste', () => {
		// Der gewählte Abschnitt gehört zur alten Kiste. In der neuen ginge der nächste Titel verloren.
		if (kiste !== S.abend.kiste.id) { kiste = S.abend.kiste.id; S.abendAnsicht.abschnitt = null }
		leitung.geaendert()
	})
	// Ein Fehler hier darf weder den Ton noch den nächsten Takt treffen.
	let gemeldet = false
	S.klotz.wecker.addEventListener('message', () => { try { leitung.takt() } catch (e) { if (!gemeldet) { gemeldet = true; console.error(e) } } })
	addEventListener('pagehide', (x) => { if (!x.persisted) leitung.schliesse() })
}
function weitereFenster() {
	const auf = (href, text, was) => [h('a.taster', { href, target: '_blank', rel: 'noopener', text, onclick: () => d.close() }), h('small', { text: was })]
	const d = dialog('Weiteres Fenster', h('div.fensterwahl', {}, auf('./', 'Bedienfenster', 'Musik suchen, Schlange und Kisten planen. Der Ton bleibt hier.'), auf('?beamer', 'Beamer', 'Große Anzeige: läuft gerade, als Nächstes.')))
}

// Ohne Web Locks fragt der Tab die anderen. Ohne Kanal bekäme er keine Antwort, dann lieber gar kein Ton als zwei.
function schlossOhneLocks() {
	if (!globalThis.BroadcastChannel) throw new Absage('Dieser Browser erkennt nicht, ob schon ein anderer Tab Musik macht. Nimm einen aktuellen Browser: Chrome, Edge oder Firefox.')
	// Wer es verliert, lädt neu und wird zum Bedienfenster, denn ein anderer Tab macht schon Musik.
	return ersatzschloss({ kanal: kanal(SCHLOSS + '-schloss'), ich: `${Date.now()} ${neueId('s')}`, verloren: () => { loescht = true; location.reload() } })
}

// Ein Klangteil, das nicht ankommt, meldet der Browser als AbortError oder „Failed to fetch“.
const netzfehler = (e) => !navigator.onLine || e?.name === 'AbortError' || /load|fetch|network/i.test(e?.message || '')

// „Noch einmal versuchen“ macht bei demselben Titel weiter wie der gescheiterte Versuch.
async function los(stand = versuch) {
	startet = true; versuch = stand
	const knopf_ = $('#einschalten'); knopf_.disabled = true; knopf_.textContent = 'Geräte laufen warm …'
	let frei
	try {
		// Genau ein Tab macht Musik. Nach einem Neuladen gibt der alte sein Schloss erst nach einem Moment frei.
		// `frei` gibt es wieder her, wenn der Start scheitert.
		frei = navigator.locks ? await new Promise((ja) => navigator.locks.request(SCHLOSS, { signal: AbortSignal.timeout(2500) }, () => new Promise(ja)).catch(() => ja(null))) : await schlossOhneLocks()
		if (!frei) {
			startet = false; knopf_.disabled = false; knopf_.textContent = 'Studio einschalten'; document.querySelector('.weiter')?.removeAttribute('disabled')
			return alsFenster()
		}
		S.werk ||= await Klangwerk.baue(); await S.werk.ctx.resume()
		S.klaenge = new Klaenge()
		const alt = !$('#leer')?.checked && localStorage.getItem('studio95.zuletzt')
		localStorage.setItem('studio95.start', '1')
		S.projekt = (alt && await speicher.laden(alt, S.klaenge).catch(() => null)) || neuesProjekt(KITS)
		S.verlauf = new Verlauf(S.projekt)
		S.klotz = new Klotz(S.werk, S.klaenge, S.projekt)
		S.rillen = { a: new Rille(S.werk, 'a'), b: new Rille(S.werk, 'b') }
		S.abend = new Abend({
			rillen: S.rillen, werk: S.werk, lade: S.ladeAuf, hole: (id, signal) => quelle.ton(id, undefined, signal, true), erreichbar: quelle.erreichbar, freimachen: S.freimachen,
			fuelle: async (genre) => (await quelle.zufall(genre)).titel.filter((t) => t.dauer > 60 && t.dauer < 900), melde: (t, ernst) => sage(t, ernst ? 'fehler' : ''),
		})
		await S.abend.beginne()
		S.klotz.wecker.addEventListener('message', () => S.abend.takt())
		S.kiste = new Plattenkiste(S); S.abendAnsicht = new AbendAnsicht(S)
		S.ansichten.pult = new Pult(S); S.ansichten.pult.e.append(S.kiste.e, S.abendAnsicht.e)
		// Wer Platten oder Mischpult anfasst, hat Vorrang vor der Automatik. Suchen und Vormerken stört sie nicht.
		for (const a of ['pointerdown', 'keydown', 'wheel']) S.ansichten.pult.e.addEventListener(a, (x) => { if (x.target.closest('.rille,.mischpult,.wellenfeld,.kurzpult')) S.abend.griff() }, { capture: true, passive: true })
		S.ansichten.klotz = new KlotzAnsicht(S); S.ansichten.bass = new BassAnsicht(S); S.ansichten.band = new BandAnsicht(S)
		S.midi = new Midi(S); S.schule = new Schule(S); S.helfer = new Helfer(S)
		S.fensterknopf = taster({ name: 'Fenster', schild: 'Fenster', zeichen: 'fenster', art: 'fensterknopf', hilfe: 'Zweites Fenster zum Planen oder für den Beamer', tu: () => weitereFenster() })
		leiste(); zeigeStand()
		$('#reiter').append(...Object.entries(NAMEN).map(([k, n]) => { const b = h('button', { type: 'button', 'aria-label': n, 'data-ziel': k, onclick: () => zeige(k) }); beschrifte(b, ORTE[k][1], ORTE[k][0]); return b }))
		const teile = h('nav.pultteile', { 'aria-label': 'Teil des Pults' }, bildschirmTeile.map(([k, n, bild]) => { const b = h('button', { type: 'button', 'data-teil': k, onclick: () => teil(k === 'pult' ? 'rille-a' : k) }); beschrifte(b, bild, n); return b }))
		const teil = S.zeigeTeil = (k) => {
			S.ansichten.pult.e.dataset.teil = k; if (k !== 'kiste') S.kiste.fuer = null
			if (/^rille/.test(k)) S.ansichten.pult.mehrRegler(false) // offener Mischer verdeckt am Telefon beide Platten
			for (const b of teile.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.teil === k || (b.dataset.teil === 'pult' && /^(rille|misch)/.test(k))))
		}
		teil('kiste'); $('#leiste').prepend(teile)
		$('#studio').append(...Object.values(S.ansichten).map((a) => a.e)); $('#studio').before(S.schule.e)
		S.formen = formen; formen(); addEventListener('resize', formen); document.addEventListener('stufe', formen)
		$('#auftakt').remove(); $('#studio').hidden = false; document.body.classList.add('laeuft')
		const ort = new URLSearchParams(location.search).get('ort'), beat = nimmLink()
		zeige(!stand && Object.hasOwn(NAMEN, ort || '') ? ort : 'pult'); tasten(); S.kiste.beginne()
		S.bereit = speicher.sichern(S.projekt).then(speicher.aufraeumen).catch(() => {})
		addEventListener('hashchange', () => { const x = nimmLink(); if (x) S.oeffneCode(x) })
		if (LINK) LINK.onmessage = (x) => { if (typeof x.data === 'string') S.oeffneCode(x.data) }
		if (S.projekt.id === UEBUNG) S.bereit.then(S.uebeNicht) // Nach dem Neuladen geht es beim eigenen Beat weiter.
		if (beat) S.oeffneCode(beat)
		// Tablets und Handys halten den Ton an, wenn die Seite in den Hintergrund geht.
		document.addEventListener('visibilitychange', () => { if (document.hidden) { if (sicherUhr) S.sichern(); mikroAus() } else S.werk.ctx.resume(); S.abend.wachhalten() })
		addEventListener('pagehide', () => { if (sicherUhr) S.sichern(); mikroAus() })
		const bild = () => { S.ansichten[S.ansicht].male(); S.masterMale(); S.leistenTakt(); S.abendAnsicht.male(); S.schule.male(); S.helfer.male(); requestAnimationFrame(bild) }
		requestAnimationFrame(bild)
		if (stand) S.abend.weiter(stand).catch((e) => sage(e.message, 'fehler'))
		tonAnschliessen()
		document.title = 'Ton · Studio 95'
		localStorage.removeItem('studio95.start')
	} catch (e) {
		console.error(e)
		if (!$('#auftakt')) return // Das Pult steht schon, hier kann Musik laufen. Dann bleibt auch das Schloss.
		S.klotz?.wecker.terminate(); startet = false; frei?.()
		knopf_.disabled = false; knopf_.textContent = 'Noch einmal versuchen'; $('#auftakt p').textContent = e instanceof Absage ? e.message : netzfehler(e) ? 'Die Verbindung war kurz weg. Versuch es noch einmal. Hilft das nicht, lade die Seite neu.' : 'Das Studio ließ sich nicht einschalten. Ein aktueller Browser hilft meistens: Chrome, Edge oder Firefox.'
	}
}
// Im Hintergrund hört das Studio nie zu. Was bis dahin aufgenommen ist, bleibt erhalten.
function mikroAus() { S.ansichten.klotz.verlassen(); S.ansichten.band.verlassen(); S.werk.mikro?.aus() }
// Ist der letzte Start abgestürzt, lässt sich das Studio ohne das letzte Projekt öffnen.
if (localStorage.getItem('studio95.start')) $('#einschalten').after(h('label.notstart', {}, h('input', { type: 'checkbox', id: 'leer' }), 'Letztes Mal hat das Einschalten nicht geklappt. Mit leerem Projekt starten.'))
$('#einschalten').addEventListener('click', () => los())
$('#einschalten').disabled = false // in der Seite gesperrt: Vor dem Laden ginge ein Tipp verloren
if (BEAMER) alsFenster() // auch ohne Ton-Tab nie die Startseite auf der Leinwand
if (!BEAMER) letzterStand().then((s) => {
	if (!s || !$('#einschalten') || startet || fenster) return
	const b = h('button.taster.haupt.weiter', { type: 'button', text: `Weiter bei „${s.titel.titel}“, ${zeit(s.stelle)}`, onclick: () => { b.disabled = true; los(s) } })
	$('#einschalten').before(b); $('#einschalten').classList.remove('haupt')
})
export { TEILE, lernen, fader }
