import assert from 'node:assert/strict'
import test from 'node:test'
import { PADS, RHYTHMUS, istEigenes, lage, stummeSpuren, uebungsprojekt } from '../web/kern/rhythmus.mjs'

const studio = (a) => { const S = { projekt: uebungsprojekt(a), klotz: { laeuft: false, stumm: new Set(stummeSpuren(a)) }, ansichten: { klotz: { pad: PADS[a.waehle] } } }; return S }
const setze = (S, k, i, v = 105) => { const e = S.projekt.sequenzen[0].ereignisse; S.projekt.sequenzen[0].ereignisse = e.filter((x) => x.pad !== PADS[k] || x.t !== i * 24); if (v) S.projekt.sequenzen[0].ereignisse.push({ t: i * 24, pad: PADS[k], v, d: 24 }) }
const stumm = (S, k, an) => S.klotz.stumm[an ? 'add' : 'delete'](PADS[k])
// So löst ein Kind die Aufgabe: ein Schritt je Eintrag, danach muss sie geschafft sein und vorher nicht.
const WEGE = {
	zaehlen: [(S) => setze(S, 'hihat', 3, 0)], puls: [(S) => { S.projekt.bpm = 87 }], backbeat: [(S) => setze(S, 'snare', 8)], house: [(S) => setze(S, 'kick', 4, 0), (S) => setze(S, 'kick', 4)],
	synkope: [(S) => setze(S, 'kick', 10, 0), (S) => setze(S, 'kick', 8)], hats: [1, 3, 5, 7, 9, 11, 13, 15].map((i) => (S) => setze(S, 'hihat', i)), halftime: [(S) => setze(S, 'snare', 8, 0), (S) => setze(S, 'snare', 4), (S) => setze(S, 'snare', 12)],
	dynamik: [(S) => setze(S, 'snare', 7, 0), (S) => setze(S, 'snare', 7), (S) => setze(S, 'snare', 7, 60)], raum: ['glocke', 'tom', 'clap'].map((k) => (S) => stumm(S, k, true)),
	spannung: [(S) => { S.klotz.laeuft = true; stumm(S, 'kick', true) }, (S) => stumm(S, 'bass', true), (S) => stumm(S, 'kick', false), (S) => stumm(S, 'bass', false)], bass: [(S) => setze(S, 'bass', 10, 0)],
	'dnb-kick': [(S) => setze(S, 'kick', 8)], 'dnb-snare': [(S) => setze(S, 'snare', 8)], 'dnb-hat': [2, 6, 10, 14].map((i) => (S) => setze(S, 'hihat', i, 0)),
	'dnb-ghost': [(S) => setze(S, 'leise', 7, 0), (S) => setze(S, 'leise', 9, 0), (S) => setze(S, 'leise', 7, 60), (S) => setze(S, 'leise', 9, 60)], 'dnb-zusammen': [(S) => stumm(S, 'leise', true), (S) => stumm(S, 'leise', false)],
}

test('Jede Rhythmus-Aufgabe ist lösbar und nicht schon von selbst gelöst', () => {
	for (const a of RHYTHMUS) {
		const id = a.id.replace('rhythmus-', ''), S = studio(a), z = {}, x = () => Number(a.pruefe(lage(S), z))
		assert.ok(x() < 1, id + ' ist schon gelöst')
		if (id === 'variation') { a.ereignis(z, 'pad', lage(S)); S.klotz.laeuft = true; for (let i = 0; i < 3; i++) { assert.ok(x() < 1); a.ereignis(z, i ? 'klang' : 'pad', lage(S)) } assert.equal(x(), 1); continue }
		WEGE[id].forEach((tu, i) => { tu(S); const w = x(); assert.equal(w >= 1, i === WEGE[id].length - 1, `${id} nach Schritt ${i + 1}: ${w}`) })
	}
})

test('Wer mehr baut als die Aufgabe, behält es', () => {
	for (const a of RHYTHMUS) assert.equal(istEigenes(uebungsprojekt(a)), false)
	const p = (tu) => { const q = uebungsprojekt(RHYTHMUS[0]); tu(q); return istEigenes(q) }
	assert.equal(p((q) => q.sequenzen[0].ereignisse.pop()), false)
	for (const tu of [(q) => q.sequenzen[0].bass.push({}), (q) => q.sequenzen[3].ereignisse.push({}), (q) => { q.sequenzen[0].takte = 2 }, (q) => { q.pads[40].ton = { art: 'sample', id: 's-1' } }, (q) => { q.name = 'Meins' }, (q) => q.lied.push({ seq: 0, mal: 1 })]) assert.ok(p(tu), tu.toString())
})

test('Schichten zeigen am Anfang nur ihren Klang', () => {
	const a = RHYTHMUS.find((x) => x.id === 'rhythmus-dnb-ghost'), L = lage(studio(a))
	assert.deepEqual(['kick', 'snare', 'hihat', 'leise'].map(L.klingt), [false, false, false, true])
})
