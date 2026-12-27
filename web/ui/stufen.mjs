// Wie viel vom Studio zu sehen ist. Es wird nur ausgeblendet (css/stufen.css), nie etwas verstellt oder gelöscht.
// Ein Regler, der gerade etwas bewirkt, bleibt sichtbar: sonst könnte ihn niemand mehr zurückdrehen.
import { h, sage } from './teile.mjs'

export const STUFEN = [
	{ name: 'Anfänger', text: 'Nur das Wichtigste: Platten, Mischpult und Pads.' },
	{ name: 'Fortgeschritten', text: 'Dazu Hotcues, Pitch, Filter, Echo und Klang.' },
	{ name: 'Profi', text: 'Alles, was das Studio kann.' },
]
const ORT = 'studio95.stufe'

export function stufe() {
	const n = Number(localStorage.getItem(ORT))
	return n >= 1 && n <= 3 ? n : 1
}
export function setzeStufe(n) {
	if (![1, 2, 3].includes(n)) return
	localStorage.setItem(ORT, String(n)); zeigeStufe()
}
export function zeigeStufe() {
	document.body.dataset.stufe = String(stufe())
	document.dispatchEvent(new Event('stufe'))
}
// Für Schule und Helfer: Was sie zeigen, muss auch zu sehen sein.
export function brauchtStufe(n) {
	if (stufe() >= n) return
	setzeStufe(n); sage(`Dafür zeige ich dir mehr Regler. Die Ansicht steht jetzt auf „${STUFEN[n - 1].name}“.`)
}
export function stufenwahl() {
	const text = h('p.hinweis', { 'aria-live': 'polite' })
	const knoepfe = STUFEN.map((s, i) => h('button', { type: 'button', text: s.name, onclick: () => setzeStufe(i + 1) }))
	const e = h('div.stufenwahl', { role: 'group', 'aria-label': 'Wie viel willst du sehen?' }, h('b', { text: 'Wie viel willst du sehen?' }), h('div.stufenknoepfe', {}, knoepfe), text)
	const male = () => { if (e.wargezeigt && !e.isConnected) return document.removeEventListener('stufe', male); e.wargezeigt ||= e.isConnected; knoepfe.forEach((k, i) => k.setAttribute('aria-pressed', String(i + 1 === stufe()))); text.textContent = STUFEN[stufe() - 1].text }
	document.addEventListener('stufe', male); male()
	return e
}
