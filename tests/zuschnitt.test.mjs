import test from 'node:test'
import assert from 'node:assert/strict'
import { spitzen, zuschnitt } from '../web/kern/zuschnitt.mjs'
import { Stimmkorrektur } from '../web/kern/stimme.mjs'

const rate = 48000
const ort = (x) => x.findIndex((w) => w !== 0)

test('Laufzeitausgleich trifft den Impuls auf beiden Kanälen samplegenau', () => {
	const l = new Float32Array(rate), r = l.slice()
	const verzug = new Stimmkorrektur(rate).verzoegerung
	const stelle = 5000, zeit = 0.012 + 0.008 + verzug / rate
	l[stelle + verzug + 960] = 0.25
	r[stelle + verzug + 960] = -0.5
	const auf = { l, r, rate }, vorher = structuredClone(auf)
	const neu = zuschnitt(auf, zeit)
	assert.equal(ort(neu.l), stelle)
	assert.equal(ort(neu.r), stelle)
	assert.equal(neu.l.length, rate - verzug - 960)
	assert.deepEqual(auf, vorher)
	// Gegenprobe ohne Ausgleich und mit umgekehrtem Vorzeichen
	assert.equal(ort(zuschnitt(auf).l), stelle + verzug + 960)
	assert.equal(ort(zuschnitt(auf, -zeit).l), stelle + 2 * (verzug + 960))
})

test('Stille voranstellen erhält das Ende und blendet erst ab dem Einsatz ein', () => {
	const l = new Float32Array(1000).fill(1)
	const neu = zuschnitt({ l, rate }, -0.2)
	assert.equal(neu.l.length, 10600)
	assert.equal(neu.r, null)
	assert.equal(ort(neu.l), 9601)
	assert.deepEqual(neu.l.slice(9600), zuschnitt({ l, rate }).l)
	assert.equal(neu.l.at(-1), 0)
})

test('Kurze Blenden verhindern Sprünge auch nach dem Schnitt', () => {
	const l = new Float32Array(2000).fill(1)
	const { l: aus } = zuschnitt({ l, rate }, 0.01)
	assert.equal(aus[0], 0)
	assert.equal(aus.at(-1), 0)
	for (let i = 1; i <= 192; i++) {
		assert.ok(aus[i] > aus[i - 1])
		assert.equal(aus[i], aus.at(-1 - i))
	}
	assert.equal(aus[192], aus[500])
	assert.equal(l[480], 1)
})

test('Normalisieren hält die Stereobalance, begrenzt Spitzen und hebt Rauschen höchstens vierfach an', () => {
	for (const pegel of [0.01, 0.5, 2]) {
		const l = new Float32Array(500).fill(pegel / 2), r = new Float32Array(500).fill(-pegel)
		const neu = zuschnitt({ l, r, rate })
		assert.equal(neu.r[250], Math.fround(-Math.min(4 * pegel, 0.95)))
		assert.equal(neu.l[250], -neu.r[250] / 2)
	}
})

test('Wellenform behält kurze Spitzen rechts und links, auch in der letzten Spalte', () => {
	const l = Float32Array.of(0, -1, 0, 0, 0, 0, 0), r = Float32Array.of(0, 1, 0, -0.5, 0, 0, 0.25)
	assert.deepEqual([...spitzen({ l, r }, 3)], [1, 0.5, 0.25])
	assert.deepEqual([...spitzen({ l }, 3)], [1, 0, 0])
	assert.deepEqual([...spitzen({ l: r.slice(-1) }, 2)], [0.25, 0.25])
	assert.throws(() => spitzen({ l }, 0), RangeError)
})

test('Sechs Minuten bleiben die Grenze, auch bei Vorlauf und überlangem letztem Block', () => {
	const auf = { l: new Float32Array(8000 * 360 + 8192), rate: 8000 }
	for (const zeit of [0, -0.2]) assert.equal(zuschnitt(auf, zeit).l.length, 8000 * 360)
})

test('Leere, zu kurze oder stille Aufnahmen und ungültige Daten', () => {
	for (const l of [new Float32Array(), Float32Array.of(1), Float32Array.of(1, 1), new Float32Array(512), Float32Array.of(0, NaN, Infinity, 0)]) {
		assert.ok(zuschnitt({ l, rate }).l.every((x) => x === 0))
		assert.equal(zuschnitt({ l, rate }, 1).l.length, 0)
	}
	const l = new Float32Array(3)
	assert.throws(() => zuschnitt({ l, rate: 0 }), RangeError)
	assert.throws(() => zuschnitt({ l, rate }, NaN), RangeError)
	assert.throws(() => zuschnitt({ l, r: l.slice(1), rate }), RangeError)
})
