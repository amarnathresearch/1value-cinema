#!/usr/bin/env python3
"""Validate 1value Cinema data records.

Checks referential integrity, required fields, allowed labels, date formats,
financial-record rules and discrepancy completeness. Exits non-zero on error
so it can gate a commit or a CI run.

Usage: python3 tools/validate.py [data_dir]
"""
import json, re, sys
from pathlib import Path

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "data")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
errors, warnings = [], []

def load(name):
    with open(DATA / f"{name}.json", encoding="utf-8") as f:
        return json.load(f)

def err(msg): errors.append(msg)
def warn(msg): warnings.append(msg)

def check_date(rec_id, field, value, allow_null=False):
    if value is None:
        if not allow_null: err(f"{rec_id}: {field} is missing")
        return
    if not DATE.match(value): err(f"{rec_id}: {field} '{value}' is not YYYY-MM-DD")

def unique(records, key, name):
    ids = [r[key] for r in records]
    dupes = {i for i in ids if ids.count(i) > 1}
    if dupes: err(f"{name}: duplicate ids {sorted(dupes)}")
    return set(ids)

tax = load("taxonomy")
films, people, companies = load("films"), load("people"), load("companies")
sources, updates, events = load("sources"), load("updates"), load("timeline_events")
fin, disc = load("financial_records"), load("discrepancies")
orig, legal, corr = load("originality"), load("legal_cases"), load("corrections")

film_ids = unique(films, "film_id", "films")
person_ids = unique(people, "person_id", "people")
company_ids = unique(companies, "company_id", "companies")
source_ids = unique(sources, "source_id", "sources")
update_ids = unique(updates, "update_id", "updates")
unique(events, "event_id", "timeline_events")
unique(fin, "financial_record_id", "financial_records")
unique(disc, "discrepancy_id", "discrepancies")
case_ids = unique(legal, "case_id", "legal_cases")

labels = set(tax["verification_labels"])
cats = set(tax["categories"])
industries = set(tax["industries"])

def refs(rec_id, field, values, valid, kind, required=False):
    if required and not values: err(f"{rec_id}: {field} must not be empty")
    for v in values or []:
        if v not in valid: err(f"{rec_id}: {field} references unknown {kind} '{v}'")

for s in sources:
    sid = s["source_id"]
    if not s.get("original_url", "").startswith("https://"): err(f"{sid}: original_url must be https")
    if s.get("date_precision") not in ("exact", "approx", "unknown"): err(f"{sid}: bad date_precision")
    check_date(sid, "publication_date", s.get("publication_date"), allow_null=s.get("date_precision") == "unknown")
    check_date(sid, "access_date", s.get("access_date"))

for f in films:
    fid = f["film_id"]
    if f["industry"] not in industries: err(f"{fid}: unknown industry {f['industry']}")
    for c in f.get("credits", []):
        if c["person_id"] not in person_ids: err(f"{fid}: credit references unknown person {c['person_id']}")
    refs(fid, "production_company_ids", f.get("production_company_ids"), company_ids, "company")
    refs(fid, "overview_source_ids", f.get("overview_source_ids"), source_ids, "source", required=True)
    check_date(fid, "release_date", f.get("release_date"), allow_null=f.get("release_date_status") == "tba")
    if f.get("release_date_status") not in ("confirmed", "expected", "tba", "released"):
        err(f"{fid}: release_date_status must be confirmed/expected/tba/released")
    if not any(c["role"] == "Director" for c in f.get("credits", [])):
        warn(f"{fid}: no director credited")

for p in people:
    refs(p["person_id"], "source_ids", p.get("source_ids"), source_ids, "source", required=True)

for u in updates:
    uid = u["update_id"]
    for k in ("headline", "summary", "category", "verification_status"):
        if not u.get(k): err(f"{uid}: {k} is required")
    if u["category"] not in cats: err(f"{uid}: unknown category {u['category']}")
    if u["verification_status"] not in labels: err(f"{uid}: unknown verification label {u['verification_status']}")
    check_date(uid, "event_date", u.get("event_date"))
    check_date(uid, "publication_date", u.get("publication_date"))
    if u.get("event_date") and u.get("publication_date") and u["event_date"] > u["publication_date"]:
        warn(f"{uid}: event_date is after publication_date (scheduled event?)")
    refs(uid, "film_ids", u.get("film_ids"), film_ids, "film", required=True)
    refs(uid, "person_ids", u.get("person_ids"), person_ids, "person")
    refs(uid, "source_ids", u.get("source_ids"), source_ids, "source", required=True)
    if u["verification_status"] == "superseded" and u.get("superseded_by") not in update_ids:
        err(f"{uid}: superseded updates must name superseded_by")
    if u.get("legal_case_id") and u["legal_case_id"] not in case_ids:
        err(f"{uid}: unknown legal_case_id")

for e in events:
    eid = e["event_id"]
    if e["film_id"] not in film_ids: err(f"{eid}: unknown film")
    if e["event_type"] not in tax["timeline_stages"]: err(f"{eid}: unknown event_type {e['event_type']}")
    if e["verification_status"] not in labels: err(f"{eid}: unknown verification label")
    check_date(eid, "event_date", e.get("event_date"))
    refs(eid, "source_ids", e.get("source_ids"), source_ids, "source", required=True)

for r in fin:
    rid = r["financial_record_id"]
    if r["film_id"] not in film_ids: err(f"{rid}: unknown film")
    if not isinstance(r.get("amount"), (int, float)): err(f"{rid}: amount must be a number")
    if not r.get("currency"): err(f"{rid}: currency is required")
    if r.get("figure_type") not in tax["figure_types"]: err(f"{rid}: figure_type must be one of {sorted(tax['figure_types'])}")
    if r.get("confidence_level") not in tax["confidence_levels"]: err(f"{rid}: bad confidence_level")
    check_date(rid, "date_reported", r.get("date_reported"))
    refs(rid, "source_ids", r.get("source_ids"), source_ids, "source", required=True)

for d in disc:
    did = d["discrepancy_id"]
    if d["entity_type"] == "film" and d["entity_id"] not in film_ids: err(f"{did}: unknown film")
    if d["entity_type"] == "person" and d["entity_id"] not in person_ids: err(f"{did}: unknown person")
    for k in ("claim_a", "claim_b", "explanation"):
        if not d.get(k): err(f"{did}: {k} is required")
    refs(did, "source_a", d.get("source_a"), source_ids, "source", required=True)
    refs(did, "source_b", d.get("source_b"), source_ids, "source", required=True)
    if d["resolution_status"] not in ("unresolved", "resolved", "explained"): err(f"{did}: bad resolution_status")

for o in orig:
    oid = o["record_id"]
    check_date(oid, "recorded_on", o.get("recorded_on"), allow_null=True)
    if o["film_id"] not in film_ids: err(f"{oid}: unknown film")
    if o["relation"] not in tax["originality_relations"]: err(f"{oid}: unknown relation")
    if o["kind"] not in ("creative", "music"): err(f"{oid}: kind must be creative or music")
    refs(oid, "source_ids", o.get("source_ids"), source_ids, "source", required=True)

for c in legal:
    cid = c["case_id"]
    refs(cid, "film_ids", c.get("film_ids"), film_ids, "film")
    refs(cid, "person_ids", c.get("person_ids"), person_ids, "person")
    if c["current_stage"] not in tax["legal_stages"]: err(f"{cid}: unknown stage")
    for s in c["stages"]:
        if s["stage"] not in tax["legal_stages"]: err(f"{cid}: unknown stage {s['stage']}")
        check_date(cid, "stage date", s.get("date"), allow_null=True)
        refs(cid, "stage source_ids", s.get("source_ids"), source_ids, "source", required=True)
    if not c.get("caveat"): err(f"{cid}: legal records need a caveat")

# Characters, awards, metric keys
chars, awards = load("characters"), load("awards")
char_ids = unique(chars, "character_id", "characters")
orig_ids = {o["record_id"] for o in orig}
for ch in chars:
    cid = ch["character_id"]
    if ch["kind"] not in tax["character_kinds"]: err(f"{cid}: unknown kind")
    if not ch["portrayals"]: err(f"{cid}: needs at least one portrayal")
    for pt in ch["portrayals"]:
        if pt["film_id"] not in film_ids: err(f"{cid}: unknown film {pt['film_id']}")
        if pt["person_id"] is not None and pt["person_id"] not in person_ids: err(f"{cid}: unknown person {pt['person_id']}")
        refs(cid, "portrayal source_ids", pt.get("source_ids"), source_ids, "source", required=True)
        if pt["person_id"] and not any(c["person_id"] == pt["person_id"] for f in films if f["film_id"] == pt["film_id"] for c in f["credits"]):
            err(f"{cid}: {pt['person_id']} is not credited on {pt['film_id']}")
    for r in ch.get("relationships", []):
        if r["character_id"] not in char_ids: warn(f"{cid}: relationship to untracked character {r['character_id']}")
    insp = ch.get("inspiration")
    if insp:
        refs(cid, "inspiration source_ids", insp.get("source_ids"), source_ids, "source", required=True)
        if insp.get("originality_record") and insp["originality_record"] not in orig_ids: err(f"{cid}: unknown originality record")
    if ch.get("narrative_importance") and not ch.get("importance_source_ids"): err(f"{cid}: narrative_importance needs a source")
unique(awards, "award_id", "awards")
for a in awards:
    if a["kind"] not in tax["award_kinds"]: err(f"{a['award_id']}: unknown kind")
    if a["film_id"] not in film_ids: err(f"{a['award_id']}: unknown film")
    refs(a["award_id"], "person_ids", a.get("person_ids"), person_ids, "person")
    refs(a["award_id"], "source_ids", a.get("source_ids"), source_ids, "source", required=True)
    check_date(a["award_id"], "date", a.get("date"))
for r in fin:
    if r.get("metric_key") not in tax.get("metric_keys", {}): err(f"{r['financial_record_id']}: metric_key must be one of {sorted(tax.get('metric_keys', {}))}")

# Ratings: human analysts only, with evidence for every score
ratings = load("ratings")
unique(ratings, "session_id", "ratings")
rdims = tax.get("rating_dimensions", {})
for r in ratings:
    sid = r["session_id"]
    if r["film_id"] not in film_ids: err(f"{sid}: unknown film")
    if not r.get("rater"): err(f"{sid}: rater is required")
    if r.get("method") not in tax.get("rating_methods", {}): err(f"{sid}: method must be one of {sorted(tax.get('rating_methods', {}))}")
    check_date(sid, "rated_on", r.get("rated_on"))
    if not r.get("scores"): err(f"{sid}: no scores")
    seen = set()
    for sc in r.get("scores", []):
        d = sc.get("dimension")
        if d not in rdims: err(f"{sid}: unknown dimension {d}")
        if d in seen: err(f"{sid}: dimension {d} rated twice")
        seen.add(d)
        if not isinstance(sc.get("score"), int) or not 0 <= sc["score"] <= 5: err(f"{sid}: {d} score must be a whole number 0-5")
        if not sc.get("evidence"): err(f"{sid}: {d} needs at least one evidence entry (timestamp and note)")
        for ev in sc.get("evidence", []):
            if not ev.get("timestamp") or not ev.get("note"): err(f"{sid}: {d} evidence needs timestamp and note")

# Images: only licensed, credited, local files
ROOT = DATA.parent
lic_ok = set(tax.get("image_licenses", {}))
need_note = set(tax.get("image_licenses_needing_note", []))
def check_image(rec_id, img, folder):
    if img is None: return
    for k in ("file", "alt", "credit", "license", "source_url"):
        if not img.get(k): err(f"{rec_id}: image.{k} is required")
    f = img.get("file", "")
    if not f.startswith(f"images/{folder}/"): err(f"{rec_id}: image.file must be a local file under images/{folder}/ (no hotlinking)")
    elif not (ROOT / f).is_file(): err(f"{rec_id}: image file {f} does not exist")
    elif not f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")): err(f"{rec_id}: image must be .jpg, .png or .webp")
    elif (ROOT / f).stat().st_size > 600_000: warn(f"{rec_id}: {f} is over 600 KB; resize it for faster pages")
    if img.get("license") not in lic_ok: err(f"{rec_id}: image.license '{img.get('license')}' is not an accepted licence {sorted(lic_ok)}")
    if img.get("license") in need_note and not img.get("permission_note"):
        err(f"{rec_id}: image.permission_note is required for {img.get('license')} (who granted it, when)")
    if img.get("source_url") and not img["source_url"].startswith("https://"): err(f"{rec_id}: image.source_url must be https")
for f in films: check_image(f["film_id"], f.get("image"), "films")
for p in people: check_image(p["person_id"], p.get("image"), "people")

# Orphans: sources nobody cites
cited = set()
for coll, keys in ((updates, ["source_ids"]), (events, ["source_ids"]), (fin, ["source_ids"]),
                   (disc, ["source_a", "source_b", "resolved_by"]), (orig, ["source_ids"]),
                   (films, ["overview_source_ids"]), (people, ["source_ids"])):
    for r in coll:
        for k in keys: cited.update(r.get(k) or [])
for c in legal:
    for s in c["stages"]: cited.update(s["source_ids"])
for ch in chars:
    for pt in ch["portrayals"]: cited.update(pt["source_ids"])
    cited.update((ch.get("inspiration") or {}).get("source_ids", []))
for a in awards: cited.update(a["source_ids"])
for sid in sorted(source_ids - cited): warn(f"{sid}: source is not cited by any record")

# Duplicate URLs across sources
urls = {}
for s in sources:
    if s["original_url"] in urls: err(f"{s['source_id']}: same URL as {urls[s['original_url']]}")
    urls[s["original_url"]] = s["source_id"]

print(f"films {len(films)} · people {len(people)} · updates {len(updates)} · sources {len(sources)} · "
      f"timeline {len(events)} · financial {len(fin)} · discrepancies {len(disc)}")
for w in warnings: print("warning:", w)
for e in errors: print("ERROR:", e)
sys.exit(1 if errors else 0)
