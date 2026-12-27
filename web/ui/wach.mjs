// Hält den Bildschirm an, solange `soll(true)` gilt und das Fenster zu sehen ist. Das Gerät darf ablehnen.
export function wachhalter(signal) {
	let an = false, wach = null
	const pruefe = async () => {
		if (!an || document.hidden || signal.aborted) { wach?.release?.().catch(() => {}); wach = null; return }
		if (wach || !navigator.wakeLock) return
		const mein = wach = {} // merkt, ob sich während der Anfrage etwas geändert hat
		try {
			const w = await navigator.wakeLock.request('screen')
			if (wach !== mein) return w.release().catch(() => {})
			wach = w; w.addEventListener('release', () => { if (wach === w) wach = null })
		} catch { if (wach === mein) wach = null }
	}
	document.addEventListener('visibilitychange', pruefe, { signal })
	signal.addEventListener('abort', pruefe)
	return (x) => { if (an !== x) { an = x; pruefe() } }
}
