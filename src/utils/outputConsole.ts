import * as vscode from 'vscode';

export class OutputConsole {
    private static channel = vscode.window.createOutputChannel("R1 Hardware Engine");

    static log(message: string, data?: any) {
        const timestamp = new Date().toLocaleTimeString();
        this.channel.appendLine(`[${timestamp}] ${message}`);
        if (data) {
            this.channel.appendLine(JSON.stringify(data, null, 2));
        }
    }
}
