import * as vscode from 'vscode';

export class ReleaseNotes {
    private static readonly LAST_NOTIFIED_VERSION_KEY = 'r1-engine.lastNotifiedVersion';

    static async showIfNew(context: vscode.ExtensionContext) {
        const extension = vscode.extensions.getExtension('R1Hardware.r1-hardware-engine');
        if (!extension) {
            console.warn('R1 Engine: Could not find extension R1Hardware.r1-hardware-engine for release notes check.');
            return;
        }
        const currentVersion = extension.packageJSON.version;
        const lastNotifiedVersion = context.globalState.get<string>(this.LAST_NOTIFIED_VERSION_KEY);

        if (!currentVersion || currentVersion === lastNotifiedVersion) return;

        // Always record the version so nothing is shown twice.
        await context.globalState.update(this.LAST_NOTIFIED_VERSION_KEY, currentVersion);

        // Say nothing on a fresh install (the first-run scan is the welcome) or
        // on a patch release; only an upgrade across a minor/major boundary is news.
        const minor = (v: string) => v.split('.').slice(0, 2).join('.');
        if (!lastNotifiedVersion || minor(lastNotifiedVersion) === minor(currentVersion)) return;

        const selection = await vscode.window.showInformationMessage(
            `R1 Hardware Engine updated to v${currentVersion}. Fit verdicts may differ from before.`,
            'What\'s New',
            'Report Hardware Stats'
        );

        if (selection === 'What\'s New') {
            vscode.env.openExternal(vscode.Uri.parse('https://github.com/RobDBatt/r1-hardware-engine/blob/HEAD/CHANGELOG.md'));
        } else if (selection === 'Report Hardware Stats') {
            vscode.env.openExternal(vscode.Uri.parse('https://github.com/RobDBatt/r1-hardware-engine/issues/new?template=hardware_report.md'));
        }
    }
}
