# Локальные браузерные зависимости

Сайт загружает библиотеки с собственного адреса. Содержимое исходных документов
обрабатывается в браузере и никуда не отправляется.

| Компонент | Версия | Официальный источник | Лицензия |
| --- | --- | --- | --- |
| Mozilla PDF.js, legacy API и worker из одного архива | 4.10.38 | [релиз](https://github.com/mozilla/pdf.js/releases/tag/v4.10.38), [пакет npm](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.10.38.tgz) | Apache-2.0, `licenses/pdfjs-4.10.38.txt` |
| SheetJS Community Edition, полный браузерный файл | 0.20.3 | [официальный архив SheetJS](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz) | Apache-2.0, `licenses/xlsx-0.20.3.txt` |
| docx, браузерный UMD | 8.5.0 | [репозиторий](https://github.com/dolanmiu/docx), [пакет npm](https://registry.npmjs.org/docx/-/docx-8.5.0.tgz) | MIT, `licenses/docx-8.5.0.txt` |
| FileSaver.js, браузерный UMD | 2.0.5 | [репозиторий](https://github.com/eligrey/FileSaver.js), [пакет npm](https://registry.npmjs.org/file-saver/-/file-saver-2.0.5.tgz) | MIT, `licenses/FileSaver-2.0.5.txt` |
| pdf-lib, браузерный UMD | 1.17.1 | [пакет npm](https://registry.npmjs.org/pdf-lib/-/pdf-lib-1.17.1.tgz) | MIT, `licenses/pdf-lib-1.17.1.txt` |
| JSZip, браузерный UMD | 3.10.1 | [пакет npm](https://registry.npmjs.org/jszip/-/jszip-3.10.1.tgz) | MIT/GPLv3, `licenses/jszip-3.10.1.txt` |
| Tesseract.js, worker и LSTM WASM | 5.1.1 | [пакет](https://registry.npmjs.org/tesseract.js/-/tesseract.js-5.1.1.tgz), [ядро](https://registry.npmjs.org/tesseract.js-core/-/tesseract.js-core-5.1.1.tgz) | Apache-2.0, лицензии в `tesseract-5.1.1/` |
| Модель OCR eng (best_int) | 1.0.0 | [пакет](https://registry.npmjs.org/@tesseract.js-data/eng/-/eng-1.0.0.tgz) | Apache-2.0, `tesseract-5.1.1/LICENSE-eng-traineddata` |

OCR скачивает движок и модель только когда PDF не имеет подходящего текстового слоя. Движок и модель находятся на том же сайте. Для первого открытия сайта и загрузки ещё не закэшированных файлов нужен доступ к адресу сайта (или локальная копия с HTTP-сервером); доступ к CDN не нужен.

PDF.js 4.10.38 выбран как совместимая запинованная ветка для старого
интерфейса, а не как заявление о последней версии. Он содержит
[исправление CVE-2024-4367](https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq);
кроме этого загрузчики передают `isEvalSupported: false`. Адаптер
`pdfjs-compat.js` подгружает модули только по требованию и сохраняет
интерфейс существующих обычных скриптов. Не менять API и worker отдельно.
Удалены прежние копии PDF.js и SheetJS из папки Wildberries.
Байты JSZip и pdf-lib не изменены; теперь эти библиотеки общие.
Для сверок остаётся один локальный DejaVuSans.ttf.

После объединения изменений в страницах один раз запустить
`python scripts/localize-dependencies.py .` из корня проекта. Повторный запуск
ничего не меняет. Браузерную проверку выполнять через локальный HTTP-сервер,
не через `file://`, поскольку worker и ES-модули загружаются через HTTP.
Хэши: `sha256sum -c vendor/SHA256SUMS`. Сохранить тексты лицензий при
обновлении и обязательно проверить чтение, отрисовку, порядок страниц,
XLSX с нулями/кириллицей и скачивание DOCX до публикации.
