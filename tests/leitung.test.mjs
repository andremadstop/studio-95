import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Absage, BeamerSeite, FRIST, FensterSeite, STILL, TonSeite, ersatzschloss, fuerBeamer } from '../web/kern/leitung.mjs'
import { Leitstelle } from '../web/geraete/leitstelle.mjs'
import { Abend } from '../web/geraete/abend.mjs'
import * as set from '../web/kern/set.mjs'

const id = (n) => n.toString(16).padStart(32, '0')
const titel = (n) => ({ id: id(n), titel: `Zug ${n}`, kuenstler: 'Trio', album: '', genre: '', bild: '', jahr: 2000, dauer: 200 })
const ruhe = async () => { for (let i = 0; i < 6; i++) await new Promise(setImmediate) }

// Falscher Kanal wie im Browser: kopiert, stellt später zu, nie an den Absender. Falsche Uhr dazu.
class Welt {
	constructor() { this.zeit = 1e12; this.kanaele = new Set(); this.post = []; this.belegt = false; this.uhr = () => this.zeit }
	kanal(name = 'studio95') {
		const w = this, k = { name, onmessage: null, postMessage(d) { const m = structuredClone(d); w.post.push(m); for (const a of w.kanaele) if (a !== k && a.name === name) setImmediate(() => a.onmessage?.({ data: structuredClone(m) })) }, close() { w.kanaele.delete(k) } }
		this.kanaele.add(k)
		return k
	}
	ton(lauf, befehle = {}, mehr = {}) { const t = new TonSeite({ kanal: this.kanal(), uhr: this.uhr, lauf, befehle, puls: () => ({ jetzt: null }), liste: () => ({ schlange: [] }), ...mehr }); this.belegt = true; return t }
	fenster(von = 'f-1', mehr = {}) { return new FensterSeite({ kanal: this.kanal(), uhr: this.uhr, von, schlossBelegt: async () => this.belegt, ...mehr }) }
	// Lässt die Zeit in halben Sekunden laufen, wie es die Seiten tun.
	async laufe(ms, ...seiten) { for (let n = 0; n < ms; n += 500) { this.zeit += 500; for (const s of seiten) s.takt(); await ruhe() } }
}
async function paar(befehle, mehr) {
	const w = new Welt(), t = w.ton('t-1', befehle, mehr), f = w.fenster()
	await w.laufe(500, t, f)
	assert.equal(f.lage, 'da')
	return { w, t, f, roh: w.kanal() }
}
const befehl = (w, mehr = {}) => ({ v: 1, art: 'befehl', lauf: 't-1', von: 'f-9', nr: 1, bis: w.zeit + FRIST, was: 'zaehle', daten: {}, ...mehr })

test('Befehl, Antwort und Ablehnung', async () => {
	const { f } = await paar({ plus: ({ a, b }) => a + b, nein: () => { throw new Absage('Voll.') }, kaputt: () => { throw new TypeError('geheim') } })
	assert.equal(await f.frage('plus', { a: 2, b: 3 }), 5)
	await assert.rejects(f.frage('nein'), /^Error: Voll\.$/)
	await assert.rejects(f.frage('kaputt'), (e) => !e.message.includes('geheim'))
	for (const was of ['gibtsnicht', 'toString', '__proto__', 'constructor']) await assert.rejects(f.frage(was), /kennt/)
})

test('Doppelte Nachricht läuft einmal, bekommt aber wieder dieselbe Antwort', async () => {
	let n = 0
	const { w, roh } = await paar({ zaehle: () => ++n })
	const antworten = []; roh.onmessage = ({ data }) => { if (data.art === 'antwort') antworten.push(data.wert) }
	const m = befehl(w)
	roh.postMessage(m); roh.postMessage(m); await ruhe()
	assert.deepEqual([n, antworten], [1, [1, 1]])
	roh.postMessage({ ...m, nr: 2 }); await ruhe() // Gegenprobe: Eine neue Kennung wirkt
	assert.equal(n, 2)
})

test('Verspätete, fremde und kaputte Nachrichten bewirken nichts', async () => {
	let n = 0
	const { w, t, f, roh } = await paar({ zaehle: () => ++n })
	const alt = befehl(w)
	roh.postMessage(alt); await ruhe(); assert.equal(n, 1)
	await w.laufe(FRIST + 2000, t, f)
	assert.equal(t.erledigt.size, 0, 'Gedächtnis wächst nicht')
	roh.postMessage(alt); await ruhe(); assert.equal(n, 1, 'auch vergessen nicht noch einmal')
	for (const m of [befehl(w, { bis: w.zeit - 1 }), befehl(w, { bis: Infinity }), befehl(w, { bis: undefined }), befehl(w, { lauf: 't-0' }), befehl(w, { v: 2 }), befehl(w, { von: '' }), befehl(w, { nr: 1.5 }), null, 7, 'x', {}, { v: 1 }, { v: 1, art: 'stand' }, { v: 1, art: 'puls', lauf: 'x' }]) roh.postMessage(m)
	await ruhe()
	assert.deepEqual([n, f.lage, f.lauf], [1, 'da', 't-1'])
	roh.postMessage(befehl(w, { nr: 3 })); await ruhe(); assert.equal(n, 2) // Gegenprobe
})

test('Ohne Antwort endet die Frage nach der Frist, eine späte Antwort stört nicht', async () => {
	const { w, t, f, roh } = await paar({ zaehle: () => 1 })
	t.kanal.onmessage = null // hängt
	const frage = assert.rejects(f.frage('zaehle'), /Keine Antwort/)
	await w.laufe(FRIST + 500, f); await frage
	roh.postMessage({ v: 1, art: 'antwort', lauf: 't-1', an: 'f-1', nr: 1, wert: 1 }); await ruhe()
	assert.equal(f.offen.size, 0)
	await assert.rejects(f.frage('zaehle'), /antwortet gerade nicht/) // inzwischen gilt er als still
})

test('Antworten gehen nur an das Fenster, das gefragt hat', async () => {
	const { w, f } = await paar({ wer: ({ x }) => x }), g = w.fenster('f-2')
	await ruhe()
	assert.deepEqual(await Promise.all([f.frage('wer', { x: 'f' }), g.frage('wer', { x: 'g' })]), ['f', 'g'])
})

test('Schnappschuss: neuere Nummer gewinnt, Verpasstes wird nachgeholt', async () => {
	let q = 1
	const { w, t, f, roh } = await paar({}, { liste: () => ({ q }) })
	await w.laufe(1500, t, f)
	const nr = f.standNr; assert.equal(f.stand.q, 1)
	roh.postMessage({ v: 1, art: 'stand', lauf: 't-1', nr: nr - 1, daten: { q: 'alt' } })
	roh.postMessage({ v: 1, art: 'stand', lauf: 't-0', nr: nr + 50, daten: { q: 'fremd' } }); await ruhe()
	assert.equal(f.stand.q, 1)
	const zustellen = f.kanal.onmessage; f.kanal.onmessage = null
	q = 2; t.geaendert(); w.zeit += 500; t.takt(); await ruhe(); f.kanal.onmessage = zustellen
	assert.equal(f.stand.q, 1)
	await w.laufe(2500, t, f)
	assert.equal(f.stand.q, 2)
	const still = w.post.filter((m) => m.art === 'stand').length
	await w.laufe(5000, t, f)
	assert.equal(w.post.filter((m) => m.art === 'stand').length, still, 'ohne Änderung kein neuer Schnappschuss')
})

test('Hallo und Puls schaukeln sich nicht auf, solange der Stand noch fehlt', async () => {
	const w = new Welt(), t = w.ton('t-1'), f = w.fenster()
	await ruhe(); await ruhe(); await ruhe()
	assert.equal(f.lage, 'da'); assert.equal(f.stand, null)
	assert.ok(w.post.length <= 5, String(w.post.length))
	await w.laufe(500, t, f); assert.ok(f.stand)
})

test('Still mit belegtem Schloss heißt hängt, mit freiem heißt weg. Von selbst passiert nichts', async () => {
	const { w, t, f } = await paar({})
	await w.laufe(STILL - 1000, f); assert.equal(f.lage, 'da')
	await w.laufe(2000, f); assert.equal(f.lage, 'haengt')
	await w.laufe(500, t, f); assert.equal(f.lage, 'da', 'kommt zurück')
	w.kanaele.delete(t.kanal); w.belegt = false // abgestürzt, ohne Abschied
	await w.laufe(STILL + 1000, f); assert.equal(f.lage, 'weg')
	const vorher = w.post.length
	await w.laufe(60000, f)
	assert.equal(f.lage, 'weg'); assert.equal(w.post.length, vorher, 'das Fenster schickt nichts von allein')
})

test('Ordentliches Ende: offene Fragen enden, ein später Puls weckt den alten Tab nicht', async () => {
	const { w, t, f, roh } = await paar({})
	t.kanal.onmessage = null; const offen = assert.rejects(f.frage('x'), /geschlossen/)
	t.schliesse(); w.belegt = false; await ruhe(); await offen
	assert.equal(f.lage, 'weg')
	roh.postMessage({ v: 1, art: 'puls', lauf: 't-1', seit: w.zeit, nr: 1, daten: {} }); await ruhe()
	assert.equal(f.lage, 'weg')
	const neu = w.ton('t-2', { x: () => 'neu' }); await w.laufe(500, neu, f)
	assert.deepEqual([f.lage, f.lauf, await f.frage('x')], ['da', 't-2', 'neu'])
	roh.postMessage({ v: 1, art: 'puls', lauf: 't-0', seit: 5, nr: 99, daten: {} }); await ruhe()
	assert.equal(f.lauf, 't-2')
})

test('Fenster schließen oder neu laden berührt den Ton-Tab nicht', async () => {
	let n = 0
	const { w, t, f } = await paar({ zaehle: () => ++n })
	const frage = assert.rejects(f.frage('zaehle')); f.schliesse(); await frage; await ruhe()
	assert.equal(n, 1, 'abgeschickt ist abgeschickt, genau einmal')
	const arten = new Set(w.post.filter((m) => m.lauf !== 't-1').map((m) => m.art))
	assert.deepEqual([...arten], ['hallo'])
	const g = w.fenster('f-2'); await w.laufe(500, t, g)
	assert.equal(await g.frage('zaehle'), 2)
})

test('Ein Fenster, das geschlafen hat, hält den Ton-Tab nicht gleich für tot', async () => {
	const { w, f } = await paar({})
	w.zeit += 3600e3; f.takt(); await ruhe(); assert.equal(f.lage, 'da')
	w.zeit -= 7200e3; f.takt(); await ruhe(); assert.equal(f.lage, 'da')
	await w.laufe(STILL + 1000, f); assert.equal(f.lage, 'haengt') // Gegenprobe
})

test('Bedienung wird höchstens alle 30 Sekunden gemeldet, ein Puls ist keine', async () => {
	let ton = 0, fen = 0
	const w = new Welt(), t = w.ton('t-1', {}, { bedient: () => ton++ }), f = w.fenster('f-1', { bedient: () => fen++ })
	await w.laufe(5000, t, f); assert.deepEqual([ton, fen], [0, 0])
	f.bediene(); f.bediene(); t.bediene(); await ruhe(); assert.deepEqual([ton, fen], [1, 1])
	await w.laufe(31000, t, f); f.bediene(); await ruhe(); assert.equal(ton, 2)
})

test('Anhaltende Änderungen: Die Schnappschüsse werden seltener, der erste kommt sofort', async () => {
	const { w, t } = await paar({}), staende = () => w.post.filter((m) => m.art === 'stand').length
	const takte = async (ms, aendert) => { for (let n = 0; n < ms; n += 50) { w.zeit += 50; if (aendert) t.geaendert(); t.takt() } await ruhe() }
	await takte(5000); let vorher = staende()
	await takte(50, true); assert.equal(staende() - vorher, 1, 'nach Ruhe sofort')
	vorher = staende(); await takte(5000, true)
	assert.ok(staende() - vorher >= 4 && staende() - vorher <= 7, String(staende() - vorher))
	await takte(1000); vorher = staende(); await takte(1000); assert.equal(staende(), vorher, 'der letzte Stand ist längst da')
	await takte(3000); await takte(50, true); assert.equal(staende() - vorher, 1, 'nach der Ruhe wieder sofort')
})

test('Der Beamer bekommt nur Titel und Zeit, nie Listen, und meldet sich selbst nicht', async () => {
	const w = new Welt(), puls = { jetzt: { id: id(1), titel: 'Zug', kuenstler: 'Trio' }, danach: { id: id(2), titel: 'Berg', kuenstler: '' }, rest: 70, an: true, netz: false, sichert: true, voll: true }
	let wach = 0, bedient = 0
	const t = w.ton('t-1', {}, { anzeige: w.kanal('anzeige'), puls: () => puls, liste: () => ({ kisten: [{ name: 'Geheime Kiste' }] }), bedient: () => bedient++ })
	const f = w.fenster('f-1', { anzeige: w.kanal('anzeige') }), b = new BeamerSeite({ kanal: w.kanal('anzeige'), uhr: w.uhr, bedient: () => wach++ })
	const an = [], mithoerer = w.kanal('anzeige'); mithoerer.onmessage = ({ data }) => an.push(data)
	const vorher = w.post.length
	await w.laufe(3000, t, f, b)
	assert.deepEqual([b.lage, b.anzeige], ['da', { jetzt: { titel: 'Zug', kuenstler: 'Trio' }, danach: { titel: 'Berg', kuenstler: '' }, rest: 70 }])
	assert.ok(w.post.slice(vorher).some((m) => m.art === 'stand'), 'das Bedienfenster bekommt die Listen') // Gegenprobe
	assert.deepEqual([...new Set(an.map((m) => m.art))], ['anzeige']); assert.doesNotMatch(JSON.stringify(an), /Geheime|netz|voll/)
	f.bediene(); await ruhe(); assert.deepEqual([wach, bedient], [1, 1]); t.bediene(); await ruhe(); assert.equal(wach, 2)
	const post = w.post.length; b.bediene(); b.takt(); await ruhe(); assert.equal(w.post.length, post, 'eine Berührung der Leinwand zählt nicht')
	t.schliesse(); await ruhe(); assert.deepEqual([b.lage, b.anzeige], ['weg', null])
	const neu = w.ton('t-2', {}, { anzeige: w.kanal('anzeige'), puls: () => puls }); await w.laufe(500, neu, b); assert.equal(b.lage, 'da')
	await w.laufe(STILL + 1000, b); assert.deepEqual([b.lage, b.anzeige], ['weg', null], 'auch ohne Abschied')
	await w.laufe(1000, neu, b); assert.equal(b.lage, 'da'); assert.doesNotThrow(() => b.schliesse())
})

test('Ersatzschloss: Von zwei gleichzeitigen Tabs bekommt es genau einer', async () => {
	const w = new Welt(), warte = 40, nimm = (ich, verloren) => ersatzschloss({ kanal: w.kanal('schloss'), ich, warte, verloren })
	for (const [x, y] of [['1 a', '1 b'], ['1 b', '1 a']]) {
		const beide = await Promise.all([nimm(x), nimm(y)]); assert.deepEqual(beide.map(Boolean), [x < y, y < x])
		// Auch solange die Geräte noch warm laufen, bekommt es kein Dritter. Danach ist es wieder frei.
		assert.equal(await nimm('0 z'), null); assert.equal(await nimm('2 z'), null)
		beide.find(Boolean)()
	}
	const frei = await nimm('3 c'); assert.ok(frei); frei()
	assert.equal([...w.kanaele].filter((k) => k.name === 'schloss').length, 0, 'kein Kanal bleibt offen')
})

test('Ersatzschloss: Nach langem Schlaf geht der alte Ton-Tab, nach kurzem Haken der neue, nie beide', async () => {
	// Kleinere Kennung heißt älter. Wer lange schlief, darf den Tab nicht stoppen, der inzwischen Musik macht.
	for (const [alt, neu, schlaf, geht] of [['1 a', '2 b', 60000, 'alt'], ['1 a', '2 b', 2000, 'neu'], ['2 b', '1 a', 60000, 'alt'], ['2 b', '1 a', 2000, 'alt']]) {
		const w = new Welt(), warte = 40, weg = [], kanal = w.kanal('schloss'), post = [], nimm = (k, ich, wer) => ersatzschloss({ kanal: k, ich, warte, uhr: w.uhr, verloren: () => weg.push(wer) })
		await nimm(kanal, alt, 'alt'); w.zeit += 600000
		const hoert = kanal.onmessage; kanal.onmessage = (m) => post.push(m) // eingefroren
		assert.ok(await nimm(w.kanal('schloss'), neu, 'neu')); await ruhe(); w.zeit += schlaf
		kanal.onmessage = hoert; for (const m of post) kanal.onmessage?.(m); await ruhe()
		assert.deepEqual(weg, [geht], `${alt}, ${neu}, ${schlaf}`)
	}
})

test('Ersatzschloss: Ist der neue Tab schon wieder zu, spielt der alte nach dem Aufwachen weiter', async () => {
	for (const [alt, neu, schlaf] of [['1 a', '2 b', 60000], ['2 b', '1 a', 60000], ['2 b', '1 a', 2000]]) {
		const w = new Welt(), warte = 40, weg = [], kanal = w.kanal('schloss'), post = [], nimm = (k, ich) => ersatzschloss({ kanal: k, ich, warte, uhr: w.uhr, verloren: () => weg.push(ich) })
		await nimm(kanal, alt); w.zeit += 600000
		const hoert = kanal.onmessage; kanal.onmessage = (m) => post.push(m)
		const frei = await nimm(w.kanal('schloss'), neu); await ruhe(); frei(); w.zeit += schlaf
		kanal.onmessage = hoert; for (const m of post) kanal.onmessage?.(m); await ruhe()
		assert.deepEqual(weg, [], `${alt}, ${neu}, ${schlaf}`); assert.equal(await nimm(w.kanal('schloss'), '9 z'), null, 'er hält es weiter')
	}
})

test('Beamer zeigt nur Titel und Künstler aus der Plattenkiste', () => {
	const p = { jetzt: { id: id(1), titel: 'Zug', kuenstler: 'Trio', album: 'geheim' }, danach: { id: '', titel: 'Ohne_Kennung.mp3' }, netz: false }
	assert.deepEqual(fuerBeamer(p), { jetzt: { titel: 'Zug', kuenstler: 'Trio' }, danach: null, rest: 0 })
	assert.equal(fuerBeamer({ jetzt: p.danach }).jetzt.titel, 'Musik läuft')
	assert.deepEqual(fuerBeamer({ jetzt: null, danach: p.jetzt }), { jetzt: null, danach: null, rest: 0 })
})

// ---- Leitstelle mit dem echten Abend ----
function abend(...schlange) {
	const rille = (name) => ({ name, titel: null, motor: false, stelle: 0, anfang: 0, ende: 200, dauer: 200, pitch: 1 })
	const a = new Abend({ rillen: { a: rille('a'), b: rille('b') }, werk: { ctx: { currentTime: 0 } }, melde() {}, schreiben: false })
	a.kisten = [set.neueKiste(id(900), 'Eins'), set.neueKiste(id(901), 'Zwei')]; a.kiste = a.kisten[0]
	for (const n of schlange) a.einreihen(titel(n))
	const l = new Leitstelle(a)
	return { a, l, b: l.befehle, q: () => a.abend.schlange.map((x) => parseInt(x.t.id, 16)), wen: (n) => { const x = a.abend.schlange.find((y) => y.t.id === id(n)); return { e: x.e, id: x.t.id } } }
}

test('Schlange: einreihen, verschieben, entfernen', () => {
	const { b, q, wen } = abend(1, 2, 3)
	b.einreihen({ titel: titel(4) }); b.einreihen({ titel: titel(5), zuerst: true }); assert.deepEqual(q(), [5, 1, 2, 3, 4])
	b.verschieben({ wen: wen(4), vor: 'anfang' }); assert.deepEqual(q(), [4, 5, 1, 2, 3])
	b.verschieben({ wen: wen(4), vor: wen(2) }); assert.deepEqual(q(), [5, 1, 4, 2, 3])
	b.verschieben({ wen: wen(5), vor: null }); assert.deepEqual(q(), [1, 4, 2, 3, 5])
	b.entfernen({ wen: wen(2) }); assert.deepEqual(q(), [1, 4, 3, 5])
	for (const t of [null, {}, { ...titel(1), id: 'datei-1' }]) assert.throws(() => b.einreihen({ titel: t }), Absage)
})

test('Verschwundener Eintrag: Der Befehl trifft nie einen anderen, auch nicht denselben Titel neu eingereiht', () => {
	const { a, b, q, wen } = abend(1, 2), alt = wen(2)
	a.raus(alt.e); a.einreihen(titel(2)); a.einreihen(titel(3))
	assert.notEqual(wen(2).e, alt.e)
	assert.throws(() => b.entfernen({ wen: alt }), /nicht mehr in der Liste/)
	assert.throws(() => b.verschieben({ wen: wen(1), vor: alt }), Absage)
	assert.deepEqual(q(), [1, 2, 3])
	b.entfernen({ wen: wen(3) }); assert.deepEqual(q(), [1, 2])
})

test('Volle Schlange wird ehrlich abgelehnt', () => {
	const { a, b } = abend()
	a.abend = set.anhaengen(a.abend, Array.from({ length: 3000 }, (_, i) => titel(i + 1)))
	assert.throws(() => b.einreihen({ titel: titel(1) }), /voll/)
})

test('Kiste planen lässt das laufende Programm der Automatik in Ruhe', () => {
	const { a, l, b } = abend(), inhalt = (i) => a.kisten[i].abschnitte.map((x) => x.titel.map((y) => parseInt(y.t.id, 16)))
	a.fertig.add(7); a.runde = 2
	const kiste = id(901), wen = (n) => { const x = a.kisten[1].abschnitte.flatMap((y) => y.titel).find((y) => y.t.id === id(n)); return { e: x.e, id: x.t.id } }
	const vorher = l.liste().kisten
	b.kisteAbschnitt({ kiste, name: ' Party ' }); const [start, party] = a.kisten[1].abschnitte
	for (const n of [1, 2, 3]) b.kisteRein({ kiste, abschnitt: start.id, titel: titel(n) })
	b.kisteRein({ kiste, titel: titel(4) }); assert.deepEqual(inhalt(1), [[1, 2, 3], [4]])
	b.kisteSchieben({ kiste, wen: wen(1), abschnitt: start.id, vor: wen(3) }); assert.deepEqual(inhalt(1), [[2, 1, 3], [4]])
	b.kisteSchieben({ kiste, wen: wen(3), abschnitt: party.id, vor: 'anfang' }); assert.deepEqual(inhalt(1), [[2, 1], [3, 4]])
	b.kisteRaus({ kiste, wen: wen(2) }); b.kisteName({ kiste, name: 'Hochzeit' })
	assert.deepEqual([inhalt(1), a.kisten[1].name, party.name], [[[1], [3, 4]], 'Hochzeit', 'Party'])
	const neu = b.kisteNeu({ name: 'Drei' }); assert.equal(b.kisteLesen({ kiste: neu }).kiste.name, 'Drei')
	assert.deepEqual([a.kiste.id, a.runde, a.fertig.size, inhalt(0)], [id(900), 2, 1, [[]]])
	const jetzt = l.liste().kisten
	assert.equal(jetzt[0].stand, vorher[0].stand); assert.notEqual(jetzt[1].stand, vorher[1].stand)
	assert.deepEqual([jetzt[1].anzahl, jetzt[1].dauer], [3, 600])
	b.kisteSpielen({ kiste }); assert.deepEqual([a.kiste.id, a.runde], [kiste, 0]) // Gegenprobe
	for (const d of [{}, { kiste: id(5) }, { kiste, wen: { e: 1, id: id(77) } }]) assert.throws(() => b.kisteRaus(d), Absage)
	assert.throws(() => b.kisteName({ kiste, name: ' ' }), Absage)
})

test('Neu eingefügter Titel gilt nicht als schon gespielt', () => {
	const { a, b } = abend(), [eins, zwei] = a.kisten.map((k) => k.id)
	for (const n of [11, 12, 13]) b.kisteRein({ kiste: eins, titel: titel(n) })
	const letzter = a.kiste.abschnitte[0].titel[2], vorrat = () => a.reserve.map((x) => parseInt(x.t.id, 16))
	a.fertig.add(letzter.e); assert.deepEqual(vorrat(), [11, 12])
	for (const n of [21, 22, 23]) b.kisteRein({ kiste: zwei, titel: titel(n) })
	b.kisteName({ kiste: eins, name: 'Neu' }); assert.deepEqual(vorrat(), [11, 12], 'gespielt bleibt gespielt')
	b.kisteRaus({ kiste: eins, wen: { e: letzter.e, id: letzter.t.id } }); b.kisteRein({ kiste: eins, titel: titel(14) })
	assert.deepEqual(vorrat(), [11, 12, 14])
})

test('Aktive Kiste bleibt nach einer Änderung dieselbe wie in der Liste', () => {
	const { a, b } = abend()
	b.kisteRein({ kiste: id(900), titel: titel(1) })
	assert.equal(a.kiste, a.kisten[0]); assert.equal(a.kiste.abschnitte[0].titel.length, 1)
})

test('Puls nennt nie den Namen einer eigenen Datei', () => {
	const { a, l } = abend(2)
	assert.deepEqual(l.puls(), { jetzt: null, rest: 0, danach: { id: id(2), titel: 'Zug 2', kuenstler: 'Trio' }, an: false, netz: true, sichert: false, voll: false })
	Object.assign(a.rillen.a, { titel: { id: null, titel: 'Ohne_Kennung', kuenstler: 'Eigene Datei', datei: {} }, motor: true, stelle: 80 }); a.vorn = 'a'
	assert.ok(!JSON.stringify(l.puls()).includes('Rede')); assert.equal(l.puls().rest, 120)
	const b = a.rillen.b; b.titel = titel(5); a.zustand.b.auto = b.titel
	assert.equal(l.puls().danach.titel, 'Zug 5', 'was schon aufliegt, kommt zuerst')
	structuredClone(l.liste())
})

test('Bedienfenster erreichen weder Klangwerk noch Speicher', () => {
	const alle = (start, da = new Set()) => {
		const u = new URL(start, new URL('../web/', import.meta.url)); if (da.has(u.href)) return da
		da.add(u.href)
		for (const [, z] of readFileSync(u, 'utf8').matchAll(/(?:from|import) '(\.[^']+)'/g)) alle(new URL(z, u).href, da)
		return da
	}
	const verboten = /klangwerk|speicher|geraete\/|rille/
	for (const d of ['ui/fenster.mjs', 'ui/beamer.mjs']) {
		assert.deepEqual([...alle(d)].filter((x) => verboten.test(x.split('/web/')[1])), [])
		assert.doesNotMatch(readFileSync(new URL('../web/' + d, import.meta.url), 'utf8'), /indexedDB|localStorage|AudioContext/)
	}
	assert.ok([...alle('app.mjs')].some((x) => verboten.test(x.split('/web/')[1]))) // Gegenprobe
})
