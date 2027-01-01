
#!/usr/bin/env python3
"""Download CC0 paintings and metadata from the Cleveland Museum of Art Open Access API."""
import concurrent.futures, io, json, re, html, hashlib, urllib.request, urllib.parse
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from sklearn.cluster import KMeans

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://openaccess-api.clevelandart.org/api/artworks/"
QUERIES = ["Monet", "Hokusai", "Hiroshige", "India", "Morisot", "Cassatt", "Pissarro",
           "Munch", "Sisley", "Cézanne", "Maurice Prendergast", "Hasui", "China landscape",
           "Renoir", "Turner", "Winslow Homer", "Van Gogh", "Mughal", "Japan flowers", "O'Keeffe"]

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Resona-open-art/1.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()

def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", " ", s or ""))).strip()

def search(q):
    fields = "id,accession_number,title,creators,creation_date,creation_date_earliest,url,share_license_status,type,description,images,culture,technique,department"
    params = urllib.parse.urlencode(dict(q=q, cc0=1, has_image=1, limit=8, fields=fields))
    try:
        data = json.loads(get(BASE + "?" + params)).get("data", [])
    except Exception as e:
        print("search failed", q, e)
        return []
    out = []
    for a in data:
        if a.get("share_license_status") != "CC0" or str(a.get("id")) == "151336": continue
        if a.get("type") not in ("Painting", "Print"): continue
        if not (a.get("images") or {}).get("web"): continue
        out.append(a)
        if len(out) == 2: break
    return out

def color_name(rgb):
    import colorsys
    r,g,b=[c/255 for c in rgb]
    h,l,s=colorsys.rgb_to_hls(r,g,b)
    mx,mn=max(r,g,b),min(r,g,b)
    if l<.13: return "near-black"
    if l>.9 and mx-mn<.16: return "off-white"
    if mx-mn<.09: return "gray"
    hue=h*360
    if hue<15 or hue>=345: n="red"
    elif hue<40: n="brown" if l<.42 else "orange"
    elif hue<68: n="ochre" if l<.45 else "yellow"
    elif hue<165: n="green"
    elif hue<195: n="teal"
    elif hue<255: n="blue"
    elif hue<290: n="purple"
    else: n="pink"
    if n not in ("brown","ochre"):
        if l<.28: return "dark "+n
        if l>.75: return "pale "+n
    return n

def hexs(rgb): return "#"+"".join(f"{int(round(c)):02x}" for c in rgb)

def build(a):
    src=a["images"]["web"]["url"]
    raw=get(src)
    im=Image.open(io.BytesIO(raw)).convert("RGB")
    im.thumbnail((1100,1100),Image.Resampling.LANCZOS)
    path=ROOT/"assets"/"art"/f'{a["id"]}.jpg'
    im.save(path,"JPEG",quality=84,optimize=True)
    small=im.resize((96,96))
    px=np.asarray(small,dtype=float)
    km=KMeans(n_clusters=5,n_init=4,random_state=0).fit(px.reshape(-1,3))
    counts=np.bincount(km.labels_,minlength=5)
    palette=[]
    for k in np.argsort(-counts):
        c=km.cluster_centers_[k]
        palette.append({"hex":hexs(c),"name":color_name(c),"share":round(float(counts[k]/9216),4)})
    lum=(px/255)@np.array([.2126,.7152,.0722])
    gy,gx=np.gradient(lum)
    edge=np.hypot(gx,gy)
    creators=a.get("creators") or []
    artist=", ".join(c.get("name") or c.get("description","") for c in creators if c.get("name") or c.get("description"))
    culture=", ".join(a.get("culture") or [])
    desc=clean(a.get("description"))
    if len(desc)>700:
        cut=desc[:700]
        end=max(cut.rfind(". "),cut.rfind("。"))
        desc=cut[:end+1] if end>200 else cut.rsplit(" ",1)[0]+"…"
    return {
      "id":str(a["id"]),"title":clean(a.get("title")),"artist":clean(artist) or "Artist not recorded",
      "date":clean(a.get("creation_date")),"year":a.get("creation_date_earliest"),
      "culture":culture,"medium":clean(a.get("technique")),"type":a.get("type"),
      "description":desc,"image":f'assets/art/{a["id"]}.jpg',"width":im.width,"height":im.height,
      "source":a.get("url"),"imageSource":src,"license":"CC0 1.0","museum":"Cleveland Museum of Art",
      "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"sourceSha256":hashlib.sha256(raw).hexdigest(),
      "palette":palette,"brightness":round(float(lum.mean()),4),"contrast":round(float(lum.std()),4),
      "detail":round(float(edge.mean()),4)
    }

def main():
    (ROOT/"assets"/"art").mkdir(parents=True,exist_ok=True)
    (ROOT/"data").mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        groups=list(ex.map(search,QUERIES))
        seen=set(); chosen=[]
        for g in groups:
            for a in g:
                if a["id"] not in seen:
                    seen.add(a["id"]);chosen.append(a)
        def safe(a):
            try: return build(a)
            except Exception as e:
                print("image failed",a["id"],e);return None
        arts=[a for a in ex.map(safe,chosen) if a]
    (ROOT/"data"/"artworks.json").write_text(json.dumps({"retrieved":"2027-01-01","source":BASE,"artworks":arts},ensure_ascii=False,indent=2))
    for a in arts: print(a["id"],a["title"],"|",a["artist"],"|",a["date"],"|",a["type"])
if __name__=="__main__": main()
