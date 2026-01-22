import * as vscode from 'vscode';

export class HardwareDataProvider implements vscode.TreeDataProvider<HardwareItem> {
    getTreeItem(element: HardwareItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: HardwareItem): Thenable<HardwareItem[]> {
        if (element) {
            return Promise.resolve([]);
        }

        return Promise.resolve([
            new HardwareItem('GPU: Detected', 'NVIDIA RTX 4090', vscode.TreeItemCollapsibleState.None),
            new HardwareItem('VRAM: Optimal', '24GB / 24GB', vscode.TreeItemCollapsibleState.None),
            new HardwareItem('Status', 'Pro Mode Active', vscode.TreeItemCollapsibleState.None)
        ]);
    }
}

class HardwareItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        private readonly version: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(label, collapsibleState);
        this.tooltip = `${this.label}-${this.version}`;
        this.description = this.version;
    }
}
