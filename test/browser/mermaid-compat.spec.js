/**
 * Compatibilité Mermaid 11 (contrat : import_export.mermaid, méthode
 * exportMermaid) : le texte exporté — avec ou sans les commentaires
 * d'identifiants — est accepté par le vrai Mermaid 11 (dépendance de
 * test seulement, version épinglée), pour chaque fixture partagée des
 * deux genres.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import mermaid from 'mermaid';

import '../../src/index.ts';

const fixtures = import.meta.glob('../fixtures/roundtrip/*/*.mmd', {
  query: '?raw', import: 'default', eager: true
});

beforeAll(() => {
  mermaid.initialize({ startOnLoad: false });
});

/** Accepté par le vrai Mermaid 11 (lève sinon, avec le message). */
async function acceptedByMermaid(text) {
  await expect(mermaid.parse(text)).resolves.toBeTruthy();
}

function mount(text) {
  const element = document.createElement('urban-class');
  document.body.appendChild(element);
  element.setSource({ mermaid: text });
  return element;
}

describe('compatibilité Mermaid 11', () => {
  for (const [ path, text ] of Object.entries(fixtures)) {
    const name = path.split('/').slice(-2).join('/');
    it(`export accepté par Mermaid 11 : ${ name }`, async () => {
      const element = mount(text);
      await acceptedByMermaid(element.exportMermaid());
      await acceptedByMermaid(element.exportMermaid({ withIds: false }));
      element.remove();
    });
  }

  it('withIds: false retire les identifiants %% @… ; le document'
    + ' ne change pas', () => {
    const element = mount('classDiagram\n  %% @r-1\n  A --> B : x\n');
    const bare = element.exportMermaid({ withIds: false });
    expect(bare).not.toContain('%% @');
    expect(bare).toContain('A --> B : x');
    // défaut : les identifiants restent ; la source non plus ne bouge pas
    expect(element.exportMermaid()).toContain('%% @r-1');
    expect(element.getSource().mermaid).toContain('%% @r-1');
    element.remove();
  });
});
