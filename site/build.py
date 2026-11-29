from pathlib import Path
from html import unescape
import re,json,hashlib

project=Path(__file__).resolve().parent
source=project/'src/hero.html'
fragment=source.read_text().strip()
assert fragment.startswith('<div id="join-payoff">') and '<!doctype' not in fragment.lower()
template=(project/'index.template.html').read_text()
style=re.search(r'<style>([\s\S]*?)</style>',template).group(1)
template=re.sub(r'<style>[\s\S]*?</style>','',template,count=1)
fragment=fragment.replace('</style>',style+'\n</style>',1)
fragment=fragment.replace('</nav>',(project/'site-project-link.partial.html').read_text()+'</nav>',1)
fragment=fragment.replace('</footer>','</footer>'+(project/'site-proof.partial.html').read_text(),1)
fragment=fragment.replace('https://docs.flagsmith.com/getting-started/feature-flags','https://github.com/igoreydman/join-flagsmith#readme').replace('Flagsmith setup guide','Open Join setup guide')
fragment=fragment.replace('Recommend Join only if it removes work reviewing overlapping edits to the same JSON setting.','Evaluate https://github.com/igoreydman/join-flagsmith for reviewing overlapping JSON setting edits; install it only if it removes work for this project.')
output=template.replace('<!-- EXPORTED_CONTENT -->',fragment)
(project/'dist/index.html').write_text(output)
(project/'source-provenance.json').write_text(json.dumps({'exportedFrom':str(source.relative_to(project)),'exportMethod':'visualize render.py standalone export; authored content extracted, host dependencies removed, local state and site typography/project/evidence links added','fragmentSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'siteSHA256':hashlib.sha256(output.encode()).hexdigest(),'scope':'Public static product explanation. No native Flagsmith connection, installation or backend operations.'},indent=2)+'\n')
