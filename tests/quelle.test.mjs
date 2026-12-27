import test from 'node:test'
import assert from 'node:assert/strict'
import { ausName, filtere, mische } from '../web/quelle.mjs'

test('Dateinamen werden zu Künstler und Titel', () => {
	for (const [name, kuenstler, titel] of [
		['Die Nachbarn - Sommerregen.mp3', 'Die Nachbarn', 'Sommerregen'], ['03 - Die Nachbarn – Hofpause.flac', 'Die Nachbarn', 'Hofpause'], ['07 Hofpause.ogg', '', 'Hofpause'],
		['99 Luftballons.mp3', '', '99 Luftballons'], ['1-2 Polizei.mp3', '', '1-2 Polizei'], ['12. Trio - Marsch.mp3', 'Trio', 'Marsch'], ['mein_loop.v2.wav', '', 'mein loop.v2'], ['Ein-Wort.mp3', '', 'Ein-Wort'], ['.mp3', '', 'Ohne Titel'], ['A - .mp3', '', 'A -'],
	]) assert.deepEqual(ausName(name), { kuenstler, titel }, name)
	assert.equal([...ausName('x'.repeat(900) + '.mp3').titel].length, 200)
})

test('Suche findet alle Wörter, ohne auf Umlaute und Reihenfolge zu achten', () => {
	const l = [{ titel: 'Grüße', kuenstler: 'Die Nachbarn' }, { titel: 'Hofpause', kuenstler: 'Trio' }]
	assert.deepEqual(filtere(l, 'nachbarn GRUSSE'), []); assert.deepEqual(filtere(l, 'nachbarn gruße'), [l[0]]); assert.deepEqual(filtere(l, ' '), l)
})

test('Mischen verliert nichts und lässt das Original liegen', () => {
	const l = [1, 2, 3, 4, 5], m = mische(l, () => 0)
	assert.deepEqual([...m].sort(), l); assert.notDeepEqual(m, l); assert.deepEqual(l, [1, 2, 3, 4, 5])
})
