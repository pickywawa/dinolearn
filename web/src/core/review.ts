import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { reviewUrl } from '../domain/review';

/** Il n'y a une page d'avis que dans l'appli iOS / Android, pas sur le site. */
export const canReview = () => reviewUrl(Capacitor.getPlatform()) !== undefined;

/** Ouvre la page d'avis du store. */
export async function openReview() {
  const url = reviewUrl(Capacitor.getPlatform());
  if (url) await AppLauncher.openUrl({ url });
}
