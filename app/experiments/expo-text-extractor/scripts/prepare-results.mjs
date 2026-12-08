import { mkdir } from 'node:fs/promises';

// Git boş klasörleri saklamaz; kurulumda boş sonuç klasörünü yeniden oluştur.
await mkdir(new URL('../results/', import.meta.url), { recursive: true });
