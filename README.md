# Lyric Explorer

An interactive tool for exploring lyrical connections across a dataset of 314 songs by six artists: **Olivia Rodrigo, Laufey, Mitski, beabadoobee, keshi, and Anderson .Paak.**

The central idea is simple: pick a song, click a word in its lyrics, and see every other song in the dataset that shares it — ranked by how often that word appears, filterable by artist, and visualizable as a network graph.

---

## How to use it

### Select a song
Use the dropdown at the top-left to browse songs, grouped by artist. You can also type into the search bar to filter by song title or artist name.

### Click a word
Once a song is loaded, its lyrics appear in the left panel. Most words are clickable — stopwords like "the" and "and," punctuation, and words so common they appear in nearly every song are filtered out automatically, so clicking always surfaces something meaningful.

When you click a word, it highlights in the lyrics and the right panel fills with every other song in the dataset that contains it.

### Explore the results
Results appear as cards showing the song title, artist, album, year, a short lyric snippet with your word highlighted, and a count of how many times it appears in that song. Cards are ranked by frequency.

Click any card to load that song. The word you selected stays highlighted if it appears in the new lyrics, so you can keep following a thread across the dataset without losing your place.

### Filter by artist
Use the artist chips at the top of the right panel to narrow results to one or more artists. This works in both the list view and the network view.

### Switch to the network view
Toggle between **List** and **Network** using the buttons in the top-right. The network view places your selected word at the center and draws a node for each song that contains it. Node size scales with frequency, and node color represents the artist. Hover over any node to see the song's metadata, or click it to navigate there. You can drag nodes, scroll to zoom, and pan around the canvas.

### Reset
Click **✕ Clear** at any point to deselect the active word and return to the default state.

---

## About the dataset

The dataset covers 314 songs drawn from studio albums and EPs released between 2012 and 2026. Lyrics have been cleaned and tokenized for indexing. The word index maps every meaningful word to every song it appears in, along with a per-song occurrence count.

---

## About the project

This tool was built as part of a musicology research project examining lyrical themes across artist and genre, specifically for Western-raised Asian artists in Pop, Indie, and R&B. It is a static web application with no backend — all data is loaded from a single JSON file and all processing happens in the browser.
