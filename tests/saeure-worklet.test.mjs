// Ein verspätetes Ende darf nur seinen eigenen Ton beenden (Swing, Gleiten).
import test from 'node:test'
import assert from 'node:assert/strict'

let Prozessor
globalThis.sampleRate = 48000; globalThis.currentFrame = 0
globalThis.AudioWorkletProcessor = class { constructor() { this.port = {} } }
globalThis.registerProcessor = (_, k) => { Prozessor = k }
await import('../web/kern/saeure-worklet.js')

function spiele(nachrichten) {
	globalThis.currentFrame = 0
	const p = new Prozessor(), d = new Float32Array(48000)
	for (const n of nachrichten) p.port.onmessage({ data: n })
	for (let i = 0; i + 128 <= d.length; i += 128) { globalThis.currentFrame = i; p.process([], [[d.subarray(i, i + 128)]], {}) }
	return Math.sqrt(d.subarray(24000, 33600).reduce((s, x) => s + x * x, 0) / 9600)
}
const an = (nr, zeit) => ({ an: { note: 36, velo: 100, gleiten: false, zeit, nr } }), aus = (nr, zeit) => ({ aus: { zeit, nr } })

test('das Ende des alten Tons lässt den neuen klingen', () => {
	const frei = spiele([an(2, 0.4), aus(2, 0.8)]), ueberlappt = spiele([an(1, 0.1), aus(1, 0.42), an(2, 0.4), aus(2, 0.8)])
	assert.ok(ueberlappt > frei * 0.7, `${ueberlappt} zu ${frei}`)
})
test('Gegenprobe: ohne Nummer schneidet es ihn ab', () => {
	const ohne = spiele([an(undefined, 0.1), aus(undefined, 0.42), an(undefined, 0.4), aus(undefined, 0.8)])
	assert.ok(ohne < spiele([an(2, 0.4), aus(2, 0.8)]) * 0.3, String(ohne))
})
