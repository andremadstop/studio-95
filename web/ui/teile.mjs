import { zeichen } from './zeichen.mjs'

// Bedienteile: Drehregler, Fader, Taster. Jedes Teil hat eine feste Kennung und lässt sich per MIDI anlernen.
export const TEILE = new Map() // Kennung → {setze01(x), druecke(an), name}
export const lernen = { an: false, gewaehlt: null, beiWahl: () => {} }

export function h(tag, werte = {}, ...kinder) {
	const [name, ...klassen] = tag.split('.'), e = document.createElement(name || 'div')
	if (klassen.length) e.className = klassen.join(' ')
	for (const [k, w] of Object.entries(werte)) {
		if (w == null || w === false) continue
		if (k.startsWith('on')) e.addEventListener(k.slice(2), w)
		else if (k === 'text') e.textContent = w
		else if (k in e && !k.startsWith('aria') && k !== 'list' && k !== 'role') e[k] = w
		else e.setAttribute(k, w === true ? '' : w)
	}
	e.append(...kinder.flat().filter((x) => x != null && x !== false))
	return e
}
const SVG = 'http://www.w3.org/2000/svg'
export function svg(tag, werte = {}, ...kinder) {
	const e = document.createElementNS(SVG, tag)
	for (const [k, w] of Object.entries(werte)) e.setAttribute(k, w)
	e.append(...kinder)
	return e
}

function anlernbar(e, id, teil) {
	TEILE.set(id, teil)
	e.dataset.teil = id
	e.addEventListener('pointerdown', (x) => {
		if (!lernen.an) return
		x.preventDefault(); x.stopImmediatePropagation()
		lernen.gewaehlt = id; lernen.beiWahl(id)
	}, true)
}

// Gemeinsame Bedienung: ziehen, Mausrad, Pfeiltasten, Doppelklick = Grundstellung
function bedienung(e, o, weg) {
	const spanne = o.max - o.min, fein = o.schritt || spanne / 100
	const setze = (w, still) => {
		w = Math.max(o.min, Math.min(o.max, w))
		if (o.schritt) w = Math.round(w / o.schritt) * o.schritt
		if (o.raste != null && Math.abs(w - o.raste) < spanne * 0.018) w = o.raste
		e.wert = w; e.classList.toggle('verstellt', o.grund != null && Math.abs(w - o.grund) > spanne * 0.02)
		e.setAttribute('aria-valuenow', Math.round(w * 1000) / 1000)
		e.setAttribute('aria-valuetext', o.zeige ? o.zeige(w) : String(Math.round(w * 100) / 100))
		e.male(w)
		if (!still) o.tu(w)
	}
	e.setze = (w) => setze(w, true)
	e.tabIndex = 0
	e.setAttribute('role', 'slider'); e.setAttribute('aria-label', o.name)
	e.setAttribute('aria-valuemin', o.min); e.setAttribute('aria-valuemax', o.max)
	let roh = null, letzte = 0, wo = [0, 0], midiUhr
	anlernbar(e, o.id, { name: o.name, setzeWert: (w) => setze(w), setze01: (x) => { setze(o.min + x * spanne); clearTimeout(midiUhr); midiUhr = setTimeout(() => o.fertig?.(), 400) } }) // eine Drehung = ein Schritt für Rückgängig
	e.addEventListener('pointerdown', (x) => {
		if (x.button) return
		x.preventDefault(); e.focus({ preventScroll: true }); e.setPointerCapture(x.pointerId); e.classList.add('fasst')
		const jetzt = performance.now()
		// Doppeltipp auf dieselbe Stelle = Grundstellung. Beim Crossfader nie: Dort ist schnelles Hin und Her gewollt.
		if (!o.quer && jetzt - letzte < 320 && Math.hypot(x.clientX - wo[0], x.clientY - wo[1]) < 10) { setze(o.grund); o.fertig?.(); letzte = 0; roh = null; return }
		letzte = jetzt; wo = [x.clientX, x.clientY]
		roh = { wert: e.wert, x: x.clientX, y: x.clientY, id: x.pointerId }
		weg.beginn?.(x, roh, setze)
	})
	e.addEventListener('pointermove', (x) => {
		if (roh?.id !== x.pointerId) return
		roh.wert += weg.ziehen(x.clientX - roh.x, x.clientY - roh.y) * spanne * (x.shiftKey ? 0.15 : 1)
		roh.x = x.clientX; roh.y = x.clientY
		if (Math.hypot(roh.x - wo[0], roh.y - wo[1]) > 10) letzte = 0
		setze(roh.wert)
	})
	const los = () => { e.classList.remove('fasst'); if (roh) { roh = null; o.fertig?.() } }
	e.addEventListener('pointerup', los); e.addEventListener('pointercancel', los)
	e.addEventListener('wheel', (x) => { if (document.activeElement !== e) return; x.preventDefault(); setze(e.wert - Math.sign(x.deltaY) * fein * 2); o.fertig?.() }, { passive: false })
	e.addEventListener('keydown', (x) => {
		const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[x.key]
		if (s) setze(e.wert + s * fein)
		else if (x.key === 'Home') setze(o.min)
		else if (x.key === 'End') setze(o.max)
		else if (x.key === 'Delete') setze(o.grund)
		else return
		x.preventDefault(); x.stopPropagation(); o.fertig?.()
	})
	setze(o.wert ?? o.grund, true)
}

function strich(a, b) {
	const p = (x) => { const w = (-225 + 270 * x) * Math.PI / 180; return `${(24 * Math.cos(w)).toFixed(2)} ${(24 * Math.sin(w)).toFixed(2)}` }
	return b - a < 0.004 ? '' : `M${p(a)}A24 24 0 ${b - a > 0.667 ? 1 : 0} 1 ${p(b)}`
}

export function knopf(o) {
	const bogen = svg('path', { class: 'bogen' })
	const rad = svg('g', {}, svg('circle', { r: 19, class: 'kappe' }), svg('circle', { r: 13, class: 'mulde' }), svg('path', { d: 'M0-19v9', class: 'zeiger' }))
	const anzeige = h('output.wert')
	const dreh = h('div.dreh', {}, svg('svg', { viewBox: '-28 -28 56 56', 'aria-hidden': 'true' }, svg('path', { d: strich(0, 1), class: 'bahn' }), bogen, rad), anzeige)
	const e = h('div.knopf' + (o.art ? '.' + o.art : ''), {}, dreh, h('span.schild', {}, o.zeichen ? zeichen(o.zeichen) : o.schild || o.name))
	const null01 = ((o.raste ?? o.min) - o.min) / (o.max - o.min)
	dreh.male = (w) => {
		const x = (w - o.min) / (o.max - o.min)
		rad.setAttribute('transform', `rotate(${-135 + 270 * x})`)
		bogen.setAttribute('d', strich(Math.min(null01, x), Math.max(null01, x)))
		anzeige.textContent = o.zeige ? o.zeige(w) : ''
	}
	bedienung(dreh, o, { ziehen: (dx, dy) => (dx - dy) / 190 })
	e.setze = dreh.setze; e.dreh = dreh
	return e
}

const RAND = 20 // Bildpunkte, die der Fadergriff am Ende Platz braucht
export function fader(o) {
	const griff = h('div.griff'), e = h('div.fader' + (o.quer ? '.quer' : '') + (o.art ? '.' + o.art : ''), {}, h('div.schlitz'), griff)
	const lage = (w) => (w - o.min) / (o.max - o.min)
	e.male = (w) => { const p = o.umgekehrt ? 1 - lage(w) : lage(w); griff.style[o.quer ? 'left' : 'bottom'] = `calc(${RAND}px + (100% - ${2 * RAND}px) * ${p})` }
	e.setAttribute('aria-orientation', o.quer ? 'horizontal' : 'vertical')

	bedienung(e, o, {
		ziehen: (dx, dy) => { const r = e.getBoundingClientRect(); return (o.quer ? dx / (r.width - 2 * RAND) : -dy / (r.height - 2 * RAND)) * (o.umgekehrt ? -1 : 1) },
		// Neben den Griff getippt: dorthin springen. Der Crossfader muss sofort schneiden können.
		beginn: (x, roh, setze) => {
			if (o.sprung === false) return
			const r = e.getBoundingClientRect(), p = o.quer ? (x.clientX - r.left - RAND) / (r.width - 2 * RAND) : 1 - (x.clientY - r.top - RAND) / (r.height - 2 * RAND), z = o.umgekehrt ? 1 - p : p
			if (Math.abs(z - lage(e.wert)) > 0.12) { roh.wert = o.min + z * (o.max - o.min); setze(roh.wert) }
		},
	})
	return e
}

// Beschriftung aus Zeichen und Wort. Auch wer sie später ändert, nimmt `beschrifte`: `textContent` würde das Zeichen löschen.
export function beschrifte(e, bild, wort) {
	const alt = e.dataset.zeichen === (bild || '') && e.querySelector('.wort')
	if (alt) { if (alt.textContent !== (wort || '')) alt.textContent = wort || ''; return }
	e.dataset.zeichen = bild || ''
	e.replaceChildren(...[bild && zeichen(bild), h('span.wort', { text: wort || '' })].filter(Boolean))
}

// `zeichen` malt ein Bild auf den Knopf, `schild` steht dann klein darunter. Ohne `schild` gibt es nur das Bild.
export function taster(o) {
	const e = h('button.taster' + (o.art ? '.' + o.art.split(' ').join('.') : ''), { type: 'button', 'aria-label': o.name, title: o.hilfe || o.name }, ...(o.zeichen ? [] : o.inhalt || [o.schild || o.name]))
	if (o.zeichen) { e.classList.add('bild'); beschrifte(e, o.zeichen, o.schild) }
	if (o.schalter) e.setAttribute('aria-pressed', 'false')
	e.setze = (an) => { if (o.schalter) e.setAttribute('aria-pressed', String(!!an)); e.classList.toggle('an', !!an) }
	if (o.halten) {
		let unten = false
		const ab = () => { if (!unten) { unten = true; e.classList.add('gedrueckt'); o.tu(true) } }
		const auf = () => { if (unten) { unten = false; e.classList.remove('gedrueckt'); o.tu(false) } }
		anlernbar(e, o.id, { name: o.name, druecke: (an) => (an ? ab() : auf()) })
		e.addEventListener('pointerdown', (x) => { if (!x.button) { x.preventDefault(); e.setPointerCapture(x.pointerId); ab() } })
		e.addEventListener('pointerup', auf); e.addEventListener('pointercancel', auf)
		e.addEventListener('keydown', (x) => { if ((x.key === ' ' || x.key === 'Enter') && !x.repeat) { x.preventDefault(); x.stopPropagation(); ab() } })
		e.addEventListener('keyup', auf); e.addEventListener('blur', auf)
	} else {
		if (o.id) anlernbar(e, o.id, { name: o.name, druecke: (an) => an && !e.disabled && o.tu(e) })
		e.addEventListener('click', () => { if (!lernen.an || !o.id) o.tu(e) })
	}
	return e
}

export function pegelleiste(lies, name) {
	const c = h('canvas.pegel', { width: 10, height: 120, role: 'img', 'aria-label': name }), g = c.getContext('2d')
	let spitze = 0
	c.male = () => {
		const db = 20 * Math.log10(Math.max(1e-5, lies())), x = Math.max(0, Math.min(1, (db + 42) / 45))
		spitze = Math.max(x, spitze - 0.012)
		g.clearRect(0, 0, 10, 120)
		for (let i = 0; i < 20; i++) {
			const an = i / 20 < spitze
			g.fillStyle = an ? (i > 17 ? '#fff' : i > 13 ? '#ffd23f' : '#5fe08a') : '#ffffff24' // Rot bleibt der Aufnahme vorbehalten.
			g.fillRect(0, 115 - i * 6, 10, 4)
		}
	}
	return c
}

let uhr
export function sage(text, art = '') {
	const m = document.querySelector('#meldung')
	m.textContent = text; m.className = 'zeigt ' + art
	clearTimeout(uhr); uhr = setTimeout(() => { m.className = '' }, art === 'fehler' ? 7000 : 3500)
}
export const zeit = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`

export function dialog(titel, inhalt, knoepfe = []) {
	const d = h('dialog.fenster', { 'aria-label': titel },
		h('header', {}, h('h2', { text: titel }), h('button.zu', { type: 'button', 'aria-label': 'Schließen', text: '×', onclick: () => d.close() })),
		h('div.inhalt', {}, inhalt), knoepfe.length > 0 && h('footer', {}, knoepfe))
	d.addEventListener('close', () => d.remove())
	d.addEventListener('keydown', (x) => x.stopPropagation())
	document.body.append(d); d.showModal()
	return d
}

// Zeichenfläche in echter Bildschirmauflösung
export function flaeche(c) {
	const b = c.clientWidth, k = c.clientHeight, p = Math.min(2, devicePixelRatio || 1), B = Math.round(b * p), K = Math.round(k * p)
	if (c.width !== B || c.height !== K) { c.width = B; c.height = K; c.neu = true }
	const g = c.getContext('2d')
	g.setTransform(p, 0, 0, p, 0, 0)
	return [g, b, k]
}

// Reiter innerhalb eines Geräts. Nur zu sehen, wenn der Bildschirm nicht alles auf einmal fasst.
export function blattreiter(name, seiten, tu) {
	const e = h('nav.blattreiter', { 'aria-label': name }, Object.entries(seiten).map(([k, n]) => { const [text, bild] = [n].flat(), b = h('button', { type: 'button', 'data-seite': k, onclick: () => { e.zeige(k); tu(k) } }); beschrifte(b, bild, text); return b }))
	e.zeige = (k) => { for (const b of e.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.seite === k)) }
	e.zeige(Object.keys(seiten)[0])
	return e
}
