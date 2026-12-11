// Genera samples/Lanzamiento.hitonexo con identificadores fijos (estables entre versiones).
import { writeFileSync } from 'node:fs';

const node = (id, label, text, x, y, color, shape = 'rounded', width = 190, height = 76) => ({ id, label, text, x, y, width, height, color, shape, groupId: null });
const edge = (id, from, to, label = '', style = 'solid', arrow = 'end') => ({ id, from, to, label, style, arrow });
const item = (id, kind, phaseId, name, start, end, status, progress = 0, owner = '') => ({ id, kind, phaseId, name, start, end, status, progress, owner, notes: '' });

const doc = {
  format: 'hitonexo',
  schemaVersion: 1,
  app: { name: 'HitoNexo', version: '0.1.0' },
  project: { id: 'prj_lanzamiento', name: 'Lanzamiento', createdAt: '2026-12-11T09:00:00.000Z', updatedAt: '2026-12-11T09:00:00.000Z' },
  boards: [
    {
      id: 'brd_mapa_lanzamiento', type: 'nodemap', name: 'Mapa del lanzamiento', revision: 1,
      groups: [],
      nodes: [
        node('nod_objetivo', 'Lanzamiento v1', 'Objetivo: salida pública en marzo', 420, 220, '#e8c547', 'ellipse', 220, 96),
        node('nod_producto', 'Producto', 'Versión estable y probada', 60, 40, '#5ec8d8'),
        node('nod_marketing', 'Marketing', 'Web, campaña y prensa', 60, 400, '#e98a5b'),
        node('nod_soporte', 'Soporte', 'Documentación y canal de ayuda', 820, 40, '#8fd16a'),
        node('nod_ventas', 'Ventas', 'Precios y primeros clientes', 820, 400, '#b58cf0'),
        node('nod_beta', 'Beta privada', '50 usuarios de prueba', 60, -140, '#5ec8d8', 'rect'),
        node('nod_web', 'Página de lanzamiento', '', 60, 580, '#e98a5b', 'rect'),
        node('nod_docs', 'Guía de usuario', '', 820, -140, '#8fd16a', 'rect'),
        node('nod_riesgo', '¿Retraso de la beta?', 'Riesgo a vigilar', 440, -140, '#f06d8c', 'diamond', 180, 96),
      ],
      edges: [
        edge('edg_prod_obj', 'nod_producto', 'nod_objetivo', 'bloquea'),
        edge('edg_mkt_obj', 'nod_marketing', 'nod_objetivo', 'impulsa'),
        edge('edg_obj_sop', 'nod_objetivo', 'nod_soporte', 'requiere'),
        edge('edg_obj_ven', 'nod_objetivo', 'nod_ventas', 'habilita'),
        edge('edg_beta_prod', 'nod_beta', 'nod_producto', 'valida'),
        edge('edg_web_mkt', 'nod_web', 'nod_marketing'),
        edge('edg_docs_sop', 'nod_docs', 'nod_soporte'),
        edge('edg_riesgo_beta', 'nod_riesgo', 'nod_beta', 'afecta', 'dashed'),
      ],
    },
    {
      id: 'brd_hoja_ruta', type: 'roadmap', name: 'Hoja de ruta', revision: 1,
      phases: [
        { id: 'phs_preparacion', name: 'Preparación', color: '#5ec8d8' },
        { id: 'phs_beta', name: 'Beta', color: '#e8c547' },
        { id: 'phs_salida', name: 'Salida', color: '#e98a5b' },
      ],
      items: [
        item('tsk_alcance', 'task', 'phs_preparacion', 'Cerrar alcance', '2027-01-04', '2027-01-15', 'done', 100, 'Producto'),
        item('tsk_diseno', 'task', 'phs_preparacion', 'Diseño final', '2027-01-18', '2027-01-29', 'in_progress', 60, 'Diseño'),
        item('mil_beta', 'milestone', 'phs_beta', 'Beta privada abierta', '2027-02-01', '2027-02-01', 'todo'),
        item('tsk_feedback', 'task', 'phs_beta', 'Recoger feedback', '2027-02-01', '2027-02-19', 'todo', 0, 'Soporte'),
        item('tsk_campana', 'task', 'phs_salida', 'Campaña de lanzamiento', '2027-02-15', '2027-03-05', 'todo', 0, 'Marketing'),
        item('mil_lanzamiento', 'milestone', 'phs_salida', 'Lanzamiento público', '2027-03-08', '2027-03-08', 'todo'),
      ],
      dependencies: [
        { id: 'dep_alcance_diseno', from: 'tsk_alcance', to: 'tsk_diseno', type: 'finish_to_start' },
        { id: 'dep_diseno_beta', from: 'tsk_diseno', to: 'mil_beta', type: 'finish_to_start' },
        { id: 'dep_beta_feedback', from: 'mil_beta', to: 'tsk_feedback', type: 'finish_to_start' },
        { id: 'dep_feedback_lanz', from: 'tsk_feedback', to: 'mil_lanzamiento', type: 'finish_to_start' },
        { id: 'dep_campana_lanz', from: 'tsk_campana', to: 'mil_lanzamiento', type: 'finish_to_start' },
      ],
    },
  ],
};
writeFileSync(new URL('../samples/Lanzamiento.hitonexo', import.meta.url), JSON.stringify(doc, null, 2) + '\n');
console.log('samples/Lanzamiento.hitonexo generado');
