import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import clientRoutes from './routes/clients.js';
import professionalRoutes from './routes/professionals.js';
import serviceCategoryRoutes from './routes/serviceCategories.js';
import serviceRoutes from './routes/services.js';
import appointmentRoutes from './routes/appointments.js';
import availabilityRoutes from './routes/availability.js';
import companyRoutes from './routes/company.js';
import paymentRoutes from './routes/payments.js';
import financeRoutes from './routes/finance.js';
import expenseRoutes from './routes/expenses.js';
import notificationRoutes from './routes/notifications.js';
import auditLogRoutes from './routes/auditLogs.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './docs/openapi.js';
import { errorHandler } from './middlewares/errorHandler.js';

// Separamos "app" de "server" para poder testar a API sem abrir uma porta.
const app = express();

if (env.trustProxy) app.set('trust proxy', env.trustProxy);

app.use(helmet());
app.use(cors({ origin: env.frontendUrl }));
app.use(express.json({ limit: '100kb' }));

// Documentação: /docs (Swagger UI) e /openapi.json (o documento em si)
app.get('/openapi.json', (req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/health', healthRoutes);
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/clients', clientRoutes);
app.use('/professionals', professionalRoutes);
app.use('/service-categories', serviceCategoryRoutes);
app.use('/services', serviceRoutes);
app.use('/appointments', appointmentRoutes);
app.use('/availability', availabilityRoutes);
app.use('/company', companyRoutes);
app.use('/payments', paymentRoutes);
app.use('/finance', financeRoutes);
app.use('/expenses', expenseRoutes);
app.use('/notifications', notificationRoutes);
app.use('/audit-logs', auditLogRoutes);
app.use('/dashboard', dashboardRoutes);
app.use('/reports', reportRoutes);

// Rota não encontrada
app.use((req, res) => {
  res.status(404).json({ message: 'Rota não encontrada' });
});

// Sempre por último: captura erros de todas as rotas acima.
app.use(errorHandler);

export default app;
