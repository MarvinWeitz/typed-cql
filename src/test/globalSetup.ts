import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cdsTyper = join(root, 'node_modules', '.bin', 'cds-typer');
const model = join(root, 'src', 'test', 'cap-project', 'db', 'schema.cds');
const outDir = join(root, 'src', 'test', '@cds-models');

export default function setup() {
  execFileSync(cdsTyper, [model, '--outputDirectory', outDir], { stdio: 'inherit' });
}
