"""Kiểm tra tự động gói mã nguồn trước khi upload GitHub Pages."""
from pathlib import Path
from html.parser import HTMLParser
import subprocess
import re
import sys

ROOT=Path(__file__).resolve().parents[1]
ERRORS=[]

class Sources(HTMLParser):
    def __init__(self):
        super().__init__(); self.items=[]
    def handle_starttag(self, tag, attrs):
        d=dict(attrs)
        if tag=='script' and d.get('src'): self.items.append(d['src'])
        if tag=='link' and d.get('href'): self.items.append(d['href'])

parser=Sources();parser.feed((ROOT/'index.html').read_text(encoding='utf-8'))
for url in parser.items:
    if not (url.startswith('https://') or url.startswith('http://') or url.startswith('#')):
        if not (ROOT/url).is_file():ERRORS.append(f'Missing referenced asset {url}')

for n in ('app.js','classroom.js','tools.js','supabase-config.js','supabase-service.js'):
    p=ROOT/n
    if not p.exists():ERRORS.append(f'Missing {n}');continue
    try: subprocess.run(['node','--check',str(p)],capture_output=True,text=True,check=True)
    except (subprocess.CalledProcessError,FileNotFoundError):ERRORS.append(f'Invalid JS: {n}')

for n in ('admin-manage-user','teacher-access'):
    if not (ROOT/f'supabase/functions/{n}/index.ts').is_file():ERRORS.append(f'Missing Edge Function: {n}')

for p in ROOT.glob('*.sql'):
    txt=p.read_text(encoding='utf-8')
    # Chỉ quét câu lệnh chủ động, không coi comment là DML thực thi.
    noncomments='\n'.join(line for line in txt.splitlines() if not line.lstrip().startswith('--'))
    if re.search(r'\bDELETE\s+FROM\s+auth\.users\b|\bTRUNCATE\b|\bDROP\s+TABLE\b',noncomments,re.I):
        ERRORS.append(f'Potential destructive SQL: {p.name}')

front='\n'.join((ROOT/n).read_text(encoding='utf-8') for n in ('index.html','app.js','styles.css','tools.js'))
if 'OPTIFINE QUANTUESE' not in front:ERRORS.append('Brand not found')
if 'NovaLearn' in (ROOT/'index.html').read_text(encoding='utf-8'):ERRORS.append('Old brand in HTML')

app=(ROOT/'app.js').read_text(encoding='utf-8')
buttons=set(re.findall(r'data-action=["\']([\w-]+)["\']',front))
handled=set(re.findall(r"action===['\"]([\w-]+)['\"]",app))
if buttons-handled:ERRORS.append(f'Unwired actions: {sorted(buttons-handled)}')

if ERRORS:
    print('FAIL:',*ERRORS,sep='\n- ');sys.exit(1)
print('PASS: local assets, JavaScript syntax, Edge Function files, safe SQL scan, frontend actions, brand')
