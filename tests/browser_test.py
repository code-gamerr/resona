import asyncio, json, os, sys, wave, tempfile
from pathlib import Path
from playwright.async_api import async_playwright

URL=sys.argv[1] if len(sys.argv)>1 else "http://localhost:8765/"
REPO=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get("RESONA_TEST_OUTPUT") or tempfile.mkdtemp(prefix="resona-test-"))
(OUT/"screenshots").mkdir(parents=True,exist_ok=True)
async def main():
 errors=[]; results=[]
 def ok(name): 
  results.append(name); print("PASS",name,flush=True)
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None,args=["--no-sandbox","--autoplay-policy=no-user-gesture-required"])
  context=await browser.new_context(viewport={"width":1440,"height":1000},accept_downloads=True,permissions=["clipboard-read","clipboard-write"])
  page=await context.new_page()
  page.on("pageerror",lambda e:errors.append(str(e)))
  page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
  await page.add_init_script("""
   window.__osc=0;
   const Orig=window.AudioContext;
   if(Orig){const old=Orig.prototype.createOscillator;Orig.prototype.createOscillator=function(){window.__osc++;return old.call(this)}}
  """)
  await page.goto(URL)
  await page.wait_for_selector("body[data-ready=true]")
  assert await page.locator(".art-card").count()==12
  ok("loads gallery")
  await page.screenshot(path=str(OUT/"screenshots/01-explorer.png"))
  await page.click("#playBtn")
  await page.wait_for_timeout(700)
  assert await page.locator("#playBtn").get_attribute("aria-label")=="Stop artwork sound"
  assert await page.evaluate("window.__osc")>16
  await page.click("#playBtn");ok("plays and stops synthesized audio")
  await page.focus("#artCanvas");await page.keyboard.press("ArrowLeft")
  assert await page.locator("#cellPosition").inner_text()=="8 / 4"
  ok("keyboard exploration")
  for view in ["contour","relief","vision","original"]:
   await page.click(f'[data-view="{view}"]')
   assert await page.locator(f'[data-view="{view}"]').get_attribute("aria-pressed")=="true"
   if view in ["contour","relief"]:
    await page.locator("#explore .exhibit").screenshot(path=str(OUT/f"screenshots/{view}.png"))
  for mode in ["simulate","enhance"]:
   await page.click('[data-view="vision"]');await page.select_option("#visionMode",mode)
  await page.click('[data-view="original"]');ok("all artwork views")
  dl=OUT/"test-downloads";dl.mkdir(exist_ok=True)
  for typ in ["wav","midi","stl","svg","png","txt"]:
   async with page.expect_download(timeout=30000) as info:
    await page.click(f'[data-export="{typ}"]')
   d=await info.value;path=dl/d.suggested_filename;await d.save_as(path)
   assert path.stat().st_size>100
  with wave.open(str(next(dl.glob("*.wav")))) as w:
   import array
   frames=w.readframes(w.getnframes())
   assert w.getnchannels()==2 and any(abs(v)>500 for v in array.array('h',frames))
  ok("six exports, including non-silent stereo WAV")
  await page.click("#saveBtn");await page.select_option("#filter","saved")
  assert await page.locator(".art-card").count()==1
  await page.reload();await page.wait_for_selector("body[data-ready=true]")
  assert await page.locator("#saveBtn").get_attribute("aria-pressed")=="true"
  await page.click("#saveBtn");ok("favorites persist")
  await page.fill("#search","Hokusai");assert await page.locator(".art-card").count()==2
  await page.locator(".art-card").first.click()
  await page.wait_for_function("document.querySelector('#artArtist').textContent.includes('Hokusai')")
  await page.fill("#search","zzzzzz");assert await page.locator(".empty").count()==1
  await page.fill("#search","");await page.select_option("#sort","similar")
  await page.click("#moreBtn");assert await page.locator(".art-card").count()==24
  ok("search, selection, sorting and pagination")
  uploaded=str(REPO/"assets/art/111654.jpg")
  await page.set_input_files("#upload",uploaded)
  await page.wait_for_function("document.querySelector('#artTitle').textContent==='111654'")
  assert await page.locator("#sourceLink").is_hidden()
  await page.set_input_files("#upload",{"name":"bad.txt","mimeType":"text/plain","buffer":b"bad"})
  assert "PNG" in await page.locator("#notice").inner_text()
  ok("local upload and invalid file rejection")
  await page.goto(URL+"#art=111654")
  await page.wait_for_function("document.querySelector('#artArtist').textContent.includes('Hokusai')")
  ok("direct artwork link")
  await page.click("#studioTrace")
  c=page.locator("#studioCanvas");await c.scroll_into_view_if_needed()
  box=await c.bounding_box()
  before=await c.evaluate("c=>c.toDataURL()")
  await page.mouse.move(box["x"]+box["width"]*.2,box["y"]+box["height"]*.5)
  await page.mouse.down()
  await page.mouse.move(box["x"]+box["width"]*.7,box["y"]+box["height"]*.4,steps=12)
  await page.mouse.up()
  after=await c.evaluate("c=>c.toDataURL()");assert before!=after
  await page.click("#studioUndo");assert before==await c.evaluate("c=>c.toDataURL()")
  await c.focus();await page.keyboard.press("Enter");await page.keyboard.press("Shift+ArrowRight")
  assert before!=await c.evaluate("c=>c.toDataURL()")
  await page.locator("#studio").screenshot(path=str(OUT/"screenshots/studio.png"))
  await page.click("#studioExplore")
  await page.wait_for_function("document.querySelector('#artTitle').textContent==='My studio creation'")
  ok("studio tracing, pointer and keyboard painting, undo, exploration")
  await page.click("#quizPlay");await page.click('[data-answer="top"]')
  assert "The note came from" in await page.locator("#quizResult").inner_text()
  await page.click("#contrastBtn");assert await page.locator("body").evaluate("b=>b.classList.contains('high-contrast')")
  await page.click("#contrastBtn");ok("listening practice and high contrast")
  data=json.loads((REPO/"data/artworks.json").read_text())["artworks"]
  statuses=await page.evaluate("""async images=>await Promise.all(images.map(async src=>{const r=await fetch(src);return r.status}))""",[a["image"] for a in data])
  assert all(s==200 for s in statuses);ok("all 35 artwork images available")
  await page.goto(URL+"#art=125249");await page.reload();await page.wait_for_selector("body[data-ready=true]")
  for width in [390,768,1440]:
   await page.set_viewport_size({"width":width,"height":844 if width==390 else 1000})
   await page.wait_for_timeout(250)
   overflow=await page.evaluate("document.documentElement.scrollWidth-window.innerWidth")
   assert overflow<=1,(width,overflow)
   if width==390:await page.screenshot(path=str(OUT/"screenshots/mobile.png"),full_page=True)
  ok("responsive layouts at 390, 768 and 1440 px")
  await browser.close()
 assert not errors,errors
 name="live-tests.json" if URL.startswith("https:") else "browser-tests.json"
 (OUT/name).write_text(json.dumps({"url":URL,"passed":results,"errors":errors},indent=2))
 print("ALL PASSED",len(results))
asyncio.run(main())

