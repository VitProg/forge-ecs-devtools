import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { read } from './lib.mjs';
import { prepare } from './prepare.mjs';
import { publish } from './publish.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const config = read(path.join(root, 'scripts/release/config.json'));
const [command, ...args] = process.argv.slice(2);
const option = (name) => {
    return (
        args
            .find((arg) => {
                return arg.startsWith('--' + name + '=');
            })
            ?.slice(name.length + 3)
    );
};

try {
    if (command === 'prepare') {
        const selected = option('packages');

        if (!selected) {
            throw Error('Supply --packages=core=0.5.4 or a comma-separated package list');
        }

        console.log(prepare(root, config, selected, option('from')));
    } else if (command === 'publish') {
        const file = option('plan');

        if (!file) {
            throw Error('Supply --plan=<absolute path to reviewed release.json>');
        }

        console.log(
            publish(root, config, path.resolve(file), args.includes('--dry-run')),
        );
    } else {
        throw Error(
            'Usage: release prepare --packages=<name[=version],...> [--from=tag] | publish --plan=<file> [--dry-run]',
        );
    }
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
