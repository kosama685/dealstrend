#!/usr/bin/env python3
"""Read-only international SEO inventory. No product or storefront writes."""
import collections, json, pathlib, re, subprocess, urllib.parse, xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT=pathlib.Path(__file__).resolve().parents[1]
HOST='dealstrend.com'
NS='{http://www.sitemaps.org/schemas/sitemap/0.9}'
class Head(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_head=False; self.lang=''; self.canon=[]; self.robots=[]; self.alt=[]; self.ld=[]; self.capture=None
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        if t=='html': self.lang=a.get('lang','')
        if t=='head': self.in_head=True
        if not self.in_head: return
        if t=='meta' and a.get('name','').lower() in ('robots','googlebot'): self.robots.append(a.get('content',''))
        if t=='link':
            rel=a.get('rel','').lower().split()
            if 'canonical' in rel: self.canon.append(a.get('href',''))
            if 'alternate' in rel and a.get('hreflang'): self.alt.append((a['hreflang'].lower(),a.get('href','')))
        if t=='script' and a.get('type','').lower()=='application/ld+json': self.capture=[]
    def handle_data(self,d):
        if self.capture is not None: self.capture.append(d)
    def handle_endtag(self,t):
        if t=='script' and self.capture is not None:
            self.ld.append(''.join(self.capture)); self.capture=None
        if t=='head': self.in_head=False
def types(obj):
    if isinstance(obj,list):
        for v in obj: yield from types(v)
    elif isinstance(obj,dict):
        for t in ([obj.get('@type')] if isinstance(obj.get('@type'),str) else obj.get('@type') or []):
            if isinstance(t,str): yield t
        for k,v in obj.items():
            if k!='@type': yield from types(v)
def canonical_url(u):
    try:
        x=urllib.parse.urlsplit(u)
        return x.scheme=='https' and x.netloc==HOST and not x.query and not x.fragment
    except ValueError: return False
def run():
    paths=subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0')
    pages={}; issues=collections.Counter(); languages=collections.Counter(); schemas=collections.Counter(); examples=collections.defaultdict(list)
    def issue(k,p):
        issues[k]+=1
        if len(examples[k])<20: examples[k].append(p)
    for p in sorted(set(paths)):
        if not p.endswith('.html') or not (ROOT/p).is_file(): continue
        if p.startswith(('backups/','node_modules/','reports/','docs/','wordpress/','vendor/')): continue
        h=Head()
        try: h.feed((ROOT/p).read_text(encoding='utf-8',errors='replace'))
        except Exception: issue('parse_failure',p); continue
        noindex=any(re.search(r'\b(?:noindex|none)\b',v,re.I) for v in h.robots)
        languages[h.lang.lower() or 'missing']+=1
        if not h.lang: issue('missing_html_lang',p)
        if len(h.canon)!=1: issue('canonical_count_not_one',p)
        elif not canonical_url(h.canon[0]): issue('canonical_not_clean_https_site_url',p)
        if len({k for k,v in h.alt})!=len(h.alt): issue('duplicate_hreflang_codes',p)
        for k,v in h.alt:
            if not canonical_url(v): issue('invalid_hreflang_url',p)
        for block in h.ld:
            try: schemas.update(set(types(json.loads(block))))
            except (ValueError,TypeError): issue('invalid_json_ld',p)
        if len(h.canon)==1 and canonical_url(h.canon[0]) and not noindex:
            pages.setdefault(h.canon[0],[]).append((p,h.alt))
    for u,records in pages.items():
        if len(records)>1: issue('shared_canonical_review',u)
        for p,alts in records:
            for code,v in alts:
                if v==u or not canonical_url(v): continue
                if v not in pages: issue('hreflang_target_not_in_static_inventory',p); continue
                if not any(any(back==u for _,back in aa) for _,aa in pages[v]): issue('hreflang_no_return_link',p)
    sitemap=ROOT/'sitemap_index.xml'; child_count=0; url_count=0; duplicates=0; seen=set()
    try:
        root=ET.parse(sitemap).getroot()
        if root.tag!=NS+'sitemapindex': raise ValueError('not a sitemap index')
        for loc in root.findall(NS+'sitemap/'+NS+'loc'):
            child_count+=1; u=loc.text or ''
            if not canonical_url(u): issue('invalid_child_sitemap_url',u); continue
            local=ROOT/urllib.parse.unquote(urllib.parse.urlsplit(u).path).lstrip('/')
            if not local.resolve().is_relative_to(ROOT) or not local.is_file(): issue('child_not_in_repository',u); continue
            try:
                if local.stat().st_size>50*1024*1024: raise ValueError('over size limit')
                leaf=ET.parse(local).getroot()
                if leaf.tag!=NS+'urlset': raise ValueError('non-leaf')
                urls=leaf.findall(NS+'url/'+NS+'loc')
                if not 0<len(urls)<=50000: raise ValueError('invalid count')
                for x in urls:
                    v=x.text or ''; url_count+=1
                    if not canonical_url(v): issue('noncanonical_sitemap_url',v)
                    if v in seen: duplicates+=1
                    seen.add(v)
            except (OSError,ET.ParseError,ValueError): issue('invalid_child_xml',u)
    except (OSError,ET.ParseError,ValueError): issue('invalid_master_xml','sitemap_index.xml')
    result={'scope':'all tracked static HTML except explicit non-storefront directories; source-only, no live crawl or ranking claim','language_counts':dict(languages),'schema_counts':dict(schemas),'issue_counts':dict(issues),'examples':dict(examples),'sitemap':{'children':child_count,'url_entries':url_count,'unique_urls':len(seen),'duplicate_entries':duplicates},'indexable_canonical_keys':len(pages)}
    out=ROOT/'reports'/'international-seo-inventory.json'; out.parent.mkdir(exist_ok=True); out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='examples'},ensure_ascii=False,indent=2))
if __name__=='__main__': run()
