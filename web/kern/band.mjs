function sauber(x) {
    return Number.isFinite(x) && Math.abs(x) > 1e-30 ? x : 0;
}

function regler(x, alt) {
    return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : alt;
}

// Abtasten zum Takt des Samplers, dann jeden Wert bis zum nächsten halten.
export function bit12(daten, rateEin, {rate = 26040, bits = 12} = {}) {
    if (!(rateEin > 0 && rate > 0 && Number.isFinite(rateEin + rate)) ||
        !Number.isInteger(bits) || bits < 2 || bits > 24) {
        throw new RangeError('Ungültige Abtastrate oder Bittiefe');
    }
    const aus = new Float32Array(daten.length);
    const stufen = 2 ** (bits - 1);
    let naechster = 0, wert = 0;
    for (let i = 0; i < aus.length; i++) {
        if (i >= naechster) {
            const takt = Math.floor(i * rate / rateEin);
            const index = Math.round(takt * rateEin / rate);
            wert = Math.max(-stufen, Math.min(stufen - 1,
                Math.round(sauber(daten[index]) * stufen))) / stufen;
            naechster = Math.ceil((takt + 1) * rateEin / rate);
        }
        aus[i] = wert;
    }
    return aus;
}

function annaehern(ist, soll, schritt) {
    return ist + Math.max(-schritt, Math.min(schritt, soll - ist));
}

function lesen(ring, pos, anteil) {
    const a = ring[pos];
    return a + anteil * (ring[pos === 0 ? ring.length - 1 : pos - 1] - a);
}

export class Band {
    constructor(rate) {
        if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw new RangeError('Ungültige Abtastrate');
        this.rate = rate;
        this.verzoegerung = Math.round(rate * 0.004);
        this.links = new Float32Array(2 * this.verzoegerung + 2);
        this.rechts = new Float32Array(this.links.length);
        this.kopf = 0;
        this.phase = 0;
        this.schritt = 1 / (0.008 * rate);
        this.tiefpass = 1 - Math.exp(-2 * Math.PI * 5500 / rate);
        this.tiefL = this.tiefR = 0;
        this.saettigung = this.gleichlauf = this.rauschen = 0;
        this.s = this.g = this.r = 0;
        this.saat = 0x791bca12;
    }

    setze({saettigung, gleichlauf, rauschen} = {}) {
        this.saettigung = regler(saettigung, this.saettigung);
        this.gleichlauf = regler(gleichlauf, this.gleichlauf);
        this.rauschen = regler(rauschen, this.rauschen);
    }

    rausche() {
        this.saat = (Math.imul(this.saat, 1664525) + 1013904223) >>> 0;
        return (this.saat / 2147483648 - 1) * 0.008 * this.r;
    }

    verarbeite(links, rechts = links) {
        for (let i = 0; i < links.length; i++) {
            this.s = annaehern(this.s, this.saettigung, this.schritt);
            this.g = annaehern(this.g, this.gleichlauf, this.schritt);
            this.r = annaehern(this.r, this.rauschen, this.schritt);
            this.links[this.kopf] = sauber(links[i]);
            this.rechts[this.kopf] = sauber(rechts[i]);

            // Beide Kanäle laufen über dieselbe Welle. Eine Runde dauert 10 s.
            const winkel = 2 * Math.PI * this.phase / (10 * this.rate);
            const zeit = this.verzoegerung + this.g * this.rate *
                (0.0011 * Math.sin(6 * winkel) + 0.00009 * Math.sin(67 * winkel));
            if (++this.phase >= 10 * this.rate) this.phase = 0;
            const ganz = Math.floor(zeit);
            let pos = this.kopf - ganz;
            if (pos < 0) pos += this.links.length;
            let l = lesen(this.links, pos, zeit - ganz);
            let r = lesen(this.rechts, pos, zeit - ganz);
            if (++this.kopf === this.links.length) this.kopf = 0;

            if (this.s > 0) {
                const antrieb = 1 + 2 * this.s;
                l += this.s * (Math.tanh(antrieb * l) - l);
                r += this.s * (Math.tanh(antrieb * r) - r);
            }
            this.tiefL = sauber(this.tiefL + this.tiefpass * (l - this.tiefL));
            this.tiefR = sauber(this.tiefR + this.tiefpass * (r - this.tiefR));
            l += this.s * (this.tiefL - l);
            r += this.s * (this.tiefR - r);
            links[i] = sauber(l + (this.r ? this.rausche() : 0));
            if (links !== rechts) rechts[i] = sauber(r + (this.r ? this.rausche() : 0));
        }
    }
}
