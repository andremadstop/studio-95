import test from 'node:test'
import assert from 'node:assert/strict'
import {
	neueKiste, abschnittNeu, abschnittName, abschnittWeg, einfuegen, verschieben, entfernen, notiz,
	neuerAbend, anhaengen, alsNaechstes, ausSchlange, schlangeVerschieben, gespielt, beendet,
	liefSchon, restzeit, passt, ordne, filtere, alsM3u, alsCsv, pruefeKiste, pruefeAbend
} from '../web/kern/set.mjs'

const id = (n) => n.toString(16).padStart(32, '0')
const kiste = () => neueKiste(id(99), 'Abend')
const nummern = (liste) => liste.map((x) => x.e)
const eintraege = (...titel) => anhaengen(neuerAbend(), titel).schlange.map((x, i) => ({ ...x, e: i + 1 })) // feste Nummern, damit man sie hinschreiben kann

function fest(x) {
	if (x && typeof x === 'object') {
		for (const wert of Object.values(x)) fest(wert)
		Object.freeze(x)
	}
	return x
}

const a = fest({ id: id(10), titel: 'Zug 10', kuenstler: 'Trio', album: 'Früh', jahr: 2010, dauer: 160, genre: 'Tanz', bild: id(11) })
const b = fest({ ...a, id: id(20), titel: 'Zug 2', kuenstler: 'Chor', jahr: 2018, dauer: 180, genre: 'Pop' })
const c = fest({ ...b, id: 'datei-42_1', titel: 'Abend', kuenstler: 'Duo', album: '', jahr: 2012, dauer: 200, bild: '' })
const d = fest({ ...c, id: id(40), titel: 'Anfang', jahr: 2000 })
const befunde = fest({
	[a.id]: { bpm: 85, camelot: '12A' },
	[b.id]: { bpm: 125, camelot: '2B' },
	[c.id]: { bpm: 170, camelot: '2A' }
})

test('Abschnitte behalten ihre Kennung, der letzte bleibt erhalten', () => {
	const k = fest(kiste())
	const erster = k.abschnitte[0].id
	const neu = fest(abschnittNeu(abschnittName(k, erster, 'Empfang'), 'Tanz'))
	assert.deepEqual(neu.abschnitte.map((x) => x.name), ['Empfang', 'Tanz'])
	assert.notEqual(neu.abschnitte[1].id, erster)
	const nurTanz = abschnittWeg(neu, erster)
	assert.deepEqual(nurTanz.abschnitte, [neu.abschnitte[1]])
	assert.deepEqual(abschnittWeg(nurTanz, nurTanz.abschnitte[0].id), nurTanz)
	assert.deepEqual(abschnittName(k, id(100), 'Fremd'), k)
})

test('Doppelte Titel bleiben einzeln verschiebbar, Nummern gelten in der ganzen Kiste', () => {
	let k = abschnittNeu(kiste(), 'Spät')
	const [eins, zwei] = k.abschnitte.map((x) => x.id)
	k = einfuegen(k, eins, [a, a])
	k = einfuegen(k, zwei, [c])
	k = fest(einfuegen(k, eins, [b, c], 1))
	const [e1, e4, e5, e2] = nummern(k.abschnitte[0].titel), [e3] = nummern(k.abschnitte[1].titel)
	assert.equal(new Set([e1, e2, e3, e4, e5]).size, 5)
	assert.deepEqual(k.abschnitte[0].titel.map((x) => x.t.id), [a, b, c, a].map((t) => t.id))
	const kopie = k.abschnitte[0].titel[3]
	const markiert = fest(notiz(k, kopie, 'Zugabe'))
	assert.equal(markiert.abschnitte[0].titel[0].notiz, '')
	assert.deepEqual(verschieben(markiert, kopie, id(100), 0), markiert)
	assert.deepEqual(verschieben(markiert, -1, eins, 0), markiert)
	const umzug = fest(verschieben(markiert, e2, zwei, 0))
	assert.deepEqual(umzug.abschnitte[1].titel[0], { e: e2, t: a, notiz: 'Zugabe' })
	const sortiert = verschieben(umzug, e1, eins, 2)
	assert.deepEqual(nummern(sortiert.abschnitte[0].titel), [e4, e5, e1])
	const rest = entfernen(sortiert, [kopie, e4, e5])
	assert.deepEqual(rest.abschnitte.map((x) => nummern(x.titel)), [[e1], [e3]])
})

test('Eine Nummer kommt nie wieder, auch nicht nach Entfernen, Leeren und Neuladen', () => {
	const [eins] = kiste().abschnitte.map((x) => x.id), weg = new Set()
	let k = kiste(), abend = neuerAbend()
	for (let i = 0; i < 50; i++) {
		k = einfuegen(k, eins, [a, a]); abend = anhaengen(abend, [a])
		for (const e of [...nummern(k.abschnitte[0].titel), ...nummern(abend.schlange)]) { assert.ok(!weg.has(e), 'wieder vergeben'); weg.add(e) }
		k = pruefeKiste(JSON.parse(JSON.stringify(entfernen(k, k.abschnitte[0].titel))))
		abend = pruefeAbend(JSON.parse(JSON.stringify(ausSchlange(abend, abend.schlange))))
	}
	assert.equal(weg.size, 150)
})

test('Schlange übernimmt Notizen, vergibt eigene Nummern und erhält die Reihenfolge einer Auswahl', () => {
	const alt = fest(anhaengen(neuerAbend(), a))
	const auswahl = fest([{ e: 1, t: a, notiz: 'Später' }, { e: 2, t: b, notiz: '' }])
	const neu = fest(alsNaechstes(alt, auswahl))
	const [e2, e3, e1] = nummern(neu.schlange)
	assert.deepEqual([new Set([e1, e2, e3]).size, e1], [3, alt.schlange[0].e])
	assert.deepEqual(neu.schlange.map((x) => x.t.id), [a, b, a].map((t) => t.id))
	assert.equal(neu.schlange[0].notiz, 'Später')
	const weiter = fest(schlangeVerschieben(neu, neu.schlange[0], 2))
	assert.deepEqual(nummern(weiter.schlange), [e3, e1, e2])
	assert.deepEqual(schlangeVerschieben(weiter, -1, 0), weiter)
	assert.deepEqual(ausSchlange(weiter, [e2, e3]), alt)
	assert.deepEqual(nummern(ausSchlange(neu, e1).schlange), [e2, e3])
})

test('Erst ab 30 Sekunden, auch über einen Titelwechsel und Neuladen hinweg', () => {
	const leer = fest(neuerAbend())
	const offen = fest(gespielt(leer, { t: a, rille: 'a', von: 0 }))
	assert.deepEqual(liefSchon(offen, a.id), { anzahl: 0, zuletzt: null })
	assert.deepEqual(beendet(offen, 29_999), leer)
	const wechsel = gespielt(pruefeAbend(JSON.parse(JSON.stringify(offen))), { t: b, rille: 'b', von: 30_000 })
	assert.deepEqual(liefSchon(wechsel, a.id), { anzahl: 1, zuletzt: 0 })
	assert.throws(() => beendet(wechsel, 29_999))
	const wieder = gespielt(wechsel, { t: a, rille: 'a', von: 45_000 })
	const fertig = fest(beendet(wieder, 75_000))
	assert.deepEqual(liefSchon(fertig, a.id), { anzahl: 2, zuletzt: 45_000 })
	assert.deepEqual(liefSchon(fertig, b.id), { anzahl: 0, zuletzt: null })
	assert.equal(fertig.verlauf.length, 2)
	assert.deepEqual(beendet(fertig, 80_000), fertig)
})

test('Restzeit zieht nur mögliche Überblendungen zwischen zwei Titeln ab', () => {
	const blende = { ueberblendung: 8 }
	assert.equal(restzeit([], blende), 0)
	assert.equal(restzeit(eintraege(a), blende), 160)
	assert.equal(restzeit(eintraege(a, b, c)), 540)
	assert.equal(restzeit(eintraege(a, b, c), blende), 524)
	assert.equal(restzeit(eintraege(a, { ...b, dauer: 3 }, c), blende), 360)
	assert.equal(restzeit(eintraege(a, b), { ueberblendung: -1 }), 340)
})

test('Tempo korrigiert beide Zählweisen, misst die Abweichung und erfindet keine Befunde', () => {
	const von = { bpm: 85, camelot: '8A' }, zu = { ...von, bpm: 170 }
	assert.deepEqual(passt(von, zu), { tempo: 0, faktor: 0.5, tonart: 'gleich', wert: 1 })
	assert.equal(passt(zu, von).faktor, 2)
	assert.equal(passt(zu, von).tempo, 0)
	assert.equal(passt({ bpm: 100 }, { bpm: 212 }).tempo, 6)
	assert.equal(passt({ bpm: 100 }, { bpm: 95 }).tempo, 5)
	assert.deepEqual(passt(null, zu), { tempo: null, faktor: 1, tonart: null, wert: 0 })
	for (const bpm of [0, -42, NaN, Infinity, '85']) assert.equal(passt(von, { bpm }).tempo, null)
	assert.ok(passt(von, { bpm: 112, camelot: '4B' }).wert < passt(von, zu).wert)
})

test('Das Rad schließt sich zwischen 12 und 1, Energie geht aufwärts', () => {
	const art = (x, y) => passt({ camelot: x }, { camelot: y }).tonart
	assert.equal(art('12A', '1A'), 'nachbar')
	assert.equal(art('1B', '12B'), 'nachbar')
	assert.equal(art('2A', '2B'), 'nachbar')
	assert.equal(art('12A', '2A'), 'energie')
	assert.equal(art('4B', '11B'), 'energie')
	assert.equal(art('2A', '12A'), 'fern')
	assert.equal(art('12A', '1B'), 'fern')
	for (const x of ['13A', '0B', '8C', '8A!', '']) assert.equal(art('8A', x), null)
})

test('Sortierungen sind stabil, fehlende Befunde bleiben hinten, der erste im Fluss bleibt vorn', () => {
	const liste = fest(eintraege(a, d, b, c, d))
	const reihe = (art) => nummern(ordne(liste, befunde, art))
	assert.deepEqual(reihe('bpm'), [1, 4, 3, 2, 5])
	assert.deepEqual(reihe('tonart'), [4, 3, 1, 2, 5])
	assert.deepEqual(reihe('titel'), [4, 3, 1, 2, 5])
	assert.deepEqual(reihe('jahr'), [1, 4, 3, 2, 5])
	assert.deepEqual(reihe('kuenstler'), [3, 4, 1, 2, 5])
	assert.deepEqual(reihe('fluss'), [1, 4, 3, 2, 5])
	assert.deepEqual(nummern(ordne(eintraege(d, a, d, b, c), befunde, 'fluss')), [1, 2, 5, 4, 3])
	assert.deepEqual(ordne(liste, {}, 'fluss'), liste)
	assert.deepEqual(ordne([], {}, 'fluss'), [])
	assert.throws(() => reihe('fremd'))
})

test('Fluss mit 300 Titeln bleibt unter 200 ms und verliert keinen Eintrag', (t) => {
	const liste = fest(eintraege(...Array.from({ length: 300 }, (_, i) => ({ ...a, id: id(i) }))))
	const analyse = new Map(liste.map(({ e, t }) => [t.id, { bpm: 75 + e * 47 % 115, camelot: 1 + e % 12 + (e % 3 ? 'B' : 'A') }]))
	const start = performance.now()
	const folge = ordne(liste, analyse, 'fluss')
	const ms = performance.now() - start
	t.diagnostic('300 Titel in ' + ms.toFixed(2) + ' ms')
	assert.ok(ms < 200)
	assert.equal(folge[0], liste[0])
	assert.notDeepEqual(folge, liste)
	assert.deepEqual(nummern(folge).sort((x, y) => x - y), nummern(liste))
})

test('Filter kombinieren sich, Grenzen zählen mit, fehlende Daten erfüllen keine Messwerte', () => {
	const abend = beendet(gespielt(neuerAbend(), { t: a, rille: 'b', von: 1 }), 30_001)
	const liste = fest(eintraege(a, b, c, d, a))
	const suche = (filter) => nummern(filtere(liste, befunde, filter, abend))
	assert.deepEqual(suche({}), [1, 2, 3, 4, 5])
	assert.deepEqual(suche({ wort: ' FRÜH ', genre: 'pop', jahrVon: 2018, jahrBis: 2018 }), [2])
	assert.deepEqual(suche({ wort: 'trio', ohneGespielte: true }), [])
	assert.deepEqual(suche({ wort: 'Zug', jahrBis: 2017 }), [1, 5])
	assert.deepEqual(suche({ bpmVon: 85, bpmBis: 85 }), [1, 3, 5])
	assert.deepEqual(suche({ bpmVon: 170, bpmBis: 175 }), [3])
	assert.deepEqual(suche({ bpmVon: 86, bpmBis: 120 }), [])
	assert.deepEqual(suche({ camelot: '2A', genre: 'Pop', ohneGespielte: true }), [3])
	assert.deepEqual(suche({ ohneGespielte: true }), [2, 3, 4])
})

test('M3U bewahrt Abschnitte und Wiederholungen, auch bei Zeilenumbrüchen im Titel', () => {
	let k = abschnittNeu(kiste(), 'Spät\n#Fremd')
	const [eins, zwei] = k.abschnitte.map((x) => x.id)
	k = einfuegen(k, eins, [a, a])
	k = einfuegen(k, zwei, [{ ...c, titel: 'Ende\r\n#EXTINF:0,Fremd' }])
	const zeilen = alsM3u(fest(k)).trim().split('\n')
	assert.equal(zeilen[0], '#EXTM3U')
	assert.deepEqual(zeilen.filter((s) => !s.startsWith('#')), [a.id, a.id, c.id])
	assert.equal(zeilen.filter((s) => s.startsWith('#EXTINF:')).length, 3)
	assert.ok(zeilen.includes('#EXTINF:160,Trio - Zug 10'))
	assert.ok(zeilen.includes('#EXTGRP:Spät #Fremd'))
	const kaputt = structuredClone(k)
	kaputt.abschnitte[0].titel[0].t.id = 'datei-x\n#Fremd'
	assert.throws(() => alsM3u(kaputt))
})

test('CSV schützt auch nach Leerraum vor Formeln und verdoppelt Anführungszeichen', () => {
	const t = { ...a, titel: '="A";B', kuenstler: '\t+1', album: ' -2', genre: '\uFEFF@X' }
	const v = { t, rille: 'a', von: 0, bis: 30_000 }
	const csv = alsCsv(fest([v, { ...v, bis: null }, { ...v, bis: 29_999 }]))
	const zeilen = csv.trim().split('\r\n')
	assert.equal(zeilen.length, 2)
	assert.equal(zeilen[0].split(';').length, 9)
	assert.equal(zeilen[1], '"0";"30000";"a";"\'=""A"";B";"\' +1";"\' -2";"2010";"\'\uFEFF@X";"' + a.id + '"')
	assert.ok(alsCsv([{ ...v, t: { ...a, titel: 'Eins; "Zwei"\nDrei' } }]).includes('"Eins; ""Zwei"" Drei"'))
})

function gefuellt() {
	const k = abschnittNeu(kiste(), 'Tanz')
	const [eins, zwei] = k.abschnitte.map((x) => x.id)
	return einfuegen(einfuegen(k, eins, [a]), zwei, [c])
}

function abendMitVerlauf() {
	const alt = gespielt(anhaengen(neuerAbend(), [a, b]), { t: c, rille: 'a', von: 0 })
	return gespielt(alt, { t: a, rille: 'b', von: 50_000 })
}

test('Import rekonstruiert beide Formate und übernimmt auf keiner Ebene fremde Felder', () => {
	for (const [original, pruefe] of [[gefuellt(), pruefeKiste], [abendMitVerlauf(), pruefeAbend]]) {
		const fremd = JSON.parse(JSON.stringify(original), (key, x) => {
			if (x && typeof x === 'object' && !Array.isArray(x)) return { ...x, fremd: true, ['__proto__']: { fremd: 1 } }
			return x
		})
		const sauber = pruefe(fest(fremd))
		assert.deepEqual(sauber, original)
		assert.notEqual(sauber, fremd)
		for (const falsch of [null, [], {}, { ...original, v: '1' }, { ...original, v: 2 }]) {
			assert.throws(() => pruefe(falsch))
		}
	}
})

test('Import prüft Kennungen, Typen und eindeutige Nummern über Abschnitte hinweg', () => {
	for (const falsch of ['', 'a'.repeat(31), 'A'.repeat(32), 'a'.repeat(33), 'datei-', 'datei-../x', 'datei-a\n', 42]) {
		const k = gefuellt()
		k.id = falsch
		assert.throws(() => pruefeKiste(k))
		const abend = abendMitVerlauf()
		abend.verlauf[0].t.id = falsch
		assert.throws(() => pruefeAbend(abend))
	}
	for (const felder of [{ jahr: '2000' }, { jahr: 1.5 }, { dauer: Infinity }, { dauer: -1 }, { titel: null },
		{ album: ['a'] }, { genre: 0 }, { kuenstler: {} }, { bild: '../x' }, { id: 'fremd' }]) {
		const k = gefuellt()
		Object.assign(k.abschnitte[1].titel[0].t, felder)
		assert.throws(() => pruefeKiste(k))
	}
	for (const e of [0, -1, 'doppelt', 1.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
		const k = gefuellt()
		k.abschnitte[1].titel[0].e = e === 'doppelt' ? k.abschnitte[0].titel[0].e : e
		assert.throws(() => pruefeKiste(k))
	}
	const k = gefuellt()
	k.abschnitte[1].id = k.abschnitte[0].id
	assert.throws(() => pruefeKiste(k))
	assert.throws(() => pruefeKiste({ ...k, abschnitte: [] }))
	assert.throws(() => pruefeKiste({ ...k, abschnitte: [null] }))
})

test('Import verwirft ungültige Zeiten, doppelte Nummern und mehrere offene Titel', () => {
	const abend = abendMitVerlauf()
	for (const felder of [{ von: -1 }, { von: 99_000 }, { bis: 29_999 }, { bis: null }, { bis: 50_001 },
		{ von: 0.5 }, { bis: '50000' }, { bis: NaN }, { rille: 'c' }, { t: null }]) {
		const kopie = structuredClone(abend)
		Object.assign(kopie.verlauf[0], felder)
		assert.throws(() => pruefeAbend(kopie))
	}
	assert.throws(() => pruefeAbend({ ...abend, schlange: [abend.schlange[0], abend.schlange[0]] }))
	assert.throws(() => pruefeAbend({ ...abend, verlauf: {} }))
	assert.throws(() => pruefeAbend({ ...abend, schlange: [null] }))
})

test('Genau 200 Zeichen, 40 Abschnitte und 3.000 Einträge passen, einer mehr scheitert', () => {
	const name = '🎵'.repeat(200)
	let k = neueKiste(id(99), name)
	for (let i = 1; i < 40; i++) k = abschnittNeu(k, 'Teil ' + i)
	const [eins, zwei] = k.abschnitte.map((x) => x.id)
	k = einfuegen(k, eins, Array(2999).fill(a))
	k = einfuegen(k, zwei, [b])
	assert.equal(pruefeKiste(k).abschnitte.length, 40)
	assert.throws(() => abschnittNeu(k, 'Mehr'))
	assert.throws(() => pruefeKiste({ ...k, abschnitte: [...k.abschnitte, { id: id(80), name, titel: [] }] }))
	assert.throws(() => pruefeKiste({ ...k, name: name + 'x' }))
	assert.throws(() => einfuegen(k, zwei, [a]))
	k.abschnitte[1].titel.push({ e: 3001, t: a, notiz: '' })
	assert.throws(() => pruefeKiste(k))
	const abend = abendMitVerlauf()
	abend.schlange = k.abschnitte[0].titel.slice(0, 2998)
	assert.equal(pruefeAbend(abend).schlange.length, 2998)
	abend.schlange.push({ e: 2999, t: b, notiz: '' })
	assert.throws(() => pruefeAbend(abend))
})

test('Lange Notizen und Metadaten scheitern auch in verschachtelten Einträgen', () => {
	const abend = abendMitVerlauf()
	abend.schlange[0].notiz = 'ä'.repeat(201)
	assert.throws(() => pruefeAbend(abend))
	const k = gefuellt()
	k.abschnitte[0].titel[0].t.titel = 'ü'.repeat(201)
	assert.throws(() => pruefeKiste(k))
})

test('Sechs Stunden als Datenfolge mit Neuladen während eines Titels', () => {
	let abend = anhaengen(neuerAbend(), Array.from({ length: 120 }, (_, i) => ({ ...b, id: id(i % 60) })))
	const neuLaden = (stand) => pruefeAbend(JSON.parse(JSON.stringify(stand)))
	const dauer = 6 * 3600
	assert.equal(restzeit(abend.schlange), dauer)
	for (let i = 0; i < 120; i++) {
		const x = abend.schlange[0]
		abend = gespielt(ausSchlange(abend, x), { t: x.t, rille: i % 2 ? 'b' : 'a', von: i * 180_000 })
		if (i === 59) {
			abend = neuLaden(abend)
			assert.equal(abend.schlange.length, 60)
			assert.equal(liefSchon(abend, x.t.id).anzahl, 0)
			assert.equal(abend.verlauf.at(-1).bis, null)
		}
	}
	const ende = neuLaden(beendet(abend, dauer * 1000))
	assert.equal(ende.schlange.length, 0)
	assert.equal(ende.verlauf.length, 120)
	assert.deepEqual(liefSchon(ende, id(59)), { anzahl: 2, zuletzt: 119 * 180_000 })
	assert.equal(alsCsv(ende.verlauf).trim().split('\r\n').length, 121)
})
