from pathlib import Path
import hashlib,base64,json
root=Path('site')
manifest={}
for f in sorted(root.rglob('*')):
 if not f.is_file() or f.name in ('.gitignore','_headers','_redirects','.assetsignore'): continue
 if f.is_symlink(): raise RuntimeError('symlink refused')
 rel='/'+f.relative_to(root).as_posix()
 b=f.read_bytes()
 if len(b)>25*1024*1024: raise RuntimeError('Cloudflare per-file cap exceeded: '+rel)
 # Workers assets content address includes extension, as required by upload API.
 h=hashlib.sha256(base64.b64encode(b)+f.suffix[1:].encode()).hexdigest()[:32]
 manifest[rel]={'hash':h,'size':len(b)}
Path('cloudflare/asset-manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
print(len(manifest),sum(x['size'] for x in manifest.values()))
