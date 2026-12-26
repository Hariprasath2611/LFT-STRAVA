import * as SecureStore from 'expo-secure-store';
import { logger } from '../logger';

/**
 * SecureStore readiness adapter for hardware-backed token storage (Keychain / Keystore).
 *
 * Milestone 01 implements NO authentication or token persistence logic yet.
 */
export async function checkSecureStoreReadiness(): Promise<boolean> {
  try {
    const available = await SecureStore.isAvailableAsync();
    logger.info('SecureStore availability checked', { available });
    return available;
  } catch (error) {
    logger.error('SecureStore availability check failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
