import { DataSource } from 'typeorm';
import { loadEnv } from '../config/load-env.js';
import { buildDataSourceOptions } from './database.options.js';

export default new DataSource(buildDataSourceOptions(await loadEnv()));
