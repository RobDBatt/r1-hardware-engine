import * as vscode from 'vscode';

const PROMPTED_KEY = 'r1-engine.feedbackPrompted';

/**
 * One-time, dismissible nudge shown after a model actually launches — the
 * moment the extension has demonstrably helped. Local state only: it records
 * that the prompt was shown, never what the user answered. Nothing is sent.
 */
export async function maybePromptForFeedback(context: vscode.ExtensionContext): Promise<void> {
    if (context.globalState.get<boolean>(PROMPTED_KEY)) return;
    await context.globalState.update(PROMPTED_KEY, true);

    const selection = await vscode.window.showInformationMessage(
        'Is R1 Hardware Engine useful? A star or rating helps other people find it.',
        'Star on GitHub',
        'Rate on Open VSX'
    );

    if (selection === 'Star on GitHub') {
        vscode.env.openExternal(vscode.Uri.parse('https://github.com/RobDBatt/r1-hardware-engine'));
    } else if (selection === 'Rate on Open VSX') {
        vscode.env.openExternal(vscode.Uri.parse('https://open-vsx.org/extension/R1Hardware/r1-hardware-engine/reviews'));
    }
}
