#!/usr/bin/env python3
"""Wire the pinned browser libraries once after merging changes to tool pages."""
from pathlib import Path
import re
import sys

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
BROWSER = '../../../vendor/'
COMPAT = BROWSER + 'pdfjs-compat.js?v=4.10.38-1'
ENGINE = BROWSER + 'pdfjs-4.10.38/pdf.min.mjs'
WORKER = BROWSER + 'pdfjs-4.10.38/pdf.worker.min.mjs'
SHEET = BROWSER + 'xlsx-0.20.3.full.min.js'
old_worker = re.compile(r'(?:\.\./)*/?(?:wildberries/wb-lp-pics/)?vendor/pdf\.worker\.min\.js')

for path in sorted((ROOT / "data").glob('*/*/*')):
    if path.suffix not in {'.js', '.html'} or path.name in {'font-data.js','fontkit.local.js'}:
        continue
    content = path.read_bytes()
    text = content.decode('utf-8')
    updated = text
    if path.suffix == '.html':
        updated = re.sub(r'(src=")(?:https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js|(?:\.\./)*(?:wildberries/wb-lp-pics/|wb-lp-pics/)?vendor/pdf.min.js)(")',r'\g<1>'+COMPAT+r'\2',updated)
        updated = re.sub(r'(src=")(?:https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js|(?:\.\./)*(?:wildberries/wb-lp-pics/|wb-lp-pics/)?vendor/xlsx.full.min.js)(")',r'\g<1>'+SHEET+r'\2',updated)
        for original, target in {
            'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.min.js':BROWSER+'docx-8.5.0.umd.js',
            'https://cdnjs.cloudflare.com/ajax/libs/FileSaver.js/2.0.5/FileSaver.min.js':BROWSER+'FileSaver-2.0.5.min.js',
            'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js':'../../wildberries/wb-lp-pics/vendor/pdf-lib.min.js',
            'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs':ENGINE,
            'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs':WORKER,
        }.items():
            updated = updated.replace(original,target)
        # The Yandex label page contains a dynamic CDN fallback for SheetJS.
        # The pinned same-origin build is the only supported source now.
        updated = re.sub(r'(?m)^([ \t]*)<script>\r?\n(?:[ \t]*//[^\r\n]*\r?\n)*[ \t]*if \(!window\.XLSX\) \{\r?\n[ \t]*document\.write\([^\r\n]*xlsx[^\r\n]*\r?\n[ \t]*}\r?\n[ \t]*</script>\r?\n','',updated)
        if path.parent.name == "vycherk-zakazov":
            updated = re.sub(r'pdfjsLib\.getDocument\(\{(?!\s*isEvalSupported)', 'pdfjsLib.getDocument({ isEvalSupported: false,',updated)
    updated = old_worker.sub(WORKER, updated)
    if updated != text:
        path.write_bytes(updated.encode('utf-8'))
        print(path.relative_to(ROOT))
