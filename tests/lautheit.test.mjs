import test from 'node:test'
import assert from 'node:assert/strict'
import {messe, ausgleich, Begrenzer} from '../web/kern/lautheit.mjs'

const RATE = 48000
const faktor = db => 10 ** (db / 20)

function nahe(ist, soll, toleranz) {
	assert.ok(Number.isFinite(ist) && Math.abs(ist - soll) <= toleranz, `${ist} statt ${soll} ± ${toleranz}`)
}

function ton(db, hz = 997, rate = RATE, dauer = 1) {
	const x = new Float32Array(Math.round(rate * dauer))
	const a = faktor(db)
	for (let i = 0; i < x.length; i++) x[i] = a * Math.sin(2 * Math.PI * hz * i / rate)
	return x
}

function folge(abschnitte) {
	const x = new Float32Array(abschnitte.reduce((n, [dauer]) => n + dauer, 0) * RATE)
	let pos = 0
	for (const [dauer, db] of abschnitte) {
		const sekunde = ton(db)
		for (let i = 0; i < dauer; i++) {
			x.set(sekunde, pos)
			pos += RATE
		}
	}
	return x
}

test('Fünf Minuten Stereo bei 48 kHz ohne Kopie der Audiodaten', t => {
	const l = new Float32Array(300 * RATE), r = new Float32Array(l.length)
	const links = ton(-23), rechts = ton(-26, 853)
	for (let i = 0; i < l.length; i += RATE) {
		l.set(links, i)
		r.set(rechts, i)
	}
	const vorher = process.memoryUsage()
	const hoch = process.resourceUsage().maxRSS
	const start = performance.now()
	const daten = messe(l, r, RATE)
	const ms = performance.now() - start
	const nachher = process.memoryUsage()
	const zuwachs = (process.resourceUsage().maxRSS - hoch) * 1024
	const puffer = nachher.arrayBuffers - vorher.arrayBuffers
	t.diagnostic(`${ms.toFixed(1)} ms, zusätzliche Puffer ${puffer} Byte, RSS-Höchstwert gestiegen um ${zuwachs} Byte`)
	assert.equal(daten.ende, 300)
	nahe(daten.spitze, -23, 0.01)
	assert.ok(puffer <= 20000000 && zuwachs <= 20000000)
	assert.ok(ms <= 2000, `Messung dauerte ${ms.toFixed(1)} ms`)
})

// EBU Tech 3341, selbst erzeugte Stereo-Sinustöne mit 997 Hz.
// Gegenprobe je Fall: ein Kanal weniger kostet rund 3 LU.
for (const [fall, soll, abschnitte] of [
	[1, -23, [[20, -23]]],
	[2, -33, [[20, -33]]],
	[3, -23, [[10, -36], [60, -23], [10, -36]]],
	[4, -23, [[10, -75], [10, -36], [60, -23], [10, -36], [10, -75]]],
	[5, -23, [[20, -26], [20, -20], [20, -26]]]
]) {
	test(`EBU 3341, Fall ${fall}`, t => {
		const x = folge(abschnitte)
		const {lufs} = messe(x, x, RATE)
		t.diagnostic(`${lufs.toFixed(3)} LUFS`)
		nahe(lufs, soll, 0.1)
		nahe(messe(x, null, RATE).lufs, soll - 10 * Math.log10(2), 0.1)
	})
}

test('Beide Stufen des K-Filters und andere Abtastraten', () => {
	for (const rate of [16000, 44100, RATE, 96000]) {
		const x = ton(-23, 997, rate)
		const kopie = x.slice()
		nahe(messe(x, x, rate).lufs, -23, 0.1)
		assert.deepEqual(x, kopie)
	}
	for (const [hz, soll] of [[40, -29.27], [4000, -19.72]]) {
		const x = ton(-23, hz)
		nahe(messe(x, x, RATE).lufs, soll, 0.05)
	}
})

test('Stille, zu kurzer Block und absolutes Gatter bei −70 LUFS', () => {
	for (const n of [0, 1, RATE]) {
		const x = new Float32Array(n)
		assert.deepEqual(messe(x, x, RATE), {lufs: null, spitze: null, anfang: 0, ende: 0, ausklang: 0})
	}
	const x = ton(-69.9)
	const kurz = x.subarray(0, RATE * 0.4 - 1)
	assert.equal(messe(kurz, kurz, RATE).lufs, null)
	const ganz = x.subarray(0, RATE * 0.4)
	nahe(messe(ganz, ganz, RATE).lufs, -69.9, 0.02)
	const leise = ton(-70.1)
	assert.equal(messe(leise, leise, RATE).lufs, null)
})

test('Das absolute Gatter greift vor dem relativen', () => {
	// Ohne das erste Gatter drückt der lange Vorlauf die Schwelle unter −36.
	const x = folge([[45, -80], [5, -36], [10, -23]])
	nahe(messe(x, x, RATE).lufs, -23, 0.2)
	const y = folge([[45, -65], [5, -36], [10, -23]])
	assert.ok(messe(y, y, RATE).lufs < -24.4)
})

test('400 ms mit 100 ms Schritt, der unvollständige Rest zählt nicht', () => {
	// Die vier Blöcke enthalten 1, 2, 2 und 2 laute Viertel.
	const x = new Float32Array(RATE * 0.75)
	x.set(ton(-20, 1000, RATE, 0.2), RATE * 0.3)
	x.set(ton(0, 1000, RATE, 0.05), RATE * 0.7)
	const {lufs, spitze} = messe(x, x, RATE)
	nahe(lufs, -20 + 10 * Math.log10(7 / 16), 0.05)
	nahe(spitze, 0, 0.05)
})

test('Vierfache Abtastung erfasst Viertel-, Halb- und Dreiviertelspitzen rechts', () => {
	for (const phase of [0.25, 0.5, 0.75]) {
		const x = new Float32Array(RATE)
		let roh = 0
		for (let i = 0; i < x.length; i++) {
			x[i] = Math.cos((i - phase) * Math.PI / 2) * Math.min(1, i / 100, (x.length - i) / 100)
			roh = Math.max(roh, Math.abs(x[i]))
		}
		assert.ok(20 * Math.log10(roh) < -0.6)
		nahe(messe(ton(-12), x, RATE).spitze, 0, 0.06)
	}
	for (const i of [0, 12, 24]) {
		const x = new Float32Array(25)
		x[i] = -0.5
		nahe(messe(x, null, RATE).spitze, -6.0206, 0.001)
	}
})

test('Knistern, einzelne Knackser und eine Pause im Titel', () => {
	const x = new Float32Array(18 * RATE)
	for (let i = 0; i < x.length; i += 157) x[i] = 0.003
	x[RATE] = -0.9
	x[16 * RATE] = 0.8
	assert.equal(messe(x, null, RATE).ende, 0)
	x.set(ton(-18, 220), RATE * 3.25)
	x.set(ton(-24, 220), RATE * 11.5)
	const {anfang, ende, ausklang} = messe(new Float32Array(x.length), x, RATE)
	nahe(anfang, 3.25, 0.01)
	nahe(ende, 12.5, 0.01)
	assert.equal(ausklang, ende)
})

test('Lange lineare und exponentielle Blenden, kurzer Schluss und Pegelsprung', () => {
	const x = ton(-12, 440, RATE, 12)
	for (const art of ['linear', 'exponentiell', 'kurz', 'Sprung']) {
		const y = x.slice()
		for (let i = 4 * RATE; i < y.length; i++) {
			const t = (i / RATE - 4) / 8
			if (art === 'linear') y[i] *= 1 - t
			if (art === 'exponentiell') y[i] *= 10 ** (-2 * t)
			if (art === 'kurz') y[i] *= Math.min(1, (1 - t) * 16)
			if (art === 'Sprung') y[i] *= 0.05
		}
		const mitStille = new Float32Array(17 * RATE)
		mitStille.set(y)
		const {ende, ausklang} = messe(mitStille, null, RATE)
		nahe(ende, 12, 0.1)
		if (art === 'kurz' || art === 'Sprung') assert.equal(ausklang, ende)
		else nahe(ausklang, 4, 0.25)
	}
})

test('Ausgleich trifft das Ziel oder die engere Grenze', () => {
	nahe(ausgleich({lufs: -20, spitze: -12}), faktor(6), 1e-10)
	nahe(ausgleich({lufs: -12, spitze: -2}, -18), faktor(-6), 1e-10)
	nahe(ausgleich({lufs: -25, spitze: 2}), faktor(-3), 1e-10)
	assert.equal(ausgleich({lufs: -40, spitze: -20}), 4)
	for (const daten of [undefined, null, {}, {lufs: -10}, {lufs: null, spitze: 1}, {lufs: -20, spitze: NaN}]) {
		assert.equal(ausgleich(daten), 1)
	}
})

function verarbeite(b, l, r, schritt = 128) {
	for (let i = 0; i < l.length; i += schritt) b.verarbeite(l.subarray(i, i + schritt), r.subarray(i, i + schritt))
}

test('Unter der Decke bitgleich, auch über Blockgrenzen und beim Leeren', () => {
	for (const [rate, vorschau] of [[RATE, 0.004], [44100, 0.003], [RATE, 0.001]]) {
		const b = new Begrenzer(rate, {vorschau})
		const d = Math.round(vorschau * rate)
		assert.equal(b.verzoegerung, d)
		const links = ton(-8, 997, rate)
		const rechts = ton(-12, 340, rate)
		links[128] = -0
		const l = new Float32Array(rate + d), r = new Float32Array(rate + d)
		l.set(links)
		r.set(rechts)
		verarbeite(b, l, r)
		assert.deepEqual(l.subarray(0, d), new Float32Array(d))
		assert.deepEqual(l.subarray(d), links)
		assert.deepEqual(r.subarray(d), rechts)
		if (d) assert.notEqual(l[1], links[1])
	}
})

test('Vorausschau über 128er-Blöcke: beide Kanäle folgen derselben weichen Rampe', () => {
	const b = new Begrenzer(RATE)
	const d = b.verzoegerung
	const l = new Float32Array(RATE).fill(0.25)
	const r = new Float32Array(RATE).fill(0.125)
	const pos = 1024
	l[pos] = -2
	const spitze = messe(l, r, RATE).spitze
	assert.ok(spitze > 6)
	verarbeite(b, l, r)
	const danach = messe(l, r, RATE).spitze
	assert.ok(danach <= -1 && danach > -1.05)
	assert.equal(r[pos - 1], 0.125)
	assert.ok(r[pos] < r[pos - 1])
	assert.ok(r[pos + d / 2] < 0.11 && r[pos + d / 2] > 0.06)
	nahe(l[pos + d] / r[pos + d], -16, 1e-6)
	for (let i = d + 1; i < l.length; i++) {
		if (i !== pos + d) assert.equal(l[i], 2 * r[i])
		assert.ok(Math.abs(r[i] - r[i - 1]) < 0.0005)
	}
	nahe(r.at(-1), 0.125, 1e-6)
})

test('Auch reine Zwischenspitzen lösen aus, unabhängig vom Blockformat', () => {
	const l = new Float32Array(RATE)
	const r = new Float32Array(RATE)
	for (let i = 0; i < RATE / 2; i++) r[i] = (i % 4 < 2 ? 0.68 : -0.68) * Math.min(1, i / 100, (RATE / 2 - i) / 100)
	assert.ok(0.68 < faktor(-2))
	assert.ok(messe(l, r, RATE).spitze > -0.5)
	const kopie = r.slice()
	const b = new Begrenzer(RATE, {decke: -2})
	verarbeite(b, l, r)
	verarbeite(new Begrenzer(RATE, {decke: -2}), l, kopie, 333)
	assert.deepEqual(r, kopie)
	const spitze = messe(l, r, RATE).spitze
	assert.ok(spitze <= -2 && spitze > -2.05)
})

test('Schnelle Spitzenwechsel an beiden Seiten der Blockgrenze', () => {
	const l = ton(3, 389)
	const r = ton(-9, 997)
	for (let i = 128; i < RATE; i += 512) {
		l[i - 1] = -4
		r[i] = 3
		r[i + 1] = 3
	}
	l[0] = 5
	l.fill(0, RATE - 512)
	r.fill(0, RATE - 512)
	assert.ok(messe(l, r, RATE).spitze > 10)
	verarbeite(new Begrenzer(RATE), l, r)
	assert.ok(messe(l, r, RATE).spitze <= -1)
	for (let i = 0; i < RATE; i++) assert.ok(Math.max(Math.abs(l[i]), Math.abs(r[i])) <= faktor(-1))
})

test('Ungültige Parameter werden abgewiesen', () => {
	assert.throws(() => messe(ton(-23), new Float32Array(2), RATE), RangeError)
	assert.throws(() => messe(ton(-23), null, 0), RangeError)
	assert.throws(() => new Begrenzer(RATE, {vorschau: -1}), RangeError)
	assert.throws(() => new Begrenzer(NaN), RangeError)
})

test('Ein rhythmischer Pegelwechsel verdeckt die lineare Blende nicht', () => {
	const rate = 16000
	const x = ton(-12, 440, rate, 14)
	for (let i = 0; i < x.length; i++) x[i] *= 1 - 0.6 * ((i * 2.15 / rate) % 1)
	assert.equal(messe(x, null, rate).ausklang, 14)
	for (let i = 6 * rate; i < x.length; i++) x[i] *= (14 - i / rate) / 8
	nahe(messe(x, null, rate).ausklang, 6, 0.3)
})

test('Auch sehr kurze Vorschau behält das Fenster für Zwischenspitzen', () => {
	const b = new Begrenzer(8000, {vorschau: 0.001})
	assert.equal(b.verzoegerung, 32)
	const l = new Float32Array(512), r = new Float32Array(512)
	l[127] = l[128] = 0.85
	assert.ok(messe(l, r, 8000).spitze > -1)
	verarbeite(b, l, r)
	assert.ok(messe(l, r, 8000).spitze <= -1)
})

test('Stereo mit wechselndem Pegel und einer Blende nach einer leisen Passage', () => {
	const l = new Float32Array(15 * RATE), r = new Float32Array(l.length)
	for (let i = 0; i < l.length; i++) {
		const t = i / RATE, w = 2 * Math.PI * t
		const a = t < 10 ? (t < 1 ? 0 : t < 4 ? 0.1 : t < 7 ? 0.5 : 0.03) : Math.max(0, (14 - t) / 4)
		l[i] = a * (0.6 * Math.sin(w * 62) + 0.1 * Math.sin(w * 440))
		r[i] = a * (0.4 * Math.sin(w * 7300) + 0.3 * Math.sin(w * 990))
	}
	const {lufs, spitze, anfang, ende, ausklang} = messe(l, r, RATE)
	// Unabhängig gemessene Referenz auf eine Nachkommastelle.
	nahe(lufs, -10.4, 0.1)
	nahe(spitze, -3.1, 0.1)
	nahe(anfang, 1, 0.01)
	nahe(ende, 14, 0.1)
	nahe(ausklang, 10, 0.4)
	assert.ok(messe(l, null, RATE).lufs < -13)
})

test('Kurze Vorschau bei 8 kHz begrenzt auch dichte Folgen ungleicher Spitzen', () => {
	let saat = 23
	function wert() {
		saat = (Math.imul(saat, 1664525) + 1013904223) >>> 0
		return saat / 2147483648 - 1
	}
	for (let k = 0; k < 8; k++) {
		const l = new Float32Array(16000), r = new Float32Array(16000)
		for (let i = 0; i < 15600; i++) {
			l[i] = wert() * (i % 2131 < 10 ? 5 : 0.85)
			r[i] = wert() * (i % 715 < 30 ? 3 : 0.86)
		}
		assert.ok(messe(l, r, 8000).spitze > 10)
		verarbeite(new Begrenzer(8000, {vorschau: 0.001}), l, r)
		assert.ok(messe(l, r, 8000).spitze <= -1)
	}
})
