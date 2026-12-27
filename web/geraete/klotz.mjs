// Klotz 16: Pads, Sequenzer und Lied. Dieselbe Abspielroutine rechnet auch den WAV-Export.
import { KITS, rechne } from '../kern/trommeln.mjs'
import { PPQN, TAKT, Uhr, entswinge, faellig, liedplan, quantisiere } from '../kern/uhr.mjs'
import { Klangwerk } from './klangwerk.mjs'

const VORAUS = 0.12 // Sekunden, die der Sequenzer vorausplant

export class Klaenge {
	constructor() { this.samples = new Map(); this.puffer = new Map() }
	setze(s) { this.samples.set(s.id, s); this.puffer.delete(s.id) }
	// Puffer hängen nicht am AudioContext, deshalb nutzen Live-Betrieb und Export dieselben.
	hole(ton, rate) {
		if (!ton) return null
		const k = ton.art === 'kit' ? `${ton.kit}/${ton.klang}` : ton.id
		if (this.puffer.has(k)) return this.puffer.get(k)
		let b = null
		if (ton.art === 'kit') { const d = rechne(ton.kit, ton.klang, rate); b = new AudioBuffer({ length: d.length, sampleRate: rate }); b.copyToChannel(d, 0) }
		else {
			const s = this.samples.get(ton.id); if (!s) return null
			b = new AudioBuffer({ length: s.l.length, sampleRate: s.rate, numberOfChannels: s.r ? 2 : 1 }); b.copyToChannel(s.l, 0); if (s.r) b.copyToChannel(s.r, 1)
		}
		this.puffer.set(k, b)
		return b
	}
	umgekehrt(b) {
		b.rueck ||= (() => { const u = new AudioBuffer({ length: b.length, sampleRate: b.sampleRate, numberOfChannels: b.numberOfChannels }); for (let c = 0; c < b.numberOfChannels; c++) u.copyToChannel(b.getChannelData(c).slice().reverse(), c); return u })()
		return b.rueck
	}
	name(ton) {
		if (!ton) return 'leer'
		if (ton.art === 'kit') return KITS.find((k) => k.id === ton.kit)?.klaenge.find((k) => k.id === ton.klang)?.name || 'Klang'
		return this.samples.get(ton.id)?.name || 'Sample'
	}
}

// Ein Pad anschlagen. Gibt eine Stimme mit `ende(zeit)` zurück.
export function anschlag(werk, puffer, pad, zeit, velo, ziel = werk.kanaele.klotz.ein, umkehren = null) {
	const { ctx } = werk, q = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner()
	const b = pad.rueck && umkehren ? umkehren(puffer) : puffer
	const [von, bis] = pad.rueck ? [1 - pad.bis, 1 - pad.von] : [pad.von, pad.bis]
	const lang = (bis - von) * b.duration, tempo = 2 ** (pad.stimmung / 12), spitze = pad.laut ** 1.5 * (velo / 127) ** 1.4 * 1.3
	q.buffer = b; q.playbackRate.value = tempo; pan.pan.value = pad.pan
	const dauer = lang / tempo, aus = Math.max(0.006, dauer * pad.aus)
	g.gain.setValueAtTime(0, zeit); g.gain.linearRampToValueAtTime(spitze, zeit + Math.min(pad.an, dauer * 0.9))
	let k = q
	if (pad.filter < 0.99) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 90 * (20000 / 90) ** pad.filter; f.Q.value = 2; k = k.connect(f) }
	k.connect(g).connect(pan).connect(ziel)
	for (const [w, bus] of [[pad.echo, werk.kanaele.klotz.padEcho], [pad.hall, werk.kanaele.klotz.padHall]]) if (w > 0.01) { const s = ctx.createGain(); s.gain.value = w ** 1.5; pan.connect(s).connect(bus) }
	const stimme = { q, bis: Infinity, ende(t, weich = 0.004) { if (t >= stimme.bis) return; stimme.bis = t; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, weich); q.stop(t + weich * 8) } }
	if (pad.art === 'schleife') { q.loop = true; q.loopStart = von * b.duration; q.loopEnd = bis * b.duration; q.start(zeit, von * b.duration) }
	else {
		q.start(zeit, von * b.duration, lang)
		if (pad.aus < 0.995) g.gain.setTargetAtTime(0, zeit + pad.an + aus * 0.3, aus * 0.22)
		else if (bis < 0.999) { g.gain.setValueAtTime(spitze, Math.max(zeit + pad.an, zeit + dauer - 0.004)); g.gain.linearRampToValueAtTime(0, zeit + dauer) }
	}
	q.onended = () => { pan.disconnect(); stimme.aus = true }
	return stimme
}

export class Klotz extends EventTarget {
	constructor(werk, klaenge, projekt) {
		super()
		this.werk = werk; this.ctx = werk.ctx; this.klaenge = klaenge; this.uhr = new Uhr(projekt.bpm)
		this.stimmen = new Map(); this.frisch = new Map(); this.gehalten = new Map(); this.stumm = new Set()
		this.seq = 0; this.modus = 'sequenz'; this.raster = 24; this.klick = true; this.aufnahme = false; this.wiederholen = 0
		this.bass = new AudioWorkletNode(this.ctx, 'saeure', { numberOfInputs: 0, outputChannelCount: [1] }); this.bass.connect(werk.kanaele.bass.ein)
		this.projekt = projekt
		if (!werk.offline) { this.wecker = new Worker(new URL('takt-worker.js', import.meta.url)); this.wecker.onmessage = () => this.plane() }
	}

	set projekt(p) { this._p = p; this.uhr.tempo(p.bpm, this.ctx.currentTime); this.werk.ende.tempo(p.bpm); this.bassSetzen() }
	get projekt() { return this._p }
	bassSetzen() { for (const [k, w] of Object.entries(this._p.bass)) this.bass.port.postMessage({ setze: { [k]: w } }) }
	tempo(b) { this._p.bpm = Math.round(Math.max(50, Math.min(200, b)) * 100) / 100; this.uhr.tempo(this._p.bpm, this.ctx.currentTime); this.werk.ende.tempo(this._p.bpm); this.dispatchEvent(new Event('tempo')) }
	melde(n) { this.dispatchEvent(new Event(n)) }
	get laeuft() { return this.uhr.laeuft }
	get laenge() { return this._p.sequenzen[this.seq].takte * TAKT }
	get tick() { return this.uhr.laeuft ? this.uhr.tick(this.ctx.currentTime - this.verzug) : 0 }
	// So viel später als berechnet kommt der Ton aus dem Lautsprecher.
	get verzug() { return this.ctx.outputLatency || this.ctx.baseLatency || 0 }

	spiele(n, velo = 100, zeit = this.ctx.currentTime, dauer = null, pad = this._p.pads[n]) {
		const b = this.klaenge.hole(pad.ton, this.ctx.sampleRate); if (!b) return null
		for (const [k, liste] of this.stimmen) {
			const rest = liste.filter((s) => !s.aus)
			if (k === n || (pad.choke && this._p.pads[k].choke === pad.choke)) rest.forEach((s) => s.ende(zeit))
			this.stimmen.set(k, rest)
		}
		const s = anschlag(this.werk, b, pad, zeit, velo, undefined, (x) => this.klaenge.umgekehrt(x))
		if (dauer !== null && pad.art !== 'schlag') s.ende(zeit + dauer, 0.01)
		this.stimmen.set(n, [...(this.stimmen.get(n) || []), s])
		if (!this.werk.offline) setTimeout(() => this.dispatchEvent(new CustomEvent('pad', { detail: { n, velo } })), Math.max(0, (zeit - this.ctx.currentTime) * 1000))
		return s
	}

	druecken(n, velo = 100) {
		if (this.wiederholen && this.laeuft) { this.gehalten.set(n, { velo, wiederholt: true }); return }
		const s = this.spiele(n, velo), g = { velo, s, e: null }
		if (this.aufnahme && this.laeuft && this.modus === 'sequenz' && this.tick >= -PPQN / 2) {
			const jetzt = this.tick, t = quantisiere(entswinge(Math.max(0, jetzt), this._p.swing), this.raster, this.laenge)
			g.e = { t, pad: n, v: velo, d: 24 }; g.ab = jetzt
			this._p.sequenzen[this.seq].ereignisse.push(g.e)
			this.frisch.set(g.e, jetzt + this.laenge / 2) // schon gehört: in dieser Runde nicht noch einmal spielen
			this.melde('noten')
		}
		this.gehalten.set(n, g)
	}

	loslassen(n) {
		const g = this.gehalten.get(n); if (!g) return
		this.gehalten.delete(n)
		if (g.wiederholt && this.aufnahme) this.melde('fertig')
		if (g.e) g.e.d = Math.max(6, Math.min(this.laenge, Math.round(this.tick - g.ab)))
		if (g.s && this._p.pads[n].art !== 'schlag') g.s.ende(this.ctx.currentTime, 0.01)
		if (g.e) this.melde('fertig')
	}

	start({ zeit = this.ctx.currentTime + 0.08, einzaehlen = this.aufnahme && this.klick } = {}) {
		this.uhr.start(zeit, einzaehlen ? -TAKT : 0); this.geplant = einzaehlen ? -TAKT : 0; this.frisch.clear()
		if (this.modus === 'lied') { this.lied = liedplan(this._p.lied, this._p.sequenzen); if (!this.lied.laenge) { this.modus = 'sequenz' } else this.bandStart(this.uhr.zeit(0)) }
		this.plane(); this.melde('lauf')
	}

	stopp() {
		this.uhr.stopp(); const t = this.ctx.currentTime
		for (const l of this.stimmen.values()) l.forEach((s) => s.ende(t))
		this.bandStimmen?.forEach((s) => s.ende(t)); this.bandStimmen = null
		this.bass.port.postMessage({ still: true }); this.gehalten.clear()
		if (this.aufnahme) { this.aufnahme = false; this.melde('fertig') }
		this.melde('lauf')
	}

	bandStart(zeit) {
		this.bandStimmen = this._p.band.map((b) => {
			const p = b.ton && !b.stumm && this.klaenge.hole(b.ton, this.ctx.sampleRate); if (!p) return null
			return anschlag(this.werk, p, { laut: b.laut, pan: b.pan, stimmung: 0, von: 0, bis: 1, an: 0.002, aus: 1, filter: 1, art: 'schlag', echo: 0, hall: 0 }, zeit + b.start, 105, this.werk.kanaele.band.ein)
		}).filter(Boolean)
	}

	klicken(wann, eins) {
		const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.value = eins ? 1760 : 1175
		g.gain.setValueAtTime(0.22, wann); g.gain.exponentialRampToValueAtTime(0.001, wann + 0.04); o.connect(g).connect(this.werk.haupt); o.start(wann); o.stop(wann + 0.05)
	}

	plane(bis = this.uhr.tick(this.ctx.currentTime + VORAUS)) {
		if (!this.uhr.laeuft) return
		const von = this.geplant; if (bis <= von) return
		this.geplant = bis
		const p = this._p, zeit = (t) => Math.max(this.ctx.currentTime, this.uhr.zeit(t)), jeTick = 1 / this.uhr.jeSekunde
		if (!this.werk.offline && this.klick && (this.aufnahme || von < 0)) for (let t = Math.ceil(von / PPQN) * PPQN; t < (this.aufnahme ? bis : Math.min(bis, 0)); t += PPQN) this.klicken(zeit(t), t % TAKT === 0)
		const abschnitt = (nr, ab, a, b) => {
			const s = p.sequenzen[nr], L = s.takte * TAKT
			for (const e of faellig(s.ereignisse, L, a - ab, b - ab, p.swing)) {
				if (this.stumm.has(e.pad)) continue
				if (this.frisch.has(e.quelle)) { if (e.wann + ab < this.frisch.get(e.quelle)) continue; this.frisch.delete(e.quelle) }
				this.spiele(e.pad, e.v, zeit(e.wann + ab), e.d * jeTick)
			}
			for (const e of faellig(s.bass, L, a - ab, b - ab, p.swing)) {
				const t = zeit(e.wann + ab), nr = this.bassNr = (this.bassNr || 0) + 1 // Das Ende gilt nur für diesen Ton: Bei Swing kann der nächste schon klingen.
				this.bass.port.postMessage({ an: { note: e.n, velo: e.v, gleiten: e.gleiten, zeit: t, nr } }); this.bass.port.postMessage({ aus: { zeit: t + Math.max(0.02, (e.d - 2) * jeTick), nr } })
			}
		}
		const a = Math.max(0, von)
		if (bis > a) {
			if (this.modus === 'lied') {
				for (const x of this.lied.plan) if (x.bis > a && x.von < bis) abschnitt(x.seq, x.von, Math.max(a, x.von), Math.min(bis, x.bis))
				if (a > this.lied.laenge + TAKT && !this.werk.offline) this.stopp()
			} else abschnitt(this.seq, 0, a, bis)
		}
		if (this.wiederholen) for (const [n, g] of this.gehalten) if (g.wiederholt) for (const { wann: t, gerade } of this.raeder(a, bis)) {
			this.spiele(n, g.velo, zeit(t), this.wiederholen * jeTick * 0.9)
			if (this.aufnahme && this.modus === 'sequenz') {
				const e = { t: quantisiere(gerade, this.wiederholen, this.laenge), pad: n, v: g.velo, d: Math.round(this.wiederholen * 0.9) }, da = p.sequenzen[this.seq].ereignisse
				if (!da.some((x) => x.t === e.t && x.pad === n)) { da.push(e); this.frisch.set(e, t + this.laenge / 2); this.melde('noten') }
			}
		}
	}

	// Mit demselben Swing wie die Wiedergabe, damit die Aufnahme genauso klingt wie das Spiel.
	raeder(a, b) { const w = this.wiederholen; return faellig(Array.from({ length: Math.ceil(TAKT / w) }, (_, i) => ({ t: i * w })), TAKT, a, b, this._p.swing) }
}

// WAV-Rechnung über dasselbe Mischpult. `nur` = 'klotz' | 'bass' | 'band' für einzelne Spuren.
export async function rechneWav(projekt, klaenge, vorlage, { lied, seq = 0, runden = 2, nur = null, rate = 44100, stumm = [], fortschritt = () => {} } = {}) {
	const plan = lied ? liedplan(projekt.lied, projekt.sequenzen) : { laenge: projekt.sequenzen[seq].takte * TAKT * runden }
	if (!plan.laenge) throw new Error('Das Lied ist noch leer.')
	const musik = plan.laenge * 60 / projekt.bpm / PPQN, ende = lied ? musik + 2.5 : musik
	if (ende > 720) throw new Error('Das Lied ist länger als 12 Minuten.')
	// Der Begrenzer des Browsers drückt den Anfang und verzögert um 6 ms. Darum läuft Stille vor, die am Ende abgeschnitten wird.
	const vorlauf = 0.5, weg = Math.round((vorlauf + 0.006) * rate), ctx = new OfflineAudioContext(2, Math.ceil(ende * rate) + weg, rate), werk = await Klangwerk.baue(ctx)
	for (const n of ['klotz', 'bass', 'band']) { const w = vorlage.kanaele[n].werte, k = werk.kanaele[n]; k.werte.kill = { ...w.kill }; for (const x of ['gain', 'tief', 'mitte', 'hoch', 'filter', 'fader', 'echo', 'hall']) k.setze(x, nur && nur !== n && x === 'fader' ? 0 : w[x]) }
	const eigene = new Klaenge(); eigene.samples = klaenge.samples
	const k = new Klotz(werk, eigene, structuredClone(projekt)); k.modus = lied ? 'lied' : 'sequenz'; k.seq = seq; k.klick = false; k.stumm = new Set(stumm)
	k.start({ zeit: vorlauf, einzaehlen: false }); 
	// Lange Lieder stückweise planen. Lägen alle Schläge von Anfang an bereit, würde jede Sekunde mit der Liedlänge langsamer.
	const stueck = 4, dauer = ctx.length / rate, bis = (s) => k.plane(Math.min(plan.laenge, k.uhr.tick(s)))
	if (ctx.suspend) {
		bis(2 * stueck)
		for (let s = stueck; s < dauer; s += stueck) ctx.suspend(s).then(async () => { bis(s + 2 * stueck); fortschritt(s / dauer); await new Promise((ja) => setTimeout(ja, 4)); ctx.resume() })
	} else k.plane(plan.laenge) // Firefox kann nicht anhalten
	// Nachrichten an das Bass-Worklet müssen ankommen, bevor die Rechnung beginnt.
	await new Promise((ja) => setTimeout(ja, 60))
	const b = await ctx.startRendering()
	return [b.getChannelData(0).slice(weg), b.getChannelData(1).slice(weg)]
}
