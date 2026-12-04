import { describe, it, expect } from 'vitest';
import {
  scanFormulas, planParagraph, assignNames, createNamer, normalizeTypography, wrapFormula, flattenRuns,
} from './docxMath';

describe('scanFormulas', () => {
  it('distingue $$ (LaTeX) de $$$ (AsciiMath)', () => {
    expect(scanFormulas('a $$x^2$$ b $$$y/2$$$')).toEqual([
      { start: 2,  end: 9,  mode: 'tex',       source: 'x^2' },
      { start: 12, end: 21, mode: 'asciimath', source: 'y/2' },
    ]);
  });

  it('no deja un $ suelto en $$$a$$$', () => {
    expect(scanFormulas('$$$a$$$')).toEqual([{ start: 0, end: 7, mode: 'asciimath', source: 'a' }]);
  });

  it('lee $$a$$$$b$$ como dos fórmulas LaTeX', () => {
    const found = scanFormulas('$$a$$$$b$$');
    expect(found.map(f => [f.mode, f.source])).toEqual([['tex', 'a'], ['tex', 'b']]);
  });

  it('ignora los delimitadores sin cerrar y los vacíos', () => {
    expect(scanFormulas('cuesta $$ 5 y nada más')).toEqual([]);
    expect(scanFormulas('$$$$')).toEqual([]);
    expect(scanFormulas('a $$  $$ b')).toEqual([]);
  });

  it('no trata un solo $ como delimitador', () => {
    expect(scanFormulas('cuesta $5 o $x$')).toEqual([]);
  });
});

describe('planParagraph', () => {
  it('devuelve null si el párrafo no tiene fórmulas', () => {
    expect(planParagraph(['texto ', 'normal'])).toBeNull();
  });

  it('es display si no hay nada delante, aunque lleve el número detrás', () => {
    const { formulas } = planParagraph(['$$ x^2 $$ (1)']);
    expect(formulas[0]).toMatchObject({ display: true, source: 'x^2', label: '1' });
  });

  it('es inline si hay texto delante, y entonces no lee etiquetas', () => {
    const { formulas } = planParagraph(['la constante $$k$$ (2) veces']);
    expect(formulas[0]).toMatchObject({ display: false, label: null });
  });

  it('una fórmula anterior cuenta como contenido delante', () => {
    const { formulas } = planParagraph(['$$a$$ y $$b$$']);
    expect(formulas.map(f => f.display)).toEqual([true, false]);
  });

  it('acepta etiquetas con corchetes y con puntos', () => {
    expect(planParagraph(['$$$ f(x) $$$[4]']).formulas[0].label).toBe('4');
    expect(planParagraph(['$$ y $$ (3.2)']).formulas[0].label).toBe('3.2');
  });

  it('encuentra la fórmula aunque Word la parta entre varios runs', () => {
    const plan = planParagraph(['Antes $', '$x', '^2$$ después']);
    expect(plan.formulas).toHaveLength(1);
    expect(plan.formulas[0]).toMatchObject({ source: 'x^2', run: 0, raw: '$$x^2$$' });
    const texts = plan.items.filter(i => i.type === 'text').map(i => i.text);
    expect(texts).toEqual(['Antes ', ' después']);
  });

  it('conserva los runs sin texto (dibujos, campos)', () => {
    const plan = planParagraph(['a ', '', '$$x$$']);
    expect(plan.items.some(i => i.run === 1 && i.whole)).toBe(true);
  });

  it('deshace la tipografía de la autocorrección en el código', () => {
    const { formulas } = planParagraph(['$$ a – b “c” $$']);
    expect(formulas[0].source).toBe('a - b "c"');
  });
});

describe('assignNames', () => {
  const f = (label = null) => ({ label });

  it('numera de 1 a n en orden', () => {
    expect(assignNames([f(), f(), f()]).map(x => x.name)).toEqual(['1', '2', '3']);
  });

  it('la etiqueta escrita a mano gana y el contador se la salta', () => {
    expect(assignNames([f(), f('2'), f(), f()]).map(x => x.name)).toEqual(['1', '2', '3', '4']);
    expect(assignNames([f(), f('1'), f()]).map(x => x.name)).toEqual(['2', '1', '3']);
  });

  it('respeta los nombres ya usados en una pasada anterior', () => {
    expect(assignNames([f(), f()], ['1', '2']).map(x => x.name)).toEqual(['3', '4']);
  });

  it('una fórmula que falla no gasta número', () => {
    const fs = [f(), f(), f('3'), f()];
    const namer = createNamer(fs);
    const names = fs.map((x, i) => {
      const name = namer.name(x);
      if (i !== 0) namer.commit(x);          // la primera falla
      return i === 0 ? null : name;
    });
    expect(names).toEqual([null, '1', '3', '2']);
  });
});

describe('utilidades', () => {
  it('wrapFormula y scanFormulas son inversos', () => {
    for (const mode of ['tex', 'asciimath']) {
      const [hit] = scanFormulas(wrapFormula('x^2', mode));
      expect(hit).toMatchObject({ mode });
      expect(hit.source.trim()).toBe('x^2');
    }
  });

  it('normalizeTypography convierte comillas, rayas y espacios duros', () => {
    expect(normalizeTypography('‘a’ — b… c')).toBe("'a' - b... c");
  });

  it('flattenRuns guarda la posición de cada run', () => {
    expect(flattenRuns(['ab', '', 'c'])).toEqual({
      text: 'abc',
      spans: [{ run: 0, start: 0, end: 2 }, { run: 1, start: 2, end: 2 }, { run: 2, start: 2, end: 3 }],
    });
  });
});
