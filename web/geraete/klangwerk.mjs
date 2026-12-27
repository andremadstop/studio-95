// Das Klangwerk: ein AudioContext, ein Mischpult, ein Masterbus. Alle Geräte stecken hier ihre Kabel ein.
import { ausgleich } from '../kern/lautheit.mjs'
import { verschraenkt, wavKopf } from '../kern/projekt.mjs'
const adresse = (datei) => new URL(datei, import.meta.url)
const LAUTHEIT = -12 // LUFS, auf die jede Platte gebracht wird
const weich = 0.012 // Sekunden, damit kein Regler knistert

// Live gleiten Regler, damit nichts knackst. Beim Rechnen einer Datei gilt der Wert sofort, sonst wird der erste Schlag leiser.
export function stelle(param, wert, ctx, wie = weich) { if (ctx instanceof OfflineAudioContext) param.value = wert; else param.setTargetAtTime(wert, ctx.currentTime, wie) }

// Crossfader: 0 = weicher Übergang mit gleicher Lautheit, 1 = scharfe Scratch-Kurve.
export function blende(x, schaerfe) {
	const rand = 0.5 - 0.46 * schaerfe
	const seite = (y) => Math.sin(Math.min(1, Math.max(0, y / Math.max(0.04, rand * 2))) * Math.PI / 2)
	return [seite(1 - x), seite(x)]
}

function biquad(ctx, art, f, q = Math.SQRT1_2) { const b = ctx.createBiquadFilter(); b.type = art; b.frequency.value = f; b.Q.value = 20 * Math.log10(q); return b }
function reihe(...k) { for (let i = 1; i < k.length; i++) k[i - 1].connect(k[i]); return k[k.length - 1] }

// Dreiband-Klangregler mit Kill: Linkwitz-Riley-Weichen, bei Mittelstellung bleibt das Signal gleich laut.
export function isolator(ctx) {
	const ein = ctx.createGain(), aus = ctx.createGain(), t = ctx.createGain(), m = ctx.createGain(), h = ctx.createGain()
	const TM = 240, MH = 2600
	reihe(ein, biquad(ctx, 'lowpass', TM), biquad(ctx, 'lowpass', TM), t, aus)
	const oben = reihe(ein, biquad(ctx, 'highpass', TM), biquad(ctx, 'highpass', TM))
	reihe(oben, biquad(ctx, 'lowpass', MH), biquad(ctx, 'lowpass', MH), m, aus)
	reihe(oben, biquad(ctx, 'highpass', MH), biquad(ctx, 'highpass', MH), h, aus)
	return { ein, aus, tief: t.gain, mitte: m.gain, hoch: h.gain }
}
// Regler −1…1 → Verstärkung: links ganz zu, Mitte 1, rechts +9 dB
export const eqWert = (x) => (x <= -0.98 ? 0 : x < 0 ? (1 + x) ** 1.6 : 10 ** (x * 9 / 20))

function hallraum(ctx, s = 1.8) {
	const n = Math.round(ctx.sampleRate * s), b = ctx.createBuffer(2, n, ctx.sampleRate)
	let z = 9157
	for (let c = 0; c < 2; c++) {
		const d = b.getChannelData(c)
		for (let i = 0, tp = 0; i < n; i++) { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; const x = i / n; tp += ((z / 2147483648 - 1) - tp) * (0.75 - 0.6 * x); d[i] = i < 400 ? 0 : tp * (1 - x) ** 3.2 }
	}
	return b
}

// Dieselben Effektwege und derselbe Schutz am Ende für Live-Betrieb und WAV-Rechnung.
export function endstufe(ctx, bpm = 90) {
	const summe = ctx.createGain(), echoEin = ctx.createGain(), hallEin = ctx.createGain(), laut = ctx.createGain(), begrenzer = ctx.createDynamicsCompressor()
	const echo = ctx.createDelay(2.5), rueck = ctx.createGain(), dumpf = biquad(ctx, 'lowpass', 3200), duenn = biquad(ctx, 'highpass', 220)
	rueck.gain.value = 0.42
	reihe(echoEin, echo, dumpf, duenn, summe); duenn.connect(rueck); rueck.connect(echo)
	const hall = ctx.createConvolver(); hall.buffer = hallraum(ctx); reihe(hallEin, hall, summe)
	begrenzer.threshold.value = -5; begrenzer.knee.value = 4; begrenzer.ratio.value = 20; begrenzer.attack.value = 0.002; begrenzer.release.value = 0.12
	laut.gain.value = 0.8
	reihe(summe, laut, begrenzer)
	const e = { summe, echoEin, hallEin, laut, aus: begrenzer, tempo(b) { stelle(echo.delayTime, 60 / b * 0.75, ctx, 0.05) } }
	echo.delayTime.value = 60 / bpm * 0.75
	return e
}

function pegel(ctx, quelle) {
	const a = ctx.createAnalyser(); a.fftSize = 1024; quelle.connect(a)
	const d = new Float32Array(1024)
	return () => { a.getFloatTimeDomainData(d); let s = 0; for (const x of d) s = Math.max(s, Math.abs(x)); return s }
}

export class Klangwerk {
	// Ohne Angabe für den Live-Betrieb, mit OfflineAudioContext für den WAV-Export.
	static async baue(ctx = new AudioContext({ latencyHint: 'interactive' })) {
		const w = new Klangwerk(ctx)
		w.offline = !(ctx instanceof AudioContext)
		await Promise.all(['platte-worklet.js', 'aufnahme-worklet.js', '../kern/saeure-worklet.js', '../kern/stimme-worklet.js', '../kern/band-worklet.js'].map((d) => ctx.audioWorklet.addModule(adresse(d))))
		w.verkabeln()
		return w
	}

	constructor(ctx) { this.ctx = ctx; this.kanaele = {}; this._kreuz = 0.5; this.schaerfe = 0.35; this.hoeren = 'aus' }

	verkabeln() {
		const { ctx } = this
		this.ende = endstufe(ctx)
		this.cueSumme = ctx.createGain()
		this.haupt = ctx.createGain(); this.ende.aus.connect(this.haupt)
		// Vorhören: normaler Ausgang oder geteiltes Kabel (links Kopfhörer, rechts Anlage)
		this.normal = ctx.createGain(); reihe(this.haupt, this.normal, ctx.destination)
		const mono = (q) => { const g = ctx.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; q.connect(g); return g }
		this.geteilt = ctx.createGain(); this.geteilt.gain.value = 0
		const m = ctx.createChannelMerger(2); this.cueLaut = ctx.createGain(); this.cueSumme.connect(this.cueLaut)
		mono(this.cueLaut).connect(m, 0, 0); mono(this.haupt).connect(m, 0, 1); reihe(m, this.geteilt, ctx.destination)
		this.masterPegel = pegel(ctx, this.haupt)
		for (const n of ['a', 'b', 'klotz', 'bass', 'band', 'mikro']) this.kanaele[n] = this.kanal(n)
		this.kreuzen()
	}

	kanal(name) {
		const { ctx } = this
		const ein = ctx.createGain(), eq = isolator(ctx), tief = biquad(ctx, 'lowpass', 20000), hoch = biquad(ctx, 'highpass', 10)
		const fader = ctx.createGain(), kreuz = ctx.createGain(), cue = ctx.createGain(), echo = ctx.createGain(), hall = ctx.createGain()
		reihe(ein, eq.ein); const vor = reihe(eq.aus, tief, hoch); reihe(vor, fader, kreuz, this.ende.summe)
		cue.gain.value = 0; echo.gain.value = 0; hall.gain.value = 0
		reihe(vor, cue, this.cueSumme); reihe(kreuz, echo, this.ende.echoEin); reihe(kreuz, hall, this.ende.hallEin)
		const k = { name, ein, vor, fader, kreuz, cue, echo, hall, pegel: pegel(ctx, vor), werte: { gain: 0, tief: 0, mitte: 0, hoch: 0, filter: 0, fader: 0.85, cue: false, echo: 0, hall: 0, kill: {} } }
		// Echo und Hall einzelner Pads folgen dem Fader ihres Kanals. Sonst landen sie auch in den Dateien der anderen Spuren.
		if (name === 'klotz') { k.padEcho = ctx.createGain(); k.padHall = ctx.createGain(); k.padEcho.connect(this.ende.echoEin); k.padHall.connect(this.ende.hallEin) }
		k.setze = (was, wert) => {
			const w = k.werte; w[was] = wert
			if (was === 'gain') stelle(ein.gain, 10 ** (wert * 12 / 20), ctx)
			if (['tief', 'mitte', 'hoch'].includes(was)) stelle(eq[was], w.kill[was] ? 0 : eqWert(wert), ctx)
			if (was === 'filter') { // links dumpf, rechts dünn
				stelle(tief.frequency, wert < -0.03 ? 20000 * (120 / 20000) ** -wert : 20000, ctx); stelle(hoch.frequency, wert > 0.03 ? 10 * 600 ** wert : 10, ctx)
				const q = Math.abs(wert) > 0.03 ? 4 : -3; stelle(tief.Q, wert < 0 ? q : -3, ctx); stelle(hoch.Q, wert > 0 ? q : -3, ctx)
			}
			if (was === 'fader') for (const x of [fader, k.padEcho, k.padHall]) if (x) stelle(x.gain, wert ** 1.7, ctx)
			if (was === 'cue') stelle(cue.gain, wert ? 1 : 0, ctx)
			if (was === 'echo' || was === 'hall') stelle(k[was].gain, wert ** 1.5, ctx)
		}
		k.kill = (band, an) => { k.werte.kill[band] = an; k.setze(band, k.werte[band]) }
		// Gleiche Lautheit für alle Platten, unabhängig vom GAIN-Knopf. Während der Titel schon läuft, nur langsam nachziehen.
		if (name === 'a' || name === 'b') { k.trimm = ctx.createGain(); k.trimm.connect(ein); k.trimmen = (messung, laeuft) => stelle(k.trimm.gain, messung ? ausgleich(messung, LAUTHEIT) : 1, ctx, laeuft ? 1 : weich) }
		k.setze('fader', 0.85)
		return k
	}

	// Stand des Crossfaders, auch mitten in einer laufenden Blende.
	get kreuz() { const f = this.fahrt; if (!f) return this._kreuz; const x = (this.ctx.currentTime - f.ab) / f.dauer; if (x >= 1) { this._kreuz = f.nach; this.fahrt = null; return f.nach } return f.von + (f.nach - f.von) * Math.max(0, x) }

	// Überblenden im Takt der Tonausgabe: läuft auch dann zu Ende, wenn der Rest der Seite stockt.
	ueberblenden(nach, dauer) {
		if (dauer < 0.05) return this.kreuzen(nach)
		const von = this.kreuz, ab = this.ctx.currentTime, n = 65, kurven = [new Float32Array(n), new Float32Array(n)]
		for (let i = 0; i < n; i++) blende(von + (nach - von) * i / (n - 1), this.schaerfe).forEach((g, k) => { kurven[k][i] = g })
		this.fahrt = { von, nach, ab, dauer };
		['a', 'b'].forEach((k, i) => { const g = this.kanaele[k].kreuz.gain; g.cancelScheduledValues(0); g.setValueCurveAtTime(kurven[i], ab, dauer) })
	}

	kreuzen(x = this.kreuz, s = this.schaerfe) {
		if (this.fahrt) { const alt = blende(this.kreuz, this.schaerfe); this.fahrt = null; ['a', 'b'].forEach((k, i) => { const g = this.kanaele[k].kreuz.gain; g.cancelScheduledValues(0); g.setValueAtTime(alt[i], this.ctx.currentTime) }) }
		this._kreuz = x; this.schaerfe = s
		const [a, b] = blende(x, s)
		stelle(this.kanaele.a.kreuz.gain, a, this.ctx, 0.002)
		stelle(this.kanaele.b.kreuz.gain, b, this.ctx, 0.002)
	}

	// 'aus' | 'geteilt' | 'zweit' (eigene Soundkarte oder Bluetooth, nur wo der Browser Ausgänge wählen kann)
	async vorhoeren(art, geraet) {
		if (art === 'zweit') {
			if (!this.zweit) {
				const z = this.ctx.createMediaStreamDestination(); this.cueLaut.connect(z)
				this.zweit = new Audio(); this.zweit.srcObject = z.stream
			}
			await this.zweit.setSinkId(geraet); await this.zweit.play()
		} else this.zweit?.pause()
		this.hoeren = art
		stelle(this.normal.gain, art === 'geteilt' ? 0 : 1, this.ctx); stelle(this.geteilt.gain, art === 'geteilt' ? 1 : 0, this.ctx)
	}

	// Aufnahme eines Busses. Liefert {stopp(), ende: Promise<{l, r, rate}>, sekunden}.
	// `datei`: für lange Mitschnitte. Schreibt gleich 16 Bit und legt sie als Blob ab, `ende` liefert dann {blob}.
	mitschneiden(quelle, { ab = 0, hoechstens = 60, datei = false } = {}) {
		const k = new AudioWorkletNode(this.ctx, 'aufnahme', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' })
		const rate = this.ctx.sampleRate, grenze = Math.floor(hoechstens * rate), l = [], r = [], blobs = []; let teile = [], n = 0, fertig
		const ende = new Promise((ja) => { fertig = ja })
		const auf = { ab, get sekunden() { return n / rate }, ende, stopp: () => { k.port.postMessage({ aus: true }); return ende } }
		const buendeln = () => { blobs.push(new Blob(teile)); teile = [] }
		k.port.onmessage = ({ data: d }) => {
			if (d.l && n < grenze) {
				if (n + d.l.length > grenze) { d.l = d.l.slice(0, grenze - n); d.r = d.r.slice(0, grenze - n) }
				n += d.l.length
				if (datei) { teile.push(verschraenkt([d.l, d.r])); if (teile.length > 500) buendeln() } else { l.push(d.l); r.push(d.r) }
				if (n >= grenze) k.port.postMessage({ aus: true })
			}
			if (d.fertig) {
				quelle.disconnect(k); k.port.onmessage = null
				if (datei) { buendeln(); return fertig({ blob: new Blob([wavKopf(n, 2, rate), ...blobs], { type: 'audio/wav' }) }) }
				const zusammen = (t) => { const a = new Float32Array(n); let o = 0; for (const x of t) { a.set(x, o); o += x.length } return a }
				fertig({ l: zusammen(l), r: zusammen(r), rate })
			}
		}
		quelle.connect(k); k.port.postMessage({ an: true, ab })
		return auf
	}

	// Zwei schnelle Klicks dürfen nie zwei Mikrofone öffnen: Es gibt immer nur eine Anfrage und einen Strom.
	mikrofon() {
		if (this.mikro) return Promise.resolve(this.mikro)
		return (this.mikroAnfrage ||= this.mikroOeffnen().finally(() => { this.mikroAnfrage = null }))
	}

	async mikroOeffnen() {
		const strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
		const q = this.ctx.createMediaStreamSource(strom), stimme = new AudioWorkletNode(this.ctx, 'stimme', { outputChannelCount: [1] })
		const mithoeren = this.ctx.createGain(); mithoeren.gain.value = 0 // erst nach ausdrücklichem Einschalten, sonst pfeift der Lautsprecher
		stimme.port.postMessage({ setze: { mix: 0 } }) // unverändert, bis jemand die Tonkorrektur einschaltet
		q.connect(stimme); reihe(stimme, mithoeren, this.kanaele.mikro.ein)
		return (this.mikro = { strom, stimme, mithoeren, pegel: pegel(this.ctx, q), aus: () => { strom.getTracks().forEach((t) => t.stop()); q.disconnect(); stimme.disconnect(); stimme.port.postMessage({ ende: true }); this.mikro = null } })
	}
}
