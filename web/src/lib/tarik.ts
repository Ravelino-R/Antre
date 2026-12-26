const BATAS_LEPAS = 56
const TARIK_MAKS = 120

/** Sejauh apa karcis ikut turun, dalam px. Menarik ke atas tidak menggerakkannya. */
export const batasiTarik = (jarak: number): number => Math.max(0, Math.min(TARIK_MAKS, jarak))

/** Karcis yang ditarik sejauh ini lepas dari mesinnya. */
export const lepas = (jarak: number): boolean => jarak >= BATAS_LEPAS
