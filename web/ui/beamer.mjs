// Anzeige für den Beamer: läuft gerade, als Nächstes. Sonst nichts, auch keine Fehler, keine Namen von Kisten und kein Weg zur Bedienung.
import { h } from './teile.mjs'
import { wachhalter } from './wach.mjs'

export class Beamer {
	constructor(seite) {
		this.seite = seite
		this.jetzt = h('h2'); this.wer = h('p.wer'); this.danach = h('p.dann'); this.oben = h('p.marke', { text: 'Läuft gerade' }); this.unten = h('div.naechster', {}, h('p.marke', { text: 'Als Nächstes' }), this.danach)
		const voll = h('button.taster', { type: 'button', text: 'Vollbild', hidden: !document.fullscreenEnabled, onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}) })
		this.e = h('main.beamer', {}, h('nav.beamergriffe', { 'aria-label': 'Anzeige' }, voll), h('div', {}, this.oben, this.jetzt, this.wer), this.unten)
		this.los = new AbortController(); const o = { signal: this.los.signal, passive: true }
		seite.addEventListener('anzeige', () => this.zeige(), o)
		// Knöpfe und Mauszeiger sind nur da, wenn sie jemand sucht.
		const auf = () => { this.e.classList.add('griffbereit'); clearTimeout(this.uhr); this.uhr = setTimeout(() => this.e.classList.remove('griffbereit'), 3000) }
		for (const a of ['pointermove', 'pointerdown', 'keydown']) addEventListener(a, auf, o)
		wachhalter(this.los.signal)(true); this.zeige(); auf()
	}

	zeige() {
		const { jetzt, danach } = this.seite.anzeige || {}, setze = (e, t) => { if (e.textContent !== t) e.textContent = t }
		setze(this.jetzt, jetzt?.titel || 'Gleich geht’s weiter'); setze(this.wer, jetzt?.kuenstler || '')
		setze(this.danach, danach ? [danach.titel, danach.kuenstler].filter(Boolean).join(' · ') : '')
		this.e.classList.toggle('langer-titel', this.jetzt.textContent.length > 36)
		this.oben.hidden = !jetzt; this.unten.hidden = !danach
	}

	weg() { this.los.abort(); clearTimeout(this.uhr); this.e.remove() }
}
