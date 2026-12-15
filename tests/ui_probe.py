"""Bilingual end-to-end UI checks against a local static server.

Functional checks run with the service worker blocked so a stale cache can never
hide a code change; installability and offline are checked in their own context.

Usage: python tests/ui_probe.py   (server must be running, see README)
"""
from playwright.sync_api import sync_playwright
import json, os, re

URL = os.environ.get("SM_URL", "http://localhost:8137/index.html")
OUT = os.environ.get("SM_SHOTS", "/downloads/shots/")
os.makedirs(OUT, exist_ok=True)
checks, errors = [], []

def ok(name, cond, detail=None):
    checks.append({"check": name, "pass": bool(cond), "detail": detail})

def ready(pg):
    pg.wait_for_selector(".chip", timeout=15000)
    pg.wait_for_function("window.__smReady === true", timeout=10000)
    pg.wait_for_timeout(300)

AR_NAMES = ["نزلة برد", "إنفلونزا", "التهاب", "ارتجاع", "صداع", "أنيميا", "ربو"]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True, service_workers="block")
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL, wait_until="networkidle")
    ready(pg)

    # ---------- English ----------
    ok("html lang is en", pg.eval_on_selector("html", "e => e.lang") == "en")
    ok("html dir is ltr", pg.eval_on_selector("html", "e => e.dir") == "ltr")
    ok("form says make one up", "Make one up" in pg.inner_text('[data-view="form"] .hint'))
    pg.screenshot(path=OUT+"01-form-mobile-en.png", full_page=True)

    pg.click('button[data-example="cold"]')
    pg.wait_for_timeout(250)
    ok("score disabled before confirmation (en)", pg.is_disabled("#matchBtn"))
    pg.eval_on_selector("#gateBtn", "e => e.click()")
    pg.wait_for_timeout(250)
    ok("score enabled after confirmation (en)", not pg.is_disabled("#matchBtn"))
    ok("cta is plain wording", pg.inner_text("#matchBtn").strip() == "Score this example", pg.inner_text("#matchBtn"))
    pg.click("#matchBtn")
    pg.wait_for_selector('[data-view="results"]:not([hidden])', timeout=5000)
    pg.wait_for_timeout(1200)
    ok("results open (en)", pg.is_visible('[data-view="results"]'))
    en_top = pg.inner_text("#topName")
    en_score = pg.inner_text("#topScore").strip()
    ok("closest match named first (en)", len(en_top) > 2, en_top)
    ok("top score is latin digits (en)", en_score.isdigit() or en_score == "<1", en_score)
    ok("kicker says closest match (en)", "closest match" in pg.inner_text("#topKicker").lower(), pg.inner_text("#topKicker"))
    ok("score label sits under the number (en)", "match score" in pg.inner_text(".top-score-label").lower(), pg.inner_text(".top-score-label"))
    ok("note says not a chance of illness (en)", "not the chance" in pg.inner_text(".top-note"))
    ok("four other possibilities listed (en)", pg.eval_on_selector_all("#resultsList .result", "e => e.length") == 4)
    ok("others start at rank 2 (en)", pg.inner_text("#resultsList .result:first-child .rank").strip() == "2")
    ok("explanation follows the list (en)",
       pg.eval_on_selector("#resultsExplain", "e => e.getBoundingClientRect().top") >
       pg.eval_on_selector("#resultsList", "e => e.getBoundingClientRect().top"))
    pg.screenshot(path=OUT+"02-results-mobile-en.png", full_page=True)

    # ---------- switch to Arabic mid-case, state must survive ----------
    pg.click("#langBtn")
    pg.wait_for_timeout(400)
    ok("html lang is ar after switch", pg.eval_on_selector("html", "e => e.lang") == "ar")
    ok("html dir is rtl after switch", pg.eval_on_selector("html", "e => e.dir") == "rtl")
    ok("still on results view after switch", pg.is_visible('[data-view="results"]'))
    ar_top = pg.inner_text("#topName")
    ok("closest match translated (ar)", "نزلة برد" in ar_top, ar_top)
    ok("ar kicker", "أقرب حالة" in pg.inner_text("#topKicker"), pg.inner_text("#topKicker"))
    ok("ar score label", "درجة تطابق" in pg.inner_text(".top-score-label"))
    ok("ar note says not a chance of illness", "مش احتمال" in pg.inner_text(".top-note"))
    ok("ar others heading", "احتمالات تانية" in pg.inner_text("#otherTitle"))
    ar_list = pg.inner_text("#resultsList")
    ok("other condition names translated (ar)", any(n in ar_list for n in AR_NAMES), ar_list[:80])
    results_text = pg.inner_text('[data-view="results"]')
    ok("no arabic-indic digits on results", not re.search("[٠-٩]", results_text))
    pg.screenshot(path=OUT+"03-results-mobile-ar.png", full_page=True)

    pg.click('[data-view="results"] [data-back]')
    pg.wait_for_timeout(350)
    badge = pg.inner_text("#countBadge").strip()
    ok("selected symptoms survive the switch", badge.startswith("5") or badge.startswith("٥"), badge)
    ok("gate state survives the switch", not pg.is_disabled("#matchBtn"))
    ok("symptom labels translated", "كحة" in pg.inner_text("#symptomGroups"))
    ok("ar step1 title is plain", "مثال للتجربة" in pg.inner_text('[data-view="form"]'))
    pg.screenshot(path=OUT+"04-form-mobile-ar.png", full_page=True)

    # search in Arabic
    pg.fill("#searchInput", "كحة")
    pg.wait_for_timeout(300)
    visible = pg.eval_on_selector_all('#symptomGroups .chip', "els => els.filter(e => e.style.display !== 'none').length")
    ok("Arabic search filters chips", 0 < visible < 96, visible)
    pg.fill("#searchInput", "")
    pg.wait_for_timeout(200)

    # ---------- Arabic emergency gate ----------
    pg.eval_on_selector('#redFlagList .redflag[data-flag="chest"]', "e => e.click()")
    pg.wait_for_timeout(300)
    ok("Arabic urgent CTA label", "عاجلة" in pg.inner_text("#matchBtn"), pg.inner_text("#matchBtn"))
    pg.click("#matchBtn")
    pg.wait_for_selector('[data-view="emergency"]:not([hidden])', timeout=5000)
    pg.wait_for_timeout(900)
    ok("Arabic emergency view", "علامة خطر" in pg.inner_text('[data-view="emergency"] .view-title'))
    ok("Arabic emergency text is generic", "رقم الطوارئ" in pg.inner_text('[data-view="emergency"]'))
    pg.screenshot(path=OUT+"05-emergency-mobile-ar.png", full_page=True)

    # ---------- Arabic install help + about ----------
    pg.click('[data-view="emergency"] [data-back]')
    pg.wait_for_timeout(250)
    pg.evaluate("window.scrollTo(0,0)")
    pg.click("#installBtn")
    pg.wait_for_timeout(400)
    ok("Arabic install sheet", "ثبّت" in pg.inner_text("#sheetTitle"))
    pg.screenshot(path=OUT+"06-install-mobile-ar.png")
    pg.click("#sheetClose")
    pg.click("#aboutBtn")
    pg.wait_for_timeout(400)
    about_text = pg.inner_text("#sheetBody")
    ok("Arabic about sheet", "البيانات" in about_text)
    ok("about states translation is not clinically reviewed", "مراجَعة طبياً" in about_text)
    pg.screenshot(path=OUT+"07-about-mobile-ar.png")
    pg.click("#sheetClose")

    # ---------- back to English, abstain path ----------
    pg.click("#langBtn")
    pg.wait_for_timeout(350)
    pg.eval_on_selector('#redFlagList .redflag[data-flag="chest"]', "e => e.click()")
    pg.wait_for_timeout(200)
    codes = list(dict.fromkeys(pg.eval_on_selector_all('#symptomGroups .chip[aria-pressed="true"]', "els => els.map(e => e.dataset.code)")))
    pg.evaluate("""(codes) => { codes.forEach((c) => { const el = document.querySelector('#symptomGroups .chip[data-code="' + c + '"]'); if (el) el.click(); }); }""", codes[1:])
    pg.click("#matchBtn")
    pg.wait_for_selector('[data-view="abstain"]:not([hidden])', timeout=5000)
    pg.wait_for_timeout(900)
    ok("abstain on one symptom (en)", "at least 2" in pg.inner_text("#abstainReason"))
    pg.screenshot(path=OUT+"08-abstain-mobile-en.png", full_page=True)

    # ---------- narrow phone widths: no horizontal overflow ----------
    for w in (390, 320):
        c4 = b.new_context(viewport={"width":w,"height":760}, is_mobile=True, has_touch=True, service_workers="block")
        p4 = c4.new_page()
        p4.goto(URL, wait_until="networkidle")
        ready(p4)
        p4.click("#langBtn"); p4.wait_for_timeout(300)
        p4.click('button[data-example="cold"]')
        p4.eval_on_selector("#gateBtn", "e => e.click()")
        p4.click("#matchBtn"); p4.wait_for_timeout(900)
        over = p4.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
        ok("no horizontal overflow at %dpx (ar results)" % w, over["sw"] <= over["cw"] + 1, over)
        p4.screenshot(path=OUT+"10-results-ar-%d.png" % w, full_page=True)
        c4.close()

    # ---------- desktop ----------
    ctx2 = b.new_context(viewport={"width":1280,"height":900}, service_workers="block")
    pg2 = ctx2.new_page()
    pg2.goto(URL, wait_until="networkidle")
    ready(pg2)
    pg2.click("#langBtn")
    pg2.wait_for_timeout(300)
    pg2.click('button[data-example="chest"]')
    pg2.eval_on_selector("#gateBtn", "e => e.click()")
    pg2.click("#matchBtn")
    pg2.wait_for_selector('[data-view="results"]:not([hidden])')
    pg2.wait_for_timeout(800)
    pg2.screenshot(path=OUT+"09-results-desktop-ar.png", full_page=True)

    # ---------- installability / service worker / offline ----------
    ctx3 = b.new_context(viewport={"width":390,"height":844})
    pg3 = ctx3.new_page()
    pg3.goto(URL, wait_until="networkidle")
    ready(pg3)
    cdp = ctx3.new_cdp_session(pg3)
    manifest = cdp.send("Page.getAppManifest")
    inst = cdp.send("Page.getInstallabilityErrors")
    ok("manifest parses with no errors", not manifest.get("errors"), manifest.get("errors"))
    ok("no installability errors", not inst.get("installabilityErrors"), inst.get("installabilityErrors"))
    sw = pg3.evaluate("async () => { if (!navigator.serviceWorker) return 'no sw'; const r = await navigator.serviceWorker.ready; return r.active ? r.active.state : 'no active'; }")
    ok("service worker active", sw == "activated", sw)
    pg3.wait_for_timeout(900)
    ctx3.set_offline(True)
    pg3.reload(wait_until="domcontentloaded")
    pg3.wait_for_timeout(1500)
    ok("works offline after reload", pg3.eval_on_selector_all(".chip", "els => els.length") > 0)
    pg3.click('button[data-example="cold"]')
    pg3.eval_on_selector("#gateBtn", "e => e.click()")
    pg3.click("#matchBtn")
    pg3.wait_for_timeout(900)
    ok("scores offline", len(pg3.inner_text("#topName")) > 2, pg3.inner_text("#topName"))
    ctx3.set_offline(False)
    b.close()

print(json.dumps({"checks": checks, "failed": [c["check"] for c in checks if not c["pass"]],
                  "en_top": en_top, "en_score": en_score, "ar_top": ar_top,
                  "console_errors": errors[:8]}, indent=1, ensure_ascii=False))
