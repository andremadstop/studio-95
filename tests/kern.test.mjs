import test from 'node:test'
import assert from 'node:assert/strict'
import { Platte, alsInt16 } from '../web/kern/platte.mjs'
import { Uhr, TAKT, faellig, liedplan, phase, quantisiere, swing, tempoPassend } from '../web/kern/uhr.mjs'
import { Verlauf, neuesProjekt, pruefe, schnitte, wav, neueId, benutzteSamples } from '../web/kern/projekt.mjs'

const R = 48000
const sinus = (f, s) => alsInt16(Float32Array.from({ length: R * s }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / R)))
function hoehe(d) { let n = 0, a = -1, z = 0; for (let i = 1; i < d.length; i++) if (d[i - 1] < 0 && d[i] >= 0) { if (a < 0) a = i; else n++; z = i } return n * R / (z - a) }
function spiel(p, s) { const l = new Float32Array(Math.round(R * s)), r = new Float32Array(l.length); for (let i = 0; i < l.length; i += 128) p.fuelle(l, r, i, Math.min(l.length, i + 128)); return l }

test('Platte: Pitch verändert Tonhöhe genau, Motor läuft an und aus', () => {
	const p = new Platte(R); p.lade(sinus(1000, 8)); p.pitch = 1.08; p.motor = true
	spiel(p, 1); assert.equal(p.tempo, 1.08)
	assert.ok(Math.abs(hoehe(spiel(p, 1)) - 1080) < 0.5)
	p.motor = false; spiel(p, 1); assert.equal(p.tempo, 0)
	assert.ok(spiel(p, 0.1).every((x) => Math.abs(x) < 1e-6))
})

test('Platte: Hand folgt dem Finger ohne Nachlauf, auch rückwärts', () => {
	const p = new Platte(R); p.lade(sinus(400, 8)); p.stelle = 2 * R
	p.greifen(); const start = p.stelle
	let weg = 0
	for (let n = 0; n < 60; n++) { weg += -1.5 * R / 120; p.bewegen(weg, -1.5); spiel(p, 1 / 120) }
	const finger = start + weg - 1.5 * R / 120 // die letzte Meldung ist einen Schritt alt
	assert.ok(Math.abs(p.stelle - finger) < 0.003 * R, String(p.stelle - finger))
	assert.ok(Math.abs(p.tempo + 1.5) < 0.1)
	spiel(p, 0.3); assert.ok(Math.abs(p.tempo) < 0.01, 'Finger still, Platte still')
})

test('Platte: Loop ist samplegenau und knackt nicht', () => {
	const p = new Platte(R); p.lade(sinus(200, 8)); p.motor = true; spiel(p, 1); p.springe(R); p.loop = { von: R, bis: R + 12345 }
	const d = spiel(p, 3)
	assert.ok(p.stelle >= R && p.stelle < R + 12345)
	assert.ok(Math.abs(((p.stelle - R) - 3 * R) % 12345) < 2 || Math.abs(Math.abs(((p.stelle - R) - 3 * R) % 12345) - 12345) < 2)
	let sprung = 0; for (let i = 1; i < d.length; i++) sprung = Math.max(sprung, Math.abs(d[i] - d[i - 1]))
	assert.ok(sprung < 0.03, String(sprung))
})

test('Uhr und Swing', () => {
	const u = new Uhr(120); u.start(10); assert.equal(u.tick(11), 192); u.tempo(60, 11); assert.equal(u.tick(12), 288); assert.equal(u.zeit(288), 12)
	assert.equal(swing(24, 50), 24); assert.ok(Math.abs(swing(24, 66.667) - 32) < 0.01); assert.equal(swing(48, 70), 48); assert.equal(swing(0, 70), 0)
	assert.equal(quantisiere(13, 24, TAKT), 24); assert.equal(quantisiere(TAKT - 3, 24, TAKT), 0); assert.equal(quantisiere(13, 0, TAKT), 13)
})

test('Fällige Ereignisse: jedes genau einmal, egal wie die Fenster liegen', () => {
	const e = [{ t: 0, pad: 0 }, { t: 24, pad: 1 }, { t: TAKT - 24, pad: 2 }]
	const alle = []
	for (let t = 0; t < TAKT * 4; t += 7.3) alle.push(...faellig(e, TAKT, t, Math.min(TAKT * 4, t + 7.3), 62))
	assert.equal(alle.length, 12)
	assert.deepEqual(alle.slice(0, 2).map((x) => Math.round(x.wann * 10) / 10), [0, 29.8])
})

test('Lied, Phase und Tempo', () => {
	const s = [{ takte: 1 }, { takte: 2 }]
	assert.deepEqual(liedplan([{ seq: 0, mal: 2 }, { seq: 1, mal: 1 }], s), { plan: [{ seq: 0, von: 0, bis: 384 }, { seq: 0, von: 384, bis: 768 }, { seq: 1, von: 768, bis: 1536 }], laenge: 1536 })
	assert.ok(Math.abs(phase(10.1, { bpm: 120, versatz: 0.1 }, 20.3, { bpm: 60, versatz: 0.2 }) + 0.1) < 1e-9)
	assert.ok(Math.abs(tempoPassend(174, 88) - 88 * 2 / 174) < 1e-9)
})

const KITS = [{ id: 'boombap', klaenge: Array.from({ length: 16 }, (_, i) => ({ id: 'k' + i, choke: i === 4 ? 'hat' : undefined })) }]
test('Projekt: runde Reise, fremde Dateien werden gesäubert', () => {
	const p = neuesProjekt(KITS)
	assert.deepEqual(pruefe(JSON.parse(JSON.stringify(p)), new Set()), p)
	const s = neueId(); p.pads[3].ton = { art: 'sample', id: s }; p.sequenzen[0].ereignisse.push({ t: 5, pad: 3, v: 100, d: 24 }, { t: 1e9, pad: 3, v: 1, d: 1 }, { t: 1, pad: 99, v: 1, d: 1 })
	p.name = '<img src=x>'; p.pads[0].laut = 1e9; p.fremd = 1
	const q = pruefe(p, new Set([s]))
	assert.deepEqual([...benutzteSamples(q)], [s]); assert.equal(q.sequenzen[0].ereignisse.length, 1); assert.equal(q.pads[0].laut, 1); assert.equal(q.name, 'img src=x'); assert.ok(!('fremd' in q))
	assert.equal(pruefe(p, new Set()).pads[3].ton, null)
	assert.throws(() => pruefe({ v: 2 }, new Set()))
})

test('Rückgängig und wieder', () => {
	const v = new Verlauf({ a: 1 }); v.merke({ a: 2 }); v.merke({ a: 2 }); v.merke({ a: 3 })
	assert.equal(v.rueck().a, 2); assert.equal(v.rueck().a, 1); assert.equal(v.rueck(), null); assert.equal(v.wieder().a, 2)
	v.merke({ a: 9 }); assert.equal(v.wieder(), null)
})

test('Zerschneiden an Anschlägen, WAV-Kopf', () => {
	const d = new Float32Array(R * 2), orte = [0, 0.5, 0.9, 1.4]
	for (const o of orte) for (let i = 0; i < 4000; i++) d[o * R + i | 0] = Math.exp(-i / 900) * Math.sin(i * 0.3) * 0.8
	const s = schnitte(d, R, { art: 'anschlag' })
	assert.equal(s.length, 5); orte.forEach((o, i) => assert.ok(Math.abs(s[i] * 2 - o) < 0.008, `${s[i] * 2} ${o}`))
	assert.equal(schnitte(d, R, { teile: 8 }).length, 9)
	const w = new DataView(wav([new Float32Array([0, 1, -1, 2])], R)); assert.equal(w.byteLength, 52); assert.equal(w.getInt16(46, true), 32767); assert.equal(w.getInt16(48, true), -32767); assert.equal(w.getInt16(50, true), 32767)
})
