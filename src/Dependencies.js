let Log = require('./Log');
let PackageManager = require('./PackageManager');
let { PackageDependency } = require('./PackageDependency');

class Dependencies {
    /** @type {PackageDependency[]} */
    items = [];

    requiresReload = false;

    /**
     * Create a new Dependencies instance.
     *
     * @param {import('./PackageDependency').Dependency[]} deps
     */
    enqueue(deps, requiresReload = false) {
        this.items.push(...deps.filter(dep => dep).map(PackageDependency.from));
        this.requiresReload = this.requiresReload || requiresReload;

        return this;
    }

    /**
     * Install all dependencies that aren't available.
     */
    async install() {
        const packages = await this.installablePackages();

        if (!packages.length) {
            return;
        }

        await this.execute(this.buildInstallCommand(packages));
    }

    async installablePackages() {
        const results = await Promise.all(
            this.items.map(async dep => {
                if (await dep.needsInstallation()) {
                    return dep;
                }

                return null;
            })
        );

        return /** @type {PackageDependency[]} */ (results.filter(Boolean));
    }

    /**
     * Execute the install command using spawn (no shell interpolation).
     *
     * @param {PackageDependency[]} deps
     */
    async execute(deps) {
        Log.feedback(
            'Additional dependencies must be installed. This will only take a moment.'
        );

        const { cmd, args } = this.buildInstallCommand(deps);

        Log.feedback(`Running: ${cmd} ${args.join(' ')}`);

        const childProcess = require('child_process');

        await new Promise((resolve, reject) => {
            const proc = childProcess.spawn(cmd, args, { stdio: 'inherit', shell: false });

            proc.on('close', code => {
                if (code === 0) {
                    resolve(undefined);
                } else {
                    reject(new Error(`Package install failed with exit code ${code}`));
                }
            });

            proc.on('error', reject);
        });

        this.respond();
    }

    /**
     * Build the install command and argument list.
     *
     * @param {PackageDependency[]} deps
     * @returns {{ cmd: string, args: string[] }}
     */
    buildInstallCommand(deps) {
        const packages = deps.map(dep => dep.package);

        switch (PackageManager.detect()) {
            case 'npm':
                return { cmd: 'npm', args: ['install', ...packages, '--save-dev', '--legacy-peer-deps'] };

            case 'yarn':
                return { cmd: 'yarn', args: ['add', ...packages, '--dev'] };
        }
    }

    /**
     * Complete the install process.
     */
    respond() {
        if (!this.requiresReload) {
            return;
        }

        Log.feedback('Finished. Please run Mix again.');

        if (process.env.NODE_ENV !== 'test') {
            process.exit(1);
        }
    }
}

module.exports = Dependencies;
