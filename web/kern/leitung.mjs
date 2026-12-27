// Die Leitung zwischen dem einen Tab mit Ton und seinen Bedienfenstern. Rein: Kanal, Uhr und Schloss kommen von außen.
//
//   hallo    Fenster → alle     bitte Puls und Stand schicken
//   puls     Ton → alle         Lebenszeichen, was gerade läuft, Nummer des letzten Stands
//   stand    Ton → alle         ganzer Schnappschuss der Listen mit Nummer, nur nach Änderungen
//   befehl   Fenster → Ton      Kennung (von, nr) und Frist (bis)
//   antwort  Ton → ein Fenster  genau eine je Befehl, bei Wiederholung dieselbe
//   ende     Ton → alle         der Tab schließt
//   bedient  alle → alle        hier hat gerade ein Mensch etwas getan
// Zweiter Kanal für den Beamer. Dort geht nur hin, was Gäste sehen dürfen:
//   anzeige  Ton → Beamer       Titel und Künstler von jetzt und danach, Restzeit
//   bedient, ende               wie oben
export const PULS = 1000, STILL = 3500, FRIST = 4000
const V = 1, BEDIENT = 30000
const RUHE = 250, RUHE_LANG = 1000 // Pause zwischen zwei Schnappschüssen: am Anfang kurz, bei anhaltenden Änderungen länger

// Eine Ablehnung mit einem Text, den man zeigen darf.
export class Absage extends Error {}

const kennung = (x) => typeof x === 'string' && x.length > 0 && x.length <= 64
const zahl = (x) => Number.isSafeInteger(x) && x >= 0

class Seite extends EventTarget {
	constructor({ kanal, anzeige = null, uhr = Date.now, bedient = () => {} }) {
		super()
		Object.assign(this, { kanal, anzeigeKanal: anzeige, uhr, bedient, zu: false, zuletztBedient: -Infinity })
		kanal.onmessage = ({ data: m }) => { if (!this.zu && m?.v === V) { if (m.art === 'bedient') this.bedient(); else this.empfange(m) } }
	}
	schicke(m) { if (!this.zu) this.kanal.postMessage({ v: V, ...m }) }
	zeigeAn(m) { if (!this.zu) this.anzeigeKanal?.postMessage({ v: V, ...m }) }
	// Alle Tabs erfahren, dass jemand da ist. Wer das braucht, gibt `bedient` mit.
	bediene() { const t = this.uhr(); if (Math.abs(t - this.zuletztBedient) < BEDIENT) return; this.zuletztBedient = t; this.schicke({ art: 'bedient' }); this.zeigeAn({ art: 'bedient' }) }
	schliesse() { this.zu = true; this.kanal.onmessage = null; this.kanal.close(); this.anzeigeKanal?.close() }
}

export class TonSeite extends Seite {
	// befehle: Name → (daten) → Ergebnis. puls() und liste() liefern reine Daten.
	constructor({ lauf, befehle, puls, liste, ...rest }) {
		super(rest)
		Object.assign(this, { lauf, befehle, puls, liste, seit: this.uhr(), nr: 0, neu: true, gefragt: false, ruhe: RUHE, letzterPuls: -Infinity, letzterStand: -Infinity })
		this.erledigt = new Map()
	}
	geaendert() { this.neu = true }

	// Kommt aus dem Worker-Takt, damit es auch im verdeckten Tab weitergeht.
	takt() {
		const t = this.uhr(), her = Math.abs(t - this.letzterStand)
		if (this.neu && this.gefragt && her >= this.ruhe) { this.ruhe = her >= 2 * RUHE_LANG ? RUHE : Math.min(RUHE_LANG, 2 * this.ruhe); this.letzterStand = t; this.neu = false; this.schicke({ art: 'stand', lauf: this.lauf, nr: ++this.nr, daten: this.liste() }) }
		if (Math.abs(t - this.letzterPuls) >= PULS) this.schickePuls(t)
	}
	schickePuls(t = this.uhr()) {
		this.letzterPuls = t
		for (const [k, x] of this.erledigt) if (x.bis < t) this.erledigt.delete(k)
		const daten = this.puls()
		this.schicke({ art: 'puls', lauf: this.lauf, seit: this.seit, nr: this.nr, daten })
		this.zeigeAn({ art: 'anzeige', lauf: this.lauf, daten: fuerBeamer(daten) })
	}

	empfange(m) {
		if (m.art === 'hallo') { this.gefragt = this.neu = true; this.schickePuls() }
		if (m.art !== 'befehl' || m.lauf !== this.lauf || !kennung(m.von) || !zahl(m.nr)) return
		const wer = `${m.von} ${m.nr}`, t = this.uhr(), antworte = (a) => this.schicke({ art: 'antwort', lauf: this.lauf, an: m.von, nr: m.nr, ...a })
		if (this.erledigt.has(wer)) return antworte(this.erledigt.get(wer).antwort)
		// Danach hat das Fenster schon aufgegeben. Deshalb reicht es auch, sich Erledigtes bis zur Frist zu merken.
		if (!(m.bis >= t && m.bis <= t + 2 * FRIST)) return antworte({ fehler: 'Das kam zu spät an.' })
		let antwort
		try {
			if (!Object.hasOwn(this.befehle, m.was)) throw new Absage('Das kennt der Tab mit dem Ton nicht. Lade beide Tabs neu.')
			antwort = { wert: this.befehle[m.was](m.daten ?? {}) }
		} catch (e) { antwort = { fehler: e instanceof Absage ? e.message : 'Das hat nicht geklappt.' } }
		this.erledigt.set(wer, { bis: m.bis, antwort })
		antworte(antwort)
	}
	schliesse() { const m = { art: 'ende', lauf: this.lauf }; this.schicke(m); this.zeigeAn(m); super.schliesse() }
}

// `lage`: suche (gerade geöffnet), da, haengt (still, aber das Schloss ist belegt), weg (es gibt keinen Tab mit Ton).
export class FensterSeite extends Seite {
	// schlossBelegt() sagt, ob irgendein Tab das Schloss für den Ton hält.
	constructor({ von, schlossBelegt = async () => false, ...rest }) {
		super(rest)
		Object.assign(this, { von, schlossBelegt, lage: 'suche', lauf: null, seit: -Infinity, puls: null, stand: null, nr: 0, standNr: -1 })
		this.offen = new Map(); this.beendet = new Set()
		this.gehoert = this.letzterTakt = this.uhr()
		this.hallo()
	}
	// Auf ein Hallo folgt sofort ein Puls. Ohne diese Pause riefen sich beide pausenlos zu, bis der Stand da ist.
	hallo() { const t = this.uhr(); if (Math.abs(t - (this.gerufen ?? -Infinity)) < PULS) return; this.gerufen = t; this.schicke({ art: 'hallo' }) }

	empfange(m) {
		if (m.art === 'puls') {
			if (!kennung(m.lauf) || !zahl(m.nr) || !m.daten || this.beendet.has(m.lauf)) return
			if (m.lauf !== this.lauf) {
				// Solange ein Ton-Tab lebt, löst ihn nur ein jüngerer ab, nie ein verspäteter Puls von früher.
				if (this.lage === 'da' && !(m.seit > this.seit)) return
				this.vergiss(); Object.assign(this, { lauf: m.lauf, seit: m.seit, gerufen: null })
			}
			this.gehoert = this.uhr(); this.puls = m.daten
			if (m.nr > this.standNr || !this.stand) this.hallo()
			this.setzeLage('da'); this.melde('puls')
			return
		}
		if (m.lauf !== this.lauf) return
		if (m.art === 'stand' && zahl(m.nr) && m.nr > this.standNr && m.daten) { this.standNr = m.nr; this.stand = m.daten; this.melde('stand') }
		if (m.art === 'antwort' && m.an === this.von) { const o = this.offen.get(m.nr); this.offen.delete(m.nr); if (typeof m.fehler === 'string') o?.nein(new Absage(m.fehler)); else o?.ja(m.wert) }
		if (m.art === 'ende') { this.beendet.add(m.lauf); this.vergiss(); this.lauf = null; this.setzeLage('haengt'); this.pruefe() }
	}

	// Ein Befehl wird nie wiederholt. Ohne Antwort ist offen, ob er noch ankam.
	frage(was, daten) {
		if (this.lage !== 'da') return Promise.reject(new Absage('Der Tab mit dem Ton antwortet gerade nicht.'))
		return new Promise((ja, nein) => {
			const nr = ++this.nr, bis = this.uhr() + FRIST
			this.offen.set(nr, { ja, nein, bis })
			this.schicke({ art: 'befehl', lauf: this.lauf, von: this.von, nr, bis, was, daten })
		})
	}

	// Zweimal je Sekunde.
	takt() {
		const t = this.uhr(), pause = Math.abs(t - this.letzterTakt) > STILL - 1000
		this.letzterTakt = t
		if (pause) this.gehoert = t // Dieses Fenster hat selbst geschlafen. Die Post von inzwischen kommt erst noch.
		for (const [nr, o] of this.offen) if (Math.abs(o.bis - t) > FRIST || o.bis < t) { this.offen.delete(nr); o.nein(new Absage('Keine Antwort. Schau in der Liste nach, ob es geklappt hat.')) }
		if (this.lage !== 'da' || t - this.gehoert > STILL) this.pruefe()
	}
	async pruefe() {
		if (this.prueft || (this.lage === 'suche' && this.uhr() - this.gehoert <= STILL)) return
		this.prueft = true
		const vorher = this.gehoert, belegt = await this.schlossBelegt().catch(() => true)
		this.prueft = false
		if (!this.zu && vorher === this.gehoert) this.setzeLage(belegt ? 'haengt' : 'weg')
	}

	setzeLage(x) { if (this.lage !== x) { this.lage = x; this.melde('lage') } }
	melde(art) { this.dispatchEvent(new Event(art)) }
	vergiss() {
		Object.assign(this, { puls: null, stand: null, standNr: -1 })
		for (const o of this.offen.values()) o.nein(new Absage('Der Tab mit dem Ton wurde geschlossen.'))
		this.offen.clear()
	}
	schliesse() { this.vergiss(); super.schliesse() }
}

// Der Beamer hört nur zu. Er kennt weder Listen noch Befehle und schickt selbst nichts.
export class BeamerSeite extends Seite {
	constructor(rest) { super(rest); Object.assign(this, { lage: 'suche', anzeige: null, lauf: null, gehoert: this.uhr() }) }
	bediene() {}
	empfange(m) {
		if (m.art === 'anzeige' && m.daten) { this.lauf = m.lauf; this.gehoert = this.uhr(); this.setze('da', m.daten) }
		if (m.art === 'ende' && m.lauf === this.lauf) this.setze('weg', null)
	}
	takt() { if (Math.abs(this.uhr() - this.gehoert) > STILL) this.setze('weg', null) }
	setze(lage, daten) { Object.assign(this, { lage, anzeige: daten }); this.dispatchEvent(new Event('anzeige')) }
}

// Ohne Web Locks (alte Browser, Seite ohne https) machen es die Tabs unter sich aus. `ich` ist eindeutig, das kleinere gewinnt.
// Ergebnis: eine Funktion zum Freigeben, oder null, wenn ein anderer Tab das Schloss hat oder bekommt.
//   will     → alle   ich möchte. Wer es hat oder vorgeht, antwortet mit „belegt“
//   habe     → alle   ich habe es. Hielt ein anderer es auch, gibt genau einer auf: verloren()
//                     Hing er nur kurz, bleibt der ältere. Hat er lange geschlafen, spielt längst der neue, dann geht der alte.
//                     Vorher fragt er mit „will“ nach: Ist der andere schon wieder zu, spielt er weiter.
const SCHLAF = 10000
export function ersatzschloss({ kanal, ich, warte = 1500, uhr: jetzt = Date.now, verloren = () => {} }) {
	return new Promise((ja) => {
		let haelt = false, zweifel = false, seit = 0
		const schicke = (art, an) => kanal.postMessage({ v: V, art, von: ich, an, um: jetzt() })
		const frei = () => { clearTimeout(uhr); kanal.onmessage = null; kanal.close() }
		const uhr = setTimeout(() => { haelt = true; seit = jetzt(); schicke('habe'); ja(frei) }, warte)
		const weiche = () => { frei(); if (haelt) verloren(); else ja(null) }
		kanal.onmessage = ({ data: m }) => {
			if (m?.v !== V || !kennung(m.von)) return
			if (m.art === 'belegt' && m.an === ich && (!haelt || zweifel)) weiche()
			if (m.art === 'will') { if (haelt || ich < m.von) schicke('belegt', m.von); else weiche() }
			if (m.art !== 'habe') return
			const verschlafen = m.um > seit && jetzt() - m.um > SCHLAF
			if (!haelt) weiche()
			else if (!verschlafen && ich < m.von) schicke('habe')
			else { zweifel = true; schicke('will') }
		}
		schicke('will')
	})
}

// Nur das darf auf die Leinwand: Titel und Künstler aus der Plattenkiste. Alles andere wird neutral.
export function fuerBeamer(puls) {
	const zeige = (t) => t?.id ? { titel: String(t.titel), kuenstler: String(t.kuenstler || '') } : null
	if (!puls?.jetzt) return { jetzt: null, danach: null, rest: 0 }
	return { jetzt: zeige(puls.jetzt) || { titel: 'Musik läuft', kuenstler: '' }, danach: zeige(puls.danach), rest: puls.rest || 0 }
}
