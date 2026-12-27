import test from 'node:test'
import assert from 'node:assert/strict'
import { BEFEHLE, befehl, daten, passende, verstehe, vorschlaege } from '../web/kern/helfer.mjs'
import { MUSTER, legeMuster } from '../web/kern/muster.mjs'
import { KITS } from '../web/kern/trommeln.mjs'
import { neuesProjekt, pruefe } from '../web/kern/projekt.mjs'

const erster = (s) => verstehe(s)[0]?.befehl.id

test('Alltagssätze landen beim richtigen Befehl', () => {
	for (const [satz, id] of [
		['speicher das Sample auf Pad 5', 'sample'], ['speicher das auf pad b3', 'sample'], ['such mir passende Lieder raus', 'lieder'], ['was soll ich jetzt spielen', 'lieder'],
		['bau mir einen Beat', 'beat'], ['mach mir einen house beat', 'beat'], ['bau ein sample nach einer vorlage', 'sample'], ['spiel Queen', 'suche'], ['leg dancing queen auf b auf', 'suche'],
		['mach beide gleich schnell', 'angleichen'], ['mach schneller', 'tempo'], ['mach den beat langsamer', 'tempo'], ['wie geht ein übergang', 'uebergang'], ['ich will rappen', 'stimme'],
		['was macht dieser knopf', 'knopf'], ['mach das rückgängig', 'zurueck'], ['ich will das lied als datei', 'wav'], ['ich will einen bass', 'bass'],
	]) assert.equal(erster(satz), id, satz)
	for (const satz of ['', 'xy', 'asdfgh qwertz', 'guten morgen']) assert.deepEqual(verstehe(satz), [], satz)
})

test('Angaben im Satz: Pad, Platte, Richtung, Tempo, Suchwort', () => {
	assert.equal(daten('auf Pad 5').pad, 4); assert.equal(daten('auf pad b5').pad, 20); assert.equal(daten('Pad D16').pad, 63)
	assert.equal(daten('auf Pad 17').pad, undefined); assert.equal(daten('auf Pad 0').pad, undefined)
	assert.equal(daten('von Platte B auf Pad 2').rille, 'b'); assert.equal(daten('ein b').rille, undefined)
	for (const [satz, id] of [['mach einen trap beat', 'trap'], ['bau was mit rap', 'hiphop'], ['ein funk beat', 'funk'], ['rock bitte', 'rock'], ['reggaeton', 'reggaeton'], ['bau den Grundbeat', 'grund']]) assert.equal(daten(satz).muster, id, satz)
	assert.equal(daten('bau einen lo-fi beat').muster, 'lofi'); assert.equal(daten('mach 120 bpm').bpm, 120); assert.equal(daten('mach 900 bpm').bpm, undefined)
	assert.equal(daten('spiel mir mal Dancing Queen auf Platte B').wort, 'dancing queen'); assert.equal(daten('such was von Queen raus').wort, 'queen')
})

test('Kein Befehl löscht, und jede Ansicht hat Vorschläge', () => {
	for (const b of BEFEHLE) assert.doesNotMatch(b.id + b.titel, /lösch|leeren/i)
	assert.equal(new Set(BEFEHLE.map((b) => b.id)).size, BEFEHLE.length); assert.equal(befehl('__proto__'), undefined)
	for (const o of ['pult', 'klotz', 'bass', 'band']) assert.ok(vorschlaege(o).length >= 3, o)
	assert.equal(verstehe('lösche alles').length, 0)
})

test('Passende Lieder: Gründe stimmen, Gespieltes und Doppeltes fehlt', () => {
	const t = (id, x = {}) => ({ id, titel: id, kuenstler: 'K', genre: 'Pop', jahr: 1985, ...x })
	const jetzt = { ...t('jetzt'), bpm: 120, camelot: '8A' }
	const befunde = new Map([['nah', { bpm: 121, camelot: '8A' }], ['fern', { bpm: 95, camelot: '3B' }]])
	const r = passende(jetzt, [t('fern'), t('fremd', { genre: 'Rock', jahr: 2020 }), t('lief'), t('jetzt'), t('nah'), t('nah2', { titel: 'nah' })], { befunde, lief: (id) => id === 'lief' })
	assert.deepEqual(r.map((x) => x.t.id), ['nah', 'fern', 'fremd'])
	assert.match(r[0].grund, /fast gleich schnell.*Tonart passt/); assert.doesNotMatch(r[1].grund, /schnell/); assert.equal(r[2].grund, 'zum Ausprobieren')
	assert.equal(passende(jetzt, Array.from({ length: 30 }, (_, i) => t('x' + i))).length, 5)
})

test('Jeder Beat ist gültig, hat zwei Takte und nutzt nur vorhandene Klänge', () => {
	for (const m of MUSTER) {
		for (const takte of Object.values(m.spuren)) for (const z of takte) assert.match(z, /^[.oxX]{16}$/, m.id)
		const p = neuesProjekt(KITS), r = legeMuster(p, m.id), s = p.sequenzen[r.seq]
		assert.equal(r.seq, 0); assert.equal(p.bpm, m.bpm); assert.ok(s.ereignisse.length > 8)
		assert.ok(s.ereignisse.some((e) => e.t >= 384), 'zweiter Takt')
		for (const e of s.ereignisse) { const ton = p.pads[e.pad].ton; assert.ok(KITS.find((k) => k.id === ton.kit).klaenge.some((k) => k.id === ton.klang), `${m.id} ${ton.klang}`); assert.equal(ton.kit, m.kit) }
		assert.deepEqual(pruefe(p, new Set()).sequenzen[0], s)
	}
})

test('Ein neuer Beat überschreibt nichts: Sequenzen, Tempo, benutzte Pads und eigene Aufnahmen bleiben', () => {
	const p = neuesProjekt(KITS)
	legeMuster(p, 'hiphop'); p.pads[60].ton = { art: 'sample', id: 's-1' }
	const vorher = structuredClone(p), r = legeMuster(p, 'house', 0)
	assert.equal(r.seq, 1); assert.equal(r.tempo, false); assert.equal(p.bpm, vorher.bpm); assert.equal(p.swing, vorher.swing)
	assert.deepEqual(p.sequenzen[0], vorher.sequenzen[0]); assert.deepEqual(p.pads[60], vorher.pads[60])
	for (const e of p.sequenzen[0].ereignisse) assert.deepEqual(p.pads[e.pad], vorher.pads[e.pad])
	for (let i = 2; i < 8; i++) legeMuster(p, 'disco')
	const voll = structuredClone(p); assert.throws(() => legeMuster(p, 'trap'), /voll/); assert.deepEqual(p, voll)
	assert.throws(() => legeMuster(p, 'gibtsnicht'), /kenne ich nicht/)
})
