import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Nomor } from './Nomor.tsx'

/** Teks yang sampai ke pembaca layar: semua yang bukan aria-hidden. */
function terbaca(nomor: number | null) {
  const html = renderToStaticMarkup(createElement(Nomor, { nomor }))
  const [depan, ...digit] = html.split(/<span[^>]*aria-hidden="true"/)
  expect(digit).toHaveLength(1)
  return depan.replace(/<[^>]*>/g, '')
}

test('teks nomor selalu ada di samping digit yang bergulir', () => {
  expect(terbaca(15)).toBe('A-015')
  expect(terbaca(114)).toBe('A-114')
  expect(terbaca(null)).toBe('Kosong')
})

test('tiap strip digeser ke digitnya', () => {
  const html = renderToStaticMarkup(createElement(Nomor, { nomor: 15 }))
  expect(Array.from(html.matchAll(/translateY\((.+?)\)/g), (m) => m[1])).toEqual(['-0em', '-1em', '-5em'])
})
