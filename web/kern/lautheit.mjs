function pruefeRate(rate) {
	if (!Number.isInteger(rate) || rate < 8000 || rate > 384000) throw new RangeError('Ungültige Abtastrate')
}

// Vier Phasen: Original, Viertel, Mitte und das gespiegelte Viertel.
// Fenster begrenzt die sinc-Interpolation auf sechs Werte je Seite.
const HALB = 6
const BREITE = 2 * HALB

function kern(phase) {
	const h = new Float64Array(BREITE)
	let summe = 0
	for (let i = 0; i < BREITE; i++) {
		const x = Math.PI * (i - HALB + 1 - phase)
		h[i] = Math.sin(x) / x * (0.5 + 0.5 * Math.cos(x / HALB))
		summe += h[i]
	}
	for (let i = 0; i < BREITE; i++) h[i] /= summe
	return h
}

const [v0, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11] = kern(0.25)
const [m0, m1, m2, m3, m4, m5] = kern(0.5)

// Die feste Länge erspart im heißesten Teil der Analyse die innere Schleife.
function gipfel(x, von, bis, ziel) {
	let max = 0
	for (let i = von; i < bis; i++) {
		const l0 = x[i], r0 = x[i + 11]
		const l1 = x[i + 1], r1 = x[i + 10]
		const l2 = x[i + 2], r2 = x[i + 9]
		const l3 = x[i + 3], r3 = x[i + 8]
		const l4 = x[i + 4], r4 = x[i + 7]
		const l5 = x[i + 5], r5 = x[i + 6]
		const a = v0 * l0 + v11 * r0 + v1 * l1 + v10 * r1
			+ v2 * l2 + v9 * r2 + v3 * l3 + v8 * r3
			+ v4 * l4 + v7 * r4 + v5 * l5 + v6 * r5
		const b = m0 * (l0 + r0) + m1 * (l1 + r1)
			+ m2 * (l2 + r2) + m3 * (l3 + r3)
			+ m4 * (l4 + r4) + m5 * (l5 + r5)
		const c = v0 * r0 + v11 * l0 + v1 * r1 + v10 * l1
			+ v2 * r2 + v9 * l2 + v3 * r3 + v8 * l3
			+ v4 * r4 + v7 * l4 + v5 * r5 + v6 * l5
		max = Math.max(max, Math.abs(l5), Math.abs(a), Math.abs(b), Math.abs(c))
	}
	// Im Audiostrom keine Rückgabe als einzeln verpackte Gleitkommazahl.
	if (ziel) ziel[0] = max
	else return max
}

// K-Bewertung nach BS.1770-4, beide Filter für die Abtastrate umgerechnet.
function bewertung(rate) {
	const k = Math.tan(Math.PI * 1681.974450955533 / rate)
	const q = k / 0.7071752369554196
	const v = 10 ** (3.999843853973347 / 20)
	const m = v ** 0.4996667741545416
	const d = 1 + q + k * k
	const p = Math.tan(Math.PI * 38.13547087602444 / rate)
	const r = p / 0.5003270373238773
	const e = 1 + r + p * p
	return {
		b0: (v + m * q + k * k) / d, b1: 2 * (k * k - v) / d, b2: (v - m * q + k * k) / d,
		a1: 2 * (k * k - 1) / d, a2: (1 - q + k * k) / d,
		// Der Hochpass hat bei jeder Rate den Zähler [1, -2, 1].
		h1: 2 * (p * p - 1) / e, h2: (1 - r + p * p) / e
	}
}

function kanal(x, rate, filter, pegel, energie) {
	const {b0, b1, b2, a1, a2, h1, h2} = filter
	let s1 = 0, s2 = 0, t1 = 0, t2 = 0, i = 0, spitze = 0
	for (let j = 0; j < pegel.length; j++) {
		const bis = Math.min(x.length, Math.round((j + 1) * rate / 100))
		const n = bis - i
		let roh = 0, gewichtet = 0
		for (; i < bis; i++) {
			const u = x[i]
			const y = b0 * u + s1
			s1 = b1 * u - a1 * y + s2
			s2 = b2 * u - a2 * y
			const z = y + t1
			t1 = t2 - 2 * y - h1 * z
			t2 = y - h2 * z
			roh += u * u
			gewichtet += z * z
		}
		pegel[j] += roh / n
		energie[Math.floor(j / 10)] += gewichtet
		// Keine subnormalen Restwerte bei langer Stille.
		if (roh === 0 && Math.max(Math.abs(s1), Math.abs(s2), Math.abs(t1), Math.abs(t2)) < 1e-30) {
			s1 = s2 = t1 = t2 = 0
		}
	}
	spitze = gipfel(x, 0, x.length - BREITE + 1)
	// Am Rand mit Stille ergänzen, ohne den Titel zu kopieren.
	const rand = new Float32Array(2 * BREITE)
	rand.set(x.subarray(0, BREITE), BREITE)
	spitze = Math.max(spitze, gipfel(rand, 1, BREITE))
	rand.fill(0)
	rand.set(x.subarray(-BREITE), BREITE - Math.min(BREITE, x.length))
	spitze = Math.max(spitze, gipfel(rand, 1, BREITE))
	return spitze
}

function integriert(energie, laenge, rate) {
	// Vier 100-ms-Abschnitte je Block, nur vollständige Blöcke werten.
	const grenze = 10 ** ((-70 + 0.691) / 10)
	let summe = 0, n = 0
	for (let i = 0; i + 3 < energie.length; i++) {
		const bis = Math.round((i + 4) * rate / 10)
		if (bis > laenge) break
		const mittel = (energie[i] + energie[i + 1] + energie[i + 2] + energie[i + 3]) / (bis - Math.round(i * rate / 10))
		if (mittel > grenze) {
			energie[n++] = mittel
			summe += mittel
		}
	}
	if (!n) return null
	const relativ = summe / n / 10
	summe = 0
	let anzahl = 0
	for (let i = 0; i < n; i++) {
		if (energie[i] > relativ) {
			summe += energie[i]
			anzahl++
		}
	}
	return -0.691 + 10 * Math.log10(summe / anzahl)
}

// Vom Ende in 200-ms-Schritten zurück bis zum letzten gleichmäßigen Pegel.
// Lineare Blenden fallen in der Amplitude, exponentielle in dB gleichmäßig.
function blende(pegel, von, bis, ende) {
	const n = Math.min(300, Math.floor((bis - von) / 20))
	if (n < 10) return ende
	const werte = new Float64Array(n)
	for (let i = 0; i < n; i++) {
		let summe = 0
		for (let j = 1; j <= 20; j++) summe += pegel[bis - i * 20 - j]
		werte[i] = Math.sqrt(summe / 20)
	}
	let bestes = 0, dauer = 0
	for (const logarithmisch of [false, true]) {
		if (logarithmisch) {
			for (let i = 0; i < n; i++) werte[i] = Math.log(Math.max(1e-8, werte[i]))
		}
		let summe = 0, quadrate = 0, produkt = 0
		for (let i = 3; i <= n; i++) {
			// Drei Fenster mitteln, damit der Rhythmus die Gerade nicht verzerrt.
			const y = (werte[i - 1] + 2 * werte[i - 2] + werte[i - 3]) / 4
			const k = i - 2
			summe += y
			quadrate += y * y
			produkt += (k - 1) * y
			if (i < 6) continue
			const streuung = quadrate - summe * summe / k
			const kovarianz = produkt - (k - 1) / 2 * summe
			if (kovarianz <= 0 || streuung <= 0) continue
			const steigung = 12 * kovarianz / (k * (k * k - 1))
			const abfall = steigung * i
			const start = summe / k + abfall / 2
			// Mindestens 10 dB. Ein abrupter Sprung passt nicht zur Geraden.
			if (abfall < (logarithmisch ? Math.LN10 / 2 : 0.684 * start)) continue
			let vorher = 0
			const fenster = Math.min(5, n - i)
			for (let j = 0; j < fenster; j++) vorher += werte[i + j]
			const abstand = fenster ? (vorher / fenster - start) / abfall : 0
			// Nach einer leisen Passage fehlt ein vergleichbarer Bezugspegel.
			const guete = steigung * kovarianz / streuung - (abstand < -0.25 ? 0 : abstand ** 2)
			if (guete > bestes) {
				bestes = guete
				dauer = i
			}
		}
	}
	return dauer >= 10 && bestes > 0.88 ? (bis - dauer * 20) / 100 : ende
}

function grenzen(pegel, laenge) {
	// Drei von fünf Fenstern müssen tragen. Einzelne Knackser zählen auch
	// beim Bestimmen der Bezugsschwelle nicht.
	let bezug = 0
	for (let i = 2; i < pegel.length; i++) {
		bezug = Math.max(bezug, Math.min(pegel[i], pegel[i - 1], pegel[i - 2]))
	}
	const schwelle = Math.max(10 ** (-65 / 10), bezug * 1e-4)
	let von = -1, bis = 0, vorletzter = -10, letzter = -10
	for (let i = 0; i < pegel.length; i++) {
		if (pegel[i] < schwelle) continue
		if (i - vorletzter < 5) {
			if (von < 0) von = vorletzter
			bis = i + 1
		}
		vorletzter = letzter
		letzter = i
	}
	if (von < 0) return {anfang: 0, ende: 0, ausklang: 0}
	const ende = Math.min(bis / 100, laenge)
	return {anfang: von / 100, ende, ausklang: blende(pegel, von, bis, ende)}
}

export function messe(links, rechts, rate) {
	pruefeRate(rate)
	if (rechts && rechts.length !== links.length) throw new RangeError('Ungleiche Kanallängen')
	const n = links.length
	const pegel = new Float64Array(Math.max(0, Math.floor((n - 0.5) * 100 / rate) + 1))
	const energie = new Float64Array(Math.ceil(pegel.length / 10))
	const filter = bewertung(rate)
	let max = kanal(links, rate, filter, pegel, energie)
	if (rechts) max = Math.max(max, kanal(rechts, rate, filter, pegel, energie))
	return {
		lufs: integriert(energie, n, rate),
		spitze: max > 0 ? 20 * Math.log10(max) : null,
		...grenzen(pegel, n / rate)
	}
}

export function ausgleich(messung, ziel = -14) {
	const {lufs, spitze} = messung ?? {}
	if (!Number.isFinite(lufs) || !Number.isFinite(spitze) || !Number.isFinite(ziel)) return 1
	return Math.min(4, 10 ** (Math.min(ziel - lufs, -1 - spitze) / 20))
}

export class Begrenzer {
	constructor(rate, {decke = -1, vorschau = 0.004} = {}) {
		pruefeRate(rate)
		if (!Number.isFinite(decke) || !Number.isFinite(vorschau) || vorschau < 0 || vorschau > 1) {
			throw new RangeError('Ungültige Begrenzung')
		}
		this.grenze = 10 ** (decke / 20)
		// Mindestens 32 Werte für Filter und eine weiche Absenkung.
		this.verzug = Math.max(32, Math.round(vorschau * rate))
		this.links = new Float32Array(this.verzug + BREITE)
		this.rechts = new Float32Array(this.verzug + BREITE)
		this.pos = 0
		this.spitze = new Float64Array(1)

		// Die ganze Filterbreite muss noch im Vorlauf liegen.
		this.rampe = new Float64Array(this.verzug + 2 - BREITE)
		// Kleine Reserve für die Änderung des Faktors zwischen den Abtastwerten.
		this.ziel = this.grenze / (1 + 0.5 / this.rampe.length)
		this.kopf = 0
		this.summe = 0
		this.block = 0
		this.aktuell = this.zuvor = this.absenkung = 0
		this.ruecklauf = Math.exp(-1 / (0.06 * rate))
	}

	get verzoegerung() { return this.verzug }

	verarbeite(L, R) {
		const l = this.links, r = this.rechts, n = this.verzug + 1
		const rampe = this.rampe
		for (let i = 0; i < L.length; i++) {
			const pos = this.pos
			l[pos] = L[i]
			r[pos] = R[i]
			let spitze = Math.max(Math.abs(l[pos]), Math.abs(r[pos]))
			const aus = pos + 1 === n ? 0 : pos + 1
			// Gespiegelter Ringanfang für zusammenhängende Filterfenster.
			if (pos < BREITE - 1) {
				l[pos + n] = l[pos]
				r[pos + n] = r[pos]
			}
			const j = pos + 1 < BREITE ? pos + 1 + n - BREITE : pos + 1 - BREITE
			gipfel(l, j, j + 1, this.spitze)
			spitze = Math.max(spitze, this.spitze[0])
			gipfel(r, j, j + 1, this.spitze)
			spitze = Math.max(spitze, this.spitze[0])
			// Zwei überlappende Haltezeiten schützen auch Spitzen an Blockgrenzen.
			if (spitze > this.grenze) {
				this.aktuell = Math.max(this.aktuell, 1 - this.ziel / spitze)
			}
			this.absenkung = Math.max(this.aktuell, this.zuvor, this.absenkung * this.ruecklauf)
			if (this.absenkung < 1e-10) this.absenkung = 0
			if (++this.block === n + BREITE - 1) {
				this.zuvor = this.aktuell
				this.aktuell = this.block = 0
			}
			// Gleitender Mittelwert: vor der Spitze weich absenken, danach langsam öffnen.
			this.summe += this.absenkung - rampe[this.kopf]
			rampe[this.kopf] = this.absenkung
			if (++this.kopf === rampe.length) this.kopf = 0
			const faktor = Math.max(0, 1 - this.summe / rampe.length)
			L[i] = l[aus] * faktor
			R[i] = r[aus] * faktor
			this.pos = aus
		}
	}
}
