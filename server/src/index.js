import { config } from './config.js';
import { openDb, ensureAdmin } from './db.js';
import { createApp } from './app.js';

const db = openDb();
ensureAdmin(db);
createApp(db).listen(config.port, () => console.log(`Sog'lom Mahalla API: http://localhost:${config.port}`));
