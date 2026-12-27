// Bedienfenster: suchen und planen, während ein anderer Tab spielt. Hier entsteht kein Ton, gespeichert wird hier nur neue Musik.
import { dialog, h, sage, taster, zeit } from './teile.mjs'
import { Plattenkiste } from './musik.mjs'
import { wachhalter } from './wach.mjs'

const ZEILEN = 150
const TEXTE = {
	suche: 'Ich suche den Tab mit dem Ton …',
	haengt: 'Der Tab mit dem Ton antwortet gerade nicht. Vielleicht startet er noch. Schau dort nach.',
	weg: 'Es gibt keinen Tab mit Ton mehr. Du kannst hier weitermachen, dann kommt die Musik aus diesem Tab.',
}
const wen = (x) => ({ e: x.e, id: x.t.id })

class Suche extends Plattenkiste {
	fern = true // Auflegen und Pads gibt es nur dort, wo der Ton ist.
	zeilen(...a) { super.zeilen(...a); for (const b of this.liste.querySelectorAll('.lade-a, .lade-b, .mehr-dazu')) b.remove() }
}

export class Bedienfenster {
	constructor(seite, uebernehmen) {
		Object.assign(this, { seite, reiter: 'schlange', viel: ZEILEN, wahl: null, wunsch: null, abschnitt: null, kiste: null, los: new AbortController() })
		this.wach = wachhalter(this.los.signal)
		this.jetzt = h('strong'); this.danach = h('span')
		this.text = h('p'); this.knopf = h('button.taster.haupt', { type: 'button', text: 'Hier weitermachen', onclick: () => { this.knopf.disabled = true; uebernehmen() } })
		this.lage = h('div.leitung', { role: 'status' }, this.text, this.knopf)
		this.netz = h('p.netz', { hidden: true })
		this.reiterKnoepfe = Object.fromEntries([['schlange', 'Als Nächstes'], ['kisten', 'Kisten']].map(([k, n]) => [k, h('button', { type: 'button', text: n, onclick: () => { this.reiter = k; this.viel = ZEILEN; this.zeige() } })]))
		this.kopf = h('div.abendkopf'); this.liste = h('div.titelliste', { role: 'region', 'aria-label': 'Liste', tabIndex: 0 })
		this.suche = new Suche({ abendAnsicht: { plus: (t) => this.plus(t) } })
		this.e = h('main.bedien', {},
			h('header.bedienkopf', {}, h('div.lauf', {}, this.jetzt, this.danach), h('a.taster.klein', { href: '?beamer', target: '_blank', rel: 'noopener', text: 'Beamer' })),
			this.lage, this.suche.e,
			h('section.abend', { 'aria-label': 'Planen' }, this.netz, h('nav.abendreiter', { 'aria-label': 'Listen' }, Object.values(this.reiterKnoepfe)), this.kopf, this.liste))
		const o = { signal: this.los.signal }
		seite.addEventListener('lage', () => this.zeigeLage(), o)
		seite.addEventListener('puls', () => { this.zeigePuls(); this.holeKiste() }, o)
		seite.addEventListener('stand', () => this.zeige(), o)
		this.zeigeLage(); this.zeige(); this.suche.beginne()
	}
	weg() { this.los.abort(); this.dialog?.close(); this.e.remove() }

	async tu(was, daten, gut) {
		try { const w = await this.seite.frage(was, daten); if (gut) sage(gut); return w ?? true } catch (e) { sage(e.message, 'fehler') }
	}

	zeigeLage() {
		const { lage } = this.seite
		this.e.dataset.lage = lage; this.lage.hidden = lage === 'da'
		this.text.textContent = TEXTE[lage] || ''; this.knopf.hidden = lage !== 'weg'
		this.zeigePuls()
	}
	zeigePuls() {
		const p = this.seite.lage === 'da' && this.seite.puls, setze = (e, t) => { if (e.textContent !== t) e.textContent = t }
		setze(this.jetzt, p?.jetzt ? `${p.jetzt.titel} · noch ${zeit(p.rest)}` : p ? 'Gerade läuft nichts' : 'Keine Verbindung zum Ton')
		setze(this.danach, p ? (p.danach ? `Danach: ${p.danach.titel}` : 'Danach: noch nichts geplant') + (p.an ? '' : ' · Automatik ist aus') : '')
		this.wach(!!p && (p.an || !!p.jetzt)) // der verdeckte Tab mit dem Ton darf es nicht
		const warnung = !p ? '' : !p.sichert ? 'Der Tab mit dem Ton kann gerade nichts speichern. Lade ihn neu, sobald es passt.' : p.voll ? 'Speichern klappt nicht, der Speicher des Browsers ist voll. Lass den Tab mit dem Ton offen, sonst ist deine Planung weg.' : p.netz ? '' : 'Plattenkiste nicht erreichbar'
		setze(this.netz, warnung); this.netz.hidden = !warnung
	}

	// ---- Listen ----
	get gewaehlt() { const s = this.seite.stand; return s?.kisten.find((k) => k.id === this.wahl) || s?.kisten.find((k) => k.id === s.aktiv) }
	zielAbschnitt(k) { return k.abschnitte.find((a) => a.id === this.abschnitt) || k.abschnitte.at(-1) }

	plus(t) {
		const k = this.gewaehlt
		if (this.reiter === 'kisten' && k) this.tu('kisteRein', { kiste: k.id, abschnitt: this.abschnitt, titel: t }, `„${t.titel}“ liegt in „${k.name}“.`)
		else this.tu('einreihen', { titel: t }, `„${t.titel}“ liegt in der Schlange.`)
	}

	// Der Stand nennt nur Namen und Nummern. Den Inhalt holt sich das Fenster für die eine Kiste, die es zeigt.
	async holeKiste() {
		const k = this.gewaehlt
		if (this.reiter !== 'kisten' || !k || this.holt) return
		// Oft ist die geholte Kiste schon neuer als der Schnappschuss. Auch dann ist nichts zu holen.
		const { lauf } = this.seite, g = this.geholt
		if (g?.lauf === lauf && g.id === k.id && g.stand >= k.stand) return
		this.holt = true
		let da
		try { da = await this.seite.frage('kisteLesen', { kiste: k.id }) } catch { /* der nächste Puls versucht es wieder */ }
		this.holt = false
		if (da) { this.kiste = da.kiste; this.geholt = { lauf, id: k.id, stand: da.stand }; this.zeige() }
	}

	zeige() {
		const s = this.seite.stand, fokus = this.liste.contains(document.activeElement) && document.activeElement.getAttribute('aria-label'), stelle = this.liste.scrollTop
		for (const [k, b] of Object.entries(this.reiterKnoepfe)) b.setAttribute('aria-pressed', String(k === this.reiter))
		this.reiterKnoepfe.schlange.textContent = s?.schlange.length ? `Als Nächstes · ${s.schlange.length}` : 'Als Nächstes'
		this.lief = new Set(s?.lief); this.kaputt = new Set(s?.kaputt)
		if (s) this[this.reiter](s)
		this.liste.scrollTop = stelle
		// Nach dem Umbau bleibt die Tastatur auf demselben Knopf.
		if (fokus) ([...this.liste.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === fokus) || this.liste).focus({ preventScroll: true })
	}
	zeile(t, vor, ...knoepfe) {
		const hin = this.kaputt.has(t.id)
		return h('div.titelzeile' + (hin ? '.kaputt' : ''), {}, vor && h('span.vor', { text: vor }),
			h('div.lauf', {}, h('strong', { text: t.titel }), h('span', { text: [hin ? 'nicht abspielbar' : this.lief.has(t.id) ? 'lief schon' : '', t.kuenstler].filter(Boolean).join(' · ') })),
			h('span.dauer', { text: zeit(t.dauer) }), knoepfe)
	}
	knopfZu(name, schild, tu, art = '') { return taster({ name, schild, art: 'klein rund' + art, tu }) }
	fuelle(alle, bau, leer) {
		this.liste.replaceChildren(...alle.slice(0, this.viel).map(bau))
		if (alle.length > this.viel) this.liste.append(taster({ name: `Weitere ${alle.length - this.viel} zeigen`, art: 'klein mehr', tu: () => { this.viel += ZEILEN; this.zeige() } }))
		if (!alle.length) this.liste.append(h('div.leer', {}, h('p', { text: leer })))
	}

	schlange({ schlange: q }) {
		this.kopf.replaceChildren()
		this.fuelle(q, (x, i) => this.zeile(x.t, String(i + 1),
			i > 0 && this.knopfZu(`${x.t.titel} als Nächstes spielen`, '⤒', () => this.tu('verschieben', { wen: wen(x), vor: 'anfang' })),
			i > 0 && this.knopfZu(`${x.t.titel} nach oben`, '↑', () => this.tu('verschieben', { wen: wen(x), vor: wen(q[i - 1]) }), ' hoch'),
			i < q.length - 1 && this.knopfZu(`${x.t.titel} nach unten`, '↓', () => this.tu('verschieben', { wen: wen(x), vor: q[i + 2] ? wen(q[i + 2]) : null })),
			this.knopfZu(`${x.t.titel} aus der Schlange nehmen`, '×', () => this.tu('entfernen', { wen: wen(x) }))),
		'Such dir Musik und tippe auf +. Sie kommt hier hinten dran.')
	}

	kisten(s) {
		if (s.kisten.some((k) => k.id === this.wunsch)) { this.wahl = this.wunsch; this.wunsch = this.abschnitt = null }
		const g = this.gewaehlt
		// Ab jetzt bleibt es bei dieser Kiste, auch wenn der Tab mit dem Ton wechselt. Abschnitte zählen in jeder Kiste von vorn.
		if (g.id !== this.wahl) { this.wahl = g.id; this.abschnitt = null }
		const wahl = h('select', { 'aria-label': 'Kiste wählen', onchange: () => { this.wahl = wahl.value; this.wunsch = null; this.abschnitt = null; this.viel = ZEILEN; this.zeige() } }, s.kisten.map((k) => h('option', { value: k.id, text: k.id === s.aktiv ? `${k.name} (spielt)` : k.name, selected: k.id === g.id })))
		this.kopf.replaceChildren(wahl, taster({ name: 'Kiste bearbeiten', schild: 'Bearbeiten', art: 'klein', tu: () => this.bearbeite() }),
			g.id === s.aktiv ? '' : taster({ name: 'Aus dieser Kiste spielen', art: 'klein', hilfe: 'Ist die Schlange leer, nimmt die Automatik Titel aus dieser Kiste', tu: () => this.tu('kisteSpielen', { kiste: g.id }, `Nach der Schlange geht es mit „${g.name}“ weiter.`) }),
			h('span', { text: g.anzahl ? `${g.anzahl} Titel, ${Math.round(g.dauer / 60)} min` : '' }))
		this.holeKiste()
		const k = this.kiste?.id === g.id && this.kiste
		if (!k) return this.fuelle([], () => '', 'Die Kiste wird geholt …')
		const { abschnitte } = k, ziel = this.zielAbschnitt(k)
		const schiebe = (x, abschnitt, vor) => this.tu('kisteSchieben', { kiste: k.id, wen: wen(x), abschnitt: abschnitt.id, vor })
		const zeilen = abschnitte.flatMap((a, n) => [{ a }, ...a.titel.map((x, i) => ({ a, n, x, i }))])
		this.fuelle(zeilen, ({ a, n, x, i }) => {
			if (!x) return h('button.abschnitt', { type: 'button', 'aria-label': `Neue Titel in „${a.name}“`, 'aria-pressed': String(a === ziel), title: 'Neue Titel kommen in diesen Abschnitt', onclick: () => { this.abschnitt = a.id; this.zeige() } }, h('b', { text: a.name }), h('span', { text: `${a.titel.length} Titel` }))
			const davor = abschnitte[n - 1], danach = abschnitte[n + 1], nach = a.titel[i + 2]
			return this.zeile(x.t, '',
				this.knopfZu(`${x.t.titel} in die Schlange`, '+', () => this.tu('einreihen', { titel: x.t }, 'Liegt in der Schlange.')),
				(i > 0 || davor) && this.knopfZu(`${x.t.titel} nach oben`, '↑', () => i > 0 ? schiebe(x, a, wen(a.titel[i - 1])) : schiebe(x, davor, null)),
				(i < a.titel.length - 1 || danach) && this.knopfZu(`${x.t.titel} nach unten`, '↓', () => i < a.titel.length - 1 ? schiebe(x, a, nach ? wen(nach) : null) : schiebe(x, danach, 'anfang')),
				this.knopfZu(`${x.t.titel} aus der Kiste nehmen`, '×', () => this.tu('kisteRaus', { kiste: k.id, wen: wen(x) })))
		}, '')
	}

	bearbeite() {
		const g = this.gewaehlt; if (!g) return
		const feld = (text, werte) => { const e = h('input', { maxLength: 60, ...werte }); return [e, h('label', {}, text, e)] }
		const [name, a] = feld('Name', { value: g.name }), [neu, b] = feld('Neuer Abschnitt', { placeholder: 'Zum Beispiel: Essen, Party, Ausklang' })
		const sichern = async () => {
			const n = name.value.trim(), t = neu.value.trim(); d.close()
			if (n && n !== g.name) await this.tu('kisteName', { kiste: g.id, name: n })
			if (t && await this.tu('kisteAbschnitt', { kiste: g.id, name: t })) this.abschnitt = null // der neue ist der letzte und damit das Ziel
		}
		const d = this.dialog = dialog('Kiste bearbeiten', h('div', {}, a, b), [
			taster({ name: 'Neue Kiste', tu: async () => { await sichern(); const id = await this.tu('kisteNeu', { name: `Kiste ${this.seite.stand ? this.seite.stand.kisten.length + 1 : ''}` }); if (id) { this.wunsch = id; this.zeige() } } }),
			taster({ name: 'Fertig', art: 'haupt', tu: sichern })])
	}
}
