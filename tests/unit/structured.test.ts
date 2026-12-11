import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { buildBoard } from '../../src/model/structured';

describe('creación desde datos estructurados', () => {
  it('construye una hoja de ruta con tasks/milestones/items', () => {
    const r = buildBoard({
      type: 'roadmap', name: 'Plan',
      phases: [{ id: 'f', name: 'F' }],
      tasks: [{ id: 't', name: 'T', start: '2027-01-04', end: '2027-01-08', phaseId: 'f' }],
      milestones: [{ id: 'm', name: 'M', date: '2027-01-11', phaseId: 'f' }],
      dependencies: [{ from: 't', to: 'm' }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok || r.board.type !== 'roadmap') return;
    expect(r.board.items.map((i) => i.kind)).toEqual(['task', 'milestone']);
    expect(r.board.dependencies).toHaveLength(1);
  });

  it('informa de cada error con la ruta de la entrada', () => {
    const r = buildBoard({
      type: 'roadmap', name: 'Plan',
      items: [{ name: 'A', start: '2027-13-01', end: '2027-01-02' }, { kind: 'milestone', name: 'B' }],
      dependencies: [{ from: 'x', to: 'y' }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => `${e.path}:${e.code}`)).toEqual(['items[0]:INVALID_DATE', 'items[1]:INVALID_DATE', 'dependencies[0]:UNKNOWN_REFERENCE', 'dependencies[0]:UNKNOWN_REFERENCE']);
  });

  it('mapa sin coordenadas se distribuye; con grupos y referencias', () => {
    const r = buildBoard({
      type: 'nodemap', name: 'M',
      groups: [{ id: 'g', label: 'G' }],
      nodes: [{ id: 'a', label: 'A', groupId: 'g' }, { id: 'b', label: 'B' }],
      edges: [{ from: 'a', to: 'b', label: 'x' }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok || r.board.type !== 'nodemap') return;
    expect(r.board.nodes[0].x).toBeLessThan(r.board.nodes[1].x);
    expect(r.board.nodes[0].groupId).toBe('g');
  });

  it('rechaza mezclar tipos y nombres vacíos', () => {
    const r = buildBoard({ type: 'nodemap', name: '', phases: [{ name: 'x' }] } as any);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.path)).toEqual(['name', 'phases']);
  });
});

describe('adaptador MCP', () => {
  it('expone herramientas con esquemas de entrada', () => {
    const { TOOLS } = createRequire(import.meta.url)('../../mcp/hitonexo-mcp.js');
    expect(TOOLS.length).toBe(8);
    for (const t of TOOLS) {
      expect(t.inputSchema.type).toBe('object');
      expect(t.description.length).toBeGreaterThan(20);
    }
  });
});
