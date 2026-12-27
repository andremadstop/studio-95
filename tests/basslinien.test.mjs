import test from 'node:test'
import assert from 'node:assert/strict'
import { einsetzen, erfinde, vorlage, VORLAGEN } from '../web/kern/basslinien.mjs'
import { TAKT } from '../web/kern/uhr.mjs'
import { neuesProjekt, pruefe } from '../web/kern/projekt.mjs'

const leitern = {
	moll: [0, 2, 3, 5, 7, 8, 10], dur: [0, 2, 4, 5, 7, 9, 11],
	pentatonik: [0, 2, 4, 7, 9], chromatisch: Array.from({ length: 12 }, (_, i) => i),
}
function pruefeLinie(linie, { grundton, leiter, takte }) {
	let ende = 0
	for (const { t, n, v, d, gleiten } of linie) {
		assert.ok(t >= ende, 'Überlappung')
		assert.equal(t % 24, 0)
		assert.equal(d % 24, 0)
		assert.ok(d > 0 && t + d <= takte * TAKT)
		assert.ok(n >= 36 && n < 60 && leitern[leiter].includes((n - grundton) % 12), 'Fremdton')
		assert.ok(v === 85 || v === 120)
		assert.equal(typeof gleiten, 'boolean')
		ende = t + d
	}
	for (let i = 0; i < takte; i++) {
		const takt = linie.filter((e) => Math.floor(e.t / TAKT) === i)
		assert.equal(takt[0].t, i * TAKT)
		assert.equal(takt[0].n, 36 + grundton)
		assert.ok(takt.some((e) => [7, 12].includes(e.n - takt[0].n)))
		assert.ok(takt.reduce((summe, e) => summe + e.d, 0) < TAKT, 'Pause fehlt')
	}
}

test('Alle Tonarten und Taktzahlen bleiben im Raster, auch bei voller Dichte', () => {
	for (const leiter of Object.keys(leitern)) for (let grundton = 0; grundton < 12; grundton++) {
		for (const takte of [1, 2, 4, 8]) {
			const wahl = { grundton, leiter, takte }
			for (const wert of [0, 0.4, 0.999]) {
				pruefeLinie(erfinde({ ...wahl, zufall: () => wert }), wahl)
			}
			for (const v of VORLAGEN) pruefeLinie(vorlage(v.id, wahl), wahl)
		}
	}
})

test('Dichte, Vorhalt und Antwort im zweiten Takt sind reproduzierbar', () => {
	const wahl = { takte: 2, zufall: () => 0.4 }
	const duenn = erfinde({ ...wahl, dichte: 0 }), dicht = erfinde({ ...wahl, dichte: 1 })
	assert.ok(duenn.length < dicht.length)
	assert.deepEqual(dicht, erfinde({ ...wahl, dichte: 1 }))
	assert.notDeepEqual(dicht, erfinde({ ...wahl, dichte: 1, zufall: () => 0.9 }))
	assert.deepEqual(duenn.map((e) => e.n), [36, 43, 41, 39, 36, 48, 43, 38])
	assert.equal(duenn[3].gleiten, true)
	assert.equal(duenn[2].t + duenn[2].d, duenn[3].t)
})

test('Sechs verschiedene Vorlagen, unabhängig editierbar und im Projekt lesbar', () => {
	const p = neuesProjekt([])
	const linien = VORLAGEN.map(({ id }, i) => {
		const bass = vorlage(id, { takte: 2 })
		p.sequenzen[i].bass = bass
		const kopie = vorlage(id, { takte: 2 })
		kopie[0].n = 12
		assert.equal(bass[0].n, 36)
		return JSON.stringify(bass)
	})
	assert.equal(linien.length, 6)
	assert.equal(new Set(linien).size, 6)
	assert.deepEqual(pruefe(p, new Set()), p)
})

test('Einsetzen kürzt den Vorgänger und ersetzt auch überdeckte Anschläge, keine Doppelnoten', () => {
	const alt = vorlage('dub'), kopie = structuredClone(alt)
	const neu = { t: 24, n: 37, v: 85, d: 13 * 24, gleiten: false }
	const aus = einsetzen(alt, neu)
	assert.deepEqual(aus, [{ ...alt[0], d: 24 }, neu, alt.at(-1)])
	assert.deepEqual(alt, kopie)
	const ersatz = { ...neu, n: 42, d: 24 }
	assert.deepEqual(einsetzen(aus, ersatz), [aus[0], ersatz, alt.at(-1)])
})

test('Gegenprobe erkennt Gleichzeitigkeit, Fremdtöne und unzulässige Eingaben', () => {
	const wahl = { grundton: 0, leiter: 'moll', takte: 1 }
	const bass = vorlage('funk')
	assert.throws(() => pruefeLinie([bass[0], ...bass], wahl), /Überlappung/)
	assert.throws(() => pruefeLinie([{ ...bass[0], n: 37 }, ...bass.slice(1)], wahl), /Fremdton/)
	for (const fehler of [{ takte: 3 }, { takte: Infinity }, { grundton: -1 }, { leiter: 'constructor' }, { dichte: NaN }]) {
		assert.throws(() => erfinde(fehler), RangeError)
	}
	assert.throws(() => vorlage('unbekannt'), RangeError)
})
