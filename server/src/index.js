import { config } from './config.js';
import { openDb, ensureOwner } from './db.js';
import { createApp } from './app.js';

const db = openDb();
ensureOwner(db);
createApp(db).listen(config.port, () => console.log(`Sog'lom Mahalla API: http://localhost:${config.port}`));
