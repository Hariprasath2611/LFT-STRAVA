/**
 * Reusable Firebase ID-token provider for backend API requests.
 * Always retrieves tokens via Firebase SDK and never exposes refresh tokens to the API.
 */
export interface FirebaseTokenProvider {
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
}
