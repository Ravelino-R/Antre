export interface Bunyi {
  readonly nyala: boolean
  alih(): void
  panggil(): void
}

/**
 * Bunyi panggilan untuk TV. Browser baru mengizinkannya setelah ada ketukan, dan
 * bisa menghentikannya lagi, jadi `nyala` mengikuti keadaan audio yang sebenarnya.
 */
export function buatBunyi(kabar: (nyala: boolean) => void = () => {}): Bunyi {
  let suara: AudioContext | undefined
  let diminta = false
  let nyala = false

  function periksa() {
    const kini = diminta && suara?.state === 'running'
    if (kini === nyala) return
    nyala = kini
    kabar(nyala)
  }

  return {
    get nyala() {
      return nyala
    },
    alih() {
      diminta = !nyala
      if (diminta) {
        try {
          suara ??= new AudioContext()
          suara.onstatechange = periksa
          suara.resume().then(periksa, periksa)
        } catch {
          // Tidak ada audio di browser ini: tetap mati.
        }
      }
      periksa()
    },
    panggil() {
      if (!nyala || !suara) return
      for (const [i, frekuensi] of [660, 880].entries()) {
        const nada = suara.createOscillator()
        const keras = suara.createGain()
        const mulai = suara.currentTime + i * 0.18
        nada.frequency.value = frekuensi
        keras.gain.setValueAtTime(0.0001, mulai)
        keras.gain.exponentialRampToValueAtTime(0.18, mulai + 0.02)
        keras.gain.exponentialRampToValueAtTime(0.0001, mulai + 0.6)
        nada.connect(keras).connect(suara.destination)
        nada.start(mulai)
        nada.stop(mulai + 0.65)
      }
    },
  }
}
