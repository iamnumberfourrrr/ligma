import type { Locale } from '#/i18n/messages'

/**
 * The privacy notice and the terms of use, in both languages. Written in plain words by
 * the team, not by a lawyer; `{email}` is replaced with the contact address. Change
 * UPDATED whenever the meaning changes.
 */
export const LEGAL_UPDATED = '2026-12-22'

export type LegalSection = { heading: string; paragraphs?: string[]; items?: string[] }
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] }
export type LegalKind = 'privacy' | 'terms'

const privacyVi: LegalDoc = {
  title: 'Chính sách quyền riêng tư',
  intro:
    'Ligma là nơi tổ chức và tham gia các buổi đọc sách, câu lạc bộ sách. Trang này nói rõ chúng tôi thu thập dữ liệu gì về bạn, dùng để làm gì, và bạn có những quyền nào.',
  sections: [
    {
      heading: 'Dữ liệu chúng tôi thu thập',
      items: [
        'Thông tin tài khoản: email, tên, giới tính và ngày sinh bạn nhập khi đăng ký; ảnh đại diện, giới thiệu ngắn và liên kết mạng xã hội nếu bạn thêm.',
        'Nội dung bạn tạo: sự kiện, câu lạc bộ, bài đăng, ảnh, tin nhắn, và mã QR ngân hàng nếu bạn tổ chức sự kiện có phí.',
        'Hoạt động của bạn: sự kiện bạn đăng ký, câu lạc bộ bạn tham gia, người bạn chặn, báo cáo bạn gửi.',
        'Dữ liệu kỹ thuật: địa chỉ IP và loại trình duyệt của phiên đăng nhập, cùng bộ đếm số lần thao tác để chống lạm dụng.',
      ],
    },
    {
      heading: 'Chúng tôi dùng dữ liệu để làm gì',
      items: [
        'Vận hành dịch vụ: đăng nhập, hiển thị sự kiện, giữ chỗ, gửi thông báo và tin nhắn.',
        'Gửi email cần thiết: mã đăng nhập và thông tin về sự kiện bạn đã đăng ký.',
        'Giữ an toàn: phát hiện spam, xử lý báo cáo, khoá tài khoản vi phạm.',
      ],
      paragraphs: [
        'Chúng tôi không bán dữ liệu của bạn và không dùng dữ liệu để quảng cáo theo hành vi.',
      ],
    },
    {
      heading: 'Ai nhìn thấy gì',
      items: [
        'Hồ sơ của bạn (tên, ảnh, giới thiệu, liên kết mạng xã hội, sự kiện đã tham gia) hiển thị với mọi người. Email, giới tính và ngày sinh thì không.',
        'Tên và ảnh của bạn trong danh sách tham gia chỉ hiển thị với người đã đăng nhập.',
        'Người tổ chức nhìn thấy tên của khách đã đăng ký sự kiện của họ.',
        'Mã QR ngân hàng của người tổ chức chỉ hiển thị với khách đã đăng ký sự kiện đó.',
        'Tin nhắn chỉ hiển thị với những người trong cuộc trò chuyện. Người kiểm duyệt có thể xem nội dung bị báo cáo.',
      ],
    },
    {
      heading: 'Bên xử lý dữ liệu thay chúng tôi',
      paragraphs: [
        'Chúng tôi dùng một số nhà cung cấp để chạy dịch vụ. Họ chỉ xử lý dữ liệu theo yêu cầu của chúng tôi:',
      ],
      items: [
        'Cloudflare: máy chủ, cơ sở dữ liệu và lưu trữ ảnh. Dữ liệu có thể được lưu ở máy chủ ngoài Việt Nam.',
        'Resend: gửi email.',
        'Google: chỉ khi bạn chọn đăng nhập bằng Google.',
      ],
    },
    {
      heading: 'Cookie',
      paragraphs: [
        'Chúng tôi chỉ dùng cookie cần thiết: một cookie giữ phiên đăng nhập và một cookie nhớ ngôn ngữ. Không có cookie quảng cáo hay theo dõi của bên thứ ba.',
      ],
    },
    {
      heading: 'Lưu giữ bao lâu',
      paragraphs: [
        'Chúng tôi giữ dữ liệu của bạn cho đến khi bạn xoá tài khoản. Khi xoá, hồ sơ, email, tin nhắn, bài đăng và thông tin đăng nhập của bạn bị xoá. Sự kiện bạn đã tổ chức trong quá khứ vẫn còn, nhưng không còn gắn với tên bạn. Ghi chép về việc kiểm duyệt được giữ lại để xử lý vi phạm lặp lại.',
      ],
    },
    {
      heading: 'Quyền của bạn',
      items: [
        'Xem và sửa hồ sơ trong phần Hồ sơ.',
        'Tải về bản sao dữ liệu của bạn trong Cài đặt tài khoản.',
        'Xoá tài khoản trong Cài đặt tài khoản. Việc xoá có hiệu lực ngay.',
        'Rút lại sự đồng ý, phản đối hoặc yêu cầu hạn chế xử lý bằng cách viết cho chúng tôi.',
      ],
    },
    {
      heading: 'Trẻ em',
      paragraphs: ['Ligma không dành cho người dưới 16 tuổi.'],
    },
    {
      heading: 'Liên hệ và thay đổi',
      paragraphs: [
        'Câu hỏi hoặc yêu cầu về dữ liệu: {email}. Khi chính sách này thay đổi đáng kể, chúng tôi sẽ cập nhật ngày ở đầu trang.',
      ],
    },
  ],
}

const privacyEn: LegalDoc = {
  title: 'Privacy notice',
  intro:
    'Ligma is a place to host and join reading sessions and book clubs. This page says what data we collect about you, what we use it for, and what rights you have.',
  sections: [
    {
      heading: 'What we collect',
      items: [
        'Account details: your email, and the name, gender and date of birth you enter at sign-up; a photo, short bio and social links if you add them.',
        'What you create: events, clubs, posts, photos, messages, and a bank QR code if you host a paid event.',
        'What you do: events you register for, clubs you join, people you block, reports you send.',
        'Technical data: the IP address and browser type of your sign-in session, and counters of how often you do things, used to stop abuse.',
      ],
    },
    {
      heading: 'What we use it for',
      items: [
        'Running the service: sign-in, showing events, holding your place, sending notifications and messages.',
        'Sending necessary email: sign-in codes and news about events you registered for.',
        'Keeping people safe: spotting spam, handling reports, suspending accounts that break the rules.',
      ],
      paragraphs: ['We do not sell your data and we do not use it for behavioural advertising.'],
    },
    {
      heading: 'Who sees what',
      items: [
        'Your profile (name, photo, bio, social links, events you attended) is visible to everyone. Your email, gender and date of birth are not.',
        'Your name and photo in an attendee list are shown only to signed-in people.',
        'A host sees the names of the guests registered for their event.',
        'A host’s bank QR code is shown only to guests registered for that event.',
        'Messages are visible only to the people in the conversation. Moderators can see content that was reported.',
      ],
    },
    {
      heading: 'Who processes data for us',
      paragraphs: [
        'We use a few providers to run the service. They process data only on our instructions:',
      ],
      items: [
        'Cloudflare: servers, database and image storage. Data may be stored on servers outside Vietnam.',
        'Resend: sending email.',
        'Google: only if you choose to sign in with Google.',
      ],
    },
    {
      heading: 'Cookies',
      paragraphs: [
        'We use only the cookies the service needs: one keeps you signed in and one remembers your language. There are no advertising or third-party tracking cookies.',
      ],
    },
    {
      heading: 'How long we keep it',
      paragraphs: [
        'We keep your data until you delete your account. Deleting removes your profile, email, messages, posts and sign-in records. Past events you hosted remain, no longer tied to your name. Records of moderation decisions are kept so repeat abuse can be handled.',
      ],
    },
    {
      heading: 'Your rights',
      items: [
        'See and correct your profile under Profile.',
        'Download a copy of your data under Account settings.',
        'Delete your account under Account settings. It takes effect at once.',
        'Withdraw consent, object, or ask us to restrict processing by writing to us.',
      ],
    },
    {
      heading: 'Children',
      paragraphs: ['Ligma is not for people under 16.'],
    },
    {
      heading: 'Contact and changes',
      paragraphs: [
        'Questions or requests about your data: {email}. When this notice changes in a way that matters, we will update the date at the top.',
      ],
    },
  ],
}

const termsVi: LegalDoc = {
  title: 'Điều khoản sử dụng',
  intro:
    'Khi dùng Ligma, bạn đồng ý với các điều khoản dưới đây. Chúng tôi viết ngắn gọn và dễ hiểu nhất có thể.',
  sections: [
    {
      heading: 'Tài khoản',
      items: [
        'Bạn phải từ 16 tuổi trở lên.',
        'Dùng thông tin thật và giữ an toàn cho email của bạn, vì email là cách đăng nhập.',
        'Mỗi người một tài khoản. Không tạo tài khoản thay cho người khác khi chưa được họ đồng ý.',
      ],
    },
    {
      heading: 'Điều không được làm',
      items: [
        'Spam, quảng cáo không liên quan, hoặc lừa đảo.',
        'Quấy rối, đe doạ, xúc phạm người khác.',
        'Đăng nội dung vi phạm pháp luật, khiêu dâm, bạo lực, hoặc xâm phạm quyền của người khác.',
        'Giả mạo người khác hoặc tổ chức khác.',
        'Thu thập dữ liệu của người dùng khác, hoặc tìm cách phá hoại dịch vụ.',
      ],
    },
    {
      heading: 'Sự kiện và người tổ chức',
      paragraphs: [
        'Người tổ chức chịu trách nhiệm về sự kiện của mình: nội dung, địa điểm, an toàn và việc thực hiện đúng như đã đăng. Ligma chỉ là nơi đăng và đăng ký, không phải bên tổ chức.',
        'Với sự kiện có phí, khách chuyển tiền trực tiếp cho người tổ chức. Ligma không nhận, giữ hay hoàn tiền, và không đứng ra giải quyết tranh chấp về tiền. Hãy cân nhắc trước khi chuyển khoản cho người bạn chưa biết.',
      ],
    },
    {
      heading: 'Nội dung của bạn',
      paragraphs: [
        'Nội dung bạn đăng vẫn là của bạn. Bạn cho phép chúng tôi lưu và hiển thị nội dung đó trong Ligma để dịch vụ hoạt động. Bạn chỉ đăng những gì bạn có quyền đăng.',
      ],
    },
    {
      heading: 'Kiểm duyệt',
      paragraphs: [
        'Mọi người có thể báo cáo nội dung hoặc tài khoản. Chúng tôi có thể gỡ nội dung và khoá tài khoản vi phạm các điều khoản này. Nếu bạn cho rằng chúng tôi đã nhầm, hãy viết tới {email}.',
      ],
    },
    {
      heading: 'Dịch vụ như hiện có',
      paragraphs: [
        'Chúng tôi cố gắng giữ Ligma hoạt động ổn định nhưng không cam kết dịch vụ không bao giờ gián đoạn hay sai sót. Trong phạm vi pháp luật cho phép, chúng tôi không chịu trách nhiệm về thiệt hại phát sinh từ sự kiện do người dùng tổ chức hoặc từ giao dịch giữa người dùng với nhau.',
      ],
    },
    {
      heading: 'Chấm dứt',
      paragraphs: [
        'Bạn có thể xoá tài khoản bất cứ lúc nào trong Cài đặt tài khoản. Chúng tôi có thể ngừng cung cấp dịch vụ cho tài khoản vi phạm.',
      ],
    },
    {
      heading: 'Thay đổi và luật áp dụng',
      paragraphs: [
        'Khi điều khoản thay đổi đáng kể, chúng tôi sẽ cập nhật ngày ở đầu trang. Điều khoản này tuân theo pháp luật Việt Nam. Liên hệ: {email}.',
      ],
    },
  ],
}

const termsEn: LegalDoc = {
  title: 'Terms of use',
  intro:
    'By using Ligma you agree to the terms below. We have kept them as short and plain as we can.',
  sections: [
    {
      heading: 'Your account',
      items: [
        'You must be 16 or older.',
        'Use real details and keep your email secure, since your email is how you sign in.',
        'One account per person. Do not create an account for someone else without their agreement.',
      ],
    },
    {
      heading: 'What is not allowed',
      items: [
        'Spam, unrelated advertising, or scams.',
        'Harassing, threatening or abusing other people.',
        'Posting content that is illegal, pornographic, violent, or that infringes someone else’s rights.',
        'Pretending to be another person or organisation.',
        'Collecting other people’s data, or trying to disrupt the service.',
      ],
    },
    {
      heading: 'Events and hosts',
      paragraphs: [
        'Hosts are responsible for their events: the content, the venue, safety, and running them as described. Ligma is where events are listed and joined; it is not the organiser.',
        'For paid events, guests pay the host directly. Ligma does not receive, hold or refund money, and does not settle disputes about payment. Think before transferring money to someone you do not know.',
      ],
    },
    {
      heading: 'Your content',
      paragraphs: [
        'What you post stays yours. You allow us to store and show it within Ligma so the service can work. Post only what you have the right to post.',
      ],
    },
    {
      heading: 'Moderation',
      paragraphs: [
        'Anyone can report content or an account. We may remove content and suspend accounts that break these terms. If you think we got it wrong, write to {email}.',
      ],
    },
    {
      heading: 'Service as it is',
      paragraphs: [
        'We work to keep Ligma running well but do not promise it will never be interrupted or free of errors. As far as the law allows, we are not liable for harm arising from events run by users or from dealings between users.',
      ],
    },
    {
      heading: 'Ending',
      paragraphs: [
        'You can delete your account at any time under Account settings. We may stop serving accounts that break these terms.',
      ],
    },
    {
      heading: 'Changes and governing law',
      paragraphs: [
        'When these terms change in a way that matters, we will update the date at the top. These terms are governed by the law of Vietnam. Contact: {email}.',
      ],
    },
  ],
}

const DOCS: Record<LegalKind, Record<Locale, LegalDoc>> = {
  privacy: { vi: privacyVi, en: privacyEn },
  terms: { vi: termsVi, en: termsEn },
}

export function legalDoc(kind: LegalKind, locale: Locale): LegalDoc {
  return DOCS[kind][locale]
}

/** The bare address out of a sender like `Ligma <hello@ligma.vn>`. */
export function contactEmail(emailFrom: string | undefined): string {
  const value = (emailFrom ?? '').trim()
  const match = value.match(/<([^<>\s]+@[^<>\s]+)>/)
  return (match?.[1] ?? value).trim()
}
