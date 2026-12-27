// Schreibt einen Bus mit: sammelt Blöcke und gibt sie gebündelt ab. `ab` ist eine AudioContext-Zeit, damit Aufnahmen im Takt beginnen.
registerProcessor('aufnahme', class extends AudioWorkletProcessor {
	constructor() {
		super()
		this.an = false
		this.puffer()
		this.port.onmessage = ({ data: d }) => {
			if (d.an) { this.an = true; this.ab = d.ab || 0; this.puffer() }
			if (d.aus) { this.gib(); this.an = false; this.tot = true; this.port.postMessage({ fertig: true }) }
		}
	}

	puffer() { this.l = new Float32Array(8192); this.r = new Float32Array(8192); this.n = 0 }

	gib() {
		if (this.n) { const l = this.l.slice(0, this.n), r = this.r.slice(0, this.n); this.port.postMessage({ l, r }, [l.buffer, r.buffer]) }
		this.n = 0
	}

	process([ein]) {
		if (!this.an) return !this.tot
		const l = ein[0], r = ein[1] || ein[0]
		for (let i = 0; i < 128; i++) {
			if (currentTime + i / sampleRate < this.ab) continue
			this.l[this.n] = l ? l[i] : 0
			this.r[this.n++] = r ? r[i] : 0
			if (this.n === 8192) this.gib()
		}
		return true
	}
})
