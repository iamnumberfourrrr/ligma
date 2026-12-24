const vi = {
  'features.title': 'Bản đồ tính năng',
} as const

const en: Record<keyof typeof vi, string> = {
  'features.title': 'Feature map',
}

export default { vi, en }
