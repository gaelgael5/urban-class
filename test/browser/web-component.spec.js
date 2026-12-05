/**
 * L'élément <urban-class> se définit et affiche son texte d'attente
 * tant qu'aucun diagramme n'est chargé (ticket « Squelette du
 * dépôt »).
 */

import { beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

describe('<urban-class> (squelette)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it("se définit comme custom element", () => {
    expect(customElements.get('urban-class')).toBeDefined();
  });

  it("affiche le texte d'attente dans le Shadow DOM", async () => {
    const element = document.createElement('urban-class');
    document.body.appendChild(element);

    expect(element.shadowRoot).not.toBeNull();
    await expect.poll(() => element.shadowRoot.textContent)
      .toContain('setSource');
    expect(element.shadowRoot.textContent).toContain('urban-class');
  });
});
