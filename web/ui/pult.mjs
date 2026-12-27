// DJ-Pult: zwei Rillen, Mischpult, Wellenformen.
import { stufe } from './stufen.mjs'
import { beschrifte, fader, flaeche, h, knopf, pegelleiste, sage, taster, zeit } from './teile.mjs'
import { huelle, zeichen } from './zeichen.mjs'

const UMDREHUNG = 60 / (100 / 3) // Sekunden je Umdrehung bei 33⅓
const PRO_SEKUNDE = 90 // Bildpunkte je Sekunde in der nahen Wellenform
const FARBE = { a: '#ff9142', b: '#4fb4ff' }
const LOOPS = [0.5, 1, 2, 4, 8, 16]
export const HOT = ['#ffd23f', '#3fd6c6', '#ff7ab8', '#a99bff'] // Grün heißt „läuft“ und bleibt den Startknöpfen
const SCHRIFT = 'Archivo, sans-serif'
const prozent = (x) => (x > 0.04 ? '+' : x < -0.04 ? '−' : '±') + Math.abs(x).toFixed(1).replace('.', ',') + ' %'
const plusminus = (x) => (Math.abs(x) < 0.02 ? '0' : (x > 0 ? '+' : '−') + Math.round(Math.abs(x) * 10))

export class Pult {
	constructor(S) {
		this.S = S
		this.takt = []; this.nachher = []; this.reihen = {}; this.enden = { a: [], b: [] }
		this.wellen = h('section.wellenfeld', { 'aria-label': 'Wellenformen' })
		const [a, b] = ['a', 'b'].map((n) => this.rille(n))
		this.e = h('div.pult', {}, this.wellen, a, this.mischpult(), b, h('section.kurzpult', { 'aria-label': 'Platten kurz' }, ['a', 'b'].map((n) => this.kurz(n))))
		for (const f of this.nachher) f()
	}

	// Am Ende des Überblendreglers liegt die Hülle der Platte, zu der er führt.
	ende(n) { const e = h('span.ende.ende-' + n, { 'aria-hidden': 'true' }); this.enden[n].push(e); return e }

	// Anfänger: Genau ein Ding ruft. Welches, folgt aus dem, was gerade zu hören ist.
	rufe() {
		const { rillen, werk } = this.S, { a, b } = rillen, hier = werk.kreuz < 0.5 ? 'a' : 'b', dort = hier === 'a' ? 'b' : 'a', wo = (n, w) => this.e.querySelector(`.rille-${n} ${w}`)
		const los = (n) => rillen[n].titel ? wo(n, '.start') : wo(n, '.plattenwahl')
		let z = null
		if (stufe() === 1 && !werk.fahrt && !this.S.abend.an) {
			if (!a.motor && !b.motor) z = los(rillen[hier].titel || !rillen[dort].titel ? hier : dort)
			else if (a.motor !== b.motor) z = werk.kreuz > 0.35 && werk.kreuz < 0.65 || rillen[hier].motor ? los(a.motor ? 'b' : 'a') : this.kreuzregler
		}
		if (z === this.ruf) return
		this.ruf?.classList.remove('ruf'); z?.classList.add('ruf'); this.ruf = z
	}

	rille(n) {
		const { S } = this, r = S.rillen[n], N = n.toUpperCase(), id = (x) => `rille-${n}-${x}`
		const andere = () => S.rillen[n === 'a' ? 'b' : 'a']
		const titel = h('strong', { text: 'Keine Platte' }), wer = h('span', { text: 'Such dir Musik aus' })
		const tempo = h('output.bpm', { text: '–' }), ton = h('span.tonart'), rest = h('span.rest', { text: '0:00' })
		const teller = h('canvas.teller', { role: 'img', 'aria-label': `Plattenteller ${N}. Ziehen dreht die Platte.` })
		const uebersicht = h('canvas.uebersicht', { role: 'img', 'aria-label': `Ganzer Titel auf ${N}. Tippen springt.` })
		const nah = h('canvas.nah', { role: 'img', 'aria-label': `Wellenform ${N}. Ziehen dreht die Platte.` })
		this.wellen.append(nah)

		const pitchwert = h('output.pitchwert', { text: '±0,0 %' })
		const pitch = fader({ id: id('pitch'), name: `Pitch ${N}`, min: -1, max: 1, grund: 0, raste: 0, umgekehrt: true, sprung: false, zeige: (x) => prozent(x * r.bereich * 100), tu: (x) => r.setzePitch(1 + x * r.bereich) })
		const bereich = taster({ id: id('bereich'), name: `Pitch-Bereich ${N}`, schild: '±8', art: 'klein', hilfe: 'Wie weit der Pitch reicht: 8, 16 oder 50 Prozent', tu: () => {
			r.bereich = { 0.08: 0.16, 0.16: 0.5, 0.5: 0.08 }[r.bereich]
			bereich.textContent = '±' + Math.round(r.bereich * 100)
			r.setzePitch(Math.max(1 - r.bereich, Math.min(1 + r.bereich, r.pitch)))
		} })
		const start = taster({ id: id('start'), name: `Start und Stopp ${N}`, zeichen: 'an', art: 'start', schalter: true, tu: () => (r.titel ? r.start() : sage('Lege zuerst einen Titel auf.')) })
		const cue = taster({ id: id('cue'), name: `Cue ${N}`, schild: 'Cue', zeichen: 'cue', art: 'cue', hilfe: 'Platte steht: Startpunkt merken. Platte läuft: zurück zum Startpunkt', tu: () => {
			if (!r.titel) return sage('Lege zuerst einen Titel auf.')
			if (r.motor) r.cueSpringen(); else { r.cueSetzen(); sage('Cue-Punkt gemerkt.') }
		} })
		const gleich = taster({ id: id('gleichlauf'), name: `Gleichlauf ${N}`, schild: 'Gleichlauf', zeichen: 'gleich', art: 'gleich', hilfe: 'Tempo und Schläge an die andere Platte angleichen', tu: () => {
			S.gleichlaufBenutzt = r
			sage(r.gleichlauf(andere()) ? `Rille ${N} läuft jetzt mit der anderen.` : 'Dafür brauchen beide Platten ein erkanntes Tempo.')
		} })
		const schieben = [-1, 1].map((s) => taster({ id: id(s < 0 ? 'bremsen' : 'schieben'), name: s < 0 ? `Platte ${N} bremsen` : `Platte ${N} anschieben`, zeichen: s < 0 ? 'minus' : 'plus', art: 'klein rund', halten: true, hilfe: 'Kurz halten, um die Schläge übereinander zu schieben', tu: (an) => r.sende({ pitch: r.pitch * (an ? 1 + s * 0.025 : 1) }) }))
		const hot = HOT.map((_, i) => taster({ id: id('hotcue' + (i + 1)), name: `Hotcue ${i + 1} ${N}`, schild: String(i + 1), art: 'hot h' + i, hilfe: 'Leer: Stelle merken. Belegt: hinspringen. Umschalt und Klick: löschen', tu: () => {
			if (!r.titel) return sage('Lege zuerst einen Titel auf.')
			if (S.umschalt) { r.hotcues[i] = null; r.melde('cue') } else r.hotcue(i)
		} }))
		const loops = LOOPS.map((x) => taster({ id: id('loop' + x), name: `Loop ${x === 0.5 ? 'halber Schlag' : x + (x === 1 ? ' Schlag' : ' Schläge')} ${N}`, schild: x === 0.5 ? '½' : String(x), art: 'loop', schalter: true, tu: () => (r.gitter ? r.loopen(x) : sage('Für Loops braucht der Titel ein erkanntes Tempo.')) }))
		const gitter = [
			['÷2', 'Tempo halbieren', (g) => { g.bpm /= 2 }], ['×2', 'Tempo verdoppeln', (g) => { g.bpm *= 2 }],
			['◂', 'Gitter nach links', (g) => { g.versatz -= 0.005 }], ['▸', 'Gitter nach rechts', (g) => { g.versatz += 0.005 }],
			['1 hier', 'Erster Schlag ist genau hier', (g) => { g.versatz = r.stelle % (240 / g.bpm) }], ['Tap', 'Im Takt tippen, um das Tempo zu bestimmen', null],
		].map(([s, name, f]) => taster({ id: id('gitter-' + (f ? s : 'TAP')), name: `${name} (${N})`, schild: s, art: 'klein', tu: () => {
			if (!r.titel) return
			if (!f) return this.tippe(r)
			if (!r.gitter) return sage('Tippe zuerst mit „Tap“ das Tempo.')
			f(r.gitter); r.melde('gitter')
		} }))
		const aufPad = taster({ id: id('auf-pad'), name: `Von ${N} aufs Pad samplen`, schild: 'Aufs Pad', zeichen: 'aufpad', art: 'klein samplen', hilfe: 'Kopiert den Loop oder die nächsten zwei Takte auf ein freies Pad', tu: () => S.aufsPad(r) })
		const balken = h('i'), laden = h('div.ladebalken', { hidden: true }, balken)
		r.laedt = (x) => { laden.hidden = x == null; balken.style.width = `${Math.round((x || 0) * 100)}%` }

		// Eine leere Platte ist selbst der Knopf, mit dem man Musik aussucht.
		const wahl = taster({ name: `Musik für ${N} aussuchen`, zeichen: 'plus', art: 'plattenwahl', tu: () => S.musikFuer(n) })
		const zeige = () => {
			e.classList.toggle('leer', !r.titel); wahl.hidden = !!r.titel; beschrifte(start, r.motor ? 'aus' : 'an')
			for (const x of this.enden[n]) if (x.titel !== r.titel) { x.titel = r.titel; x.replaceChildren(...(r.titel ? [huelle(r.titel.titel)] : [])) }
			titel.textContent = r.titel?.titel || 'Keine Platte'
			wer.textContent = r.titel ? r.titel.kuenstler || 'Unbekannt' : 'Such dir Musik aus'
			tempo.textContent = r.gitter ? r.bpm.toFixed(1).replace('.', ',') : '–'
			const unsicher = !!r.gitter && r.gitter.stabil === false
			tempo.classList.toggle('unsicher', unsicher)
			tempo.title = unsicher ? 'Das Tempo ist unsicher. Prüfe das Taktgitter oder tippe „Tap“.' : 'Schläge je Minute'
			ton.textContent = r.tonart ? `${r.tonart.name} · ${r.tonart.camelot}` : ''
			pitchwert.textContent = prozent((r.pitch - 1) * 100)
			pitch.setze((r.pitch - 1) / r.bereich)
			start.setze(r.motor)
			hot.forEach((k, i) => k.setze(r.hotcues[i] !== null))
			loops.forEach((k, i) => k.setze(r.loop?.schlaege === LOOPS[i]))
		}
		this.nachher.push(zeige)
		r.addEventListener('stand', (x) => {
			if (x.detail === 'geladen') this.huelle(r)
			if (['cue', 'gitter'].includes(x.detail)) S.titelMerken(r)
			zeige(); uebersicht.neu = true
		})
		this.greifbar(teller, r, true); this.greifbar(nah, r, false)
		uebersicht.addEventListener('pointerdown', (x) => { if (!r.titel) return; const b = uebersicht.getBoundingClientRect(); r.springe((x.clientX - b.left) / b.width * r.dauer) })
		this.takt.push(() => {
			if (r.motor && r.stelle >= r.dauer + 0.5) r.start(false)
			this.maleTeller(teller, r, n); this.maleNah(nah, r, n); this.maleUebersicht(uebersicht, r, n)
			const t = r.titel ? `${zeit(r.stelle)} / ${zeit(r.dauer)}` : '0:00'; if (rest.textContent !== t) rest.textContent = t
		})
		// Auf kleinen Schirmen liegt immer eine Reihe obenauf: Hotcues, Loops oder Taktgitter.
		const NAMEN = { hot: 'Cues', loop: 'Loop', gitter: 'Takt' }, folge = Object.keys(NAMEN), erlaubt = () => [['', 'loop'], ['hot', 'loop'], folge][stufe() - 1] // Anfänger: zugeklappt oder Loops
		const wechsel = taster({ id: id('reihe'), name: `Tastenreihe ${N} wechseln`, art: 'klein wechsel', hilfe: 'Blättert durch Hotcues, Loops und Taktgitter', tu: () => {
			const gross = document.body.dataset.flaeche === 'gross' && stufe() > 1, jetzt = e.dataset.reihe
			reihe(gross ? (jetzt === 'gitter' ? 'hot' : 'gitter') : erlaubt()[(erlaubt().indexOf(jetzt) + 1) % erlaubt().length])
		} })
		const reihe = this.reihen[n] = (k) => { if (!erlaubt().includes(k)) k = erlaubt().at(-1); e.dataset.reihe = k; wechsel.classList.toggle('bild', stufe() === 1); wechsel.setAttribute('aria-label', stufe() === 1 ? `Loop auf Rille ${N}` : `Tastenreihe ${N}: ${NAMEN[k]}. Weiterblättern`); if (stufe() === 1) { wechsel.setAttribute('aria-expanded', String(!!k)); return beschrifte(wechsel, 'schleife', 'Loop') } wechsel.removeAttribute('aria-expanded'); wechsel.replaceChildren(h('b', { text: NAMEN[k] }), h('i', {}, erlaubt().map((x) => h('u', { class: x === k ? 'an' : '' })))) }
		const e = h('section.rille.rille-' + n, { 'aria-label': `Rille ${N}` },
			h('header', {}, h('b.buchstabe', { text: N }), h('div.lauf', {}, titel, wer), h('div.zahlen', {}, tempo, h('small', { text: 'BPM' }))),
			uebersicht, laden,
			h('div.mitte', {},
				h('div.tellerplatz', {}, teller, wahl, h('div.zeile.unterteller', {}, ton, rest)),
				h('div.pitchbahn', {}, h('span.schild', { text: 'Pitch' }), pitch, pitchwert, bereich, h('div.zeile', {}, schieben))),
			h('div.tasten', {}, h('div.los', {}, start, cue, gleich), h('div.reihen', {}, wechsel,
				h('div.feld.r-hot', {}, h('span.schild', { text: 'Hotcues' }), h('div.zeile', {}, hot)),
				h('div.feld.r-loop', {}, h('span.schild', { text: 'Loop in Schlägen' }), h('div.zeile', {}, loops)), aufPad, h('div.feld.r-gitter', {}, h('span.schild', { text: 'Taktgitter' }), h('div.zeile', {}, gitter)))))
		reihe(erlaubt()[0]); document.addEventListener('stufe', () => reihe(erlaubt().includes(e.dataset.reihe) ? e.dataset.reihe : erlaubt()[0]))
		return e
	}

	// In „Musik“ und „Abend“ bleiben Titel, Restzeit und Start beider Platten sichtbar.
	kurz(n) {
		const { S } = this, r = S.rillen[n], N = n.toUpperCase(), titel = h('strong'), rest = h('span.dauer')
		const start = taster({ name: `Start und Stopp ${N}, kurz`, zeichen: 'an', art: 'klein rund lauf-knopf', schalter: true, tu: () => (r.titel ? r.start() : sage('Lege zuerst einen Titel auf.')) })
		const zeige = () => { titel.textContent = r.titel?.titel || 'Keine Platte'; start.setze(r.motor); beschrifte(start, r.motor ? 'aus' : 'an') }
		r.addEventListener('stand', zeige); zeige()
		this.takt.push(() => { const t = r.titel ? '−' + zeit(Math.max(0, r.dauer - r.stelle)) : ''; if (rest.textContent !== t) rest.textContent = t })
		return h('div.kurz.rille-kurz-' + n, {}, h('b.buchstabe', { text: N }), titel, rest, start)
	}

	tippe(r) {
		const t = performance.now(), alt = r.tipps || []
		r.tipps = t - (alt.at(-1) || 0) < 2200 ? [...alt.slice(-15), t] : [t]
		if (r.tipps.length < 4) return sage(`Weiter tippen … ${r.tipps.length} von 4`)
		const d = (t - r.tipps[0]) / (r.tipps.length - 1) / 1000 * r.pitch
		r.gitter = { bpm: Math.round(600 / d) / 10, versatz: r.stelle % d, stabil: true }
		r.melde('gitter')
	}

	// Die Platte anfassen: Drehwinkel oder waagrechtes Schieben wird zu Sekunden im Titel.
	greifbar(c, r, rund) {
		let g = null
		const winkel = (x) => { const b = c.getBoundingClientRect(); return Math.atan2(x.clientY - b.top - b.height / 2, x.clientX - b.left - b.width / 2) }
		c.addEventListener('pointerdown', (x) => {
			if (!r.titel || g || x.button) return
			x.preventDefault(); c.setPointerCapture(x.pointerId)
			g = { id: x.pointerId, w: winkel(x), x: x.clientX, weg: 0, t: x.timeStamp, tempo: 0 }
			r.greifen()
		})
		c.addEventListener('pointermove', (x) => {
			if (g?.id !== x.pointerId) return
			const teile = x.getCoalescedEvents?.() || []
			for (const y of teile.length ? teile : [x]) {
				let d
				if (rund) {
					const w = winkel(y); d = w - g.w; g.w = w
					if (d > Math.PI) d -= 2 * Math.PI
					if (d < -Math.PI) d += 2 * Math.PI
					d *= UMDREHUNG / (2 * Math.PI)
				} else { d = (g.x - y.clientX) / PRO_SEKUNDE; g.x = y.clientX }
				g.weg += d; g.rest = (g.rest || 0) + d
				const dt = (y.timeStamp - g.t) / 1000
				if (dt > 0.0015) { g.tempo += (g.rest / dt - g.tempo) * Math.min(1, dt / 0.012); g.t = y.timeStamp; g.rest = 0 }
			}
			r.drehe(g.weg, Math.max(-14, Math.min(14, g.tempo)))
		})
		const los = (x) => { if (g?.id === x.pointerId) { g = null; r.loslassen() } }
		c.addEventListener('pointerup', los); c.addEventListener('pointercancel', los)
	}

	mischpult() {
		const w = this.S.werk
		const zug = (n) => {
			const k = w.kanaele[n], N = n.toUpperCase(), p = pegelleiste(k.pegel, `Pegel ${N}`)
			this.takt.push(p.male)
			const dreh = (was, schild, extra = {}) => knopf({ id: `mix-${n}-${was}`, name: `${schild} ${N}`, schild, min: -1, max: 1, grund: 0, raste: 0, zeige: plusminus, tu: (x) => k.setze(was, x), ...extra })
			const aus = (b, name) => {
				const t = taster({ id: `mix-${n}-aus-${b}`, name: `${name} ${N} aus`, inhalt: [zeichen('bass'), h('span.wort.kurzwort', { text: 'Bass' }), h('span.wort.auswort', { text: 'Aus' })], art: 'kill', schalter: true, tu: () => { k.kill(b, !k.werte.kill[b]); t.setze(k.werte.kill[b]) } })
				return t
			}
			const cue = taster({ id: `mix-${n}-cue`, name: `${N} vorhören`, zeichen: 'ohr', art: 'vor', schalter: true, hilfe: 'Diesen Kanal auf den Kopfhörer legen', tu: () => {
				k.setze('cue', !k.werte.cue); cue.setze(k.werte.cue)
				if (k.werte.cue && w.hoeren === 'aus') sage('Wähle oben unter ⋯ bei „Kopfhörer“, wie du vorhörst.')
			} })
			return h('div.kanalzug.zug-' + n, {},
				dreh('gain', 'Gain'),
				h('div.band', {}, dreh('hoch', 'Höhen'), aus('hoch', 'Höhen')), h('div.band', {}, dreh('mitte', 'Mitten'), aus('mitte', 'Mitten')), h('div.band', {}, dreh('tief', 'Bässe'), aus('tief', 'Bässe')),
				h('div.band', {}, dreh('filter', 'Filter', { art: 'farbig', zeige: (x) => (Math.abs(x) < 0.03 ? 'aus' : x < 0 ? 'dumpf' : 'dünn') }), cue),
				dreh('echo', 'Echo', { min: 0, max: 1, raste: 0, zeige: (x) => String(Math.round(x * 10)) }),
				h('div.zeile.faderplatz', {}, fader({ id: `mix-${n}-fader`, name: `Lautstärke ${N}`, min: 0, max: 1, grund: 0.85, zeige: (x) => Math.round(x * 100) + ' %', tu: (x) => k.setze('fader', x) }), p),
				h('b.buchstabe', { text: N }))
		}
		const kreuz = this.kreuzregler = fader({ id: 'crossfader', name: 'Crossfader', quer: true, art: 'kreuz', min: 0, max: 1, grund: 0.5, zeige: (x) => (x < 0.02 ? 'nur A' : x > 0.98 ? 'nur B' : Math.round(x * 100) + ' % B'), tu: (x) => w.kreuzen(x) })
		const kurve = knopf({ id: 'kurve', name: 'Kurve des Crossfaders', schild: 'Kurve', min: 0, max: 1, grund: 0.35, zeige: (x) => (x < 0.3 ? 'weich' : x > 0.7 ? 'scharf' : 'mittel'), tu: (x) => w.kreuzen(undefined, x) })
		const mehr = taster({ id: 'mix-mehr', name: 'Mehr Regler zeigen', schild: 'Mehr', zeichen: 'regler', art: 'klein mixmehr', schalter: true, tu: () => mehr.setze(e.classList.toggle('mehr-regler')) })
		this.mehrRegler = (an) => mehr.setze(e.classList.toggle('mehr-regler', an))
		// Für Schule und Helfer: das Pult so stellen, dass ihr Ziel auch zu sehen ist.
		this.stelle = (teil, ziel) => { this.S.zeigeTeil(teil); this.mehrRegler(false); if (ziel && !e.querySelector(`[data-teil=${ziel}]`).checkVisibility()) this.mehrRegler(true) }
		const e = h('section.mischpult', { 'aria-label': 'Mischpult' }, h('div.zuege', {}, zug('a'), zug('b')), h('div.kreuzplatz', {}, mehr, this.ende('a'), kreuz, this.ende('b'), kurve))
		return e
	}

	huelle(r) {
		r.bildchen = null
	}

	maleTeller(c, r, n) {
		if (!r.titel) return // dort liegt der Plus-Knopf
		const [g, b, hoehe] = flaeche(c)
		if (!b) return
		const R = Math.min(b, hoehe) / 2, w = r.stelle / UMDREHUNG * 2 * Math.PI, f = FARBE[n]
		const kreis = (radius) => { g.beginPath(); g.arc(0, 0, Math.max(0, radius), 0, 2 * Math.PI) }
		g.clearRect(0, 0, b, hoehe)
		g.save(); g.translate(b / 2, hoehe / 2)
		// Tellerrand mit Stroboskop-Punkten
		g.fillStyle = '#c9c6bf'; kreis(R - 1); g.fill()
		g.fillStyle = '#4a4844'; g.save(); g.rotate(w)
		for (let i = 0; i < 90; i++) { g.rotate(Math.PI / 45); g.fillRect(R - 6.5, -1.3, 3.6, 2.6) }
		g.restore()
		const V = R - 9
		g.fillStyle = '#0c0b0b'; kreis(V); g.fill()
		g.lineWidth = 0.7
		for (let i = 0; i < 26; i++) { g.strokeStyle = i % 7 ? 'rgba(255,255,255,.055)' : 'rgba(255,255,255,.16)'; kreis(V * (0.4 + 0.58 * i / 26)); g.stroke() }
		const glanz = g.createConicGradient(-0.6, 0, 0)
		for (const [p, a] of [[0, 0], [0.08, 0.16], [0.16, 0], [0.5, 0], [0.58, 0.13], [0.66, 0], [1, 0]]) glanz.addColorStop(p, `rgba(255,255,255,${a})`)
		g.fillStyle = glanz; kreis(V); g.fill()
		g.rotate(w)
		const E = V * 0.36
		g.save(); kreis(E); g.clip()
		if (r.bildchen) g.drawImage(r.bildchen, -E, -E, 2 * E, 2 * E)
		else { g.fillStyle = f; g.fillRect(-E, -E, 2 * E, 2 * E); g.fillStyle = '#17120c'; g.font = `800 ${E * 0.5}px ${SCHRIFT}`; g.textAlign = 'center'; g.fillText(n.toUpperCase(), 0, E * 0.6) }
		g.restore()
		// Klebestreifen wie bei Scratch-DJs: zeigt auf einen Blick, wo die Platte steht
		g.fillStyle = f; g.fillRect(-2.5, -V + 2, 5, V * 0.6)
		g.fillStyle = '#d9d6cf'; kreis(4); g.fill()
		g.restore()
	}

	maleNah(c, r, n) {
		const [g, b, hoehe] = flaeche(c)
		if (!b) return
		const m = b / 2, y = hoehe / 2, s = r.stelle, x = (t) => m + (t - s) * PRO_SEKUNDE
		g.fillStyle = '#0d0a12'; g.fillRect(0, 0, b, hoehe)
		if (r.wellen) {
			if (r.loop) { g.fillStyle = 'rgba(95,224,138,.2)'; g.fillRect(x(r.loop.von), 0, x(r.loop.bis) - x(r.loop.von), hoehe) }
			if (r.gitter) {
				const d = 60 / r.gitter.bpm
				for (let k = Math.ceil((s - m / PRO_SEKUNDE - r.gitter.versatz) / d); x(r.gitter.versatz + k * d) < b; k++) { g.fillStyle = k % 4 ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.65)'; g.fillRect(x(r.gitter.versatz + k * d), 0, k % 4 ? 1 : 2, hoehe) }
			}
			const { tief, mitte, hoch } = r.wellen, farben = n === 'a' ? ['#d9541e', '#ffab6b'] : ['#1f6fd6', '#7cc7ff']
			for (const [d, f, k] of [[tief, farben[0], 0.96], [mitte, farben[1], 0.7], [hoch, '#fff6e8', 0.48]]) {
				g.fillStyle = f
				for (let p = 0; p < b; p += 1.5) { const i = Math.floor((s + (p - m) / PRO_SEKUNDE) * 150); if (i >= 0 && i < d.length) { const v = d[i] / 255 * k * y; g.fillRect(p, y - v, 1.2, 2 * v) } }
			}
			r.hotcues.forEach((q, i) => {
				if (q === null) return
				g.fillStyle = HOT[i]; g.fillRect(x(q) - 1, 0, 2, hoehe); g.fillRect(x(q), 0, 13, 13)
				g.fillStyle = '#111'; g.font = `700 10px ${SCHRIFT}`; g.fillText(String(i + 1), x(q) + 4, 10)
			})
		} else {
			g.fillStyle = '#d5cfdf'; g.font = `600 13px ${SCHRIFT}`; g.textAlign = 'center'
			g.fillText(r.titel ? 'Wellenform wird berechnet …' : `Rille ${n.toUpperCase()} ist leer`, m, y + 4); g.textAlign = 'left'
			return
		}
		g.fillStyle = '#fff'; g.fillRect(m - 1, 0, 2, hoehe)
	}

	maleUebersicht(c, r, n) {
		const [g, b, hoehe] = flaeche(c)
		if (!b) return
		if (c.neu || !c.bild) {
			c.neu = false
			c.bild = document.createElement('canvas'); c.bild.width = c.width; c.bild.height = c.height
			const q = c.bild.getContext('2d'), p = c.width / b
			q.scale(p, p); q.fillStyle = '#0d0a12'; q.fillRect(0, 0, b, hoehe)
			if (r.wellen) {
				const L = r.wellen.tief.length
				for (let x = 0; x < b; x++) {
					let t = 0, o = 0
					for (let i = Math.floor(x / b * L); i < (x + 1) / b * L; i++) { t = Math.max(t, r.wellen.tief[i]); o = Math.max(o, r.wellen.hoch[i]) }
					q.fillStyle = FARBE[n]; q.fillRect(x, hoehe - t / 255 * hoehe, 1, hoehe)
					q.fillStyle = 'rgba(255,255,255,.55)'; q.fillRect(x, hoehe - o / 510 * hoehe, 1, hoehe)
				}
				r.hotcues.forEach((k, i) => { if (k !== null) { q.fillStyle = HOT[i]; q.fillRect(k / r.dauer * b - 1, 0, 3, hoehe) } })
			}
		}
		g.drawImage(c.bild, 0, 0, b, hoehe)
		if (r.titel) { const x = r.stelle / r.dauer * b; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, x, hoehe); g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, hoehe) }
	}

	male() { for (const f of this.takt) f(); if (!(this.zug = (this.zug || 0) + 1 & 15)) this.rufe(); if (this.S.werk.fahrt || this.fuhr) { this.fuhr = !!this.S.werk.fahrt; this.kreuzregler.setze(this.S.werk.kreuz) } }
}
