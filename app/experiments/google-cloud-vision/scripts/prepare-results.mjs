import { mkdir } from 'node:fs/promises';

// Var olan kayıtları silmeden sonuç klasörünü hazırla. Ağ isteği yapılmaz.
await mkdir(new URL('../results/', import.meta.url), { recursive: true });
