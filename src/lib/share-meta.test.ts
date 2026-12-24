import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEMES } from './catalog'
import {
  bookMeta,
  clubMeta,
  eventMeta,
  eventPreviewable,
  excerpt,
  missingMeta,
  type ShareClub,
  type ShareEvent,
} from './share-meta'

const ORIGIN = 'https://ligma.test'
const vi = { locale: 'vi' as const, origin: ORIGIN }
const en = { locale: 'en' as const, origin: ORIGIN }
const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'

/** The tags as { 'og:title': '…' }, failing on a repeated one. */
function read(tags: ReturnType<typeof eventMeta>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const tag of tags) {
    const [key, value] =
      'title' in tag ? ['title', tag.title] : ['name' in tag ? tag.name : tag.property, tag.content]
    expect(out[key], key).toBeUndefined()
    out[key] = value
  }
  return out
}

const event: ShareEvent = {
  slug: 'dem-doc-sach-1a2b3c4d',
  title: 'Đêm đọc sách',
  description: 'Mang theo cuốn bạn đang đọc.\n\nCó trà nóng.',
  // 18:00 in Vietnam on Saturday 12 December 2026.
  startsAt: new Date('2026-12-12T11:00:00Z'),
  timezone: 'Asia/Ho_Chi_Minh',
  locationName: 'Quán Gió',
  city: 'TP.HCM',
  onlineKind: null,
  coverImageKey: null,
  theme: 'teal',
  status: 'published',
  previewable: true,
}

describe('eventMeta', () => {
  it('gives the title, the date and place, and full URLs', () => {
    const tags = read(eventMeta(event, vi))
    const description =
      'Thứ Bảy, 12 tháng 12, 2026, 18:00 · Quán Gió, TP.HCM · Mang theo cuốn bạn đang đọc. Có trà nóng.'
    expect(tags).toMatchObject({
      title: 'Đêm đọc sách · Ligma',
      description,
      'og:title': 'Đêm đọc sách',
      'og:description': description,
      'og:locale': 'vi_VN',
      'og:url': `${ORIGIN}/e/${event.slug}`,
      'og:image': `${ORIGIN}/share/teal.png`,
      'og:image:width': '1200',
      'twitter:card': 'summary_large_image',
      'twitter:title': 'Đêm đọc sách',
      'twitter:description': description,
      'twitter:image': `${ORIGIN}/share/teal.png`,
    })
    expect(tags.robots).toBeUndefined()
  })

  it('follows the page language and the event’s own time zone', () => {
    const tags = read(eventMeta({ ...event, timezone: 'Asia/Tokyo' }, en))
    expect(tags['og:locale']).toBe('en_US')
    expect(tags['og:description']).toMatch(/^Saturday, Dec 12, 2026, 20:00 · /)
  })

  it('uses the uploaded cover, and never another kind of upload', () => {
    const cover = read(eventMeta({ ...event, coverImageKey: `covers/${UUID}` }, vi))
    expect(cover['og:image']).toBe(`${ORIGIN}/api/media/covers/${UUID}`)
    // Its size is not known, so none is claimed.
    expect(cover['og:image:width']).toBeUndefined()
    for (const key of [`qr/${UUID}`, `receipts/${UUID}`, 'https://evil.test/x.png']) {
      const tags = read(eventMeta({ ...event, coverImageKey: key }, vi))
      expect(tags['og:image']).toBe(`${ORIGIN}/share/teal.png`)
    }
  })

  it('says when an event is online, has no venue yet, or was cancelled', () => {
    const online = eventMeta(
      { ...event, onlineKind: 'meet', locationName: null, city: 'Online' },
      vi,
    )
    expect(read(online)['og:description']).toContain('18:00 · Online · Mang')
    const tba = eventMeta({ ...event, locationName: null, city: null }, vi)
    expect(read(tba)['og:description']).toContain('· Địa điểm sẽ báo sau ·')
    const cancelled = eventMeta({ ...event, status: 'cancelled' }, vi)
    expect(read(cancelled)['og:description']).toMatch(/^Sự kiện đã huỷ · Thứ Bảy/)
  })

  it('keeps the source of the shared link', () => {
    expect(read(eventMeta(event, vi, 'zalo'))['og:url']).toBe(`${ORIGIN}/e/${event.slug}?src=zalo`)
  })

  it('gives away nothing about an event that is not public', () => {
    const hidden = { ...event, previewable: false, coverImageKey: `covers/${UUID}` }
    const { title, ...tags } = read(eventMeta(hidden, vi))
    // The tab title stays for people who opened the page; crawlers prefer og:title.
    expect(title).toBe('Đêm đọc sách · Ligma')
    expect(tags.robots).toBe('noindex')
    expect(tags['og:title']).toBe('Buổi đọc sách riêng tư')
    expect(tags['og:image']).toBe(`${ORIGIN}/share/oxblood.png`)
    const text = JSON.stringify(tags)
    for (const secret of [event.title, '12 tháng 12', '18:00', 'Quán Gió', 'TP.HCM', 'trà', UUID]) {
      expect(text).not.toContain(secret)
    }
  })
})

describe('eventPreviewable', () => {
  const open = { visibility: 'public', status: 'published', hostSuspended: false }
  it('allows only events anyone could find', () => {
    expect(eventPreviewable(open)).toBe(true)
    expect(eventPreviewable({ ...open, status: 'cancelled' })).toBe(true)
    expect(eventPreviewable({ ...open, visibility: 'unlisted' })).toBe(false)
    expect(eventPreviewable({ ...open, status: 'draft' })).toBe(false)
    expect(eventPreviewable({ ...open, status: 'removed' })).toBe(false)
    expect(eventPreviewable({ ...open, hostSuspended: true })).toBe(false)
  })
})

describe('clubMeta and bookMeta', () => {
  const club: ShareClub = {
    slug: 'kim-ke',
    name: 'Kim Kê Hội',
    description: 'Đọc chậm, nói nhiều.',
    avatarKey: null,
    theme: 'plum',
    city: 'Hà Nội',
    schedule: 'Thứ Bảy, 19:30',
    members: 24,
  }
  it('describes a club, with its avatar as a compact card', () => {
    const tags = read(clubMeta(club, vi))
    expect(tags['og:description']).toBe(
      'Hà Nội · Thứ Bảy, 19:30 · 24 thành viên · Đọc chậm, nói nhiều.',
    )
    expect(tags['og:image']).toBe(`${ORIGIN}/share/plum.png`)
    const withAvatar = read(clubMeta({ ...club, avatarKey: `avatars/${UUID}` }, vi))
    expect(withAvatar['og:image']).toBe(`${ORIGIN}/api/media/avatars/${UUID}`)
    expect(withAvatar['twitter:card']).toBe('summary')
  })

  it('describes a book', () => {
    const book = {
      slug: 'so-do',
      title: 'Số đỏ',
      author: 'Vũ Trọng Phụng',
      genre: 'vn',
      description: null,
      theme: 'rust' as const,
    }
    expect(read(bookMeta(book, en))).toMatchObject({
      title: 'Số đỏ · Ligma',
      'og:title': 'Số đỏ – Vũ Trọng Phụng',
      'og:description': 'Vietnamese lit',
      'og:url': `${ORIGIN}/b/so-do`,
      'og:image': `${ORIGIN}/share/rust.png`,
    })
  })

  it('has a picture for every cloth', () => {
    for (const { id } of THEMES) {
      const file = join(import.meta.dirname, `../../public/share/${id}.png`)
      expect(existsSync(file), id).toBe(true)
    }
  })

  it('keeps missing pages out of search', () => {
    expect(missingMeta()).toEqual([{ name: 'robots', content: 'noindex' }])
  })
})

describe('excerpt', () => {
  it('keeps short text and cuts long text at a word', () => {
    expect(excerpt('  Một\n hai ')).toBe('Một hai')
    expect(excerpt('một hai ba, bốn năm', 13)).toBe('một hai ba…')
    expect(Array.from(excerpt('📚'.repeat(300)))).toHaveLength(200)
  })
})
