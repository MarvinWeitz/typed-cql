import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// The script itself, run with Node: the launcher in node_modules/.bin does not start on Windows.
const cdsTyper = join(root, 'node_modules', '@cap-js', 'cds-typer', 'lib', 'cli.js');
// The service model includes the db model, so both namespaces get generated.
const model = join(root, 'src', 'test', 'cap-project', 'srv', 'service.cds');
const outDir = join(root, 'src', 'test', '@cds-models');

export default function setup() {
  execFileSync(process.execPath, [cdsTyper, model, '--outputDirectory', outDir], { stdio: 'inherit' });
}
