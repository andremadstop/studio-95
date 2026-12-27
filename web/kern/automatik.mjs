// Alle Zeiten in Sekunden der Audiouhr. Eine Blende ersetzt die vorige Rampe.
// von/nach sind Crossfader-Werte (0 = A, 1 = B). Dauer 0 hält den Handgriff.
import { tempoPassend } from './uhr.mjs'

const LADEZEIT = 20
const PUFFER = 3.5 // Drei Sekunden ohne Worker plus Spielraum für Pitch und Takt
const andere = (r) => r === 'a' ? 'b' : 'a'
const seite = (r) => r === 'a' ? 0 : 1
const id = (t) => t?.t?.id ?? t?.id ?? t
const anfang = (r) => r.anfang ?? 0
const ende = (r) => Math.min(r.ende ?? r.dauer, r.dauer)
const drehzahl = (r) => r.pitch || 1
// Stellen zählen in Titelzeit, Fristen in Sekunden der Uhr. Dazwischen liegt der Pitch.
const rest = (r) => (ende(r) - r.stelle) / drehzahl(r)
const bereit = (r) => r.titel != null && !r.laedt && !r.fehler && ende(r) > anfang(r)
// Eine Schleife vor dem Musikende fängt die Nadel immer wieder ein. Die Stelle ist hochgerechnet und darf etwas darüber liegen.
const gefangen = (r) => r.laeuft && r.loop && r.loop.bis <= ende(r) + 0.1 && r.stelle < r.loop.bis + 0.2
const zuEnde = (r) => r.titel != null && !gefangen(r) && rest(r) <= 0.1
const takt = (r) => r.stabil && r.bpm > 0 ? 240 / r.bpm : 0

// Wie viel von einer Rille im Saal ankommt: Crossfader mal Kanalfader. Darunter hört sie höchstens der DJ im Kopfhörer.
const HOERBAR = 0.1
const GELAUFEN = 30 // So viele Sekunden im Saal, und der Titel war dran, auch wenn der DJ ihn vor dem Ende stoppt.
export const laut = (n, { kreuz, rillen }) => Math.min(1, 2 * (n === 'a' ? 1 - kreuz : kreuz)) * (rillen[n].fader ?? 1)
// Welche Rille der Saal vor allem hört. Sind beide stumm oder gleich laut, bleibt es bei der bisherigen.
export function lauteste(welt, bisher) {
	const a = laut('a', welt), b = laut('b', welt)
	if (bisher && (a === b || Math.max(a, b) < HOERBAR)) return bisher
	return a === b ? (welt.kreuz > 0.5 ? 'b' : 'a') : a > b ? 'a' : 'b'
}

// Ohne gesonderten Taktanker gilt der Musikbeginn als Eins.
function taktVor(r, stelle) {
	const d = takt(r)
	return anfang(r) + Math.floor((stelle - anfang(r)) / d + 1e-9) * d
}

function notschleife(rille, r) {
	const d = takt(r)
	let bis = ende(r), laenge = 8
	if (d && bis - anfang(r) >= d) {
		const grenze = taktVor(r, bis)
		// Nach einem Aussetzer kann die letzte Eins schon vorbei sein.
		if (grenze > r.stelle + 0.1) bis = grenze
		laenge = Math.min(4, Math.floor((bis - anfang(r)) / d + 1e-9)) * d
	}
	return { art: 'schleife', rille, von: Math.max(anfang(r), bis - laenge), bis }
}

function uebergang(alt, neu, wunsch, schleife, jetzt) {
	const tempo = drehzahl(alt)
	const faktor = takt(alt) && takt(neu) ? tempoPassend(neu.bpm, alt.bpm * tempo) : 0
	const gleich = faktor > 0 && Math.abs(1 / faktor - 1) <= 0.06 + 1e-9
	const pitch = gleich ? faktor : 1
	const laenge = (ende(neu) - anfang(neu)) / pitch
	const dauer = Math.min(gleich ? wunsch : wunsch / 2, laenge / 3)
	const ziel = ende(alt) - Math.max(dauer, PUFFER) * tempo
	const eins = gleich ? taktVor(alt, ziel) : ziel
	if (!schleife && alt.stelle + 1e-9 < eins) return null

	// Bei verspätetem Aufruf die schon verstrichene Taktphase mitnehmen.
	let versatz = 0
	if (gleich) {
		versatz = Math.max(0, alt.stelle - taktVor(alt, alt.stelle)) / tempo
		if (schleife && versatz > 0.12) {
			// Nur auf die erste Eins warten, selbst wenn der Worker sie verpasst.
			schleife.eins ??= jetzt + takt(alt) / tempo - versatz
			if (jetzt < schleife.eins) return null
		}
		if (versatz >= laenge / 3) versatz = 0
	}
	return {
		pitch, stelle: anfang(neu) + versatz * pitch,
		dauer: schleife ? dauer : Math.min(dauer, Math.max(0, rest(alt))),
		form: gleich ? 'gleich' : 'schnitt'
	}
}

export class Automatik {
	constructor({ ueberblendung = 8, vorladen = 60 } = {}) {
		this.ueberblendung = ueberblendung
		this.vorladen = vorladen
		this.versucht = { schlange: new Map(), reserve: new Map() }
		this.abgelegt = {}
		this.gehoert = {}
		this.saal = {}
		this.laedtAb = {}
		this.pause = false
	}

	// Eintragsnummer und Titel trennen Wiederholungen in derselben Kiste.
	naechster(welt) {
		let wahl
		for (const quelle of ['schlange', 'reserve']) {
			const vorhanden = new Map()
			for (const e of welt[quelle]) {
				const titel = id(e), k = e.e ?? titel
				if (this.versucht[quelle].get(k) === titel) vorhanden.set(k, titel)
				else if (!wahl && (welt.netz || e.offline || e.t?.offline)) {
					wahl = e
					vorhanden.set(k, titel)
				}
			}
			this.versucht[quelle] = vorhanden
		}
		return wahl
	}

	// War nur das Netz weg, ist der Titel nicht verbraucht: Er darf wiederkommen, sobald es geht.
	freigeben(titel) {
		for (const m of Object.values(this.versucht)) for (const [k, t] of m) if (t === titel) m.delete(k)
		if (this.ladung?.id === titel) this.ladung = null
	}

	// Was weder aufliegt noch unterwegs ist, darf wieder drankommen: Der DJ hat etwas anderes darübergelegt oder es dauerte zu lange.
	vergessen(liegt) {
		for (const m of Object.values(this.versucht)) for (const [k, t] of m) if (!liegt.includes(t) && t !== this.ladung?.id) m.delete(k)
	}

	// Der DJ hat die Reihenfolge geändert: Was schon bereitliegt, aber nicht mehr dran ist, macht wieder Platz.
	umplanen(rille, liegt, vorn) {
		if (this.ladung?.rille === rille) this.ladung = null
		if (liegt != null) this.abgelegt[rille] = liegt
		this.vergessen([vorn])
	}

	// Auch in der Handpause kann eine schon bestellte Platte rechtzeitig ankommen.
	bestaetigen(welt) {
		const l = this.ladung
		if (!l || l.verworfen || welt.jetzt - l.seit > LADEZEIT) return
		const r = welt.rillen[l.rille]
		if (bereit(r) && (l.id == null || id(r.titel) === l.id)) {
			this.ladung = null
			delete this.abgelegt[l.rille]
			delete this.gehoert[l.rille]
		}
	}

	// Ein neuer Ladeauftrag ersetzt auch einen noch hängenden Vorgänger.
	laden(welt, rille, aus) {
		const r = welt.rillen[rille], l = this.ladung
		if (!l || l.rille !== rille) {
			if (r.laedt) {
				this.ladung = { rille, seit: welt.jetzt }
				return false
			}
			if (bereit(r) && id(r.titel) !== this.abgelegt[rille]) return true
		} else if (!l.verworfen) {
			const zeit = welt.jetzt - l.seit
			if (zeit <= LADEZEIT && (!r.fehler || r.laedt || zeit === 0)) return false
			aus.push({ art: 'melde', text: 'Laden fehlgeschlagen. Ich überspringe den Titel.', ernst: false })
			// Auch verspäteter Erfolg darf den übersprungenen Titel nicht zurückholen.
			l.verworfen = true
		}
		const eintrag = this.naechster(welt)
		if (!eintrag && this.ladung?.verworfen) {
			// Nichts anderes da: Der zu langsame Titel ist besser als Stille, und sonst bekommt er eine neue Chance.
			if (bereit(r) && id(r.titel) !== this.abgelegt[rille]) { this.ladung = null; return true }
			if (welt.jetzt - this.ladung.seit > 2 * LADEZEIT) this.freigeben(this.ladung.id)
		}
		if (eintrag) {
			this.ladung = { rille, seit: welt.jetzt, id: id(eintrag) }
			aus.push({ art: 'lade', rille, eintrag })
		}
		return false
	}

	entspannen(welt, aus) {
		const p = this.ruecklauf
		if (!p) return
		const r = welt.rillen[p.rille]
		if (!r.laeuft || id(r.titel) !== p.id) {
			this.ruecklauf = null
			return
		}
		// Der Weg der Nadel zählt auch bei wechselnder Drehzahl genau 16 Schläge.
		const anteil = Math.min(1, Math.max(0, (r.stelle - p.ab) * p.bpm / 960))
		const wert = p.pitch + (1 - p.pitch) * anteil
		if (wert !== p.letzter) {
			aus.push({ art: 'pitch', rille: p.rille, wert })
			p.letzter = wert
		}
		if (anteil === 1) this.ruecklauf = null
	}

	ersterStart(welt, aus) {
		if (this.pause || this.start) return
		const { rillen, kreuz } = welt
		let rille = this.ladung?.rille ?? (kreuz > 0.5 ? 'b' : 'a')
		const frisch = (n) => bereit(rillen[n]) && id(rillen[n].titel) !== this.abgelegt[n]
		if (!this.ladung && !frisch(rille) && frisch(andere(rille))) rille = andere(rille)
		// Ist gar nichts Neues da, ist eine Wiederholung besser als Stille.
		if (!this.laden(welt, rille, aus) && (this.ladung || !bereit(rillen[rille]))) return
		this.start = true
		aus.push({ art: 'start', rille, stelle: anfang(rillen[rille]) })
		if (kreuz !== seite(rille)) aus.push({ art: 'blende', von: kreuz, nach: seite(rille), dauer: 0, form: 'schnitt' })
	}

	// Merkt, was der Saal gehört hat, und meldet, ob die lauteste Platte von selbst ausgelaufen ist.
	horche(welt) {
		const { rillen } = welt, vorn = lauteste(welt, this.vorn), r = rillen[vorn]
		// Schiebt der DJ den Crossfader zu einer längst ausgelaufenen Platte, ist gerade nichts zu Ende gegangen.
		const aus = zuEnde(r) && (r.laeuft || this.vorn === vorn && this.gehoert[vorn] === id(r.titel))
		const seit = welt.jetzt - (this.gehorcht ?? welt.jetzt)
		this.gehorcht = welt.jetzt
		if (r.laeuft) {
			if (this.gehoert[vorn] !== id(r.titel)) this.saal[vorn] = 0
			this.vorn = vorn; this.gehoert[vorn] = id(r.titel); this.saal[vorn] += seit
		}
		for (const n of ['a', 'b']) {
			// Frisch aufgelegt ist neu, auch derselbe Titel. Scheitert das Laden, liegt die alte Platte noch mit alter Nadelstelle da.
			const p = rillen[n], vor = this.laedtAb[n]
			if (p.laedt && !p.laeuft) this.laedtAb[n] ??= p.stelle
			else if (vor != null) {
				if (p.stelle < vor - 2) this.gehoert[n] = this.abgelegt[n] = null
				this.laedtAb[n] = null
			}
			const gestoppt = n !== vorn && r.laeuft && !rillen[n].laeuft && this.saal[n] >= GELAUFEN
			if ((gestoppt || zuEnde(rillen[n])) && this.gehoert[n] === id(rillen[n].titel)) this.abgelegt[n] = this.gehoert[n]
		}
		return { vorn, aus }
	}

	// Beide Platten laufen oder die laute ist gerade ausgelaufen. Liefert die Rille, von der aus gewechselt wird, oder null: Der DJ mischt.
	rette(welt, { vorn, aus: vorbei }, aus) {
		const { jetzt, rillen, kreuz } = welt, neu = andere(vorn), alt = rillen[vorn]
		// Nur solange die Nadel wirklich noch in der Notschleife steckt. Der DJ kann sie gelöst oder zurückgesetzt haben.
		const s = this.schleife, wartet = s?.rille === vorn && s.id === id(alt.titel) && alt.loop?.bis === s.bis && alt.stelle >= s.von - 0.2 && jetzt - this.hand > LADEZEIT
		if (laut(neu, welt) >= HOERBAR && bereit(rillen[neu]) && !zuEnde(rillen[neu])) {
			// Der Saal hört sie schon: an Ort und Stelle aufziehen.
			if (!vorbei && !wartet) return null
			if (alt.laeuft) aus.push({ art: 'stopp', rille: vorn })
			aus.push({ art: 'blende', von: kreuz, nach: seite(neu), dauer: 0.2, form: 'schnitt' })
			this.abgelegt[vorn] = id(alt.titel)
			this.wechsel = { von: vorn, nach: neu, alt: id(alt.titel), id: id(rillen[neu].titel), bis: jetzt + 0.2, pitch: 1 }
			return null
		}
		// Nur vorgehört: Bis kurz vor Schluss gehört sie dem DJ. Dann endet das Vorhören, und es folgt ein ganz normaler Wechsel.
		// Greift er gerade zum Crossfader, darf er bis zum letzten Ton selbst mischen.
		if (!vorbei && !wartet && (gefangen(alt) || rest(alt) > PUFFER || jetzt - this.hand < 3)) return null
		aus.push({ art: 'stopp', rille: neu }, { art: 'melde', text: `Rille ${vorn.toUpperCase()} ist zu Ende. Ich beende das Vorhören und mache weiter.`, ernst: false })
		return vorn
	}

	schritt(welt) {
		const { jetzt, hand, rillen, kreuz } = welt
		const aus = []
		this.bestaetigen(welt)
		const stand = this.horche(welt)
		const griff = this.hand != null && hand != null && hand > this.hand
		this.hand = hand ?? -Infinity
		let w = this.wechsel
		if (griff) {
			// Eine ausgelaufene Platte hält niemand fest: Dann läuft die Blende zu Ende.
			if (w && jetzt < w.bis && rillen[w.von].laeuft && !zuEnde(rillen[w.von])) aus.push({ art: 'blende', von: kreuz, nach: kreuz, dauer: 0, form: 'schnitt' })
			if (w) this.abgelegt[w.von] = w.alt
			this.wechsel = this.ruecklauf = null
			this.pause = true
			if (!stand.aus) return aus
			w = null
		}
		if (!welt.an) return aus
		if (stand.aus) this.pause = false // Das war das Ende des Titels, nicht der DJ.

		let von = rillen.a.laeuft ? 'a' : 'b'
		if (w) {
			if (jetzt < w.bis) return aus
			this.wechsel = null
			if (!rillen[w.nach].laeuft || id(rillen[w.nach].titel) !== w.id) {
				this.abgelegt[w.nach] = w.id
				return aus
			}
			if (rillen[w.von].laeuft) {
				if (id(rillen[w.von].titel) !== w.alt) return aus
				aus.push({ art: 'stopp', rille: w.von })
			}
			// Bei kurzen Titeln gleich nach dem Stopp nachladen.
			von = w.nach
			this.abgelegt[w.von] = w.alt
			this.schleife = null
			if (w.pitch !== 1) this.ruecklauf = w
		} else if (rillen[andere(stand.vorn)].laeuft && (stand.aus || rillen[stand.vorn].laeuft)) {
			von = this.rette(welt, stand, aus)
			if (!von) return aus
		}
		this.entspannen(welt, aus)
		if (!rillen.a.laeuft && !rillen.b.laeuft) {
			this.ersterStart(welt, aus)
			return aus
		}

		this.start = false
		const nach = andere(von)
		const alt = rillen[von], neu = rillen[nach]
		// Der DJ hat die hörbare Platte gestoppt und die andere läuft nur leise oder stumm weiter. Drei Sekunden gehören ihm.
		if (!neu.laeuft && jetzt - this.hand > 3 && !(jetzt < this.aufgezogen)) {
			if (laut(von, welt) < HOERBAR && this.vorn !== von && bereit(alt)) {
				// Der Saal kennt sie noch nicht: ganzer Wechsel von vorn. War sie schon dran, kommt der nächste Titel.
				// Liegt der noch nicht bereit, überbrückt ihr Schluss die Ladezeit.
				this.aufgezogen = jetzt + 2.5
				this.abgelegt[nach] = this.gehoert[nach]
				const dran = id(alt.titel) === this.abgelegt[von]
				if (dran && bereit(neu) && id(neu.titel) !== this.abgelegt[nach]) { this.pause = false; aus.push({ art: 'stopp', rille: von }); return aus }
				aus.push({ art: 'start', rille: von, stelle: dran ? Math.max(anfang(alt), ende(alt) - 20) : anfang(alt) }, { art: 'blende', von: kreuz, nach: seite(von), dauer: 0.2, form: 'schnitt' })
				this.wechsel = { von: nach, nach: von, alt: this.gehoert[nach], id: id(alt.titel), bis: jetzt + 0.2, pitch: 1 }
				return aus
			}
			if (Math.abs(kreuz - seite(von)) > 0.5) {
				this.aufgezogen = jetzt + 2.5
				aus.push({ art: 'blende', von: kreuz, nach: seite(von), dauer: 2, form: 'schnitt' })
			}
		}
		if (this.pause && rest(alt) > 20) return aus
		this.pause = false
		if (this.schleife && (this.schleife.rille !== von || alt.loop === null || this.schleife.id !== id(alt.titel))) this.schleife = null
		if (this.ladung?.rille === von) this.ladung = null
		if (!this.ladung && !this.schleife && rest(alt) > Math.max(this.vorladen, this.ueberblendung) + LADEZEIT + PUFFER) return aus

		if (!this.laden(welt, nach, aus)) {
			const wartet = this.ladung ? !this.ladung.verworfen : neu.laedt
			if (!this.schleife && rest(alt) <= (wartet ? PUFFER + takt(alt) + 1 : 20)) {
				const s = notschleife(von, alt)
				this.schleife = { rille: von, id: id(alt.titel), von: s.von, bis: s.bis }
				if (!alt.laeuft || zuEnde(alt)) aus.push({ art: 'start', rille: von, stelle: s.von })
				aus.push(s, { art: 'melde', text: 'Kein Titel bereit! Die Schleife läuft.', ernst: true })
			}
			return aus
		}

		const plan = uebergang(alt, neu, this.ueberblendung, this.schleife, jetzt)
		if (!plan) return aus
		const { pitch, stelle, dauer, form } = plan
		// Höchstens eine Blende je Schritt. Der Start setzt eine vorgehörte Platte von allein zurück.
		const befehle = aus.filter((b) => b.art !== 'blende' && !(b.art === 'stopp' && b.rille === nach))
		if (form === 'gleich') befehle.push({ art: 'pitch', rille: nach, wert: pitch })
		befehle.push({ art: 'start', rille: nach, stelle }, { art: 'blende', von: kreuz, nach: seite(nach), dauer, form })
		this.wechsel = {
			von, nach, alt: id(alt.titel), id: id(neu.titel), bis: jetzt + dauer,
			rille: nach, pitch, letzter: pitch, ab: stelle + dauer * pitch, bpm: neu.bpm
		}
		return befehle
	}
}
