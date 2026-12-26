import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { buatBunyi } from './bunyi.ts'

const simpul = () => ({
  frequency: { value: 0 },
  gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  connect: vi.fn((tujuan) => tujuan),
  start: vi.fn(),
  stop: vi.fn(),
})

let dibuat = 0
let nada = 0
let boleh = true
let konteks: SuaraPalsu

class SuaraPalsu {
  state = 'suspended'
  currentTime = 0
  destination = {}
  onstatechange: (() => void) | null = null
  constructor() {
    dibuat++
    konteks = this
  }
  // Seperti di browser: janjinya menggantung selama bunyi belum diizinkan.
  resume() {
    if (!boleh) return new Promise<void>(() => {})
    this.jadi('running')
    return Promise.resolve()
  }
  jadi(state: string) {
    this.state = state
    this.onstatechange?.()
  }
  createOscillator() {
    nada++
    return simpul()
  }
  createGain = simpul
}

beforeEach(() => {
  dibuat = nada = 0
  boleh = true
  vi.stubGlobal('AudioContext', SuaraPalsu)
})
afterEach(() => void vi.unstubAllGlobals())

test('selama mati, panggilan tidak membuat AudioContext', () => {
  const bunyi = buatBunyi()
  expect(bunyi.nyala).toBe(false)
  bunyi.panggil()
  expect(dibuat).toBe(0)
})

test('berbunyi hanya untuk panggilan, dan bisa dimatikan', () => {
  const kabar = vi.fn()
  const bunyi = buatBunyi(kabar)
  bunyi.alih()
  expect(bunyi.nyala).toBe(true)
  expect(kabar).toHaveBeenLastCalledWith(true)
  expect(nada).toBe(0)
  bunyi.panggil()
  const sekali = nada
  expect(sekali).toBeGreaterThan(0)
  bunyi.alih()
  expect(bunyi.nyala).toBe(false)
  expect(kabar).toHaveBeenLastCalledWith(false)
  bunyi.panggil()
  expect(nada).toBe(sekali)
  bunyi.alih()
  expect(bunyi.nyala).toBe(true)
  expect(dibuat).toBe(1)
})

test('tidak mengaku menyala kalau browser menahan bunyinya', () => {
  boleh = false
  const kabar = vi.fn()
  const bunyi = buatBunyi(kabar)
  bunyi.alih()
  expect(bunyi.nyala).toBe(false)
  expect(kabar).not.toHaveBeenCalled()
  bunyi.panggil()
  expect(nada).toBe(0)
  boleh = true
  bunyi.alih() // ditekan lagi: dicoba lagi
  expect(bunyi.nyala).toBe(true)
})

test('tidak mengaku menyala kalau AudioContext tidak ada', () => {
  vi.stubGlobal('AudioContext', undefined)
  const bunyi = buatBunyi()
  expect(() => bunyi.alih()).not.toThrow()
  expect(bunyi.nyala).toBe(false)
})

test('mengikuti keadaan audio yang terhenti di tengah jalan', () => {
  const bunyi = buatBunyi()
  bunyi.alih()
  konteks.jadi('interrupted')
  expect(bunyi.nyala).toBe(false)
  konteks.jadi('running')
  expect(bunyi.nyala).toBe(true)
})
