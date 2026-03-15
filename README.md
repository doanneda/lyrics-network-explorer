# Lyric Explorer
**A digital humanities tool for exploring lyrical connections across a song dataset.**

---

## Files

| File | Purpose |
|---|---|
| `index.html` | Main app shell |
| `style.css` | All visual styling |
| `script.js` | App logic, lyric rendering, network graph |
| `data.json` | Song dataset + word index (generated or sample) |
| `preprocess.py` | Python script to convert your CSV → `data.json` |

---

## Step 1 — Convert your CSV to data.json

### Requirements
```bash
pip install pandas   # optional; only stdlib csv module is used by default
```

### Run the preprocessor
```bash
python preprocess.py --input your_songs.csv --output data.json
```

Your CSV must have these columns (exact names, case-insensitive):
```
artist, genre, project, year, song_title, lyrics_cleaned
```

#### Optional flags
```bash
# Only index words that appear at least 2 times total across all songs
python preprocess.py --input songs.csv --output data.json --min-word-freq 2

# Change the "too common" threshold (default 70% of songs)
python preprocess.py --input songs.csv --output data.json --common-threshold 0.60
```

After running, replace the sample `data.json` with your generated one.

---

## Step 2 — Test locally

Because the app loads `data.json` via `fetch()`, you need a local server
(browsers block file:// XHR requests by default).

**Python (simplest):**
```bash
cd lyric-explorer/
python -m http.server 8080
# Open http://localhost:8080
```

**Node.js (if preferred):**
```bash
npx serve .
```

---

## Step 3 — Host on GitHub Pages

1. Create a new GitHub repository (e.g. `lyric-explorer`).

2. Push all four files into the repo root:
   ```
   index.html
   style.css
   script.js
   data.json
   ```

3. Go to **Settings → Pages**.

4. Under **Source**, select:
   - Branch: `main` (or `master`)
   - Folder: `/ (root)`

5. Click **Save**. GitHub will provide a URL like:
   ```
   https://yourusername.github.io/lyric-explorer/
   ```
   The site is usually live within 60 seconds.

> **Note:** All file paths in the app are relative, so no configuration is needed.

---

## Step 4 — Embed in Google Sites

Google Sites supports embedding external pages via **iframe**.

1. In your Google Site, click **Insert → Embed**.
2. Paste your GitHub Pages URL:
   ```
   https://yourusername.github.io/lyric-explorer/
   ```
3. Click **Insert**.
4. Resize the embed block to fill the page (recommended: full-width, ~700–900px tall).

> **Tip:** Google Sites iframes default to a fixed height. In the embed settings,
> set a minimum height of `700px` for the best experience.

---

## How the app works

### Interacting with lyrics
- Use the **dropdown** at the top-left to select any song.
- The lyrics are rendered in the left panel. **Meaningful words** are
  clickable (stopwords and punctuation are excluded automatically).
- Click a word → all songs sharing that word appear in the right panel,
  ranked by frequency.
- Click any result card to navigate to that song. The clicked word stays
  highlighted if it also appears in the new song.

### Views
- **List view** (default): ranked cards with artist, year, lyric snippet,
  and frequency badge.
- **Network view**: force-directed graph where the clicked word is the
  center node and connected nodes are songs. Node size reflects frequency,
  node color represents artist. Hover a node to see metadata; click to navigate.

### Filtering
- **Artist chips** (top of right panel): toggle one or more artists to
  narrow results in both list and network views.
- **Search bar** (top of page): filters the song dropdown by title or artist.
- **✕ Clear** button: deselects the active word and resets the right panel.

---

## Customising

### Colours
Artist colors are auto-assigned from a 10-color palette in `script.js`:
```js
const ARTIST_PALETTE = [
  '#4a6fa5','#b84c4c','#4e9e6e','#9a5db5','#c07840','#5a9aa5', ...
];
```
Change these hex values to match your project's visual identity.

### Stopwords
Add or remove words from the `STOPWORDS` set at the top of `script.js`
(and mirror the change in `preprocess.py` for consistency).

### Common-word threshold
In `script.js`, the threshold is calculated at load time:
```js
const threshold = Math.floor(AppState.songs.length * 0.7);
```
Lower the `0.7` to mark fewer words as "too common", or raise it to allow
more words to be clickable.

---

## Data format reference

```jsonc
{
  "songs": [
    {
      "song_id": "1",           // unique string ID
      "title": "Song Name",
      "artist": "Artist Name",
      "genre": "r&b",
      "project": "Album Name",
      "year": 2016,
      "lyrics": "full lyrics text here",
      "word_counts": {          // meaningful words only
        "love": 3,
        "night": 2
      }
    }
  ],
  "word_index": {
    "love": [                   // sorted by count desc
      { "song_id": "1", "count": 3 },
      { "song_id": "4", "count": 1 }
    ]
  }
}
```
