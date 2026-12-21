/**
 * Citation bornée dans les messages (src/model/excerpt.ts) : un
 * message qui cite un texte venu du fichier n'en garde qu'un extrait
 * de longueur bornée, suivi de « … » quand il a été coupé. Une ligne
 * non reconnue de 200 000 caractères sans espace donnait un message
 * aussi long, qui élargissait la page de l'hôte qui l'affiche. Le
 * texte exporté, lui, reste entier.
 */

import { describe, expect, it } from 'vitest';

import { fromPlantUml } from '../../src/convert/fromPlantUml.ts';
import { exportDocument } from '../../src/index.ts';
import { excerpt, EXCERPT_MAX } from '../../src/model/excerpt.ts';

const LONG = 200_000;

/** Texte PlantUML de classes dont la ligne 3 est `line`. */
const plantUml = (line) => `@startuml\nclass Livre\n${ line }\n@enduml\n`;

// `A` suivi de points seuls se lit comme une relation : le `!` final
// rend la ligne non reconnue
const VARIANTS = {
  points: 'A' + '.'.repeat(LONG) + '!',
  tirets: 'A' + '-'.repeat(LONG),
  lettres: 'A'.repeat(LONG)
};

describe('excerpt', () => {
  it('rend tel quel un texte qui tient dans la borne', () => {
    expect(excerpt('')).toBe('');
    expect(excerpt('   ')).toBe('   ');
    const exact = 'x'.repeat(EXCERPT_MAX);
    expect(excerpt(exact)).toBe(exact);
  });

  it('coupe au-delà de la borne et ajoute « … »', () => {
    const cut = excerpt('x'.repeat(EXCERPT_MAX + 1));
    expect(cut).toBe('x'.repeat(EXCERPT_MAX) + '…');
  });

  it('ne laisse jamais une demi-paire de substitution', () => {
    for (const prefix of [ '', 'x' ]) {
      const cut = excerpt(prefix + '🙂'.repeat(LONG));
      const body = cut.slice(0, -1);
      expect(cut.endsWith('…')).toBe(true);
      expect(body.length).toBeLessThanOrEqual(EXCERPT_MAX);
      expect(body).toBe(prefix + '🙂'.repeat((body.length - prefix.length) / 2));
      expect(/[\uD800-\uDBFF]$/.test(body)).toBe(false);
    }
  });
});

describe('fromPlantUml : citation bornée', () => {
  for (const [ name, line ] of Object.entries(VARIANTS)) {
    it(`ligne non reconnue de ${ LONG } ${ name }`, () => {
      const { warnings } = fromPlantUml(plantUml(line));
      const cited = warnings.filter((warning) => warning.line === 3);
      expect(cited.length).toBeGreaterThan(0);
      for (const warning of warnings) {
        expect(warning.message.length).toBeLessThan(300);
      }
      for (const warning of cited) {
        expect(warning.code).toBe('PLANTUML_UNSUPPORTED');
        expect(Object.keys(warning).sort())
          .toEqual([ 'code', 'line', 'message' ]);
        expect(warning.message)
          .toContain(`« ${ line.slice(0, EXCERPT_MAX) }… »`);
      }
    });
  }

  it('ligne non reconnue faite d’emoji : pas de demi-caractère', () => {
    const { warnings } = fromPlantUml(plantUml('🙂'.repeat(LONG)));
    expect(warnings.some((warning) => warning.line === 3)).toBe(true);
    for (const warning of warnings) {
      expect(warning.message.length).toBeLessThan(300);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(warning.message))
        .toBe(false);
    }
  });

  it('une ligne courte donne le même message qu’avant', () => {
    const line = 'A ??? B';
    const { warnings } = fromPlantUml(plantUml(line));
    expect(warnings).toEqual([ {
      code: 'PLANTUML_UNSUPPORTED',
      message: `ligne 3 non convertie (construction non reconnue : « ${
        line } »)`,
      line: 3
    } ]);
  });

  it('une ligne de la longueur de la borne n’est pas coupée', () => {
    const line = 'A' + '.'.repeat(EXCERPT_MAX - 2) + '!';
    expect(line.length).toBe(EXCERPT_MAX);
    const { warnings } = fromPlantUml(plantUml(line));
    const cited = warnings.filter((warning) => warning.line === 3);
    expect(cited.length).toBeGreaterThan(0);
    for (const warning of cited) {
      expect(warning.message).not.toContain('…');
    }
  });
});

describe('export : citation bornée, fichier entier', () => {
  for (const [ name, line ] of Object.entries(VARIANTS)) {
    const mermaid = `classDiagram\n  class Livre\n  style Livre fill:${
      line }\n`;
    const kept = `style Livre fill:${ line }`;

    it(`plantuml : ligne gardée en commentaire de ${ LONG } ${ name }`,
      async () => {
        const result = await exportDocument({ mermaid },
          { format: 'plantuml' });
        expect(result.content).toContain(`' ${ kept }`);
        const skipped = result.warnings
          .filter((warning) => warning.code === 'EXPORT_LINE_SKIPPED');
        expect(skipped.length).toBe(1);
        expect(skipped[0].message.length).toBeLessThan(300);
        expect(skipped[0].message)
          .toMatch(new RegExp(`« ${ kept.slice(0, 20) }.*… »$`));
        for (const warning of result.warnings) {
          expect(warning.message.length).toBeLessThan(300);
        }
      });

    it(`svg : ligne absente du dessin de ${ LONG } ${ name }`, async () => {
      const result = await exportDocument({ mermaid }, { format: 'svg' });
      const skipped = result.warnings
        .filter((warning) => warning.code === 'EXPORT_LINE_SKIPPED');
      expect(skipped.length).toBe(1);
      expect(skipped[0].message.length).toBeLessThan(300);
      expect(skipped[0].message.endsWith('… »')).toBe(true);
    });
  }

  it('plantuml : une ligne courte donne le même message qu’avant',
    async () => {
      const result = await exportDocument(
        { mermaid: 'classDiagram\n  class A\n  style A fill:#ccc\n' },
        { format: 'plantuml' });
      expect(result.warnings).toContainEqual({
        code: 'EXPORT_LINE_SKIPPED',
        message: 'ligne non convertie, gardée en commentaire : '
          + '« style A fill:#ccc »'
      });
    });
});
