import assert from 'node:assert/strict'
import test from 'node:test'
import { formen, punkt, zaehlzeit } from '../web/kern/kreis.mjs'

const zeile = (werte) => Array.from({ length: 16 }, (_, i) => werte[i] || 0)
const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`)

test('Die Eins steht oben, danach geht es im Uhrzeigersinn', () => {
	for (const [i, x, y] of [[0, 50, 10], [4, 90, 50], [8, 50, 90], [12, 10, 50]]) { const p = punkt(i, 40); nah(p[0], x); nah(p[1], y) }
	assert.deepEqual([0, 3, 4, 10, 15].map(zaehlzeit), ['1.1', '1.4', '2.1', '3.3', '4.4'])
})

test('Vier gleichmäßige Schläge ergeben eine Raute', () => {
	const [f, ...rest] = formen([zeile({ 0: 105, 4: 105, 8: 105, 12: 105 })])
	assert.equal(rest.length, 0)
	const [oben, rechts, unten, links] = f.punkte
	nah(oben[0], unten[0]); nah(rechts[1], links[1])
	const seiten = f.punkte.map((p, i) => Math.hypot(p[0] - f.punkte[(i + 1) % 4][0], p[1] - f.punkte[(i + 1) % 4][1]))
	for (const s of seiten) nah(s, seiten[0])
})

test('Laut und leise werden getrennt verbunden, leere Klänge fehlen', () => {
	const f = formen([zeile({}), zeile({ 4: 105, 7: 60, 9: 79, 12: 80 })])
	assert.deepEqual(f.map((x) => [x.z, x.leise, x.schritte]), [[1, false, [4, 12]], [1, true, [7, 9]]])
})

test('Auch 16 Klänge bleiben im Kreis und liegen auf verschiedenen Bahnen', () => {
	const f = formen(Array.from({ length: 16 }, () => zeile({ 0: 100 }))), radien = f.map((x) => 50 - x.punkte[0][1])
	assert.equal(new Set(radien.map((r) => r.toFixed(3))).size, 16)
	assert.ok(Math.min(...radien) >= 12 - 1e-9 && Math.max(...radien) <= 32 + 1e-9)
})
