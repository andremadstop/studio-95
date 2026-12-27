import {Stimmkorrektur} from './stimme.mjs';

class StimmProzessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.stimme = new Stimmkorrektur(sampleRate);
        this.meldung = {anzeige: this.stimme.anzeige};
        this.zeit = 0;
        this.port.onmessage = ({data}) => {
            if (data?.setze) this.stimme.setze(data.setze);
            if (data?.ende) this.tot = true;
        };
    }

    process(eingaenge, ausgaenge) {
        if (this.tot) return false;
        const aus = ausgaenge[0];
        if (!aus?.length) return true;
        const ein = eingaenge[0]?.[0];
        if (!ein) aus[0].fill(0);
        this.stimme.verarbeite(ein ?? aus[0], aus[0]);
        for (let k = 1; k < aus.length; k++) aus[k].set(aus[0]);
        this.zeit += aus[0].length;
        if (this.zeit >= sampleRate / 20) {
            this.zeit -= sampleRate / 20;
            this.port.postMessage(this.meldung);
        }
        return true;
    }
}

registerProcessor('stimme', StimmProzessor);
