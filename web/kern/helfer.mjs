// Der Helfer: Was er kann, wie er es erklärt und wie er einen getippten Satz versteht. Ohne KI, ohne Netz, ohne Ton.
// Nur was in BEFEHLE steht, kann ausgelöst werden, egal ob jemand tippt, spricht oder später eine KI fragt.
// Ein Satz führt nie selbst etwas aus: Er wählt eine Karte, ausgeführt wird erst nach Antippen. Löschen kommt hier nie hinein.
import { MUSTER } from './muster.mjs'
import { passt } from './set.mjs'

// art: „mach“ kann der Helfer selbst, „zeig“ erklärt nur. orte: wo der Vorschlag von allein erscheint.
export const BEFEHLE = [
	{ id: 'lieder', art: 'mach', orte: ['pult'], titel: 'Such mir Lieder, die jetzt passen', satz: 'Ich suche Titel, die zur laufenden Platte passen. Du entscheidest, was aufgelegt wird.', worte: [[/pass(t|en|end)/, 5], [/vorschl[aä]g/, 4], [/n[aä]chste[sn]? (lied|titel|song)/, 5], [/lied|song|titel|musik/, 1], [/was (soll|kann) ich (jetzt )?(spielen|auflegen)/, 5], [/[aä]hnlich/, 4]] },
	{ id: 'suche', art: 'mach', orte: ['pult'], titel: 'Leg ein bestimmtes Lied auf', satz: 'Tipp einen Titel oder Künstler ein. Ich suche in deiner Plattenkiste.', worte: [[/^(bitte )?(such|find|spiel|leg|zeig)\w* /, 2], [/auflegen|abspielen/, 2], [/(leg|spiel)\w* .+ auf\b/, 2]] },
	{ id: 'angleichen', art: 'mach', orte: ['pult'], titel: 'Mach beide Platten gleich schnell', satz: 'Ich gleiche Tempo und Schläge an. Dann passen die Lieder beim Wechsel zusammen.', worte: [[/gleich ?(schnell|lauf|zeitig)/, 5], [/angleich|synchron|sync|beatmatch/, 5], [/im takt/, 3], [/tempo/, 1]] },
	{ id: 'uebergang', art: 'zeig', orte: ['pult'], titel: 'Von einem Lied ins nächste wechseln', satz: 'Ein guter Übergang braucht vier Handgriffe. Ich zeige sie dir der Reihe nach.', worte: [[/[uü]bergang|[uü]berblend|wechsel|r[uü]ber/, 5], [/crossfader/, 4], [/misch|mix/, 2]] },
	{ id: 'sample', art: 'mach', orte: ['pult', 'klotz'], titel: 'Speicher ein Stück der Platte auf ein Pad', satz: 'Ich nehme die Stelle, an der die Platte gerade steht: den Loop oder die nächsten acht Schläge.', worte: [[/sampl/, 5], [/\bpad/, 3], [/speicher|kopier|nimm|merk/, 1], [/stück|stelle|ausschnitt/, 2]] },
	{ id: 'beat', art: 'mach', orte: ['klotz'], titel: 'Bau mir einen Beat', satz: 'Such dir eine Richtung aus. Ich lege Schlagzeug auf eine freie Sequenz, deine anderen Beats bleiben.', worte: [[/beat|rhythmus|schlagzeug|drum/, 4], [/bau|mach|erstell/, 1], [/vorlage|muster/, 3]] },
	{ id: 'tempo', art: 'mach', orte: ['klotz', 'bass'], titel: 'Mach den Beat schneller oder langsamer', satz: 'Das ändert dein ganzes Projekt. Mit ↶ nimmst du es zurück.', worte: [[/schneller|langsamer/, 8], [/\bbpm\b|tempo|geschwindigkeit/, 4]] },
	{ id: 'einspielen', art: 'zeig', orte: ['klotz'], titel: 'Selbst auf den Pads einspielen', satz: 'Du trommelst, das Studio rückt deine Schläge gerade.', worte: [[/einspiel|aufnehm|aufnahme|trommel/, 4], [/selbst|selber/, 2]] },
	{ id: 'bass', art: 'zeig', orte: ['bass'], titel: 'Einen Bass dazu bauen', satz: 'Kick und Bass sind ein Team. Wenige Töne reichen.', worte: [[/bass/, 4]] },
	{ id: 'stimme', art: 'zeig', orte: ['band'], titel: 'Deine Stimme aufnehmen', satz: 'Mit Kopfhörern, sonst nimmt das Mikrofon die Musik mit auf.', worte: [[/stimme|sing|rap|mikro|gesang|tonhilfe/, 5], [/aufnehm|aufnahme/, 2]] },
	{ id: 'wav', art: 'mach', orte: ['klotz', 'band'], titel: 'Mein Lied als Datei speichern', satz: 'Du bekommst eine WAV-Datei für Handy, Auto oder Freunde.', worte: [[/\bwav\b|datei|export|herunterlad|handy/, 5], [/speicher|fertig|sicher/, 3]] },
	{ id: 'zurueck', art: 'mach', orte: [], titel: 'Nimm die letzte Änderung zurück', satz: 'Das gilt für Beats, Pads, Bass und Aufnahmen. Platten und Mischpult bleiben, wie sie sind.', worte: [[/r[uü]ckg[aä]ngig|zur[uü]ck|undo/, 5], [/kaputt|falsch|vermurkst|aus versehen/, 4]] },
	{ id: 'knopf', art: 'mach', orte: ['pult', 'klotz', 'bass', 'band'], titel: 'Was macht dieser Knopf?', satz: 'Tipp danach auf irgendeinen Knopf. Er tut dann nichts, ich erkläre ihn nur.', worte: [[/was (macht|ist|bedeutet|hei[sß]t)/, 4], [/kn[oö]pf|regler|taste/, 3], [/erkl[aä]r|versteh|hilfe/, 2]] },
]
export const befehl = (id) => BEFEHLE.find((x) => x.id === id)

const STILE = [['grund', /grundbeat|einfach\w* beat/], ['rock', /\brock/], ['reggaeton', /regg?a|dembow|latin/], ['funk', /\bfunk/], ['hiphop', /hip.?hop|boom.?bap|\brap/], ['house', /house|techno|club/], ['trap', /trap|drill/], ['dnb', /drum.{0,4}bass|dnb|jungle/], ['disco', /disco|party/], ['lofi', /lo.?fi|chill|ruhig|entspannt/]]
const FUELL = /^(?:bitte|mir|mal|doch|was|etwas|ein|eine|einen|das|den|die|lied|song|titel|musik|von)\s+/

// „speicher das Sample auf Pad B5“ → { pad: 20 }. Bank A ist gemeint, wenn niemand eine nennt.
export function daten(satz) {
	const s = satz.toLowerCase().trim(), aus = {}
	const pad = /\bpad\s*(?:nummer\s*)?([a-d])?\s*-?(\d{1,2})\b/.exec(s)
	if (pad && Number(pad[2]) >= 1 && Number(pad[2]) <= 16) aus.pad = 'abcd'.indexOf(pad[1] || 'a') * 16 + Number(pad[2]) - 1
	const rille = /\b(?:platte|rille|deck|auf|von)\s+([ab])\b/.exec(s)
	if (rille) aus.rille = rille[1]
	const stil = STILE.find(([, r]) => r.test(s))
	if (stil) aus.muster = stil[0]
	const bpm = /\b(\d{2,3})\s*bpm\b|\b(?:tempo|auf)\s+(\d{2,3})\b/.exec(s), b = Number(bpm?.[1] || bpm?.[2])
	if (b >= 50 && b <= 200) aus.bpm = b
	else if (/schneller/.test(s)) aus.schritt = 5
	else if (/langsamer/.test(s)) aus.schritt = -5
	const such = /^(?:bitte\s+)?(?:such|find|spiel|leg|zeig)\w*\s+(.+)$/.exec(satz.trim().toLowerCase())
	if (such) {
		let w = such[1].replace(/\s+(?:auf(?:\s+(?:platte|rille|deck))?(?:\s+[ab])?|raus|heraus|ab|bitte)$/, '').trim()
		while (FUELL.test(w)) w = w.replace(FUELL, '')
		if (w.length > 1) aus.wort = w.slice(0, 80)
	}
	return aus
}

// Bester Treffer zuerst. Leer heißt: nicht verstanden, dann zeigt die Oberfläche ihre Vorschläge.
export function verstehe(satz) {
	const s = String(satz).toLowerCase().trim().slice(0, 200)
	if (s.length < 3) return []
	const d = daten(s), punkte = BEFEHLE.map((b) => ({ b, p: b.worte.reduce((n, [r, w]) => n + (r.test(s) ? w : 0), 0) }))
	const von = (id) => punkte.find((x) => x.b.id === id)
	if (d.muster) von('beat').p += /beat|bau|mach|schlagzeug/.test(s) ? 4 : 1
	if (d.pad != null) von('sample').p += 3
	if (d.wort && !/pass(t|en|end)|vorschl|[aä]hnlich/.test(s) && d.pad == null) von('suche').p += 3
	return punkte.filter((x) => x.p > 1).sort((x, y) => y.p - x.p).slice(0, 4).map((x) => ({ befehl: x.b, daten: d }))
}

export const vorschlaege = (ort) => BEFEHLE.filter((b) => b.orte.includes(ort))

// Reiht Titel danach, wie gut sie zu `jetzt` passen. Der Grund nennt nur, was wirklich bekannt ist.
// befunde: Titelkennung → {bpm, camelot}, nur von Titeln, die schon einmal auf einer Platte lagen.
export function passende(jetzt, titel, { befunde = new Map(), lief = () => false, hoechstens = 5 } = {}) {
	const hier = { bpm: jetzt.bpm, camelot: jetzt.camelot }, namen = new Set([jetzt.titel.toLowerCase()]), aus = []
	for (const t of titel) {
		const name = t.titel.toLowerCase()
		if (t.id === jetzt.id || namen.has(name) || lief(t.id)) continue
		namen.add(name)
		const v = passt(hier, befunde.get(t.id)), gruende = []
		let wert = 0
		if (v.tempo != null) { wert += v.tempo <= 8 ? 4 - v.tempo / 4 : -3; if (v.tempo <= 3) gruende.push('fast gleich schnell'); else if (v.tempo <= 8) gruende.push('ähnlich schnell') }
		if (v.tonart === 'gleich' || v.tonart === 'nachbar') { wert += 1.5; gruende.push('Tonart passt') }
		if (jetzt.genre && t.genre === jetzt.genre) { wert += 2; gruende.push(`auch ${t.genre}`) }
		if (jetzt.jahr && t.jahr) { const j = Math.abs(jetzt.jahr - t.jahr); wert += Math.max(0, 2 - j / 5); if (j <= 3) gruende.push('gleiche Zeit') }
		aus.push({ t, wert, grund: gruende.join(' · ') || 'zum Ausprobieren' })
	}
	return aus.sort((x, y) => y.wert - x.wert).slice(0, hoechstens)
}
export { MUSTER }
