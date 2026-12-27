// Plattenkiste: die eigene Musik suchen, hinzufügen und auflegen.
import { dialog, h, sage, taster, zeit } from './teile.mjs'
import * as quelle from '../quelle.mjs'
import { huelle } from './zeichen.mjs'

export class Plattenkiste {
	constructor(S) {
		this.S = S; this.lauf = 0
		this.feld = h('input', { type: 'search', placeholder: 'Titel oder Künstler', 'aria-label': 'Musik suchen', autocomplete: 'off', maxLength: 80, oninput: () => { clearTimeout(this.uhr); this.uhr = setTimeout(() => this.suche(), 200) } })
		this.liste = h('div.titelliste', { 'aria-label': 'Titel', role: 'region', tabIndex: 0 })
		this.kopf = h('h2', { text: 'Plattenkiste' })
		this.wahl = h('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true, onchange: () => { const f = [...this.wahl.files]; this.wahl.value = ''; this.nimm(f) } })
		this.e = h('section.kiste', { 'aria-label': 'Plattenkiste' },
			h('header', {}, this.kopf, this.feld, taster({ name: 'In zufälliger Reihenfolge zeigen', schild: 'Mischen', zeichen: 'wuerfel', art: 'klein', tu: () => this.mische() }), taster({ name: 'Musik hinzufügen', schild: 'Hinzufügen', zeichen: 'datei', art: 'klein', tu: () => this.wahl.click() }), this.wahl),
			this.liste)
		// Am ganzen Fenster: Fällt eine Datei daneben, öffnet der Browser sie sonst und das Studio ist weg.
		addEventListener('dragover', (x) => x.preventDefault())
		addEventListener('drop', (x) => { x.preventDefault(); this.nimm([...x.dataTransfer.files]) })
	}

	beginne() { return this.zeige() }
	async zeige(seite = 0) {
		const nr = ++this.lauf
		try { const d = await quelle.titel({ seite }); if (nr !== this.lauf) return; this.kopf.textContent = 'Plattenkiste'; this.zeilen(d.titel, d.mehr ? () => this.zeige(seite + 1) : null, seite > 0, true) } catch { if (nr === this.lauf) this.fehler(() => this.zeige(seite)) }
	}
	async mische() {
		clearTimeout(this.uhr); const nr = ++this.lauf; this.feld.value = ''
		try { const d = await quelle.zufall(); if (nr !== this.lauf) return; this.kopf.textContent = 'Gemischt'; this.zeilen(d.titel, null, false, true) } catch { if (nr === this.lauf) this.fehler(() => this.mische()) }
	}
	async suche() {
		const wort = this.feld.value.trim(); if (!wort) return this.zeige()
		const nr = ++this.lauf
		try { const d = await quelle.suche(wort); if (nr !== this.lauf) return; this.kopf.textContent = `„${wort}“`; this.zeilen(d.titel.slice(0, 200)) } catch { if (nr === this.lauf) this.fehler(() => this.suche()) }
	}
	fehler(nochmal) { this.liste.replaceChildren(h('div.leer', {}, h('p', { text: 'Deine Musik lässt sich gerade nicht lesen. Im privaten Fenster erlauben manche Browser das nicht.' }), taster({ name: 'Noch einmal versuchen', art: 'klein', tu: nochmal }))) }

	async nimm(dateien) {
		if (!dateien.length) return
		const { neu, fehlt } = await quelle.hinzufuegen(dateien, (n, von) => { if (von > 1) sage(`Titel ${n} von ${von} …`) }).catch(() => ({ neu: [], fehlt: [['Deine Musik', 'lässt sich hier nicht speichern']] }))
		if (neu.length) { this.feld.value = ''; await this.zeige() }
		if (fehlt.length) sage(`${neu.length ? `${neu.length} dabei. ` : ''}„${fehlt[0][0]}“: ${fehlt[0][1]}.${fehlt.length > 1 ? ` Dazu ${fehlt.length - 1} weitere.` : ''}`, 'fehler')
		else sage(neu.length === 1 ? `„${neu[0].titel}“ liegt in der Plattenkiste.` : `${neu.length} Titel liegen in der Plattenkiste.`)
	}

	platten(t) { return ['a', 'b'].map((n) => taster({ name: `${t.titel} auf Rille ${n.toUpperCase()} legen`, schild: n.toUpperCase(), art: 'lade lade-' + n, tu: () => this.S.auflegen(n, t) })) }
	mehr(t) {
		const knopf = (name, tu, art = '') => h('button.taster' + art, { type: 'button', text: name, onclick: async () => { d.close(); try { await tu() } catch (e) { sage(e.message, 'fehler') } } })
		const d = dialog(t.titel, h('p', { text: 'Aufs Pad gelegt, lässt sich ein kurzer Klang wie eine Trommel spielen.' }), [
			knopf('Aus der Plattenkiste nehmen', async () => { await quelle.entfernen(t.id); this.S.abend?.vergiss(t.id); sage(`„${t.titel}“ ist nicht mehr im Studio. Deine Datei auf dem Gerät bleibt.`); await (this.feld.value.trim() ? this.suche() : this.zeige()) }),
			knopf('Aufs Pad', async () => this.S.dateiAufsPad(new File([await quelle.ton(t.id)], `${t.titel}.audio`)), '.haupt')])
	}
	zeilen(titel, mehr, dazu, ganz) {
		if (dazu) this.liste.querySelector('.mehr')?.remove()
		else { this.liste.replaceChildren(); this.liste.scrollTop = 0 }
		this.liste.append(...titel.map((t) => h('div.titelzeile', {}, huelle(t.titel), h('div.lauf', {}, h('strong', { text: t.titel }), h('span', { text: t.kuenstler })), h('span.dauer', { text: zeit(t.dauer) }),
			taster({ name: `Mehr zu ${t.titel}`, zeichen: 'mehr', art: 'lade mehr-dazu', tu: () => this.mehr(t) }),
			taster({ name: `${t.titel} vormerken`, zeichen: 'plus', art: 'lade plus', hilfe: 'In die Schlange, oder in die Kiste, wenn sie offen ist', tu: () => this.S.abendAnsicht.plus(t) }), this.platten(t))))
		if (mehr) this.liste.append(taster({ name: 'Mehr zeigen', art: 'klein mehr', tu: mehr }))
		if (!titel.length && !dazu) this.liste.append(h('div.leer', {}, h('p', { text: ganz ? 'Hier ist noch keine Musik. Zieh Dateien hierher oder wähl sie aus. Sie bleiben in diesem Browser.' : 'Nichts gefunden. Versuch es mit weniger Wörtern.' }), ganz && !this.fern ? taster({ name: 'Musik hinzufügen', art: 'haupt', tu: () => this.wahl.click() }) : null))
	}
}
