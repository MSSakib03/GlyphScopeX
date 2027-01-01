"""How often each conjunct stands in running text, for src/data/conjunctCounts.json (the order the Conjuncts page shows).

    python -I tools/count-conjuncts.py <folder> <date of the dump, 2026-12-01> <out.json>

<folder> holds pieces of the text dumps that Wikimedia publishes (https://dumps.wikimedia.org, text under CC BY-SA 4.0), cut anywhere
out of the ...-pages-articles-multistream.xml.bz2 files: bnwiki-0.bin, bnwiki-1.bin ..., hiwiki-*.bin, and bnwikisource-*.bin to hold
the order against older print. Such a file is many small bz2 streams in a row, so whatever is whole in a piece can be read by itself.
Only the counts are written. The text is data: nothing in it is run or followed.

Counted: letters joined by a virama, after Unicode normalisation (NFC), in articles, without templates, tables, references and links
to files; a line that stands in several articles counts once. A virama with a zero-width non-joiner or joiner behind it joins nothing
and ends the conjunct; ra with a joiner before the virama and ya (ra and ya-phala) is told apart from reph and ya. Reph, ra-phala and
ya-phala are parts of the conjunct they stand in, as the app names them.
"""
import bz2, collections, glob, hashlib, html, json, os, re, sys, unicodedata

SCRIPTS = {'Beng': ('bnwiki', 'Bengali Wikipedia', '\u0995-\u09B9', '\u09BC', '\u09CD', '\u09B0', '\u09AF', '\u0980-\u09FF'),
           'Deva': ('hiwiki', 'Hindi Wikipedia', '\u0915-\u0939', '\u093C', '\u094D', '\u0930', '\u092F', '\u0900-\u097F')}
MOST = 32 * 1024 * 1024  # what one stream may come to: a hundred pages are far less


def streams(path):
    data = open(path, 'rb').read(); at = [m.start() for m in re.finditer(rb'BZh[1-9]1AY&SY', data)]
    for a, b in zip(at, at[1:]):  # (the last one is cut off)
        try: yield bz2.BZ2Decompressor().decompress(data[a:b], MOST).decode('utf-8', 'ignore')
        except (OSError, EOFError): continue


def pages(path, source):
    for xml in streams(path):
        for page in re.findall(r'<page>(.*?)</page>', xml, re.S):
            ns = re.search(r'<ns>(\d+)</ns>', page); text = re.search(r'<text[^>]*>(.*?)</text>', page, re.S)
            if not text or not ns or ns.group(1) != ('104' if source else '0') or '<redirect' in page: continue
            t = html.unescape(text.group(1))
            if source and not re.search(r'pagequality level="[34]"', t): continue  # (read against the print by people)
            yield t


def plain(t):
    t = re.sub(r'<!--.*?-->', ' ', t, flags=re.S)
    t = re.sub(r'<(ref|math|gallery|syntaxhighlight|timeline|chem|score|noinclude|nowiki|pre|code)\b[^>]*?/>', ' ', t, flags=re.I)
    t = re.sub(r'<(ref|math|gallery|syntaxhighlight|timeline|chem|score|noinclude|nowiki|pre|code)\b.*?</\1>', ' ', t, flags=re.S | re.I)
    for shape in (r'\{\{[^{}]*\}\}', r'\{\|(?:(?!\{\|).)*?\|\}'):
        for _ in range(12):
            t, n = re.subn(shape, ' ', t, flags=re.S)
            if not n: break
    t = re.sub(r'\[\[[^\[\]|]*:[^\[\]]*(?:\[\[[^\[\]]*\]\][^\[\]]*)*\]\]', ' ', t)  # files, categories, other languages
    t = re.sub(r'\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]', r'\1', t)
    t = re.sub(r'\[?https?://\S+', ' ', t); return re.sub(r'<[^>]*>', ' ', t)


def count(folder, prefix, cons, nukta, virama, ra, ya, block, source=False):
    # (the ra and wa of Assamese are left out of the Bengali count: the few there are stand in quotations)
    letter = f'[{cons}]{nukta}?'; join = re.compile(f'(?:{ra}\u200D{virama}{ya}{nukta}?|{letter}{virama}(?![\u200C\u200D])(?={letter}){letter})(?:{virama}(?![\u200C\u200D]){letter})*')
    seen = set(); out = collections.Counter(); words = letters = articles = 0
    for path in sorted(glob.glob(os.path.join(folder, f'{prefix}-*.bin'))):
        for t in pages(path, source):
            articles += 1
            for line in plain(t).split('\n'):
                line = unicodedata.normalize('NFC', line); n = len(re.findall(f'[{block}]', line))
                if n < 20 or n < 0.5 * len(re.sub(r'\s', '', line)): continue
                key = hashlib.blake2b(re.sub(r'\W|\d', '', line).encode(), digest_size=8).digest()
                if key in seen: continue
                seen.add(key); letters += n; words += len(re.findall(f'[{block}\u200C\u200D]+', line)); out.update(join.findall(line))
    return out, {'articles': articles, 'words': words, 'conjuncts': sum(out.values()), 'kinds': len(out)}


def main():
    folder, date, to = sys.argv[1:4]; data = {}; report = {}
    for script, (prefix, name, *letters) in SCRIPTS.items():
        c, about = count(folder, prefix, *letters)
        if not c: continue
        # the ones that make up 99.8 per cent: behind them stand slips of the pen and words of other languages
        most = c.most_common(); kept = []; upto = 0
        for text, n in most:
            if upto >= 0.998 * about['conjuncts']: break
            kept.append((text, n)); upto += n
        data[script] = {'source': name, 'url': f'https://dumps.wikimedia.org/{prefix}/', 'date': date, 'licence': 'CC BY-SA 4.0', **about, 'counts': ' '.join(f'{t} {n}' for t, n in kept)}
        report[script] = (about, kept)
    c, old = count(folder, 'bnwikisource', *SCRIPTS['Beng'][2:], source=True)
    json.dump(data, open(to, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1); open(to, 'a', newline='\n').write('\n')
    for script, (about, kept) in report.items():
        total = about['conjuncts']; print(script, about, 'kept', len(kept))
        for n in (20, 50, 100, 150, 200, 300): print(f'  first {n}: {100 * sum(x for _, x in kept[:n]) / total:.1f}%', f'(in older print {100 * sum(c[t] for t, _ in kept[:n]) / sum(c.values()):.1f}%)' if script == 'Beng' and c else '')
    print('older print', old)


main()
