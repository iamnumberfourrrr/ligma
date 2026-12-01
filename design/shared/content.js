// Shared demo content and bilingual strings for the three direction prototypes.
// Everything here is sample data: no real event, host or guest.
(() => {
  const strings = {
    vi: {
      sample: 'Dữ liệu mẫu',
      sampleNote: 'Sự kiện, người tổ chức và khách mời trên trang này là dữ liệu mẫu.',
      series: 'Saigon Builders',
      seriesTag: 'Gặp mặt hằng tuần cho người làm sản phẩm',
      title: 'Làm sản phẩm với đội nhỏ',
      number: 'Buổi 12',
      weekday: 'Thứ Năm',
      dateLong: 'Thứ Năm, 10 tháng 12, 2026',
      dateShort: '10/12',
      month: 'Tháng 12',
      monthShort: 'TH 12',
      lunar: 'Mùng 2 tháng 11 âm lịch',
      time: '18:30 – 21:00',
      tz: 'Giờ Việt Nam (GMT+7)',
      place: 'Xưởng Gạch Studio',
      address: '12 Đường số 9, Thảo Điền, TP. Thủ Đức',
      map: 'Xem bản đồ',
      hostedBy: 'Tổ chức bởi',
      hosts: 'Minh Anh và Quốc Bảo',
      going: 'người tham gia',
      spots: 'chỗ còn trống',
      free: 'Miễn phí',
      about: 'Giới thiệu',
      desc1:
        'Hai bạn sáng lập chia sẻ cách đội 3 người ra mắt sản phẩm mỗi tuần: chọn việc gì làm trước, việc gì bỏ qua, và cách giữ nhịp khi không có ai làm quản lý.',
      desc2: 'Sau phần chia sẻ là demo mở: ai đang làm gì thì mang lên, 3 phút mỗi người.',
      agenda: 'Lịch trình',
      agendaItems: [
        ['18:30', 'Đón khách, trà đá và làm quen'],
        ['19:00', 'Chia sẻ: “Ra mắt mỗi tuần với đội 3 người”'],
        ['19:45', 'Demo mở, 3 phút mỗi người'],
        ['20:30', 'Giao lưu tự do'],
      ],
      register: 'Đăng ký tham gia',
      registerShort: 'Đăng ký',
      yourName: 'Họ và tên',
      yourEmail: 'Email',
      namePh: 'Nguyễn Văn A',
      emailPh: 'ban@email.com',
      submit: 'Giữ chỗ cho tôi',
      submitting: 'Đang giữ chỗ…',
      registered: 'Bạn đã đăng ký',
      registeredNote: 'Vé và mã QR đã được gửi tới email của bạn.',
      cancel: 'Huỷ đăng ký',
      errName: 'Vui lòng nhập họ tên.',
      errEmail: 'Email chưa đúng định dạng.',
      addCal: 'Thêm vào lịch',
      share: 'Chia sẻ',
      copied: 'Đã sao chép liên kết',
      guests: 'Danh sách tham gia',
      andMore: (n) => `và ${n} người khác`,
      next: 'Các buổi tiếp theo',
      follow: 'Theo dõi lịch',
      following: 'Đang theo dõi',
      followers: 'người theo dõi',
      nextItems: [
        ['17/12', 'Thứ Năm', 'Định giá sản phẩm đầu tiên'],
        ['07/01', 'Thứ Năm', 'Nhìn lại năm đầu, mic mở'],
        ['14/01', 'Thứ Năm', 'Tuyển kỹ sư đầu tiên'],
      ],
      lang: 'EN',
      langLabel: 'Switch to English',
      seat: 'chỗ',
      no: 'STT',
      nameCol: 'Họ tên',
      label: { event: 'Sự kiện', host: 'Chủ nhà', date: 'Ngày', place: 'Nơi', class: 'Lớp' },
      roll: 'Điểm danh',
      timetable: 'Thời khóa biểu',
      tearHint: 'Lật trang để xem buổi kế tiếp',
      today: 'Buổi này',
      back: 'Tất cả hướng thiết kế',
    },
    en: {
      sample: 'Sample data',
      sampleNote: 'The event, hosts and guests on this page are sample data.',
      series: 'Saigon Builders',
      seriesTag: 'A weekly meetup for people who make products',
      title: 'Shipping with a small team',
      number: 'Session 12',
      weekday: 'Thursday',
      dateLong: 'Thursday, December 10, 2026',
      dateShort: 'Dec 10',
      month: 'December',
      monthShort: 'DEC',
      lunar: 'Lunar month 11, day 2',
      time: '6:30 – 9:00 PM',
      tz: 'Vietnam time (GMT+7)',
      place: 'Xưởng Gạch Studio',
      address: '12 Street 9, Thảo Điền, Thủ Đức City',
      map: 'Open map',
      hostedBy: 'Hosted by',
      hosts: 'Minh Anh and Quốc Bảo',
      going: 'going',
      spots: 'spots left',
      free: 'Free',
      about: 'About',
      desc1:
        'Two founders share how their three-person team ships every week: what to do first, what to skip, and how to keep the pace without anyone acting as a manager.',
      desc2: 'After the talk is an open demo: bring whatever you are building, three minutes each.',
      agenda: 'Agenda',
      agendaItems: [
        ['6:30', 'Doors, iced tea and introductions'],
        ['7:00', 'Talk: “Shipping weekly with a team of three”'],
        ['7:45', 'Open demos, three minutes each'],
        ['8:30', 'Hang out'],
      ],
      register: 'Register',
      registerShort: 'Register',
      yourName: 'Full name',
      yourEmail: 'Email',
      namePh: 'Alex Nguyen',
      emailPh: 'you@email.com',
      submit: 'Save my spot',
      submitting: 'Saving your spot…',
      registered: "You're registered",
      registeredNote: 'Your ticket and QR code are on their way to your inbox.',
      cancel: 'Cancel registration',
      errName: 'Please enter your name.',
      errEmail: "That email doesn't look right.",
      addCal: 'Add to calendar',
      share: 'Share',
      copied: 'Link copied',
      guests: 'Who’s going',
      andMore: (n) => `and ${n} others`,
      next: 'Next in this series',
      follow: 'Follow calendar',
      following: 'Following',
      followers: 'followers',
      nextItems: [
        ['Dec 17', 'Thursday', 'Pricing your first product'],
        ['Jan 7', 'Thursday', 'Year-one retros, open mic'],
        ['Jan 14', 'Thursday', 'Hiring your first engineer'],
      ],
      lang: 'VI',
      langLabel: 'Chuyển sang tiếng Việt',
      seat: 'seats',
      no: 'No.',
      nameCol: 'Name',
      label: { event: 'Event', host: 'Host', date: 'Date', place: 'Place', class: 'Class' },
      roll: 'Roll call',
      timetable: 'Timetable',
      tearHint: 'Flip the page for the next session',
      today: 'This session',
      back: 'All design directions',
    },
  }

  const guests = [
    'Trần Thu Hà', 'Lê Hoàng Nam', 'Phạm Ngọc Trâm', 'Võ Minh Khôi', 'Đặng Thảo Vy',
    'Bùi Gia Huy', 'Hồ Bảo Ngọc', 'Ngô Đức Thịnh', 'Huỳnh Mai Anh', 'Dương Tuấn Kiệt',
  ]
  const capacity = 80
  const goingCount = 47
  const followers = 2140

  const state = { lang: 'vi', registered: false, name: '', following: false }
  try {
    const saved = localStorage.getItem('ligma-lang')
    if (saved === 'vi' || saved === 'en') state.lang = saved
  } catch {}

  const listeners = new Set()
  const t = (key) => strings[state.lang][key]

  function applyStrings(root = document) {
    document.documentElement.lang = state.lang
    root.querySelectorAll('[data-t]').forEach((el) => {
      const v = t(el.dataset.t)
      if (typeof v === 'string') el.textContent = v
    })
    root.querySelectorAll('[data-t-ph]').forEach((el) => {
      el.placeholder = t(el.dataset.tPh)
    })
    root.querySelectorAll('[data-t-label]').forEach((el) => {
      el.setAttribute('aria-label', t(el.dataset.tLabel))
    })
    listeners.forEach((fn) => fn(state))
  }

  function setLang(lang) {
    state.lang = lang
    try {
      localStorage.setItem('ligma-lang', lang)
    } catch {}
    applyStrings()
  }

  function validate(name, email) {
    if (!name.trim()) return { field: 'name', msg: t('errName') }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return { field: 'email', msg: t('errEmail') }
    return null
  }

  function icsHref() {
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ligma//Prototype//EN', 'BEGIN:VEVENT',
      'UID:saigon-builders-12@ligma.example', 'DTSTAMP:20261201T000000Z',
      'DTSTART:20261210T113000Z', 'DTEND:20261210T140000Z',
      'SUMMARY:Saigon Builders #12', 'LOCATION:Xưởng Gạch Studio\\, Thảo Điền',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`
  }

  async function share(onCopied) {
    const url = location.href
    if (navigator.share) {
      try {
        await navigator.share({ title: `${t('series')} · ${t('title')}`, url })
        return
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(url)
    } catch {}
    onCopied?.()
  }

  window.Ligma = {
    strings, guests, capacity, goingCount, followers, state, t,
    applyStrings, setLang, validate, icsHref, share,
    onChange: (fn) => listeners.add(fn),
  }
})()
