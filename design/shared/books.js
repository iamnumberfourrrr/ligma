// Sample book-club content for the reader-focused directions. Load after content.js.
// The club, venue, hosts and members are invented; the books are real Vietnamese titles.
(() => {
  const L = window.Ligma
  const book = {
    vi: {
      club: 'CLB Đọc Chậm',
      clubTag: 'Mỗi tháng một cuốn, đọc chậm và nói thật',
      session: 'Buổi 18',
      bookTitle: 'Cánh đồng bất tận',
      author: 'Nguyễn Ngọc Tư',
      blurb:
        'Tháng này cả nhóm đọc truyện vừa của Nguyễn Ngọc Tư về một gia đình chăn vịt chạy đồng khắp miền Tây. Chưa đọc xong cũng cứ đến: mình đọc to một đoạn ngắn rồi mới nói chuyện.',
      bring: 'Mang theo cuốn sách (bản nào cũng được) và một câu bạn muốn đọc to.',
      date: 'Chủ Nhật, 13 tháng 12, 2026',
      dateShort: '13/12/26',
      time: '9:30 – 11:30',
      place: 'Gác Mái Books & Coffee',
      address: '41 Trần Quốc Thảo, Quận 3, TP.HCM',
      host: 'Thu Trang và Đức Anh',
      seats: 24,
      going: 17,
      agenda: [
        ['9:30', 'Trà, cà phê và chào nhau'],
        ['9:45', 'Mỗi người đọc to một đoạn mình thích'],
        ['10:15', 'Nói chuyện: Nương, Điền và người cha'],
        ['11:15', 'Bình chọn cuốn sách tháng sau'],
      ],
      upcoming: [
        ['10/01/27', 'Số đỏ', 'Vũ Trọng Phụng'],
        ['14/02/27', 'Thương nhớ mười hai', 'Vũ Bằng'],
        ['14/03/27', 'Mắt biếc', 'Nguyễn Nhật Ánh'],
      ],
      past: [
        ['08/11/26', 'Chiếc thuyền ngoài xa', 'Nguyễn Minh Châu'],
        ['11/10/26', 'Dế Mèn phiêu lưu ký', 'Tô Hoài'],
      ],
      members: 'thành viên',
      cardTitle: 'Thẻ mượn',
      borrower: 'Người mượn',
      dateIn: 'Ngày',
      callNo: 'Số hiệu',
      due: 'Hạn trả',
      stampIn: 'Đã đăng ký',
      returned: 'Đã đến',
      shelf: 'Kệ sách của CLB',
      read: 'Đã đọc',
      reading: 'Đang đọc',
      toRead: 'Sắp đọc',
      openBook: 'Mở cuốn này',
      closeBook: 'Cất lại lên kệ',
      readers: 'người đọc cùng',
    },
    en: {
      club: 'Slow Reading Club',
      clubTag: 'One book a month, read slowly, talked about honestly',
      session: 'Session 18',
      bookTitle: 'Cánh đồng bất tận',
      author: 'Nguyễn Ngọc Tư',
      blurb:
        'This month we read Nguyễn Ngọc Tư’s novella about a duck-herding family drifting across the Mekong Delta. Come even if you haven’t finished: we read a short passage aloud before we talk.',
      bring: 'Bring the book (any edition) and one line you want to read aloud.',
      date: 'Sunday, December 13, 2026',
      dateShort: '12/13/26',
      time: '9:30 – 11:30 AM',
      place: 'Gác Mái Books & Coffee',
      address: '41 Trần Quốc Thảo, District 3, HCMC',
      host: 'Thu Trang and Đức Anh',
      seats: 24,
      going: 17,
      agenda: [
        ['9:30', 'Tea, coffee and hellos'],
        ['9:45', 'Everyone reads a favourite passage aloud'],
        ['10:15', 'Discussion: Nương, Điền and their father'],
        ['11:15', 'Vote on next month’s book'],
      ],
      upcoming: [
        ['01/10/27', 'Số đỏ', 'Vũ Trọng Phụng'],
        ['02/14/27', 'Thương nhớ mười hai', 'Vũ Bằng'],
        ['03/14/27', 'Mắt biếc', 'Nguyễn Nhật Ánh'],
      ],
      past: [
        ['11/08/26', 'Chiếc thuyền ngoài xa', 'Nguyễn Minh Châu'],
        ['10/11/26', 'Dế Mèn phiêu lưu ký', 'Tô Hoài'],
      ],
      members: 'members',
      cardTitle: 'Borrower card',
      borrower: 'Borrower',
      dateIn: 'Date',
      callNo: 'Call no.',
      due: 'Due',
      stampIn: 'Registered',
      returned: 'Attended',
      shelf: 'The club’s shelf',
      read: 'Read',
      reading: 'Reading now',
      toRead: 'Up next',
      openBook: 'Open this one',
      closeBook: 'Put it back',
      readers: 'reading along',
    },
  }
  const members = ['Lâm Ngọc Hân', 'Trịnh Quang Vinh', 'Mai Phương Linh', 'Tạ Hữu Lộc', 'Châu Bảo Trân', 'Kiều Thanh Tâm', 'Đoàn Nhật Minh']
  const followers = 612

  function icsHref() {
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ligma//Prototype//EN', 'BEGIN:VEVENT',
      'UID:doc-cham-18@ligma.example', 'DTSTAMP:20261201T000000Z',
      'DTSTART:20261213T023000Z', 'DTEND:20261213T043000Z',
      'SUMMARY:CLB Đọc Chậm #18: Cánh đồng bất tận', 'LOCATION:Gác Mái Books & Coffee\\, Quận 3',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`
  }

  L.book = book
  L.members = members
  L.clubFollowers = followers
  L.bookIcs = icsHref
  L.b = (key) => book[L.state.lang][key]
})()
