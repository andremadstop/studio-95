import { Platte } from '../kern/platte.mjs'

registerProcessor('platte', class extends AudioWorkletProcessor {
	constructor() {
		super()
		this.p = new Platte(sampleRate)
		this.n = 0
		this.port.onmessage = ({ data: d }) => {
			const p = this.p
			if ('lade' in d) p.lade(d.lade.l, d.lade.r)
			if (d.leer) p.leer()
			if ('pitch' in d) p.pitch = d.pitch
			if ('motor' in d) p.motor = d.motor
			if (d.greifen) p.greifen()
			if ('weg' in d) p.bewegen(d.weg, d.tempo)
			if (d.loslassen) p.loslassen()
			if ('loop' in d) p.loop = d.loop
			if ('springe' in d) p.springe(d.springe)
			if (d.ab) p.springe(d.ab.stelle + Math.max(0, currentTime - d.ab.zeit) * sampleRate * p.pitch)
			if ('schub' in d) p.springe(p.stelle + d.schub)
			// Sofort in voller Drehzahl: Hotcue und Gleichlauf dürfen nicht erst anlaufen.
			if (d.sofort) { p.motor = true; p.tempo = p.pitch }
			if ('anlauf' in d) p.anlauf = d.anlauf
			if ('auslauf' in d) p.auslauf = d.auslauf
			if (d.schneide && p.l) {
				const von = Math.max(0, Math.round(d.schneide.von)), bis = Math.min(p.laenge, Math.round(d.schneide.bis))
				const f = (k) => Float32Array.from(k.subarray(von, bis), (x) => x / 32768)
				const l = f(p.l), r = f(p.r)
				this.port.postMessage({ schnitt: { nr: d.schneide.nr, l, r } }, [l.buffer, r.buffer])
			}
			this.melde()
		}
	}

	melde() { const p = this.p; this.port.postMessage({ stelle: p.stelle, tempo: p.tempo, motor: p.motor, zeit: currentTime }) }

	process(_, [aus]) {
		this.p.fuelle(aus[0], aus[1])
		if (++this.n % 6 === 0) this.melde()
		return true
	}
})
