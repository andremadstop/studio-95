import test from 'node:test'
import assert from 'node:assert/strict'
import { analysiere, wellen } from '../web/kern/analyse.mjs'

const RATE = 16000
const START = 0.173
const TAU = 2 * Math.PI

function zufall(saat = 17) {
  return () => {
    saat = (Math.imul(saat, 1664525) + 1013904223) >>> 0
    return saat / 2147483648 - 1
  }
}

function trommeln(rate) {
  const z = zufall()
  const kick = new Float32Array(Math.round(rate * 0.28))
  const snare = new Float32Array(Math.round(rate * 0.18))
  const hut = new Float32Array(Math.round(rate * 0.06))
  let alt = 0
  for (let i = 0; i < kick.length; i++) {
    const t = i / rate, neu = z()
    kick[i] = 0.85 * Math.sin(TAU * (51 * t + 2.8 * (1 - Math.exp(-45 * t)))) * Math.exp(-17 * t)
    if (i < snare.length) snare[i] = (0.32 * Math.sin(TAU * 188 * t) + 0.5 * neu) * Math.exp(-24 * t)
    if (i < hut.length) hut[i] = (neu - alt) * 0.16 * Math.exp(-73 * t)
    alt = neu
  }
  return { kick, snare, hut }
}

function spiele(daten, rate, zeit, klang, pegel = 1) {
  const start = Math.round(zeit * rate)
  for (let i = 0; i < klang.length && start + i < daten.length; i++) daten[start + i] += pegel * klang[i]
}

const DUR = [[60, 64, 67], [53, 57, 60], [55, 59, 62], [60, 64, 67]]
const MOLL = [[57, 60, 64], [50, 53, 57], [52, 56, 59], [57, 60, 64]]

function akkord(daten, rate, zeit, dauer, noten) {
  const start = Math.round(zeit * rate), n = Math.round(dauer * rate)
  for (const note of noten) {
    const schritt = TAU * 440 * 2 ** ((note - 69) / 12) / rate
    for (let i = 0; i < n && start + i < daten.length; i++) {
      const huelle = Math.min(1, i / (0.02 * rate), (n - i) / (0.05 * rate))
      daten[start + i] += 0.13 * huelle * (Math.sin(schritt * i) + 0.24 * Math.sin(2 * schritt * i))
    }
  }
}

function spur(bpm, {
  rate = RATE, dauer = 240, start = START, swing, breaks, akkorde, wechsel, mensch, house
} = {}) {
  const daten = new Float32Array(rate * dauer)
  const { kick, snare, hut } = trommeln(rate)
  const z = zufall(9)
  let t = start
  for (let i = 0; t < dauer; i++) {
    const schritt = 60 / (bpm + (wechsel ? 6 * Math.sin(t * 0.48) : 0))
    const zeit = t + (mensch && i ? 0.012 * z() : 0)
    const laut = mensch ? 0.85 + 0.15 * z() : 1
    const schub = breaks && i % 4 === 3 ? -0.25 * schritt : 0
    spiele(daten, rate, zeit + schub, i % 2 ? snare : kick, laut)
    if (house && i % 2) spiele(daten, rate, zeit, kick, 0.7)
    if (breaks && i % 4 === 1) spiele(daten, rate, zeit + 0.5 * schritt, kick, 0.8)
    if (swing || breaks || mensch) {
      spiele(daten, rate, zeit, hut, 0.65)
      spiele(daten, rate, zeit + schritt * (swing ?? 50) / 100, hut)
    }
    if (akkorde && i % 4 === 0) akkord(daten, rate, zeit, schritt * 4, akkorde[(i / 4) % akkorde.length])
    t += schritt
  }
  return daten
}

function pruefeGitter(t, ergebnis, bpm, start = START) {
  const fehler = Math.abs(ergebnis.bpm - bpm)
  const drift = 240000 * fehler / ergebnis.bpm
  const versatz = Math.abs(ergebnis.versatz - start) * 1000
  t.diagnostic(`${ergebnis.bpm.toFixed(5)} BPM, Drift ${drift.toFixed(2)} ms, Startfehler ${versatz.toFixed(2)} ms, Sicherheit ${ergebnis.sicherheit.toFixed(2)}`)
  assert.ok(fehler <= 0.03)
  assert.ok(drift <= 20)
  assert.ok(versatz <= 10)
  assert.ok(ergebnis.sicherheit > 0.55 && ergebnis.sicherheit <= 1)
}

for (const bpm of [87.5, 93, 120, 174]) {
  test(`Kick und Snare im Wechsel bei ${bpm} BPM`, t => {
    pruefeGitter(t, analysiere(spur(bpm), RATE), bpm)
  })
}

test('Boom-Bap mit Swing 62', t => {
  pruefeGitter(t, analysiere(spur(91, { swing: 62 }), RATE), 91)
})

test('Breakbeat mit vorgezogenen Snares und zusätzlichen Kicks', t => {
  pruefeGitter(t, analysiere(spur(136, { breaks: true }), RATE), 136)
})

test('Leise Zwischenanschläge machen die Wahl zwischen 87 und 174 BPM unsicher', t => {
  const m = new Float32Array(RATE * 60)
  const { kick, snare } = trommeln(RATE)
  for (let i = 0; i < 87; i++) {
    const zeit = START + i * 60 / 87
    spiele(m, RATE, zeit, kick)
    spiele(m, RATE, zeit + 30 / 87, snare, 0.5)
  }
  const a = analysiere(m, RATE)
  t.diagnostic(`Sicherheit bei zwei plausiblen Gittern: ${a.sicherheit.toFixed(2)}`)
  assert.ok(a.sicherheit < 0.35)
})

test('Akkorde über dem Schlag', t => {
  for (const [akkorde, name, camelot] of [[DUR, 'C-Dur', '8B'], [MOLL, 'a-Moll', '8A']]) {
    const a = analysiere(spur(103, { akkorde, swing: 55 }), RATE)
    pruefeGitter(t, a, 103)
    assert.deepEqual(a.tonart, { name, camelot })
  }
})

test('Schwankendes Tempo, Rauschen und Stille liefern kein sicheres Gitter', t => {
  const z = zufall()
  const rauschen = Float32Array.from({ length: RATE * 30 }, () => z() * 0.25)
  for (const daten of [spur(100, { wechsel: true }), rauschen, new Float32Array(RATE * 10)]) {
    const a = analysiere(daten, RATE)
    t.diagnostic(JSON.stringify(a))
    assert.ok(a.sicherheit >= 0 && a.sicherheit < 0.25)
    assert.ok(Number.isFinite(a.bpm) && Number.isFinite(a.versatz))
  }
})

test('Funk mit kleinen zeitlichen und dynamischen Abweichungen', t => {
  const a = analysiere(spur(108, { mensch: true, dauer: 60 }), RATE)
  t.diagnostic(JSON.stringify(a))
  assert.ok(Math.abs(a.bpm - 108) < 0.1)
  assert.ok(Math.abs(a.versatz - START) < 0.01)
})

test('Grenzen des Tempobereichs und ein später Einstieg', t => {
  for (const [bpm, start] of [[60, 2.317], [200, 0]]) {
    const m = spur(bpm, { start, dauer: 60 })
    const a = analysiere(m, RATE)
    pruefeGitter(t, a, bpm, start)
    assert.deepEqual(a.tonart, { name: '', camelot: '' })
  }
})

test('Ein Dauerton liefert weder Takt noch Tonart, ein Dreiklang schon eine Tonart', () => {
  const m = new Float32Array(RATE * 15)
  akkord(m, RATE, 0, 15, [62])
  const a = analysiere(m, RATE)
  assert.equal(a.tonart.name, '')
  assert.ok(a.sicherheit < 0.1)
  akkord(m, RATE, 0, 15, [66, 69])
  assert.deepEqual(analysiere(m, RATE).tonart, { name: 'D-Dur', camelot: '10B' })
})

test('Wellen zeigen Frequenz, Pegel und Zeitpunkt auch bei gegenphasigen Kanälen', () => {
  const rate = 44100
  const l = new Float32Array(rate + 1), r = new Float32Array(l.length)
  for (const [start, hz, pegel] of [[0.1, 50, 0.7], [0.3, 1000, 0.7], [0.5, 8800, 0.7], [0.7, 1000, 0.35]]) {
    const ton = Float32Array.from({ length: rate / 10 }, (_, i) => pegel * Math.sin(TAU * hz * i / rate))
    if (hz !== 8800) spiele(l, rate, start, ton)
    spiele(r, rate, start, ton, -1)
  }
  r[rate] = 1
  const bild = wellen(l, r, rate, 100)
  assert.equal(bild.laenge, 1 + 1 / rate)
  const baender = [bild.tief, bild.mitte, bild.hoch]
  for (const [i, band] of baender.entries()) {
    assert.ok(band instanceof Uint8Array)
    assert.equal(band.length, 101)
    assert.equal(band[0], 0)
    const k = 15 + i * 20
    assert.ok(band[k] > 95 && band[k] < 180)
    for (const anderes of baender) {
      if (anderes !== band) assert.ok(anderes[k] < band[k] / 4)
    }
  }
  assert.ok(Math.abs(bild.mitte[35] - 2 * bild.mitte[75]) <= 1)
  assert.ok(bild.hoch[100] > 0)
  assert.equal(wellen(l, null, rate, 100).hoch[55], 0)
})

test('Leere und beschädigte Proben bleiben endlich, ungültige Raster werden abgewiesen', () => {
  // Bei 44,1 kHz fällt die Grenze des ersten Blocks zwischen zwei Proben.
  const kurz = new Float32Array(177)
  kurz[176] = 1
  assert.equal(analysiere(kurz, 44100).sicherheit, 0)
  const bild = wellen(kurz, null, 44100, 250)
  assert.ok(bild.hoch[0] > 0)
  assert.equal(bild.hoch[1], 0)
  for (const m of [new Float32Array(), Float32Array.of(NaN, Infinity, -Infinity, 1e-40)]) {
    const a = analysiere(m, RATE)
    assert.equal(a.sicherheit, 0)
    assert.equal(a.bpm, 0)
    assert.equal(a.versatz, 0)
    assert.ok(wellen(m, null, RATE).hoch.every(x => x === 0))
  }
  const m = new Float32Array(2)
  assert.throws(() => wellen(m, null, RATE, 0), RangeError)
  assert.throws(() => analysiere(m, NaN), RangeError)
})

test('Modul-Worker überträgt drei Puffer und analysiert fünf Minuten Stereo', async t => {
  // Nachrichten des Workers mit echtem Puffertransfer im gleichen Prozess prüfen.
  let antwort
  globalThis.self = {
    postMessage(daten, transfer) {
      assert.equal(transfer.length, 3)
      antwort = structuredClone(daten, { transfer })
      for (const band of [daten.wellen.tief, daten.wellen.mitte, daten.wellen.hoch]) {
        assert.equal(band.byteLength, 0)
      }
    }
  }
  t.after(() => { delete globalThis.self })
  await import('../web/kern/analyse-worker.js')
  const rate = 44100
  const links = spur(124, { rate, dauer: 300, akkorde: DUR, swing: 50, house: true })
  const rechts = new Float32Array(links.length)
  for (let i = 1; i < rechts.length; i++) rechts[i] = links[i - 1] * 0.85
  const data = structuredClone({ id: 7, links, rechts, rate }, { transfer: [links.buffer, rechts.buffer] })
  assert.equal(links.byteLength + rechts.byteLength, 0)
  const anfang = performance.now()
  self.onmessage({ data })
  const ms = performance.now() - anfang
  t.diagnostic(`300 s Stereo, 44,1 kHz mit Mischung und Wellen: ${ms.toFixed(0)} ms`)
  assert.ok(ms <= 4000)
  assert.equal(antwort.id, 7)
  assert.equal(antwort.wellen.tief.length, 45000)
  assert.ok(antwort.wellen.tief.some(x => x > 100))
  pruefeGitter(t, antwort.analyse, 124)
  assert.deepEqual(antwort.analyse.tonart, { name: 'C-Dur', camelot: '8B' })

  const l = spur(95, { dauer: 30 })
  const r = l.map(x => -x)
  self.onmessage({ data: { id: 8, links: l.buffer, rechts: r.buffer, rate: RATE } })
  assert.equal(antwort.id, 8)
  pruefeGitter(t, antwort.analyse, 95)
})

test('Stabil heißt: Beide Hälften ergeben dasselbe Gitter', () => {
  assert.equal(analysiere(spur(93), RATE).stabil, true)
  // Zwei Tempi hintereinander: Für den ganzen Titel gibt es kein richtiges Gitter.
  const a = spur(90), b = spur(118), beide = new Float32Array(a.length + b.length)
  beide.set(a); beide.set(b, a.length)
  assert.equal(analysiere(beide, RATE).stabil, false)
})
