const vi = {
  'legal.privacy': 'Chính sách quyền riêng tư',
  'legal.terms': 'Điều khoản sử dụng',
  'legal.updated': 'Cập nhật ngày {date}',
} as const

const en: Record<keyof typeof vi, string> = {
  'legal.privacy': 'Privacy notice',
  'legal.terms': 'Terms of use',
  'legal.updated': 'Updated {date}',
}

export default { vi, en }
