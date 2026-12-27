// Der Abend: verbindet Schlange, Kiste und Automatik mit den beiden Platten. Läuft aus dem Worker-Takt, auch im verdeckten Tab.
import { Automatik, lauteste } from '../kern/automatik.mjs'
import * as set from '../kern/set.mjs'
import * as ablage from '../abendspeicher.mjs'

const SICHERN = 3, NACHFRAGEN = 10, FRISCH = 12 * 3600e3
const kurz = (x) => typeof x === 'string' ? [...x].slice(0, 200).join('') : ''

// Nur Titel aus der Plattenkiste: Die sind auch nach dem Neuladen noch da.
export const merkbar = (t) => /^[0-9a-f]{32}$/.test(t?.id || '')
export const normal = (t) => ({
	id: t.id, titel: kurz(t.titel) || 'Ohne Titel', kuenstler: kurz(t.kuenstler), album: kurz(t.album), genre: kurz(t.genre), bild: merkbar({ id: t.bild }) ? t.bild : '',
	jahr: Number.isInteger(t.jahr) && t.jahr >= 0 && t.jahr <= 9999 ? t.jahr : 0, dauer: t.dauer >= 0 ? Math.round(t.dauer) : 0,
})

// Was war beim letzten Mal los? Vor dem Einschalten gefragt, damit der Knopf „Weiter bei …“ heißen kann.
export async function letzterStand() {
	const s = await ablage.lies('stand').catch(() => null)
	return s?.lief && merkbar(s.titel) && Number.isFinite(s.stelle) && Date.now() - s.zeit < FRISCH ? s : null
}

export class Abend extends EventTarget {
	// lade(n, titel, {signal, bytes}) legt auf, hole(id, signal) lädt nur die Bytes, erreichbar() fragt nach dem Netz.
	constructor({ rillen, werk, lade, hole, erreichbar, fuelle, freimachen, melde, vorrat = 0, schreiben = true }) {
		super()
		Object.assign(this, { rillen, werk, lade, hole, erreichbar, fuelle, freimachen, melde, vorrat, schreiben })
		this.abend = set.neuerAbend(); this.kisten = []; this.kiste = null
		this.an = false; this.netz = true; this.hand = 0; this.auto = null
		this.zustand = { a: {}, b: {} }
		this.kaputt = new Set(); this.bytes = new Map(); this.runde = 0; this.fertig = new Set(); this.zufall = []
		this.zuletztGesichert = this.zuletztGefragt = this.fuelleAb = 0
		this.fehlversuche = new Map()
	}

	async beginne() {
		let alt = null
		for (let n = 0; !alt && n < 4; n++) try { alt = await Promise.all(['abend', 'kisten', 'kiste'].map(ablage.lies)) } catch { await new Promise((ja) => setTimeout(ja, 250)) }
		// Nicht lesbar ist nicht leer. Dann lieber nichts speichern, als die alten Kisten zu überschreiben.
		if (!alt) { alt = []; this.schreiben = false; this.melde('Deine Kisten lassen sich gerade nicht lesen. Lade die Seite neu. Bis dahin wird nichts gespeichert.', true) }
		const [abend, kisten, id] = alt, kaputt = {}
		if (abend) try { this.abend = set.pruefeAbend(abend) } catch { kaputt.abend_beschaedigt = abend; this.melde('Der Verlauf des letzten Abends war beschädigt. Ich fange neu an.', true) }
		for (const k of Array.isArray(kisten) ? kisten : []) try { this.kisten.push(set.pruefeKiste(k)) } catch { kaputt.kisten_beschaedigt = kisten; this.melde('Eine Kiste ist beschädigt und fehlt.', true) }
		if (Object.keys(kaputt).length) await ablage.schreibe(kaputt).catch(() => { this.schreiben = false })
		const zuletzt = this.abend.verlauf.at(-1)
		this.uhr = Math.max(Date.now(), zuletzt?.bis ?? zuletzt?.von ?? 0) - performance.now() // läuft gleichmäßig, auch wenn jemand die Uhr stellt
		if (!this.kisten.length) this.kisten.push(set.neueKiste(neueKennung(), 'Meine Kiste'))
		this.kiste = this.kisten.find((k) => k.id === id) || this.kisten[0]
		this.geaendert()
	}

	// ---- Listen ----
	geaendert(merken = false) {
		this.neu = true; if (merken) this.umgeplant = true
		this.dispatchEvent(new Event('liste'))
		if (merken && this.schreiben) ablage.schreibe({ abend: this.abend, kisten: this.kisten, kiste: this.kiste.id }).catch(() => this.melde('Speichern hat nicht geklappt. Der Speicher des Browsers ist voll.', true))
	}
	einreihen(t, zuerst = false) {
		if (!merkbar(t)) return this.melde('In die Schlange passen nur Titel aus der Plattenkiste.', true)
		try { this.abend = (zuerst ? set.alsNaechstes : set.anhaengen)(this.abend, normal(t)) } catch { return this.melde('Die Schlange ist voll.', true) }
		this.kaputt.delete(t.id); this.geaendert(true)
	}
	// Aus der Plattenkiste genommen: Dann darf der Titel auch nirgends mehr anstehen.
	vergiss(id) {
		const nummern = (l) => l.filter((x) => x.t.id === id).map((x) => x.e), aktiv = this.kiste.id
		this.abend = set.ausSchlange(this.abend, nummern(this.abend.schlange))
		this.kisten = this.kisten.map((k) => { const n = k.abschnitte.flatMap((a) => nummern(a.titel)); return n.length ? set.entfernen(k, n) : k })
		this.kiste = this.kisten.find((k) => k.id === aktiv); this.geaendert(true)
	}
	raus(e) { this.abend = set.ausSchlange(this.abend, [e]); this.geaendert(true) }
	verschiebe(e, stelle) { this.abend = set.schlangeVerschieben(this.abend, e, stelle); this.geaendert(true) }
	leeren() { this.abend = { ...this.abend, schlange: [] }; this.geaendert(true) }
	neuerAbend() { this.abend = { ...set.neuerAbend(), schlange: this.abend.schlange }; this.runde = 0; this.fertig.clear(); this.kaputt.clear(); this.laeuftGerade = null; this.geaendert(true) }

	setzeKiste(k) {
		const i = this.kisten.findIndex((x) => x.id === k.id)
		if (i < 0) this.kisten.push(k); else this.kisten[i] = k
		if (this.kiste?.id !== k.id) { this.fertig.clear(); this.runde = 0 }
		this.kiste = k; this.geaendert(true)
	}
	inKiste(t, abschnitt) {
		if (!merkbar(t)) return this.melde('In die Kiste passen nur Titel aus der Plattenkiste.', true)
		let k; try { k = set.einfuegen(this.kiste, abschnitt || this.kiste.abschnitte.at(-1).id, normal(t)) } catch { return this.melde('Die Kiste ist voll.', true) }
		this.setzeKiste(k)
	}
	kisteWeg(id) { this.kisten = this.kisten.filter((k) => k.id !== id); if (!this.kisten.length) this.kisten.push(set.neueKiste(neueKennung(), 'Meine Kiste')); if (this.kiste.id === id) this.setzeKiste(this.kisten[0]); else this.geaendert(true) }
	neueKiste(name) { const k = set.neueKiste(neueKennung(), kurz(name) || 'Neue Kiste'); this.setzeKiste(k); return k }

	// Was nach der Schlange kommt. Die Kiste geht nie zu Ende: Ist sie durch, beginnt sie mit dem, was am längsten her ist.
	get reserve() {
		const alle = this.kiste.abschnitte.flatMap((a) => a.titel).filter((x) => !this.kaputt.has(x.t.id))
		const quelle = alle.length ? alle : this.zufall.filter((x) => !this.kaputt.has(x.t.id))
		const offen = () => quelle.filter((x) => !this.fertig.has(x.e) && (this.runde || !set.liefSchon(this.abend, x.t.id).anzahl))
		let da = offen()
		if (!da.length && quelle.length) { this.runde++; this.fertig.clear(); da = offen() }
		if (this.runde) { const wann = new Map(this.abend.verlauf.map((v) => [v.t.id, v.von])); da.sort((x, y) => (wann.get(x.t.id) || 0) - (wann.get(y.t.id) || 0)) }
		return da.slice(0, 40).map((x) => ({ e: `k${this.runde}-${x.e}`, nr: x.e, t: x.t }))
	}

	listen() {
		if (this.neu) {
			this.neu = false
			this.plan = { schlange: this.abend.schlange.filter((x) => !this.kaputt.has(x.t.id)), reserve: this.reserve }
		}
		for (const l of [this.plan.schlange, this.plan.reserve]) for (const x of l) if (this.bytes.has(x.t.id) !== !!x.offline) { const i = l.indexOf(x); l[i] = { ...x, offline: this.bytes.has(x.t.id) } }
		return this.plan
	}
	// Die Nächsten, ohne das, was schon auf der stillen Platte wartet.
	get naechste() { const { schlange, reserve } = this.listen(); return [...schlange, ...reserve] }

	// ---- Automatik ----
	schalte(an) {
		this.an = an
		this.auto = an ? new Automatik({ ueberblendung: this.ueberblendung ?? 8, vorladen: this.vorladen ?? 60 }) : null
		if (an) this.hand = this.werk.ctx.currentTime
		if (an && !this.naechste.length) this.nachschub()
		this.wachhalten(); this.dispatchEvent(new Event('liste'))
	}
	griff() { this.hand = this.werk.ctx.currentTime }

	// Ist weder Schlange noch Kiste gefüllt, holt sich die Automatik Ähnliches aus der Plattenkiste.
	async nachschub() {
		if (this.fuellt || !this.netz || this.werk.ctx.currentTime < this.fuelleAb) return
		this.fuelleAb = this.werk.ctx.currentTime + NACHFRAGEN
		this.fuellt = true
		try { const t = (await this.fuelle(this.laeuftGerade?.genre || '')).filter(merkbar); this.zufall = t.map((x, i) => ({ e: Date.now() + i, t: normal(x) })); this.runde = 0; this.fertig.clear(); this.geaendert() } catch (e) { this.stoerung(e) } finally { this.fuellt = false }
	}

	welt() {
		const rille = (n) => {
			const r = this.rillen[n], z = this.zustand[n], m = this.werk.kanaele?.[n]?.werte
			// Alle drei Klangregler aus klingt wie ein geschlossener Kanal.
			const fader = !m ? 1 : m.kill?.tief && m.kill.mitte && m.kill.hoch ? 0 : m.fader
			return { fader, cue: !!m?.cue, loop: r.loop, titel: r.titel, laedt: !!z.laedt || r.vonHand > 0, fehler: !!z.fehler, laeuft: r.motor, stelle: r.stelle, anfang: r.anfang, ende: r.ende, dauer: r.dauer, bpm: r.gitter?.bpm || 0, stabil: r.gitter?.stabil !== false && !!r.gitter, pitch: r.pitch }
		}
		const { schlange, reserve } = this.listen()
		return { jetzt: this.werk.ctx.currentTime, an: this.an, hand: this.hand, kreuz: this.werk.kreuz, netz: this.netz, schlange, reserve, rillen: { a: rille('a'), b: rille('b') } }
	}

	// Ein Fehler in einem Takt darf den nächsten nicht verhindern.
	takt() { try { this.schritt() } catch (e) { if (this.letzterFehler !== e.message) { this.letzterFehler = e.message; console.error(e) } } }

	schritt() {
		if (this.werk.ctx.state !== 'running') return
		this.pruefePlan()
		const w = this.welt()
		if (this.auto) for (const b of this.auto.schritt(w)) this.tue(b, w)
		this.verfolge(w)
		if (w.jetzt - this.zuletztGesichert > SICHERN) { this.zuletztGesichert = w.jetzt; this.sichere() }
		if (this.an) {
			this.fuelleVorrat(w)
			if (!this.netz && !this.fragt && w.jetzt - this.zuletztGefragt > NACHFRAGEN) { this.fragt = true; this.zuletztGefragt = w.jetzt; this.erreichbar().then((ja) => { if (ja && !this.netz) { this.netz = true; this.neu = true; this.melde('Die Plattenkiste ist wieder da.') } }).catch(() => {}).finally(() => { this.fragt = false }) }
			if (!w.schlange.length && !w.reserve.length) this.nachschub()
		}
	}

	// Hat der DJ umgestellt, während schon etwas vorgeladen ist? Selbst Aufgelegtes und kurz vor Schluss bleibt, wie es ist.
	pruefePlan() {
		if (!this.umgeplant) return
		this.umgeplant = false
		if (!this.auto || !this.vorn || this.auto.wechsel) return
		const n = this.vorn === 'a' ? 'b' : 'a', r = this.rillen[n], z = this.zustand[n], v = this.rillen[this.vorn]
		const liegt = z.laedt ? z.auto : r.titel === z.auto ? r.titel : null, soll = this.naechste.find((x) => this.netz || x.offline)?.t.id
		if (r.motor || !liegt || !soll || soll === liegt.id || (v.ende - v.stelle) / v.pitch < 40) return
		if (z.laedt) { z.nr++; z.laedt = false }
		this.auto.umplanen(n, r.titel?.id, v.titel?.id)
	}

	tue(b, w) {
		const r = this.rillen[b.rille]
		switch (b.art) {
			case 'lade': this.ladeAutomatisch(b.rille, b.eintrag); break
			case 'pitch': r.setzePitch(b.wert); break
			case 'start': this.freimachen(b.rille); r.starteAb(b.stelle, w.jetzt); break
			case 'blende': if (b.nach === b.von) { this.werk.kreuzen(this.werk.kreuz); break } this.freimachen(b.nach ? 'b' : 'a'); this.werk.ueberblenden(b.nach, b.dauer); break
			case 'schleife': r.schleife(b.von, b.bis); break
			case 'stopp': r.start(false); break
			case 'melde': this.melde(b.text, b.ernst)
		}
	}

	async ladeAutomatisch(n, eintrag) {
		const z = this.zustand[n], t = eintrag.t, nr = z.nr = (z.nr || 0) + 1
		z.laedt = true; z.fehler = false; z.auto = t
		try {
			const da = await this.lade(n, t, { bytes: this.bytes.get(t.id)?.slice(0), auto: true })
			if (nr !== z.nr) return
			if (!da) this.auto?.freigeben(t.id) // Der DJ war schneller.
			else if (this.rillen[n].messung && !this.rillen[n].messung.ende) throw new Error('Der Titel ist stumm.')
			else this.fehlversuche.delete(t.id)
		} catch (e) {
			if (nr !== z.nr) return
			if (e.nurAnalyse) return // spielt ohne Taktgitter
			z.fehler = true
			this.stoerung(e, t)
			if (!this.kaputt.has(t.id)) this.auto?.freigeben(t.id)
		} finally { if (nr === z.nr) z.laedt = false }
	}
	// Legt der DJ selbst auf, gilt seine Platte. Ein laufender Auftrag der Automatik für diese Rille ist damit erledigt.
	vonHand(n) { const z = this.zustand[n]; z.nr = (z.nr || 0) + 1; z.laedt = z.fehler = false; if (this.auto?.ladung?.rille === n) this.auto.ladung = null }

	stoerung(e, t) {
		if (e.name === 'AbortError') return
		// Antwortet die Plattenkiste auf Nachfragen, nur bei diesem Titel dreimal nicht, dann liegt es am Titel.
		if (e.antwort && t) { const n = (this.fehlversuche.get(t.id) || 0) + 1; this.fehlversuche.set(t.id, n); if (n >= 3) e.netz = false }
		if (e.netz) { if (this.netz) { this.netz = false; this.zuletztGefragt = this.werk.ctx.currentTime; this.melde('Deine Musik lässt sich gerade nicht lesen. Ich spiele weiter, was schon geladen ist.', true) } return }
		if (t) { this.kaputt.add(t.id); this.bytes.delete(t.id); this.melde(`„${t.titel}“ lässt sich nicht abspielen. Ich nehme den nächsten.`, true); this.geaendert() }
	}

	// Die nächsten Titel liegen schon gepackt im Speicher. So geht der Wechsel ohne Pause.
	fuelleVorrat() {
		if (!this.vorrat || this.holt || !this.netz || this.zustand.a.laedt || this.zustand.b.laedt) return
		const ids = [...new Set(this.naechste.map((x) => x.t.id))].slice(0, this.vorrat)
		for (const id of this.bytes.keys()) if (!ids.includes(id)) this.bytes.delete(id)
		const id = ids.find((x) => !this.bytes.has(x)); if (!id) return
		const t = this.naechste.find((x) => x.t.id === id).t
		this.holt = true
		this.hole(id, AbortSignal.timeout(90000)).then((b) => { this.bytes.set(id, b) }, (e) => { if (e.name === 'TimeoutError') e.netz = true; this.stoerung(e, t) }).finally(() => { this.holt = false })
	}

	// ---- Verlauf und Wiederanlauf ----
	// Als gespielt gilt, was man vorwiegend hört, egal ob von Hand oder automatisch gestartet.
	verfolge(w) {
		const laufen = ['a', 'b'].filter((n) => w.rillen[n].laeuft && w.rillen[n].titel)
		const n = laufen.length > 1 ? lauteste(w, this.vorn) : laufen[0], t = n ? this.rillen[n].titel : null
		this.vorn = t ? n : null
		if (t === this.laeuftGerade || (!t && !this.laeuftGerade)) return
		this.laeuftGerade = t
		if (this.abend.verlauf.length > 1500) this.abend = { ...this.abend, verlauf: this.abend.verlauf.slice(-1000) }
		const zuletzt = this.abend.verlauf.at(-1), jetzt = Math.round(Math.max(this.uhr + performance.now(), zuletzt?.bis ?? zuletzt?.von ?? 0))
		if (!t || !merkbar(t)) this.abend = set.beendet(this.abend, jetzt)
		else {
			const wartet = this.abend.schlange.find((x) => x.t.id === t.id); if (wartet) this.abend = set.ausSchlange(this.abend, [wartet.e])
			if (!(zuletzt?.bis === null && zuletzt.t.id === t.id)) this.abend = set.gespielt(this.abend, { t: normal(t), rille: n, von: jetzt })
			for (const x of [...this.kiste.abschnitte.flatMap((a) => a.titel), ...this.zufall]) if (x.t.id === t.id) this.fertig.add(x.e)
		}
		this.auto?.vergessen(['a', 'b'].map((x) => this.rillen[x].titel?.id))
		this.geaendert(true); this.zuletztGesichert = 0; this.wachhalten()
	}

	sichere() {
		if (!this.schreiben) return
		const n = this.vorn, r = n && this.rillen[n]
		if (!r && !this.lief) return
		this.lief = !!r
		ablage.schreibe({ stand: { lief: !!r, titel: r ? normal(r.titel) : null, stelle: r?.stelle || 0, an: this.an, zeit: Date.now() } }).catch(() => {})
	}

	async weiter(s) {
		await this.lade('a', s.titel, {}).catch((e) => { if (!e.nurAnalyse) throw e })
		const r = this.rillen.a
		this.werk.kreuzen(0); this.freimachen('a')
		r.starteAb(Math.max(r.anfang, Math.min(s.stelle, r.ende - 15)), this.werk.ctx.currentTime)
		if (s.an) this.schalte(true)
	}

	async wachhalten() {
		const soll = (this.an || !!this.laeuftGerade) && !document.hidden
		if (soll && !this.wach && navigator.wakeLock) { this.wach = true; try { const w = this.wach = await navigator.wakeLock.request('screen'); w.addEventListener('release', () => { if (this.wach === w) this.wach = null }) } catch { this.wach = null } }
		else if (!soll && this.wach?.release) { this.wach.release().catch(() => {}); this.wach = null }
	}
}

function neueKennung() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('') }
