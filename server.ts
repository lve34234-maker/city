import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/place-search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.json({ results: [] });
      return;
    }

    const q = rawQ.slice(0, 120);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const results: Array<{
        id: string;
        label: string;
        sublabel: string;
        lat: number;
        lng: number;
        country: string;
        state: string;
        city: string;
        district: string;
      }> = [];
      const seen = new Set<string>();

      const pushUnique = (item: (typeof results)[number]) => {
        if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
        const key = `${item.lat.toFixed(3)}_${item.lng.toFixed(3)}_${item.label}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push(item);
      };

      const photonPromise = fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6`,
        {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': 'KoreaCityDestruction3D/1.0' },
        }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const nominatimPromise = fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=ko,en&limit=6&q=${encodeURIComponent(q)}`,
        {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'KoreaCityDestruction3D/1.0 (https://ai.studio)',
          },
        }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const [nomData, photonData] = await Promise.all([nominatimPromise, photonPromise]);

      if (Array.isArray(nomData)) {
        for (const item of nomData as Array<{
          place_id?: number;
          lat?: string;
          lon?: string;
          name?: string;
          display_name?: string;
          address?: {
            country?: string;
            state?: string;
            province?: string;
            city?: string;
            town?: string;
            county?: string;
            borough?: string;
            suburb?: string;
            quarter?: string;
          };
        }>) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          const addr = item.address ?? {};
          const city = addr.city || addr.town || addr.county || addr.state || '';
          const district = addr.borough || addr.suburb || addr.quarter || '';
          const label = item.name || district || city || item.display_name?.split(',')[0]?.trim() || q;
          const sub = [addr.country, addr.province || addr.state, city, district]
            .filter(Boolean)
            .join(' · ');
          pushUnique({
            id: `nom_${item.place_id ?? label}_${lat.toFixed(4)}`,
            label,
            sublabel: sub || item.display_name || '',
            lat,
            lng,
            country: addr.country || '',
            state: addr.province || addr.state || '',
            city: city || label,
            district,
          });
        }
      }

      const pFeatures = (photonData as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            country?: string;
            state?: string;
            city?: string;
            district?: string;
            suburb?: string;
          };
        }>;
      } | null)?.features;

      if (Array.isArray(pFeatures)) {
        for (const f of pFeatures) {
          const coords = f.geometry?.coordinates;
          const p = f.properties;
          if (!coords || coords.length < 2 || !p) continue;
          const name = p.name || p.city || p.state || p.country;
          if (!name) continue;
          const sub = [p.country, p.state, p.city, p.district || p.suburb]
            .filter(Boolean)
            .join(' · ');
          pushUnique({
            id: `ph_${p.osm_id ?? name}_${coords[1]}_${coords[0]}`,
            label: name,
            sublabel: sub,
            lat: coords[1],
            lng: coords[0],
            country: p.country || '',
            state: p.state || '',
            city: p.city || p.name || '',
            district: p.district || p.suburb || '',
          });
        }
      }

      res.json({ results: results.slice(0, 8) });
    } catch {
      res.json({ results: [] });
    } finally {
      clearTimeout(timeout);
    }
  });

  const server = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
