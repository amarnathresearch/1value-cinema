# 1value Cinema

Independent cinema intelligence and research platform: <https://cinema.1value.in>

Light, simple design with five main sections (Updates, Films, People, Insights, About) and a menu on phones. Film and person pages are split into tabs.

Static site on GitHub Pages (custom domain in `CNAME`). No build step: pages load linked JSON records from `data/` and render them in the browser.

## Pages

| Page | What it shows |
|---|---|
| `index.html` | Short homepage: headline and search, key numbers, latest updates with industry filters, upcoming releases, most active films, explore links, how we work |
| `insights.html` | All platform statistics: at a glance, activity over time, industry, research and evidence, industry developments |
| `updates.html` | Every update, filterable by industry, category, verification label and text, paginated |
| `films.html`, `film.html?id=` | Film directory and profile: overview, timeline, updates, production, financial intelligence, creative and music originality, themes, legal, discrepancies, activity chart, sources |
| `people.html`, `person.html?id=` | People directory and profile: filmography (derived from credits), updates, activity chart, legal matters, sources |
| `characters.html`, `character.html?id=` | Character directory and profile: films, portrayals, actors, relationships, sourced real-world inspiration |
| `compare.html` | Benchmarks across films: developments, postponements, distributions, and reported figures compared only within one definition |
| `rate.html` | Analyst tool: rate a film on 22 scales (emotional profile, psychology, reasoning, ideas, content intensity) with timestamped evidence; exports a session file |
| `music-lab.html` | Music comparison lab: waveform, spectrogram, pitch, tempo and rhythm measurements plus annotations for two lawfully obtained recordings; runs in the browser, nothing uploaded |
| `method.html` | Verification labels, activity score formula, financial and legal rules, editorial workflow, all discrepancies, correction log, open data links |

## Data model (`data/`)

Records are connected by id and never duplicated. One update can link many films and people, and it then appears automatically in the latest-updates feed, each film's timeline and updates, each person's activity, and "recently updated films".

| File | Entity |
|---|---|
| `films.json` | Film: titles, language, industry, credits (`person_id` + role), companies, release date and date status (`confirmed` / `expected` / `tba` / `released`) |
| `people.json` | Person: name, professions, biography (only from sources), photo (only if licensed) |
| `characters.json` | Characters (fictional, mythological, real person) with sourced portrayals, relationships and inspiration |
| `awards.json` | Awards, nominations and festival selections |
| `ratings.json` | Analyst rating sessions: film, rater, viewing method, 0–5 scores with timestamped evidence |
| `companies.json` | Production companies |
| `sources.json` | Source: publisher, title, URL, publication date and its precision, type, access date, and `derived_from` for copies of the same wire report or tracker |
| `updates.json` | Update: headline, summary, separate `event_date` and `publication_date`, category, film and person ids, sources, verification label |
| `timeline_events.json` | Film milestones not already covered by an update (for example vacated release dates) |
| `financial_records.json` | Comparable `metric_key`, amount, currency, figure type (gross, net, budget, rights value, fee, distributor share), scope, confidence, sources |
| `discrepancies.json` | Two conflicting claims with their sources, an explanation and a resolution status |
| `originality.json` | Creative and music originality records, with a relation type such as licensed adaptation or alleged unlicensed use |
| `legal_cases.json` | Cases with each stage (allegation, complaint, suit, charges, interim order, judgment, acquittal) and a caveat |
| `corrections.json` | Public correction log |
| `taxonomy.json` | Labels, categories, industries, stages |

## Rules the data follows

- No fictional films, invented figures, fake updates or made-up sources. Every record cites at least one source.
- Unconfirmed release dates are labelled as such; vacated dates are kept as `superseded`, not deleted.
- Box-office figures carry their type and scope. Profit is never calculated as gross minus a reported budget.
- Similarity is never presented as proof of copying; interim orders and allegations are never presented as findings.

## Images

Film and person records take an optional `image` (local file, alt text, credit, licence, source URL). Only licensed images are accepted, and `validate.py` enforces it. See [`images/README.md`](images/README.md).

## Editorial workflow

```bash
python3 tools/pipeline.py intake candidates.json   # match films/people, flag repeats, conflicts and wire copies
python3 tools/pipeline.py queue                    # review what is waiting
python3 tools/pipeline.py publish q0001 --label reported --category release-date --summary "..."
python3 tools/pipeline.py reject q0002 --reason "duplicate press release"
python3 tools/pipeline.py add-ratings r-eetha-2026-12-20-name.json   # import a session from rate.html
python3 tools/validate.py                          # must pass before committing
```

The pipeline never publishes on its own: an editor chooses the verification label and category. `validate.py` checks ids, references, labels, dates, financial fields, discrepancy completeness and legal caveats.

The git history is the full audit trail; `data/corrections.json` is the public summary shown on the method page.

To serve locally: `python3 -m http.server` in this folder, then open <http://localhost:8000>.
