// Was Bedienfenster am Abend sehen und ändern dürfen. Läuft nur im Tab mit dem Ton, nur er speichert.
import * as set from '../kern/set.mjs'
import { Absage } from '../kern/leitung.mjs'
import { merkbar, normal } from './abend.mjs'
import { allesGesichert } from '../abendspeicher.mjs'

const name = (x) => { const s = typeof x === 'string' ? [...x.trim()].slice(0, 60).join('') : ''; if (!s) throw new Absage('Da fehlt ein Name.'); return s }
const alle = (k) => k.abschnitte.flatMap((a) => a.titel)
// Titel ohne Kennung bleiben hier.
const zeige = (t) => merkbar(t) ? { id: t.id, titel: t.titel, kuenstler: t.kuenstler } : { id: '', titel: 'Eigene Datei', kuenstler: '' }
const WEG = 'Dieser Titel ist nicht mehr in der Liste.'

// Zur Nummer gehört immer der Titel. Alte Kisten haben noch gezählte Nummern, die es in jeder Kiste gibt.
function finde(liste, wen) {
	const x = liste.find((y) => y.e === wen?.e && y.t.id === wen?.id)
	if (!x) throw new Absage(WEG)
	return x
}
// Ziel als Nachbar statt als Zahl: Inzwischen kann vorn etwas weggespielt sein.
function stelle(liste, x, vor) {
	const rest = liste.filter((y) => y !== x)
	return vor === 'anfang' ? 0 : vor == null ? rest.length : rest.indexOf(finde(rest, vor))
}

export class Leitstelle {
	// beschaeftigt() sagt, ob im Tab mit dem Ton gerade ein Dialog offen ist.
	constructor(abend, { beschaeftigt = () => false } = {}) {
		this.a = abend; this.fakten = new WeakMap(); this.zaehler = 0
		const mit = (tu) => (d) => { const k = this.kiste(d.kiste); this.ersetze(k, tu(k, d)) }
		this.befehle = {
			einreihen: ({ titel, zuerst }) => {
				if (!merkbar(titel)) throw new Absage('In die Schlange passen nur Titel aus der Plattenkiste.')
				const vorher = this.a.abend
				this.a.einreihen(titel, zuerst === true)
				if (this.a.abend === vorher) throw new Absage('Die Schlange ist voll.')
			},
			verschieben: ({ wen, vor }) => { const l = this.a.abend.schlange, x = finde(l, wen); this.a.verschiebe(x.e, stelle(l, x, vor)) },
			entfernen: ({ wen }) => this.a.raus(finde(this.a.abend.schlange, wen).e),
			kisteLesen: ({ kiste }) => { const k = this.kiste(kiste); return { kiste: k, stand: this.fakt(k).stand } },
			// Ab hier spielt die Automatik aus dieser Kiste. Alle anderen Befehle lassen die Wahl in Ruhe.
			kisteSpielen: ({ kiste }) => {
				const k = this.kiste(kiste); if (k === this.a.kiste) return
				// „Kiste bearbeiten“ und „Löschen“ meinen dort immer die aktive Kiste. Die darf unter dem Dialog nicht wechseln.
				if (beschaeftigt()) throw new Absage('Im Tab mit dem Ton ist gerade ein Dialog offen. Schließ ihn zuerst.')
				this.a.setzeKiste(k)
			},
			kisteNeu: (d) => {
				const k = set.neueKiste(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''), name(d.name))
				this.a.kisten.push(k); this.a.geaendert(true)
				return k.id
			},
			kisteName: mit((k, d) => ({ ...k, name: name(d.name) })),
			kisteAbschnitt: mit((k, d) => { const n = name(d.name); try { return set.abschnittNeu(k, n) } catch { throw new Absage('Mehr Abschnitte passen nicht in die Kiste.') } }),
			kisteRein: mit((k, { titel, abschnitt }) => {
				if (!merkbar(titel)) throw new Absage('In die Kiste passen nur Titel aus der Plattenkiste.')
				const ziel = k.abschnitte.find((x) => x.id === abschnitt) || k.abschnitte.at(-1)
				try { return set.einfuegen(k, ziel.id, normal(titel)) } catch { throw new Absage('Die Kiste ist voll.') }
			}),
			kisteRaus: mit((k, d) => set.entfernen(k, finde(alle(k), d.wen).e)),
			kisteSchieben: mit((k, d) => {
				const x = finde(alle(k), d.wen), ziel = k.abschnitte.find((y) => y.id === d.abschnitt)
				if (!ziel) throw new Absage('Diesen Abschnitt gibt es nicht mehr.')
				return set.verschieben(k, x.e, ziel.id, stelle(ziel.titel, x, d.vor))
			}),
		}
	}

	kiste(id) { const k = this.a.kisten.find((x) => x.id === id); if (!k) throw new Absage('Diese Kiste gibt es nicht mehr.'); return k }
	// Nicht über setzeKiste: Das würde die Kiste auch auswählen und der Automatik das Programm wechseln.
	ersetze(alt, neu) {
		const { a } = this
		a.kisten[a.kisten.indexOf(alt)] = neu
		if (a.kiste.id === neu.id) a.kiste = neu
		a.geaendert(true)
	}
	// Jede Änderung macht aus einer Kiste ein neues Objekt. Darum genügt es, jedes einmal zu zählen.
	fakt(k) {
		let f = this.fakten.get(k)
		if (!f) { const t = alle(k); this.fakten.set(k, f = { stand: ++this.zaehler, anzahl: t.length, dauer: t.reduce((s, x) => s + x.t.dauer, 0) }) }
		return f
	}

	liste() {
		const { a } = this
		return {
			schlange: a.abend.schlange, aktiv: a.kiste.id, kisten: a.kisten.map((k) => ({ id: k.id, name: k.name, ...this.fakt(k) })),
			lief: [...new Set(a.abend.verlauf.filter((v) => v.bis !== null).map((v) => v.t.id))], kaputt: [...a.kaputt],
		}
	}
	puls() {
		const { a } = this, r = a.vorn && a.rillen[a.vorn]?.titel ? a.rillen[a.vorn] : null, still = r && a.rillen[a.vorn === 'a' ? 'b' : 'a']
		// Liegt schon etwas Automatisches auf der stillen Platte, kommt das zuerst.
		const wartet = still?.titel && !still.motor && still.stelle < still.dauer - 5 && a.zustand[still.name].auto === still.titel ? still.titel : null
		const n = wartet || a.naechste.find((x) => x.t.id !== r?.titel.id)?.t, rest = r ? (r.ende - r.stelle) / r.pitch : 0
		return { jetzt: r && zeige(r.titel), rest: Number.isFinite(rest) ? Math.max(0, Math.round(rest)) : 0, danach: n ? zeige(n) : null, an: a.an, netz: a.netz, sichert: a.schreiben, voll: !allesGesichert() }
	}
}
