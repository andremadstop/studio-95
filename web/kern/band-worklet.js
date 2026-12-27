import {Band} from './band.mjs';

class BandProzessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.band = new Band(sampleRate);
        this.port.onmessage = ({data}) => {
            if (data?.setze) this.band.setze(data.setze);
        };
    }

    process(eingaenge, ausgaenge) {
        const ein = eingaenge[0], aus = ausgaenge[0];
        if (!aus?.length) return true;
        for (let k = 0; k < aus.length; k++) {
            const quelle = ein?.[k] ?? ein?.[0];
            if (quelle) aus[k].set(quelle);
            else aus[k].fill(0);
        }
        this.band.verarbeite(aus[0], aus[1]);
        return true;
    }
}

registerProcessor('band', BandProzessor);
