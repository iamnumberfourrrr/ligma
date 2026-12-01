# Design prototypes

Directions for Ligma's public event page, built as static pages before the real app. Served by GitHub Pages from this folder (`.github/workflows/pages.yml`).

- `notebook/`: Vở ô li, the school notebook
- `calendar/`: Lịch bloc, the tear-off wall calendar
- `standard/`: the category standard
- `library/`: Thẻ thư viện, the library borrower card (book-club sample)
- `shelf/`: Gáy sách, book spines on a shelf (book-club sample)

All content is sample data (`shared/content.js`, plus `shared/books.js` for the book-club pages). Fonts in `fonts/` are self-hosted Google Fonts with their Vietnamese subsets (OFL). Direction contracts live in `.impeccable/surfaces/`.

Preview locally: `python3 -m http.server -d design 8000`.
