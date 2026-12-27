import test from 'node:test';
import assert from 'node:assert/strict';
import {Band, bit12} from '../web/kern/band.mjs';

const rate = 48000;

function sinus(f, amplitude = 0.5, dauer = 1) {
    return Float32Array.from({length: dauer * rate}, (_, i) =>
        amplitude * Math.sin(2 * Math.PI * f * i / rate));
}

function lauf(x, parameter, rechts = x) {
    const band = new Band(rate);
    band.setze(parameter);
    const l = x.slice(), r = rechts.slice();
    for (let i = 0; i < l.length; i += 128) {
        band.verarbeite(l.subarray(i, i + 128), r.subarray(i, i + 128));
    }
    assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite));
    return {l, r, verzug: band.verzoegerung};
}

function pegel(x, f, von = 0.1) {
    let a = 0, b = 0;
    for (let i = rate * von; i < x.length; i++) {
        const winkel = 2 * Math.PI * f * i / rate;
        a += x[i] * Math.sin(winkel);
        b += x[i] * Math.cos(winkel);
    }
    return 2 * Math.hypot(a, b) / (x.length - von * rate);
}

function effektiv(x) {
    return Math.sqrt(x.reduce((summe, v) => summe + v * v, 0) / x.length);
}

test('Bei Null bleiben beide Kanäle bis auf dieselbe feste Verzögerung exakt erhalten', () => {
    const links = sinus(337), rechts = sinus(989);
    links[0] = 0.75;
    rechts[0] = -0.5;
    const {l, r, verzug} = lauf(links, {saettigung: 0, gleichlauf: 0, rauschen: 0}, rechts);
    assert.equal(l.findIndex(v => v !== 0), 192);
    assert.equal(verzug, 192);
    for (const [aus, ein] of [[l, links], [r, rechts]]) {
        assert.deepEqual(aus.slice(verzug), ein.slice(0, -verzug));
        assert.notEqual(aus[verzug + 1], ein[0]);
    }
    const mono = links.slice();
    new Band(rate).verarbeite(mono, mono);
    assert.deepEqual(mono, l);
});

test('Sättigung komprimiert weich, erzeugt Obertöne und senkt die Höhen', t => {
    const an = {saettigung: 1};
    const leise = lauf(sinus(500, 0.02), an).l;
    const laut = lauf(sinus(500, 0.95), an).l;
    const pur = lauf(sinus(500, 0.95), {}).l;
    const hoch = lauf(sinus(14000, 0.02), an).l;
    const db = 20 * Math.log10(pegel(hoch, 14000) / pegel(leise, 500));
    t.diagnostic('Höhenabfall bei 14 kHz gegenüber 500 Hz ' + db.toFixed(2) + ' dB');
    assert.ok(db < -5);
    assert.ok(pegel(leise, 500) / 0.02 > 2 * pegel(laut, 500) / 0.95);
    assert.ok(pegel(laut, 1500) > 0.1);
    assert.ok(pegel(pur, 1500) < 1e-6);
    assert.ok(pegel(laut, 1000) < 1e-6);
    assert.ok(laut.every(x => Math.abs(x) < 1));
    assert.ok(Math.abs(pegel(lauf(sinus(14000, 0.95), {}).l, 14000) - pegel(pur, 500)) < 1e-5);
});

test('Langsamer und schneller Gleichlauf haben eigene Seitenbänder und bleiben stereo synchron', t => {
    const x = sinus(100, 1, 10.1);
    const {l, r} = lauf(x, {gleichlauf: 1});
    const pur = lauf(x, {}).l;
    assert.deepEqual(l, r);
    for (const f of [0.6, 6.7]) {
        const links = pegel(l, 100 - f), rechts = pegel(l, 100 + f);
        t.diagnostic('Seitenband bei +' + f + ' Hz mit Pegel ' + rechts.toFixed(4));
        assert.ok(Math.min(links, rechts) > (f < 1 ? 0.2 : 0.015));
        assert.ok(pegel(pur, 100 + f) < 1e-6);
    }
    assert.ok(pegel(l, 100) > 0.8);
    assert.ok(pegel(l, 105) < 0.001);
});

test('Rauschen ist regelbar und auf beiden Kanälen unabhängig', t => {
    const stille = new Float32Array(rate);
    const {l, r} = lauf(stille, {rauschen: 1});
    const rms = effektiv(l);
    t.diagnostic('Rauschpegel ' + (20 * Math.log10(rms)).toFixed(2) + ' dBFS');
    assert.ok(rms > 0.003 && rms < 0.006);
    assert.ok(Math.abs(l.reduce((summe, v, i) => summe + v * r[i], 0) / (l.length * rms ** 2)) < 0.03);
    assert.ok(Math.abs(effektiv(lauf(stille, {rauschen: 0.5}).l) / rms - 0.5) < 0.01);
    assert.equal(effektiv(lauf(stille, {gleichlauf: 1, saettigung: 1}).l), 0);
});

test('12 Bit, exakt 26040 Halteintervalle in einer Sekunde und keine Glättung', () => {
    for (const fs of [44100, 48000, 52080]) {
        const x = Float32Array.from({length: fs}, (_, i) => (i % 101) / 55 - 0.9);
        const y = bit12(x, fs);
        assert.equal(y.length, fs);
        assert.equal(y.filter((v, i) => i === 0 || v !== y[i - 1]).length, 26040);
        assert.ok(y.every(v => Number.isInteger(v * 2048)));
        assert.ok(y.some(v => !Number.isInteger(v * 1024)));
        assert.ok(x.some(v => !Number.isInteger(v * 2048)));
        if (fs === 52080) assert.ok(y.every((v, i) => i % 2 === 0 || v === y[i - 1]));
        const anders = bit12(x, fs, {rate: 16000, bits: 8});
        assert.equal(anders.filter((v, i) => !i || v !== anders[i - 1]).length, 16000);
        assert.ok(anders.every(v => Number.isInteger(v * 128)));
    }
    const x = Float32Array.of(-2, -1, 0, 0.5, 1, 2, NaN, Infinity, 1e-40);
    assert.deepEqual(bit12(x, 26040), Float32Array.of(-1, -1, 0, 0.5, 2047 / 2048, 2047 / 2048, 0, 0, 0));
    assert.throws(() => bit12(x, 0), RangeError);
    assert.throws(() => bit12(x, rate, {bits: NaN}), RangeError);
});

test('Worklet übernimmt Teiländerungen weich, dupliziert Mono und leert den Nachlauf', async () => {
    globalThis.sampleRate = rate;
    globalThis.AudioWorkletProcessor = class { port = {}; };
    let Prozessor;
    globalThis.registerProcessor = (name, klasse) => {
        assert.equal(name, 'band');
        Prozessor = klasse;
    };
    await import('../web/kern/band-worklet.js');
    const p = new Prozessor();
    const x = new Float32Array(128).fill(0.25);
    const l = new Float32Array(128), r = l.slice();
    let alt = 0;
    for (let i = 0; i < 30; i++) {
        if (i === 5 || i === 20) p.port.onmessage({data: {setze: {saettigung: i === 5 ? 1 : 0}}});
        if (i === 10) p.port.onmessage({data: {setze: {gleichlauf: 0.5}}});
        assert.equal(p.process([[x]], [[l, r]]), true);
        assert.deepEqual(l, r);
        for (const v of l) {
            if (i > 2) assert.ok(Math.abs(v - alt) < 0.003);
            alt = v;
        }
        if (i === 15) assert.ok(alt > 0.6);
    }
    assert.equal(alt, 0.25);
    for (let i = 0; i < 3; i++) p.process([[]], [[l, r]]);
    assert.ok(l.every(v => v === 0));
    assert.ok(r.every(v => v === 0));
});

test('Fehlerhafte Werte erzeugen weder NaN noch denormale Ausgaben', () => {
    const x = new Float32Array(5000);
    x.set([NaN, Infinity, -Infinity, 1e-41, -1e-41, 0.5]);
    const {l} = lauf(x, {saettigung: 1, gleichlauf: NaN, rauschen: Infinity});
    assert.ok(l.every(v => !v || Math.abs(v) > 1e-38));
    assert.ok(l.some(v => v > 0.1));
    assert.ok(l.subarray(1000).every(v => v === 0));
});
