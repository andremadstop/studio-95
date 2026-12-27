// Klotz 16: Pads zum Anfassen, dazu vier Seiten: Raster, Klang, Schneiden, Lied.
import { flaeche, h, knopf, sage, svg, taster } from './teile.mjs'
import { ZU_ART, klangart, zeichen } from './zeichen.mjs'
import { KITS } from '../kern/trommeln.mjs'
import { bit12 } from '../kern/band.mjs'
import { BAENKE, RASTER, neueSequenz, neuesPad, schnitte } from '../kern/projekt.mjs'
import { TAKT, liedplan } from '../kern/uhr.mjs'
import { SCHRITTE, formen, punkt, zaehlzeit } from '../kern/kreis.mjs'

// Unten links ist Pad 1, wie bei den alten Pad-Samplern. Die Tasten liegen genauso, einmal für die linke und einmal für die rechte Hand.
const TASTEN = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'Digit1', 'Digit2', 'Digit3', 'Digit4']
const RECHTS = ['KeyM', 'Comma', 'Period', 'Slash', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
// Ziffernblock: 1 bis 9 liegen wie die Pads, der Daumen auf der 0 spielt Pad 1 mit.
const ZIFFERN = { Numpad0: 0, Numpad1: 0, Numpad2: 1, Numpad3: 2, NumpadEnter: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, NumpadAdd: 7, Numpad7: 8, Numpad8: 9, Numpad9: 10, NumpadSubtract: 11, NumpadDivide: 13, NumpadMultiply: 14 }
const padZu = (code) => ZIFFERN[code] ?? Math.max(TASTEN.indexOf(code), RECHTS.indexOf(code))
const AUFSCHRIFT_RECHTS = ['M', ',', '.', '-', 'J', 'K', 'L', 'Ö', 'U', 'I', 'O', 'P', '7', '8', '9', '0']
const AUFSCHRIFT = ['Y', 'X', 'C', 'V', 'A', 'S', 'D', 'F', 'Q', 'W', 'E', 'R', '1', '2', '3', '4']
const LAGE = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3]
const SEITEN = { pads: 'Pads', raster: 'Raster', klang: 'Klang', schneiden: 'Schneiden', lied: 'Lied' }
const hundert = (x) => Math.round(x * 100) + ' %'

export class KlotzAnsicht {
	constructor(S) {
		this.S = S
		this.bank = 0; this.pad = 0; this.takt = 0; this.seite = 'pads'; this.stufen = false; this.kreis = false // Raster oder Kreis: zwei Bilder desselben Takts
		this.takte = []; this.griffe = new Map() // was gerade gehalten wird: Finger, Taste oder MIDI-Note → Pad
		this.lcd1 = h('span'); this.lcd2 = h('span'); this.lcd3 = h('span')
		this.pads = LAGE.map((n) => this.padElement(n))
		this.baenke = BAENKE.map((b, i) => taster({ id: 'klotz-bank-' + b, name: 'Bank ' + b, schild: b, art: 'bank', schalter: true, tu: () => { this.bank = i; this.waehle(i * 16 + this.pad % 16) } }))
		const wieder = taster({ id: 'klotz-repeat', name: 'Note Repeat', schild: 'Repeat', zeichen: 'schleife', art: 'klein', schalter: true, hilfe: 'Gehaltene Pads wiederholen sich im eingestellten Raster', tu: () => { const k = S.klotz; k.wiederholen = k.wiederholen ? 0 : k.raster || 24; wieder.setze(k.wiederholen); if (k.wiederholen && !k.laeuft) sage('Drück auf Start und halte dann ein Pad.') } })
		const stufen = taster({ id: 'klotz-stufen', name: '16 Tonhöhen', schild: '16 Töne', zeichen: 'tasten', art: 'klein', schalter: true, hilfe: 'Alle 16 Pads spielen den gewählten Klang in verschiedenen Tonhöhen', tu: () => { this.stufen = !this.stufen; stufen.setze(this.stufen); this.zeigePads() } })
		const voll = taster({ id: 'klotz-voll', name: 'Volle Kraft', schild: 'Voll', zeichen: 'laut', art: 'klein', schalter: true, hilfe: 'Jeder Schlag gleich laut. Sonst gilt: oben am Pad laut, unten leise', tu: () => { this.voll = !this.voll; voll.setze(this.voll) } })
		this.reiter = Object.entries(SEITEN).map(([k, n]) => taster({ name: n, schild: n, zeichen: k, art: 'reiter', schalter: true, tu: () => { this.seite = k; this.zeigeSeite() } }))
		this.blatt = h('div.blatt')
		this.sequenzen = Array.from({ length: 8 }, (_, i) => taster({ name: `Sequenz ${i + 1}`, schild: String(i + 1), art: 'seqtaste', schalter: true, tu: () => this.setzeSequenz(i) }))
		this.e = h('div.klotz', {},
			h('div.klotz-links', {}, h('div.lcd', { role: 'status' }, this.lcd1, this.lcd2, this.lcd3), h('nav.zeile', { 'aria-label': 'Seiten' }, this.reiter), h('div.seqfeld', { role: 'group', 'aria-label': 'Sequenzen' }, h('span.schild', { text: 'Sequenz' }), this.sequenzen), this.blatt),
			h('div.klotz-rechts', {}, h('div.zeile.bankzeile', {}, this.baenke, h('span.luft'), wieder, stufen, voll), h('div.padfeld', { role: 'group', 'aria-label': 'Pads' }, this.pads)))
		S.klotz.addEventListener('pad', (x) => { const e = this.pads.find((p) => p.nr + this.bank * 16 === x.detail.n); if (e) { e.classList.add('blitz'); clearTimeout(e.uhr); e.uhr = setTimeout(() => e.classList.remove('blitz'), 90) } })
		S.klotz.addEventListener('noten', () => { this.rasterNeu = true })
		S.klotz.addEventListener('fertig', () => { this.rasterNeu = true; S.geaendert() })
		this.neu()
	}

	get p() { return this.S.projekt.pads[this.pad] }
	get s() { return this.S.projekt.sequenzen[this.S.klotz.seq] }

	padElement(n) {
		const name = h('span.padname'), bild = h('span.padbild'), e = h('button.pad', { type: 'button' }, bild, h('kbd', {}, h('span', { text: AUFSCHRIFT[n] }), h('span', { text: AUFSCHRIFT_RECHTS[n] })), name)
		e.nr = n; e.name_ = name; e.bild_ = bild
		const los = (x) => { e.classList.remove('unten'); this.los('z' + x.pointerId) }
		e.addEventListener('pointerdown', (x) => {
			if (x.button) return
			x.preventDefault(); e.setPointerCapture(x.pointerId); e.classList.add('unten')
			const r = e.getBoundingClientRect(), druck = x.pointerType === 'pen' && x.pressure ? x.pressure : 1 - (x.clientY - r.top) / r.height
			this.schlag(n, this.voll ? 120 : Math.round(55 + 72 * Math.max(0, Math.min(1, druck * 1.25))), 'z' + x.pointerId)
		})
		e.addEventListener('pointerup', los); e.addEventListener('pointercancel', los); e.addEventListener('lostpointercapture', los)
		e.addEventListener('keydown', (x) => { if (x.key === 'Enter' && !x.repeat) { x.preventDefault(); this.schlag(n, 110, 'enter' + n) } }); e.addEventListener('keyup', (x) => { if (x.key === 'Enter') this.los('enter' + n) }); e.addEventListener('blur', () => this.los('enter' + n))
		return e
	}

	schlag(n, velo, griff) {
		this.los(griff)
		const k = this.S.klotz
		if (this.stufen) { const p = { ...this.p, stimmung: this.p.stimmung + n - 4 }; this.griffe.set(griff, { stimme: p.art !== 'schlag' && k.spiele(this.pad, velo, undefined, null, p) }); if (p.art === 'schlag') k.spiele(this.pad, velo, undefined, null, p); return }
		const nr = this.bank * 16 + n
		if (nr !== this.pad) this.waehle(nr)
		if (this.haelt(nr)) k.loslassen(nr) // Zweite Hand auf demselben Pad: neu anschlagen
		k.druecken(nr, velo); this.griffe.set(griff, { nr })
		this.S.ereignis?.('pad')
	}
	// Losgelassen wird, was angeschlagen wurde, auch wenn inzwischen Bank oder Modus gewechselt haben.
	los(griff) {
		const g = this.griffe.get(griff); if (!g) return
		this.griffe.delete(griff)
		if (g.stimme) g.stimme.ende(this.S.werk.ctx.currentTime, 0.01)
		else if (g.nr !== undefined && !this.haelt(g.nr)) this.S.klotz.loslassen(g.nr)
	}
	haelt(nr) { return [...this.griffe.values()].some((g) => g.nr === nr) }
	allesLos() { for (const g of [...this.griffe.keys()]) this.los(g); for (const e of this.pads) e.classList.remove('unten') }
	verlassen() { this.allesLos(); if (this.anfrage) this.anfrage.abbruch = true; this.mitschnitt?.stopp() }

	taste(x, an) {
		const n = padZu(x.code)
		if (!an) this.los(x.code)
		if (n < 0 || (x.code === 'NumpadEnter' && x.target.closest?.('.pad')) || x.ctrlKey || x.metaKey || x.altKey) return false
		if (an && !x.repeat) this.schlag(n, x.shiftKey ? 70 : 110, x.code)
		return true
	}

	waehle(nr) { this.pad = nr; this.bank = Math.floor(nr / 16); this.zeigePads(); if (!['pads', 'raster', 'lied'].includes(this.seite)) this.zeigeSeite(); else this.rasterNeu = true }
	neu() { this.takt = Math.min(this.takt, this.s.takte - 1); this.pad = Math.min(63, this.pad); this.zeigePads(); this.zeigeSeite() }

	zeigePads() {
		const { klaenge, projekt } = this.S
		this.baenke.forEach((b, i) => b.setze(i === this.bank))
		for (const e of this.pads) {
			const nr = this.bank * 16 + e.nr, name = this.stufen ? (e.nr - 4 > 0 ? '+' : '') + (e.nr - 4) : klaenge.name(projekt.pads[nr].ton)
			const ton = projekt.pads[this.stufen ? this.pad : nr].ton, art = klangart(ton, klaenge.name(ton)) // „16 Töne“: überall der gewählte Klang
			if (e.dataset.art !== art) { e.dataset.art = art; e.bild_.replaceChildren(zeichen(ZU_ART[art] || art)) }
			e.name_.textContent = name; e.classList.toggle('gewaehlt', nr === this.pad); e.classList.toggle('leer', !ton)
			e.setAttribute('aria-label', `Pad ${BAENKE[this.bank]}${e.nr + 1}: ${name}`)
		}
	}

	zeigeSeite() {
		this.reiter.forEach((r, i) => r.setze(Object.keys(SEITEN)[i] === this.seite)); this.e.dataset.seite = this.seite
		this.sequenzen.forEach((t, i) => { const s = this.S.projekt.sequenzen[i]; t.setze(i === this.S.klotz.seq); t.classList.toggle('leer', !s.ereignisse.length && !s.bass.length) })
		this.takte = []; this.zellen = null
		this.blatt.replaceChildren(this['seite_' + this.seite]())
	}

	setzeSequenz(i) { this.S.klotz.seq = i; this.takt = 0; this.zeigeSeite(); this.S.ansichten.bass?.neu() }

	// ---- Raster: 16 Zeilen je Bank, ein Takt pro Blatt ----
	seite_pads() { return this.seite_raster() } // am großen Schirm liegen Pads und Raster nebeneinander
	seite_raster() {
		const { S } = this, k = S.klotz
		const seqwahl = h('select', { 'aria-label': 'Sequenz', onchange: () => this.setzeSequenz(Number(seqwahl.value)) }, S.projekt.sequenzen.map((x, i) => h('option', { value: i, text: `Sequenz ${i + 1}${x.ereignisse.length || x.bass.length ? ' •' : ''}` })))
		seqwahl.value = k.seq
		const laenge = h('select', { 'aria-label': 'Länge in Takten', onchange: () => { const n = Number(laenge.value); this.s.takte = n; this.s.ereignisse = this.s.ereignisse.filter((e) => e.t < n * TAKT); this.s.bass = this.s.bass.filter((e) => e.t < n * TAKT); this.takt = 0; S.geaendert(); this.zeigeSeite(); S.ansichten.bass?.neu() } }, [1, 2, 4, 8].map((n) => h('option', { value: n, text: n === 1 ? '1 Takt' : n + ' Takte' })))
		laenge.value = this.s.takte
		const raster = h('select', { 'aria-label': 'Raster für Aufnahme und Repeat', onchange: () => { k.raster = Number(raster.value); if (k.wiederholen) k.wiederholen = k.raster || 24 } }, Object.entries(RASTER).map(([n, w]) => h('option', { value: w, text: n === 'frei' ? 'Raster frei' : 'Raster ' + n })))
		raster.value = k.raster
		const blaetter = h('div.zeile', {}, Array.from({ length: this.s.takte }, (_, i) => { const t = taster({ name: `Takt ${i + 1}`, schild: String(i + 1), art: 'klein blattnr', schalter: true, tu: () => { this.takt = i; this.zeigeSeite() } }); t.setze(i === this.takt); return t }))
		const kopie = taster({ name: 'Sequenz in die nächste freie kopieren', schild: 'Kopieren', zeichen: 'kopieren', art: 'klein', tu: () => { const frei = S.projekt.sequenzen.findIndex((x) => !x.ereignisse.length && !x.bass.length); if (frei < 0) return sage('Alle acht Sequenzen sind belegt.'); S.projekt.sequenzen[frei] = structuredClone(this.s); k.seq = frei; S.geaendert(); this.zeigeSeite(); S.ansichten.bass?.neu(); sage(`Kopiert in Sequenz ${frei + 1}.`) } })
		const leeren = taster({ name: 'Sequenz leeren', schild: 'Leeren', zeichen: 'muell', art: 'klein', tu: () => { S.projekt.sequenzen[k.seq] = Object.assign(neueSequenz(), { takte: this.s.takte }); S.geaendert(); this.zeigeSeite(); S.ansichten.bass?.neu(); sage('Geleert. Mit ↶ kommt alles zurück.') } })
		const form = taster({ name: 'Takt als Kreis zeigen', schild: 'Kreis', zeichen: 'kreis', art: 'klein kreisknopf', schalter: true, hilfe: 'Derselbe Takt als Kreis: Schläge werden zu Formen', tu: () => { this.kreis = !this.kreis; this.zeigeSeite() } }); form.setze(this.kreis)
		const feld = this.kreis ? this.kreisfeld() : this.rasterfeld()
		return h('div.seite-raster', {}, h('div.zeile.werkzeug', {}, seqwahl, laenge, raster, kopie, leeren), h('div.zeile', {}, form, h('span.schild', { text: 'Takt' }), blaetter, feld.knopf, h('span.hinweis', { text: feld.hinweis })), feld.e)
	}

	rasterfeld() {
		const { S } = this, k = S.klotz
		// Auf flachen Schirmen passen acht Zeilen, die so groß sind, dass ein Finger sie trifft.
		const haelfte = taster({ name: 'Andere acht Pads zeigen', art: 'klein haelfte', tu: () => { this.unten = !this.unten; stelle() } })
		this.zellen = Array.from({ length: 16 }, () => [])
		const tafel = h('div.raster', { role: 'grid', 'aria-label': `Raster Takt ${this.takt + 1}` })
		for (let z = 0; z < 16; z++) {
			const zeile = h('div.rasterzeile', { role: 'row' }), nr = () => this.bank * 16 + z
			const kopf = h('button.zeilenkopf', { type: 'button', onclick: () => { this.waehle(nr()); k.spiele(nr(), 100) } })
			const stumm = this.stummknopf(nr)
			zeile.append(kopf, stumm); this.zellen[z].kopf = kopf; this.zellen[z].stumm = stumm
			for (let i = 0; i < 16; i++) { const c = h('button.zelle' + (i % 4 ? '' : '.eins'), { type: 'button', role: 'gridcell', tabIndex: z || i ? -1 : 0 }); c.z = z; c.i = i; this.zellen[z].push(c); zeile.append(c) }
			tafel.append(zeile)
		}
		const stelle = () => { tafel.classList.toggle('unten', !!this.unten); haelfte.textContent = this.unten ? 'Pads 9–16' : 'Pads 1–8' }
		stelle(); this.malen(tafel)
		this.rasterNeu = true; this.schritt = -1
		this.takte.push(() => {
			if (this.rasterNeu) { this.rasterNeu = false; this.zeigeZellen() }
			const t = this.stelle(), i = t < 0 ? -1 : Math.floor(t / 24)
			if (i !== this.schritt) { for (const z of this.zellen) { z[this.schritt]?.classList.remove('jetzt'); z[i]?.classList.add('jetzt') } this.schritt = i }
		})
		return { e: h('div.rasterrahmen', {}, tafel), knopf: haelfte, hinweis: 'Tippen setzt einen Schlag. Noch einmal: leise. Dann: weg.' }
	}

	// ---- Kreis: derselbe Takt rund. Links wählt man den Klang, auf dem Ring setzt man ihn. ----
	kreisfeld() {
		const { S } = this, k = S.klotz, ruhig = matchMedia('(prefers-reduced-motion: reduce)')
		const koepfe = Array.from({ length: 16 }, (_, z) => {
			const nr = () => this.bank * 16 + z
			const kopf = h('button.zeilenkopf', { type: 'button', onclick: () => { this.waehle(nr()); k.spiele(nr(), 100); S.ereignis?.('klang') } }), stumm = this.stummknopf(nr)
			return { kopf, stumm, e: h('div.kreiszeile', {}, kopf, stumm) }
		})
		const bild = svg('g'), zeiger = svg('line', { x1: 50, y1: 50, x2: 50, y2: 17, class: 'zeiger' })
		const punkte = Array.from({ length: SCHRITTE }, (_, i) => {
			const [x, y] = punkt(i, 42), e = h('button.kreispunkt' + (i % 4 ? '' : '.eins'), { type: 'button', tabIndex: i ? -1 : 0, onclick: () => { const v = this.naechster(this.pad, i); this.setzeZelle(this.pad, i, v); if (v && !k.laeuft) k.spiele(this.pad, v); S.geaendert(); S.ereignis?.('raster') } }, h('span', { text: zaehlzeit(i) }))
			e.style.left = x + '%'; e.style.top = y + '%'
			return e
		})
		const ring = h('div.kreis', { role: 'group', 'aria-label': `Kreis Takt ${this.takt + 1}` }, svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, svg('circle', { cx: 50, cy: 50, r: 42, class: 'bahn' }), bild, zeiger, svg('circle', { cx: 50, cy: 50, r: 1.4, class: 'nabe' })), punkte)
		ring.addEventListener('keydown', (x) => {
			const i = punkte.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[x.key]
			if (i < 0 || !d) return
			x.preventDefault(); x.stopPropagation(); const n = punkte[(i + d + SCHRITTE) % SCHRITTE]; punkte[i].tabIndex = -1; n.tabIndex = 0; n.focus()
		})
		let male = [], schritt = -1
		const zeige = () => {
			const { klaenge, projekt } = S, werte = koepfe.map((_, z) => Array.from({ length: SCHRITTE }, (_, i) => this.staerke(this.bank * 16 + z, i))), namen = koepfe.map((_, z) => klaenge.name(projekt.pads[this.bank * 16 + z].ton))
			koepfe.forEach(({ kopf, stumm, e }, z) => {
				const nr = this.bank * 16 + z, da = werte[z].some(Boolean)
				kopf.textContent = `${z + 1} ${namen[z]}`; e.dataset.art = klangart(projekt.pads[nr].ton, namen[z]); kopf.classList.toggle('gewaehlt', nr === this.pad); e.classList.toggle('spielt', da)
				kopf.setAttribute('aria-pressed', String(nr === this.pad)); stumm.setAttribute('aria-pressed', String(k.stumm.has(nr))); stumm.setAttribute('aria-label', `${namen[z]} stumm`)
			})
			const ich = this.pad % 16
			punkte.forEach((e, i) => {
				const v = werte[ich][i]
				e.dataset.art = koepfe[ich].e.dataset.art; e.classList.toggle('an', v > 0); e.classList.toggle('leise', v > 0 && v < 80)
				e.setAttribute('aria-label', `${namen[ich]}, Schlag ${zaehlzeit(i)}: ${v ? (v < 80 ? 'leise' : 'an') : 'aus'}`)
			})
			// Der gewählte Klang liegt obenauf, damit seine Form nie verdeckt ist.
			const f = formen(werte).sort((a, b) => (a.z === ich) - (b.z === ich)); male = []
			bild.replaceChildren(...f.map((x) => {
				const kugeln = x.punkte.map(([cx, cy], n) => { const c = svg('circle', { cx, cy, r: x.leise ? 1.1 : 1.6 }); (male[x.schritte[n]] ||= []).push(c); return c })
				return svg('g', { class: `form${x.leise ? ' leise' : ''}${x.z === ich ? ' gewaehlt' : ''}${k.stumm.has(this.bank * 16 + x.z) ? ' still' : ''}`, 'data-art': koepfe[x.z].e.dataset.art },
					...(x.punkte.length > 1 ? [svg(x.punkte.length > 2 ? 'polygon' : 'polyline', { points: x.punkte.map((p) => p.map((w) => w.toFixed(2)).join(',')).join(' ') })] : []), ...kugeln)
			}))
			for (const c of male[schritt] || []) c.classList.add('jetzt') // die neuen Kugeln kennen die Stelle noch nicht
		}
		this.rasterNeu = true
		this.takte.push(() => {
			if (this.rasterNeu) { this.rasterNeu = false; zeige() }
			const t = this.stelle(), i = t < 0 ? -1 : Math.floor(t / 24)
			if (t >= 0) { const [x, y] = punkt(ruhig.matches ? i : t / 24, 33); zeiger.setAttribute('x2', x); zeiger.setAttribute('y2', y) }
			if (i === schritt) return
			zeiger.classList.toggle('da', i >= 0)
			for (const [n, an] of [[schritt, false], [i, true]]) { punkte[n]?.classList.toggle('jetzt', an); for (const c of male[n] || []) c.classList.toggle('jetzt', an) }
			schritt = i
		})
		return { e: h('div.kreisfeld', {}, h('div.kreiswahl', { role: 'group', 'aria-label': 'Klang wählen' }, koepfe.map((x) => x.e)), h('div.kreisplatz', {}, ring)), knopf: null, hinweis: 'Klang wählen, dann auf den Kreis tippen. Vier gleichmäßige Schläge werden zur Raute.' }
	}

	stummknopf(nr) { const k = this.S.klotz; return h('button.stumm', { type: 'button', text: 'M', 'aria-pressed': 'false', onclick: () => { if (k.stumm.has(nr())) k.stumm.delete(nr()); else k.stumm.add(nr()); this.rasterNeu = true } }) }
	// Wo der Beat im gezeigten Takt gerade steht, sonst -1.
	stelle() { const k = this.S.klotz, t = k.laeuft && k.modus === 'sequenz' && k.tick >= 0 ? k.tick % k.laenge : -1; return t < 0 || Math.floor(t / TAKT) !== this.takt ? -1 : t % TAKT }
	staerke(pad, i) { return Math.max(0, ...this.zellTreffer(pad, i).map((e) => e.v)) }
	naechster(pad, i) { const v = this.staerke(pad, i); return v === 0 ? 105 : v >= 80 ? 60 : 0 } // an, leise, weg

	zellTreffer(pad, i) { const a = this.takt * TAKT + i * 24; return this.s.ereignisse.filter((e) => e.pad === pad && e.t >= a - 6 && e.t < a + 18) }

	zeigeZellen() {
		const { klaenge, projekt, klotz } = this.S
		this.zellen.forEach((zeile, z) => {
			const nr = this.bank * 16 + z, name = klaenge.name(projekt.pads[nr].ton)
			zeile.kopf.textContent = `${z + 1} ${name}`; zeile.kopf.parentNode.dataset.art = klangart(projekt.pads[nr].ton, name); zeile.kopf.classList.toggle('gewaehlt', nr === this.pad)
			zeile.stumm.setAttribute('aria-pressed', String(klotz.stumm.has(nr))); zeile.stumm.setAttribute('aria-label', `${name} stumm`)
			zeile.forEach((c, i) => {
				const e = this.zellTreffer(nr, i), v = this.staerke(nr, i)
				c.classList.toggle('an', v > 0); c.classList.toggle('leise', v > 0 && v < 80); c.classList.toggle('daneben', e.some((x) => (x.t % 24) !== 0))
				c.setAttribute('aria-label', `${name}, Schritt ${i + 1}: ${v ? (v < 80 ? 'leise' : 'an') : 'aus'}`)
			})
		})
	}

	setzeZelle(pad, i, v) {
		const weg = new Set(this.zellTreffer(pad, i)), t = this.takt * TAKT + i * 24
		this.s.ereignisse = this.s.ereignisse.filter((e) => !weg.has(e))
		if (v) this.s.ereignisse.push({ t, pad, v, d: 24 })
		this.rasterNeu = true
	}

	// Mit dem Finger über das Raster malen: Die erste Zelle entscheidet, was alle weiteren tun.
	malen(tafel) {
		let zug = null
		const zelle = (x) => { const e = document.elementFromPoint(x.clientX, x.clientY); return e?.classList.contains('zelle') ? e : null }
		const tu = (c) => { if (!c || zug.da.has(c)) return; zug.da.add(c); this.setzeZelle(this.bank * 16 + c.z, c.i, zug.v) }
		const beginne = (c) => this.naechster(this.bank * 16 + c.z, c.i)
		tafel.addEventListener('pointerdown', (x) => {
			const c = zelle(x); if (!c || x.button) return
			x.preventDefault(); tafel.setPointerCapture(x.pointerId); c.focus({ preventScroll: true })
			zug = { v: beginne(c), da: new Set(), id: x.pointerId }; tu(c)
			if (zug.v && !this.S.klotz.laeuft) this.S.klotz.spiele(this.bank * 16 + c.z, zug.v)
		})
		tafel.addEventListener('pointermove', (x) => { if (zug?.id === x.pointerId) tu(zelle(x)) })
		const los = () => { if (zug) { zug = null; this.S.geaendert(); this.S.ereignis?.('raster') } }
		tafel.addEventListener('pointerup', los); tafel.addEventListener('pointercancel', los)
		tafel.addEventListener('keydown', (x) => {
			const c = document.activeElement; if (!c.classList.contains('zelle')) return
			const [dz, di] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[x.key] || []
			if (dz !== undefined) { x.preventDefault(); x.stopPropagation(); const n = this.zellen[Math.max(0, Math.min(15, c.z + dz))][Math.max(0, Math.min(15, c.i + di))]; c.tabIndex = -1; n.tabIndex = 0; n.focus() }
			if (x.key === ' ' || x.key === 'Enter') { x.preventDefault(); x.stopPropagation(); this.setzeZelle(this.bank * 16 + c.z, c.i, beginne(c)); this.S.geaendert() }
		})
	}

	// ---- Klang: alles, was ein Pad ausmacht ----
	seite_klang() {
		const { S } = this, p = this.p, n = this.pad
		const dreh = (was, schild, min, max, grund, zeige, extra = {}) => knopf({ id: 'pad-' + was, name: schild + ' des Pads', schild, min, max, grund, wert: p[was], zeige, tu: (x) => { this.S.projekt.pads[n][was] = x }, fertig: () => S.geaendert(), ...extra })
		const kits = h('select', { 'aria-label': 'Klang aus den Kits', onchange: () => { const [kit, klang] = kits.value.split('/'); if (!klang) return; S.projekt.pads[n].ton = { art: 'kit', kit, klang }; S.projekt.pads[n].von = 0; S.projekt.pads[n].bis = 1; S.geaendert(); this.zeigePads(); this.zeigeSeite(); S.klotz.spiele(n) } }, h('option', { value: '', text: p.ton?.art === 'sample' ? 'Eigenes Sample' : 'Klang wählen' }), KITS.map((k) => h('optgroup', { label: k.name }, k.klaenge.map((x) => h('option', { value: `${k.id}/${x.id}`, text: x.name })))))
		if (p.ton?.art === 'kit') kits.value = `${p.ton.kit}/${p.ton.klang}`
		const bank = h('select', { 'aria-label': 'Ganzes Kit in diese Bank laden', onchange: () => { const k = KITS.find((x) => x.id === bank.value); if (!k) return; k.klaenge.forEach((x, i) => { S.projekt.pads[this.bank * 16 + i] = Object.assign(neuesPad({ art: 'kit', kit: k.id, klang: x.id }), x.choke ? { choke: 1 } : {}) }); S.geaendert(); this.neu(); sage(`${k.name} liegt in Bank ${BAENKE[this.bank]}.`) } }, h('option', { value: '', text: `Ganzes Kit in Bank ${BAENKE[this.bank]}` }), KITS.map((k) => h('option', { value: k.id, text: k.name })))
		const art = h('select', { 'aria-label': 'Spielweise', onchange: () => { S.projekt.pads[n].art = art.value; S.geaendert() } }, [['schlag', 'Ganz abspielen'], ['halten', 'Nur solange gedrückt'], ['schleife', 'Schleife, solange gedrückt']].map(([w, t]) => h('option', { value: w, text: t })))
		art.value = p.art
		const choke = h('select', { 'aria-label': 'Abschneide-Gruppe', title: 'Pads derselben Gruppe schneiden sich gegenseitig ab, wie offene und geschlossene Hi-Hat', onchange: () => { S.projekt.pads[n].choke = Number(choke.value); S.geaendert() } }, Array.from({ length: 9 }, (_, i) => h('option', { value: i, text: i ? 'Gruppe ' + i : 'Keine Gruppe' })))
		choke.value = p.choke
		const rueck = taster({ name: 'Rückwärts', art: 'klein', schalter: true, tu: () => { const q = S.projekt.pads[n]; q.rueck = !q.rueck; rueck.setze(q.rueck); S.geaendert(); S.klotz.spiele(n) } }); rueck.setze(p.rueck)
		const alt = taster({ name: '12-Bit-Klang', schild: '12 Bit', art: 'klein', hilfe: 'Rechnet den Klang auf 12 Bit und 26 Kilohertz herunter, wie die Sampler von damals', tu: async () => {
			const b = S.klaenge.hole(S.projekt.pads[n].ton, S.werk.ctx.sampleRate); if (!b) return
			const f = (d) => bit12(d, b.sampleRate), l = f(b.getChannelData(0)), r = b.numberOfChannels > 1 ? f(b.getChannelData(1)) : null
			S.projekt.pads[n].ton = await S.neuesSample({ l, r, rate: b.sampleRate, name: (S.klaenge.name(S.projekt.pads[n].ton) + ' 12 Bit').slice(0, 60) }); S.geaendert(); this.neu(); S.klotz.spiele(n)
		} })
		const pegel = h('div.regler', {}, dreh('laut', 'Laut', 0, 1, 0.8, hundert), dreh('pan', 'Seite', -1, 1, 0, (x) => (Math.abs(x) < 0.03 ? 'Mitte' : (x < 0 ? 'L ' : 'R ') + Math.round(Math.abs(x) * 100)), { raste: 0 }), dreh('stimmung', 'Ton', -24, 24, 0, (x) => (x > 0 ? '+' : '') + x, { schritt: 1, raste: 0 }), dreh('filter', 'Filter', 0, 1, 1, hundert), dreh('an', 'Einblenden', 0.001, 1, 0.001, (x) => Math.round(x * 1000) + ' ms'), dreh('aus', 'Ausklang', 0.02, 1, 1, hundert), dreh('echo', 'Echo', 0, 1, 0, hundert), dreh('hall', 'Hall', 0, 1, 0, hundert))
		return h('div.seite-klang', {}, h('div.zeile.werkzeug', {}, kits, bank), pegel, h('div.zeile.werkzeug', {}, art, choke, rueck, alt))
	}

	// ---- Schneiden: aufnehmen, kürzen, in Stücke teilen ----
	seite_schneiden() {
		const { S } = this, n = this.pad, p = this.p, b = S.klaenge.hole(p.ton, S.werk.ctx.sampleRate)
		const mikro = taster({ name: 'Mit dem Mikrofon aufs Pad aufnehmen', schild: 'Mikrofon', zeichen: 'mikro', art: 'klein samplen aufnahmetaste', schalter: true, tu: () => this.mikrofon(mikro, n) })
		mikro.setze(!!this.mitschnitt)
		const ein = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: () => { const f = ein.files[0]; ein.value = ''; if (f) S.dateiAufsPad(f, n) } })
		const quellen = h('div.zeile.werkzeug', {}, taster({ name: 'Von Rille A aufs Pad', schild: 'Von Rille A', zeichen: 'platten', art: 'klein samplen lade-a', tu: () => S.aufsPad(S.rillen.a, n) }), taster({ name: 'Von Rille B aufs Pad', schild: 'Von Rille B', zeichen: 'platten', art: 'klein samplen lade-b', tu: () => S.aufsPad(S.rillen.b, n) }), mikro, taster({ name: 'Datei aufs Pad laden', schild: 'Datei', zeichen: 'datei', art: 'klein', tu: () => ein.click() }), ein)
		if (!b) return h('div.seite-schneiden', {}, quellen, h('p.leer', { text: 'Dieses Pad ist leer. Hol dir einen Klang von der Platte, mit dem Mikrofon oder aus einer Datei.' }))
		const c = h('canvas.schnittbild', { tabIndex: 0, role: 'img', 'aria-label': 'Wellenform des Pads. Ziehen verschiebt Anfang oder Ende.' }), d = b.getChannelData(0)
		let griff = null, bild = null
		const ort = (x) => { const r = c.getBoundingClientRect(); return Math.max(0, Math.min(1, (x.clientX - r.left) / r.width)) }
		c.addEventListener('pointerdown', (x) => { x.preventDefault(); c.setPointerCapture(x.pointerId); const o = ort(x); griff = Math.abs(o - p.von) < Math.abs(o - p.bis) ? 'von' : 'bis'; zieh(o) })
		c.addEventListener('pointermove', (x) => griff && zieh(ort(x)))
		c.addEventListener('pointerup', () => { if (griff) { griff = null; S.geaendert(); S.klotz.spiele(n) } })
		const zieh = (o) => { if (griff === 'von') p.von = Math.min(o, p.bis - 0.001); else p.bis = Math.max(o, p.von + 0.001) }
		this.takte.push(() => {
			const [g, w, hoehe] = flaeche(c); if (!w) return
			if (c.neu || !bild) { c.neu = false; bild = Array.from({ length: Math.floor(w) }, (_, x) => { let s = 0; for (let i = Math.floor(x / w * d.length), z = Math.floor((x + 1) / w * d.length); i < z; i += 1 + (d.length > 4e5)) s = Math.max(s, Math.abs(d[i])); return s }) }
			g.fillStyle = '#0d0a12'; g.fillRect(0, 0, w, hoehe)
			bild.forEach((s, x) => { g.fillStyle = x / w >= p.von && x / w <= p.bis ? '#fff' : '#6d6480'; g.fillRect(x, hoehe / 2 - s * hoehe * 0.47, 1, Math.max(1, s * hoehe * 0.94)) })
			if (this.vorschau) { g.fillStyle = '#3fd6c6'; for (const s of this.vorschau) g.fillRect(s * w, 0, 1, hoehe) }
			for (const s of [p.von, p.bis]) { g.fillStyle = '#ffd23f'; g.fillRect(s * w - 1.5, 0, 3, hoehe) }
		})
		this.vorschau = null
		const wie = h('select', { 'aria-label': 'Wie zerschneiden' }, [['anschlag', 'An den Schlägen'], ['4', 'In 4 Teile'], ['8', 'In 8 Teile'], ['16', 'In 16 Teile']].map(([w, t]) => h('option', { value: w, text: t })))
		const rechne = () => { const von = Math.floor(p.von * d.length), bis = Math.ceil(p.bis * d.length), s = wie.value === 'anschlag' ? schnitte(d.subarray(von, bis), b.sampleRate, { art: 'anschlag', empfindlich: 0.6 }) : schnitte(d, b.sampleRate, { teile: Number(wie.value) }); return s.map((x) => p.von + x * (p.bis - p.von)) }
		wie.addEventListener('change', () => { this.vorschau = rechne() })
		const los = taster({ name: 'Zerschneiden und auf Pads verteilen', schild: 'Auf Pads verteilen', art: 'haupt', tu: async () => {
			const s = rechne(), teile = s.length - 1; let ziel = Array.from({ length: 4 }, (_, i) => i).find((i) => i !== Math.floor(n / 16) && S.projekt.pads.slice(i * 16, i * 16 + 16).every((x) => !x.ton || x.ton.art === 'kit') && !S.projekt.sequenzen.some((q) => q.ereignisse.some((e) => Math.floor(e.pad / 16) === i))) 
			if (ziel === undefined && !(await S.frage(`Keine Bank ist frei. Die Stücke ersetzen die ersten ${teile} Pads in Bank ${BAENKE[Math.floor(n / 16)]}.`, 'Ersetzen'))) return
			ziel ??= Math.floor(n / 16)
			for (let i = 0; i < teile; i++) S.projekt.pads[ziel * 16 + i] = Object.assign(neuesPad({ ...p.ton }), { von: s[i], bis: Math.max(s[i] + 0.0005, s[i + 1]), choke: 8, laut: p.laut })
			S.geaendert(); this.waehle(ziel * 16); sage(`${teile} Stücke liegen in Bank ${BAENKE[ziel]}. Spiel sie in neuer Reihenfolge.`); S.ereignis?.('chop')
		} })
		return h('div.seite-schneiden', {}, quellen, c, h('div.zeile.werkzeug', {}, wie, los, taster({ name: 'Auswahl anhören', schild: 'Anhören', art: 'klein', tu: () => S.klotz.spiele(n) }), taster({ name: 'Ganzen Klang wählen', schild: 'Alles', art: 'klein', tu: () => { p.von = 0; p.bis = 1; S.geaendert() } })))
	}

	async mikrofon(t, n) {
		const { S } = this, SEKUNDEN = 20
		if (this.mitschnitt) { this.mitschnitt.stopp(); return }
		if (this.anfrage) return
		const anfrage = this.anfrage = {}, projekt = S.projekt.id
		let m, frist
		try {
			m = await S.werk.mikrofon()
			// Die Erlaubnis kann kommen, wenn längst eine andere Ansicht offen ist.
			if (anfrage.abbruch || document.hidden) return
			t.setze(true); sage('Aufnahme läuft, höchstens 20 Sekunden. Noch einmal drücken beendet sie.')
			this.mitschnitt = S.werk.mitschneiden(m.stimme, { hoechstens: SEKUNDEN })
			// Echte Uhr: Hält das Gerät den Ton an, zählt die Aufnahme selbst nicht weiter.
			frist = setTimeout(() => { this.mitschnitt?.stopp(); m.aus() }, (SEKUNDEN + 2) * 1000)
			const d = await this.mitschnitt.ende
			m.aus(); this.mitschnitt = null
			if (S.projekt.id !== projekt) return sage('Die Aufnahme gehörte zum vorigen Projekt und wurde verworfen.')
			await S.legeAufPad(n, { l: d.l, r: null, rate: d.rate, name: 'Aufnahme' })
		} catch (e) {
			sage(e.name === 'NotAllowedError' ? 'Das Mikrofon ist nicht erlaubt. Du kannst es im Browser neben der Adresse freigeben.' : e.name === 'NotFoundError' ? 'Ich finde kein Mikrofon.' : 'Die Aufnahme hat nicht geklappt.', 'fehler')
		} finally { clearTimeout(frist); m?.aus(); this.mitschnitt = this.anfrage = null; t.setze(false) }
	}

	// ---- Lied: Sequenzen hintereinander ----
	seite_lied() {
		const { S } = this, L = S.projekt.lied
		const zeile = (x, i) => {
			const seq = h('select', { 'aria-label': `Abschnitt ${i + 1}: Sequenz`, onchange: () => { x.seq = Number(seq.value); fertig() } }, S.projekt.sequenzen.map((q, k) => h('option', { value: k, text: `Sequenz ${k + 1} (${q.takte} T)` }))); seq.value = x.seq
			const mal = h('select', { 'aria-label': `Abschnitt ${i + 1}: Wiederholungen`, onchange: () => { x.mal = Number(mal.value); fertig() } }, [1, 2, 3, 4, 6, 8, 12, 16].map((k) => h('option', { value: k, text: k + ' mal' }))); mal.value = x.mal
			return h('li', {}, h('b', { text: String(i + 1) }), seq, mal, taster({ name: `Abschnitt ${i + 1} nach oben`, schild: '↑', art: 'klein rund', tu: () => { if (i) { [L[i - 1], L[i]] = [L[i], L[i - 1]]; fertig() } } }), taster({ name: `Abschnitt ${i + 1} löschen`, schild: '×', art: 'klein rund', tu: () => { L.splice(i, 1); fertig() } }))
		}
		const fertig = () => { S.geaendert(); this.zeigeSeite() }
		const s = liedplan(L, S.projekt.sequenzen).laenge * 60 / S.projekt.bpm / 96
		const spielen = taster({ name: 'Lied abspielen', art: 'haupt', tu: () => { if (!L.length) return sage('Füge zuerst einen Abschnitt hinzu.'); S.klotz.stopp(); S.klotz.modus = 'lied'; S.klotz.start() } })
		return h('div.seite-lied', {}, h('p.hinweis', { text: L.length ? `Das Lied dauert ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} Minuten.` : 'Bau dein Lied aus Sequenzen: Anfang, Strophe, Refrain, Schluss.' }), h('ol.lied', {}, L.map(zeile)),
			h('div.zeile.werkzeug', {}, taster({ name: 'Abschnitt anfügen', art: 'klein', tu: () => { if (L.length >= 64) return; L.push({ seq: S.klotz.seq, mal: 2 }); fertig() } }), spielen, taster({ name: 'Als WAV speichern', art: 'klein', tu: () => S.exportieren() })))
	}

	male() {
		const { S } = this, k = S.klotz, t = k.laeuft ? k.tick : 0
		const stelle = t < 0 ? `EINZAEHLER ${Math.floor(t / 96) + 5}` : `${k.modus === 'lied' ? 'LIED' : 'SEQ ' + (k.seq + 1)}  ${String(Math.floor((k.modus === 'lied' ? t : t % k.laenge) / TAKT) + 1).padStart(2, '0')}.${Math.floor(t % TAKT / 96) + 1}.${String(Math.floor(t % 96)).padStart(2, '0')}`
		this.lcd1.textContent = `PAD ${BAENKE[this.bank]}${String(this.pad % 16 + 1).padStart(2, '0')}  ${S.klaenge.name(this.p.ton).toUpperCase()}`
		this.lcd2.textContent = stelle
		this.lcd3.textContent = `${S.projekt.bpm.toFixed(1)} BPM  SWING ${Math.round(S.projekt.swing)}%  ${k.aufnahme ? '● AUFNAHME' : k.laeuft ? '▶' : '■'}`
		for (const f of this.takte) f()
	}
}
