const $ = id => document.getElementById(id);
const audio = $('audio');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const GRID = 72;
const CELL = canvas.width / GRID;
const CHARS = ' .:-=+*#%@';
const ART_EDGE = 0.68;
const MAX_BAND = 80;

const RING_COLORS = ['#f0c27b', '#5fd0c0', '#e8735a'];

const songs = ['Live and Let Live - Souls Of Mischief.flac',
  'No Scrubs - Radio Version - TLC.flac',
  'Coffin Nails - MF DOOM.flac',
  'Y.M.C.A. - The Minions.flac',
  'Eclipse - Nujabes, Substantial.m4a',
  'sum type beat - Akshat.wav'
    ].map(file => ({
    title: file.replace(/\.[^.]+$/, ''),
    artist:'',
    cover:'',
    file:`./final/songs/${file}`
}));
songs[songs.length - 1].cover = './assets/albumart.png';

let current = 0;
let art = null;
let artFloor = 0;
let artRange = 255;
let ringColors = RING_COLORS;
let analyser = null;
let angle = 0;
const levels = new Uint8Array(128);
const smooth = new Float32Array(128);
let peak = 60;

function loadSong(index) {
    current = (index + songs.length) % songs.length;
    audio.src = songs[current].file;
    showSong();
}

function playSong(index) {
    loadSong(index);
    audio.play();
}

function updateList() {
    [...$('songs').children].forEach((li, i) => {
        li.firstChild.textContent = songs[i].title;
        li.classList.toggle('active', i === current);
    });
}

function showSong() {
    const song = songs[current];
    $('status').textContent = song.title;
    $('cover').src = song.cover;
    $('artist').textContent = song.artist;
    $('cover').style.visibility = song.cover ? 'visible' : 'hidden';
    loadArt(song.cover);
    updateList();
}

function loadArt(url) {
    art = null;
    ringColors = RING_COLORS;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
        const small = document.createElement('canvas');
        small.width = small.height = GRID;
        const smallCtx = small.getContext('2d');
        const size = Math.min(img.naturalWidth, img.naturalHeight);
        smallCtx.drawImage(img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, GRID, GRID);
        const data = smallCtx.getImageData(0, 0, GRID, GRID).data;
        const hist = new Uint32Array(256);
        for (let i = 0; i < data.length; i += 4) {
            const lum = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
            hist[lum]++;
        }
        const total = GRID * GRID;
        let acc = 0, low = 0, high = 255;
        for (let i = 0; i < 256; i++) {
            acc += hist[i];
            if (acc >= total * 0.03) { low = i; break; }
        }
        acc = 0;
        for (let i = 255; i >= 0; i--) {
            acc += hist[i];
            if (acc >= total * 0.03) { high = i; break; }
        }
        artFloor = low;
        artRange = Math.max(48, high - low);
        art = data;
        ringColors = paletteFrom(data);
    };
    img.src = url;
}

function paletteFrom(data) {
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.max(r, g, b) < 30) continue;
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const entry = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
        entry.r += r;
        entry.g += g;
        entry.b += b;
        entry.n++;
        buckets.set(key, entry);
    }
    const candidates = [...buckets.values()]
        .map(e => ({ r: e.r / e.n, g: e.g / e.n, b: e.b / e.n, n: e.n }))
        .sort((a, b) => b.n - a.n);
    const picks = [];
    for (const c of candidates) {
        if (picks.every(p => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 80)) picks.push(c);
        if (picks.length === 3) break;
    }
    const colors = picks.map(toRingColor);
    while (colors.length < 3) colors.push(RING_COLORS[colors.length]);
    return colors;
}

function toRingColor(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        else if (max === g) h = ((b - r) / d + 2) / 6;
        else h = ((r - g) / d + 4) / 6;
    }
    s = Math.min(1, Math.max(0.35, s));
    const light = Math.min(0.85, Math.max(0.55, l));
    return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(light * 100)}%)`;
}

function readTags(song) {
  jsmediatags.read(new URL(song.file, location.href).href, {
    onSuccess: ({ tags }) => {
      song.title = tags.title || song.title;
      song.artist = tags.artist || '';
      if (tags.picture) {
        const bytes = new Uint8Array(tags.picture.data);
        const image = new Blob([bytes], { type: tags.picture.format });
        song.cover = URL.createObjectURL(image);
      }
      updateList();
      if (songs[current] === song) showSong();
    }
  });
}

function startAnalyser() {
    if (analyser) return analyser.context.resume();

    const audioContext = new AudioContext();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    audioContext.createMediaElementSource(audio).connect(analyser);
    analyser.connect(audioContext.destination);
}

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = String(Math.floor(seconds % 60)).padStart(2, '0');
    return `${minutes}:${rest}`;
}

function fillSlider(slider){
    slider.style.setProperty('--fill', slider.value * 100 + '%');
}

function updatePlayer() {
    const time = audio.currentTime;
    const length = audio.duration || 0;
    $('seek').value = time / length;
    $('now').textContent = formatTime(time);
    $('left').textContent = '-' + formatTime(Math.max(0, length - time));
    $('play').classList.toggle('playing', !audio.paused);
    $('play').ariaLabel = audio.paused ? 'Play' : 'Pause';

    fillSlider($('seek'));
    fillSlider($('volume'));
}

function artCell(distance, direction) {
    const reach = distance / ART_EDGE;
    const scale = (GRID - 1) / 2;
    const column = Math.min(GRID - 1, Math.max(0, Math.floor(reach * Math.cos(direction) * scale + GRID / 2)));
    const row = Math.min(GRID - 1, Math.max(0, Math.floor(reach * Math.sin(direction) * scale + GRID / 2)));
    const start = (row * GRID + column) * 4;
    const red = art[start], green = art[start + 1], blue = art[start + 2];
    const luminance = red * 0.299 + green * 0.587 + blue * 0.114;
    const norm = Math.min(1, Math.max(0, (luminance - artFloor) / artRange));
    const index = Math.min(CHARS.length - 1, Math.floor(norm * CHARS.length));
    return {
        char: CHARS[index],
        color: `rgb(${Math.min(255, red * 1.3 + 20) | 0},${Math.min(255, green * 1.3 + 20) | 0},${Math.min(255, blue * 1.3 + 20) | 0})`
    };
}

function grooveCell(distance, direction) {
    const shine = Math.cos(direction - angle) ** 8;
    const back = Math.cos(direction - angle + 0.7) ** 16 * 0.4;
    const light = shine + back;
    const ring = Math.floor(distance * 30) % 2;
    const char = ring ? (light > 0.45 ? '=' : '-') : '.';
    return {
        char,
        color: `rgba(234, 227, 217, ${0.16 + light * 0.55})`
    };
}

function ringCell(distance, direction) {
  const turn = (direction + Math.PI) / (Math.PI * 2);
  const half = turn < 0.5 ? turn * 2 : (1 - turn) * 2;
  const pos = Math.pow(MAX_BAND, half) - 1;
  const low = Math.floor(pos);
  const frac = pos - low;
  const high = Math.min(levels.length - 1, low + 1);
  const value = smooth[low] * (1 - frac) + smooth[high] * frac;
  const amp = Math.pow(Math.min(1, value / peak), 0.85);
  const edge = 1.07 + amp * 0.24;
  if (distance <= 1.03 || distance > edge) return null;
  const char = amp > 0.6 ? '#' : amp > 0.3 ? '*' : '+';
  return { char, color: ringColors[Math.floor(turn * 3) % 3] };
}

function getCell(distance, direction) {
  if (art && distance < ART_EDGE) return artCell(distance, direction);
  if (distance <= 1.03) return grooveCell(distance, direction);
  return ringCell(distance, direction);
}

function draw() {
    if (analyser) {
        analyser.getByteFrequencyData(levels);
        for (let i = 0; i < levels.length; i++) {
            smooth[i] += (levels[i] - smooth[i]) * 0.3;
        }
        let frameMax = 0;
        for (let i = 1; i < levels.length; i++) frameMax = Math.max(frameMax, smooth[i]);
        peak = Math.max(frameMax, peak * 0.96, 60);
    }
    const bass = (smooth[1] + smooth[2] + smooth[3]) / 3 / 255;
    const radius = 0.72 + bass * 0.03;
    if (!audio.paused) angle += 0.02 + bass * 0.06;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${CELL}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';


    for (let row = 0; row < GRID; row++) {
    for (let column = 0; column < GRID; column++) {
      const x = (column + 0.5) / GRID * 2 - 1;
      const y = (row + 0.5) / GRID * 2 - 1;
      const cell = getCell(Math.hypot(x, y) / radius, Math.atan2(y, x));
      if (!cell) continue;
      ctx.fillStyle = cell.color;
      ctx.fillText(cell.char, (column + 0.5) * CELL, (row + 0.5) * CELL);
    }
  }
  requestAnimationFrame(draw);
}

songs.forEach((song, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = song.title;
    button.onclick = () => playSong(index);
    item.append(button);
    $('songs').append(item);
});

audio.onplay = () => startAnalyser();
audio.onended = () => playSong(current + 1);
audio.ontimeupdate = updatePlayer;
audio.onloadedmetadata = updatePlayer;
audio.onpause = updatePlayer;
audio.onplaying = updatePlayer;

$('play').onclick = () => audio.paused ? audio.play() : audio.pause();
$('next').onclick = () => playSong(current + 1);
$('prev').onclick = () => playSong(current - 1);
$('seek').oninput = e => {
    if (audio.duration) audio.currentTime = $('seek').value * audio.duration;
    fillSlider($('seek'));
};
$('volume').oninput = e => {
    audio.volume = $('volume').value;
    fillSlider($('volume'));
}

audio.volume = $('volume').value;
loadSong(0);
updatePlayer();
songs.forEach(readTags);
draw();