// Echte Geräte: USB-Pads spielen sofort, DJ-Controller lernt man Regler für Regler an.
import { TEILE, dialog, h, lernen, sage, taster } from './teile.mjs'

const ORT = 'studio95.midi'

export class Midi {
	constructor(S) {
		this.S = S
		try { this.karte = JSON.parse(localStorage.getItem(ORT)) || {} } catch { this.karte = {} }
		if (typeof this.karte !== 'object' || Array.isArray(this.karte)) this.karte = {}
		lernen.beiWahl = (id) => { document.querySelectorAll('.lernt').forEach((e) => e.classList.remove('lernt')); document.querySelector(`[data-teil="${CSS.escape(id)}"]`)?.classList.add('lernt'); sage(`${TEILE.get(id).name}: Bewege jetzt den Regler oder drück die Taste an deinem Gerät.`) }
	}

	async verbinde() {
		if (this.zugang) return true
		if (!navigator.requestMIDIAccess) { sage('Dieser Browser kann kein MIDI. Chrome, Edge und Firefox können es.', 'fehler'); return false }
		try { this.zugang = await navigator.requestMIDIAccess() } catch { sage('MIDI ist nicht erlaubt. Du kannst es im Browser neben der Adresse freigeben.', 'fehler'); return false }
		const an = () => { for (const e of this.zugang.inputs.values()) e.onmidimessage = (x) => this.nachricht(x.data) }
		an(); this.zugang.onstatechange = an
		return true
	}

	nachricht([status, a, b = 0]) {
		const art = status & 0xf0, k = `${status & 0x0f}/${art === 0xb0 ? 'cc' : 'n'}${a}`
		if (![0x80, 0x90, 0xb0].includes(art)) return
		const an = art === 0xb0 ? b > 63 : art === 0x90 && b > 0
		if (lernen.an && lernen.gewaehlt) {
			if (art === 0x80 || (art === 0x90 && !b)) return
			this.karte[k] = lernen.gewaehlt; lernen.gewaehlt = null
			localStorage.setItem(ORT, JSON.stringify(this.karte))
			document.querySelectorAll('.lernt').forEach((e) => e.classList.remove('lernt'))
			return sage(`${TEILE.get(this.karte[k]).name} ist angelernt. Weiter mit dem nächsten Regler, oder „Fertig“.`)
		}
		const t = Object.hasOwn(this.karte, k) ? TEILE.get(this.karte[k]) : null
		if (t && /^(rille|mix|crossfader)/.test(this.karte[k])) this.S.abend.griff()
		if (t) { if (t.setze01) { if (art === 0xb0) t.setze01(b / 127) } else t.druecke(an); return }
		if (art === 0xb0) return
		// Nicht angelernt: Noten 36 bis 51 sind bei fast allen Pad-Geräten die 16 Pads.
		const { klotz, bass } = this.S.ansichten
		if (this.S.ansicht === 'bass' && bass.note) return bass.note(a, an ? b : 0)
		if (a >= 36 && a < 52) { if (an) klotz.schlag(a - 36, b, 'm' + a); else klotz.los('m' + a) }
	}

	async dialog() {
		if (!(await this.verbinde())) return
		const namen = [...this.zugang.inputs.values()].map((x) => x.name || 'MIDI-Gerät')
		const d = dialog('MIDI-Geräte', h('div', {},
			h('p', { text: namen.length ? `Angeschlossen: ${namen.join(', ')}.` : 'Gerade ist kein Gerät angeschlossen. Steck eins per USB an.' }),
			h('p', { text: 'Pads spielen sofort. Regler lernst du an: erst hier im Studio antippen, dann am Gerät bewegen.' })), [
			taster({ name: 'Zuordnung löschen', tu: () => { this.karte = {}; localStorage.removeItem(ORT); sage('Alle Zuordnungen sind gelöscht.') } }),
			taster({ name: 'Anlernen', art: 'haupt', tu: () => { d.close(); this.anlernen() } })])
	}

	anlernen() {
		lernen.an = true; document.body.classList.add('anlernen')
		const fertig = h('button.taster.haupt.fertig', { type: 'button', text: 'Anlernen fertig', onclick: () => { lernen.an = false; lernen.gewaehlt = null; document.body.classList.remove('anlernen'); document.querySelectorAll('.lernt').forEach((e) => e.classList.remove('lernt')); fertig.remove() } })
		document.body.append(fertig); sage('Tippe einen Regler im Studio an.')
	}
}
