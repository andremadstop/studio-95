// Eine Schallplatte: liest den Klang an einer beweglichen Stelle. Reine Rechnung, läuft im AudioWorklet und im Test.
// Motor an: Die Drehzahl läuft auf den Pitch hoch. Hand auf der Platte: Die Nadel folgt dem Finger ohne Nachlauf.
const FEDER = 95 // je Sekunde; so schnell zieht die Hand die Platte an die Fingerstelle
const BLENDE = 0.004 // Sekunden Überblendung bei Sprüngen, sonst knackt es

export class Platte {
	constructor(rate) {
		this.rate = rate
		this.pitch = 1
		this.anlauf = 0.35 // Sekunden bis zur vollen Drehzahl
		this.auslauf = 0.6
		this.leer()
	}

	leer() {
		this.l = this.r = null
		this.laenge = 0
		this.stelle = 0
		this.tempo = 0
		this.motor = false
		this.hand = false
		this.loop = null
		this.blende = 0
		this.alt = 0
	}

	lade(links, rechts) {
		this.leer()
		this.l = links
		this.r = rechts || links
		this.laenge = links.length
	}

	greifen() { this.hand = true; this.griff = this.ziel = this.stelle; this.handtempo = 0; this.ruhe = 0 }
	// weg: ganzer Weg seit dem Zugreifen in Klang-Samples (so summiert sich kein Fehler), tempo: Handgeschwindigkeit (1 = normale Drehzahl)
	bewegen(weg, tempo) { this.ziel = this.griff + weg; this.handtempo = tempo; this.ruhe = 0 }
	loslassen() { this.hand = false }

	springe(stelle) {
		this.alt = this.stelle
		this.blende = Math.round(BLENDE * this.rate)
		this.stelle = stelle
		if (this.hand) { this.griff += stelle - this.ziel; this.ziel = stelle }
	}

	lies(k, p) {
		const n = Math.floor(p)
		if (n < 1 || n > this.laenge - 3) return 0
		const x = p - n
		const a = k[n - 1], b = k[n], c = k[n + 1], d = k[n + 2]
		const c1 = 0.5 * (c - a), c2 = a - 2.5 * b + 2 * c - 0.5 * d, c3 = 0.5 * (d - a) + 1.5 * (b - c)
		return ((c3 * x + c2) * x + c1) * x + b
	}

	fuelle(L, R, von = 0, bis = L.length) {
		if (!this.l) { L.fill(0, von, bis); R.fill(0, von, bis); return }
		const dt = 1 / this.rate
		const blendeGanz = Math.round(BLENDE * this.rate)
		for (let i = von; i < bis; i++) {
			if (this.hand) {
				// Kritisch gedämpfte Feder um ein Ziel, das mit der Handgeschwindigkeit weiterläuft.
				// Zwischen zwei Meldungen läuft das Ziel höchstens 25 ms weiter, danach steht der Finger.
				if (++this.ruhe > 0.025 * this.rate) this.handtempo = 0
				this.ziel += this.handtempo
				const weg = (this.ziel - this.stelle) / this.rate
				this.tempo += (FEDER * FEDER * weg + 2 * FEDER * (this.handtempo - this.tempo)) * dt
				this.tempo = Math.max(-16, Math.min(16, this.tempo))
			} else {
				const soll = this.motor ? this.pitch : 0
				const schritt = dt / (soll ? this.anlauf : this.auslauf)
				const rest = soll - this.tempo
				// Gleichmäßig beschleunigen und dann genau einrasten: Zwei Platten laufen nur mit exakter Drehzahl zusammen.
				this.tempo = Math.abs(rest) <= schritt ? soll : this.tempo + Math.sign(rest) * schritt * (Math.abs(this.tempo) > 1.6 ? 4 : 1)
			}
			this.stelle += this.tempo
			const s = this.loop
			if (s && !this.hand && this.tempo > 0 && this.stelle >= s.bis && this.stelle - this.tempo < s.bis) this.springe(s.von + (this.stelle - s.bis))
			if (this.stelle < -this.rate) this.stelle = -this.rate
			if (this.stelle > this.laenge + this.rate) { this.stelle = this.laenge + this.rate; if (!this.hand) this.motor = false }
			let a = this.lies(this.l, this.stelle), b = this.lies(this.r, this.stelle)
			if (this.blende > 0) {
				const w = this.blende-- / blendeGanz
				a = a * (1 - w) + this.lies(this.l, this.alt) * w
				b = b * (1 - w) + this.lies(this.r, this.alt) * w
				this.alt += this.tempo
			}
			// Der Tonabnehmer misst Geschwindigkeit: Eine fast stehende Platte ist leise.
			const g = Math.min(1, Math.abs(this.tempo) * 5) / 32768
			L[i] = a * g
			R[i] = b * g
		}
	}
}

export function alsInt16(f) {
	const aus = new Int16Array(f.length)
	for (let i = 0; i < f.length; i++) aus[i] = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767)))
	return aus
}
