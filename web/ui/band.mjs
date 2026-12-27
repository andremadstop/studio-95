// Stimme und Band 4 teilen sich Uhr, Aufnahmeweg und Projekt mit dem Klotz.
import { beschrifte, dialog, flaeche, h, knopf, pegelleiste, sage, taster, zeit, blattreiter } from './teile.mjs'
import { Stimmkorrektur } from '../kern/stimme.mjs'
import { MAX_DAUER, spitzen, zuschnitt } from '../kern/zuschnitt.mjs'
import { PPQN } from '../kern/uhr.mjs'
import { stelle } from '../geraete/klangwerk.mjs'

const TOENE = ['C', 'Des', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H']
const prozent = (x) => Math.round(x * 100) + ' %'
const note = (x) => TOENE[Math.round(x) % 12] + (Math.floor(Math.round(x) / 12) - 1)
const ms = (x) => (x > 0 ? '+' : '') + x + ' ms'

function auswahl(id, name, liste, tu) {
	return h('select', { id, 'aria-label': name, onchange: (e) => tu(e.target.value) },
		Object.entries(liste).map(([value, text]) => h('option', { value, text })))
}

function frage(titel, text, aktion, tu) {
	const d = dialog(titel, h('p', { text }), [
		taster({ name: 'Abbrechen', tu: () => d.close() }),
		taster({ name: aktion, tu: () => { d.close(); tu() } }),
	])
}

export class BandAnsicht {
	constructor(S) {
		this.S = S
		this.ruhe = matchMedia('(prefers-reduced-motion: reduce)')
		this.scharf = 0
		this.aktiv = false
		this.hoere = false
		this.fein = 0
		this.auswahl = 'stimme'
		this.werte = { grundton: 0, leiter: 'dur', staerke: 1, tempo_ms: 35, mix: 1 }
		this.wellen = new WeakMap()
		this.e = h('div.bandansicht', { 'data-seite': 'stimme' }, this.stimmfeld(), this.bandfeld())
		this.neu()
	}

	// Beide Hälften tragen dieselben Reiter, zu sehen ist immer nur ein Paar.
	reiter() { const r = blattreiter('Stimme oder Band', { stimme: ['Stimme', 'mikro'], band: ['Band 4', 'band'] }, (k) => { this.e.dataset.seite = k; this.alleReiter.forEach((x) => x.zeige(k)) }); (this.alleReiter ||= []).push(r); return r }

	stimmfeld() {
		const w = this.werte
		this.mikroTaste = taster({ id: 'stimme-mikro', name: 'Mikrofon an', schild: 'Mikrofon an', zeichen: 'mikro', art: 'mikrotaste', tu: () => this.mikrofon() })
		this.mithoeren = taster({ id: 'stimme-mithoeren', name: 'Mithören', schild: 'Mithören', zeichen: 'ohr', schalter: true, tu: () => {
			this.hoere = !this.hoere
			stelle(this.mikro.mithoeren.gain, this.hoere ? 1 : 0, this.S.werk.ctx)
			this.mithoeren.setze(this.hoere)
		} })
		this.mithoeren.setAttribute('aria-describedby', 'stimme-kopfhoerer')
		this.pegel = pegelleiste(() => this.mikro?.pegel() || 0, 'Mikrofonpegel')
		this.ist = h('b', { text: '–' }); this.soll = h('b', { text: '–' })
		this.zeiger = h('i', { hidden: true })
		this.abstand = h('span', { text: '–' })
		const toene = TOENE.map((ton) => ({ Des: 'Des / Cis', As: 'As / Gis' })[ton] || ton)
		this.grundton = auswahl('stimme-grundton', 'Grundton', toene, (x) => { w.grundton = Number(x); this.sende() })
		this.leiter = auswahl('stimme-leiter', 'Leiter', { dur: 'Dur', moll: 'Moll', pentatonik: 'Pentatonik', chromatisch: 'Chromatisch' }, (x) => { w.leiter = x; this.sende() })
		const tonart = ['a', 'b'].map((n) => taster({ id: 'stimme-tonart-' + n, name: 'Tonart von Rille ' + n.toUpperCase() + ' übernehmen',
			schild: 'Rille ' + n.toUpperCase(), tu: () => this.uebernehmen(n) }))
		const regler = (key, name, max = 1, zeige = prozent) => knopf({
			id: 'stimme-' + key, name, min: 0, max, grund: w[key], zeige, schritt: max === 1 ? 0.01 : 1,
			tu: (x) => { w[key] = x; this.sende() },
		})
		const tune = taster({ id: 'stimme-tonhilfe', name: 'Tonhilfe', schild: 'Tonhilfe', zeichen: 'zauber', art: 'tune', schalter: true, tu: () => {
			this.aktiv = !this.aktiv; tune.setze(this.aktiv); this.sende()
		} })
		// Anfänger sehen Mikrofon, Mithören und Tonhilfe. Tonart und Feinheiten liegen einen Tipp weiter.
		const mehr = taster({ id: 'stimme-mehr', name: 'Tonart und Feinheiten zeigen', schild: 'Mehr', zeichen: 'regler', art: 'stimmemehr', schalter: true, tu: () => mehr.setze(feld.classList.toggle('mehr-regler')) })
		const feld = h('section.band-stimme', { 'aria-label': 'Stimme' },
			h('header', {}, h('h2', { text: 'Stimme' }), this.reiter(), mehr, tune),
			h('div.band-eingang', {}, this.pegel, h('div', {},
				h('div.band-reihe', {}, this.mikroTaste, this.mithoeren),
				h('small', { id: 'stimme-kopfhoerer', text: 'Zum Mithören Kopfhörer aufsetzen. Sonst kann es pfeifen.' }))),
			h('div.band-ton', {}, h('div', {}, 'Gesungen', this.ist), h('div', {}, 'Zielton', this.soll),
				h('div.band-skala', { 'aria-hidden': 'true' }, this.zeiger),
				h('small', {}, 'Zu tief'), this.abstand, h('small', {}, 'Zu hoch')),
			h('div.band-reihe.feinheit', {}, h('label', {}, 'Grundton', this.grundton), h('label', {}, 'Leiter', this.leiter)),
			h('div.band-reihe.feinheit', {}, h('span', { text: 'Tonart von' }), tonart),
			h('div.band-regler.feinheit', {}, regler('staerke', 'Stärke'), regler('tempo_ms', 'Tempo', 200, (x) => x + ' ms'), regler('mix', 'Mischung')),
			h('small.feinheit', { text: 'Tempo von 0 ms (Roboter) bis 200 ms (natürlich).' }))
		return feld
	}

	uebernehmen(n) {
		const r = this.S.rillen[n], name = r.tonart?.name || ''
		const [ton, art] = name.split('-')
		const grundton = TOENE.indexOf(({ cis: 'Des', gis: 'As' })[ton] || ton.charAt(0).toUpperCase() + ton.slice(1))
		// Beim Plattenwechsel ist bis zur neuen Analyse noch die vorige Tonart gesetzt.
		if (r.titel === null || r.wellen === null || grundton < 0 || !['Dur', 'Moll'].includes(art)) return sage('Auf dieser Rille ist noch keine Tonart erkannt.')
		this.werte.grundton = grundton; this.werte.leiter = art.toLowerCase()
		this.grundton.value = String(grundton); this.leiter.value = this.werte.leiter
		this.sende(); sage(name + ' übernommen.')
	}

	sende() {
		// Eine gewählte Tonart wirkt: Sie bleibt auch in der einfachen Ansicht zu sehen.
		this.grundton.classList.toggle('verstellt', this.werte.grundton !== 0 || this.werte.leiter !== 'dur')
		this.mikro?.stimme.port.postMessage({ setze: { ...this.werte, mix: this.aktiv ? this.werte.mix : 0 } })
	}

	tonZeigen(anzeige) {
		const { ist, soll, sicher } = anzeige || {}
		const klar = sicher > 0 && Number.isFinite(ist) && Number.isFinite(soll)
		this.ist.textContent = klar ? note(ist) : '–'
		this.soll.textContent = klar ? note(soll) : '–'
		this.zeiger.hidden = !klar
		const cent = Math.round((ist - soll) * 100)
		this.abstand.textContent = klar ? (cent > 0 ? '+' : '') + cent + ' Cent' : '–'
		if (klar) this.zeiger.style.left = (50 + Math.max(-48, Math.min(48, cent / 2))) + '%'
	}

	// Auch angelernte MIDI-Tasten dürfen keine verdeckte Aufnahme starten.
	sichtbar() {
		return !document.hidden && !this.e.closest('[hidden], [inert]') && this.e.getClientRects().length > 0
	}

	async mikrofon() {
		if (this.mikro) return this.mikroAus()
		if (this.anfrage || !this.sichtbar()) return
		const anfrage = this.anfrage = {}
		this.schalter()
		try {
			const mikro = await this.S.werk.mikrofon()
			// Auch eine erst nach dem Seitenwechsel erteilte Freigabe sofort zurückgeben.
			if (anfrage.abbruch || !this.sichtbar()) return mikro.aus()
			this.mikro = mikro
			mikro.stimme.port.onmessage = ({ data }) => this.tonZeigen(data.anzeige)
			for (const spur of mikro.strom.getTracks()) spur.addEventListener('ended', () => {
				if (this.mikro !== mikro) return
				this.mikroAus(); sage('Das Mikrofon wurde getrennt.', 'fehler')
			}, { once: true })
			this.sende()
		} catch (e) {
			if (anfrage.abbruch) return
			this.mikroAus()
			const abgelehnt = ['NotAllowedError', 'SecurityError'].includes(e.name)
			sage(abgelehnt ? 'Mikrofon gesperrt. Erlaube den Zugriff im Browser.' :
				e.name === 'NotFoundError' ? 'Kein Mikrofon gefunden. Schließ eins an.' : 'Mikrofon nicht verfügbar. Prüfe Anschluss und Freigabe.', 'fehler')
		} finally {
			this.anfrage = null; this.schalter()
		}
	}

	mikroAus() {
		const m = this.mikro
		if (!m) return
		if (this.lauf?.quelle === 'stimme') this.stopp()
		this.mikro = null; this.hoere = false
		m.stimme.port.onmessage = null
		m.aus()
		this.tonZeigen(); this.schalter()
	}

	bandfeld() {
		this.spulen = h('canvas.band-spulen', { 'aria-hidden': 'true' })
		this.zaehler = h('span.band-zeit', { text: '0:00,0', role: 'timer', 'aria-label': 'Bandzählwerk' })
		this.status = h('span.band-status', { role: 'status' })
		this.quelle = auswahl('band-quelle', 'Aufnahmequelle', { stimme: 'Stimme', a: 'Rille A', b: 'Rille B', summe: 'Gesamtmischung' }, (x) => { this.auswahl = x })
		this.feinregler = knopf({ id: 'band-fein', name: 'Feinausgleich', schild: 'Fein', min: -200, max: 200, schritt: 1, grund: 0,
			zeige: ms, tu: (x) => { this.fein = x } })
		this.aufnahme = taster({ id: 'band-aufnahme', name: 'Aufnehmen', schild: 'Aufnehmen', zeichen: 'aufnahme', art: 'band-rec', tu: () => this.aufnehmen() })
		this.start = taster({ id: 'band-spielen', name: 'Abspielen', schild: 'Abspielen', zeichen: 'an', tu: () => this.los(false) })
		this.halt = taster({ id: 'band-stopp', name: 'Stopp', schild: 'Stopp', zeichen: 'halt', tu: () => this.stopp() })
		this.spuren = this.S.projekt.band.map((_, n) => this.spur(n))
		return h('section.band-geraet', { 'aria-label': 'Band 4' },
			h('header', {}, h('h2', { text: 'Band 4' }), this.reiter(), this.status, this.zaehler),
			h('div.band-laufwerk', {}, this.spulen,
				h('div.band-transport', {}, h('div.band-reihe', {}, this.start, this.halt, this.aufnahme),
					h('small', { text: 'Tipp bei einer Spur auf „Bereit“ und dann auf „Aufnehmen“. Maximal 6 Minuten.' }))),
			h('div.band-einstellungen', {}, h('label', {}, 'Aufnahmequelle', this.quelle), this.feinregler,
				h('small', { text: 'Spur zu spät? Dreh „Fein“ ins Plus. Gilt ab der nächsten Aufnahme.' })),
			this.spuren.map((s) => s.e),
			h('small', { text: 'Pan verteilt den Ton nach links oder rechts. Änderungen hörst du beim nächsten Start.' }))
	}

	spur(n) {
		const { S } = this, name = 'Spur ' + (n + 1), id = 'band-' + (n + 1) + '-'
		const aktuell = () => S.projekt.band[n]
		const scharf = taster({ id: id + 'scharf', name: name + ' bereit zum Aufnehmen', schild: 'Bereit', zeichen: 'aufnahme', schalter: true, art: 'band-scharf',
			tu: () => { this.scharf = this.scharf === n ? -1 : n; this.schalter() } })
		const stumm = taster({ id: id + 'stumm', name: name + ' stumm', schild: 'Stumm', zeichen: 'stumm', schalter: true, tu: () => {
			const b = aktuell(); b.stumm = !b.stumm; stumm.setze(b.stumm); S.geaendert()
		} })
		const dreh = (key, schild, min, grund, zeige) => knopf({
			id: id + key, name: (key === 'laut' ? 'Lautstärke' : schild) + ' ' + name, schild, min, max: 1, grund,
			schritt: 0.01, raste: 0, zeige, tu: (x) => { aktuell()[key] = x }, fertig: () => S.geaendert(),
		})
		const laut = dreh('laut', 'Laut', 0, 0.8, prozent)
		const pan = dreh('pan', 'Pan', -1, 0, (x) => x ? (x < 0 ? 'L ' : 'R ') + Math.round(Math.abs(x) * 100) : 'Mitte')
		const welle = h('canvas.band-welle', { role: 'img' }), dauer = h('span')
		const loeschen = taster({ id: id + 'loeschen', name: name + ' löschen', schild: 'Löschen', zeichen: 'muell', tu: () => {
			const b = aktuell()
			frage(name + ' löschen?', 'Die Aufnahme verschwindet von dieser Spur.', 'Löschen', () => {
				if (b !== aktuell() || this.lauf) return
				b.ton = null; b.start = 0; S.geaendert(); this.zeigeSpuren()
			})
		} })
		const e = h('div.band-spur', { role: 'group', 'aria-label': name },
			h('div.band-kopf', {}, h('strong', { text: name }), dauer), welle, scharf, laut, pan, stumm, loeschen)
		return { e, scharf, stumm, laut, pan, welle, dauer, loeschen }
	}

	zeigeSpuren() {
		const { projekt, klaenge } = this.S
		this.dauer = 0
		this.spuren.forEach((s, n) => {
			const b = projekt.band[n], sample = b.ton && klaenge.samples.get(b.ton.id)
			s.laut.setze(b.laut); s.pan.setze(b.pan); s.stumm.setze(b.stumm)
			if (sample && !this.wellen.has(sample)) this.wellen.set(sample, spitzen(sample, 1200))
			s.daten = sample && this.wellen.get(sample)
			s.dauer.textContent = sample ? zeit(sample.l.length / sample.rate) : b.ton ? 'Fehlt' : 'Leer'
			s.welle.setAttribute('aria-label', 'Wellenform Spur ' + (n + 1) + ', ' + s.dauer.textContent)
			s.welle.neu = true
			if (sample && !b.stumm) this.dauer = Math.max(this.dauer, b.start + sample.l.length / sample.rate)
		})
		this.schalter()
	}

	schalter() {
		const l = this.lauf, besetzt = !!l
		this.mikroTaste.disabled = !!this.anfrage
		const text = this.mikro ? 'Mikrofon aus' : this.anfrage ? 'Freigabe …' : 'Mikrofon an'
		beschrifte(this.mikroTaste, 'mikro', text); this.mikroTaste.classList.toggle('an', !!this.mikro); this.mikroTaste.setAttribute('aria-label', text); this.mikroTaste.title = text
		this.mithoeren.disabled = !this.mikro; this.mithoeren.setze(this.hoere)
		this.start.disabled = this.quelle.disabled = besetzt
		this.aufnahme.disabled = besetzt || this.scharf < 0
		this.aufnahme.setze(l?.aufnahme && !l.stoppt)
		this.halt.disabled = !besetzt || !!l.stoppt
		this.spuren.forEach((s, n) => {
			s.scharf.disabled = besetzt; s.scharf.setze(this.scharf === n)
			s.loeschen.disabled = besetzt || !this.S.projekt.band[n].ton
		})
		this.stand()
	}

	stand() {
		const l = this.lauf
		let text = this.S.projekt.lied.length ? 'Mit Lied' : 'Frei'
		if (l) {
			const rest = l.ab - this.S.werk.ctx.currentTime
			if (l.stoppt) text = 'Stopp …'
			else if (rest > 0 && l.lied && l.aufnahme) text = 'Einzählen ' + Math.min(4, Math.ceil(rest * this.S.klotz.uhr.jeSekunde / PPQN))
			else text = l.aufnahme ? 'Aufnahme · Spur ' + (l.n + 1) : 'Wiedergabe'
		}
		if (this.status.textContent !== text) this.status.textContent = text
	}

	aufnehmen() {
		const n = this.scharf, b = this.S.projekt.band[n]
		if (!b || this.lauf) return
		if (!b.ton) return this.los(true)
		frage('Spur ' + (n + 1) + ' überspielen?', 'Die neue Aufnahme ersetzt die alte.', 'Überspielen', () => {
			if (this.S.projekt.band[this.scharf] === b) this.los(true)
		})
	}

	los(aufnahme) {
		const { werk, projekt, klotz, rillen } = this.S, { ctx } = werk
		if (this.lauf || !this.sichtbar()) return
		let lied = projekt.lied.length > 0
		const quelle = aufnahme ? this.auswahl : null
		if (quelle === 'stimme' && !this.mikro) return sage('Schalte zuerst das Mikrofon an.')
		if ((quelle === 'a' || quelle === 'b') && !rillen[quelle].motor) return sage('Starte zuerst Rille ' + quelle.toUpperCase() + ' am Pult.')
		if (!aufnahme && !lied && !this.dauer) return sage('Noch keine hörbare Spur. Nimm zuerst etwas auf.')
		if (klotz.laeuft) klotz.stopp()
		// Über den eigenen Beat singen soll sofort gehen, auch wenn noch kein Lied gebaut ist.
		const s = projekt.sequenzen[klotz.seq]
		if (aufnahme && !lied && !this.dauer && (s.ereignisse.length || s.bass.length)) {
			projekt.lied.push({ seq: klotz.seq, mal: Math.max(1, Math.round(16 / s.takte)) }); lied = true
			this.S.geaendert(); this.S.ansichten.klotz.neu(); sage('Dein Beat läuft mit, 16 Takte lang. Unter „Lied“ kannst du das ändern.')
		}
		const l = this.lauf = { projekt, aufnahme, n: this.scharf, quelle, lied, modus: klotz.modus, klick: klotz.klick, ab: ctx.currentTime + 0.08 }
		try {
			const ziel = aufnahme ? projekt.band[l.n] : null
			// bandStart liest den Stand synchron. Die alte Aufnahme darf beim Überspielen
			// weder zu hören sein noch über die Gesamtmischung auf sich selbst landen.
			const stumm = ziel?.stumm
			if (ziel) ziel.stumm = true
			try {
				if (lied) {
					klotz.modus = 'lied'
					if (aufnahme) klotz.klick = true
					klotz.start({ einzaehlen: aufnahme })
					l.ab = klotz.uhr.zeit(0)
				} else klotz.bandStart(l.ab)
			} finally {
				if (ziel) ziel.stumm = stumm
			}
			l.beiStopp = () => { if (!klotz.laeuft) this.stopp() }
			klotz.addEventListener('lauf', l.beiStopp)
			if (aufnahme) {
				let eingang = quelle === 'summe' ? werk.haupt : rillen[quelle]?.knoten
				l.ausgleich = this.fein / 1000
				if (quelle === 'stimme') {
					// Der Zwischenknoten bleibt bis zum letzten Aufnahmeblock verbunden,
					// auch wenn mikro.aus() den Ausgang der Stimme sofort trennt.
					l.stimme = this.mikro.stimme
					eingang = l.bruecke = ctx.createGain()
					l.stimme.connect(eingang)
					const verzug = new Stimmkorrektur(ctx.sampleRate).verzoegerung
					l.ausgleich += (ctx.outputLatency || 0) + (ctx.baseLatency || 0) + verzug / ctx.sampleRate
				}
				l.mitschnitt = werk.mitschneiden(eingang, { ab: l.ab, hoechstens: MAX_DAUER })
				l.mitschnitt.ende.then((daten) => this.fertig(l, daten))
			}
			this.schalter()
		} catch {
			this.aufraeumen(l)
			this.lauf = null; this.schalter()
			sage('Das Band konnte nicht starten. Prüfe die Quelle.', 'fehler')
		}
	}

	aufraeumen(l) {
		const { klotz } = this.S
		l.stoppt = true
		if (l.beiStopp) klotz.removeEventListener('lauf', l.beiStopp)
		if (l.lied) {
			if (klotz.laeuft) klotz.stopp()
			klotz.klick = l.klick; klotz.modus = l.modus
		} else {
			for (const s of klotz.bandStimmen || []) s.ende(this.S.werk.ctx.currentTime)
			klotz.bandStimmen = null
		}
		if (l.stimme && l.stimme === this.mikro?.stimme) l.stimme.disconnect(l.bruecke)
	}

	stopp() {
		const l = this.lauf
		if (!l || l.stoppt) return
		l.mitschnitt?.stopp()
		this.aufraeumen(l)
		if (!l.mitschnitt) this.lauf = null
		this.schalter()
	}

	async fertig(l, daten) {
		if (!l.stoppt) this.aufraeumen(l)
		if (this.lauf !== l) return
		this.schalter()
		try {
			if (this.S.projekt !== l.projekt || !daten.l.length) return
			// Die Stimme kommt mono aus dem Worklet. Ein Kanal genügt im Speicher.
			const schnitt = zuschnitt(l.stimme ? { ...daten, r: null } : daten, l.ausgleich)
			if (schnitt.l.length < 3) return sage('Die Aufnahme war zu kurz.')
			const name = 'Spur ' + (l.n + 1)
			const ton = await this.S.neuesSample({ ...schnitt, name })
			if (this.lauf !== l || this.S.projekt !== l.projekt) return
			const b = l.projekt.band[l.n]
			b.ton = ton; b.start = 0
			this.S.geaendert()
			sage(name + ' aufgenommen.')
		} catch (e) {
			const voll = e.name === 'QuotaExceededError' || e instanceof RangeError || /Speicher voll/i.test(e.message)
			sage(voll ? 'Speicher voll. Mach Platz für die Aufnahme.' : 'Aufnahme konnte nicht gespeichert werden.', 'fehler')
		} finally {
			if (this.lauf === l) { this.lauf = null; this.zeigeSpuren() }
		}
	}

	neu() {
		this.stopp(); this.lauf = null
		this.zeigeSpuren()
	}

	verlassen() {
		if (this.anfrage) this.anfrage.abbruch = true
		this.stopp(); this.mikroAus()
	}

	male() {
		this.pegel.male()
		const l = this.lauf, t = l ? Math.max(0, this.S.werk.ctx.currentTime - l.ab) : 0
		if (l && !l.stoppt && (l.aufnahme ? t >= MAX_DAUER : !l.lied && t >= this.dauer)) this.stopp()
		this.stand()
		const wert = zeit(t) + ',' + Math.floor(t * 10) % 10
		if (wert !== this.zaehler.textContent) this.zaehler.textContent = wert
		this.maleSpulen(this.ruhe.matches ? 0 : t)
		for (const s of this.spuren) this.maleWelle(s)
	}

	maleWelle({ welle, daten }) {
		const [g, b, k] = flaeche(welle)
		if (!b || !welle.neu) return
		welle.neu = false
		g.clearRect(0, 0, b, k)
		g.fillStyle = '#ffffff40'; g.fillRect(0, k / 2, b, 1)
		if (!daten) return
		g.fillStyle = '#c9b6ff'
		for (let x = 0; x < b; x++) {
			let p = 0
			for (let i = Math.floor(x * daten.length / b); i < (x + 1) * daten.length / b; i++) p = Math.max(p, daten[i])
			const y = Math.min(1, p) * k / 2
			g.fillRect(x, k / 2 - y, 1, 2 * y)
		}
	}

	maleSpulen(t) {
		const c = this.spulen, [g, b, k] = flaeche(c)
		if (!b || (!c.neu && c.stand === t)) return
		c.neu = false; c.stand = t
		const r = Math.min(k * 0.42, b * 0.23)
		const scheibe = (x, y, radius, farbe) => {
			g.fillStyle = farbe; g.beginPath(); g.arc(x, y, radius, 0, 2 * Math.PI); g.fill()
		}
		g.clearRect(0, 0, b, k)
		g.fillStyle = '#7c6a92'; g.fillRect(b / 4, k / 2 + r - 2, b / 2, 2)
		for (const seite of [1, 3]) {
			g.save(); g.translate(b * seite / 4, k / 2); g.rotate(t * 3)
			scheibe(0, 0, r, '#d8d0e4'); scheibe(0, 0, r * 0.91, '#2a2138')
			scheibe(0, 0, r * 0.75, '#b9adca')
			for (let i = 0; i < 6; i++) {
				scheibe(0, -r * 0.48, r * 0.17, '#17121f')
				g.rotate(Math.PI / 3)
			}
			scheibe(0, 0, r * 0.25, '#2a2138'); scheibe(0, 0, r * 0.11, '#b9adca')
			g.fillStyle = '#fff'; g.fillRect(-2, -r, 4, r * 0.3)
			g.restore()
		}
	}
}
