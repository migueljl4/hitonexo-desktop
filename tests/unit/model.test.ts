import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { newProject, parseProject, serializeProject, FormatError, newNodeMapBoard } from '../../src/model/format';
import { applyMapOps, duplicateOps } from '../../src/model/ops';
import { NodeMapBoard } from '../../src/model/types';
import { isValidDate } from '../../src/model/util';

function sampleMap(): NodeMapBoard {
  const b = newNodeMapBoard('Prueba');
  const r = applyMapOps(b, [
    { op: 'add_node', id: 'a', label: 'A', x: 0, y: 0 },
    { op: 'add_node', id: 'b', label: 'B', x: 300, y: 0 },
    { op: 'add_edge', id: 'ab', from: 'a', to: 'b', label: 'depende' },
  ]);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.board;
}

describe('formato .hitonexo', () => {
  it('guarda y vuelve a leer sin perder datos', () => {
    const doc = newProject('Demo');
    doc.boards = [sampleMap()];
    const text = serializeProject(doc, '0.1.0');
    const back = parseProject(text);
    expect(back.boards).toEqual(doc.boards);
    expect(back.project.id).toBe(doc.project.id);
    expect(JSON.parse(text).schemaVersion).toBe(1);
  });

  it('conserva las hojas de ruta aunque aún no tengan editor', () => {
    const text = JSON.stringify({
      format: 'hitonexo', schemaVersion: 1, project: { id: 'p1', name: 'X' },
      boards: [{ id: 'r1', type: 'roadmap', name: 'Plan', revision: 3, phases: [{ id: 'f1', name: 'Fase', color: '#5ec8d8' }],
        items: [
          { id: 't1', kind: 'task', phaseId: 'f1', name: 'T1', start: '2027-01-04', end: '2027-01-15', status: 'in_progress', progress: 40, owner: '', notes: '' },
          { id: 'm1', kind: 'milestone', phaseId: 'f1', name: 'M1', start: '2027-01-20', end: '2027-01-20', status: 'todo', progress: 0, owner: '', notes: '' },
        ],
        dependencies: [{ id: 'd1', from: 't1', to: 'm1', type: 'finish_to_start' }] }],
    });
    const doc = parseProject(text);
    const again = parseProject(serializeProject(doc, '0.1.0'));
    expect(again.boards[0]).toEqual(doc.boards[0]);
    expect((again.boards[0] as any).items[0].start).toBe('2027-01-04');
    expect((again.boards[0] as any).dependencies[0]).toMatchObject({ from: 't1', to: 'm1' });
  });

  it('rechaza archivos corruptos con mensajes claros', () => {
    expect(() => parseProject('{no es json')).toThrow(FormatError);
    expect(() => parseProject(JSON.stringify({ format: 'otro', schemaVersion: 1, project: {}, boards: [] }))).toThrow(/format/);
    expect(() => parseProject(JSON.stringify({ format: 'hitonexo', schemaVersion: 99, project: {}, boards: [] }))).toThrow(/más reciente/);
    const badEdge = { format: 'hitonexo', schemaVersion: 1, project: { id: 'p' }, boards: [{ id: 'b', type: 'nodemap', nodes: [], edges: [{ id: 'e', from: 'x', to: 'y' }] }] };
    expect(() => parseProject(JSON.stringify(badEdge))).toThrow(/inexistente/);
    const dup = { format: 'hitonexo', schemaVersion: 1, project: { id: 'p' }, boards: [{ id: 'b', type: 'nodemap', nodes: [{ id: 'b', x: 0, y: 0 }], edges: [] }] };
    expect(() => parseProject(JSON.stringify(dup))).toThrow(/duplicado/);
  });

  it('lee el ejemplo incluido', () => {
    const doc = parseProject(readFileSync('samples/Lanzamiento.hitonexo', 'utf8'));
    expect(doc.boards.length).toBeGreaterThan(0);
  });
});

describe('operaciones del mapa de nodos', () => {
  it('aplica un lote y no modifica el original', () => {
    const b = sampleMap();
    const r = applyMapOps(b, [{ op: 'update_node', id: 'a', label: 'A2', x: 10 }, { op: 'delete_edge', id: 'ab' }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.nodes[0]).toMatchObject({ label: 'A2', x: 10 });
    expect(r.board.edges).toHaveLength(0);
    expect(b.edges).toHaveLength(1);
  });

  it('rechaza el lote completo si una operación falla', () => {
    const b = sampleMap();
    const r = applyMapOps(b, [
      { op: 'add_node', id: 'c', label: 'C' },
      { op: 'add_edge', from: 'c', to: 'zzz' },
      { op: 'add_node', id: 'a' },
      { op: 'update_node', id: 'b', color: 'rojo' },
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.code)).toEqual(['UNKNOWN_REFERENCE', 'DUPLICATE_ID', 'INVALID_FIELD']);
  });

  it('borrar un nodo borra sus conexiones', () => {
    const r = applyMapOps(sampleMap(), [{ op: 'delete_node', id: 'a' }]);
    expect(r.ok && r.board.edges.length).toBe(0);
  });

  it('duplica nodos con sus conexiones internas', () => {
    const b = sampleMap();
    const { ops, newIds } = duplicateOps(b, ['a', 'b']);
    const r = applyMapOps(b, ops);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.nodes).toHaveLength(4);
    expect(r.board.edges).toHaveLength(2);
    expect(r.board.edges[1]).toMatchObject({ from: newIds[0], to: newIds[1], label: 'depende' });
  });

  it('valida fechas de calendario', () => {
    expect(isValidDate('2027-02-28')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-13-01')).toBe(false);
  });
});
