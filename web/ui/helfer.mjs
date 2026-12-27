// „Hilf mir“: fragt, was jemand machen will, zeigt den Weg oder macht es selbst. Was möglich ist, steht in kern/helfer.mjs.
import { befehl, daten, passende, verstehe, vorschlaege } from '../kern/helfer.mjs'
import { MUSTER, legeMuster } from '../kern/muster.mjs'
import { liefSchon } from '../kern/set.mjs'
import * as quelle from '../quelle.mjs'
import * as speicher from '../speicher.mjs'
import { brauchtStufe } from './stufen.mjs'
import { dialog, h, sage, taster } from './teile.mjs'

const andere = (n) => (n === 'a' ? 'b' : 'a')
const padname = (n) => `${'ABCD'[Math.floor(n / 16)]}${n % 16 + 1}`
const teil = (id) => `[data-teil="${id}"]`
// Für Regler ohne eigenen Hilfetext. Schlüssel ist der Anfang des Namens.
const REGLER = [
	[/^Crossfader/, 'Links hörst du nur Platte A, rechts nur Platte B, in der Mitte beide.'], [/^Pitch /, 'Macht die Platte schneller oder langsamer. Damit gleichst du zwei Lieder an.'],
	[/^Plattenteller/, 'Zieh daran, um die Platte zu drehen. So scratchst du.'], [/^Ganzer Titel/, 'Das ganze Lied auf einen Blick. Tippen springt an die Stelle.'], [/^Wellenform/, 'Die Musik als Bild, ganz nah. Hohe Zacken sind Schläge.'],
	[/^Start und Stopp/, 'Lässt laufen und hält wieder an.'], [/^Hotcue/, 'Merkt sich eine Stelle im Lied. Noch einmal tippen springt dorthin zurück.'], [/^Loop/, 'Wiederholt ein kurzes Stück im Kreis, bis du noch einmal tippst.'],
	[/tief|Bässe/i, 'Der Bass. Laufen zwei Lieder zusammen, soll nur eines Bass haben.'], [/mitte/i, 'Die Mitten. Hier sitzen Stimmen und Gitarren.'], [/hoch|Höhen/i, 'Die Höhen. Hier sitzen Becken und Zischen.'],
	[/filter/i, 'Links wird es dumpf, rechts dünn. In der Mitte ist der Filter aus.'], [/fader|laut/i, 'Wie laut es ist.'], [/^Pad /, 'Spielt einen Klang. Oben am Pad laut, unten leise.'],
	[/^Swing/, 'Verspätet jeden zweiten kleinen Schlag. Dadurch groovt der Beat.'], [/echo/i, 'Wiederholt den Klang, immer leiser.'], [/^Sequenz/, 'Ein kurzer Beat zum Wiederholen. Du hast acht Plätze.'],
]

export class Helfer {
	constructor(S) {
		this.S = S
		this.taste = h('button.helferknopf', { type: 'button', 'aria-label': 'Hilf mir', title: 'Sag, was du machen willst. Ich zeige es dir oder mache es.', onclick: () => this.frage() }, h('b', { text: '?' }), h('span', { text: 'Hilf mir' }))
		this.zettel = h('aside.zettel', { hidden: true, role: 'status', 'aria-label': 'Hilfe' })
		this.ring = h('div.helferring', { hidden: true, 'aria-hidden': 'true' })
		document.body.append(this.ring, this.zettel)
	}

	// ---- Fragen ----
	frage() {
		this.ende()
		const { S } = this, karten = h('div.helferkarten'), lage = h('p.hinweis')
		const zeige = (liste, text) => { lage.textContent = text; karten.replaceChildren(...liste.map(({ befehl: b, daten: d }) => h('button.helferkarte', { type: 'button', text: b.titel, onclick: () => this.karte(b.id, d) }))) }
		const anfang = () => zeige(vorschlaege(S.ansicht).map((b) => ({ befehl: b, daten: {} })), 'Oder tipp auf einen Vorschlag:')
		const feld = h('input', { type: 'text', maxLength: 200, autocomplete: 'off', enterKeyHint: 'go', placeholder: 'zum Beispiel: Bau mir einen Beat', 'aria-label': 'Was willst du machen?', oninput: () => {
			if (feld.value.trim().length < 3) return anfang()
			const t = verstehe(feld.value)
			if (t.length) zeige(t, 'Meinst du das?'); else zeige(vorschlaege(S.ansicht).map((b) => ({ befehl: b, daten: {} })), 'Das kenne ich noch nicht. Das hier kann ich:')
		} })
		const form = h('form', { onsubmit: (x) => { x.preventDefault(); const t = verstehe(feld.value)[0]; if (t) this.karte(t.befehl.id, t.daten) } }, feld)
		anfang()
		this.offen('Was willst du machen?', h('div.helfer', {}, form, lage, karten), [
			h('button.taster', { type: 'button', text: 'Schule: alles der Reihe nach', onclick: () => { this.d.close(); S.schule.auf(true) } })])
		if (matchMedia('(pointer: fine)').matches) feld.focus()
	}
	offen(titel, inhalt, knoepfe) { const alt = this.d; this.d = dialog(titel, inhalt, knoepfe); alt?.close() }

	// ---- Eine Karte: erklären, dann zeigen oder machen ----
	karte(id, d = {}) {
		const b = befehl(id), w = { ...d }, wahl = h('div.helferwahl')
		if (!b) return
		this.wahl(id, w, wahl)
		const zu = (f) => async () => { this.d.close(); try { await f() } catch (e) { this.fehler(e, () => this.karte(id, w)) } }
		const direkt = ['lieder', 'suche'].includes(id) // zeigen ihr Ergebnis im selben Fenster
		const machen = b.art === 'mach' && h('button.taster.haupt', { type: 'button', text: { lieder: 'Lieder suchen', suche: 'Suchen', knopf: 'Los' }[id] || 'Mach für mich', onclick: direkt ? () => this[id](w, wahl) : zu(() => this[id](w)) })
		this.offen(b.titel, h('div.helfer', {}, h('p', { text: b.satz }), wahl), [
			h('button.taster', { type: 'button', text: 'Zurück', onclick: () => this.frage() }),
			id !== 'knopf' && h('button.taster' + (machen ? '' : '.haupt'), { type: 'button', text: 'Zeig mir', onclick: zu(() => this.fuehre(this.weg(id, w))) }), machen].filter(Boolean))
		if (id === 'suche' && w.wort) this.suche(w, wahl)
	}
	fehler(e, nochmal) {
		sage(e.message, 'fehler')
	}
	// Auswahl als Knopfreihe, eine ist immer gewählt.
	reihe(name, w, k, moeglich) {
		const e = h('div.helferreihe', { role: 'group', 'aria-label': name }, h('span.schild', { text: name }), moeglich.map(([wert, text]) => taster({ name: text, art: 'klein', schalter: true, tu: () => { w[k] = wert; stelle() } })))
		const stelle = () => moeglich.forEach(([wert], i) => e.children[i + 1].setze(w[k] === wert))
		stelle(); return e
	}
	wahl(id, w, e) {
		const { S } = this
		if (id === 'sample') {
			w.rille ??= this.laut() || (S.rillen.a.titel || !S.rillen.b.titel ? 'a' : 'b')
			const fest = w.pad, alt = fest != null && S.projekt.pads[fest].ton
			e.append(this.reihe('Von', w, 'rille', ['a', 'b'].map((n) => [n, `Platte ${n.toUpperCase()}`])), this.reihe('Wohin', w, 'pad', [...(fest != null ? [[fest, `Pad ${padname(fest)}`]] : []), [undefined, 'Nächstes freies Pad']]))
			if (alt) e.append(h('p.hinweis', { text: `Auf Pad ${padname(fest)} liegt schon ein Klang. Er wird ersetzt, mit ↶ holst du ihn zurück.` }))
		} else if (id === 'beat') { w.muster ??= 'hiphop'; e.append(this.reihe('Richtung', w, 'muster', MUSTER.map((m) => [m.id, m.name])), h('p.hinweis', { text: 'Ist dein Projekt noch leer, stelle ich auch das Tempo passend ein.' })) }
		else if (id === 'tempo') {
			const jetzt = S.projekt.bpm; w.bpm ??= Math.max(50, Math.min(200, Math.round(jetzt + (w.schritt || 5))))
			e.append(h('label', {}, `Jetzt ${Math.round(jetzt)} BPM, neu:`, h('input', { type: 'number', min: 50, max: 200, value: w.bpm, oninput: (x) => { w.bpm = Number(x.target.value) } })))
		} else if (id === 'suche') { w.rille ??= this.frei(); e.append(h('label', {}, 'Titel oder Künstler', h('input', { type: 'text', maxLength: 80, value: w.wort || '', autocomplete: 'off', oninput: (x) => { w.wort = x.target.value }, onkeydown: (x) => { if (x.key === 'Enter') { x.preventDefault(); this.suche(w, e) } } }))) }
	}

	// ---- Lage am Pult ----
	laut() {
		const { S } = this, l = ['a', 'b'].filter((n) => S.rillen[n].motor), wie = (n) => S.werk.kanaele[n].werte.fader * S.werk.kanaele[n].kreuz.gain.value
		return l.sort((x, y) => wie(y) - wie(x))[0]
	}
	frei() { const l = this.laut(); return l ? andere(l) : this.S.rillen.a.titel && !this.S.rillen.b.titel ? 'b' : 'a' }

	// ---- Machen ----
	async sample({ rille, pad }) { await this.S.aufsPad(this.S.rillen[rille], pad) }
	beat({ muster }) {
		const { S } = this, r = legeMuster(S.projekt, muster, S.klotz.seq), k = S.ansichten.klotz
		if (r.tempo) S.klotz.tempo(S.projekt.bpm)
		S.geaendert()
		// Ein laufender Beat bleibt der laufende: Umschalten entscheidet, wer spielt.
		if (!S.klotz.laeuft) S.klotz.seq = r.seq
		k.seite = 'pads'; k.neu(); S.ansichten.bass?.neu(); S.zeige('klotz')
		sage(S.klotz.laeuft ? `${r.name} liegt auf Sequenz ${r.seq + 1}. Tipp darauf, dann spielt er.` : `${r.name} liegt auf Sequenz ${r.seq + 1}. Oben startet ihn ▶.`)
	}
	tempo({ bpm }) {
		if (!(bpm >= 50 && bpm <= 200)) throw new Error('Das Tempo muss zwischen 50 und 200 liegen.')
		this.S.klotz.tempo(bpm); this.S.geaendert(); sage(`Dein Beat hat jetzt ${Math.round(bpm)} BPM.`)
	}
	angleichen() {
		const { S } = this, n = this.frei(), r = S.rillen[n], fest = S.rillen[andere(n)]
		if (!r.titel || !fest.titel) throw new Error('Dafür müssen auf beiden Platten Lieder liegen.')
		if (!r.gleichlauf(fest)) throw new Error('Ein Tempo ist noch nicht erkannt. Tipp es am Pult unter „Takt“ mit „Tap“ ein.')
		S.gleichlaufBenutzt = r; sage(`Platte ${n.toUpperCase()} läuft jetzt so schnell wie ${andere(n).toUpperCase()}.`)
	}
	wav() { this.S.exportieren() }
	zurueck() { sage(this.S.rueckgaengig() ? 'Zurückgenommen. Mit ↷ holst du es wieder.' : 'Es gibt nichts zurückzunehmen.') }

	liste(e, eintraege, leer) {
		const { S } = this, n = this.frei(), voll = S.rillen[n].motor
		e.replaceChildren(eintraege.length ? h('ul.helferliste', {}, eintraege.map(({ t, grund }) => h('li', {}, h('div', {}, h('strong', { text: t.titel }), h('span', { text: [t.kuenstler, grund].filter(Boolean).join(' · ') })),
			taster({ name: `${t.titel} vormerken`, schild: 'Merken', art: 'klein', tu: () => S.abendAnsicht.plus(t) }),
			!voll && taster({ name: `${t.titel} auf Platte ${n.toUpperCase()} legen`, schild: `Auf ${n.toUpperCase()}`, art: 'klein lade-' + n, tu: () => { this.d.close(); S.zeige('pult'); S.zeigeTeil('rille-' + n); S.auflegen(n, t) } })))) : h('p', { text: leer }))
	}
	async lieder(w, e) {
		const { S } = this, n = this.laut() || ['a', 'b'].find((x) => S.rillen[x].titel), r = S.rillen[n], d = this.d
		if (!r?.titel?.id) return e.replaceChildren(h('p', { text: r?.titel ? 'Dieses Lied kenne ich nicht. Leg eins aus der Plattenkiste auf.' : 'Leg zuerst ein Lied auf. Dann suche ich, was dazu passt.' }))
		e.replaceChildren(h('p', { text: 'Ich suche …' }))
		try {
			const t = r.titel, hole = async (g) => (await quelle.zufall(g)).titel.filter((x) => x.dauer >= 45 && x.dauer < 900 && x.id !== t.id), befunde = new Map()
			let gefunden = await hole(t.genre || '')
			if (!gefunden.length && t.genre) gefunden = await hole('')
			await Promise.all(gefunden.map(async (x) => { const g = (await speicher.titelHolen(x.id).catch(() => null))?.gitter; if (g) befunde.set(x.id, { bpm: g.bpm }) }))
			if (this.d !== d || !d.isConnected) return
			this.liste(e, passende({ ...t, bpm: r.bpm || null, camelot: r.tonart?.camelot }, gefunden, { befunde, lief: (id) => liefSchon(S.abend.abend, id).anzahl > 0 }), 'Dazu habe ich gerade nichts gefunden. Versuch es noch einmal.')
			e.prepend(h('p.hinweis', { text: `Passend zu „${t.titel}“. Das Tempo kenne ich nur von Liedern, die schon einmal auflagen.` }))
		} catch (x) { if (this.d === d) { e.replaceChildren(); this.fehler(x, () => this.karte('lieder')) } }
	}
	async suche(w, e) {
		const wort = (w.wort || '').trim(), d = this.d
		if (wort.length < 2) return sage('Tipp zuerst einen Titel oder Künstler ein.')
		e.querySelector('.ergebnis')?.remove(); const aus = h('div.ergebnis', {}, h('p', { text: 'Ich suche …' })); e.append(aus)
		try { const { titel } = await quelle.suche(wort); if (this.d === d && aus.isConnected) this.liste(aus, titel.slice(0, 12).map((t) => ({ t })), 'Nichts gefunden. Versuch es mit weniger Wörtern.') } catch (x) { if (this.d === d) { aus.remove(); this.fehler(x, () => this.karte('suche', w)) } }
	}

	// ---- Zeigen: ein Handgriff nach dem anderen ----
	weg(id, w) {
		const { S } = this, n = w.rille || this.frei(), N = n.toUpperCase(), alt = andere(n), pult = (t, ziel) => () => { S.zeige('pult'); S.ansichten.pult.stelle(t, ziel) }, klotz = (s) => () => { S.zeige('klotz'); Object.assign(S.ansichten.klotz, { seite: s, kreis: false }).zeigeSeite() }
		const reiter = (ansicht, art, s) => () => { S.zeige(ansicht); document.querySelector(`.${art} .blattreiter [data-seite=${s}]`)?.click() }
		const reihe = (r, k) => () => { pult('rille-' + r)(); S.ansichten.pult.reihen[r](k) }
		return {
			lieder: [[pult('kiste'), '.kiste input[type=search]', 'Such hier nach einem Künstler, der dazu passt.'], [pult('kiste'), '.kiste .titelliste', `Such dir ein Lied aus. ${N} legt es auf die freie Platte, + merkt es für später vor.`]],
			suche: [[pult('kiste'), '.kiste input[type=search]', 'Tipp hier den Titel oder Künstler ein.'], [pult('kiste'), '.kiste .titelliste', `Tipp beim Lied auf ${N}. Dann liegt es auf Platte ${N}.`], [pult('rille-' + n), teil(`rille-${n}-start`), '▶ lässt die Platte laufen.']],
			angleichen: [[pult('rille-' + n), teil(`rille-${n}-gleichlauf`), `Gleichlauf macht Platte ${N} so schnell wie ${alt.toUpperCase()} und legt die Schläge übereinander.`]],
			uebergang: [[pult('rille-' + n), teil(`rille-${n}-start`), `Auf Platte ${N} liegt das nächste Lied? Dann lass es mit ▶ loslaufen.`], [pult('rille-' + n), teil(`rille-${n}-gleichlauf`), 'Gleichlauf bringt beide Lieder in denselben Takt.'], [pult('mischpult', `mix-${alt}-aus-tief`), teil(`mix-${alt}-aus-tief`), `Nimm bei ${alt.toUpperCase()} den Bass weg. Zwei Bässe zusammen klingen matschig.`], [pult('mischpult'), teil('crossfader'), `Schieb langsam zu ${N}. Nimm dir mindestens acht Schläge Zeit.`]],
			sample: [[reihe(n, 'loop'), teil(`rille-${n}-loop4`), 'Lass die Platte laufen und tipp an einer schönen Stelle auf 4. Dann wiederholen sich vier Schläge.'], [reihe(n, 'hot'), teil(`rille-${n}-auf-pad`), '„Aufs Pad“ kopiert dieses Stück auf ein freies Pad.'], [klotz('pads'), '.padfeld', 'Hier liegt es jetzt. Tipp darauf, um es zu spielen.']],
			beat: [[klotz('raster'), '.rasterzeile .zelle', 'Jedes Kästchen ist ein kurzer Moment. Oben ist die Kick, der tiefe Schlag. Setz sie auf Kästchen 1 und 9.'], [klotz('raster'), '.rasterzeile:nth-child(3) .zelle:nth-of-type(7)', 'Die dritte Zeile ist die Snare. Setz sie auf Kästchen 5 und 13.'], [klotz('raster'), teil('start'), 'Hier startet dein Beat. Du kannst weiterbauen, während er läuft.']],
			tempo: [[klotz('pads'), '.bpmfeld', 'Tipp hier das Tempo ein. 90 ist Hip-Hop, 124 ist House.']],
			einspielen: [[klotz('pads'), teil('aufnahme'), 'Drück ●. Du hörst vier Klicks, danach nimmt das Studio auf.'], [klotz('pads'), '.padfeld', 'Trommel auf den Pads. Das Studio rückt die Schläge gerade.'], [klotz('pads'), teil('start'), 'Hier hältst du wieder an.']],
			bass: [[reiter('bass', 'bass', 'noten'), '.bass-raster', 'Tipp in das Feld, um Töne zu setzen. Weiter oben klingt höher. Fang mit einem Ton ganz links an.'], [reiter('bass', 'bass', 'klang'), '.bass-regler', 'Hier änderst du, wie der Bass klingt.'], [() => S.zeige('bass'), teil('start'), 'Hier hörst du ihn zusammen mit dem Beat.']],
			stimme: [[reiter('band', 'bandansicht', 'stimme'), teil('stimme-mikro'), 'Setz Kopfhörer auf und schalte das Mikrofon ein. Der Browser fragt einmal nach.'], [reiter('band', 'bandansicht', 'stimme'), teil('stimme-tonhilfe'), 'Tonhilfe zieht schiefe Töne gerade.'], [reiter('band', 'bandansicht', 'band'), teil('band-aufnahme'), 'Hier nimmst du auf.']],
			wav: [[klotz('lied'), '.klotz .blatt', 'Unter „Lied“ stellst du deine Sequenzen hintereinander. Dort steht auch der Knopf für die WAV-Datei.']],
			zurueck: [[klotz('pads'), '#leiste [aria-label=Rückgängig]', '↶ nimmt die letzte Änderung zurück, ↷ holt sie wieder.']],
		}[id] || []
	}
	fuehre(schritte) {
		this.ende()
		if (!schritte.length) return
		let i = 0
		const zeige = () => {
			const [bereite, ziel, text] = schritte[i], letzter = i === schritte.length - 1
			bereite(); if (typeof ziel === 'string' && document.querySelector(ziel)?.closest('.mehrfeld')) this.S.klappeMehr(true)
			this.zettel.replaceChildren(h('small', { text: schritte.length > 1 ? `Schritt ${i + 1} von ${schritte.length}` : 'So geht’s' }), h('p', { text }), h('div.zeile', {},
				h('button.taster', { type: 'button', text: 'Schluss', onclick: () => this.ende() }), i > 0 && h('button.taster', { type: 'button', text: 'Zurück', onclick: () => { i--; zeige() } }),
				h('button.taster.haupt', { type: 'button', text: letzter ? 'Alles klar' : 'Weiter', onclick: () => { if (letzter) return this.ende(); i++; zeige() } })))
			this.zettel.hidden = false; this.ziel = ziel; this.markiere()
		}
		this.weiter = () => { if (i < schritte.length - 1) { i++; zeige() } }
		zeige()
	}
	// Der Ring folgt dem Ziel, auch wenn sich das Fenster dreht. Der Zettel weicht ihm aus.
	markiere() {
		if (!this.ziel) return
		const e = typeof this.ziel === 'string' ? [...document.querySelectorAll(this.ziel)].find((x) => x.checkVisibility()) : this.ziel, r = e?.getBoundingClientRect()
		this.ring.hidden = !r?.width
		if (r?.width) {
			Object.assign(this.ring.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' })
			this.zettel.classList.toggle('oben', r.top + r.height / 2 > innerHeight / 2)
		}
	}
	male() { if (this.ziel) this.markiere() }

	// ---- „Was macht dieser Knopf?“ ----
	knopf() {
		this.ende(); document.body.classList.add('fragt')
		this.zettel.replaceChildren(h('p', { text: 'Tipp auf irgendeinen Knopf. Er tut nichts, ich erkläre ihn nur.' }), h('div.zeile', {}, h('button.taster.haupt', { type: 'button', text: 'Fertig', onclick: () => this.ende() })))
		this.zettel.classList.remove('oben'); this.zettel.hidden = false
		const halt = (x) => {
			if (x.target.closest?.('.zettel') || (x.type === 'keydown' && x.key === 'Tab')) return
			if (x.type === 'keydown' && x.key === 'Escape') return this.ende()
			x.preventDefault(); x.stopImmediatePropagation()
			if (x.type !== 'pointerdown' && !(x.type === 'keydown' && ['Enter', ' '].includes(x.key))) return
			const e = x.target.closest?.('button,select,input,a,[role=slider],[role=img]'); if (!e) return
			const name = e.getAttribute('aria-label') || e.textContent.trim(), eigen = e.title && e.title !== name ? e.title : ''
			const text = eigen || REGLER.find(([r]) => r.test(name))?.[1] || 'Dazu habe ich noch keine Erklärung.'
			this.ziel = e; this.zettel.querySelector('p').replaceChildren(h('b', { text: name }), h('br'), text); this.markiere()
		}
		const arten = ['pointerdown', 'pointerup', 'mousedown', 'click', 'dblclick', 'change', 'input', 'wheel', 'keydown']
		for (const a of arten) addEventListener(a, halt, { capture: true, passive: false })
		this.fragtEnde = () => { for (const a of arten) removeEventListener(a, halt, { capture: true }) }
	}
	ende() { this.fragtEnde?.(); this.fragtEnde = null; document.body.classList.remove('fragt'); this.ziel = null; this.ring.hidden = this.zettel.hidden = true }
}
