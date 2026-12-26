// Raw readings (JSON lines on stdin) through the app's own parser, given as the first argument.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

// The app's imports have no file extension; Metro adds it there, this does it here.
registerHooks({
  resolve: (name, context, next) => next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
});

const { parseReading } = await import(pathToFileURL(process.argv[2]));
for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
  const raw = JSON.parse(line);
  const { kind, label } = parseReading(raw, raw.file);
  console.log(JSON.stringify({ dosya: raw.file, tur: kind, ...(label && { metin: label.ingredientsText, tam: label.complete }) }));
}
