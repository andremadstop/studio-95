// Die Schule: kurze Aufgaben am echten Gerät. Das Studio merkt selbst, wann eine geschafft ist.
import { brauchtStufe } from './stufen.mjs'
import { beschrifte, h, sage, taster } from './teile.mjs'
import { RHYTHMUS, UEBUNG, lage } from '../kern/rhythmus.mjs'

const ORT = 'studio95.schule'
const laufen = (S) => S.rillen.a.motor && S.rillen.b.motor
const abstand = (S) => { const a = S.rillen.a.abweichung(S.rillen.b); return a === null ? 1 : Math.abs(a) }
const noten = (S, f) => S.projekt.sequenzen[S.klotz.seq].ereignisse.filter(f)
const auf = (S, pad16, schritte) => schritte.every((i) => noten(S, (e) => e.pad % 16 === pad16 && Math.abs(e.t - i * 24) < 8).length)

// Ab Stufe 2 liegt „Aufs Pad“ in der Reihe der Cues: Sitzt der Loop, blättert die Schule einmal dorthin.
const zumPad = (S, z) => { for (const n of 'ab') if (S.rillen[n].loop && !z['um' + n]) { z['um' + n] = 1; if (document.body.dataset.stufe !== '1') S.ansichten.pult.reihen[n]('hot') } }
// pruefe gibt 0…1 zurück. `halten`: So viele Sekunden muss es am Stück stimmen.
export const AUFGABEN = [
	{ id: 'auflegen', kurs: 'DJ', ort: 'pult', teil: 'kiste', titel: 'Leg deine erste Platte auf', text: 'Füg zuerst eigene Musik hinzu. Tippe dann bei einem Titel auf A. Dann drück oben bei A auf ▶.', warum: 'A und B sind zwei Plattenspieler. Einer spielt, auf dem anderen bereitest du den nächsten Titel vor.', pruefe: (S) => (S.rillen.a.motor ? 1 : S.rillen.a.titel ? 0.5 : 0) },
	{ id: 'scratch', kurs: 'DJ', ort: 'pult', titel: 'Der erste Scratch', text: 'Fass die Platte an und schieb sie im Rhythmus vor und zurück, mindestens acht Mal.', warum: 'Du bewegst den Klang mit der Hand. Schnell klingt hoch, langsam klingt tief.', beginne: (z) => { z.n = 0; z.r = 0 }, pruefe: (S, z) => { for (const r of [S.rillen.a, S.rillen.b]) if (r.haelt) { const v = Math.sign(Math.round(r.stand.tempo * 2)); if (v && v !== z.r) { z.r = v; z.n++ } } return Math.min(1, z.n / 9) } },
	{ id: 'eq', kurs: 'DJ', ort: 'pult', teil: 'mischpult', ziel: 'mix-a-aus-tief', titel: 'Hör, was der Bass macht', text: 'Lass eine Platte laufen. Nimm in der Mitte mit „Bass“ den Bass weg und hol ihn nach ein paar Schlägen zurück.', warum: 'Laufen zwei Titel zusammen, soll immer nur einer Bass haben. Sonst wird es matschig.', beginne: (z) => { z.weg = 0 }, pruefe: (S, z, dt) => { const w = [S.werk.kanaele.a.werte, S.werk.kanaele.b.werte].some((x) => x.kill.tief); if (w && (S.rillen.a.motor || S.rillen.b.motor)) z.weg += dt; return z.weg > 1.5 ? (w ? 0.7 : 1) : z.weg / 2.2 } },
	{ id: 'tempo', stufe: 2, vonHand: true, kurs: 'DJ', ort: 'pult', titel: 'Gleiches Tempo mit dem Pitch', text: 'Lege auch auf B einen Titel mit ähnlichem Tempo. Bring beide BPM-Zahlen mit dem Pitch-Regler auf weniger als 0,3 Unterschied. Nicht „Gleichlauf“ drücken!', warum: 'Mit dem Pitch dreht sich die Platte schneller oder langsamer. Dabei ändert sich auch die Tonhöhe, wie bei echtem Vinyl.', beginne: (z, S) => { S.gleichlaufBenutzt = false }, halten: 2, pruefe: (S) => (!S.gleichlaufBenutzt && S.rillen.a.gitter && S.rillen.b.gitter && laufen(S) && Math.abs(S.rillen.a.bpm - S.rillen.b.bpm) < 0.3 ? 1 : 0) },
	{ id: 'beatmatch', stufe: 2, vonHand: true, kurs: 'DJ', ort: 'pult', teil: 'rille-b', titel: 'Beatmatching nach Gehör', text: 'Beide Platten laufen gleich schnell. Schieb B mit + und − so hin, dass die Schläge genau übereinander liegen. Halte es acht Sekunden.', warum: 'Klingt es wie ein galoppierendes Pferd, liegen die Schläge daneben. Klingt es wie eine Trommel, passt es.', beginne: (z, S) => { S.gleichlaufBenutzt = false }, halten: 8, pruefe: (S) => (!S.gleichlaufBenutzt && laufen(S) && abstand(S) < 0.03 ? 1 : 0) },
	{ id: 'uebergang', kurs: 'DJ', ort: 'pult', teil: 'mischpult', titel: 'Dein erster Übergang', text: 'Zieh den Crossfader langsam von ganz links nach ganz rechts, während beide im Takt laufen. Nimm dir mindestens acht Schläge Zeit.', warum: 'Ein guter Übergang fällt niemandem auf. Tausch in der Mitte die Bässe.', beginne: (z) => { z.t = null }, pruefe: (S, z) => { const x = S.werk.kreuz, t = S.werk.ctx.currentTime; if (!laufen(S) || abstand(S) > 0.06) { z.t = null; return 0 } if (x < 0.03) z.t = t; if (z.t === null) return 0; if (x > 0.97) { const s = t - z.t; z.t = null; return s > 480 / S.rillen.a.bpm ? 1 : 0 } return x * 0.9 } },
	{ id: 'grundbeat', kurs: 'Beats', ort: 'klotz', titel: 'Der Grundbeat', text: 'Setz im Raster Bank A, Takt 1: Kick (1) auf Schritt 1 und 9, Snare (3) auf 5 und 13, Hat (5) auf jeden zweiten Schritt.', warum: 'Kick auf 1 und 3, Snare auf 2 und 4: Darauf stehen fast alle Hip-Hop-Beats.', pruefe: (S) => (Number(auf(S, 0, [0, 8])) + Number(auf(S, 2, [4, 12])) + Number(auf(S, 4, [0, 2, 4, 6, 8, 10, 12, 14]))) / 3 },
	{ id: 'swing', stufe: 2, kurs: 'Beats', ort: 'klotz', titel: 'Der Beat nickt', text: 'Setz ein paar Hats auf gerade Schritte (2, 4, 6 …) und lass den Beat laufen. Dreh oben Swing erst ganz auf 50, hör hin, und dann auf 58 bis 66.', warum: 'Swing verspätet jeden zweiten kleinen Schlag. Damit klingt eine Maschine wie ein Mensch.', beginne: (z) => { z.gerade = false }, halten: 4, pruefe: (S, z) => { if (S.klotz.laeuft && S.projekt.swing <= 51) z.gerade = true; return (z.gerade && S.klotz.laeuft && S.projekt.swing >= 58 && S.projekt.swing <= 66 && noten(S, (e) => e.t % 48 >= 18 && e.t % 48 <= 30).length >= 2 ? 1 : 0) } },
	{ id: 'einspielen', kurs: 'Beats', ort: 'klotz', titel: 'Spiel ihn selbst ein', text: 'Drück oben auf ● und spiel nach vier Klicks mindestens acht Schläge auf den Pads. Das Raster rückt sie gerade.', warum: 'Von Hand gespielte Beats haben Lautes und Leises. Genau das macht sie lebendig.', beginne: (z) => { z.n = 0 }, ereignis: (z, was, S) => { if (was === 'pad' && S.klotz.aufnahme && S.klotz.tick > -48) z.n++ }, pruefe: (S, z) => Math.min(1, z.n / 8) },
	{ id: 'sampeln', kurs: 'Beats', ort: 'pult', reihe: 'loop', titel: 'Sample eine Platte', text: 'Such auf einer Rille eine schöne Stelle, mach mit „Loop“ und 4 vier Schläge daraus und drück „Aufs Pad“.', warum: 'So entstanden die Beats der Neunziger: ein kurzes Stück alte Platte, neu zusammengesetzt.', beginne: (z) => { z.ok = 0 }, ereignis: (z, was) => { if (was === 'sample') z.ok = 1 }, pruefe: (S, z) => { zumPad(S, z); return z.ok } },
	{ id: 'chop', stufe: 2, kurs: 'Beats', ort: 'klotz', titel: 'Zerschneiden und neu legen', text: 'Wähl das Pad mit deinem Sample, geh auf „Schneiden“ und verteil es auf Pads. Dann spiel die Stücke in neuer Reihenfolge.', warum: 'Aus einer bekannten Stelle wird so etwas Eigenes.', beginne: (z) => { z.c = 0; z.n = 0 }, ereignis: (z, was) => { if (was === 'chop') z.c = 1; if (was === 'pad' && z.c) z.n++ }, pruefe: (S, z) => z.c * 0.5 + Math.min(0.5, z.n / 16) },
	{ id: 'bass', kurs: 'Produktion', ort: 'bass', titel: 'Ein Bass dazu', text: 'Setz mindestens vier Töne. Fang auf dem ersten Schlag mit dem Grundton an und lass Lücken.', warum: 'Kick und Bass sind ein Team: Sie spielen zusammen oder gehen sich aus dem Weg.', pruefe: (S) => { const b = S.projekt.sequenzen[S.klotz.seq].bass; return Math.min(1, b.length / 4) * (b.some((e) => e.t < 24) ? 1 : 0.7) } },
	{ id: 'lied', kurs: 'Produktion', ort: 'klotz', titel: 'Aus dem Beat wird ein Lied', text: 'Kopier deine Sequenz, ändere etwas, und bau unter „Lied“ mindestens drei Abschnitte.', warum: 'Ein Lied lebt davon, dass etwas dazukommt oder wegfällt. Lass am Anfang die Kick weg.', pruefe: (S) => Math.min(1, S.projekt.lied.length / 3) * (new Set(S.projekt.lied.map((x) => x.seq)).size > 1 ? 1 : 0.6) },
	{ id: 'export', kurs: 'Produktion', ort: 'klotz', titel: 'Fertig machen', text: 'Speicher dein Lied unter „Lied“ als WAV. Hör es danach auf dem Handy oder im Auto.', warum: 'Auf anderen Lautsprechern hörst du sofort, ob der Bass zu laut ist.', beginne: (z) => { z.ok = 0 }, ereignis: (z, was) => { if (was === 'export') z.ok = 1 }, pruefe: (S, z) => z.ok },
	...RHYTHMUS.map((a) => ({ kurs: 'Rhythmus', ort: 'klotz', ...a, ereignis: a.ereignis && ((z, was, S) => a.ereignis(z, was, lage(S))), pruefe: (S, z) => (S.projekt.id === UEBUNG && S.uebungAn === a.id ? Number(a.pruefe(lage(S), z)) : 0) })),
]

export class Schule {
	constructor(S) {
		this.S = S
		let alt; try { alt = JSON.parse(localStorage.getItem(ORT)) } catch { /* neu anfangen */ }
		this.geschafft = new Set((Array.isArray(alt) ? alt : []).filter((x) => AUFGABEN.some((a) => a.id === x)))
		this.schalter = h('button.schulknopf', { type: 'button', 'aria-expanded': 'false', onclick: () => this.auf(this.e.hidden) })
		this.liste = h('div.aufgaben'); this.klappe = h('details.alle', { open: innerWidth >= 1700 }, h('summary', { text: 'Alle Aufgaben' }), this.liste); this.karte = h('div.aufgabe', { 'aria-live': 'polite' })
		this.e = h('aside.schule', { hidden: true, 'aria-label': 'Schule' }, h('header', {}, h('h2', { text: 'Schule' }), taster({ name: 'Schule schließen', zeichen: 'zu', art: 'klein rund', tu: () => this.auf(false) })), this.karte, this.klappe)
		this.waehle(AUFGABEN.find((a) => !this.geschafft.has(a.id)) || AUFGABEN[0], true)
	}

	auf(an) {
		if (!an && this.S.projekt?.id === UEBUNG) { if (this.S.nimmtAuf()) return; this.S.uebeNicht() }
		if (an) brauchtStufe(this.aktuell.stufe || 1); this.e.hidden = !an; document.body.classList.toggle('mit-schule', an); this.S.formen(); this.schalter.setAttribute('aria-expanded', String(an)); if (an && !this.aktuell.beat) this.hin() // Eine Rhythmus-Aufgabe tauscht das Projekt: nur auf Knopfdruck.
	}

	// Dahin, wo die Tasten der Aufgabe liegen: Sonst steht oben „Schieb B mit +“, und unten ist die Musikliste offen.
	hin() { const { ort, teil = 'rille-a', reihe, ziel, beat } = this.aktuell; if (beat) return this.S.uebe(this.aktuell); if (this.S.projekt?.id === UEBUNG) this.S.uebeNicht(); this.S.zeige(ort); if (ort === 'pult') this.S.ansichten.pult.stelle(teil, ziel); if (reihe) for (const n of 'ab') { this.z['um' + n] = 0; this.S.ansichten.pult.reihen[n](reihe) } }

	waehle(a, still) {
		this.aktuell = a; this.z = {}; this.gehalten = 0; this.fertig = false; a.beginne?.(this.z, this.S)
		this.balken = h('progress', { max: 1, value: 0, 'aria-label': 'Fortschritt' }); this.lob = h('p.lob')
		this.karte.classList.remove('fertig'); this.karte.replaceChildren(h('h3', { text: a.titel }), h('p', { text: a.text }), this.balken, this.lob, h('p.warum', { text: a.warum }), ...((this.starter = a.beat ? h('button.taster.klein.starter', { type: 'button', text: 'Aufgabe starten', onclick: () => (this.S.uebungAn === a.id ? this.auf(false) : this.waehle(a)) }) : null) ? [this.starter] : []))
		this.zeigeListe(); if (!still) { brauchtStufe(a.stufe || 1); this.hin(); if (document.body.dataset.flaeche !== 'gross') this.klappe.open = false; this.e.scrollTop = 0 }
	}

	zeigeListe() {
		beschrifte(this.schalter, 'hut', `${this.geschafft.size}/${AUFGABEN.length}`); this.schalter.setAttribute('aria-label', `Schule ${this.geschafft.size}/${AUFGABEN.length}`)
		this.liste.replaceChildren(...['DJ', 'Beats', 'Produktion', 'Rhythmus'].map((k) => h('section', {}, h('h3', { text: k }), AUFGABEN.filter((a) => a.kurs === k).map((a) => h('button', { type: 'button', 'aria-current': String(a === this.aktuell), onclick: () => this.waehle(a) }, h('i', { text: this.geschafft.has(a.id) ? '✓' : '○', 'aria-label': this.geschafft.has(a.id) ? 'geschafft' : 'offen' }), a.titel)))))
	}

	ereignis(was) { if (!this.e.hidden) this.aktuell.ereignis?.(this.z, was, this.S) }

	male() {
		const t = performance.now(), dt = Math.min(0.1, (t - (this.zuletzt || t)) / 1000); this.zuletzt = t
		if (this.e.hidden) return
		if (this.starter) { const t = this.S.uebungAn === this.aktuell.id ? 'Zurück zu meinem Beat' : 'Aufgabe starten'; if (this.starter.textContent !== t) this.starter.textContent = t }
		if (this.fertig) return
		if (this.aktuell.vonHand && this.S.gleichlaufBenutzt) { // sonst wäre die Aufgabe ohne Erklärung nicht mehr zu schaffen
			this.S.gleichlaufBenutzt.setzePitch(1); this.S.gleichlaufBenutzt = false; this.gehalten = 0
			sage('Hier zählt deine Hand: Der Pitch steht wieder auf null. Versuch es ohne „Gleichlauf“.')
		}
		const a = this.aktuell; let x = a.pruefe(this.S, this.z, dt)
		if (a.halten) { this.gehalten = x >= 1 ? this.gehalten + dt : Math.max(0, this.gehalten - dt * 2); x = Math.min(1, this.gehalten / a.halten) }
		if (Math.abs(this.balken.value - x) > 0.005) this.balken.value = x
		if (x < 1) return
		this.fertig = true; this.karte.classList.add('fertig'); this.geschafft.add(a.id); localStorage.setItem(ORT, JSON.stringify([...this.geschafft])); this.zeigeListe()
		const weiter = AUFGABEN[AUFGABEN.indexOf(a) + 1]
		this.lob.replaceChildren('Geschafft! ', weiter ? h('button.taster.haupt', { type: 'button', text: `Weiter: ${weiter.titel}`, onclick: () => this.waehle(weiter) }) : 'Das war die letzte Aufgabe. Jetzt gehört das Studio dir.')
		sage(`Geschafft: ${a.titel}`)
	}
}
