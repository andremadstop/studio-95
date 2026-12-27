// Der Abend auf einen Blick: Automatik, Schlange, Kisten, Verlauf.
import { dialog, h, sage, taster, zeit } from './teile.mjs'
import * as set from '../kern/set.mjs'
import { huelle } from './zeichen.mjs'

const lang = (s) => s < 120 ? `${zeit(s)} min` : s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')} min` : `${Math.round(s / 60)} min`
const uhrzeit = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
const ZEILEN = 150 // mehr auf einmal braucht niemand, und das Tablet bleibt flüssig

export class AbendAnsicht {
	constructor(S) {
		this.S = S; this.a = S.abend; this.reiter = 'schlange'; this.viel = ZEILEN
		this.schalter = taster({ id: 'automatik', name: 'Automatik', schild: 'Automatik', zeichen: 'zauber', art: 'automatik', schalter: true, hilfe: 'Mischt von allein weiter, wenn du nichts tust. Greifst du ein, hält sie sich zurück.', tu: () => { this.a.schalte(!this.a.an); sage(this.a.an ? 'Die Automatik mischt jetzt weiter, wenn du nichts tust.' : 'Die Automatik ist aus.') } })
		this.jetzt = h('strong'); this.danach = h('span')
		this.netz = h('p.netz', { hidden: true, text: 'Deine Musik lässt sich nicht lesen' })
		this.knoepfe = Object.fromEntries([['schlange', 'Als Nächstes'], ['kiste', 'Kiste'], ['verlauf', 'Verlauf']].map(([k, n]) => [k, h('button', { type: 'button', text: n, onclick: () => { this.reiter = k; this.viel = ZEILEN; this.zeige() } })]))
		this.kopf = h('div.abendkopf'); this.liste = h('div.titelliste', { role: 'region', 'aria-label': 'Liste', tabIndex: 0 })
		this.e = h('section.abend', { 'aria-label': 'Abend' },
			h('header', {}, this.schalter, h('div.lauf', {}, this.jetzt, this.danach)), this.netz,
			h('nav.abendreiter', { 'aria-label': 'Listen' }, Object.values(this.knoepfe)), this.kopf, this.liste)
		this.a.addEventListener('liste', () => { this.alt = true })
		this.zeige()
	}

	// „+“ in der Plattenkiste legt dorthin, wo man gerade hinschaut.
	get zielName() { return this.reiter === 'kiste' ? 'die Kiste' : 'die Schlange' }
	plus(t) {
		if (this.reiter === 'kiste') this.a.inKiste(t, this.abschnitt); else this.a.einreihen(t)
		sage(`„${t.titel}“ liegt in ${this.reiter === 'kiste' ? `„${this.a.kiste.name}“` : 'der Schlange'}.`)
	}

	zeige() {
		this.alt = false
		const { a } = this, stelle = this.liste.scrollTop
		for (const [k, b] of Object.entries(this.knoepfe)) b.setAttribute('aria-pressed', String(k === this.reiter))
		this.knoepfe.schlange.textContent = a.abend.schlange.length ? `Als Nächstes · ${a.abend.schlange.length}` : 'Als Nächstes'
		this.schalter.setze(a.an)
		this[this.reiter]()
		this.liste.scrollTop = stelle
	}

	zeile(t, vor, ...knoepfe) {
		const hin = this.a.kaputt.has(t.id), lief = this.reiter !== 'verlauf' && set.liefSchon(this.a.abend, t.id).anzahl > 0
		return h('div.titelzeile' + (hin ? '.kaputt' : ''), {}, vor && h('span.vor', { text: vor }), huelle(t.titel),
			h('div.lauf', {}, h('strong', { text: t.titel }), h('span', { text: [hin ? 'nicht abspielbar' : lief ? 'lief schon' : '', t.kuenstler].filter(Boolean).join(' · ') })),
			h('span.dauer', { text: zeit(t.dauer) }), knoepfe)
	}
	fuelle(alle, bau, leer) {
		this.liste.replaceChildren(...alle.slice(0, this.viel).map(bau))
		if (alle.length > this.viel) this.liste.append(taster({ name: `Weitere ${alle.length - this.viel} zeigen`, art: 'klein mehr', tu: () => { this.viel += ZEILEN; this.zeige() } }))
		if (!alle.length) this.liste.append(h('div.leer', {}, h('p', { text: leer })))
	}

	schlange() {
		const { a } = this, q = a.abend.schlange
		this.kopf.replaceChildren(h('span', { text: q.length ? `Reicht für ${lang(set.restzeit(q, { ueberblendung: 8 }))}` : '' }), q.length ? taster({ name: 'Schlange leeren', schild: 'Leeren', art: 'klein', tu: async () => { if (await this.S.frage('Alle Titel aus der Schlange nehmen?', 'Leeren')) a.leeren() } }) : '')
		this.fuelle(q, (x, i) => this.zeile(x.t, String(i + 1),
			i > 0 && taster({ name: `${x.t.titel} als Nächstes spielen`, zeichen: 'hoch', art: 'klein rund', tu: () => a.verschiebe(x.e, 0) }),
			taster({ name: `${x.t.titel} aus der Schlange nehmen`, zeichen: 'zu', art: 'klein rund', tu: () => a.raus(x.e) })),
		'Tippe in der Plattenkiste auf +. Ist die Schlange leer, nimmt die Automatik Titel aus deiner Kiste.')
	}

	// Zwischen Zeichnen und Klick kann ein Bedienfenster die Kiste geändert oder eine andere gewählt haben. Darum erst jetzt nachsehen.
	aendereKiste(id, tu) {
		const { a } = this, i = a.kisten.findIndex((k) => k.id === id)
		if (i < 0) return sage('Diese Kiste gibt es nicht mehr.', 'fehler')
		const k = tu(a.kisten[i])
		if (a.kiste.id === id) a.setzeKiste(k); else { a.kisten[i] = k; a.geaendert(true) }
	}

	kiste() {
		const { a } = this, k = a.kiste, alle = k.abschnitte.flatMap((x) => x.titel)
		const wahl = h('select', { 'aria-label': 'Kiste wählen', onchange: () => { this.abschnitt = null; a.setzeKiste(a.kisten.find((x) => x.id === wahl.value)) } }, a.kisten.map((x) => h('option', { value: x.id, text: x.name, selected: x.id === k.id })))
		this.kopf.replaceChildren(wahl, taster({ name: 'Kiste bearbeiten', schild: 'Bearbeiten', art: 'klein', tu: () => this.bearbeite() }), h('span', { text: alle.length ? `${alle.length} Titel, ${lang(set.restzeit(alle))}` : '' }))
		const bau = (x) => x.kopf ? h('button.abschnitt', { type: 'button', 'aria-pressed': String(x.kopf.id === (this.abschnitt || k.abschnitte.at(-1).id)), title: 'Neue Titel kommen in diesen Abschnitt', onclick: () => { this.abschnitt = x.kopf.id; this.zeige() } }, h('b', { text: x.kopf.name }), h('span', { text: `${x.kopf.titel.length} Titel` }))
			: this.zeile(x.t, '', taster({ name: `${x.t.titel} in die Schlange`, zeichen: 'plus', art: 'klein rund', tu: () => { a.einreihen(x.t); sage('Liegt in der Schlange.') } }), taster({ name: `${x.t.titel} aus der Kiste nehmen`, zeichen: 'zu', art: 'klein rund', tu: () => this.aendereKiste(k.id, (da) => set.entfernen(da, x.e)) }))
		this.fuelle(k.abschnitte.flatMap((x) => [{ kopf: x }, ...x.titel]), bau, '')
	}

	verlauf() {
		const { a } = this, v = [...a.abend.verlauf].reverse()
		this.kopf.replaceChildren(h('span', { text: v.length ? `Seit ${uhrzeit(v.at(-1).von)} Uhr` : '' }), v.length ? taster({ name: 'Verlauf als Liste speichern', schild: 'Speichern', art: 'klein', tu: () => this.S.speichereDatei(new Blob(['\ufeff' + set.alsCsv(a.abend.verlauf)], { type: 'text/csv' }), 'Verlauf.csv') }) : '', v.length ? taster({ name: 'Neuen Abend beginnen', schild: 'Neuer Abend', art: 'klein', tu: async () => { if (await this.S.frage('Der Verlauf wird gelöscht. Schlange und Kisten bleiben.', 'Neuer Abend')) a.neuerAbend() } }) : '')
		this.fuelle(v, (x) => this.zeile(x.t, uhrzeit(x.von), taster({ name: `${x.t.titel} noch einmal in die Schlange`, zeichen: 'plus', art: 'klein rund', tu: () => a.einreihen(x.t) })), 'Hier steht, was heute schon lief.')
	}


	bearbeite() {
		const { a } = this, { id, name: hiess } = a.kiste, name = h('input', { value: a.kiste.name, maxLength: 60, 'aria-label': 'Name der Kiste' }), neu = h('input', { placeholder: 'Zum Beispiel: Essen, Party, Ausklang', maxLength: 60, 'aria-label': 'Neuer Abschnitt' })
		const sichern = () => { const t = name.value.trim(); if (t && t !== hiess) this.aendereKiste(id, (k) => ({ ...k, name: t })) }
		const zu = (tu) => () => { sichern(); d.close(); tu?.() }
		const d = dialog('Kiste bearbeiten', h('div', {}, h('label', {}, 'Name', name), h('label', {}, 'Neuer Abschnitt', neu)), [
			taster({ name: 'Kiste löschen', tu: zu(async () => { if (await this.S.frage(`„${hiess}“ wird gelöscht.`, 'Löschen')) a.kisteWeg(id) }) }),
			taster({ name: 'Als Liste speichern', tu: zu(() => this.S.speichereDatei(new Blob([set.alsM3u(a.kiste)], { type: 'audio/x-mpegurl' }), 'Kiste.m3u8')) }),
			taster({ name: 'Neue Kiste', tu: zu(() => { a.neueKiste(`Kiste ${a.kisten.length + 1}`); this.bearbeite() }) }),
			taster({ name: 'Fertig', art: 'haupt', tu: () => { const t = neu.value.trim(); sichern(); if (t) { a.setzeKiste(set.abschnittNeu(a.kiste, t)); this.abschnitt = a.kiste.abschnitte.at(-1).id } d.close() } })])
	}

	male() {
		const { a } = this
		if (this.alt) this.zeige()
		const v = a.vorn && a.rillen[a.vorn], r = v?.titel ? v : null, still = a.vorn && a.rillen[a.vorn === 'a' ? 'b' : 'a'], wartet = still?.titel && !still.motor && still.stelle < still.dauer - 5 && a.zustand[still.name].auto === still.titel ? still.titel : null
		const setze = (e, t) => { if (e.textContent !== t) e.textContent = t }
		setze(this.jetzt, r ? `${r.titel.titel} · noch ${zeit((r.ende - r.stelle) / r.pitch)}` : 'Gerade läuft nichts')
		const n = wartet || a.naechste.find((x) => x.t.id !== r?.titel.id)?.t
		setze(this.danach, n ? `Danach: ${n.titel}` : 'Danach: noch nichts geplant')
		this.netz.hidden = a.netz
	}
}
