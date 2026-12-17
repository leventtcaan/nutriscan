import { mkdir } from 'node:fs/promises';

// Boş klasör Git'te tutulmaz; mevcut sonuçları değiştirmeden oluşturulur.
await mkdir(new URL('../results/', import.meta.url), { recursive: true });
