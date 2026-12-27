import test from 'node:test'
import assert from 'node:assert/strict'
import { Automatik, laut } from '../web/kern/automatik.mjs'
import { Abend } from '../web/geraete/abend.mjs'
import * as set from '../web/kern/set.mjs'

function titel(id, musik = 188, bpm = 120) {
	return { id, anfang: 1, ende: musik + 1, dauer: musik + 4, bpm, stabil: true }
}

function eintrag(t, offline = false) {
	return { e: t.id, t, offline, notiz: '' }
}

function neueRille(t, laeuft = false) {
	return { ...t, titel: t, stelle: t?.anfang ?? 0, laeuft, laedt: false, fehler: false, pitch: 1, fader: 1, cue: false }
}

// Mischpult und CUE bleiben stehen, wenn die Platte wechselt.
const pult = ({ fader, cue }) => ({ fader, cue })

function welt(rest = 10, neu = null) {
	const a = neueRille(titel(0), true)
	a.stelle = a.ende - rest
	return { jetzt: 100, an: true, hand: 0, kreuz: 0, netz: true, schlange: [], reserve: [], rillen: { a, b: neueRille(neu) } }
}

// Zwei verschiedene Prüftöne mit Vor- und Nachlauf aus echten Nullen.
const rate = 1000
const ton = (hz) => Float32Array.from({ length: rate }, (_, i) => Math.sin(2 * Math.PI * hz * i / rate))
const links = ton(37), rechts = ton(53)

function abtasten(r, signal) {
	if (!r.laeuft) return 0
	const s = r.stelle
	r.stelle += r.pitch / rate
	if (r.loop && r.stelle >= r.loop.bis) r.stelle -= r.loop.bis - r.loop.von
	if (r.stelle >= r.dauer) r.laeuft = false
	return s >= r.anfang && s < r.ende ? signal[Math.floor(s * rate) % rate] : 0
}

class Pult {
	constructor(liste, erster = titel(0)) {
		this.w = welt()
		this.w.jetzt = 0
		this.w.rillen.a = neueRille(erster, true)
		this.w.schlange = liste
		this.auto = new Automatik()
		this.ms = this.still = this.energie = 0
		this.protokoll = []
		this.fristen = []
		this.fehler = 0
	}

	anzahl(art) { return this.protokoll.filter((b) => b.art === art).length }

	ausfuehren(b) {
		const w = this.w, r = w.rillen[b.rille]
		this.protokoll.push({ ...b, zeit: w.jetzt, netz: w.netz })
		switch (b.art) {
			case 'lade':
				assert.ok(!r.laeuft, 'Laden überschreibt keine laufende Platte')
				assert.ok(w.netz || b.eintrag.offline)
				w.rillen[b.rille] = {
					...neueRille(null), ...pult(r), laedt: true, auftrag: b.eintrag,
					fertig: this.ms + (b.eintrag.ladezeit ?? 500)
				}
				break
			case 'start':
				assert.ok(r.titel && !r.laedt && !r.fehler)
				assert.ok(!r.laeuft || r.stelle > r.ende - 0.2 || laut(b.rille, w) < 0.1, 'Eine hörbare Platte springt nicht')
				r.laeuft = true
				r.loop = null
				this.freimachen(b.rille)
				r.stelle = b.stelle
				break
			case 'stopp':
				assert.ok(r.laeuft)
				r.laeuft = false
				break
			case 'pitch': r.pitch = b.wert; break
			case 'schleife':
				assert.ok(b.von >= r.anfang && b.von < b.bis && b.bis <= r.ende && r.stelle < b.bis)
				r.loop = b
				break
			case 'blende':
				assert.equal(b.von, w.kreuz)
				assert.ok(b.nach >= 0 && b.nach <= 1 && b.dauer >= 0)
				if (b.nach !== b.von) this.freimachen(b.nach ? 'b' : 'a')
				this.rampe = b.dauer ? { ...b, ab: this.ms } : null
				if (!b.dauer) w.kreuz = b.nach
				break
			case 'melde': break
			default: assert.fail(b.art)
		}
	}

	freimachen(n) { const r = this.w.rillen[n]; if (r.fader < 0.5) r.fader = 0.85 }

	geladen(rille) {
		const w = this.w, r = w.rillen[rille]
		if (!r.laedt || this.ms < r.fertig) return
		if (r.auftrag.kaputt || (!w.netz && !r.auftrag.offline)) {
			this.fehler++
			r.laedt = false
			r.fehler = true
		} else {
			w.rillen[rille] = { ...neueRille(r.auftrag.t), ...pult(r), offline: r.auftrag.offline }
			const alt = w.rillen[rille === 'a' ? 'b' : 'a']
			this.fristen.push((alt.ende - alt.stelle) / alt.pitch)
		}
	}

	// Der Ton und die Ladevorgänge laufen auch in den Worker-Pausen weiter.
	spiele(sekunden, vorTakt = () => true) {
		const w = this.w, bis = this.ms + sekunden * rate
		for (; this.ms < bis; this.ms++) {
			if (this.ms % 100 === 0) {
				w.jetzt = this.ms / rate
				this.geladen('a')
				this.geladen('b')
				if (vorTakt(w)) {
					for (const b of this.auto.schritt(w)) this.ausfuehren(b)
				}
			}
			const f = this.rampe
			if (f) {
				const x = Math.min(1, (this.ms + 1 - f.ab) / (rate * f.dauer))
				w.kreuz = f.von + (f.nach - f.von) * x
				if (x === 1) this.rampe = null
			}
			const x = w.kreuz * Math.PI / 2
			const { a, b } = w.rillen
			const summe = abtasten(a, links) * a.fader * Math.cos(x) + abtasten(b, rechts) * b.fader * Math.sin(x)
			this.energie += summe * summe
			if (this.ms % 10 === 9) {
				assert.ok(Number.isFinite(this.energie))
				if (this.energie < 1e-6) this.still += 10
				this.energie = 0
			}
		}
	}
}

function lueckenlos(p) {
	assert.equal(p.still, 0, p.still + ' ms Stille am Ausgang')
}

test('Gegenprobe der Pegelmessung: falscher Fader und stummer Nachlauf bei laufendem Motor', () => {
	const p = new Pult([], titel(0, 2))
	p.w.an = false
	p.spiele(1)
	lueckenlos(p)
	p.w.kreuz = 1
	p.spiele(1)
	assert.equal(p.still, 1000)
	p.w.kreuz = 0
	p.spiele(1)
	assert.ok(p.w.rillen.a.laeuft)
	assert.ok(p.still >= 1990)
	assert.throws(() => lueckenlos(p), /Stille/)
})

test('Sechs Stunden, 120 Titel, alle Übergänge und Vorladefristen', (t) => {
	const liste = Array.from({ length: 119 }, (_, i) => eintrag(titel(i + 1, i % 4 ? 188 : 190)))
	const p = new Pult(liste)
	const ab = performance.now()
	p.spiele(21600)
	const dauer = performance.now() - ab
	t.diagnostic(dauer.toFixed(1) + ' ms Rechenzeit, ' + p.still + ' ms Stille, kürzester Vorlauf ' + Math.min(...p.fristen).toFixed(1) + ' s')
	assert.ok(dauer < 20000)
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 119)
	assert.equal(p.anzahl('blende'), 119)
	assert.equal(p.anzahl('stopp'), 119)
	assert.equal(p.anzahl('schleife'), 0)
	assert.ok(Math.min(...p.fristen) >= 60)
	assert.deepEqual(p.protokoll.filter((b) => b.art === 'lade').map((b) => b.eintrag.e), liste.map((e) => e.e))
})

test('Sechs Stunden mit 10 % Ladefehlern, 15 Minuten offline und Aussetzern von 3 s', (t) => {
	const liste = Array.from({ length: 120 }, (_, i) => ({
		...eintrag(titel(i + 1, 206, [120, 118, 60, 170, 85][i % 5]), i % 3 === 0),
		kaputt: i % 10 === 0
	}))
	const p = new Pult(liste)
	let pausen = 0
	const ab = performance.now()
	p.spiele(21600, (w) => {
		w.netz = w.jetzt < 3600 || w.jetzt >= 4500
		if (w.jetzt % 17 < 3) { pausen++; return false }
		return true
	})
	const dauer = performance.now() - ab
	t.diagnostic(dauer.toFixed(1) + ' ms Rechenzeit, ' + p.still + ' ms Stille, ' + p.anzahl('start') + ' Wechsel, ' + p.anzahl('schleife') + ' Schleifen')
	assert.ok(dauer < 20000)
	lueckenlos(p)
	assert.ok(pausen >= 1200 * 30)
	assert.equal(p.anzahl('lade'), 120)
	assert.equal(p.fehler, 12)
	assert.equal(p.anzahl('start'), 108)
	assert.ok(p.protokoll.some((b) => !b.netz && b.art === 'lade'))
	assert.ok(p.protokoll.some((b) => b.form === 'schnitt'))
	assert.ok(p.protokoll.some((b) => b.form === 'gleich'))
	assert.ok(Math.min(...p.fristen) >= 60)
})

test('Kurze Titel, hängende Ladung, leere Schlange, Nachschub aus der Reserve', () => {
	const liste = Array.from({ length: 8 }, (_, i) => eintrag(titel(i + 1, 20, i % 2 ? 116 : 120)))
	liste[1].ladezeit = 30000
	const p = new Pult(liste, titel(0, 20))
	p.spiele(190, (w) => w.jetzt % 13 >= 3)
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 7)
	assert.equal(p.anzahl('schleife'), 2)
	assert.equal(p.protokoll.filter((b) => b.ernst).length, 2)
	assert.ok(!p.protokoll.some((b) => b.art === 'start' && b.zeit < 10))
	p.w.reserve = [eintrag(titel(99))]
	p.spiele(15)
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 8)
	assert.equal(p.anzahl('stopp'), 8)
})

test('Takt ab Musikbeginn, halbes und doppeltes Tempo, Grenze bei 6 Prozent', () => {
	for (const [bpm, pitch] of [[120, 1], [60, 1], [240, 1], [63, 60 / 63], [230, 240 / 230], [127.2, 120 / 127.2], [112.8, 120 / 112.8]]) {
		const auto = new Automatik()
		const w = welt(9.1, { ...titel(1, 120, bpm), anfang: 2.5 })
		w.rillen.a.ende += 1
		assert.deepEqual(auto.schritt(w), [])
		w.jetzt += 1.1
		w.rillen.a.stelle += 1.1
		const befehle = auto.schritt(w)
		assert.deepEqual(befehle, [
			{ art: 'pitch', rille: 'b', wert: pitch },
			{ art: 'start', rille: 'b', stelle: 2.5 },
			{ art: 'blende', von: 0, nach: 1, dauer: 8, form: 'gleich' }
		])
		assert.deepEqual(auto.schritt(w), [])
	}
	for (const [bpm, stabil] of [[127.21, true], [112.79, true], [120, false], [0, true]]) {
		const auto = new Automatik()
		const w = welt(8, { ...titel(1, 120, bpm), stabil })
		assert.deepEqual(auto.schritt(w), [])
		w.jetzt += 4
		w.rillen.a.stelle += 4
		const befehle = auto.schritt(w)
		assert.deepEqual(befehle.map((b) => b.art), ['start', 'blende'])
		assert.equal(befehle[1].form, 'schnitt')
		assert.ok(befehle[1].dauer < 8)
	}
})

test('Nach Taktausfall phasenrichtig starten, einmal stoppen, über 16 Schläge zurück', () => {
	const auto = new Automatik()
	const w = welt(9.5, titel(1, 180, 125))
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 3
	w.rillen.a.stelle += 3
	const [pitch, start, blende] = auto.schritt(w)
	assert.equal(pitch.wert, 0.96)
	assert.equal(start.stelle, 1 + 1.5 * pitch.wert)
	assert.equal(blende.dauer, 6.5)
	w.rillen.b.laeuft = true
	w.rillen.b.stelle = start.stelle + blende.dauer * pitch.wert
	w.jetzt += blende.dauer
	w.kreuz = blende.nach
	assert.deepEqual(auto.schritt(w), [{ art: 'stopp', rille: 'a' }])
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.a.laeuft = false
	const ab = w.rillen.b.stelle
	for (const schlag of [1, 2, 8, 14, 16]) {
		w.jetzt += 1
		w.rillen.b.stelle = ab + schlag * 60 / 125
		const [b] = auto.schritt(w)
		assert.equal(b.art, 'pitch')
		assert.equal(b.rille, 'b')
		assert.ok(Math.abs(b.wert - (0.96 + schlag / 400)) < 1e-10)
		assert.deepEqual(auto.schritt(w), [])
	}
	w.rillen.b.stelle += 1
	assert.deepEqual(auto.schritt(w), [])
})

test('Handgriff hält die Rampe sofort an, auch bei weiterlaufenden Platten', () => {
	const p = new Pult([eintrag(titel(1, 120, 116)), eintrag(titel(2))], titel(0, 30))
	p.spiele(24)
	assert.ok(p.rampe && p.w.kreuz > 0 && p.w.kreuz < 1)
	p.w.hand = 24
	p.w.kreuz = 0.65
	p.spiele(4)
	assert.equal(p.w.kreuz, 0.65)
	assert.equal(p.anzahl('blende'), 2)
	assert.equal(p.anzahl('stopp'), 0)
	assert.equal(p.anzahl('pitch'), 1)
	p.w.kreuz = 1
	p.w.rillen.a.laeuft = false
	p.spiele(30)
	assert.equal(p.anzahl('lade'), 1)
	p.w.rillen.b.stelle = p.w.rillen.b.ende - 20.5 * p.w.rillen.b.pitch
	p.spiele(0.5)
	assert.equal(p.anzahl('lade'), 1)
	p.spiele(0.5)
	assert.equal(p.anzahl('lade'), 2)
	p.spiele(25)
	lueckenlos(p)
	assert.equal(p.anzahl('stopp'), 1)
})

test('Manuelle zweite Platte verhindert die Rückkehr auch kurz vor Ende', () => {
	const auto = new Automatik()
	const w = welt(25, titel(1))
	assert.deepEqual(auto.schritt(w), [])
	w.hand = ++w.jetzt
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.a.stelle = w.rillen.a.ende - 4
	w.rillen.b.laeuft = true
	w.jetzt += 20
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.b.laeuft = false
	w.jetzt += 0.1
	assert.ok(auto.schritt(w).some((b) => b.art === 'start'))
})

test('Aus und wieder an vor und während der Blende, keine zweite Rampe', () => {
	const p = new Pult([eintrag(titel(1))], titel(0, 30))
	p.spiele(10)
	p.w.an = false
	p.spiele(8)
	assert.equal(p.anzahl('stopp'), 0)
	p.w.an = true
	p.spiele(6)
	assert.ok(p.rampe)
	p.w.an = false
	p.spiele(7)
	assert.equal(p.anzahl('stopp'), 0)
	p.w.an = true
	p.spiele(5)
	lueckenlos(p)
	assert.equal(p.anzahl('blende'), 1)
	assert.equal(p.anzahl('start'), 1)
	assert.equal(p.anzahl('stopp'), 1)
})

test('Ohne Netz nur lokale Einträge, danach Reserve, bei Rückkehr wieder Schlange', () => {
	const w = welt(40)
	w.netz = false
	const online = eintrag(titel(1)), lokal = eintrag(titel(2), true), reserve = eintrag(titel(3), true)
	w.schlange = [online, lokal]
	w.reserve = [eintrag(titel(4)), reserve]
	const auto = new Automatik()
	assert.equal(auto.schritt(w)[0].eintrag, lokal)
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.b.fehler = true
	w.jetzt++
	assert.equal(auto.schritt(w).at(-1).eintrag, reserve)
	assert.deepEqual(auto.schritt(w), [])
	w.netz = true
	w.jetzt++
	assert.equal(auto.schritt(w).at(-1).eintrag, online)
	assert.deepEqual(w.schlange, [online, lokal])
})

test('20 Sekunden sind erlaubt, danach Ersatz auch bei weiter hängender Rille', () => {
	const w = welt(70)
	w.schlange = [eintrag(titel(1))]
	const auto = new Automatik()
	assert.equal(auto.schritt(w)[0].art, 'lade')
	w.rillen.b.laedt = true
	w.jetzt += 20
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 0.1
	assert.deepEqual(auto.schritt(w).map((b) => b.art), ['melde'])
	assert.deepEqual(auto.schritt(w), [])
	w.reserve = [eintrag(titel(2))]
	w.jetzt++
	assert.equal(auto.schritt(w)[0].eintrag, w.reserve[0])
})

test('Leere Schlange warnt einmal, ganze Takte im hörbaren Bereich, Ersatz ohne Analyse', () => {
	for (const stabil of [true, false]) {
		const w = welt(12)
		const auto = new Automatik()
		const a = w.rillen.a
		a.ende -= 0.5
		a.stabil = stabil
		const [loop, warnung] = auto.schritt(w)
		assert.equal(loop.art, 'schleife')
		assert.ok(loop.von >= a.anfang && loop.bis <= a.ende)
		assert.equal(loop.bis, stabil ? 187 : a.ende)
		assert.equal((loop.bis - loop.von) % 2, 0)
		assert.equal(warnung.ernst, true)
		w.jetzt += 3
		assert.deepEqual(auto.schritt(w), [])
	}
	const w = welt(4, { id: 1, dauer: 80 })
	delete w.rillen.a.anfang
	delete w.rillen.a.ende
	w.rillen.a.stelle = w.rillen.a.dauer - 4
	assert.equal(new Automatik().schritt(w)[0].stelle, 0)
})

test('Nachschub verlässt die Schleife auch bei immer wieder verpasster Eins', () => {
	const p = new Pult([], titel(0, 23, 60))
	p.spiele(23)
	assert.equal(p.anzahl('schleife'), 1)
	p.w.schlange = [eintrag(titel(1, 180, 60))]
	p.spiele(20, (w) => w.jetzt % 4 >= 1 && w.jetzt % 4 < 2)
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 1)
	assert.equal(p.anzahl('stopp'), 1)
})

test('Ein verspäteter Titel wird nur gespielt, wenn sonst nichts da ist', () => {
	for (const mitErsatz of [false, true]) {
		const w = welt(40), t = titel(1), auto = new Automatik()
		w.schlange = [eintrag(t), ...(mitErsatz ? [eintrag(titel(2))] : [])]
		assert.equal(auto.schritt(w)[0].art, 'lade')
		w.jetzt += 21
		w.rillen.b = neueRille(t)
		w.rillen.a.stelle = w.rillen.a.ende - 7
		const arten = auto.schritt(w).map((b) => b.art)
		if (mitErsatz) assert.deepEqual(arten.slice(0, 2), ['melde', 'lade'])
		else assert.ok(!arten.includes('schleife') && !arten.includes('lade'), arten.join())
		assert.equal(arten.includes('start'), !mitErsatz)
	}
})

test('Kommt der einzige Titel gar nicht, wird er nach 40 Sekunden noch einmal geholt', () => {
	const w = welt(90), auto = new Automatik()
	w.schlange = [eintrag(titel(1))]
	w.rillen.a.stelle = w.rillen.a.ende - 80
	assert.equal(auto.schritt(w)[0].art, 'lade')
	let nochmal = 0
	for (let s = 1; s < 60; s++) { w.jetzt++; w.rillen.a.stelle++; w.rillen.b.laedt = false; if (auto.schritt(w).some((b) => b.art === 'lade')) nochmal ||= s }
	assert.ok(nochmal > 40 && nochmal < 45, String(nochmal))
})

test('Umgestellt: Die vorgeladene Platte macht Platz und kommt später wieder', () => {
	const w = welt(60), auto = new Automatik()
	w.schlange = [eintrag(titel(1)), eintrag(titel(2))]
	assert.equal(auto.schritt(w)[0].eintrag.e, 1)
	w.rillen.b = neueRille(titel(1)); w.jetzt++
	auto.schritt(w)
	w.schlange.reverse()
	assert.deepEqual(auto.schritt(w), []) // ohne Umplanen bleibt es bei der alten Wahl
	auto.umplanen('b', 1, 0)
	assert.equal(auto.schritt(w)[0].eintrag.e, 2)
})

test('Läuft nach einem Handgriff nur noch die stumme Platte, zieht die Automatik sie auf', () => {
	const w = welt(100, titel(1)), auto = new Automatik()
	w.rillen.b.laeuft = true
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.a.laeuft = false; w.hand = w.jetzt
	auto.hand = w.jetzt
	assert.ok(!auto.schritt(w).some((b) => b.art === 'blende')) // der DJ hat eben erst zugegriffen
	w.jetzt += 4
	assert.equal(auto.schritt(w).find((b) => b.art === 'blende')?.nach, 1)
	w.jetzt += 1
	assert.ok(!auto.schritt(w).some((b) => b.art === 'blende'))
})

test('Läuft die hörbare Platte nach einem Handgriff von selbst aus, kommt die andere sofort', () => {
	for (const motor of [false, true]) { // zu Ende, oder nur noch stiller Nachlauf
		const w = welt(100, titel(1)), auto = new Automatik()
		w.rillen.b.laeuft = true; w.kreuz = 0.3
		auto.schritt(w)
		w.hand = w.jetzt
		auto.schritt(w)
		w.jetzt += 0.1
		assert.deepEqual(auto.schritt(w), []) // Solange sie spielt, hat die Hand Vorrang.
		w.rillen.a.laeuft = motor; w.rillen.a.stelle = w.rillen.a.ende ?? w.rillen.a.dauer
		w.jetzt += 0.1
		const b = auto.schritt(w)
		assert.equal(b.find((x) => x.art === 'blende')?.nach, 1)
		assert.equal(b.some((x) => x.art === 'stopp'), motor)
		w.jetzt += 0.1
		assert.ok(!auto.schritt(w).some((x) => x.art === 'blende'))
	}
})

test('Einschalten während fremder Ladung wartet nur bis zum Zeitlimit', () => {
	const w = welt(40)
	w.rillen.b.laedt = true
	w.rillen.b.titel = titel(5)
	w.schlange = [eintrag(titel(6))]
	const auto = new Automatik()
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 21
	w.rillen.a.stelle += 21
	assert.equal(auto.schritt(w).at(-1).eintrag.e, 6)
})

test('Start von leerem Pult genau einmal auf der hörbaren Seite', () => {
	const w = welt()
	w.rillen.a = neueRille(null)
	w.kreuz = 1
	w.schlange = [eintrag(titel(1))]
	const auto = new Automatik()
	assert.equal(auto.schritt(w)[0].rille, 'b')
	assert.deepEqual(auto.schritt(w), [])
	w.rillen.b = neueRille(w.schlange[0].t)
	w.jetzt++
	assert.deepEqual(auto.schritt(w), [{ art: 'start', rille: 'b', stelle: 1 }])
	assert.deepEqual(auto.schritt(w), [])
})

test('20 Sekunden inklusive Stille am Rand, nur ein Aufruf alle 3,1 Sekunden', () => {
	const liste = Array.from({ length: 10 }, (_, i) => ({
		...eintrag(titel(i + 1, 16, i % 2 ? 60 : 56.7)),
		ladezeit: i % 5 ? 500 : 8100
	}))
	const p = new Pult(liste, titel(0, 16, 60))
	p.spiele(300, (w) => Math.round(w.jetzt * 10) % 31 === 0)
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 10)
	assert.equal(p.anzahl('stopp'), 10)
	assert.ok(p.anzahl('schleife') > 0)
})

test('Während der Handpause fertig geladen, nach der Pause ohne erneutes Laden', () => {
	const w = welt(63)
	const auto = new Automatik()
	w.schlange = [eintrag(titel(1))]
	assert.equal(auto.schritt(w)[0].art, 'lade')
	w.hand = ++w.jetzt
	w.rillen.b = neueRille(w.schlange[0].t)
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 54
	w.rillen.a.stelle += 55
	assert.deepEqual(auto.schritt(w).map((b) => b.art), ['pitch', 'start', 'blende'])
})

test('Eigener Vorlauf und eigene Blendenlänge beziehen sich auf das Musikende', () => {
	const w = welt(120)
	const auto = new Automatik({ vorladen: 90, ueberblendung: 6 })
	w.schlange = [eintrag(titel(1))]
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 10
	w.rillen.a.stelle += 10
	assert.equal(auto.schritt(w)[0].art, 'lade')
	w.jetzt += 20
	w.rillen.a.stelle += 20
	w.rillen.b = neueRille(w.schlange[0].t)
	assert.deepEqual(auto.schritt(w), [])
	w.jetzt += 84
	w.rillen.a.stelle += 84
	assert.equal(auto.schritt(w).at(-1).dauer, 6)
})

test('Läuft die alte Platte schneller, kommt die neue im selben hörbaren Tempo und Takt', () => {
	const auto = new Automatik(), w = welt(9, titel(1, 188, 124))
	w.rillen.a.pitch = 1.04
	const b = auto.schritt(w), start = b.find((x) => x.art === 'start'), pitch = b.find((x) => x.art === 'pitch')
	assert.ok(start && pitch, JSON.stringify(b))
	assert.ok(Math.abs(124 * pitch.wert - 120 * 1.04) < 1e-9)
	const schlagAlt = ((w.rillen.a.stelle - 1) / 0.5) % 1, schlagNeu = ((start.stelle - 1) / (60 / 124)) % 1
	assert.ok(Math.abs(schlagAlt - schlagNeu) < 1e-6, `${schlagAlt} ${schlagNeu}`)
	const ohne = welt(9, titel(1, 188, 124))
	assert.notEqual(new Automatik().schritt(ohne).find((x) => x.art === 'pitch')?.wert, pitch.wert)
})

test('Nach einem Netzausfall kommt derselbe Titel wieder, ein kaputter nicht', () => {
	for (const frei of [true, false]) {
		const auto = new Automatik(), w = welt(50)
		w.schlange = [eintrag(titel(1))]
		assert.equal(auto.schritt(w).find((x) => x.art === 'lade')?.eintrag.t.id, 1)
		w.netz = false
		if (frei) auto.freigeben(1); else w.rillen.b.fehler = true
		w.jetzt += 1
		assert.ok(!auto.schritt(w).some((x) => x.art === 'lade'))
		w.netz = true; w.jetzt += 1
		assert.equal(auto.schritt(w).some((x) => x.art === 'lade'), frei)
	}
})

// ---- Vorhören und Handgriffe ----
const arten = (b) => b.map((x) => x.art).filter((x) => x !== 'melde')
// B läuft nur im Kopfhörer: CUE an bei zugeschobenem Crossfader, oder Kanal zu bei offenem.
const VORHOEREN = { cue: { kreuz: 0, fader: 1, cue: true }, kanal: { kreuz: 0.5, fader: 0, cue: false }, beides: { kreuz: 0, fader: 0, cue: true } }
function vorhoeren(w, art, stelle = 60) {
	const { kreuz, fader, cue } = VORHOEREN[art]
	w.kreuz = kreuz
	Object.assign(w.rillen.b, { fader, cue, laeuft: true, stelle })
}

test('Vorgehört bleibt im Kopfhörer, solange die andere Platte im Saal spielt', () => {
	for (const art in VORHOEREN) {
		const p = new Pult([eintrag(titel(2))], titel(0, 60)), { w } = p
		w.rillen.b = neueRille(titel(1)); vorhoeren(w, art, 1)
		p.spiele(56)
		assert.deepEqual(p.protokoll, [], art)
	}
})

test('Endet die laute Platte beim Vorhören, folgt ein ganzer Wechsel von vorn und danach der nächste Titel', () => {
	for (const art in VORHOEREN) for (const hand of [false, true]) {
		const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
		w.rillen.b = neueRille(titel(1, 40)); vorhoeren(w, art, 5)
		p.spiele(19.9, () => { if (hand && w.jetzt === 19) w.hand = 19; return true })
		p.spiele(60)
		lueckenlos(p)
		assert.deepEqual(p.protokoll.filter((b) => b.art === 'start').map((b) => [b.rille, w.rillen[b.rille].titel.id]), [['b', 1], ['a', 2]], art)
		assert.ok(p.protokoll.find((b) => b.art === 'start').stelle < 3) // Anfang plus höchstens ein Takt
		assert.equal(p.anzahl('blende'), hand ? 3 : 2) // Der Griff in der Blende hält sie an, das Ende holt sie nach.
	}
})

test('Die laute Platte ist beim Vorhören schon gestoppt am Ende: Es geht trotzdem weiter', () => {
	for (const art in VORHOEREN) {
		const w = welt(2, titel(1)), auto = new Automatik()
		vorhoeren(w, art)
		w.jetzt = 101; w.rillen.b.laeuft = false; auto.schritt({ ...w, an: false }); w.rillen.b.laeuft = true
		Object.assign(w.rillen.a, { laeuft: false, stelle: w.rillen.a.dauer }); w.hand = w.jetzt += 2
		const b = auto.schritt(w)
		assert.deepEqual(arten(b).slice(-2), ['start', 'blende'], art)
		assert.equal(b.at(-1).nach, 1)
	}
})

test('Stoppt der DJ die laute Platte selbst, gehören ihm drei Sekunden, dann folgt ein ganzer Wechsel', () => {
	for (const art in VORHOEREN) for (const schonDran of [false, true]) {
		const p = new Pult([eintrag(titel(2))], titel(0, 120)), { w } = p
		w.rillen.b = neueRille(titel(1)); vorhoeren(w, art)
		if (schonDran) p.auto.abgelegt.b = 1
		p.spiele(23, () => { if (w.jetzt === 20) { w.hand = 20; w.rillen.a.laeuft = false } return true })
		assert.deepEqual(p.protokoll, [], art)
		p.spiele(7)
		const starts = p.protokoll.filter((b) => b.art === 'start')
		assert.deepEqual(starts.map((b) => [b.rille, b.stelle]), [['b', schonDran ? 169 : 1]], art) // schon dran: nur ihr Schluss
		p.still = 0; p.spiele(5); lueckenlos(p)
	}
})

test('Zieht der DJ den Kanal der einzigen laufenden Platte zu, bleibt er zu', () => {
	for (const kreuz of [0, 0.5]) {
		const p = new Pult([eintrag(titel(2))], titel(0, 200)), { w } = p
		w.kreuz = kreuz
		p.spiele(60, () => { if (w.jetzt === 5) { w.hand = 5; w.rillen.a.fader = 0 } return true })
		assert.equal(w.rillen.a.fader, 0)
		assert.equal(p.anzahl('start') + p.anzahl('blende'), 0)
	}
})

test('Eine Schleife am Ende hält die laute Platte, die vorgehörte bleibt draußen', () => {
	const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
	w.rillen.b = neueRille(titel(1)); vorhoeren(w, 'cue', 1)
	w.rillen.a.loop = { von: 17, bis: 21 }
	p.spiele(90)
	lueckenlos(p)
	assert.deepEqual(p.protokoll, [])
})

test('Lädt gerade etwas auf die vorgehörte Platte, hält eine Schleife den Saal bis zum Wechsel', () => {
	const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
	w.rillen.b = neueRille(titel(1)); vorhoeren(w, 'cue', 5)
	p.spiele(35, () => {
		if (w.jetzt === 15) Object.assign(w.rillen.b, { laedt: true, auftrag: eintrag(titel(3)), fertig: 25000 })
		return true
	})
	lueckenlos(p)
	assert.equal(p.anzahl('schleife'), 1)
	assert.equal(p.anzahl('start'), 1)
	assert.equal(w.rillen.b.titel.id, 3)
	assert.ok(w.rillen.b.laeuft && w.kreuz === 1)
})

test('Nur die leise Platte läuft und ist selbst am Ende: eine Blende je Schritt', () => {
	for (const [kreuz, start, nach] of [[0, 'b', 1], [0.3, 'a', 0]]) { // stumm: von vorn, leise im Saal: weiter zur nächsten
		const w = welt(100, titel(1)), auto = new Automatik()
		Object.assign(w.rillen.b, { laeuft: true, stelle: 185 })
		Object.assign(w.rillen.a, neueRille(titel(2)))
		w.jetzt = 110; w.kreuz = kreuz
		const b = auto.schritt(w)
		assert.deepEqual(b.filter((x) => x.art === 'blende').map((x) => x.nach), [nach])
		assert.deepEqual(b.filter((x) => x.art === 'start').map((x) => x.rille), [start])
	}
})

test('Nach der Rettung kommt C, nicht noch einmal A', () => {
	for (const kreuz of [0, 0.3]) {
		const p = new Pult([eintrag(titel(2, 40))], titel(0, 20)), { w } = p
		w.rillen.b = neueRille(titel(1, 40)); w.rillen.b.laeuft = true; w.kreuz = kreuz
		p.spiele(100)
		lueckenlos(p)
		const [c] = p.protokoll.filter((b) => b.art === 'lade')
		assert.equal(c.eintrag.e, 2)
		assert.equal(p.protokoll.filter((b) => b.art === 'start').at(-1).zeit > c.zeit, true)
		assert.equal(w.rillen.a.titel.id, 2)
	}
})

test('Ausgeschaltet greift nichts ein, auch am Ende der lauten Platte', () => {
	for (const art in VORHOEREN) {
		const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
		w.an = false; w.rillen.b = neueRille(titel(1)); vorhoeren(w, art)
		p.spiele(40)
		assert.deepEqual(p.protokoll, [])
	}
})

test('Vier Stunden mit zufälligen Handgriffen: Vorhören, Mischen, Schleifen, Nachladen, Nadelsprünge', (t) => {
	let still = 0, griffe = {}, wechsel = 0
	for (const start of [66, 1995, 20261225, 7]) {
		let z = start, nr = 1000, naechster = 5
		const zufall = () => (z = Math.imul(z, 48271) % 2147483647, z < 0 && (z += 2147483647), z / 2147483647) // Lehmer, fester Startwert
		const p = new Pult(Array.from({ length: 200 }, (_, i) => eintrag(titel(i + 1, 40 + (i * 37) % 80, [120, 118, 60, 170, 85][i % 5]))), titel(0, 60)), { w } = p
		const andere = (n) => n === 'a' ? 'b' : 'a'
		const lauter = () => laut('a', w) >= laut('b', w) ? 'a' : 'b'
		const halt = () => { p.rampe = null }
		const tue = {
			beruehren() {},
			vorhoeren(v, l) { if (!l.titel || l.laedt || laut(v === 'a' ? 'b' : 'a', w) > 0.05) return false; l.cue = true; l.laeuft = true; l.stelle = l.anfang + zufall() * (l.ende - l.anfang) },
			vorhoerenAus(v, l) { if (!l.laeuft || laut(andere(v), w) > 0.05) return false; l.cue = false; l.laeuft = false },
			cueVergessen(v, l) { l.cue = !l.cue },
			kanalZu(v, l) { if (l.laeuft && laut(andere(v), w) > 0.05) return false; l.fader = 0 },
			mischen(v, l) { if (!l.laeuft || l.laedt || l.ende - l.stelle < 10) return false; l.fader = 1; halt(); w.kreuz = v === 'a' ? 0.4 + zufall() * 0.6 : zufall() * 0.6 },
			schleife(v, l, r) { if (r.stelle < r.anfang + 5 || r.stelle > r.ende - 1) return false; r.loop = r.loop ? null : { von: r.stelle - 2, bis: r.stelle + 0.5 } },
			auflegen(v, l) { if (l.laedt || laut(andere(v), w) > 0.05) return false; l.laedt = true; l.fehler = false; l.auftrag = eintrag(titel(++nr, 60)); l.fertig = p.ms + 300 + zufall() * 9000; p.auto.ladung = null },
			nadel(v, l, r) { if (r.loop) return false; r.stelle = r.ende - 0.2 - zufall() * 12 },
		}
		let blenden = 0
		const roh = p.auto.schritt.bind(p.auto)
		p.auto.schritt = (x) => {
			const vorn = lauter(), r = w.rillen[vorn], neben = w.rillen[andere(vorn)], fern = r.laeuft && neben.laeuft && laut(andere(vorn), w) < 0.1 && r.ende - r.stelle > 4 * r.pitch && !p.auto.wechsel && !p.auto.schleife
			const b = roh(x)
			if (fern) assert.ok(!b.some((k) => ['start', 'stopp', 'schleife'].includes(k.art) || (k.art === 'blende' && k.nach !== k.von)), `${start}: Eingriff beim Vorhören, ${w.jetzt} s`)
			const auf = b.filter((k) => k.art === 'blende')
			assert.ok(auf.length <= 1)
			for (const k of auf) if (k.nach !== k.von) { const n = k.nach ? 'b' : 'a'; assert.ok(laut(n, w) >= 0.1 || b.some((s) => s.art === 'start' && s.rille === n), `${start}: Vorgehörtes mitten im Titel aufgezogen, ${w.jetzt} s`) }
			blenden += b.filter((k) => k.art === 'start').length
			return b
		}
		p.spiele(3600, () => {
			if (w.jetzt < naechster) return true
			const v = lauter(), wahl = Object.keys(tue)[Math.floor(zufall() * 9)]
			naechster = w.jetzt + zufall() * zufall() * 40
			if (w.rillen[v].laeuft && tue[wahl](v, w.rillen[andere(v)], w.rillen[v]) !== false) { w.hand = w.jetzt; griffe[wahl] = (griffe[wahl] || 0) + 1 }
			return true
		})
		assert.equal(p.still, 0, `Startwert ${start}: ${p.still} ms Stille`)
		still += p.still; wechsel += blenden
	}
	t.diagnostic(`4 × 1 h, ${still} ms Stille, ${wechsel} Starts, Griffe ${JSON.stringify(griffe)}`)
	assert.equal(Object.keys(griffe).length, 9)
})

test('Der Abend kennt CUE, Kanalfader und Schleife und macht den Kanal vor jeder Blende frei', () => {
	globalThis.document ??= { hidden: true }
	const kennung = (n) => String(n).padStart(32, '0')
	const rille = (n) => ({ titel: { id: kennung(n), titel: `T${n}` }, motor: true, stelle: 60, anfang: 1, ende: 189, dauer: 192, pitch: 1, loop: null, gitter: null,
		start(an) { this.motor = an }, starteAb(s) { this.stelle = s; this.motor = true; this.loop = null } })
	const kanal = () => ({ werte: { fader: 0.85, cue: false, kill: {} } })
	const bau = () => {
		const werk = { ctx: { currentTime: 10, state: 'running' }, kreuz: 0, kanaele: { a: kanal(), b: kanal() }, kreuzen(x) { this.kreuz = x }, ueberblenden(x) { this.kreuz = x } }
		const a = new Abend({ rillen: { a: rille(1), b: rille(2) }, werk, freimachen: (n) => { const w = werk.kanaele[n].werte; if (w.fader < 0.5) w.fader = 0.85 }, melde() {}, schreiben: false })
		a.kisten = [set.neueKiste(kennung(900), 'Eins')]; a.kiste = a.kisten[0]; a.uhr = 0; a.einreihen({ id: kennung(3), titel: 'T3' }); a.schalte(true)
		return { a, werk, takt(s = 1) { werk.ctx.currentTime += s; a.schritt() } }
	}
	for (const [cue, fader, kreuz] of [[true, 0.85, 0], [false, 0, 0.5]]) {
		const { a, werk, takt } = bau(), { a: A, b: B } = a.rillen
		Object.assign(werk.kanaele.b.werte, { cue, fader }); werk.kreuz = kreuz
		A.stelle = 180; takt(); A.loop = { von: 185, bis: 189 }; A.stelle = 189.05; takt()
		assert.deepEqual([A.motor, B.stelle, werk.kreuz, werk.kanaele.b.werte.fader], [true, 60, kreuz, fader], 'nur vorgehört')
		A.loop = null; A.stelle = 189; takt(0.1)
		assert.deepEqual([B.motor, B.stelle, werk.kreuz, werk.kanaele.b.werte.fader], [true, 1, 1, 0.85])
		takt()
		assert.equal(A.motor, false)
		assert.equal(a.vorn, 'b')
	}
	const { a, werk, takt } = bau(); werk.kanaele.b.werte.fader = 0.3; werk.kreuz = 0.5
	takt(); a.rillen.a.stelle = 189; takt(0.1)
	assert.deepEqual([a.rillen.b.stelle, werk.kreuz, werk.kanaele.b.werte.fader], [60, 1, 0.85], 'schon im Saal: an Ort und Stelle aufziehen')
	for (const b of ['tief', 'mitte', 'hoch']) werk.kanaele.a.werte.kill[b] = true
	assert.equal(a.welt().rillen.a.fader, 0)
})

test('Zieht der DJ in den letzten Sekunden selbst auf, fällt ihm die Automatik nicht in den Arm', () => {
	const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
	w.rillen.b = neueRille(titel(1)); vorhoeren(w, 'cue', 30)
	p.spiele(22, () => {
		if (w.jetzt === 16) w.hand = 16
		if (w.jetzt >= 17 && w.jetzt <= 19) w.kreuz = (w.jetzt - 17) / 4
		return true
	})
	lueckenlos(p)
	assert.equal(p.anzahl('start'), 0)
	assert.ok(w.rillen.b.stelle > 50 && w.kreuz === 1 && !w.rillen.a.laeuft)
})

// ---- Grenzfälle ----
test('Zwei stumme Platten: Es zählt weiter die, die zuletzt im Saal lief', () => {
	for (const [vorn, kreuz] of [['a', 0.5], ['b', 0.5], ['a', 0], ['b', 1]]) {
		const neben = vorn === 'a' ? 'b' : 'a', p = new Pult([eintrag(titel(2))], titel(0, 200)), { w } = p
		w.rillen[vorn] = neueRille(titel(0, 200), true); w.rillen[neben] = neueRille(titel(1, 200), true)
		Object.assign(w.rillen[neben], { fader: 0, cue: true, stelle: 150 }); w.kreuz = kreuz
		// Kanal zu (Pause für eine Ansage), dann die Platte anhalten: Nach drei Sekunden geht es mit der vorgehörten von vorn weiter.
		p.spiele(30, () => {
			if (w.jetzt === 5) { w.hand = 5; w.rillen[vorn].fader = 0 }
			if (w.jetzt === 10) { w.hand = 10; w.rillen[vorn].laeuft = false }
			return true
		})
		assert.deepEqual(p.protokoll.filter((b) => b.art === 'start').map((b) => [b.rille, b.stelle, Math.round(b.zeit)]), [[neben, 1, 13]], `${vorn} bei ${kreuz}`)
	}
	// Läuft nur das Vorgehörte aus, ist im Saal nichts zu Ende gegangen.
	const p = new Pult([eintrag(titel(2))], titel(0, 200)), { w } = p
	w.rillen.b = neueRille(titel(1, 200), true); w.kreuz = 0.5
	Object.assign(w.rillen.a, { fader: 0, cue: true, stelle: 185 })
	p.spiele(40, () => { if (w.jetzt === 5) { w.hand = 5; w.rillen.b.fader = 0 } return true })
	assert.equal(p.anzahl('start') + p.anzahl('stopp') + p.anzahl('blende'), 0)
})

test('Eine alte Notschleife zählt nicht mehr, wenn der DJ die Nadel zurücksetzt', () => {
	for (const geloest of [true, false]) for (const kreuz of [0, 0.4]) {
		const p = new Pult([], titel(0, 100)), { w } = p
		w.rillen.a.stelle = 85; p.spiele(10)
		assert.equal(p.anzahl('schleife'), 1)
		p.protokoll = []
		p.spiele(40, () => {
			if (w.jetzt === 12) { w.hand = 12; w.rillen.a.stelle = 5; if (geloest) w.rillen.a.loop = null; w.rillen.b = neueRille(titel(1), true); w.kreuz = kreuz }
			return true
		})
		assert.deepEqual(p.protokoll, [], `${geloest} ${kreuz}`)
	}
})

test('War die vorgehörte Platte schon dran, spielt sie, bis der nächste Titel geladen ist', () => {
	for (const ladezeit of [8100, 30000]) {
		const p = new Pult([{ ...eintrag(titel(2)), ladezeit }], titel(0, 120)), { w } = p
		w.rillen.b = neueRille(titel(1)); vorhoeren(w, 'cue'); p.auto.abgelegt.b = 1
		p.spiele(80, () => { if (w.jetzt === 20) { w.hand = 20; w.rillen.a.laeuft = false } return true })
		assert.ok(p.still <= 3200, `${p.still} ms Stille bei ${ladezeit} ms Ladezeit`)
	}
})

test('Eine alte Platte, die der DJ im Saal wieder mitlaufen lässt, wird nicht abgewürgt', () => {
	const p = new Pult([eintrag(titel(2))], titel(0, 20)), { w } = p
	w.rillen.b = neueRille(titel(1), true); w.kreuz = 0.4; p.auto.abgelegt.b = 1
	p.spiele(30)
	lueckenlos(p)
	assert.ok(!p.protokoll.some((b) => b.art === 'stopp' && b.rille === 'b'))
	assert.equal(p.anzahl('schleife'), 0)
	assert.equal(w.kreuz, 1)
})

test('Ein zugezogener Kanal macht das Vorgehörte im Verlauf nicht zum gespielten Titel', () => {
	const t = (n) => ({ id: String(n).padStart(32, '0'), titel: `T${n}` })
	const rille = (n) => ({ titel: t(n), motor: true, stelle: 60, anfang: 1, ende: 189, dauer: 192, pitch: 1, loop: null, gitter: null })
	const kanal = () => ({ werte: { fader: 0.85, cue: false, kill: {} } })
	const werk = { ctx: { currentTime: 10, state: 'running' }, kreuz: 0.5, kanaele: { a: kanal(), b: kanal() } }
	werk.kanaele.a.werte.fader = 0
	const a = new Abend({ rillen: { a: rille(1), b: rille(2) }, werk, melde() {}, schreiben: false })
	a.kisten = [set.neueKiste(t(900).id, 'Eins')]; a.kiste = a.kisten[0]; a.uhr = 0; a.einreihen(t(1))
	a.schritt(); werk.kanaele.b.werte.fader = 0; a.schritt()
	assert.equal(a.vorn, 'b')
	assert.deepEqual(a.abend.verlauf.map((v) => v.t.titel), ['T2'])
	assert.equal(a.abend.schlange.length, 1)
	a.rillen.b.motor = false; a.schritt()
	assert.equal(a.vorn, 'a')
})

test('Mischt der DJ von Hand und stoppt die alte Platte vor ihrem Ende, kommt danach C und nicht noch einmal A', () => {
	for (const gespielt of [60, 5]) { // kurz angespielt ist noch nicht gelaufen
		const p = new Pult([eintrag(titel(2))], titel(0)), { w } = p
		w.rillen.a.stelle = 100; w.rillen.b = neueRille(titel(1, 60))
		p.spiele(gespielt + 65, () => {
			if (w.jetzt === gespielt) { w.hand = gespielt; w.rillen.b.laeuft = true; w.kreuz = 1; w.rillen.a.laeuft = false }
			return true
		})
		lueckenlos(p)
		assert.equal(w.rillen.a.titel.id, gespielt === 60 ? 2 : 0)
		assert.ok(w.rillen.a.laeuft)
	}
})

test('Macht der DJ den Saal selbst stumm, während die andere Platte läuft, ist nach drei Sekunden wieder Musik da', (t) => {
	let laengste = 0, griffe = 0
	for (const start of [3, 66, 2026]) {
		let z = start, nr = 1000, naechster = 5, vorher = 0, stumm = 0
		const zufall = () => (z = z * 48271 % 2147483647) / 2147483647
		const p = new Pult(Array.from({ length: 200 }, (_, i) => ({ ...eintrag(titel(i + 1, 40 + (i * 37) % 80)), ladezeit: 500 + (i % 4) * 4000 })), titel(0, 60)), { w } = p
		p.spiele(3600, () => {
			const [v, n] = laut('a', w) >= laut('b', w) ? ['a', 'b'] : ['b', 'a'], r = w.rillen[v], l = w.rillen[n]
			stumm = p.still > vorher ? stumm + 0.1 : 0; vorher = p.still
			if (stumm > laengste) laengste = stumm
			assert.ok(stumm < 3.4, `Startwert ${start}: still bei ${w.jetzt} s`)
			if (w.jetzt < naechster || !r.laeuft || l.laedt || !l.titel) return true
			naechster = w.jetzt + 8 + zufall() * 60; w.hand = w.jetzt; griffe++
			if (!l.laeuft && zufall() < 0.5) { l.laeuft = true; l.stelle = l.anfang + zufall() * 30; if (zufall() < 0.5) { w.kreuz = 0.5; l.fader = 0; p.rampe = null } } // vorhören
			else if (l.laeuft) { r.laeuft = false; if (zufall() < 0.5) r.fader = 0 }
			return true
		})
	}
	t.diagnostic(`3 × 1 h, ${griffe} Griffe, längste Stille ${laengste.toFixed(1)} s`)
	assert.ok(laengste > 2.5) // Die drei Sekunden des DJs kommen wirklich vor.
})

test('Derselbe Titel frisch auf derselben Rille zählt als neu', () => {
	const p = new Pult([eintrag(titel(1, 60)), { ...eintrag(titel(0, 60)), e: 99 }], titel(0, 60)), { w } = p
	p.spiele(140)
	lueckenlos(p)
	assert.deepEqual([p.anzahl('start'), p.anzahl('schleife'), w.rillen.a.titel.id, w.rillen.a.laeuft], [2, 0, 0, true])
	// Auch wenn der DJ ihn selbst noch einmal auflegt.
	const q = new Pult([eintrag(titel(2))], titel(0)), v = q.w
	v.rillen.b = neueRille(titel(1, 100))
	q.spiele(170, () => {
		if (v.jetzt === 40) { v.hand = 40; v.rillen.b.laeuft = true; v.kreuz = 1; v.rillen.a.laeuft = false }
		if (v.jetzt === 60) { v.hand = 60; Object.assign(v.rillen.a, { laedt: true, auftrag: eintrag(titel(0)), fertig: 63000 }) }
		return true
	})
	lueckenlos(q)
	assert.deepEqual([q.anzahl('lade'), v.rillen.a.titel.id, v.rillen.a.laeuft], [0, 0, true])
	// Scheitert sein Laden, bleibt die alte Platte liegen und gilt weiter als gelaufen.
	const w2 = welt(100, titel(1)), auto = new Automatik(), a = w2.rillen.a
	const takt = (s) => { w2.jetzt += s; for (const r of Object.values(w2.rillen)) if (r.laeuft) r.stelle += s; return auto.schritt(w2) }
	takt(0); takt(40); w2.hand = w2.jetzt; a.laeuft = false; w2.rillen.b.laeuft = true; w2.kreuz = 1; takt(1)
	a.laedt = true; takt(1); a.laedt = false; takt(1)
	assert.equal(auto.abgelegt.a, 0)
})
