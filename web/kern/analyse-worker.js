import { analysiere, wellen } from './analyse.mjs'
import { messe } from './lautheit.mjs'

function kanal(daten) {
  return daten instanceof Float32Array ? daten : new Float32Array(daten)
}

function mische(links, rechts) {
  if (links === rechts) return links
  if (links.length !== rechts.length) throw new RangeError('Ungleich lange Kanäle')
  const mono = new Float32Array(links.length)
  let summe = 0, gesamt = 0
  for (let i = 0; i < mono.length; i++) {
    const l = links[i], r = rechts[i]
    mono[i] = 0.5 * (l + r)
    summe += mono[i] ** 2
    gesamt += l * l + r * r
  }
  // Bei starker Auslöschung bleibt der linke Kanal auswertbar.
  return summe < 0.01 * gesamt ? links : mono
}

self.onmessage = ({ data: { id, links, rechts, rate } }) => {
  const l = kanal(links), r = rechts == null ? l : kanal(rechts)
  const analyse = analysiere(mische(l, r), rate)
  const bild = wellen(l, r, rate)
  const messung = messe(l, r === l ? undefined : r, rate)
  self.postMessage({ id, analyse, messung, wellen: bild }, [bild.tief.buffer, bild.mitte.buffer, bild.hoch.buffer])
}
