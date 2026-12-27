import assert from 'node:assert/strict'
import test from 'node:test'
import { base64, bytesAus, crc32, entpacke, packe } from '../web/kern/beatcode.mjs'
import { legeMuster, MUSTER } from '../web/kern/muster.mjs'
import { neuesProjekt } from '../web/kern/projekt.mjs'
import { KITS } from '../web/kern/trommeln.mjs'

const projekt = () => { const p = neuesProjekt(KITS); legeMuster(p, 'hiphop'); p.sequenzen[0].bass = [{ t: 0, n: 36, v: 100, d: 96, gleiten: false }, { t: 700, n: 48, v: 90, d: 24, gleiten: true }]; return p }

test('Ein Beat kommt durch den Code genau so an', () => {
	for (const { id } of MUSTER) {
		const p = neuesProjekt(KITS); legeMuster(p, id); const q = entpacke(packe(p, 0).code)
		assert.deepEqual([q.bpm, q.swing, q.sequenzen[0]], [p.bpm, p.swing, p.sequenzen[0]], id)
		for (const n of new Set(p.sequenzen[0].ereignisse.map((e) => e.pad))) { assert.deepEqual(q.pads[n].ton, p.pads[n].ton); assert.ok(Math.abs(q.pads[n].laut - p.pads[n].laut) < 1e-4); assert.equal(q.pads[n].pan, 0) }
	}
	const g = projekt(), n = g.sequenzen[0].ereignisse[0].pad; Object.assign(g.pads[n], { von: 0.25, bis: 0.5, aus: 0.3, an: 0.2, art: 'halten', rueck: true, choke: 8 }); g.sequenzen[0].ereignisse[0].d = 300
	const z = entpacke(packe(g, 0).code), w = z.pads[n]; assert.deepEqual([w.art, w.rueck, w.choke, z.sequenzen[0].ereignisse[0].d], ['halten', true, 8, 300]); for (const k of ['von', 'bis', 'aus', 'an']) assert.ok(Math.abs(w[k] - g.pads[n][k]) < 1e-4, k)
	const p = projekt(); p.bass.oktave = -1; const q = entpacke('https://irgendwo.invalid/studio/#beat=' + packe(p, 0).code)
	assert.deepEqual(q.sequenzen[0].bass, p.sequenzen[0].bass); assert.equal(q.bass.oktave, -1); assert.notEqual(q.id, p.id)
})

test('Eigene Aufnahmen bleiben zu Hause, und der Code sagt es', () => {
	const p = projekt(), n = p.sequenzen[0].ereignisse[0].pad; p.pads[n].ton = { art: 'sample', id: 's-1' }
	const { code, ohne } = packe(p, 0); assert.equal(ohne, 1)
	assert.ok(entpacke(code).sequenzen[0].ereignisse.every((e) => e.pad !== n))
	assert.throws(() => packe(p, 5), /leer/)
})

test('Kaputte und gefälschte Codes werden abgewiesen', () => {
	const { code } = packe(projekt(), 0), b = bytesAus(code.slice(6))
	for (let i = 6; i < code.length; i += 7) assert.throws(() => entpacke(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1)), undefined, String(i))
	for (const x of ['', 'BEAT2-', 'BEAT2-' + 'A'.repeat(40), code.slice(0, -5), '{"v":1}', '<b>', 'BEAT2-' + 'A'.repeat(20000)]) assert.throws(() => entpacke(x), /heiler Beat-Code/)
	// Richtige Prüfsumme, falscher Inhalt: unbekanntes Kit und ein Pad, das es nicht gibt.
	const faelsche = (tu) => { const k = b.slice(0, -4); tu(k); const c = crc32(k); return 'BEAT2-' + base64([...k, c >>> 24, c >>> 16 & 255, c >>> 8 & 255, c & 255]) }
	assert.ok(entpacke(faelsche(() => {})))
	assert.throws(() => entpacke(faelsche((k) => { k[6] = 200 })), /heiler/); assert.throws(() => entpacke(faelsche((k) => { k[8] = 0 })), /heiler/)
	assert.throws(() => entpacke(faelsche((k) => { k[5] = 255 })), /heiler/)
	assert.equal(entpacke(faelsche((k) => { k[1] = 255; k[2] = 255 })).bpm, 200)
})
