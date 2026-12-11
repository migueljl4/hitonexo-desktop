import { describe, expect, it } from 'vitest';
import { newNodeMapBoard, newRoadmapBoard } from '../../src/model/format';
import { applyBoardOps, BoardOp } from '../../src/model/ops';
import { NodeMapBoard, RoadmapBoard } from '../../src/model/types';

function road(ops: BoardOp[]): RoadmapBoard {
  const r = applyBoardOps(newRoadmapBoard('R'), ops);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.board;
}
const base: BoardOp[] = [
  { op: 'add_phase', id: 'f1', name: 'Fase 1' },
  { op: 'add_task', id: 't1', name: 'A', start: '2027-01-04', end: '2027-01-08', phaseId: 'f1' },
  { op: 'add_task', id: 't2', name: 'B', start: '2027-01-11', end: '2027-01-15', phaseId: 'f1' },
  { op: 'add_milestone', id: 'm1', name: 'Hito', date: '2027-01-18', phaseId: 'f1' },
  { op: 'add_dependency', id: 'd1', from: 't1', to: 't2' },
  { op: 'add_dependency', id: 'd2', from: 't2', to: 'm1' },
];

describe('hoja de ruta', () => {
  it('crea fases, tareas, hitos y dependencias', () => {
    const b = road(base);
    expect(b.items.map((i) => [i.id, i.kind, i.start, i.end])).toEqual([
      ['t1', 'task', '2027-01-04', '2027-01-08'],
      ['t2', 'task', '2027-01-11', '2027-01-15'],
      ['m1', 'milestone', '2027-01-18', '2027-01-18'],
    ]);
    expect(b.dependencies).toHaveLength(2);
  });

  it('rechaza fechas inválidas, fin antes de inicio y referencias inexistentes', () => {
    const b = road(base);
    const r = applyBoardOps(b, [
      { op: 'add_task', name: 'X', start: '2027-02-30', end: '2027-03-01' },
      { op: 'update_item', id: 't1', end: '2027-01-01' },
      { op: 'add_dependency', from: 't1', to: 'nada' },
      { op: 'add_task', name: 'Y', start: '2027-01-01', end: '2027-01-02', phaseId: 'fantasma' },
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => [e.index, e.code])).toEqual([
      [0, 'INVALID_DATE'],
      [1, 'INVALID_DATE'],
      [2, 'UNKNOWN_REFERENCE'],
      [3, 'UNKNOWN_REFERENCE'],
    ]);
  });

  it('detecta ciclos y dependencias duplicadas', () => {
    const b = road(base);
    const cyc = applyBoardOps(b, [{ op: 'add_dependency', from: 'm1', to: 't1' }]);
    expect(!cyc.ok && cyc.errors[0].code).toBe('DEPENDENCY_CYCLE');
    const dup = applyBoardOps(b, [{ op: 'add_dependency', from: 't1', to: 't2' }]);
    expect(!dup.ok && dup.errors[0].code).toBe('DUPLICATE_ID');
  });

  it('mover un hito con "date" y borrar un elemento borra sus dependencias', () => {
    const b = road([...base, { op: 'update_item', id: 'm1', date: '2027-02-01' }, { op: 'delete_item', id: 't2' }]);
    expect(b.items.find((i) => i.id === 'm1')!.start).toBe('2027-02-01');
    expect(b.dependencies).toHaveLength(0);
  });

  it('borrar una fase deja sus tareas sin fase; move_item cambia de fase y orden', () => {
    let b = road([...base, { op: 'add_phase', id: 'f2', name: 'Fase 2' }, { op: 'move_item', id: 't1', phaseId: 'f2' }]);
    expect(b.items.find((i) => i.id === 't1')!.phaseId).toBe('f2');
    b = road([...base, { op: 'delete_phase', id: 'f1' }]);
    expect(b.items.every((i) => i.phaseId === null)).toBe(true);
  });

  it('no permite operaciones de mapa en una hoja de ruta', () => {
    const r = applyBoardOps(road(base), [{ op: 'add_node', label: 'x' }]);
    expect(!r.ok && r.errors[0].code).toBe('WRONG_BOARD_TYPE');
  });
});

describe('grupos y distribución automática', () => {
  const map = (): NodeMapBoard => {
    const r = applyBoardOps(newNodeMapBoard('M'), [
      { op: 'add_node', id: 'a', label: 'A', x: 0, y: 0 },
      { op: 'add_node', id: 'b', label: 'B', x: 0, y: 0 },
      { op: 'add_node', id: 'c', label: 'C', x: 0, y: 0 },
      { op: 'add_edge', from: 'a', to: 'b' },
      { op: 'add_edge', from: 'b', to: 'c' },
    ]);
    if (!r.ok) throw new Error();
    return r.board;
  };

  it('agrupa y desagrupa', () => {
    const r = applyBoardOps(map(), [{ op: 'add_group', id: 'g', label: 'G', nodeIds: ['a', 'b'] }]);
    expect(r.ok && r.board.nodes.filter((n) => n.groupId === 'g').length).toBe(2);
    if (!r.ok) return;
    const u = applyBoardOps(r.board, [{ op: 'delete_group', id: 'g' }]);
    expect(u.ok && u.board.nodes.every((n) => n.groupId === null) && u.board.groups.length === 0).toBe(true);
  });

  it('la distribución automática separa los nodos y sigue el sentido de las conexiones', () => {
    const r = applyBoardOps(map(), [{ op: 'auto_layout', direction: 'LR' }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [a, b, c] = r.board.nodes;
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    const tb = applyBoardOps(map(), [{ op: 'auto_layout', direction: 'TB' }]);
    if (!tb.ok) throw new Error();
    expect(tb.board.nodes[0].y).toBeLessThan(tb.board.nodes[2].y);
  });

  it('los nodos sin posición se colocan sin solaparse', () => {
    const r = applyBoardOps(map(), [{ op: 'add_node', label: 'X' }, { op: 'add_node', label: 'Y' }]);
    if (!r.ok) throw new Error();
    const [x, y] = r.board.nodes.slice(-2);
    expect(x.x).toBeGreaterThan(100);
    expect(y.y).toBeGreaterThan(x.y + x.height - 1);
  });
});
