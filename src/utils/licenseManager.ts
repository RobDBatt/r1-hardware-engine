import * as vscode from 'vscode';

const SUPABASE_URL = 'https://cwlwwrtxgdmvslplbrzf.supabase.co';
const VALIDATE_ENDPOINT = `${SUPABASE_URL}/functions/v1/validate-license`;

export class LicenseManager {
  static readonly KEY_STORAGE_ID = 'r1_hardware_pro_key';

  /**
   * Activates Pro by validating the key against the Supabase backend,
   * then stores it in VS Code's encrypted secrets API.
   */
  static async activatePro(
    key: string,
    context: vscode.ExtensionContext
  ): Promise<{ success: boolean; message: string }> {
    // Basic format check first (R1-PRO-XXXXXXXX)
    const isValidFormat = /^R1-PRO-[A-Z0-9]{8}$/.test(key.trim().toUpperCase());
    if (!isValidFormat) {
      return { success: false, message: 'Invalid key format. Expected: R1-PRO-XXXXXXXX' };
    }

    try {
      const machineId = vscode.env.machineId;

      const response = await fetch(VALIDATE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          license_key: key.trim().toUpperCase(),
          machine_id: machineId,
        }),
      });

      const result = await response.json() as { valid: boolean; email?: string; error?: string };

      if (result.valid) {
        // Store in VS Code's encrypted secrets — persists across sessions
        await context.secrets.store(this.KEY_STORAGE_ID, key.trim().toUpperCase());
        await vscode.commands.executeCommand('setContext', 'r1hardware.isPro', true);
        return {
          success: true,
          message: `Pro activated! Welcome${result.email ? `, ${result.email}` : ''}. 🎉`,
        };
      } else {
        return {
          success: false,
          message: result.error || 'License key not found. Check your key and try again.',
        };
      }
    } catch (err) {
      console.error('License validation error:', err);
      return {
        success: false,
        message: 'Could not reach license server. Check your connection and try again.',
      };
    }
  }

  /**
   * Checks if Pro is active by reading from VS Code's encrypted secrets.
   * Called on extension startup and whenever Pro status is needed.
   */
  static async isProActive(context: vscode.ExtensionContext): Promise<boolean> {
    const storedKey = await context.secrets.get(this.KEY_STORAGE_ID);
    if (!storedKey) return false;

    // Validate format of stored key as a sanity check
    const isValidFormat = /^R1-PRO-[A-Z0-9]{8}$/.test(storedKey);
    if (!isValidFormat) {
      await context.secrets.delete(this.KEY_STORAGE_ID);
      return false;
    }

    return true;
  }

  /**
   * Deactivates Pro and clears stored key.
   */
  static async deactivatePro(context: vscode.ExtensionContext): Promise<void> {
    await context.secrets.delete(this.KEY_STORAGE_ID);
    await vscode.commands.executeCommand('setContext', 'r1hardware.isPro', false);
  }
}
