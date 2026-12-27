import test from 'node:test';
import assert from 'node:assert/strict';
import {Stimmkorrektur} from '../web/kern/stimme.mjs';

const rate = 48000;
const hz = note => 440 * 2 ** ((note - 69) / 12);
const midi = f => 69 + 12 * Math.log2(f / 440);

// Impulse mit gebrochener Startzeit, dann drei Resonatoren in Reihe.
function vokal(frequenz, dauer = 1, fs = rate, resonanzen = true) {
    const x = new Float32Array(Math.round(fs * dauer));
    let phase = 0;
    for (let i = 0; i < x.length; i++) {
        const f = typeof frequenz === 'function' ? frequenz(i / fs) : frequenz;
        phase += f / fs;
        if (phase >= 1) {
            phase--;
            x[i] = phase * fs / f;
            if (i + 1 < x.length) x[i + 1] = 1 - x[i];
        }
    }
    if (resonanzen) {
        for (const [f, breite] of [[680, 90], [1250, 120], [2450, 180]]) {
            const r = Math.exp(-Math.PI * breite / fs);
            const k = 2 * r * Math.cos(2 * Math.PI * f / fs);
            let a = 0, b = 0;
            for (let i = 0; i < x.length; i++) {
                const y = 0.035 * x[i] + k * a - r * r * b;
                b = a;
                a = y;
                x[i] = y;
            }
        }
    }
    return x;
}

function lauf(x, parameter = {}, fs = rate) {
    const kern = new Stimmkorrektur(fs);
    kern.setze({staerke: 1, mix: 1, tempo_ms: 0, ...parameter});
    const y = new Float32Array(x.length);
    const werte = [];
    for (let i = 0; i < x.length; i += 128) {
        kern.verarbeite(x.subarray(i, i + 128), y.subarray(i, i + 128));
        if (i >= fs * 0.09) werte.push({...kern.anzeige, t: (i - kern.verzoegerung) / fs});
    }
    assert.ok(y.every(Number.isFinite));
    return {y, werte, verzug: kern.verzoegerung};
}

// Unabhängige Messung über die Phase der Grundschwingung in zwei Hann-Fenstern.
function spektrum(x, fs, von, dauer, f) {
    const n = Math.round(dauer * fs), start = Math.round(von * fs);
    let re = 0, im = 0;
    for (let i = start; i < start + n; i++) {
        const w = (1 - Math.cos(2 * Math.PI * (i - start) / n)) * x[i];
        const phase = 2 * Math.PI * i * f / fs;
        re += w * Math.cos(phase);
        im -= w * Math.sin(phase);
    }
    return {re, im, pegel: 2 * Math.hypot(re, im) / n};
}

function cent(x, von, ziel, fs = rate) {
    const dt = Math.round(Math.min(0.035, 5 / ziel) * fs) / fs;
    const l = spektrum(x, fs, von, 0.09, ziel);
    const r = spektrum(x, fs, von + dt, 0.09, ziel);
    assert.ok(Math.min(l.pegel, r.pegel) > 0.001, 'Grundton fehlt');
    const phase = Math.atan2(l.re * r.im - l.im * r.re, l.re * r.re + l.im * r.im);
    return 1200 * Math.log2(1 + phase / (dt * 2 * Math.PI * ziel));
}

test('70 bis 1000 Hz, keine Oktavfehler und höchstens 8 Cent am Ausgang', t => {
    let fehler = 0;
    for (const fs of [44100, 48000]) {
        for (const f of [70, 97, 142, 224, 445, 759, 950, 1000]) {
            const note = Math.round(midi(f)), ziel = hz(note);
            const x = vokal(f, 0.46, fs);
            const {y, werte} = lauf(x, {}, fs);
            assert.ok(werte.every(w => Math.abs(w.ist - midi(f)) < 0.08 && w.soll === note && w.sicher > 0.9));
            assert.ok(Math.abs(cent(x, 0.14, ziel, fs)) > 8, 'Gegenprobe muss verstimmt sein');
            for (const von of [0.12, 0.28]) {
                fehler = Math.max(fehler, Math.abs(cent(y, von, ziel, fs)));
            }
        }
    }
    t.diagnostic('Größte Abweichung bei festen Tönen ' + fehler.toFixed(2) + ' Cent');
    assert.ok(fehler <= 8);
});

test('Vibrato und Glissando über drei Zielnoten', t => {
    for (const vibrato of [true, false]) {
        const x = vokal(t => 220 * 2 ** ((vibrato ? 25 + 18 * Math.sin(10 * Math.PI * t) : 300 * t - 40) / 1200));
        const {y, verzug, werte} = lauf(x);
        const fehler = [];
        for (let i = 0; i < 3; i++) {
            const ziel = hz(vibrato ? 57 : 57 + i);
            const von = 0.14 + i / 3;
            fehler.push(Math.abs(cent(y, von + verzug / rate, ziel)));
            assert.ok(Math.abs(cent(x, von, ziel)) > 8);
        }
        assert.ok(werte.every(w => w.sicher > 0.8 && w.soll >= 57 && w.soll <= (vibrato ? 57 : 60)));
        t.diagnostic((vibrato ? 'Vibrato ' : 'Glissando ') + Math.max(...fehler).toFixed(2) + ' Cent');
        assert.ok(Math.max(...fehler) <= 8);
    }
});

test('Auch tiefes, breites Vibrato bleibt auf dem Zielton der Pentatonik', () => {
    const ziel = hz(39);
    const x = vokal(t => ziel * 2 ** (90 * Math.sin(10 * Math.PI * t) / 1200));
    const {y, werte} = lauf(x, {leiter: 'pentatonik', grundton: 3});
    assert.ok(werte.every(w => w.soll === 39 && w.sicher > 0.74));
    for (let i = 1; i <= 8; i++) {
        assert.ok(Math.abs(cent(x, i / 10, ziel)) > 60);
        assert.ok(Math.abs(cent(y, i / 10, ziel)) <= 8);
    }
});

test('Ein lauter zweiter Teilton verdrängt den Grundton nicht', () => {
    for (const anteil of [0.15, 0]) {
        const x = Float32Array.from({length: rate / 2}, (_, i) => {
            const grundton = anteil && i > rate / 10 ? 0.052 + 0.009 * Math.sin(i / 300) : anteil;
            return 0.7 * Math.sin(2 * Math.PI * 448 * i / rate) + grundton * Math.sin(2 * Math.PI * 224 * i / rate);
        });
        const {werte, y} = lauf(x);
        const f = anteil ? 224 : 448;
        assert.ok(werte.every(w => Math.abs(w.ist - midi(f)) < 0.08));
        assert.ok(Math.abs(cent(y, 0.15, anteil ? 220 : 440)) < 8);
    }
});

test('Gleitende Impulsfolge durch den gesamten Stimmumfang', () => {
    const f = t => 70 * (1000 / 70) ** (t / 3);
    const {werte} = lauf(vokal(f, 3));
    for (const w of werte) {
        const erwartet = midi(f(w.t));
        assert.ok(Math.abs(w.ist - erwartet) < 0.25);
        assert.ok(Math.abs(w.ist - (erwartet + 12)) > 11);
    }
});

test('Die Spektralhülle behält die drei Formanten', t => {
    const f = 103.2, ziel = hz(43);
    const x = vokal(f, 0.5);
    const {y} = lauf(x, {leiter: 'dur'});
    assert.ok(Math.abs(cent(y, 0.14, ziel)) <= 8);
    function huelle(signal, grundton) {
        // Energie benachbarter Harmonischer in festen Frequenzbändern.
        return [[550, 850], [1100, 1400], [2250, 2650]].map(([a, b]) => {
            let energie = 0;
            for (let i = Math.ceil(a / grundton); i * grundton <= b; i++) {
                energie += spektrum(signal, rate, 0.15, 0.2, i * grundton).pegel ** 2;
            }
            return 10 * Math.log10(energie);
        });
    }
    const referenz = huelle(x, f);
    const abstand = signal => huelle(signal, ziel).map((db, i) => Math.abs(db - referenz[i]));
    const diff = abstand(y);
    t.diagnostic('Pegeländerungen an den Formanten in dB ' + diff.map(d => d.toFixed(2)).join(', '));
    assert.ok(Math.max(...diff) < 3);
    assert.ok(Math.max(...abstand(vokal(ziel, 0.5, rate, false))) > 10);
});

test('Stärke, Mischung, Verzögerung, S-Laut und Stille', t => {
    const x = vokal(224, 0.8);
    let saat = 47, alt = 0;
    for (let i = 12000; i < 24000; i++) {
        saat = (Math.imul(saat, 1664525) + 1013904223) >>> 0;
        const wert = (saat / 2 ** 32 - 0.5) * 0.1;
        x[i] = wert - alt;
        alt = wert;
    }
    x.fill(0, 32000);
    const {y, verzug} = lauf(x);
    const original = new Float32Array(x.length);
    original.set(x.subarray(0, x.length - verzug), verzug);
    assert.deepEqual(lauf(x, {staerke: 0}).y, original);
    assert.deepEqual(lauf(x, {mix: 0}).y, original);
    assert.ok(verzug > 0 && verzug <= 0.035 * rate);
    t.diagnostic('Verzögerung ' + verzug + ' Samples bei 48 kHz');
    assert.deepEqual(y.slice(12000 + verzug, 24000 + verzug), x.slice(12000, 24000));
    assert.ok(y.subarray(32000 + verzug).every(v => v === 0));
    assert.ok(lauf(new Float32Array(5000)).y.every(v => v === 0));
    assert.ok(y.subarray(5000, 10000).some((v, i) => Math.abs(v - original[5000 + i]) > 0.01));
    const halb = lauf(x, {mix: 0.5}).y;
    for (let i = 3000; i < 11000; i++) {
        assert.ok(Math.abs(halb[i] - (original[i] + y[i]) / 2) < 1e-6);
    }
});

test('Grundton, Leiter, Hysterese, halbe Stärke und langsame Korrektur', () => {
    const x = vokal(hz(63.3));
    for (const [leiter, grundton, soll] of [
        ['dur', 0, 64], ['moll', 0, 63], ['pentatonik', 1, 63], ['chromatisch', 0, 63],
    ]) {
        const {y, werte} = lauf(x, {leiter, grundton});
        assert.ok(werte.every(w => w.soll === soll));
        assert.ok(Math.abs(cent(y, 0.2, hz(soll))) < 8);
    }
    const grenze = lauf(vokal(t => hz(t < 0.2 ? 60.3 : t < 0.6 ? 60.53 : 60.6)));
    assert.ok(grenze.werte.every(w => w.t < 0.58 ? w.soll === 60 : w.t < 0.63 || w.soll === 61));
    const halb = lauf(x, {staerke: 0.5}).y;
    assert.ok(Math.abs(cent(halb, 0.2, hz(63)) - 15) < 3);
    const weich = lauf(x, {tempo_ms: 200}).y;
    assert.ok(cent(weich, 0.08, hz(63)) > 10);
    assert.ok(Math.abs(cent(weich, 0.8, hz(63))) < 3);
});

test('Worklet meldet MIDI-Werte mit 20 Hz, schaltet weich und verträgt leere Eingänge', async () => {
    const meldungen = [];
    globalThis.sampleRate = rate;
    globalThis.AudioWorkletProcessor = class {
        port = {postMessage: m => meldungen.push(structuredClone(m))};
    };
    let Prozessor;
    globalThis.registerProcessor = (name, klasse) => {
        assert.equal(name, 'stimme');
        Prozessor = klasse;
    };
    await import('../web/kern/stimme-worklet.js');
    const p = new Prozessor();
    const x = Float32Array.from({length: rate}, (_, i) => 0.7 * Math.sin(2 * Math.PI * 224 * i / rate));
    const y = new Float32Array(rate);
    for (let i = 0; i < rate; i += 128) {
        if (i === 24064) p.port.onmessage({data: {setze: {staerke: 0}}});
        const l = y.subarray(i, i + 128), r = new Float32Array(128);
        assert.equal(p.process([[x.subarray(i, i + 128)]], [[l, r]]), true);
        assert.deepEqual(l, r);
    }
    assert.equal(meldungen.length, 20);
    assert.ok(meldungen.every(m => Math.abs(m.anzeige.ist - midi(224)) < 0.02 && m.anzeige.soll === 57));
    assert.ok(Math.abs(cent(y, 0.17, 220)) < 8);
    assert.ok(cent(y, 0.68, 220) > 25);
    assert.ok(y.every((v, i) => !i || Math.abs(v - y[i - 1]) < 0.04));
    const leer = new Float32Array(4096);
    p.process([[]], [[leer]]);
    assert.ok(leer.subarray(2000).every(v => v === 0));
});

test('Ungültige Samples und winzige Werte gelangen nicht zum Ausgang', () => {
    const x = new Float32Array(10000);
    x.set([NaN, Infinity, -Infinity, 1e-41, -1e-41, 0.25]);
    const {y, verzug} = lauf(x);
    assert.equal(y[verzug + 5], 0.25);
    assert.equal(y.filter(v => v !== 0).length, 1);
});

test('60 Sekunden Stimme in 128er-Blöcken brauchen höchstens 6 Sekunden', t => {
    const kern = new Stimmkorrektur(rate);
    const x = vokal(224);
    const bloecke = Array.from({length: rate / 128}, (_, i) => x.subarray(i * 128, i * 128 + 128));
    const aus = new Float32Array(128);
    const start = performance.now();
    for (let s = 0; s < 60; s++) {
        for (const block of bloecke) kern.verarbeite(block, aus);
    }
    const ms = performance.now() - start;
    t.diagnostic('60 s bei 48 kHz in ' + ms.toFixed(0) + ' ms');
    assert.ok(ms <= 6000);
    assert.ok(aus.some(v => Math.abs(v) > 0.01));
    assert.equal(kern.anzeige.soll, 57);
});
