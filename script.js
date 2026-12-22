const $ = id => document.getElementById(id);
const audio = $('audio');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const GRID = 72;
const CELL = canvas.width / GRID;
const CHARS = '.:;=-+*#x%@';

const RING_COLORS = ['#f0c27b', '#5fd0c0', '#e8735a'];

const songs = [1,2,3,4,5].map(number => ({
    title: `Song ${number}`,
    artist:'',
    cover:'',
    file:`./songs/${number}.mp3`
}));

let current = 0;
let art = null;
let analyser = null;
let angle = 0;
const levels = new Uint8Array(128);

function loadSong(index) {
    current = (index + songs.length) % songs.length;
    audio.src = songs[current].file;
    showSong();
}

function playSong(index) {
    loadSong(index);
    audio.play();
}

function showSong() {
    const song = songs[current];
    $('status').textContent = song.title;
    $('cover').src = song.cover;
    $('artist').textContent = song.artist;
    $('cover').style.visibility = song.cover ? 'visible' : 'hidden';
    loadArt(song.cover);
    [...$('songs').children].forEach((li, i) => {
        li.classList.toggle('active', i === current);
    });
}

function loadArt(url) {
    art = null;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
        const small = document.createElement('canvas');
        small.width = small.height = GRID;
        const smallCtx = small.getContext('2d');
        smallCtx.drawImage(img, 0, 0, GRID, GRID);
        art = smallCtx.getImageData(0, 0, GRID, GRID).data;
    };
    img.src = url;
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
      showSong();
    }
  });
}

function startAnalyser() {
    if (analyser) return analyser.context.resume();

    const audioContext = new AuddioContext();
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
    $('play').classList.toggle('paused', audio.paused);
    $('play').ariaLabel = audio.paused ? 'Play' : 'Pause';

    fillSlider($('seek'));
    fillSlider($('volume'));
}

function artCell(distance, direction) {
    const reach = distance / 0.62;
    const column = Math.floor(reach * Math.cos(direction) + GRID / 2);
    const row = Math.floor(reach * Math.sin(direction) + GRID / 2);
    const start = (row * GRID + column) * 4;
    const [red, green, blue] = art.slice(start, start + 3);
    const brightness = (red + green + blue) / 3;
    return {
        char: CHARS[Math.floor(brightness / 256 * CHARS.length)],
        color: `rgb(${red},${green},${blue})`
    };
}

function grooveCell(distance, direction) {
    const shine = Math.cos(direction - angle) ** 8;
    const line = shine > 0.5 ? '=' : '-';
    return {
        char: Math.floor(distance * 30) % 2 ? line : '.',
        color: `rgba(234, 227, 217, ${0.2 + shine * 0.6})`
    };

}

function ringCell(distance, direction) {
  const band = Math.floor(Math.abs(direction) / Math.PI * 60);
  const edge = 1.03 + levels[band] / 255 * 0.26;
  if (distance <= 1.03 || distance >= edge) return null;
  return { char: '+', color: RING_COLORS[Math.floor(band / 20) % 3] };
}

function draw() {
    if (analyser) analyser.getByteFrequencyData(levels);
    const bass = (levels[1] + levels[2] + levels[3]) / 3 / 255;
    const radius = 0.78 + bass * 0.04;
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
    button.onclick = () => playSong(index);
    item.append(button);
    $('songs').append(item);
});

auudio.onplay = () => startAnalyser();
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