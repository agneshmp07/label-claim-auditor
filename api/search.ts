// Vercel function for GET /api/search (product search and lookup on Open Food Facts).
import { createSearchHandler } from '../src/http.js';

export default createSearchHandler({ perHour: Number(process.env.SEARCHES_PER_HOUR ?? 120) });
