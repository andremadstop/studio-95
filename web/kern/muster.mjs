// Fertige Grundbeats für den Helfer. Ein Zeichen ist ein Sechzehntel: x normal, X laut, o leise.
import { TAKT } from './uhr.mjs'

const STAERKE = { o: 58, x: 96, X: 120 }
const muster = (id, name, kit, bpm, swing, text, spuren) => ({ id, name, kit, bpm, swing, text, spuren })
export const MUSTER = [
	muster('hiphop', 'Hip-Hop', 'boom-warm', 90, 60, 'Nickt langsam mit dem Kopf', {
		kick: ['X......x..x.....', 'X......x..x..o..'], snare: ['....X.......X...', '....X.......X..o'], 'hat-zu': ['x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.x...'], 'hat-offen': ['................', '..............x.'] }),
	muster('house', 'House', 'house', 124, 50, 'Gerade Kick zum Tanzen', {
		kick: ['X...X...X...X...'], klatschen: ['....x.......x...'], 'hat-offen': ['..x...x...x...x.'], 'hat-zu': ['o..oo..oo..oo..o'] }),
	muster('trap', 'Trap', 'trap', 140, 50, 'Schnelle Hats, viel Platz', {
		kick: ['X.....x...x.....', 'X.....x....x..x.'], klatschen: ['........X.......'], 'hat-zu': ['x.o.x.o.x.o.xoxo', 'x.o.xoxox.o.x.o.'] }),
	muster('dnb', 'Drum ’n’ Bass', 'dnb', 172, 50, 'Sehr schnell', {
		kick: ['X.........x.....'], snare: ['....X.......X...', '....X..o.o..X...'], 'hat-zu': ['x.o.x.o.x.o.x.o.'] }),
	muster('disco', 'Disco', 'disco-funk', 116, 50, 'Fröhlich, für alle', {
		kick: ['X...X...X...X...'], snare: ['....X.......X...'], 'hat-zu': ['x.o.x.o.x.o.x.o.'], 'hat-offen': ['..x...x...x...x.'], perk1: ['....o.......o.oo'] }),
	muster('lofi', 'Lo-Fi', 'lo-fi', 78, 62, 'Zum Runterkommen', {
		kick: ['X.....x.x.......', 'X.....x...x.....'], snare: ['....x.......x...'], 'hat-zu': ['o.o.o.o.o.o.o.o.'], effekt: ['o...............', '................'] }),
	muster('grund', 'Grundbeat', 'boombap', 90, 50, 'Damit fängt alles an', {
		kick: ['X.......X.......'], snare: ['....X.......X...'], 'hat-zu': ['x.x.x.x.x.x.x.x.'] }),
	muster('rock', 'Rock', 'boombap', 112, 50, 'Laut und geradeaus', {
		kick: ['X.....X.X.X.....'], snare: ['....X.......X...'], 'hat-zu': ['x.x.x.x.x.x.x.x.'], 'tom-hoch': ['................', '.............xxx'] }),
	muster('reggaeton', 'Reggaeton', 'afro-latin', 95, 50, 'Dembow zum Tanzen', {
		kick: ['X...X...X...X...'], snare: ['...X..X....X..X.'], 'hat-zu': ['x.x.x.x.x.x.x.x.'], becken: ['...o.......o....'] }),
	muster('funk', 'Funk', 'disco-funk', 102, 50, 'Viele kleine Schläge', {
		kick: ['X..X......X.....'], snare: ['....X..o.o..X...'], 'hat-zu': ['x.o.x.o.x.o.x.o.', 'xoxoxoxoxoxoxoxo'], perk1: ['o.....o...o.....'], bass: ['x..x......x...x.'] }),
]

const leer = (s) => !s.ereignisse.length && !s.bass.length
// Schreibt nie über etwas drüber: erst die gewählte Sequenz, wenn sie leer ist, sonst die nächste freie.
export function freieSequenz(projekt, gewaehlt) {
	return leer(projekt.sequenzen[gewaehlt]) ? gewaehlt : projekt.sequenzen.findIndex(leer)
}

// Legt das Muster ins Projekt. Wirft, wenn kein Platz ist. Gibt zurück, was passiert ist, damit der Helfer es sagen kann.
export function legeMuster(projekt, id, gewaehlt = 0) {
	const m = MUSTER.find((x) => x.id === id)
	if (!m) throw new Error('Diesen Beat kenne ich nicht.')
	return lege(projekt, m, gewaehlt)
}
export function lege(projekt, m, gewaehlt = 0) {
	const seq = freieSequenz(projekt, gewaehlt)
	if (seq < 0) throw new Error('Alle acht Sequenzen sind schon voll. Fang ein neues Projekt an.')
	const ersterBeat = projekt.sequenzen.every(leer)
	// Pads mit eigenen Aufnahmen bleiben unangetastet. Fehlt ein Klang auf den Pads, kommt er auf ein unbenutztes.
	const benutzt = new Set(projekt.sequenzen.flatMap((s) => s.ereignisse.map((e) => e.pad))), pads = {}, neu = {}
	for (const klang of Object.keys(m.spuren)) {
		let n = projekt.pads.findIndex((p, i) => p.ton?.art === 'kit' && p.ton.kit === m.kit && p.ton.klang === klang && !Object.values(pads).includes(i))
		if (n < 0) {
			for (let i = 63; i >= 0 && n < 0; i--) if (!benutzt.has(i) && !Object.values(pads).includes(i) && projekt.pads[i].ton?.art !== 'sample') n = i
			if (n < 0) throw new Error('Auf den Pads ist kein Platz mehr.')
			neu[n] = klang
		}
		pads[klang] = n
	}
	for (const [n, klang] of Object.entries(neu)) Object.assign(projekt.pads[n], { ton: { art: 'kit', kit: m.kit, klang }, laut: 0.8, pan: 0, stimmung: 0, von: 0, bis: 1, an: 0.001, aus: 1, filter: 1, art: 'schlag', rueck: false, choke: klang.startsWith('hat') ? 1 : 0, echo: 0, hall: 0 })
	const s = projekt.sequenzen[seq]
	s.takte = 2; s.ereignisse = []
	for (const [klang, takte] of Object.entries(m.spuren)) for (let t = 0; t < 2; t++) {
		[...takte[t % takte.length]].forEach((z, i) => { if (STAERKE[z]) s.ereignisse.push({ t: t * TAKT + i * 24, pad: pads[klang], v: STAERKE[z], d: 24 }) })
	}
	s.ereignisse.sort((a, b) => a.t - b.t || a.pad - b.pad)
	// Tempo und Swing gelten fürs ganze Projekt. Sie ändern sich nur, wenn sonst noch nichts da ist.
	if (ersterBeat) { projekt.bpm = m.bpm; projekt.swing = m.swing }
	return { seq, name: m.name, tempo: ersterBeat, bpm: projekt.bpm, pads }
}
