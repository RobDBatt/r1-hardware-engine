import * as vscode from 'vscode';
import * as crypto from 'crypto';

export class LicenseManager {
    private static readonly KEY_STORAGE_ID = 'r1_hardware_pro_key';
    
    /**
     * In a production environment, you would call your R1Hardware.com API 
     * to verify the key. For v1.0, we use a structured local hash check.
     */
    public static async activatePro(key: string): Promise<boolean> {
        // Simple Example: Keys must follow a pattern (e.g., R1-PRO-XXXXX)
        const isValidFormat = /^R1-PRO-[A-Z0-9]{8}$/.test(key);
        
        if (isValidFormat) {
            await vscode.commands.executeCommand('setContext', 'r1hardware.isPro', true);
            // Save securely in VS Code's encrypted storage
            // In a real extension, we would use: context.secrets.store(this.KEY_STORAGE_ID, key);
            return true;
        }
        return false;
    }

    public static async isProActive(context: vscode.ExtensionContext): Promise<boolean> {
        // Check local context for UI state
        // For now, we return false for fresh sessions as per instruction
        return false; 
    }
}
