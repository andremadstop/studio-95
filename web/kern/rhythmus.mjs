// Rhythmus lesen und hören: kleine Aufgaben am Kreis, jede mit eigenem Takt. Sie laufen in einem Übungsprojekt, damit kein eigener Beat verändert wird.
import { neuesProjekt } from './projekt.mjs'
import { KITS } from './trommeln.mjs'
import { TAKT } from './uhr.mjs'

const NAME = 'Rhythmus üben'
export const UEBUNG = 'p-rhythmus' // feste Kennung: Die nächste Aufgabe ersetzt die vorige.
export const PADS = { kick: 0, snare: 2, leise: 3, hihat: 4, openhat: 5, clap: 6, tom: 9, glocke: 10, bass: 15 }

// `beat`: Schritte 0 bis 15 je Klang. `leise` ist dieselbe Snare auf einem eigenen Pad, so lässt sie sich allein hören. `nur`: Der Rest ist am Anfang stumm.
export const RHYTHMUS = [
	{ id: 'rhythmus-zaehlen', titel: 'Ein Kreis, vier Schläge', text: 'Zähl einen Umlauf mit und schalte die Hat auf 1.4 aus.', warum: 'Ein 4/4-Takt hat vier Viertelschläge, hier jeweils in vier Sechzehntel geteilt. Zähl „1 e + a“: Das sind 1.1, 1.2, 1.3, 1.4 im Kreis.', bpm: 90, waehle: 'hihat', beat: { kick: [0, 4, 8, 12], hihat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }, pruefe: (L) => !L.an('hihat', 3) },
	{ id: 'rhythmus-puls', titel: 'Puls und Tempo', text: 'Klopf erst jeden Schlag mit, dann nur jeden zweiten. Stell oben das Tempo danach auf 87.', warum: 'BPM zählt Schläge pro Minute: Bei 174 kommen doppelt so viele wie bei 87. Bei 174 kannst du jeden zweiten Schlag als langsameren Puls fühlen.', bpm: 174, waehle: 'kick', beat: { kick: [0, 4, 8, 12] }, pruefe: (L) => Math.abs(L.bpm - 87) < 0.5 },
	{ id: 'rhythmus-backbeat', titel: 'Snare auf zwei und vier', text: 'Schalt die Snare auf 3.1 dazu. Merkst du, wie es kippt?', warum: 'Backbeat heißt: Die Snare betont zwei und vier. Die Linie quer durch den Kreis zeigt dir diese beiden Schläge.', bpm: 100, waehle: 'snare', beat: { kick: [0, 8], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] }, pruefe: (L) => L.an('snare', 8) },
	{ id: 'rhythmus-house', titel: 'Vier Kicks für den Floor', text: 'Nimm die Kick auf 2.1 weg, hör zu und setz sie zurück.', warum: 'Four on the floor bedeutet eine Kick auf jedem Viertelschlag. Das ist ein häufiges Fundament von House.', bpm: 124, waehle: 'kick', beat: { kick: [0, 4, 8, 12], clap: [4, 12], openhat: [2, 6, 10, 14] }, pruefe: (L, z) => L.wegUndDa(z, L.an('kick', 4)) },
	{ id: 'rhythmus-synkope', titel: 'Ein Schlag dazwischen', text: 'Versetz die Kick von 3.3 nach 3.1 und vergleiche.', warum: 'Eine Synkope betont eine Stelle, an der du den Hauptschlag nicht erwartest. Die Kick auf 3.3 zieht hier zwischen drei und vier.', bpm: 174, waehle: 'kick', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] }, pruefe: (L) => (!L.an('kick', 10) + L.an('kick', 8)) / 2 },
	{ id: 'rhythmus-hats', titel: 'Hats ändern das Tempo-Gefühl', text: 'Füll die Lücken in der Hat auf. Hör auch auf die längere offene Hat am Taktende.', warum: 'Achtel teilen jeden Schlag in zwei, Sechzehntel in vier Teile. Mehr Hats können schneller wirken, obwohl die BPM gleich bleiben.', bpm: 110, waehle: 'hihat', beat: { kick: [0, 8], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], openhat: [14] }, pruefe: (L) => (L.schlaege('hihat').length - 8) / 8 },
	{ id: 'rhythmus-halftime', titel: 'Halbes Gefühl, gleiches Tempo', text: 'Nimm die Snare auf 3.1 weg und setz sie auf 2.1 und 4.1. Lass 140 BPM stehen.', warum: 'Half-time setzt die Snare oft nur auf drei statt auf zwei und vier. Double-time verdoppelt das gefühlte Tempo durch häufigere Akzente, ohne die BPM ändern zu müssen.', bpm: 140, waehle: 'snare', beat: { kick: [0, 7, 11], snare: [8], hihat: [0, 2, 4, 6, 8, 10, 12, 14] }, pruefe: (L) => (!L.an('snare', 8) + L.an('snare', 4) + L.an('snare', 12)) / 3 },
	{ id: 'rhythmus-dynamik', titel: 'Groove im Leisen', text: 'Mach die Snare auf 2.4 erst aus, dann laut, dann leise. Was passt besser?', warum: 'Dynamik ist der Wechsel zwischen laut und leise. Ghost Notes sind leise Zwischenschläge, hier auf derselben Snare-Spur.', bpm: 174, waehle: 'snare', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], snareLeise: [7, 9] }, pruefe: (L, z) => { const v = L.wert('snare', 7); z.stufen ||= new Set(); if (!v) z.stufen.add('aus'); else if (z.stufen.has('aus')) z.stufen.add(v < 80 ? 'leise' : 'laut'); return z.stufen.size / 3 } },
	{ id: 'rhythmus-raum', titel: 'Pausen machen Platz', text: 'Nimm Kuhglocke, Tom und Klatschen ganz weg, mit „M“ oder Schlag für Schlag. Was fehlt dir wirklich?', warum: 'Nicht jede Lücke braucht einen Schlag. Wenn Spuren pausieren, fallen die übrigen stärker auf.', bpm: 95, waehle: 'glocke', beat: { kick: [0, 8], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], clap: [4, 12], glocke: [3, 11], tom: [14, 15] }, pruefe: (L) => ['glocke', 'tom', 'clap'].filter((k) => !L.klingt(k)).length / 3 },
	{ id: 'rhythmus-variation', titel: 'Wiederholen, dann verändern', text: 'Lass den Beat laufen, zähl vier Umläufe und spiel im vierten mit „Tom hoch“ einen kurzen Fill, mindestens drei Schläge.', warum: 'Wiederholung macht ein Muster vertraut; ein Fill ist eine kurze Abwechslung. Der Kreis wiederholt hier einen Takt: Den Wechsel nach vier Takten spielst du selbst.', bpm: 112, waehle: 'tom', beat: { kick: [0, 8], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] }, ereignis: (z, was, L) => { if (['pad', 'klang'].includes(was) && L.laeuft && L.gewaehlt === 'tom') z.tom = (z.tom || 0) + 1 }, pruefe: (L, z) => Math.min(1, (z.tom || 0) / 3) },
	{ id: 'rhythmus-spannung', titel: 'Platz für den Drop', text: 'Lass den Beat laufen. Nimm Kick und Bass weg, mit „M“ oder auf dem Kreis, und lass sie auf einer Eins wieder einsteigen.', warum: 'Ein Drop ist die Rückkehr des vollen Beats nach einem ruhigeren Teil. Erst Spuren wegnehmen, dann zurückholen: Der Unterschied erzeugt Spannung.', bpm: 124, waehle: 'kick', beat: { kick: [0, 4, 8, 12], clap: [4, 12], openhat: [2, 6, 10, 14], bass: [0, 8] }, pruefe: (L, z) => L.wegUndDa(z, L.klingt('kick') || L.klingt('bass'), L.klingt('kick') && L.klingt('bass') && L.laeuft) },
	{ id: 'rhythmus-bass', titel: 'Ein tiefer Ton reicht', text: 'Nimm den Bass auf 3.3 weg, lass die Kick stehen und hör den Unterschied.', warum: 'Ein Grundton ist der Bezugspunkt einer Tonart; hier bleiben wir bei einem tiefen C. Der Bass landet zusammen mit der Kick und verbindet Rhythmus mit Tonhöhe.', bpm: 90, waehle: 'bass', beat: { kick: [0, 7, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 7, 10] }, pruefe: (L) => !L.an('bass', 10) && L.an('kick', 10) },
	{ id: 'rhythmus-dnb-kick', titel: 'Zwei Kicks, ein Sprung', text: 'Setz eine Kick auf 3.1 dazu und hör den Unterschied.', warum: 'Die tiefe Kick sitzt auf 1.1 und 3.3, also auf der Eins und dem „und“ nach der Drei.', bpm: 174, waehle: 'kick', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], leise: [7, 9] }, nur: ['kick'], pruefe: (L) => L.an('kick', 8) },
	{ id: 'rhythmus-dnb-snare', titel: 'Die Snare hält dagegen', text: 'Schalt eine Snare auf 3.1 dazu: Merkst du, wie es kippt?', warum: 'Die laute Snare auf 2.1 und 4.1 gibt dem schnellen Beat einen festen Halt.', bpm: 174, waehle: 'snare', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], leise: [7, 9] }, nur: ['snare'], pruefe: (L) => L.an('snare', 8) },
	{ id: 'rhythmus-dnb-hat', titel: 'Acht Punkte treiben an', text: 'Nimm jede zweite Hat weg, bis vier übrig sind: Der Takt bleibt, das Gefühl wird ruhiger.', warum: 'Die Hi-Hat spielt Achtel: auf jedem Schlag und jedem „und“ dazwischen.', bpm: 174, waehle: 'hihat', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], leise: [7, 9] }, nur: ['hihat'], pruefe: (L) => (L.schlaege('hihat').length === 4 ? 1 : (8 - L.schlaege('hihat').length) / 5) },
	{ id: 'rhythmus-dnb-ghost', titel: 'Leise heißt nicht unwichtig', text: 'Tipp die zwei leisen Schläge weg. Einmal tippen bringt sie laut zurück, noch einmal macht sie leise.', warum: 'Ghost Notes sind leise Zwischenschläge: hier die Snare auf 2.4 und 3.2.', bpm: 174, waehle: 'leise', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], leise: [7, 9] }, nur: ['leise'], pruefe: (L, z) => L.wegUndDa(z, L.wert('leise', 7) + L.wert('leise', 9) > 0, L.leise('leise', 7) && L.leise('leise', 9)) },
	{ id: 'rhythmus-dnb-zusammen', titel: 'Jetzt greift alles ineinander', text: 'Schalt die leise Snare mit „M“ stumm und wieder an. Am Telefon: Tipp sie weg und wieder hin. Hörst du sie jetzt im ganzen Beat?', warum: 'Kick, Snare, Hats und Ghost Notes teilen sich denselben Kreis und ergeben zusammen den Two-Step.', bpm: 174, waehle: 'leise', beat: { kick: [0, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14], leise: [7, 9] }, pruefe: (L, z) => L.wegUndDa(z, L.klingt('leise')) },
]

export function uebungsprojekt(a) {
	const p = neuesProjekt([KITS.find((k) => k.id === 'maschine-tief')], NAME), s = p.sequenzen[0]
	Object.assign(p, { id: UEBUNG, bpm: a.bpm, swing: 50 }); s.takte = 1
	p.pads[PADS.leise].ton = { ...p.pads[PADS.snare].ton }
	for (const [k, schritte] of Object.entries(a.beat)) for (const i of schritte) s.ereignisse.push({ t: i * 24, pad: PADS[k === 'snareLeise' ? 'snare' : k], v: /leise/i.test(k) ? 60 : 105, d: 24 })
	return p
}
// Wer hier mehr baut als die Aufgabe, hat etwas Eigenes gemacht. Das darf die nächste Aufgabe nicht überschreiben.
export const istEigenes = (p) => p.name !== NAME || p.lied.length > 0 || p.sequenzen[0].takte !== 1 || p.sequenzen.some((s, i) => s.bass.length > 0 || (i > 0 && s.ereignisse.length > 0)) || [...p.pads, ...p.band].some((x) => x.ton?.art === 'sample')
export const stummeSpuren = (a) => (a.nur ? Object.keys(a.beat).filter((k) => !a.nur.includes(k)).map((k) => PADS[k]) : [])

// Was eine Aufgabe wissen darf: der Takt, wie er gerade dasteht.
export function lage(S) {
	const e = S.projekt.sequenzen[0].ereignisse.filter((x) => x.t < TAKT), wert = (k, i) => Math.max(0, ...e.filter((x) => x.pad === PADS[k] && Math.abs(x.t - i * 24) < 8).map((x) => x.v))
	const L = {
		wert, bpm: S.projekt.bpm, laeuft: S.klotz.laeuft, gewaehlt: Object.keys(PADS).find((k) => PADS[k] === S.ansichten.klotz.pad),
		an: (k, i) => wert(k, i) > 0, leise: (k, i) => wert(k, i) > 0 && wert(k, i) < 80, schlaege: (k) => Array.from({ length: 16 }, (_, i) => i).filter((i) => wert(k, i) > 0),
		klingt: (k) => !S.klotz.stumm.has(PADS[k]) && L.schlaege(k).length > 0,
		// Erst weg, dann wieder da: Nur wer beides gehört hat, kennt den Unterschied.
		wegUndDa: (z, da, ganz = da) => { if (!da) z.weg = true; return z.weg ? (ganz ? 1 : 0.5) : 0 },
	}
	return L
}
