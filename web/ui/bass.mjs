// Säure: Die Lage verschiebt den Ausschnitt und die Spieltasten.
// Der Oktavregler dagegen verstimmt den Synthesizer selbst.
import { h, knopf, taster, lernen, blattreiter } from './teile.mjs'
import { BASS } from '../kern/projekt.mjs'
import { entswinge, TAKT, quantisiere } from '../kern/uhr.mjs'
import { SCHRITT, LEITERN, VORLAGEN, einsetzen, erfinde, vorlage } from '../kern/basslinien.mjs'

const TOENE = ['C', 'Cis', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H']
const TASTEN = 'awsedftgzhuj'
const tonname = (n) => TOENE[n % 12] + (Math.floor(n / 12) - 1)
const reihe = (anzahl, f) => Array.from({ length: anzahl }, (_, i) => f(i))
const prozent = (x) => Math.round(x * 100) + ' %'
const namen = {
	welle: 'Welle', cutoff: 'Filter', resonanz: 'Resonanz', huelle: 'Hüllkurve', abfall: 'Abfall',
	akzent: 'Akzent', zerre: 'Zerre', oktave: 'Oktave', laut: 'Lautstärke',
}

function auswahl(name, paare, start, wechseln) {
	const feld = h('select', { onchange: () => wechseln(feld.value) },
		paare.map(([value, text]) => h('option', { value, textContent: text })))
	feld.value = start
	return h('label', {}, name, feld)
}

export class BassAnsicht {
	constructor(S) {
		this.S = S
		this.takt = 0
		this.lage = 36
		this.grundton = 0
		this.leiter = 'moll'
		this.dichte = 0.55
		this.muster = VORLAGEN[0].id
		this.regler = {}
		this.anzeige = h('span.bass-lauf')
		this.zaehler = h('output.bass-takt')
		this.zurueck = taster({ id: 'bass-zurueck', name: 'Voriger Takt', zeichen: 'an', art: 'gespiegelt', tu: () => this.blaettern(-1) })
		this.vor = taster({ id: 'bass-vor', name: 'Nächster Takt', zeichen: 'an', tu: () => this.blaettern(1) })
		const reiter = blattreiter('Teile des Basses', { noten: ['Noten', 'noten'], klang: ['Klang', 'klang'], spielen: ['Spielen', 'tasten'] }, (k) => { this.e.dataset.seite = k })
		this.e = h('section.bass', { 'data-seite': 'noten', 'aria-label': 'Säure, Bass-Synthesizer' },
			h('header.bass-kopf', {}, h('strong', { text: 'Säure' }), h('span.untertitel', { text: 'Bass-Synthesizer' }), reiter, this.anzeige),
			h('div.bass-regler', {}, Object.keys(BASS).map((name) => this.reglerBauen(name))),
			h('div.bass-spielen', {}, this.tonwahl(), this.klaviatur()),
			h('div.bass-werkzeuge', {},
				h('div.bass-blaettern', {}, this.zurueck, this.zaehler, this.vor),
				h('span', { text: 'Tippen setzt oder löscht. Zieh nach rechts für längere Töne.' }),
				h('span.bass-wischen', { text: 'Wisch auf den Zahlen, um das Raster zu verschieben.' })),
			this.rolle(),
			h('div.bass-hilfe', { text: 'Pfeile zum Bewegen, Leertaste zum Setzen. Umschalt + ← oder → ändert die Länge.' }),
			this.ideen())
		this.neu()
	}

	get sequenz() { return this.S.projekt.sequenzen[this.S.klotz.seq] }
	get anfang() { return this.takt * TAKT }
	// Der letzte Ausschnitt endet bei C7 (Projektgrenze). Auch dort beginnt die Klaviatur auf C.
	get erstesC() { return Math.ceil(this.lage / 12) * 12 }

	reglerBauen(name) {
		const { S } = this
		const extra = {
			welle: { schritt: 1, zeige: (x) => x ? 'Rechteck' : 'Sägezahn' },
			oktave: { min: -1, schritt: 1, zeige: (x) => x > 0 ? '+1' : String(x) },
		}
		return this.regler[name] = knopf({
			id: 'bass-' + name, name: namen[name], min: 0, max: 1, grund: BASS[name], zeige: prozent, ...extra[name],
			tu: (wert) => { S.projekt.bass[name] = wert; S.klotz.bassSetzen() },
			fertig: () => S.geaendert(),
		})
	}

	tonwahl() {
		const lagen = [12, 24, 36, 48, 60, 72, 73].map((n) => [n, tonname(n) + '–' + tonname(n + 23)])
		return h('div.bass-wahl', {},
			auswahl('Grundton', TOENE.map((t, i) => [i, t]), this.grundton, (x) => { this.grundton = +x; this.zeichnen() }),
			auswahl('Tonleiter', Object.keys(LEITERN).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), this.leiter,
				(x) => { this.leiter = x; this.zeichnen() }),
			auswahl('Lage', lagen, this.lage, (x) => { this.lage = +x; this.zeichnen(); this.sichtbar(this.lage) }))
	}

	ideen() {
		const laden = (wuerfeln) => {
			this.los()
			const optionen = { grundton: this.grundton, leiter: this.leiter, takte: this.sequenz.takte, dichte: this.dichte }
			const noten = wuerfeln ? erfinde(optionen) : vorlage(this.muster, optionen)
			const grund = this.lage + (this.grundton - this.lage % 12 + 12) % 12
			for (const e of noten) e.n += grund - (36 + this.grundton)
			this.aendern(noten)
			this.sichtbar(grund, 0)
		}
		return h('div.bass-ideen', {},
			h('strong', { text: 'Bass in allen Takten ersetzen' }),
			h('div', {}, auswahl('Vorlage', VORLAGEN.map((v) => [v.id, v.name]), this.muster, (x) => { this.muster = x }),
				taster({ id: 'bass-vorlage', name: 'Vorlage laden', schild: 'Vorlage laden', zeichen: 'ordner', tu: () => laden(false) })),
			h('div', {}, auswahl('Dichte', [[0.15, 'Locker'], [0.55, 'Mittel'], [0.9, 'Dicht']], this.dichte, (x) => { this.dichte = +x }),
				taster({ id: 'bass-idee', name: 'Idee würfeln', schild: 'Idee würfeln', zeichen: 'wuerfel', art: 'bass-wurf', tu: () => laden(true) })))
	}

	klaviatur() {
		this.tasten = reihe(12, (i) => {
			const taste = taster({ id: 'bass-taste-' + i, name: TOENE[i], schild: TASTEN[i].toUpperCase(), halten: true,
				tu: (an) => an ? this.spiele(i) : this.los(i) })
			taste.addEventListener('lostpointercapture', () => this.los(i))
			return taste
		})
		const klavier = h('div.bass-klavier', { role: 'group', 'aria-label': 'Spieltastatur' }, this.tasten)
		// Nur in der sichtbaren Ansicht spielen. Eingabefelder behalten ihre Tasten.
		document.addEventListener('keydown', (x) => {
			const i = TASTEN.indexOf(x.key.toLowerCase())
			if (i < 0 || x.defaultPrevented || !this.e.getClientRects().length || lernen.an || x.ctrlKey || x.altKey || x.metaKey ||
				x.target.closest('input, textarea, select, dialog, [contenteditable]')) return
			x.preventDefault(); x.stopPropagation()
			if (!x.repeat) this.spiele(i)
		})
		// Auch nach Fokuswechsel oder mit inzwischen gedrückter Strg-Taste loslassen.
		document.addEventListener('keyup', (x) => this.los(TASTEN.indexOf(x.key.toLowerCase())), true)
		window.addEventListener('blur', () => this.los())
		return klavier
	}

	spiele(i) {
		this.los()
		const k = this.S.klotz, n = this.erstesC + i, tick = k.tick
		k.bass.port.postMessage({ an: { note: n, velo: 85, gleiten: false, zeit: k.ctx.currentTime } })
		this.tasten[i].classList.add('klingt')
		this.ton = { i }
		if (!k.aufnahme || !k.laeuft || tick < 0) return
		const t = quantisiere(entswinge(tick, this.S.projekt.swing), SCHRITT, k.laenge)
		const note = { n, t, d: SCHRITT, v: 85, gleiten: false }
		this.ton = { i, note, tick, sequenz: this.sequenz }
		this.takt = Math.floor(t / TAKT)
		this.sequenz.bass = einsetzen(this.sequenz.bass, note)
		this.zeichnen()
		this.sichtbar(n, (t % TAKT) / SCHRITT)
	}

	los(i) {
		const ton = this.ton
		if (!ton || (i != null && i !== ton.i)) return
		this.ton = null
		this.tasten[ton.i].classList.remove('klingt')
		const k = this.S.klotz
		k.bass.port.postMessage({ aus: { zeit: k.ctx.currentTime } })
		if (!ton.note || ton.sequenz !== this.sequenz || !this.sequenz.bass.includes(ton.note)) return
		const dauer = Math.max(1, Math.round((k.tick - ton.tick) / SCHRITT)) * SCHRITT
		const d = Math.min(dauer, k.laenge - ton.note.t)
		this.aendern(einsetzen(this.sequenz.bass, { ...ton.note, d }))
	}

	aendern(noten) {
		this.sequenz.bass = noten
		this.zeichnen()
		this.S.geaendert()
	}

	blaettern(delta) {
		this.takt = Math.max(0, Math.min(this.sequenz.takte - 1, this.takt + delta))
		this.zeichnen()
	}

	rolle() {
		this.schritte = reihe(16, (s) => h('span', { text: s + 1 }))
		const zeile = (name, felder) => h('div.bass-zeile', {}, h('b', { text: name }), felder)
		const schalter = (name) => reihe(16, (s) => taster({
			id: 'bass-' + name.toLowerCase() + '-' + s, name: name + ', Schritt ' + (s + 1),
			schild: name === 'Akzent' ? '›' : '↗', schalter: true, tu: () => this.schalte(s, name),
		}))
		this.akzente = schalter('Akzent')
		this.gleiten = schalter('Gleiten')
		this.kopf = h('div.bass-kopfzeilen', {},
			zeile('1/16', this.schritte), zeile('Akzent', this.akzente), zeile('Gleiten', this.gleiten))
		this.felder = reihe(24, (i) => {
			const tasten = reihe(16, (s) => h('button', {
				type: 'button', tabIndex: i || s ? -1 : 0,
				onpointerdown: (x) => this.greife(x, i, s),
				onclick: (x) => { if (!x.detail) this.eintragen(i, s, s) },
				onkeydown: (x) => this.bewege(x, i, s),
				onfocus: () => this.fokus(i, s),
			}))
			return { tasten, zeile: zeile('', tasten) }
		})
		this.aktiv = this.felder[0].tasten[0]
		this.raster = h('div.bass-raster', { role: 'group', 'aria-label': 'Bassnoten, ein Takt in Sechzehnteln' },
			this.kopf, this.felder.map((f) => f.zeile).reverse())
		this.raster.addEventListener('pointermove', (x) => this.ziehe(x))
		this.raster.addEventListener('pointerup', (x) => this.ende(x, true))
		this.raster.addEventListener('pointercancel', (x) => this.ende(x, false))
		this.raster.addEventListener('lostpointercapture', (x) => this.ende(x, false))
		return this.raster
	}

	fokus(i, s) {
		this.aktiv.tabIndex = -1
		this.aktiv = this.felder[i].tasten[s]
		this.aktiv.tabIndex = 0
	}

	bewege(x, i, s) {
		const dx = { ArrowLeft: -1, ArrowRight: 1 }[x.key]
		const dy = { ArrowDown: -1, ArrowUp: 1 }[x.key]
		if (!dx && !dy && x.key !== 'Delete') return
		x.preventDefault(); x.stopPropagation()
		const e = this.spalten[s]
		if (x.key === 'Delete') {
			if (e?.n === this.lage + i) this.aendern(this.sequenz.bass.filter((n) => n !== e))
		} else if (x.shiftKey && dx) {
			if (e?.n !== this.lage + i) return
			const d = Math.max(SCHRITT, Math.min(e.d + dx * SCHRITT, this.anfang + TAKT - e.t))
			this.aendern(einsetzen(this.sequenz.bass, { ...e, d }))
		} else {
			const feld = this.felder[i + (dy || 0)]?.tasten[s + (dx || 0)]
			feld?.focus()
		}
	}

	greife(x, i, s) {
		if (x.button || this.zug) return
		const feld = x.currentTarget
		feld.setPointerCapture(x.pointerId)
		this.fokus(i, s)
		this.zug = { id: x.pointerId, i, s, bis: s, feld }
	}

	ziehe(x) {
		const z = this.zug
		if (z?.id !== x.pointerId) return
		z.x = x.clientX
		const b = z.feld.getBoundingClientRect()
		const bis = Math.max(z.s, Math.min(15, z.s + Math.floor((x.clientX - b.left) / b.width)))
		if (bis === z.bis) return
		z.bis = bis
		this.felder[z.i].tasten.forEach((feld, s) => feld.classList.toggle('gezogen', s >= z.s && s <= bis))
	}

	ende(x, setzen) {
		const z = this.zug
		if (z?.id !== x.pointerId) return
		this.zug = null
		for (const feld of this.felder[z.i].tasten) feld.classList.remove('gezogen')
		if (setzen && this.gezeigt === this.sequenz) this.eintragen(z.i, z.s, z.bis)
	}

	eintragen(i, s, bis) {
		const n = this.lage + i, alt = this.spalten[s], t = this.anfang + s * SCHRITT
		const bass = this.sequenz.bass
		if (alt?.n === n && s === bis) return this.aendern(bass.filter((e) => e !== alt))
		const beginn = alt?.n === n ? alt.t : t
		const neu = { n, t: beginn, d: this.anfang + (bis + 1) * SCHRITT - beginn, v: 85, gleiten: false }
		if (alt?.t === beginn) {
			neu.v = alt.v; neu.gleiten = alt.gleiten
			if (s === bis) neu.d = alt.d
		}
		this.aendern(einsetzen(bass, neu))
	}

	schalte(s, name) {
		const e = this.spalten[s]
		if (!e) return
		if (name === 'Akzent') e.v = e.v > 95 ? 85 : 120
		else e.gleiten = !e.gleiten
		this.aendern(this.sequenz.bass)
	}

	sichtbar(n, s) {
		const feld = this.felder[n - this.lage]?.tasten[s ?? 0]
		if (!feld) return
		const b = feld.getBoundingClientRect(), r = this.raster.getBoundingClientRect()
		const oben = r.top + this.kopf.offsetHeight
		if (b.top < oben || b.bottom > r.bottom) this.raster.scrollTop += b.top - (oben + r.bottom) / 2
		if (s != null && (b.left < r.left + this.schritte[0].previousElementSibling.offsetWidth || b.right > r.right)) {
			this.raster.scrollLeft += b.left - r.left - r.width / 2
		}
	}

	zeichnen() {
		const seq = this.sequenz
		this.takt = Math.min(this.takt, seq.takte - 1)
		this.gezeigt = seq
		this.takte = seq.takte
		this.zaehler.textContent = 'Takt ' + (this.takt + 1) + ' / ' + seq.takte
		this.zurueck.disabled = !this.takt
		this.vor.disabled = this.takt + 1 >= seq.takte
		this.spalten = reihe(16, (s) => {
			const t = this.anfang + s * SCHRITT
			const e = seq.bass.find((e) => e.t < t + SCHRITT && e.t + e.d > t)
			const start = e && e.t >= t
			this.akzente[s].disabled = this.gleiten[s].disabled = !start
			this.akzente[s].setze(start && e.v > 95)
			this.gleiten[s].setze(start && e.gleiten)
			const ausserhalb = e && (e.n < this.lage || e.n >= this.lage + 24)
			this.schritte[s].textContent = ausserhalb ? tonname(e.n) : s + 1
			return e
		})
		this.felder.forEach(({ zeile, tasten }, i) => {
			const n = this.lage + i, name = tonname(n), abstand = (n - this.grundton) % 12
			const fremd = !LEITERN[this.leiter].includes(abstand)
			zeile.classList.toggle('fremd', fremd)
			zeile.classList.toggle('grundton', !abstand)
			zeile.firstChild.textContent = name
			if (i < 12) {
				const taste = this.tasten[i], titel = tonname(this.erstesC + i) + ', Taste ' + TASTEN[i].toUpperCase()
				taste.setAttribute('aria-label', titel)
				taste.title = titel
			}
			tasten.forEach((feld, s) => {
				const e = this.spalten[s], belegt = e?.n === n
				const start = belegt && e.t >= this.anfang + s * SCHRITT
				feld.setAttribute('aria-pressed', String(belegt))
				feld.setAttribute('aria-label', name + ', Schritt ' + (s + 1) + (fremd ? ', außerhalb der Tonleiter' : '') +
					(belegt ? start ? ', Länge ' + Math.ceil(e.d / SCHRITT) + ' Sechzehntel' : ', gehalten' : ''))
				feld.classList.toggle('anschlag', start)
			})
		})
		this.position = null
	}

	neu() {
		if (this.zug) this.ende({ pointerId: this.zug.id }, false)
		if (this.ton) { this.ton.note = null; this.los() }
		for (const [name, regler] of Object.entries(this.regler)) regler.setze(this.S.projekt.bass[name])
		this.zeichnen()
		this.ausrichten = true
	}

	male() {
		const k = this.S.klotz
		if (this.gezeigt !== this.sequenz || this.takte !== this.sequenz.takte) this.neu()
		// Auf schmalen Anzeigen auch über den sichtbaren Rand hinaus verlängern.
		const z = this.zug
		if (z?.x != null && z.x >= this.raster.getBoundingClientRect().right - 18) {
			this.raster.scrollLeft += 4
			this.ziehe({ pointerId: z.id, clientX: z.x })
		}
		if (this.ausrichten && this.raster.clientHeight) {
			this.ausrichten = false
			const e = this.spalten.find((e) => e && e.n >= this.lage && e.n < this.lage + 24)
			this.sichtbar(e?.n ?? this.lage)
		}
		const tick = k.tick
		const pos = !k.laeuft ? -2 : tick < 0 ? -1 : Math.floor(tick % k.laenge / SCHRITT)
		if (pos === this.position && this.aufnahme === k.aufnahme) return
		this.position = pos
		this.aufnahme = k.aufnahme
		const takt = Math.floor(pos / 16), schritt = pos % 16
		this.anzeige.textContent = (k.aufnahme ? 'Aufnahme · ' : '') +
			(pos === -2 ? 'Stopp' : pos === -1 ? 'Einzählen' : 'Takt ' + (takt + 1) + ' · Schritt ' + (schritt + 1))
		this.anzeige.classList.toggle('nimmt-auf', k.aufnahme)
		this.schritte.forEach((feld, s) => {
			const an = takt === this.takt && s === schritt
			if (an) feld.setAttribute('aria-current', 'step')
			else feld.removeAttribute('aria-current')
		})
	}
}
