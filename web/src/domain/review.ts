/**
 * Avis sur les stores (App Store, Google Play) : seulement un bouton dans les réglages de
 * l'espace parents (code). Aucune invitation automatique : Apple interdit les demandes
 * d'avis faites maison (règle 5.6.1).
 */

/** Page d'avis du store : Apple ouvre l'écran « Rédiger un avis », Google la fiche de l'appli. */
export function reviewUrl(platform: string): string | undefined {
  if (platform === 'ios') return 'https://apps.apple.com/app/id6834579327?action=write-review';
  if (platform === 'android') return 'https://play.google.com/store/apps/details?id=fr.dinolearn.app';
  return undefined;
}
