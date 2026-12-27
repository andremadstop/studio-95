// Ein Plattenspieler mit Taktgitter, Hotcues, Loop und Gleichlauf.
import { alsInt16 } from '../kern/platte.mjs'
import { phase, tempoPassend } from '../kern/uhr.mjs'

export class Rille extends EventTarget {
	constructor(werk, name) {
		super()
		this.werk = werk; this.name = name; this.ctx = werk.ctx
		this.knoten = new AudioWorkletNode(this.ctx, 'platte', { numberOfInputs: 0, outputChannelCount: [2] })
		this.knoten.connect(werk.kanaele[name].trimm)
		this.knoten.port.onmessage = ({ data: d }) => {
			if (d.schnitt) { this.warten.get(d.schnitt.nr)?.(d.schnitt); this.warten.delete(d.schnitt.nr) }
			else {
				this.stand = d
				// Die Platte ist ausgelaufen. Das muss auch im verdeckten Tab ankommen, wo kein Bild mehr gezeichnet wird.
				if (this.motor && !d.motor && this.dauer && d.stelle >= this.dauer * this.rate) this.start(false)
			}
		}
		this.warten = new Map(); this.nummer = 0
		this.stand = { stelle: 0, tempo: 0, motor: false, zeit: 0 }
		this.bereich = 0.08; this.leeren()
	}

	leeren() { this.titel = null; this.wellen = null; this.gitter = null; this.tonart = null; this.dauer = 0; this.cue = 0; this.hotcues = [null, null, null, null]; this.loop = null; this.pitch = 1; this.motor = false; this.messung = null }
	sende(d, t) { this.knoten.port.postMessage(d, t) }
	melde(was) { this.dispatchEvent(new CustomEvent('stand', { detail: was })) }
	get rate() { return this.ctx.sampleRate }
	// Stelle in Sekunden, zwischen zwei Meldungen hochgerechnet
	get stelle() { const s = this.stand; return s.stelle / this.rate + (this.haelt ? 0 : s.tempo * Math.max(0, Math.min(0.1, this.ctx.currentTime - s.zeit))) }
	get bpm() { return this.gitter ? this.gitter.bpm * this.pitch : 0 }

	// `gilt` wird erst direkt vor dem Tausch gefragt: Bis dahin kann der DJ längst etwas anderes gestartet haben.
	async lade(titel, bytes, analysiere, gilt = () => true) {
		this.auftrag = titel
		const b = await this.ctx.decodeAudioData(bytes)
		if (this.auftrag !== titel || !gilt()) return false
		if (b.duration > 905) throw new Error('Der Titel ist länger als 15 Minuten.')
		const l = b.getChannelData(0), r = b.numberOfChannels > 1 ? b.getChannelData(1) : l
		const pl = alsInt16(l), pr = r === l ? pl : alsInt16(r)
		if (this.motor) this.start(false)
		this.leeren(); this.titel = titel; this.werk.kanaele[this.name].trimmen(null, false); this.dauer = b.duration; this.haelt = false
		this.sende({ lade: { l: pl, r: pr }, pitch: 1, loop: null }, pr === pl ? [pl.buffer] : [pl.buffer, pr.buffer])
		this.stand = { stelle: 0, tempo: 0, motor: false, zeit: this.ctx.currentTime }
		this.melde('geladen')
		const e = await analysiere(l, r, b.sampleRate).catch((x) => { x.nurAnalyse = true; throw x }) // spielen lässt sich der Titel trotzdem
		if (this.titel !== titel) return false
		this.wellen = e.wellen; this.tonart = e.analyse.tonart; this.messung = e.messung
		this.werk.kanaele[this.name].trimmen(e.messung, this.motor)
		this.gitter = e.analyse.bpm ? { bpm: e.analyse.bpm, versatz: e.analyse.versatz, stabil: e.analyse.stabil } : null
		if (this.gitter && !this.motor && this.stelle < 0.05) { this.cue = Math.max(0, this.gitter.versatz); this.springe(this.cue) }
		this.melde('analyse')
		return true
	}

	start(an = !this.motor) { if (!this.titel) return; this.motor = an; this.sende({ motor: an }); this.melde('motor') }
	// Für die Automatik: sofort in voller Drehzahl, taktgenau auf `zeit` der Audiouhr bezogen, egal wann die Nachricht ankommt.
	starteAb(stelle, zeit) { if (!this.titel) return; this.loop = null; this.motor = true; this.sende({ loop: null, ab: { stelle: stelle * this.rate, zeit }, sofort: true }); this.melde('motor') }
	schleife(von, bis) { this.loop = { von, bis, schlaege: 0 }; this.sende({ loop: { von: von * this.rate, bis: bis * this.rate } }); if (this.stelle >= bis) this.springe(von); this.melde('loop') }
	// Musik beginnt auf einem Taktanfang und endet, bevor die Aufnahme ganz ausgeblendet ist.
	get anfang() { const m = this.messung, g = this.gitter; if (!m) return 0; if (!g) return m.anfang; const d = 240 / g.bpm; return Math.max(0, g.versatz + Math.ceil((m.anfang - g.versatz) / d - 0.05) * d) }
	get ende() { const m = this.messung; return m?.ende ? Math.min(m.ende, m.ausklang + 6) : this.dauer }
	setzePitch(p) { this.pitch = Math.max(0.5, Math.min(1.5, p)); this.sende({ pitch: this.pitch }); this.melde('pitch') }
	springe(s) { this.sende({ springe: Math.max(0, Math.min(this.dauer, s)) * this.rate }) }
	greifen() { this.haelt = true; this.sende({ greifen: true }) }
	drehe(wegSekunden, tempo) { this.sende({ weg: wegSekunden * this.rate, tempo }) }
	loslassen() { this.haelt = false; this.sende({ loslassen: true }) }
	schub(s) { this.sende({ schub: s * this.rate }) }

	schlag(s, art = Math.round) { const g = this.gitter; if (!g) return s; const d = 60 / g.bpm; return g.versatz + art((s - g.versatz) / d) * d }
	cueSetzen() { this.cue = this.gitter && !this.haelt && this.motor ? this.schlag(this.stelle) : this.stelle; this.melde('cue') }
	cueSpringen() { this.start(false); this.sende({ auslauf: 0.03 }); this.springe(this.cue); setTimeout(() => this.sende({ auslauf: 0.6 }), 80) }

	hotcue(n) {
		if (!this.titel) return
		if (this.hotcues[n] === null) { this.hotcues[n] = this.motor ? Math.max(0, this.schlag(this.stelle)) : this.stelle; this.melde('cue'); return }
		this.springe(this.hotcues[n]); this.motor = true; this.sende({ sofort: true }); this.melde('motor')
	}

	loopen(schlaege) {
		if (!this.gitter) return
		if (this.loop?.schlaege === schlaege) this.loop = null
		else {
			const von = this.loop ? this.loop.von : this.schlag(this.stelle, schlaege < 1 ? Math.floor : Math.round)
			this.loop = { von, bis: von + schlaege * 60 / this.gitter.bpm, schlaege }
			if (this.stelle >= this.loop.bis) this.springe(von + (this.stelle - von) % (this.loop.bis - von))
		}
		this.sende({ loop: this.loop && { von: this.loop.von * this.rate, bis: this.loop.bis * this.rate } }); this.melde('loop')
	}

	// Gleichlauf zur anderen Platte: Tempo angleichen, dann auf den nächsten gemeinsamen Schlag rücken.
	gleichlauf(andere) {
		if (!this.gitter || !andere.gitter) return false
		this.setzePitch(tempoPassend(this.gitter.bpm, andere.bpm))
		if (this.motor && andere.motor) this.schub(phase(andere.stelle, andere.gitter, this.stelle, this.gitter))
		return true
	}

	abweichung(andere) { return this.gitter && andere.gitter ? phase(andere.stelle, andere.gitter, this.stelle, this.gitter) / this.pitch : null }

	ausschnitt(von, bis) {
		return new Promise((ja, nein) => {
			if (!this.titel) return nein(new Error('Es liegt keine Platte auf.'))
			const nr = ++this.nummer; this.warten.set(nr, (s) => ja({ l: s.l, r: s.r, rate: this.rate }))
			this.sende({ schneide: { nr, von: von * this.rate, bis: Math.min(bis, von + 60) * this.rate } })
		})
	}
}
