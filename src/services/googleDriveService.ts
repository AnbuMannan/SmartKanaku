/**
 * Google Drive Service for Privacy-First Cloud Backups
 * Uses the appDataFolder to store hidden application data.
 */

const CLIENT_ID = (import.meta as any).env.VITE_GOOGLE_CLIENT_ID;
const SCOPES = 'https://www.googleapis.com/auth/drive.appdata';
const BACKUP_FILENAME = 'smartkanaku_backup.json';

class GoogleDriveService {
  private accessToken: string | null = null;
  private tokenClient: any = null;

  /**
   * Initialize the Google Identity Services client.
   */
  public initClient(onTokenReceived?: (token: string) => void): void {
    if (typeof window === 'undefined' || !(window as any).google) return;

    if (!CLIENT_ID) {
      console.warn('Google Drive Backup: VITE_GOOGLE_CLIENT_ID is missing. Cloud features will be disabled.');
      return;
    }

    try {
      this.tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (response: any) => {
          if (response.error !== undefined) {
            console.error('Google Auth Error:', response);
            return;
          }
          this.accessToken = response.access_token;
          if (onTokenReceived) onTokenReceived(response.access_token);
        },
      });
    } catch (err) {
      console.error('Failed to initialize Google Identity Services:', err);
    }
  }

  /**
   * Check if the service is ready to be used.
   */
  public isReady(): boolean {
    return !!this.tokenClient;
  }

  /**
   * Request an access token from the user.
   */
  public async signIn(): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.tokenClient) {
        reject(new Error('Google Identity Services not initialized.'));
        return;
      }

      // If we already have a token, return it
      if (this.accessToken) {
        resolve(this.accessToken);
        return;
      }

      // Otherwise, request a new one
      this.tokenClient.requestAccessToken({ prompt: 'consent' });
      
      // The callback in initClient will handle setting this.accessToken
      // We'll poll for it or use a separate promise if needed, but for simplicity:
      const checkToken = setInterval(() => {
        if (this.accessToken) {
          clearInterval(checkToken);
          resolve(this.accessToken);
        }
      }, 100);
    });
  }

  /**
   * Check if a previous backup exists in the appDataFolder.
   */
  public async checkIfBackupExists(): Promise<string | null> {
    if (!this.accessToken) throw new Error('Not authenticated');

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${BACKUP_FILENAME}'&fields=files(id, name)`,
      {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      }
    );

    const data = await response.json();
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
    return null;
  }

  /**
   * Upload the backup JSON data to the appDataFolder.
   * If a file already exists, it updates it; otherwise, it creates a new one.
   */
  public async uploadBackup(jsonData: string): Promise<void> {
    if (!this.accessToken) throw new Error('Not authenticated');

    const fileId = await this.checkIfBackupExists();
    const metadata = {
      name: BACKUP_FILENAME,
      parents: ['appDataFolder'],
    };

    const file = new Blob([jsonData], { type: 'application/json' });
    const formData = new FormData();
    formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    formData.append('file', file);

    let url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
    let method = 'POST';

    if (fileId) {
      url = `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`;
      method = 'PATCH';
    }

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Upload failed: ${error.error.message}`);
    }
  }

  /**
   * Download the backup file content from the appDataFolder.
   */
  public async downloadBackup(): Promise<string | null> {
    if (!this.accessToken) throw new Error('Not authenticated');

    const fileId = await this.checkIfBackupExists();
    if (!fileId) return null;

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error('Download failed');
    }

    return await response.text();
  }

  public isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  /**
   * Revoke the current access token.
   */
  public signOut(): void {
    if (this.accessToken) {
      (window as any).google.accounts.oauth2.revoke(this.accessToken, () => {
        console.log('Access token revoked');
      });
      this.accessToken = null;
    }
  }
}

export const googleDriveService = new GoogleDriveService();
