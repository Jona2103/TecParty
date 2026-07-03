// event-service/index.js
// Servicio REST de eventos universitarios: CRUD completo
// Puerto: 3001 | Base de datos: eventsDB en MongoDB Atlas

require('dotenv').config();
const express  = require('express');
const mongoose = require('mongoose');
const axios    = require('axios');
const cors     = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// URL del auth-service para verificar tokens JWT internamente (DNS de Docker Compose)
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:3000';

// ── Conexión a MongoDB Atlas  ───
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('[event-service] Conectado a MongoDB Atlas — eventsDB'))
  .catch(err => console.error('[event-service] Error MongoDB:', err.message));

// ── Modelo de Evento  ───────────
// Representa un evento universitario con categoría, ubicación, fechas y organizador
const eventSchema = new mongoose.Schema({
  title:         { type: String, required: true, trim: true },
  description:   { type: String, required: true },
  category:      { type: String, enum: ['fiesta', 'academico', 'deportivo', 'cultural', 'otro'], required: true },
  location:      { type: String, required: true },
  startDate:     { type: Date, required: true },           // ISO 8601
  endDate:       { type: Date },
  imageUrl:      { type: String, default: '' },
  organizerId:   { type: String, required: true },         // userId del creador
  organizerName: { type: String, default: '' },
  capacity:      { type: Number, default: 0 },             // 0 = ilimitado
  status:        { type: String, enum: ['activo', 'cancelado', 'finalizado'], default: 'activo' }
}, { timestamps: true });

const Event = mongoose.model('Event', eventSchema);

// ── Middleware de autenticación  
// Delega la verificación del JWT al auth-service e inyecta req.user en la petición
async function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token de autenticación requerido' });
    }

    // Llamar al auth-service para validar la firma y expiración del token
    const respuesta = await axios.get(`${AUTH_SERVICE_URL}/verify`, {
      headers: { Authorization: authHeader },
    });

    if (!respuesta.data.valid) {
      return res.status(401).json({ error: 'Token inválido o expirado' });
    }

    // Inyectar datos del usuario decodificado para uso en los handlers siguientes
    req.user = respuesta.data.user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'No autorizado' });
  }
}

// ── GET /events  ─
// Lista eventos; soporta filtros por categoría, organizador y fecha próxima
app.get('/events', async (req, res) => {
  try {
    const { category, organizerId, upcoming } = req.query;
    const filtro = {};

    // Aplicar filtros opcionales según los query params recibidos
    if (category)    filtro.category    = category;
    if (organizerId) filtro.organizerId = organizerId;

    // upcoming=true → solo eventos con startDate en el futuro
    if (upcoming === 'true') filtro.startDate = { $gte: new Date() };

    const eventos = await Event.find(filtro).sort({ startDate: 1 });
    res.json(eventos);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /events/:id  
// Devuelve el detalle completo de un evento por su ID de MongoDB
app.get('/events/:id', async (req, res) => {
  try {
    const evento = await Event.findById(req.params.id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });
    res.json(evento);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /events  
// Crea un nuevo evento; el organizerId se extrae del JWT, no del body
app.post('/events', verifyToken, async (req, res) => {
  try {
    const { title, description, category, location, startDate, endDate,
            imageUrl, capacity } = req.body;

    const nuevoEvento = new Event({
      title, description, category, location,
      startDate: new Date(startDate),
      endDate:   endDate ? new Date(endDate) : undefined,
      imageUrl:  imageUrl || '',
      organizerId:   req.user.userId,   // viene del JWT decodificado por auth-service
      organizerName: req.user.name || '',
      capacity:      capacity || 0,
    });

    await nuevoEvento.save();
    res.status(201).json({ message: 'Evento creado exitosamente', event: nuevoEvento });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── PUT /events/:id  
// Actualiza un evento; solo el organizador original (por organizerId) puede hacerlo
app.put('/events/:id', verifyToken, async (req, res) => {
  try {
    const evento = await Event.findById(req.params.id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

    // Comparar organizerId del evento con el userId del JWT; ambos como string
    if (evento.organizerId !== req.user.userId.toString()) {
      return res.status(403).json({ error: 'Solo el organizador puede editar este evento' });
    }

    const { title, description, category, location, startDate, endDate,
            imageUrl, capacity, status } = req.body;

    // Actualizar solo los campos que llegaron en el body (patch parcial)
    if (title       !== undefined) evento.title       = title;
    if (description !== undefined) evento.description = description;
    if (category    !== undefined) evento.category    = category;
    if (location    !== undefined) evento.location    = location;
    if (startDate   !== undefined) evento.startDate   = new Date(startDate);
    if (endDate     !== undefined) evento.endDate     = new Date(endDate);
    if (imageUrl    !== undefined) evento.imageUrl    = imageUrl;
    if (capacity    !== undefined) evento.capacity    = capacity;
    if (status      !== undefined) evento.status      = status;

    await evento.save();
    res.json({ message: 'Evento actualizado', event: evento });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── DELETE /events/:id  ─────────
// Elimina un evento; solo el organizador puede hacerlo
app.delete('/events/:id', verifyToken, async (req, res) => {
  try {
    const evento = await Event.findById(req.params.id);
    if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

    // Verificar que el usuario autenticado es el dueño del evento
    if (evento.organizerId !== req.user.userId.toString()) {
      return res.status(403).json({ error: 'Solo el organizador puede eliminar este evento' });
    }

    await evento.deleteOne();
    res.json({ message: 'Evento eliminado exitosamente' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Iniciar servidor  ───────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`[event-service] Escuchando en puerto ${PORT}`));
