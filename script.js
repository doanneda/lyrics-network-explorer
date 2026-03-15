/**
 * LYRIC EXPLORER — script.js
 * A digital humanities tool for exploring lyrical connections.
 *
 * Architecture:
 *   - AppState      : single source of truth
 *   - DataStore     : loaded JSON, artist palette mapping
 *   - Stopwords     : set of excluded words
 *   - CommonWords   : words too frequent to be meaningful
 *   - LyricsRenderer: tokenize + render clickable lyrics
 *   - ResultsList   : build related-songs list view
 *   - NetworkGraph  : canvas-based force-directed network
 *   - UIController  : wire up all events, search, filters
 */

'use strict';

/* ── 1. STOPWORDS ────────────────────────────────────────────── */
const STOPWORDS = new Set([
  'a','an','the','and','or','but','in','on','at','to','for','of','with',
  'up','is','it','its','be','as','by','that','this','was','are','were',
  'he','she','they','we','i','me','my','you','your','him','his','her',
  'us','our','their','them','who','what','when','where','why','how',
  'not','no','so','if','do','did','can','will','would','could','should',
  'all','more','just','from','then','than','have','has','had','been',
  'out','get','got','let','put','say','said','want','make','made','go',
  'come','know','see','think','take','like','back','into','about','over',
  'down','off','up','also','too','now','still','well','even','never',
  'only','some','any','there','here','been','being','gonna','gotta',
  'wanna','cause','every','each','those','these','until','while','after',
  'before','again','once','both','few','more','most','other','into','through',
  'during','above','below','between','same','own','such','than','very',
  'just','because','got','told','went','give','gave','keep','kept',
  'another','without','within','around','along','across','behind','before',
  'already','always','away','bit','little','big','old','new','long','ever',
  'much','many','way','right','left','whole','things','thing','something',
  'nothing','everything','someone','anyone','everyone','one','two','three',
  'nigga','niggas','bitch','shit','fuck','ass','im','ive','ill','id',
  'dont','cant','wont','didnt','doesnt','isnt','wasn','ain','em','nd',
  'oh','uh','yeah','hey','na','da','ya','eh','ah','ooh','hmm','mm',
  'like','really','just','got','get','let'
]);

/* ── 2. ARTIST COLOR PALETTE ────────────────────────────────── */
const ARTIST_COLORS = {};
const ARTIST_PALETTE = [
  '#4a6fa5','#b84c4c','#4e9e6e','#9a5db5','#c07840','#5a9aa5',
  '#7a6aa5','#a55a7a','#6aa57a','#a5956a'
];

/* ── 3. APP STATE ────────────────────────────────────────────── */
const AppState = {
  songs: [],          // all songs from JSON
  wordIndex: {},      // word → [{song_id, count}]
  currentSongId: null,
  activeWord: null,
  activeView: 'list', // 'list' | 'network'
  searchQuery: '',
  artistFilters: new Set(), // empty = all
  commonWords: new Set(),   // words in >70% of songs (too frequent)
};

/* ── 4. UTILITY FUNCTIONS ────────────────────────────────────── */

/** Normalize a word: lowercase, strip punctuation */
function normalizeWord(w) {
  return w.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
}

/** Get artist color, assigning one if new */
function artistColor(artist) {
  if (!ARTIST_COLORS[artist]) {
    const keys = Object.keys(ARTIST_COLORS);
    ARTIST_COLORS[artist] = ARTIST_PALETTE[keys.length % ARTIST_PALETTE.length];
  }
  return ARTIST_COLORS[artist];
}

/** Build a short snippet from lyrics around a matched word */
function buildSnippet(lyrics, word, maxLen = 120) {
  const lower = lyrics.toLowerCase();
  const norm  = word.toLowerCase();
  const idx   = lower.indexOf(norm);
  if (idx === -1) return lyrics.slice(0, maxLen) + '…';

  const start = Math.max(0, idx - 50);
  const end   = Math.min(lyrics.length, idx + norm.length + 70);
  let snippet = (start > 0 ? '…' : '') + lyrics.slice(start, end) + (end < lyrics.length ? '…' : '');

  // Highlight matched word in snippet
  const re = new RegExp(`(${escapeRegex(norm)})`, 'gi');
  snippet = snippet.replace(re, '<mark>$1</mark>');
  return snippet;
}

/** Escape string for use in RegExp */
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Get song by ID */
function getSong(id) {
  return AppState.songs.find(s => s.song_id === id);
}

/** Check if a word is meaningful (not stop, not too common, min length) */
function isMeaningful(word) {
  const norm = normalizeWord(word);
  if (!norm || norm.length < 3) return false;
  if (STOPWORDS.has(norm)) return false;
  if (AppState.commonWords.has(norm)) return false;
  if (!/[a-z]/.test(norm)) return false;
  return true;
}

/* ── 5. DATA LOADING ─────────────────────────────────────────── */

async function loadData() {
  try {
    const resp = await fetch('data.json');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const json = await resp.json();
    AppState.songs = json.songs || [];
    AppState.wordIndex = json.word_index || {};

    // Assign artist colors in stable order
    const artists = [...new Set(AppState.songs.map(s => s.artist))].sort();
    artists.forEach((a, i) => {
      ARTIST_COLORS[a] = ARTIST_PALETTE[i % ARTIST_PALETTE.length];
    });

    // Mark "common words": present in >70% of songs
    const threshold = Math.floor(AppState.songs.length * 0.7);
    for (const [word, entries] of Object.entries(AppState.wordIndex)) {
      if (entries.length > threshold) AppState.commonWords.add(word);
    }

    return true;
  } catch (e) {
    console.error('Failed to load data.json:', e);
    return false;
  }
}

/* ── 6. LYRICS RENDERER ──────────────────────────────────────── */

const LyricsRenderer = {
  /**
   * Render song lyrics into #lyrics-display.
   * Each word becomes a <span>; meaningful ones are clickable.
   * The activeWord (if any) gets the .active class.
   */
  render(song, activeWord) {
    const container = document.getElementById('lyrics-display');
    container.innerHTML = '';

    const lines = song.lyrics.split('\n');
    lines.forEach((line, li) => {
      const lineEl = document.createElement('span');
      lineEl.className = 'lyric-line';

      // Tokenize: split into words and non-word tokens
      const tokens = line.split(/(\s+|[^\w']+)/);
      tokens.forEach(token => {
        if (!token) return;
        const norm = normalizeWord(token);
        const isWord = /[a-zA-Z]/.test(token);

        if (isWord && isMeaningful(token)) {
          const span = document.createElement('span');
          span.className = 'lyric-word';
          span.textContent = token;
          span.dataset.word = norm;

          if (activeWord && norm === activeWord.toLowerCase()) {
            span.classList.add('active');
          }

          span.addEventListener('click', () => {
            UIController.onWordClick(norm);
          });
          lineEl.appendChild(span);
        } else {
          const text = document.createTextNode(token);
          lineEl.appendChild(text);
        }
      });

      container.appendChild(lineEl);
      if (li < lines.length - 1) container.appendChild(document.createTextNode('\n'));
    });
  }
};

/* ── 7. RESULTS LIST ─────────────────────────────────────────── */

const ResultsList = {
  /** Render the list of related songs for a given word */
  render(word) {
    const listView = document.getElementById('list-view');
    const emptyState = document.getElementById('empty-state');

    // Get songs containing this word
    let results = (AppState.wordIndex[word] || [])
      .map(entry => {
        const song = getSong(entry.song_id);
        if (!song) return null;
        return { song, count: entry.count };
      })
      .filter(Boolean);

    // Apply artist filter
    if (AppState.artistFilters.size > 0) {
      results = results.filter(r => AppState.artistFilters.has(r.song.artist));
    }

    // Sort by frequency desc, then title
    results.sort((a, b) => b.count - a.count || a.song.title.localeCompare(b.song.title));

    // Show/hide views
    emptyState.style.display = 'none';
    listView.classList.add('active');

    // Summary line
    const summary = document.getElementById('results-summary');
    const total = (AppState.wordIndex[word] || []).length;
    const showing = results.length;
    summary.innerHTML = `Found <strong>${total}</strong> song${total !== 1 ? 's' : ''} containing "<strong>${word}</strong>"` +
      (AppState.artistFilters.size > 0 ? ` · showing <strong>${showing}</strong> after filter` : '');

    // Clear old results
    const existingCards = listView.querySelectorAll('.song-result-card');
    existingCards.forEach(c => c.remove());

    if (results.length === 0) {
      const none = document.createElement('p');
      none.style.cssText = 'font-family:IBM Plex Mono,monospace;font-size:12px;color:var(--ink-light);margin-top:16px;';
      none.textContent = 'No results match the current filter.';
      listView.appendChild(none);
      return;
    }

    results.forEach(({ song, count }) => {
      const card = this._buildCard(song, word, count);
      listView.appendChild(card);
    });
  },

  _buildCard(song, word, count) {
    const card = document.createElement('div');
    card.className = 'song-result-card';
    if (song.song_id === AppState.currentSongId) card.classList.add('current-song');

    const color = artistColor(song.artist);
    const snippet = buildSnippet(song.lyrics, word);
    const year = song.year || '';

    card.innerHTML = `
      <div class="src-header">
        <div class="src-artist-dot" style="background:${color}"></div>
        <div class="src-title">${escapeHTML(song.title)}</div>
        <div class="src-meta">${year}</div>
      </div>
      <div class="src-artist-name">${escapeHTML(song.artist)} — ${escapeHTML(song.project || '')}</div>
      <div class="src-snippet">${snippet}</div>
      <div class="src-freq">${count}×</div>
    `;

    card.addEventListener('click', () => {
      UIController.navigateToSong(song.song_id);
    });

    return card;
  }
};

function escapeHTML(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ── 8. NETWORK GRAPH ────────────────────────────────────────── */

const NetworkGraph = {
  canvas: null,
  ctx: null,
  nodes: [],
  edges: [],
  animFrame: null,
  tooltip: null,
  hoveredNode: null,
  dragging: null,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  panX: 0,
  panY: 0,
  isPanning: false,
  lastMouse: null,
  simulationRunning: false,
  tickCount: 0,

  init() {
    this.canvas  = document.getElementById('network-canvas');
    this.ctx     = this.canvas.getContext('2d');
    this.tooltip = document.getElementById('net-tooltip');
    this._bindEvents();
  },

  /** Build nodes + edges from current word */
  build(word) {
    this.nodes = [];
    this.edges = [];
    this.tickCount = 0;

    const entries = AppState.wordIndex[word] || [];
    let filtered = entries.filter(e => {
      const s = getSong(e.song_id);
      if (!s) return false;
      if (AppState.artistFilters.size > 0 && !AppState.artistFilters.has(s.artist)) return false;
      return true;
    });

    // Cap at 30 for readability
    if (filtered.length > 30) filtered = filtered.slice(0, 30);

    const W = this.canvas.offsetWidth || 600;
    const H = this.canvas.offsetHeight || 400;
    const cx = W / 2, cy = H / 2;

    // Center node = the word
    this.nodes.push({
      id: '__word__',
      label: word,
      x: cx, y: cy,
      vx: 0, vy: 0,
      r: 22,
      color: '#1a1610',
      textColor: '#f5f0e8',
      isWord: true,
      fixed: true
    });

    // Song nodes, arranged in a circle initially
    filtered.forEach((entry, i) => {
      const song = getSong(entry.song_id);
      if (!song) return;
      const angle = (2 * Math.PI / filtered.length) * i;
      const dist  = Math.min(W, H) * 0.32;
      this.nodes.push({
        id:      song.song_id,
        label:   song.title.length > 18 ? song.title.slice(0,16)+'…' : song.title,
        fullTitle: song.title,
        artist:  song.artist,
        year:    song.year,
        project: song.project,
        count:   entry.count,
        x:       cx + dist * Math.cos(angle),
        y:       cy + dist * Math.sin(angle),
        vx: 0, vy: 0,
        r:       14 + Math.min(entry.count * 1.5, 8),
        color:   artistColor(song.artist),
        textColor: '#fff',
        isWord:  false,
        fixed:   false
      });
      this.edges.push({ from: '__word__', to: song.song_id, count: entry.count });
    });

    this.panX = 0; this.panY = 0; this.scale = 1;
    this._resizeCanvas();
    this._startSimulation();
  },

  _resizeCanvas() {
    this.canvas.width  = this.canvas.offsetWidth;
    this.canvas.height = this.canvas.offsetHeight;
  },

  _startSimulation() {
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
    this.simulationRunning = true;
    const tick = () => {
      if (!this.simulationRunning) return;
      this._simulate();
      this._draw();
      this.tickCount++;
      this.animFrame = requestAnimationFrame(tick);
    };
    this.animFrame = requestAnimationFrame(tick);
  },

  stop() {
    this.simulationRunning = false;
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
  },

  _simulate() {
    if (this.tickCount > 200) return; // settle after 200 ticks
    const nodes = this.nodes;
    const alpha = Math.max(0.02, 1 - this.tickCount / 180);

    // Repulsion
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.sqrt(dx*dx + dy*dy) || 1;
        const minDist = a.r + b.r + 40;
        if (dist < minDist) {
          const force = (minDist - dist) / dist * 0.35 * alpha;
          const fx = dx * force, fy = dy * force;
          if (!a.fixed && !a._dragging) { a.vx -= fx; a.vy -= fy; }
          if (!b.fixed && !b._dragging) { b.vx += fx; b.vy += fy; }
        }
      }
    }

    // Attraction toward center (word node)
    const center = nodes[0];
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i];
      if (n._dragging) continue;
      const dx = center.x - n.x, dy = center.y - n.y;
      const dist = Math.sqrt(dx*dx + dy*dy) || 1;
      const ideal = 160;
      const force = (dist - ideal) / dist * 0.04 * alpha;
      n.vx += dx * force;
      n.vy += dy * force;
    }

    // Integrate + dampen
    const W = this.canvas.width, H = this.canvas.height;
    for (const n of nodes) {
      if (n.fixed || n._dragging) continue;
      n.vx *= 0.7; n.vy *= 0.7;
      n.x  += n.vx; n.y  += n.vy;
      // Keep in bounds
      n.x = Math.max(n.r + 8, Math.min(W - n.r - 8, n.x));
      n.y = Math.max(n.r + 8, Math.min(H - n.r - 8, n.y));
    }
  },

  _draw() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.scale, this.scale);

    // Draw edges
    this.edges.forEach(edge => {
      const from = this.nodes.find(n => n.id === edge.from);
      const to   = this.nodes.find(n => n.id === edge.to);
      if (!from || !to) return;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = 'rgba(200,131,42,0.25)';
      ctx.lineWidth = 1 + Math.min(edge.count * 0.3, 2.5);
      ctx.stroke();
    });

    // Draw nodes
    this.nodes.forEach(node => {
      const isHovered = this.hoveredNode && this.hoveredNode.id === node.id;

      // Shadow on hover
      if (isHovered) {
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur  = 12;
      }

      // Circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      ctx.fillStyle = node.color;
      ctx.fill();

      if (isHovered || node.isWord) {
        ctx.strokeStyle = node.isWord ? '#c8832a' : 'rgba(255,255,255,0.6)';
        ctx.lineWidth   = node.isWord ? 2.5 : 1.5;
        ctx.stroke();
      }

      ctx.shadowBlur = 0;

      // Label
      ctx.fillStyle = node.textColor;
      ctx.font = node.isWord
        ? `600 12px "IBM Plex Mono", monospace`
        : `500 9px "IBM Plex Mono", monospace`;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.label, node.x, node.y);
    });

    ctx.restore();
  },

  _getNodeAt(mx, my) {
    // Invert pan+scale
    const sx = (mx - this.panX) / this.scale;
    const sy = (my - this.panY) / this.scale;
    return this.nodes.find(n => {
      const dx = n.x - sx, dy = n.y - sy;
      return Math.sqrt(dx*dx + dy*dy) <= n.r + 4;
    }) || null;
  },

  _bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (this.dragging) {
        const sx = (mx - this.panX) / this.scale;
        const sy = (my - this.panY) / this.scale;
        this.dragging.x = sx;
        this.dragging.y = sy;
        this.dragging.vx = 0; this.dragging.vy = 0;
        this._draw();
        return;
      }

      if (this.isPanning && this.lastMouse) {
        this.panX += mx - this.lastMouse.x;
        this.panY += my - this.lastMouse.y;
        this.lastMouse = { x: mx, y: my };
        this._draw();
        return;
      }

      const node = this._getNodeAt(mx, my);
      if (node) {
        canvas.style.cursor = 'pointer';
        this.hoveredNode = node;
        if (!node.isWord) {
          this.tooltip.classList.add('visible');
          this.tooltip.style.left = (e.clientX + 14) + 'px';
          this.tooltip.style.top  = (e.clientY - 10) + 'px';
          this.tooltip.innerHTML  =
            `<strong>${escapeHTML(node.fullTitle)}</strong>` +
            `${escapeHTML(node.artist)}<br>` +
            `${escapeHTML(node.project || '')} · ${node.year || ''}<br>` +
            `"${AppState.activeWord}" appears <strong style="color:var(--accent)">${node.count}×</strong>`;
        }
        if (this.tickCount > 200) this._draw();
      } else {
        canvas.style.cursor = 'grab';
        if (this.hoveredNode) { this.hoveredNode = null; if (this.tickCount > 200) this._draw(); }
        this.tooltip.classList.remove('visible');
      }
    });

    canvas.addEventListener('mousedown', e => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const node = this._getNodeAt(mx, my);
      if (node && !node.isWord && !node.fixed) {
        this.dragging = node;
        node._dragging = true;
      } else {
        this.isPanning = true;
        this.lastMouse = { x: mx, y: my };
      }
    });

    canvas.addEventListener('mouseup', e => {
      if (this.dragging) {
        this.dragging._dragging = false;
        this.dragging = null;
      }
      this.isPanning = false;
      this.lastMouse = null;
    });

    canvas.addEventListener('click', e => {
      const rect = canvas.getBoundingClientRect();
      const node = this._getNodeAt(e.clientX - rect.left, e.clientY - rect.top);
      if (node && !node.isWord) {
        UIController.navigateToSong(node.id);
      }
    });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      this.scale = Math.max(0.3, Math.min(3, this.scale * delta));
      this._draw();
    }, { passive: false });

    canvas.addEventListener('mouseleave', () => {
      this.tooltip.classList.remove('visible');
      this.hoveredNode = null;
      this.isPanning = false;
    });

    // Resize
    window.addEventListener('resize', () => {
      this._resizeCanvas();
      if (this.tickCount > 0) this._draw();
    });
  }
};

/* ── 9. UI CONTROLLER ────────────────────────────────────────── */

const UIController = {
  init() {
    this._buildArtistFilters();
    this._populateSongSelect();
    this._wireEvents();

    // Load first song
    if (AppState.songs.length > 0) {
      this.loadSong(AppState.songs[0].song_id);
    }

    // Init network
    NetworkGraph.init();

    document.getElementById('loading').style.display = 'none';
  },

  _buildArtistFilters() {
    const bar = document.getElementById('artist-filter');
    const artists = [...new Set(AppState.songs.map(s => s.artist))].sort();
    bar.innerHTML = '<span style="font-family:IBM Plex Mono,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:var(--ink-light);white-space:nowrap;align-self:center;">Filter:</span>';

    artists.forEach(artist => {
      const chip = document.createElement('button');
      chip.className = 'artist-chip';
      chip.dataset.artist = artist;
      chip.innerHTML = `<span class="dot" style="background:${artistColor(artist)}"></span>${escapeHTML(artist)}`;
      chip.addEventListener('click', () => this._toggleArtistFilter(artist, chip));
      bar.appendChild(chip);
    });
  },

  _toggleArtistFilter(artist, chip) {
    if (AppState.artistFilters.has(artist)) {
      AppState.artistFilters.delete(artist);
      chip.classList.remove('active');
    } else {
      AppState.artistFilters.add(artist);
      chip.classList.add('active');
    }
    if (AppState.activeWord) this._showResults(AppState.activeWord);
  },

  _populateSongSelect(filterText = '') {
    const sel = document.getElementById('song-select');
    const prev = sel.value;
    sel.innerHTML = '';

    const query = filterText.toLowerCase().trim();
    const artists = [...new Set(AppState.songs.map(s => s.artist))].sort();

    artists.forEach(artist => {
      const songs = AppState.songs.filter(s => s.artist === artist &&
        (!query || s.title.toLowerCase().includes(query) || s.artist.toLowerCase().includes(query)));
      if (songs.length === 0) return;

      const group = document.createElement('optgroup');
      group.label = artist;
      songs.forEach(song => {
        const opt = document.createElement('option');
        opt.value = song.song_id;
        opt.textContent = `${song.title} (${song.year || '—'})`;
        group.appendChild(opt);
      });
      sel.appendChild(group);
    });

    // Restore selection if still present
    if (prev && sel.querySelector(`option[value="${prev}"]`)) {
      sel.value = prev;
    } else if (sel.options.length > 0) {
      sel.selectedIndex = 0;
    }

    // Update stats
    document.getElementById('header-stats').textContent =
      `${AppState.songs.length} songs · ${Object.keys(AppState.wordIndex).length} indexed words`;
  },

  _wireEvents() {
    // Song select
    document.getElementById('song-select').addEventListener('change', e => {
      this.loadSong(e.target.value);
    });

    // Header search
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');

    searchInput.addEventListener('input', e => {
      AppState.searchQuery = e.target.value;
      searchClear.classList.toggle('visible', !!e.target.value);
      this._populateSongSelect(e.target.value);
    });

    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      AppState.searchQuery = '';
      searchClear.classList.remove('visible');
      this._populateSongSelect();
    });

    // Reset word
    document.getElementById('reset-word-btn').addEventListener('click', () => {
      this._clearWord();
    });

    // View toggle
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        AppState.activeView = btn.dataset.view;
        this._syncView();
      });
    });
  },

  /** Load a song into the left panel */
  loadSong(songId, keepWord = false) {
    const song = getSong(songId);
    if (!song) return;

    AppState.currentSongId = songId;

    // Update dropdown
    const sel = document.getElementById('song-select');
    if (sel.value !== songId) sel.value = songId;

    // Metadata
    const color = artistColor(song.artist);
    document.getElementById('song-meta').innerHTML = `
      <div class="meta-title">${escapeHTML(song.title)}</div>
      <div class="meta-row">
        <span class="meta-chip"><span class="dot" style="background:${color}"></span>${escapeHTML(song.artist)}</span>
        <span class="meta-chip">📁 ${escapeHTML(song.project || '—')}</span>
        <span class="meta-chip">📅 ${song.year || '—'}</span>
        <span class="meta-chip">🎵 ${escapeHTML(song.genre || '—')}</span>
      </div>
    `;

    // Render lyrics (with or without active word)
    LyricsRenderer.render(song, keepWord ? AppState.activeWord : null);

    // If we had an active word and keepWord, refresh results
    if (keepWord && AppState.activeWord) {
      this._showResults(AppState.activeWord);
    }
  },

  /** Navigate to a song (preserving the active word) */
  navigateToSong(songId) {
    this.loadSong(songId, true);
    // Scroll lyrics to top
    document.getElementById('lyrics-scroll').scrollTop = 0;
  },

  /** Handle a word click in lyrics */
  onWordClick(word) {
    if (word === AppState.activeWord) {
      // Toggle off
      this._clearWord();
      return;
    }

    AppState.activeWord = word;

    // Re-render lyrics with highlight
    const song = getSong(AppState.currentSongId);
    if (song) LyricsRenderer.render(song, word);

    // Show active word bar
    const bar = document.getElementById('active-word-bar');
    bar.classList.add('visible');
    bar.querySelector('.word-token').textContent = word;

    // Show results
    this._showResults(word);
  },

  _showResults(word) {
    // Show right panel controls
    document.getElementById('empty-state').style.display = 'none';
    document.getElementById('list-view').classList.remove('active');
    document.getElementById('network-view').classList.remove('active');
    NetworkGraph.stop();

    if (AppState.activeView === 'list') {
      ResultsList.render(word);
    } else {
      document.getElementById('network-view').classList.add('active');
      // Small delay to ensure canvas has layout dimensions
      setTimeout(() => NetworkGraph.build(word), 50);
    }
  },

  _syncView() {
    if (!AppState.activeWord) return;
    document.getElementById('list-view').classList.remove('active');
    document.getElementById('network-view').classList.remove('active');
    NetworkGraph.stop();

    if (AppState.activeView === 'list') {
      ResultsList.render(AppState.activeWord);
    } else {
      document.getElementById('network-view').classList.add('active');
      setTimeout(() => NetworkGraph.build(AppState.activeWord), 50);
    }
  },

  _clearWord() {
    AppState.activeWord = null;
    document.getElementById('active-word-bar').classList.remove('visible');
    document.getElementById('list-view').classList.remove('active');
    document.getElementById('network-view').classList.remove('active');
    document.getElementById('empty-state').style.display = '';
    NetworkGraph.stop();
    // Re-render lyrics without highlight
    const song = getSong(AppState.currentSongId);
    if (song) LyricsRenderer.render(song, null);
  }
};

/* ── 10. BOOTSTRAP ───────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', async () => {
  const ok = await loadData();
  if (!ok) {
    document.getElementById('loading').textContent = '⚠ Could not load data.json. Check the file path.';
    return;
  }
  UIController.init();
});
