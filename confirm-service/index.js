// confirm-service/index.js
// Servicio GraphQL de confirmaciones de asistencia (RSVP) a eventos
// Puerto: 4001 | Base de datos: confirmsDB en MongoDB Atlas
// NOTA: este servicio NO verifica JWT; la autenticación la aplica el API Gateway

require('dotenv').config();
const express    = require('express');
const mongoose   = require('mongoose');
const cors       = require('cors');
const { ApolloServer }    = require('@apollo/server');
const { expressMiddleware } = require('@apollo/server/express4');

const app = express();

//   Conexión a MongoDB Atlas  
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('[confirm-service] Conectado a MongoDB Atlas — confirmsDB'))
  .catch(err => console.error('[confirm-service] Error MongoDB:', err.message));

//   Modelo de Confirmación   
// Registra la asistencia de un usuario a un evento con su estado y nota opcional
const confirmSchema = new mongoose.Schema({
  eventId:  { type: String, required: true },   // _id del evento al que se confirma
  userId:   { type: String, required: true },   // _id del usuario que confirma
  userName: { type: String, default: '' },
  status:   { type: String, enum: ['asistire', 'tal_vez', 'no_ire'], default: 'asistire' },
  note:     { type: String, default: '', trim: true }
}, { timestamps: true });

// Índice único: un usuario solo puede tener una confirmación por evento
confirmSchema.index({ eventId: 1, userId: 1 }, { unique: true });

// El 3er argumento fuerza el nombre exacto "Confirms" en Atlas (evita pluralización automática)
const Confirm = mongoose.model('Confirm', confirmSchema, 'Confirms');

//   Schema GraphQL   
const typeDefs = `#graphql
  type Confirm {
    id: ID!
    eventId: ID!
    userId: ID!
    userName: String
    status: String!       # "asistire" | "tal_vez" | "no_ire"
    note: String
    createdAt: String
  }

  # Agrupa las confirmaciones de un evento con conteos por tipo de respuesta
  type EventAttendance {
    eventId: ID!
    asistire: Int!
    talVez: Int!
    noIre: Int!
    confirms: [Confirm]
  }

  type Query {
    getConfirmsByEvent(eventId: ID!): EventAttendance
    getConfirmsByUser(userId: ID!): [Confirm]
    getAllConfirms: [Confirm]
  }

  type Mutation {
    addConfirm(eventId: ID!, userId: ID!, userName: String, status: String!, note: String): Confirm
    updateConfirm(id: ID!, status: String!, note: String): Confirm
    cancelConfirm(id: ID!): Boolean
  }
`;

//   Resolvers GraphQL     ─
const resolvers = {
  Query: {
    // Devuelve todas las confirmaciones de un evento con conteo por tipo de respuesta
    getConfirmsByEvent: async (_, { eventId }) => {
      const confirmaciones = await Confirm.find({ eventId });
      return {
        eventId,
        asistire: confirmaciones.filter(c => c.status === 'asistire').length,
        talVez:   confirmaciones.filter(c => c.status === 'tal_vez').length,
        noIre:    confirmaciones.filter(c => c.status === 'no_ire').length,
        confirms: confirmaciones,
      };
    },

    // Devuelve todas las confirmaciones registradas por un usuario
    getConfirmsByUser: async (_, { userId }) => {
      return Confirm.find({ userId });
    },

    // Devuelve todas las confirmaciones del sistema (uso administrativo o de debug)
    getAllConfirms: async () => {
      return Confirm.find({});
    },
  },

  Mutation: {
    // Crea o actualiza un RSVP para (eventId, userId); upsert evita duplicados
    addConfirm: async (_, { eventId, userId, userName, status, note }) => {
      // findOneAndUpdate con upsert: si ya existía, actualiza; si no, crea
      const confirmacion = await Confirm.findOneAndUpdate(
        { eventId, userId },
        { eventId, userId, userName: userName || '', status, note: note || '' },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      return confirmacion;
    },

    // Actualiza el estado o la nota de una confirmación existente por su ID
    updateConfirm: async (_, { id, status, note }) => {
      const actualizada = await Confirm.findByIdAndUpdate(
        id,
        { status, note: note || '' },
        { new: true }
      );
      if (!actualizada) throw new Error('Confirmación no encontrada');
      return actualizada;
    },

    // Elimina una confirmación (el usuario cancela su RSVP)
    cancelConfirm: async (_, { id }) => {
      const resultado = await Confirm.findByIdAndDelete(id);
      return !!resultado; // true si se eliminó, false si el ID no existía
    },
  },

  // Resolver de campos del tipo Confirm para mapear _id y fechas de Mongoose
  Confirm: {
    id:        (parent) => parent._id?.toString(),
    createdAt: (parent) => parent.createdAt?.toISOString(),
  },
};

//   Iniciar Apollo Server y Express      
async function iniciarServidor() {
  const server = new ApolloServer({ typeDefs, resolvers });
  await server.start();

  app.use(cors());
  app.use(express.json());

  // Montar el servidor GraphQL en la ruta /graphql
  app.use('/graphql', expressMiddleware(server));

  const PORT = process.env.PORT || 4001;
  app.listen(PORT, () =>
    console.log(`[confirm-service] Escuchando en puerto ${PORT} — GraphQL en /graphql`)
  );
}

iniciarServidor();
