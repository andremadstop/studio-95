// Kleinster Ersatz für das DOM: genug, um Ansichten ohne Browser zu bauen und zu drücken. Kein innerHTML, das würde auffallen.
class Knoten extends EventTarget {
	constructor(tag) { super(); this.tag = tag; this.kinder = []; this.attribute = {}; this.dataset = {}; this.style = {}; this.className = ''; this.scrollTop = 0; this.eltern = null; this.hidden = false; this.classList = { add() {}, remove() {}, toggle() {} } }
	setAttribute(k, w) { this.attribute[k] = String(w) }
	getAttribute(k) { return this.attribute[k] ?? null }
	append(...x) { for (const k of x) { if (k instanceof Knoten) k.eltern = this; this.kinder.push(k) } }
	replaceChildren(...x) { this.kinder = []; this.append(...x) }
	remove() { if (this.eltern) this.eltern.kinder = this.eltern.kinder.filter((k) => k !== this) }
	get textContent() { return this.kinder.map((k) => k instanceof Knoten ? k.textContent : String(k)).join('') }
	set textContent(t) { this.kinder = [String(t)] }
	set innerHTML(_) { throw new Error('innerHTML ist hier verboten') }
	get alle() { return this.kinder.flatMap((k) => k instanceof Knoten ? [k, ...k.alle] : []) }
	contains(x) { return x === this || this.alle.includes(x) }
	querySelectorAll(tag) { return this.alle.filter((k) => k.tag === tag) }
	focus() { document.activeElement = this }
	showModal() { this.offen = true }
	close() { this.offen = false; this.dispatchEvent(new Event('close')) }
	click() { this.dispatchEvent(new Event('click')) }
}
for (const k of ['type', 'href', 'target', 'rel', 'value', 'title', 'tabIndex', 'maxLength', 'placeholder', 'autocomplete']) Knoten.prototype[k] = ''

export function domAttrappe() {
	const body = new Knoten('body'), meldung = new Knoten('p')
	globalThis.document = { body, activeElement: null, createElement: (t) => new Knoten(t), createElementNS: (_, t) => new Knoten(t), querySelector: (s) => s === '#meldung' ? meldung : null }
	return { body, meldung }
}
