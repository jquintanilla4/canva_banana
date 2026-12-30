import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import { scopeWorkspaceCss } from '../../scopeCss';

describe('distributed workspace CSS', () => {
  it('scopes reset, tokens and utilities while retaining global property registrations', () => {
    const result = postcss.parse(scopeWorkspaceCss('@property --tw-x { syntax: "*"; inherits: false; } @layer theme, base, utilities; @layer theme { :root, :host { --color-red: red; } } @layer base { html { margin: 0 } } .flex { display: flex; }'));
    expect(result.nodes.map(node => node.type === 'atrule' ? node.name : node.type)).toEqual(['property', 'scope']);
    expect(result.toString()).toContain('canva-banana-utilities');
    expect(result.toString()).toContain(':scope');
    expect(result.toString()).not.toContain(':root');
  });

  it('keeps every React Flow rule inside the workspace scope and clear of page selectors', () => {
    const baseCss = readFileSync(createRequire(import.meta.url).resolve('@xyflow/react/base.css'), 'utf8');
    const selectorsOf = (root: postcss.Root) => {
      const selectors: string[] = [];
      root.walkRules(rule => { selectors.push(...rule.selectors); });
      return selectors;
    };
    const original = selectorsOf(postcss.parse(baseCss));
    const result = postcss.parse(scopeWorkspaceCss(baseCss));
    const topLevel = result.nodes.filter(node => node.type !== 'comment');

    expect(topLevel).toHaveLength(1);
    expect(topLevel[0]).toMatchObject({ type: 'atrule', name: 'scope' });
    expect(original).toContain('.react-flow');
    expect(original.filter(selector => /:root|:host|\bhtml\b|\bbody\b/.test(selector))).toEqual([]);
    expect(selectorsOf(result)).toEqual(original);
  });

  it('keeps the React Flow layer private and between the Tailwind reset and utilities', () => {
    const source = readFileSync(join(import.meta.dirname, '../style.css'), 'utf8');
    const layers: string[] = [];
    postcss.parse(scopeWorkspaceCss(source)).walkAtRules('layer', rule => { layers.push(...rule.params.split(/,\s*/)); });

    expect(layers).toEqual([
      'canva-banana-theme', 'canva-banana-base', 'canva-banana-xyflow', 'canva-banana-components', 'canva-banana-utilities',
    ]);
    expect(scopeWorkspaceCss('@layer xyflow { .react-flow { direction: ltr } }')).toContain('@layer canva-banana-xyflow');
  });
});
