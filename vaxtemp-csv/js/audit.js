// js/audit.js
// Módulo de Trilha de Auditoria Imutável (URS-05 | ALCOA+ | FDA 21 CFR Part 11)

import { getData, saveData } from './storage.js';

/**
 * Registra um evento na trilha de auditoria.
 * Não possui métodos de edição ou exclusão para garantir Integridade de Dados.
 */
export function logAudit({ user, action, target = '-', oldValue = '-', newValue = '-', reason = '-' }) {
  const logs = getData('AUDIT');
  const now = new Date();

  const entry = {
    id: `AUD-${String(logs.length + 1).padStart(4, '0')}`,
    timestampISO: now.toISOString(),
    timestampBR: now.toLocaleString('pt-BR'),
    user: user || 'SISTEMA',
    action,
    target,
    oldValue: String(oldValue),
    newValue: String(newValue),
    reason: reason || '-'
  };

  logs.push(entry);
  saveData('AUDIT', logs);
  return entry;
}

/**
 * Retorna todos os logs em ordem do mais recente para o mais antigo.
 */
export function getAuditLogs() {
  const logs = getData('AUDIT');
  return [...logs].reverse();
}