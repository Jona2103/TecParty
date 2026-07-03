// auth-service/index.js
// Servicio de autenticación: registro, login y verificación de JWT
// Puerto: 3000 | Base de datos: usersDB en MongoDB Atlas

require('dotenv').config();
const express  = require('express');
const mongoose = require('mongoose');
const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

//   Conexión a MongoDB Atlas  
// La URI proviene de la variable de entorno MONGO_URI (definida en .env / Docker Compose)
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('[auth-service] Conectado a MongoDB Atlas — usersDB'))
  .catch(err => console.error('[auth-service] Error MongoDB:', err.message));

//   Modelo de Usuario   
// Almacena nombre, correo (único), contraseña hasheada y rol del usuario
const userSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true }, // hash bcrypt — nunca texto plano
  role:     { type: String, enum: ['student', 'admin'], default: 'student' }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);

//   POST /register     
// Registra un nuevo usuario; rechaza correos duplicados y hashea la contraseña
app.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Verificar que no exista un usuario con el mismo correo
    const usuarioExistente = await User.findOne({ email: email.toLowerCase() });
    if (usuarioExistente) {
      return res.status(409).json({ error: 'El correo ya está registrado' });
    }

    // Hashear contraseña con bcrypt — costo 10 equilibra seguridad y velocidad
    const passwordHasheada = await bcrypt.hash(password, 10);

    const nuevoUsuario = new User({ name, email, password: passwordHasheada });
    await nuevoUsuario.save();

    res.status(201).json({
      userId: nuevoUsuario._id,
      name:   nuevoUsuario.name,
      email:  nuevoUsuario.email,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

//   POST /login  
// Autentica al usuario y devuelve un JWT firmado con expiración de 24 horas
app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Buscar usuario por correo electrónico
    const usuario = await User.findOne({ email: email.toLowerCase() });
    if (!usuario) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    // Comparar contraseña ingresada con el hash almacenado en la base de datos
    const contrasenaCorrecta = await bcrypt.compare(password, usuario.password);
    if (!contrasenaCorrecta) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    // Generar JWT firmado con el secreto de entorno; payload mínimo para identificar al usuario
    const token = jwt.sign(
      { userId: usuario._id, email: usuario.email, name: usuario.name, role: usuario.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({ token, userId: usuario._id, name: usuario.name, email: usuario.email, role: usuario.role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

//   GET /verify  
// Valida el JWT recibido en el header Authorization; solo se llama desde servicios internos
app.get('/verify', (req, res) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ valid: false, error: 'Token no proporcionado' });
    }

    // Extraer el token descartando el prefijo "Bearer "
    const token = authHeader.split(' ')[1];

    // jwt.verify lanza excepción si el token está expirado o la firma es inválida
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    res.json({
      valid: true,
      user: {
        userId: decoded.userId,
        email:  decoded.email,
        name:   decoded.name,
        role:   decoded.role,
      },
    });
  } catch (err) {
    // Token inválido, expirado o manipulado
    res.status(401).json({ valid: false, error: 'Token inválido o expirado' });
  }
});

//   Iniciar servidor    
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`[auth-service] Escuchando en puerto ${PORT}`));
