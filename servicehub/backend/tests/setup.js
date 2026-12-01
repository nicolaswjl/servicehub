// Roda antes dos testes. Se existir backend/.env.test, usa o banco de TESTE dele
// (assim os testes não mexem no banco de desenvolvimento).
import dotenv from 'dotenv';
import { existsSync } from 'node:fs';

if (existsSync('.env.test')) dotenv.config({ path: '.env.test', override: true });
