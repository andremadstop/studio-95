// Die Startseite und beide Fenster mit einer sehr kleinen Nachbildung des Browsers. Aussehen prüft das nicht.
import test from 'node:test'
import assert from 'node:assert/strict'
import { setMaxListeners } from 'node:events'
import { registerHooks } from 'node:module'
import { FensterSeite, TonSeite, ersatzschloss } from '../web/kern/leitung.mjs'
import { Leitstelle } from '../web/geraete/leitstelle.mjs'
import { Abend } from '../web/geraete/abend.mjs'
import * as set from '../web/kern/set.mjs'
import * as ablage from '../web/abendspeicher.mjs'

class E extends EventTarget {
	constructor(tag) { super(); this.tag = tag; this.kinder = []; this.attr = {}; this.dataset = {}; this.style = {}; this.className = ''; this.hidden = false; this.disabled = false; this.value = ''; this.scrollTop = 0; this.type = this.text = this.title = this.href = this.target = this.rel = ''; this.maxLength = 0 }
	get klassen() { return this.className.split(' ').filter(Boolean) }
	get classList() { const s = (f) => { const m = new Set(this.klassen); f(m); this.className = [...m].join(' ') }; return { add: (x) => s((m) => m.add(x)), remove: (x) => s((m) => m.delete(x)), toggle: (x, an) => s((m) => an ? m.add(x) : m.delete(x)), contains: (x) => this.klassen.includes(x) } }
	append(...x) { for (const k of x) { if (k instanceof E) { k.remove(); k.eltern = this } this.kinder.push(k) } }
	replaceChildren(...x) { for (const k of this.kinder) if (k instanceof E) k.eltern = null; this.kinder = []; this.append(...x) }
	prepend(...x) { const alt = this.kinder; this.kinder = []; this.append(...x); this.kinder.push(...alt) }
	after(x) { x.eltern = this.eltern; this.eltern.kinder.splice(this.eltern.kinder.indexOf(this) + 1, 0, x) }
	neben(d, xs) { const p = this.eltern; for (const x of xs) x.remove(); p.kinder.splice(p.kinder.indexOf(this) + d, 0, ...xs); for (const x of xs) x.eltern = p }
	before(...xs) { this.neben(0, xs) }
	after(...xs) { this.neben(1, xs) }
	remove() { if (this.eltern) { this.eltern.kinder = this.eltern.kinder.filter((k) => k !== this); this.eltern = null } }
	setAttribute(k, w) { this.attr[k] = String(w) }
	getAttribute(k) { return this.attr[k] ?? null }
	removeAttribute(k) { delete this.attr[k]; if (k === 'disabled') this.disabled = false }
	get textContent() { return this.kinder.map((k) => k instanceof E ? k.textContent : k).join('') }
	set textContent(t) { this.replaceChildren(...(t === '' ? [] : [String(t)])) }
	get alle() { return this.kinder.flatMap((k) => k instanceof E ? [k, ...k.alle] : []) }
	passt(s) { const [, tag, art, x, a, w] = /^(\w*)(?:([.#])([\w-]+))?(?:\[([\w-]+)(?:="(.*)")?\])?$/.exec(s) || assert.fail(s); return (!tag || this.tag === tag) && (!art || (art === '#' ? this.id === x : this.klassen.includes(x))) && (!a || (w === undefined ? a in this.attr : this.attr[a] === w)) }
	querySelectorAll(s) { const teile = s.split(',').map((x) => x.trim().match(/(?:[^ "]|"[^"]*")+/g)); return this.alle.filter((e) => teile.some((t) => { if (!e.passt(t.at(-1))) return false; let p = e.eltern; for (const x of t.slice(0, -1).reverse()) { while (p && !p.passt(x)) p = p.eltern; if (!p) return false } return true })) }
	querySelector(s) { return this.querySelectorAll(s)[0] ?? null }
	contains(x) { return x === this || this.alle.includes(x) }
	focus() { document.activeElement = this } close() { this.dispatchEvent(new Event('close')) } showModal() {}
	getContext() { return {} }
	click() { if (!this.disabled) this.dispatchEvent(new Event('click')) }
}
Object.defineProperties(E.prototype, { onclick: { set() {} } })

const kanaele = new Set(), schloss = { belegt: false, bitten: 0 }
globalThis.BroadcastChannel = class { constructor(name) { this.name = name; kanaele.add(this) } postMessage(d) { const m = structuredClone(d); for (const k of kanaele) if (k !== this && k.name === this.name) setImmediate(() => k.onmessage?.({ data: m })) } close() { kanaele.delete(this) } }
const uhren = globalThis.setInterval; globalThis.setInterval = (f, ms) => uhren(f, ms / 10).unref()
Object.defineProperty(navigator, 'locks', { configurable: true, value: {
	query: async () => ({ held: schloss.belegt ? [{ name: 'studio95' }] : [] }),
	request: (n, o, f) => { schloss.bitten++; return schloss.belegt ? Promise.reject(new Error('belegt')) : (schloss.belegt = true, f().finally(() => { schloss.belegt = false })) },
} })
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const fenster = new EventTarget(); setMaxListeners(0, fenster); globalThis.addEventListener = fenster.addEventListener.bind(fenster)
globalThis.innerWidth = 1200; globalThis.innerHeight = 800; globalThis.requestAnimationFrame = () => 0

// Die Datenbank des Abends im Arbeitsspeicher. `passtNicht` nennt Fächer, für die kein Platz mehr ist.
const fach = new Map(), passtNicht = new Set()
globalThis.indexedDB = { databases: async () => [], open() {
	const a = {}, db = { createObjectStore() {}, close() {}, transaction() {
		const t = {}, neu = []
		t.objectStore = () => ({ get: (k) => ({ result: structuredClone(fach.get(k)) }), put: (w, k) => { neu.push([k, structuredClone(w)]) } })
		setImmediate(() => { if (neu.some(([k]) => passtNicht.has(k))) { t.error = new Error('Speicher voll'); t.onabort() } else { for (const x of neu) fach.set(...x); t.oncomplete() } })
		return t
	} }
	setImmediate(() => { a.result = db; a.onupgradeneeded(); a.onsuccess() })
	return a
} }

// Für `app.mjs?ton…` sind Klang und Geräteansichten Attrappen. Start, Abend, Leitstelle und Leitung sind echt.
const bau = globalThis.BAU = { kaputt: 0 }
const ANSICHT = `class { constructor() { this.e = document.createElement('section'); this.schalter = document.createElement('button') } male() {} neu() {} verlassen() {} allesLos() {} ereignis() {} }`
const ATTRAPPEN = {
	'./geraete/klangwerk.mjs': `const k = () => ({ werte: { fader: 0.85, filter: 0, tief: 0, mitte: 0, hoch: 0, kill: {} } })
		export class Klangwerk { static async baue() { if (BAU.kaputt-- > 0) throw new Error('kein Ton'); return { ctx: { currentTime: 0, state: 'running', async resume() {} }, kanaele: { a: k(), b: k() }, kreuz: 0, kreuzen() {}, masterPegel: () => 0 } } }`,
	'./geraete/klotz.mjs': `export class Klaenge {}; export const rechneWav = 0; export class Klotz extends EventTarget { constructor() { super(); this.wecker = new EventTarget(); this.wecker.terminate = () => {} } }`,
	'./geraete/rille.mjs': `export class Rille extends EventTarget { constructor(w, name) { super(); Object.assign(this, { name, titel: null, motor: false, stelle: 0, anfang: 0, ende: 200, dauer: 200, pitch: 1, hotcues: [] }) } laedt() {} async lade(t) { this.titel = t; return true } starteAb(s) { this.stelle = s; this.motor = true } }`,
	'./speicher.mjs': `export const sichern = async () => {}, aufraeumen = sichern, laden = sichern, titelHolen = sichern`,
	...Object.fromEntries([['pult', 'Pult'], ['klotz', 'KlotzAnsicht'], ['bass', 'BassAnsicht'], ['band', 'BandAnsicht'], ['schule', 'Schule'], ['midi', 'Midi']].map(([d, n]) => [`./ui/${d}.mjs`, `export const ${n} = ${ANSICHT}`])),
}
// Die eigene Musik ist hier ein einziger Titel.
const MUSIK = `const t = { titel: [${JSON.stringify({ id: '7'.padStart(32, '0'), titel: 'Zug 7', kuenstler: 'Trio', album: '', genre: '', bild: '', jahr: 2000, dauer: 200 })}], mehr: false }; export const EVENT = true, titel = async () => t, suche = titel, zufall = titel, erreichbar = async () => true, ton = async () => new ArrayBuffer(1)`
registerHooks({ resolve(was, wo, weiter) {
	if (was.endsWith('/quelle.mjs')) return { url: `data:text/javascript,${encodeURIComponent(MUSIK)}`, shortCircuit: true }
	if (!/app\.mjs\?ton/.test(wo.parentURL)) return weiter(was, wo)
	if (ATTRAPPEN[was]) return { url: `data:text/javascript,${encodeURIComponent(ATTRAPPEN[was])}`, shortCircuit: true }
	return weiter(was, wo)
} })

const id = (n) => n.toString(16).padStart(32, '0')
const titel = (n) => ({ id: id(n), titel: `Zug ${n}`, kuenstler: 'Trio', album: '', genre: '', bild: '', jahr: 2000, dauer: 200 })
const warte = async (ja, was) => { for (let i = 0; i < 300; i++) { if (ja()) return; await new Promise((x) => setTimeout(x, 10)) } assert.fail(was) }

function seite(suche) {
	const d = globalThis.document = new E('html'); d.documentElement = d; d.createElement = (t) => new E(t); d.createElementNS = (_, t) => new E(t); d.hidden = false
	d.body = new E('body'); d.append(d.body)
	const mit = (e, i, ...k) => { e.id = i; e.append(...k); return e }
	d.body.append(mit(new E('header'), 'kopf', mit(new E('nav'), 'reiter')), mit(new E('div'), 'leiste'), mit(new E('main'), 'studio'), mit(new E('section'), 'auftakt', new E('p'), mit(new E('button'), 'einschalten')), mit(new E('div'), 'meldung'))
	globalThis.location = { search: suche, hash: '', pathname: '/studio/', hostname: '127.0.0.1', href: '' }
	return d
}
function tonTab() {
	const rille = (name) => ({ name, titel: null, motor: false, stelle: 0, ende: 200, dauer: 200, pitch: 1 })
	const a = new Abend({ rillen: { a: rille('a'), b: rille('b') }, werk: { ctx: { currentTime: 0 } }, melde() {}, schreiben: false })
	a.kisten = [set.neueKiste(id(900), 'Eins'), set.neueKiste(id(901), 'Zwei')]; a.kiste = a.kisten[0]; a.einreihen(titel(1)); a.einreihen(titel(2))
	Object.assign(a.rillen.a, { titel: titel(3), motor: true, stelle: 80 }); a.vorn = 'a'
	const l = new Leitstelle(a), t = new TonSeite({ kanal: new BroadcastChannel('studio95'), anzeige: new BroadcastChannel('studio95-anzeige'), lauf: 't-' + Math.random(), befehle: l.befehle, puls: () => l.puls(), liste: () => l.liste() })
	a.addEventListener('liste', () => t.geaendert())
	const uhr = setInterval(() => t.takt(), 250); schloss.belegt = true
	return { a, zu() { clearInterval(uhr); t.schliesse(); schloss.belegt = false } }
}
const knopf = (d, name) => d.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === name || b.textContent === name) || assert.fail(`Knopf ${name}`)
const schlange = (a) => a.abend.schlange.map((x) => parseInt(x.t.id, 16))

test('Zweiter Tab wird Bedienfenster, plant, und übernimmt nur auf Knopfdruck', async () => {
	const d = seite(''), ton = tonTab(), { a } = ton
	await import('../web/app.mjs?plan')
	await warte(() => d.querySelector('main.bedien'), 'öffnet sich von allein')
	assert.equal(d.querySelector('#auftakt').hidden, true); assert.equal(schloss.bitten, 0)
	await warte(() => d.querySelectorAll('.abend .titelzeile').length === 2 && d.querySelectorAll('.kiste .titelzeile').length === 1, 'Listen')
	assert.match(d.querySelector('.bedienkopf').textContent, /Zug 3 · noch 2:00Danach: Zug 1/)
	assert.equal(d.querySelectorAll('.lade-a, .lade-b').length, 0, 'kein Auflegen im Bedienfenster')
	knopf(d, 'Zug 7 vormerken').click(); await warte(() => schlange(a).length === 3, 'einreihen'); assert.deepEqual(schlange(a), [1, 2, 7])
	await warte(() => d.querySelectorAll('.abend .titelzeile').length === 3, 'neuer Stand')
	knopf(d, 'Zug 1 nach unten').click(); await warte(() => schlange(a)[0] === 2, 'nach unten'); assert.deepEqual(schlange(a), [2, 1, 7])
	await warte(() => d.querySelector('.abend .titelzeile').textContent.includes('Zug 2'), 'Stand')
	knopf(d, 'Zug 7 nach oben').click(); await warte(() => schlange(a)[1] === 7, 'nach oben')
	knopf(d, 'Zug 2 aus der Schlange nehmen').click(); await warte(() => schlange(a).length === 2, 'raus')
	// Kiste Zwei ansehen und füllen, die Automatik bleibt bei Eins.
	knopf(d, 'Kisten').click()
	const wahl = d.querySelector('.abendkopf select'); wahl.value = id(901); wahl.dispatchEvent(new Event('change'))
	await warte(() => d.querySelector('.abschnitt'), 'Kiste geholt')
	knopf(d, 'Zug 7 vormerken').click(); await warte(() => a.kisten[1].abschnitte[0].titel.length === 1, 'in die Kiste')
	assert.equal(a.kiste.id, id(900))
	await warte(() => d.querySelectorAll('.abend .titelzeile').length === 1, 'Kiste zeigt den Titel')
	// Ton-Tab weg: klar sagen, nichts von selbst tun.
	const weiter = d.querySelector('.leitung button'); assert.equal(d.querySelector('.leitung').hidden, true)
	ton.zu(); await warte(() => !weiter.hidden, 'Knopf erscheint')
	assert.match(d.querySelector('.leitung').textContent, /keinen Tab mit Ton mehr/)
	await new Promise((x) => setTimeout(x, 300)); assert.equal(schloss.bitten, 0, 'nie von selbst')
	// Ein anderer war schneller: zurück ins Bedienfenster.
	schloss.belegt = true; weiter.click(); await warte(() => schloss.bitten === 1 && d.querySelector('main.bedien') && d.querySelector('.leitung button') !== weiter, 'Verlierer bleibt Fenster')
	assert.equal(globalThis.STUDIO.werk, undefined)
	// Jetzt ist frei. Ohne AudioContext scheitert der Start hier, aber erst nach dem Schloss.
	schloss.belegt = false; const nochmal = d.querySelector('.leitung button'); await warte(() => !nochmal.hidden, 'wieder frei')
	const still = console.error; console.error = () => {}
	nochmal.click(); await warte(() => d.querySelector('#einschalten').textContent === 'Noch einmal versuchen', 'Start versucht')
	assert.deepEqual([schloss.bitten, d.querySelector('main.bedien'), d.querySelector('#auftakt').hidden], [2, null, false])
	knopf(d, 'Noch einmal versuchen').click(); await new Promise((x) => setTimeout(x, 50)); console.error = still
	assert.equal(schloss.bitten, 3); assert.equal(d.querySelector('main.bedien'), null, 'sperrt sich nicht selbst aus')
	assert.equal(schloss.belegt, false, 'gescheitert heißt: Andere dürfen')
})

test('Ohne Ton-Tab bleibt die Startseite stehen, auch bei belegtem Schloss', async () => {
	const d = seite(''); schloss.belegt = true
	await import('../web/app.mjs?allein'); await new Promise((x) => setTimeout(x, 400))
	assert.deepEqual([d.querySelector('main.bedien'), d.querySelector('#auftakt').hidden], [null, false])
	schloss.belegt = false
})

test('Beamer: große Titel, neutral ohne Ton-Tab, nie eine Übernahme', async () => {
	frisch(); const d = seite('?beamer')
	await import('../web/app.mjs?leinwand')
	const b = d.querySelector('main.beamer'); assert.ok(b); assert.deepEqual([...kanaele].map((k) => k.name), ['studio95-anzeige'], 'hört nur die Anzeige')
	assert.deepEqual([d.querySelector('#kopf'), d.querySelector('#leiste'), d.querySelector('#auftakt'), d.querySelector('a')], [null, null, null, null], 'kein Weg zur Bedienung')
	assert.deepEqual(b.querySelectorAll('button').map((x) => x.textContent), ['Vollbild'])
	 assert.match(b.textContent, /Gleich geht’s weiter/)
	const ton = tonTab(); await warte(() => b.textContent.includes('Zug 3'), 'läuft gerade'); assert.match(b.textContent, /Zug 1 · Trio/)
	ton.zu(); await warte(() => b.textContent.includes('Gleich geht’s weiter'), 'neutral'); assert.doesNotMatch(b.textContent, /Zug|Tab/)
})

// ---- Der echte Ton-Tab ----
const ruhe = (ms = 30) => new Promise((x) => setTimeout(x, ms))
// Fenster aus früheren Tests hören ab hier nichts mehr.
const frisch = () => { kanaele.clear(); schloss.belegt = false; schloss.bitten = 0; fach.clear(); passtNicht.clear() }
async function echterTon(d, art) {
	await import(`../web/app.mjs?${art}`)
	d.querySelector('#einschalten').click()
	await warte(() => globalThis.STUDIO.leitung instanceof TonSeite, 'der Ton-Tab öffnet die Leitung')
	const S = globalThis.STUDIO, f = new FensterSeite({ kanal: new BroadcastChannel('studio95'), von: 'f-1' })
	const uhr = setInterval(() => { S.klotz.wecker.dispatchEvent(new Event('message')); f.takt() }, 200)
	await warte(() => f.lage === 'da' && f.stand, 'das Fenster findet den echten Ton-Tab')
	return { S, f, zu() { clearInterval(uhr); f.schliesse(); S.leitung.schliesse() } }
}
const inhalt = (k) => k.abschnitte.map((a) => a.titel.map((x) => parseInt(x.t.id, 16)))

test('Echter Ton-Tab: Leitung steht, Befehle kommen an, Dialoge und Abschnitte halten die Kiste fest', async () => {
	frisch(); const d = seite(''), { S, f, zu } = await echterTon(d, 'ton'), a = S.abend, sicht = S.abendAnsicht
	assert.equal(document.title, 'Ton · Studio 95')
	await f.frage('einreihen', { titel: titel(1) }); assert.deepEqual(schlange(a), [1])
	await warte(() => f.stand.schlange.length === 1, 'der Ton-Tab meldet Änderungen'); await warte(() => fach.get('abend')?.schlange.length === 1, 'nur er speichert')

	const eins = a.kiste.id, zwei = await f.frage('kisteNeu', { name: 'Zwei' })
	// Unter einem offenen Dialog wechselt die Kiste nicht, auch nicht zwischen „Bearbeiten“ und der Rückfrage.
	sicht.bearbeite(); await assert.rejects(f.frage('kisteSpielen', { kiste: zwei }), /Dialog offen/)
	knopf(d, 'Kiste löschen').click(); assert.match(d.querySelector('dialog').textContent, /Meine Kiste.*gelöscht/)
	await assert.rejects(f.frage('kisteSpielen', { kiste: zwei }), /Dialog offen/)
	knopf(d, 'Abbrechen').click(); await ruhe(); assert.deepEqual(a.kisten.map((k) => k.id), [eins, zwei])

	// Der gewählte Abschnitt gehört zur alten Kiste.
	await f.frage('kisteAbschnitt', { kiste: eins, name: 'Party' }); sicht.reiter = 'kiste'; sicht.abschnitt = a.kiste.abschnitte[1].id
	await f.frage('kisteName', { kiste: eins, name: 'Eins' }); sicht.plus(titel(2)); assert.deepEqual(inhalt(a.kiste), [[], [2]], 'ohne Wechsel bleibt er gewählt')
	await f.frage('kisteSpielen', { kiste: zwei }); sicht.plus(titel(3))
	assert.deepEqual(a.kisten.map(inhalt), [[[], [2]], [[3]]])

	zu()
})

test('Der Ton-Tab fragt nach, bevor er mit laufender Musik zugeht', async () => {
	frisch(); const d = seite('')
	const { S, zu } = await echterTon(d, 'ton-event'), geht = () => { const e = new Event('beforeunload', { cancelable: true }); fenster.dispatchEvent(e); return e.defaultPrevented }
	assert.equal(geht(), false); S.abend.laeuftGerade = titel(1); assert.equal(geht(), true); S.abend.laeuftGerade = null; zu()
})

test('Scheitert der Start nach der Übernahme, macht der zweite Versuch bei demselben Titel weiter', async () => {
	frisch(); const d = seite(''), ton = tonTab()
	fach.set('stand', { lief: true, titel: titel(5), stelle: 90, an: false, zeit: Date.now() })
	await import('../web/app.mjs?ton-neu'); await warte(() => d.querySelector('main.bedien'), 'Bedienfenster'); assert.equal(document.title, 'Bedienfenster · Studio 95')
	ton.zu(); await warte(() => d.querySelector('.leitung button')?.hidden === false, 'Übernahme angeboten')
	bau.kaputt = 1; const still = console.error; console.error = () => {}
	d.querySelector('.leitung button').click(); await warte(() => d.querySelector('#einschalten').textContent === 'Noch einmal versuchen', 'erster Versuch scheitert'); console.error = still
	await ruhe(); assert.equal(schloss.belegt, false, 'ein gescheiterter Tab hält das Schloss nicht fest')
	knopf(d, 'Noch einmal versuchen').click(); await warte(() => globalThis.STUDIO.rillen?.a.motor, 'die Musik läuft weiter')
	const { a } = globalThis.STUDIO.rillen; assert.deepEqual([a.titel.titel, a.stelle, schloss.belegt], ['Zug 5', 90, true])
	globalThis.STUDIO.leitung.schliesse()
})

test('Ohne Web Locks: allein spielt der Tab, neben einem Ton-Tab nicht, ohne Kanal sagt er warum', async () => {
	const { locks } = navigator, Kanal = globalThis.BroadcastChannel, still = console.error
	Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
	try {
		// Der andere hat das Schloss, sein Puls kommt aber noch nicht: Er läuft gerade warm.
		frisch(); let d = seite(''); const frei = await ersatzschloss({ kanal: new Kanal('studio95-schloss'), ich: '1 a', warte: 10 })
		await import('../web/app.mjs?ton-ohne-1'); d.querySelector('#einschalten').click()
		await warte(() => d.querySelector('main.bedien'), 'wird Bedienfenster'); assert.equal(globalThis.STUDIO.werk, undefined)
		frei(); frisch(); d = seite(''); const { zu } = await echterTon(d, 'ton-ohne-2')
		assert.equal(await ersatzschloss({ kanal: new Kanal('studio95-schloss'), ich: '0', warte: 50 }), null, 'er hält es fest'); zu()
		frisch(); d = seite(''); globalThis.BroadcastChannel = undefined
		await import('../web/app.mjs?ton-ohne-3'); const text = d.querySelector('#auftakt p'); d.querySelector('#einschalten').click()
		await warte(() => /aktuellen Browser/.test(text.textContent), 'Ablehnung'); assert.match(text.textContent, /anderer Tab Musik macht/); assert.deepEqual([globalThis.STUDIO.werk, d.querySelector('main.bedien'), d.querySelector('#einschalten').disabled], [undefined, null, false])
	} finally { globalThis.BroadcastChannel = Kanal; console.error = still; Object.defineProperty(navigator, 'locks', { configurable: true, value: locks }) }
})

test('Ton-Tab: Aus der Kiste nehmen gilt für die aktuelle Kiste, nicht für die gezeichnete', async () => {
	frisch(); const d = seite(''), { S, f, zu } = await echterTon(d, 'ton-kiste'), a = S.abend, sicht = S.abendAnsicht, eins = a.kiste.id
	sicht.reiter = 'kiste'; sicht.plus(titel(1)); sicht.zeige()
	const weg = knopf(d, 'Zug 1 aus der Kiste nehmen')
	await f.frage('kisteRein', { kiste: eins, titel: titel(2) }); weg.click()
	assert.deepEqual(inhalt(a.kiste), [[2]])
	// Auch die Wahl der Kiste gilt, wie sie jetzt ist.
	sicht.zeige(); const nochmal = knopf(d, 'Zug 2 aus der Kiste nehmen'), zwei = await f.frage('kisteNeu', { name: 'Zwei' })
	await f.frage('kisteSpielen', { kiste: zwei }); nochmal.click()
	assert.deepEqual([a.kiste.id, a.kisten.map(inhalt)], [zwei, [[[]], [[]]]])
	a.kisteWeg(eins); nochmal.click(); assert.deepEqual(a.kisten.map((k) => k.id), [zwei], 'gelöscht bleibt gelöscht')
	// Alte Kisten zählen ihre Nummern alle ab eins. Der Klick darf in der anderen Kiste nichts als ungespielt zurückgeben.
	const alt = (nr, t) => set.pruefeKiste({ v: 1, id: id(nr), name: 'Alt', abschnitte: [{ id: id(1), name: 'Start', titel: [{ e: 1, t: titel(t), notiz: '' }] }] })
	a.setzeKiste(alt(911, 5)); sicht.zeige(); const drittens = knopf(d, 'Zug 5 aus der Kiste nehmen')
	a.setzeKiste(alt(912, 6)); a.fertig.add(1); drittens.click()
	assert.ok(a.fertig.has(1), 'gespielt bleibt gespielt'); assert.deepEqual(inhalt(a.kisten.find((k) => k.id === id(911))), [[]])
	zu()
})

// ---- Bedienfenster ----
test('Bedienfenster: Eine neuere Kiste als im Schnappschuss wird nur einmal geholt', async () => {
	seite(''); const { Bedienfenster } = await import('../web/ui/fenster.mjs')
	const k = set.neueKiste(id(900), 'Eins'), s = new EventTarget(), fragen = []; let echt = 5
	const stand = (n) => ({ schlange: [], aktiv: k.id, lief: [], kaputt: [], kisten: [{ id: k.id, name: k.name, stand: n, anzahl: 0, dauer: 0 }] })
	Object.assign(s, { lage: 'da', lauf: 't-1', puls: null, stand: stand(4), frage: async (was) => { fragen.push(was); if (fragen.length > 50) return new Promise(() => {}); return { kiste: k, stand: echt } } })
	const b = new Bedienfenster(s, () => {}); b.reiter = 'kisten'; b.zeige(); await ruhe()
	for (let i = 0; i < 3; i++) s.dispatchEvent(new Event('puls')); await ruhe(); assert.equal(fragen.length, 1)
	s.stand = stand(5); s.dispatchEvent(new Event('stand')); await ruhe(); assert.equal(fragen.length, 1, 'den Stand kennt es schon')
	echt = 6; s.stand = stand(6); s.dispatchEvent(new Event('stand')); await ruhe(); assert.equal(fragen.length, 2) // Gegenprobe
	s.lauf = 't-2'; s.dispatchEvent(new Event('stand')); await ruhe(); assert.equal(fragen.length, 3, 'ein neuer Ton-Tab zählt von vorn')
	b.weg()
})

test('Bedienfenster: bleibt bei seiner Kiste, warnt bei vollem Speicher und hält den Bildschirm wach', async () => {
	frisch(); const d = seite(''), wach = { an: 0, gebeten: 0 }
	Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { wach.an++; wach.gebeten++; return Object.assign(new EventTarget(), { release: async () => { wach.an-- } }) } } })
	const ton = tonTab(), { a } = ton; a.setzeKiste(set.abschnittNeu(a.kiste, 'Party')); a.setzeKiste(set.abschnittNeu(a.kisten[1], 'Party')); a.setzeKiste(a.kisten[0])
	await import('../web/app.mjs?wach'); await warte(() => d.querySelectorAll('.kiste .titelzeile').length === 1 && d.querySelectorAll('.abend .titelzeile').length === 2, 'Bedienfenster')
	await ruhe(300); assert.deepEqual([wach.an, wach.gebeten], [1, 1], 'einmal, nicht bei jedem Puls')
	d.hidden = true; d.dispatchEvent(new Event('visibilitychange')); assert.equal(wach.an, 0); d.hidden = false; d.dispatchEvent(new Event('visibilitychange')); await ruhe(); assert.equal(wach.an, 1)

	const auswahl = () => d.querySelector('.abendkopf select').querySelectorAll('option').find((o) => 'selected' in o.attr).value
	knopf(d, 'Kisten').click(); await warte(() => d.querySelectorAll('.abschnitt').length === 2, 'Kiste Eins')
	knopf(d, 'Neue Titel in „Start“').click(); a.setzeKiste(a.kisten[1])
	await warte(() => d.querySelector('.abendkopf').textContent.includes('Zwei (spielt)'), 'der Ton-Tab hat gewechselt'); assert.equal(auswahl(), id(900))
	knopf(d, 'Zug 7 vormerken').click(); await warte(() => a.kisten.some((k) => inhalt(k).flat().length), 'liegt'); assert.deepEqual(a.kisten.map(inhalt), [[[7], []], [[], []]])
	// Ist die eigene Kiste weg, gilt auch ihr Abschnitt nicht mehr.
	a.kisteWeg(id(900)); await warte(() => auswahl() === id(901), 'die übrige Kiste'); await warte(() => d.querySelectorAll('.abschnitt').length === 2, 'Kiste Zwei')
	knopf(d, 'Zug 7 vormerken').click(); await warte(() => inhalt(a.kiste).flat().length, 'liegt'); assert.deepEqual(inhalt(a.kiste), [[], [7]])
	// Eine neue Kiste ist gewählt, sobald der Ton-Tab sie kennt.
	knopf(d, 'Kiste bearbeiten').click(); knopf(d, 'Neue Kiste').click(); await warte(() => a.kisten[1] && auswahl() === a.kisten[1].id, 'die neue Kiste')

	// Der kleine Stand passt noch, die Kisten nicht mehr: Die Warnung bleibt, bis auch sie gespeichert sind.
	const netz = d.querySelector('.abend .netz'); a.schreiben = true; a.geaendert(true); await warte(() => netz.hidden, 'alles gesichert')
	passtNicht.add('kisten'); a.geaendert(true); await ruhe(); await ablage.schreibe({ stand: { lief: false } })
	await warte(() => !netz.hidden, 'Warnung'); assert.match(netz.textContent, /Speicher des Browsers ist voll/)
	passtNicht.clear(); a.geaendert(true); await warte(() => netz.hidden, 'wieder gut')
	ton.zu(); await warte(() => wach.an === 0, 'ohne Ton darf der Bildschirm schlafen')
	delete navigator.wakeLock
})
