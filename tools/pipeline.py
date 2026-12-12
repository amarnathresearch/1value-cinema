#!/usr/bin/env python3
"""1value Cinema update pipeline: intake -> review queue -> publish.

Nothing is published automatically. The tool assists with extraction,
entity matching and duplicate detection; an editor decides.

  intake  <candidates.json>   add discovered articles to data/review_queue.json
  queue                       list items waiting for review
  publish <queue_id> --label <verification_label> --category <category>
          [--headline ...] [--summary ...] [--event-date YYYY-MM-DD]
                              move an approved item into updates.json + sources.json
  reject  <queue_id> --reason "..."
  add-ratings <session.json>  import an analyst's rating session exported from rate.html

candidates.json is a list of objects:
  {"url", "publisher", "article_title", "publication_date", "text",
   "event_date" (optional), "source_type" (optional), "derived_from" (optional)}
"""
import argparse, datetime as dt, difflib, json, re, sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
TODAY = dt.date.today().isoformat()
MONEY = re.compile(r"(?:₹|Rs\.?\s?|INR\s?)\s?([\d,]+(?:\.\d+)?)\s*(crore|cr|lakh)", re.I)

def load(name, default=None):
    p = DATA / f"{name}.json"
    if not p.exists(): return default
    return json.loads(p.read_text(encoding="utf-8"))

def save(name, obj):
    (DATA / f"{name}.json").write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def norm(s): return re.sub(r"[^a-z0-9 ]", "", s.lower())

def match_films(text, films):
    t = norm(text); hits = []
    for f in films:
        for name in [f["title"]] + f.get("alternative_titles", []):
            n = norm(name)
            if len(n) >= 4 and re.search(rf"\b{re.escape(n)}\b", t):
                hits.append(f["film_id"]); break
    return hits

def match_people(text, people):
    t = norm(text)
    return [p["person_id"] for p in people if re.search(rf"\b{re.escape(norm(p['name']))}s?\b", t)]

def amounts(text):
    out = []
    for num, unit in MONEY.findall(text):
        v = float(num.replace(",", ""))
        out.append({"amount": v / 100 if unit.lower() == "lakh" else v, "unit": "crore", "currency": "INR"})
    return out

def intake(path):
    cands = json.loads(Path(path).read_text(encoding="utf-8"))
    films, people = load("films"), load("people")
    sources, updates, fin = load("sources"), load("updates"), load("financial_records")
    queue = load("review_queue", [])
    known_urls = {s["original_url"] for s in sources} | {q["candidate"]["url"] for q in queue}
    next_n = 1 + max([int(q["queue_id"][1:]) for q in queue] or [0])
    added = 0
    for c in cands:
        flags = []
        if c["url"] in known_urls:
            print(f"skip (already a source or queued): {c['url']}"); continue
        text = f"{c.get('article_title','')} {c.get('text','')}"
        f_ids, p_ids = match_films(text, films), match_people(text, people)
        if not f_ids: flags.append("no-film-match: create or link a film record before publishing")
        # Repeat-report detection: same film, similar headline, or same event date
        for u in updates:
            if set(u["film_ids"]) & set(f_ids):
                ratio = difflib.SequenceMatcher(None, norm(u["headline"]), norm(c.get("article_title", ""))).ratio()
                same_day = c.get("event_date") and c["event_date"] == u["event_date"]
                if ratio > 0.6 or same_day:
                    why = f"headline similarity {ratio:.2f}" + (", same event date" if same_day else "")
                    flags.append(f"possible-repeat-of:{u['update_id']} ({why}) - if it is the same development, attach as an extra source instead of a new update")
        if c.get("derived_from"):
            flags.append(f"derived-from:{c['derived_from']} - does not count as independent corroboration")
        # Figure conflicts against stored financial records for the same film
        found = amounts(text)
        for a in found:
            for r in fin:
                if r["film_id"] in f_ids and abs(r["amount"] - a["amount"]) / max(r["amount"], 1) < 0.25 and r["amount"] != a["amount"]:
                    flags.append(f"figure-near-but-different: ₹{a['amount']} cr vs {r['financial_record_id']} ₹{r['amount']} cr - check scope (gross/net, day) before treating as a conflict")
        queue.append({
            "queue_id": f"q{next_n:04d}", "status": "pending_review", "received": TODAY,
            "candidate": c, "matched_film_ids": f_ids, "matched_person_ids": p_ids,
            "extracted_amounts": found, "flags": flags,
            "suggested_label": "unverified"
        })
        next_n += 1; added += 1; known_urls.add(c["url"])
    save("review_queue", queue)
    print(f"queued {added} item(s); {sum(1 for q in queue if q['status']=='pending_review')} pending review")

def show_queue():
    for q in load("review_queue", []):
        if q["status"] != "pending_review": continue
        c = q["candidate"]
        print(f"{q['queue_id']}  {c.get('publication_date','?')}  {c['publisher']}: {c.get('article_title','')}")
        print(f"        films={q['matched_film_ids']} people={q['matched_person_ids']}")
        for f in q["flags"]: print(f"        ! {f}")

def publish(args):
    tax = load("taxonomy")
    if args.label not in tax["verification_labels"]: sys.exit(f"label must be one of {list(tax['verification_labels'])}")
    if args.category not in tax["categories"]: sys.exit(f"category must be one of {list(tax['categories'])}")
    queue, sources, updates, corr = load("review_queue", []), load("sources"), load("updates"), load("corrections")
    q = next((x for x in queue if x["queue_id"] == args.queue_id), None)
    if not q or q["status"] != "pending_review": sys.exit("no such pending item")
    if not q["matched_film_ids"]: sys.exit("item has no linked film; add the film record first")
    c = q["candidate"]
    sid = f"s{1 + max(int(s['source_id'][1:]) for s in sources):02d}"
    sources.append({"source_id": sid, "publisher": c["publisher"], "article_title": c.get("article_title", ""),
                    "original_url": c["url"], "publication_date": c.get("publication_date"),
                    "date_precision": "exact" if c.get("publication_date") else "unknown",
                    "source_type": c.get("source_type", "news website"), "access_date": TODAY,
                    "derived_from": c.get("derived_from")})
    uid = f"u{1 + max(int(u['update_id'][1:]) for u in updates):03d}"
    updates.append({"update_id": uid, "headline": args.headline or c.get("article_title", ""),
                    "summary": args.summary or "", "event_date": args.event_date or c.get("event_date") or c.get("publication_date"),
                    "publication_date": c.get("publication_date"), "category": args.category,
                    "film_ids": q["matched_film_ids"], "person_ids": q["matched_person_ids"], "source_ids": [sid],
                    "verification_status": args.label, "created_at": TODAY, "updated_at": TODAY})
    q["status"], q["published_as"] = "published", uid
    corr.append({"correction_id": f"c{len(corr)+1:03d}", "date": TODAY, "entity_type": "update", "entity_id": uid,
                 "kind": "published", "description": f"Published from review queue {q['queue_id']} with label '{args.label}'."})
    save("sources", sources); save("updates", updates); save("review_queue", queue); save("corrections", corr)
    print(f"published {uid} (source {sid}). Run tools/validate.py, then commit.")

def reject(args):
    queue = load("review_queue", [])
    for q in queue:
        if q["queue_id"] == args.queue_id:
            q["status"], q["rejected_reason"] = "rejected", args.reason
    save("review_queue", queue); print("rejected")

def add_ratings(path):
    sess = json.loads(Path(path).read_text(encoding="utf-8"))
    tax, films, ratings, corr = load("taxonomy"), load("films"), load("ratings", []), load("corrections")
    if sess["film_id"] not in {f["film_id"] for f in films}: sys.exit("unknown film")
    if any(r["session_id"] == sess["session_id"] for r in ratings): sys.exit("this session is already imported")
    for sc in sess["scores"]:
        if sc["dimension"] not in tax["rating_dimensions"]: sys.exit(f"unknown dimension {sc['dimension']}")
        if not isinstance(sc["score"], int) or not 0 <= sc["score"] <= 5: sys.exit(f"bad score for {sc['dimension']}")
        if not sc.get("evidence"): sys.exit(f"{sc['dimension']} has no evidence")
    ratings.append(sess)
    corr.append({"correction_id": f"c{len(corr)+1:03d}", "date": TODAY, "entity_type": "rating", "entity_id": sess["session_id"],
                 "kind": "published", "description": f"Rating session by {sess['rater']} for {sess['film_id']} ({len(sess['scores'])} dimensions)."})
    save("ratings", ratings); save("corrections", corr)
    print(f"imported {sess['session_id']}. Run tools/validate.py, then commit.")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("intake"); a.add_argument("path")
    sub.add_parser("queue")
    p = sub.add_parser("publish"); p.add_argument("queue_id"); p.add_argument("--label", required=True)
    p.add_argument("--category", required=True); p.add_argument("--headline"); p.add_argument("--summary"); p.add_argument("--event-date")
    r = sub.add_parser("reject"); r.add_argument("queue_id"); r.add_argument("--reason", required=True)
    ar = sub.add_parser("add-ratings"); ar.add_argument("path")
    args = ap.parse_args()
    {"intake": lambda: intake(args.path), "queue": show_queue,
     "publish": lambda: publish(args), "reject": lambda: reject(args), "add-ratings": lambda: add_ratings(args.path)}[args.cmd]()
