// Alle Zeitangaben einschließlich wellen.laenge sind Sekunden.
const RASTER = 250
// Schlagabstand in Rasterschritten bei 200 bzw. 60 BPM.
const KURZ = 60 * RASTER / 200
const LANG = 60 * RASTER / 60
const begrenze = x => Math.max(0, Math.min(1, x))
const sample = x => Number.isFinite(x) && Math.abs(x) > 1e-30 ? x : 0

function pruefeRate(rate) {
  if (!Number.isFinite(rate) || rate < 1000) throw new RangeError('Ungültige Abtastrate')
}

// Je zwei Tief- und Hochpässe. Das Raster wird vom Anfang aus gezählt,
// damit auch bei nicht ganzzahliger Blockgröße kein Zeitfehler anwächst.
function baender(daten, rate, raster, tief, mitte, hoch, spitzen) {
  const a = 1 - Math.exp(-2 * Math.PI * 200 / rate)
  const b = 1 - Math.exp(-2 * Math.PI * 2800 / rate)
  let t1 = 0, t2 = 0, m1 = 0, m2 = 0, i = 0
  for (let k = 0; k < tief.length; k++) {
    const ende = Math.min(daten.length, Math.ceil((k + 1) * rate / raster))
    const n = ende - i
    if (n === 0) break
    let l = 0, m = 0, h = 0
    for (; i < ende; i++) {
      const x = sample(daten[i])
      t1 += a * (x - t1)
      t2 += a * (t1 - t2)
      const rest = x - 2 * t1 + t2
      m1 += b * (rest - m1)
      m2 += b * (m1 - m2)
      const oben = rest - 2 * m1 + m2
      if (spitzen) {
        l = Math.max(l, Math.abs(t2))
        m = Math.max(m, Math.abs(m2))
        h = Math.max(h, Math.abs(oben))
      } else {
        l += t2 * t2
        m += m2 * m2
        h += oben * oben
      }
    }
    t1 = sample(t1)
    t2 = sample(t2)
    m1 = sample(m1)
    m2 = sample(m2)
    if (spitzen) {
      tief[k] = Math.max(tief[k], Math.round(255 * begrenze(l)))
      mitte[k] = Math.max(mitte[k], Math.round(255 * begrenze(m)))
      hoch[k] = Math.max(hoch[k], Math.round(255 * begrenze(h)))
    } else {
      tief[k] = Math.sqrt(l / n)
      mitte[k] = Math.sqrt(m / n)
      hoch[k] = Math.sqrt(h / n)
    }
  }
}

export function wellen(links, rechts, rate, jeSekunde = 150) {
  pruefeRate(rate)
  if (!(jeSekunde > 0 && jeSekunde <= rate)) throw new RangeError('Ungültiges Zeitraster')
  const laenge = links.length / rate
  const n = Math.ceil(links.length * jeSekunde / rate)
  const tief = new Uint8Array(n), mitte = new Uint8Array(n), hoch = new Uint8Array(n)
  baender(links, rate, jeSekunde, tief, mitte, hoch, true)
  if (rechts && rechts !== links) baender(rechts, rate, jeSekunde, tief, mitte, hoch, true)
  return { laenge, tief, mitte, hoch }
}

// Nur Anstiege über den letzten Scheitel zählen, keine einzelnen Basswellen.
function anstieg(band, i) {
  let davor = 0
  for (let j = Math.max(0, i - 6); j < i; j++) davor = Math.max(davor, band[j])
  return Math.max(0, band[i] - 1.04 * davor)
}

function anschlaege(mono, rate) {
  const n = Math.ceil(mono.length * RASTER / rate)
  const tief = new Float32Array(n), mitte = new Float32Array(n), hoch = new Float32Array(n)
  baender(mono, rate, RASTER, tief, mitte, hoch, false)
  const flux = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    flux[i] = anstieg(tief, i) + anstieg(mitte, i) + 0.65 * anstieg(hoch, i)
  }

  const treffer = []
  let summe = 0
  for (let i = 0; i < n; i++) {
    if (flux[i] < 1e-7) continue
    let gipfel = true
    for (let j = Math.max(0, i - 10); j < Math.min(n, i + 11); j++) {
      if (flux[j] > flux[i] || (j < i && flux[j] === flux[i])) {
        gipfel = false
        break
      }
    }
    if (!gipfel) continue
    let start = i, pegel = 0
    for (let k = Math.max(0, i - 3); k <= Math.min(i + 4, n - 1); k++) {
      pegel += flux[k]
      if (k < start && flux[k] > 0.17 * flux[i]) start = k
    }
    treffer.push({ t: start, w: pegel })
    summe += pegel * pegel
  }
  // Leise Nebengeräusche ausblenden, einzelne laute Spitzen begrenzen.
  if (!treffer.length) return []
  const mittel = Math.sqrt(summe / treffer.length)
  for (const e of treffer) e.w = Math.min(2, (e.w / mittel) ** 0.8)
  return treffer.filter(e => e.w > 0.24)
}

// Autokorrelation der geglätteten Anschläge in Vierteln und deren Vielfachen.
function kandidaten(treffer) {
  const radius = 12
  const kor = new Float64Array(4 * LANG + radius + 1)
  for (let i = 0; i < treffer.length; i++) {
    const a = treffer[i]
    for (let j = i + 1; j < treffer.length; j++) {
      const b = treffer[j], d = b.t - a.t
      if (d >= kor.length) break
      kor[d] += a.w * b.w
    }
  }
  const glatt = new Float64Array(4 * LANG + 1)
  for (let d = KURZ; d < glatt.length; d++) {
    for (let j = -radius; j <= radius; j++) glatt[d] += kor[d + j] * Math.exp(-j * j / 50)
  }
  const liste = []
  for (let p = KURZ; p <= LANG; p++) {
    // Ein eigener Akzent nach vier Schlägen spricht für einen ganzen
    // Takt. Ohne Puls im Viertel gibt es dafür keinen Zuschlag.
    const takt = glatt[4 * p], paar = glatt[2 * p]
    const akzent = Math.min(glatt[p], Math.max(0, takt - paar))
    const wert = takt + 0.25 * (glatt[p] + paar) + 0.85 * akzent
    const bpm = 60 * RASTER / p
    const vorzug = bpm > 150 ? 0.88 : bpm < 75 ? 0.93 : 1
    liste.push({ p, wert: wert * vorzug })
  }
  liste.sort((a, b) => b.wert - a.wert)
  const auswahl = []
  for (const k of liste) {
    if (!auswahl.some(a => Math.abs(a.p - k.p) < 5)) auswahl.push(k)
    if (auswahl.length === 5 || k.wert < liste[0].wert * 0.5) break
  }
  return auswahl
}

// Für jede Periode alle Anschläge auf einen Schlag falten.
// Die Schrittweite begrenzt den Phasenfehler am Titelende auf 10 ms.
function falte(treffer, grob, dauer) {
  const phasen = new Float64Array(LANG + 1)
  let bestes = 0, periode = grob, phase = 0
  const schritt = 2.5 * grob / dauer
  const anzahl = Math.ceil(2.5 / schritt)
  for (let k = -anzahl; k <= anzahl; k++) {
    const p = grob + k * schritt
    if (p < KURZ || p > LANG) continue
    const n = Math.round(p)
    phasen.fill(0)
    for (const e of treffer) {
      const u = e.t / p
      phasen[Math.floor((u - Math.floor(u)) * n)] += e.w
    }
    let summe = 0
    for (let i = n - 10; i < n; i++) summe += phasen[i]
    for (let i = 0; i < n; i++) {
      summe += phasen[i]
      if (summe > bestes) {
        bestes = summe
        periode = p
        phase = (i - 4.5) * p / n
      }
      summe -= phasen[(i + n - 10) % n]
    }
  }
  return { periode, phase, masse: bestes }
}

// Gerade durch Schlagnummer und Zeitpunkt legen. Ausreißer wie
// vorgezogene Snares verlieren bei jeder Runde an Gewicht.
function verfeinere(treffer, gitter) {
  let { periode, phase } = gitter
  for (const breite of [12, 8, 5, 4]) {
    let w = 0, x = 0, y = 0, xx = 0, xy = 0
    for (const e of treffer) {
      const schlag = Math.round((e.t - phase) / periode)
      const fehler = (e.t - phase - schlag * periode) / breite
      if (Math.abs(fehler) >= 1) continue
      const gewicht = e.w * (1 - fehler * fehler) ** 2
      w += gewicht
      x += gewicht * schlag
      y += gewicht * e.t
      xx += gewicht * schlag * schlag
      xy += gewicht * schlag * e.t
    }
    if (w * xx - x * x <= 1e-8) break
    periode = Math.max(KURZ, Math.min(LANG, (w * xy - x * y) / (w * xx - x * x)))
    phase = (y - periode * x) / w
  }
  return { periode, phase }
}

function tempo(treffer) {
  const leer = { bpm: 0, versatz: 0, sicherheit: 0 }
  if (treffer.length < 4) return leer
  const dauer = treffer.at(-1).t - treffer[0].t
  const liste = kandidaten(treffer)
  if (!liste[0].wert) return leer
  let bestes = 0, zweites = 0, gitter
  for (const k of liste) {
    const g = falte(treffer, k.p, dauer)
    // Beim halben Tempo gehen echte Schläge verloren, beim doppelten
    // kommen oft nur leise Zwischenanschläge dazu.
    const wert = k.wert * g.masse * g.periode ** 0.24
    if (wert > bestes) {
      zweites = bestes
      bestes = wert
      gitter = g
    } else zweites = Math.max(zweites, wert)
  }
  const { periode, phase } = verfeinere(treffer, gitter)
  let masse = 0, passend = 0, zahl = 0, erster
  for (const e of treffer) {
    masse += e.w
    const schlag = Math.round((e.t - phase) / periode)
    const zeit = phase + schlag * periode
    const abstand = Math.abs(e.t - zeit)
    if (abstand > 5) continue
    if (erster === undefined) erster = zeit
    const genau = 1 - (abstand / 5) ** 2
    passend += e.w * genau
    zahl += genau
  }
  const anteil = passend / masse
  const deckung = zahl / (1 + dauer / periode)
  // Zwei fast gleich gute Gitter sind auch bei exakter Maschine unsicher.
  const eindeutig = begrenze(0.1 + 5 * (1 - zweites / bestes))
  const sicherheit = eindeutig * begrenze((anteil - 0.09) * 2.5) *
    begrenze(deckung) ** 1.5 * begrenze(zahl / 12)
  return { bpm: 60 * RASTER / periode, versatz: Math.max(0, erster ?? 0) / RASTER, sicherheit }
}

const N = 4096
const DUR = ['C', 'Des', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H']
const MOLL = ['c', 'cis', 'd', 'es', 'e', 'f', 'fis', 'g', 'gis', 'a', 'b', 'h']
// Tonartprofile nach Krumhansl und Kessler.
const PROFILE = [
  [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
]

function vergleiche(chroma, fenster) {
  const leer = { name: '', camelot: '' }
  const mittel = chroma.reduce((a, b) => a + b) / 12
  const streuung = Math.sqrt(chroma.reduce((s, x) => s + (x - mittel) ** 2, 0))
  if (!fenster || 12 * mittel < 0.05 * fenster || streuung < mittel * 0.6) return leer
  if (chroma.filter(x => x > mittel).length < 3) return leer
  let bestes = 0.5, ergebnis = leer
  for (const [moll, profil] of PROFILE.entries()) {
    const m = profil.reduce((a, b) => a + b) / 12
    const norm = Math.sqrt(profil.reduce((s, x) => s + (x - m) ** 2, 0))
    for (let ton = 0; ton < 12; ton++) {
      let wert = 0
      for (let i = 0; i < 12; i++) wert += (profil[i] - m) * (chroma[(ton + i) % 12] - mittel)
      wert /= norm * streuung
      if (wert <= bestes) continue
      bestes = wert
      ergebnis = {
        name: moll ? MOLL[ton] + '-Moll' : DUR[ton] + '-Dur',
        camelot: (1 + (7 * ton + (moll ? 4 : 7)) % 12) + (moll ? 'A' : 'B')
      }
    }
  }
  return ergebnis
}

// Radix-2-FFT am Ort, Eingang schon in Bitumkehr-Reihenfolge.
function spektrum(re, im, cos, sin) {
  for (let halb = 1; halb < N; halb *= 2) {
    const schritt = N / (2 * halb)
    for (let start = 0; start < N; start += 2 * halb) {
      for (let j = 0; j < halb; j++) {
        const a = start + j, b = a + halb, k = j * schritt
        const x = re[b] * cos[k] - im[b] * sin[k]
        const y = re[b] * sin[k] + im[b] * cos[k]
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
    }
  }
  for (let i = 0; i < N / 2; i++) re[i] = re[i] ** 2 + im[i] ** 2
}

function tonart(mono, rate) {
  const faktor = Math.max(1, Math.floor(rate / 6000))
  const hz = rate / faktor / N
  const von = Math.ceil(70 / hz), bis = Math.min(N / 2 - 3, Math.floor(1300 / hz))
  const chroma = new Float64Array(12)
  let fenster = 0
  const re = new Float64Array(N), im = new Float64Array(N)
  const cos = new Float64Array(N), sin = new Float64Array(N), umkehr = new Uint16Array(N)
  for (let i = 0; i < N; i++) {
    cos[i] = Math.cos(-2 * Math.PI * i / N)
    sin[i] = Math.sin(-2 * Math.PI * i / N)
    umkehr[i] = (umkehr[i >> 1] >> 1) | ((i & 1) * (N / 2))
  }
  for (let start = 0; start < mono.length; start += N * faktor / 2) {
    // Mittelung vor dem Ausdünnen, dann Hann-Fenster.
    im.fill(0)
    let pos = start
    for (let i = 0; i < N; i++) {
      let summe = 0
      const ende = Math.min(mono.length, pos + faktor)
      while (pos < ende) summe += sample(mono[pos++])
      re[umkehr[i]] = summe * (1 - cos[i]) / (2 * faktor)
    }
    spektrum(re, im, cos, sin)
    let energie = 0
    for (let i = von; i <= bis; i++) energie += re[i]
    if (energie < 1e-10) continue
    fenster++
    for (let i = von; i <= bis; i++) {
      const l = re[i - 1], m = re[i], r = re[i + 1]
      if (m < energie * 0.025 || m <= l || m <= r) continue
      // Breite Geräuschspitzen liefern keine verlässliche Tonhöhe.
      if (Math.max(re[i - 2], re[i + 2]) > 0.2 * m) continue
      // Scheitel zwischen zwei Frequenzstützstellen interpolieren.
      const a = Math.log(Math.max(1e-30, l / m)), b = Math.log(Math.max(1e-30, r / m))
      const f = hz * (i + 0.5 * (a - b) / (a + b))
      const note = 69 + 12 * Math.log2(f / 440)
      const nah = Math.round(note)
      chroma[nah % 12] += Math.sqrt(m / energie) * (1 - (note - nah) ** 2 * 3)
    }
  }
  return vergleiche(chroma, fenster)
}

export function analysiere(mono, rate) {
  pruefeRate(rate)
  const treffer = anschlaege(mono, rate), g = tempo(treffer)
  return { ...g, stabil: stabil(treffer, g, mono.length / rate), tonart: tonart(mono, rate) }
}

// Verlässlich ist ein Gitter, wenn beide Hälften des Titels es für sich genommen
// genauso ergeben: gleiches Tempo und höchstens ein Zehntelschlag daneben.
// Doppeltes oder halbes Tempo zählt nicht als gleich.
function stabil(treffer, g, dauer) {
  if (!g.bpm) return false
  const mitte = dauer * RASTER / 2, schlag = 60 / g.bpm
  return [treffer.filter(e => e.t < mitte), treffer.filter(e => e.t >= mitte)].every(teil => {
    const h = tempo(teil)
    if (!h.bpm || Math.abs(h.bpm / g.bpm - 1) > 0.004) return false
    const u = (h.versatz - g.versatz) / schlag
    return Math.abs(u - Math.round(u)) < 0.1
  })
}
