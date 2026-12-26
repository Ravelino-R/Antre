import { expect, test } from 'vitest'
import { lepas } from './tarik.ts'

test('karcis lepas mulai 56 px', () => {
  expect(lepas(0)).toBe(false)
  expect(lepas(55)).toBe(false)
  expect(lepas(56)).toBe(true)
  expect(lepas(120)).toBe(true)
})
