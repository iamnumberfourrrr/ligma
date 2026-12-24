import { describe, expect, it } from 'vitest'
import {
  BOOK_PAGES_MAX,
  BOOK_TITLE_MAX,
  type BookEntryInput,
  bookMatchKey,
  looksLikeSameBook,
  parseBookEntry,
} from './book-entry'

const good: BookEntryInput = {
  title: 'Mắt biếc',
  author: 'Nguyễn Nhật Ánh',
  pages: 300,
  genre: 'vn',
}
const parse = (patch: Partial<Record<keyof BookEntryInput, unknown>>) =>
  parseBookEntry({ ...good, ...patch } as BookEntryInput)

describe('parseBookEntry', () => {
  it('cleans spaces and invisible characters', () => {
    expect(parse({ title: '  Mắt\n\u200b biếc ', author: 'Nguyễn\tNhật Ánh' })).toEqual({
      ...good,
      coverKey: null,
    })
  })
  it('turns away empty, oversized and link-bearing names', () => {
    for (const title of ['', '   ', '!!!', 'a'.repeat(BOOK_TITLE_MAX + 1), 'Mua https://x.vn', 7]) {
      expect(() => parse({ title }), String(title)).toThrow('INVALID_TITLE')
    }
    expect(() => parse({ author: '' })).toThrow('INVALID_AUTHOR')
    expect(() => parse({ author: 'www.spam.vn' })).toThrow('INVALID_AUTHOR')
  })
  it('takes whole page counts within range only', () => {
    expect(parse({ pages: BOOK_PAGES_MAX }).pages).toBe(BOOK_PAGES_MAX)
    for (const pages of [0, -5, 1.5, BOOK_PAGES_MAX + 1, Number.NaN, 'many', null]) {
      expect(() => parse({ pages }), String(pages)).toThrow('INVALID_PAGES')
    }
  })
  it('takes known genres and cover keys only', () => {
    expect(() => parse({ genre: 'crime' })).toThrow('INVALID_GENRE')
    const id = '3f0c1f9e-5a53-4a57-9a53-0d6a3c1f2b11'
    expect(parse({ coverKey: `covers/${id}` }).coverKey).toBe(`covers/${id}`)
    for (const coverKey of [`avatars/${id}`, 'https://x.vn/a.jpg', `receipts/${id}`]) {
      expect(() => parse({ coverKey }), coverKey).toThrow('INVALID_COVER')
    }
  })
})

describe('telling books apart', () => {
  it('ignores case, marks, punctuation and the order of the author name', () => {
    expect(bookMatchKey('RUNG  na uy!', 'Murakami, Haruki')).toBe(
      bookMatchKey('Rừng Na Uy', 'Haruki Murakami'),
    )
    expect(bookMatchKey('Đất rừng', 'A')).toBe(bookMatchKey('dat rung', 'a'))
    expect(bookMatchKey('ノルウェイの森', '村上春樹')).not.toBe(
      bookMatchKey('海辺のカフカ', '村上春樹'),
    )
  })
  it('spots a missing subtitle and another spelling of the author', () => {
    const sapiens = { title: 'Sapiens: Lược sử loài người', author: 'Yuval Noah Harari' }
    expect(looksLikeSameBook({ title: 'Sapiens', author: 'Yuval Noah Harari' }, sapiens)).toBe(true)
    expect(
      looksLikeSameBook(
        { title: 'Số đỏ', author: 'V. T. Phụng' },
        { title: 'So do', author: 'Vũ Trọng Phụng' },
      ),
    ).toBe(true)
    expect(looksLikeSameBook({ title: 'Sapiens', author: 'Someone Else' }, sapiens)).toBe(false)
  })
})
