const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true, app: 'ANTIDOTE Community' }));
app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const voiceRooms = [
  { id: 'principal', name: 'Sala Principal', limit: 12, icon: '🔊' },
  { id: 'duos', name: 'Duos', limit: 2, icon: '🎧' },
  { id: 'squad1', name: 'Squad 1', limit: 4, icon: '🎮' },
  { id: 'squad2', name: 'Squad 2', limit: 4, icon: '🎮' },
  { id: 'musica', name: 'Música 24/7', limit: 16, icon: '🎵' },
  { id: 'afk', name: 'AFK', limit: 10, icon: '💤' }
];

const games = [
  { name: 'Fortnite', players: 1234, img: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=500&auto=format&fit=crop' },
  { name: 'Valorant', players: 987, img: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=500&auto=format&fit=crop' },
  { name: 'Minecraft', players: 876, img: 'https://images.unsplash.com/photo-1607853202273-797f1c22a38e?q=80&w=500&auto=format&fit=crop' },
  { name: 'FiveM RP', players: 765, img: 'https://images.unsplash.com/photo-1493711662062-fa541adb3fc8?q=80&w=500&auto=format&fit=crop' },
  { name: 'Among Us', players: 432, img: 'https://images.unsplash.com/photo-1611996575749-79a3a250f948?q=80&w=500&auto=format&fit=crop' }
];

const events = [
  { title: 'Torneo de Fortnite', desc: 'Demuestra tus habilidades y gana premios exclusivos.', date: '24 Jun', time: '18:00', participants: 128 },
  { title: 'Noche de Juegos', desc: 'Juega con la comunidad y conoce gente nueva.', date: '26 Jun', time: '20:00', participants: 64 },
  { title: 'Roleplay Night', desc: 'Evento especial de FiveM con premios por actividad.', date: '28 Jun', time: '21:00', participants: 92 }
];

const users = new Map();
let messages = [{ user: 'Sistema', text: 'Bienvenido a ANTIDOTE Community 🔥', time: 'ahora', system: true }];
let announcements = [
  { title: 'Servidor abierto', body: 'La comunidad está activa. Únete a una sala y juega con todos.', pin: true },
  { title: 'Reglas actualizadas', body: 'Respeta a los demás, no spam y cero toxicidad.', pin: false }
];

function clean(v, max = 120) { return String(v || '').replace(/[<>]/g, '').slice(0, max).trim(); }
function randomAvatar(name) { return `https://api.dicebear.com/8.x/adventurer/svg?seed=${encodeURIComponent(name)}`; }
function publicUsers() { return [...users.values()].map(u => ({ id: u.id, name: u.name, avatar: u.avatar, xp: u.xp, level: Math.floor(u.xp / 100) + 1, room: u.room, muted: u.muted })); }
function roomStats() { return voiceRooms.map(r => ({ ...r, count: publicUsers().filter(u => u.room === r.id).length })); }
function topUsers() { return publicUsers().sort((a, b) => b.xp - a.xp).slice(0, 10); }
function emitState() {
  io.emit('state', {
    users: publicUsers(), rooms: roomStats(), top: topUsers(), messages: messages.slice(-70), announcements, games, events,
    stats: { totalMembers: 12458 + users.size, online: users.size, voiceRooms: voiceRooms.length, activeGames: games.length }
  });
}

io.on('connection', socket => {
  socket.on('join', name => {
    const safeName = clean(name, 18) || 'Invitado';
    users.set(socket.id, { id: socket.id, name: safeName, avatar: randomAvatar(safeName), xp: Math.floor(Math.random() * 800) + 100, room: null, muted: false });
    messages.push({ user: 'Sistema', text: `${safeName} entró a la comunidad`, time: 'ahora', system: true });
    emitState();
  });

  socket.on('chat', text => {
    const user = users.get(socket.id); if (!user) return;
    const msg = clean(text, 250); if (!msg) return;
    user.xp += 15;
    messages.push({ user: user.name, avatar: user.avatar, text: msg, time: 'ahora' });
    emitState();
  });

  socket.on('joinRoom', roomId => {
    const user = users.get(socket.id); const room = voiceRooms.find(r => r.id === roomId);
    if (!user || !room) return;
    const count = publicUsers().filter(u => u.room === room.id).length;
    if (user.room !== room.id && count >= room.limit) return socket.emit('notice', 'Esa sala está llena bro');
    const oldRoom = user.room;
    if (oldRoom) socket.leave(`voice:${oldRoom}`);
    user.room = room.id; user.xp += 25;
    socket.join(`voice:${room.id}`);
    const peers = publicUsers().filter(u => u.room === room.id && u.id !== socket.id);
    socket.emit('voicePeers', peers);
    socket.to(`voice:${room.id}`).emit('voiceUserJoined', { id: user.id, name: user.name, avatar: user.avatar, muted: user.muted });
    messages.push({ user: 'Sistema', text: `${user.name} se unió a ${room.name}`, time: 'ahora', system: true });
    emitState();
  });

  socket.on('leaveRoom', () => {
    const user = users.get(socket.id); if (!user || !user.room) return;
    const oldRoom = user.room; user.room = null;
    socket.leave(`voice:${oldRoom}`);
    socket.to(`voice:${oldRoom}`).emit('voiceUserLeft', socket.id);
    emitState();
  });

  socket.on('toggleMute', muted => {
    const user = users.get(socket.id); if (!user) return;
    user.muted = !!muted;
    if (user.room) socket.to(`voice:${user.room}`).emit('voiceMuted', { id: socket.id, muted: user.muted });
    emitState();
  });

  socket.on('webrtc-offer', ({ to, offer }) => socket.to(to).emit('webrtc-offer', { from: socket.id, offer }));
  socket.on('webrtc-answer', ({ to, answer }) => socket.to(to).emit('webrtc-answer', { from: socket.id, answer }));
  socket.on('webrtc-ice', ({ to, candidate }) => socket.to(to).emit('webrtc-ice', { from: socket.id, candidate }));

  socket.on('announce', data => {
    const user = users.get(socket.id); if (!user) return;
    const title = clean(data?.title, 50) || 'Anuncio';
    const body = clean(data?.body, 180); if (!body) return;
    announcements.unshift({ title, body, by: user.name, pin: false });
    announcements = announcements.slice(0, 20);
    user.xp += 40;
    emitState();
  });

  socket.on('disconnect', () => {
    const user = users.get(socket.id);
    if (user) {
      if (user.room) socket.to(`voice:${user.room}`).emit('voiceUserLeft', socket.id);
      messages.push({ user: 'Sistema', text: `${user.name} salió de la comunidad`, time: 'ahora', system: true });
    }
    users.delete(socket.id);
    emitState();
  });
});

server.listen(PORT, () => console.log(`ANTIDOTE Community listo en puerto ${PORT}`));
