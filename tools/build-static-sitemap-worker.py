#!/usr/bin/env python3
"""Build one validated, immutable public sitemap Worker release."""
import json, pathlib, re, sys, xml.etree.ElementTree as ET
from urllib.parse import urlsplit

ROOT = pathlib.Path(__file__).resolve().parents[1]
NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
HOST = 'dealstrend.com'
LIMIT = 50 * 1024 * 1024
EXACT = {'/sitemap_index.xml', '/sitemap-blog.xml', '/sitemap-cj-global-categories.xml', '/sitemap-landing.xml', '/sitemap-campaigns.xml', '/sitemap-visa.xml', '/travel/sitemap.xml'}
STATIC = re.compile(r'/sitemaps/sitemap-static-[0-9]{5}\.xml')
def read_xml(path, expected):
    data = (ROOT / path.lstrip('/')).read_bytes()
    if len(data) > LIMIT or b'<!DOCTYPE' in data.upper(): raise ValueError('invalid XML size/DTD: '+path)
    root = ET.fromstring(data)
    if root.tag != NS+expected: raise ValueError('incorrect root: '+path)
    tag = 'sitemap' if expected == 'sitemapindex' else 'url'
    entries = root.findall(NS+tag)
    if not 0 < len(entries) <= 50000: raise ValueError('invalid entry count: '+path)
    locs=[]
    for entry in entries:
        loc=entry.findall(NS+'loc')
        if len(loc)!=1 or not loc[0].text: raise ValueError('invalid loc: '+path)
        u=urlsplit(loc[0].text)
        if u.scheme!='https' or u.netloc!=HOST or u.query or u.fragment: raise ValueError('noncanonical loc: '+loc[0].text)
        locs.append(loc[0].text)
    if len(set(locs))!=len(locs): raise ValueError('duplicate loc: '+path)
    return data.decode('utf-8'),locs

def build(out):
    body, locs=read_xml('/sitemap_index.xml','sitemapindex')
    snapshots={'/sitemap_index.xml':body}
    for url in locs:
        path=urlsplit(url).path
        # Existing dedicated Live TV Worker stays untouched; validate source XML.
        if path=='/sitemap-livetv.xml':
            read_xml(path,'urlset')
            continue
        if path=='/sitemap_index.xml' or not (path in EXACT or STATIC.fullmatch(path)):
            raise ValueError('unsupported child: '+path)
        snapshots[path]=read_xml(path,'urlset')[0]
    for path in sorted(EXACT-set(snapshots)):
        snapshots[path]=read_xml(path,'urlset')[0]
    source=(ROOT/'tools/static-sitemap-delivery-worker.mjs').read_text()
    marker='/*__SITEMAP_SNAPSHOT__*/ {}'
    if source.count(marker)!=1: raise ValueError('snapshot marker not unique')
    generated=source.replace(marker,json.dumps(snapshots,ensure_ascii=True,separators=(',',':')))
    pathlib.Path(out).parent.mkdir(parents=True,exist_ok=True)
    pathlib.Path(out).write_text(generated)
    print(json.dumps({'embedded':len(snapshots),'index_children':len(locs),'bytes':len(generated.encode())}))

if __name__=='__main__':
    build(sys.argv[1] if len(sys.argv)>1 else '.tmp/static-sitemap-worker.mjs')
