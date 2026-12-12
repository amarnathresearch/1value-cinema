# Images

Film posters and stills go in `images/films/`, photos of people in `images/people/`.
Only add an image you are allowed to publish. The validator rejects any image without a licence and a credit.

## 1. Get a licensed image

| Source | Licence value | Notes |
|---|---|---|
| Wikimedia Commons | `CC BY 4.0`, `CC BY-SA 4.0`, `CC0`, etc. | Copy the exact licence and author from the file's page. Many Indian film personalities have freely licensed photos there. |
| Studio or distributor press kit | `press-kit` | Media use must be stated in the kit. Fill in `permission_note`. |
| Written permission from the rights holder | `permission` | For example an email from a production house's PR team. Fill in `permission_note` and keep the email. |
| Your own photo | `own-work` | For example taken at a press event. |

Posters and stills found through image search, fan sites or social media are **not** licensed for reuse.

## 2. Add the file

- Name it after the record id: `images/films/eetha.jpg`, `images/people/mohanlal.jpg`.
- Use `.jpg`, `.png` or `.webp`, ideally under 600 KB (about 1200 px on the long side).
- Do not link to images on other sites; copy the file into this folder.

## 3. Add the `image` field to the record

In `data/films.json` or `data/people.json`:

```json
"image": {
  "file": "images/people/mohanlal.jpg",
  "alt": "Mohanlal at a press event in Kochi, 2024",
  "credit": "Photographer name / Wikimedia Commons",
  "license": "CC BY-SA 4.0",
  "source_url": "https://commons.wikimedia.org/wiki/File:...",
  "permission_note": null
}
```

## 4. Check and publish

```bash
python3 tools/validate.py
```

Then commit. The image appears on the homepage cards, the directories and the profile, with its credit underneath.
Records without an image keep a plain placeholder (films) or initials (people).
