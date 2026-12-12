// temperature.js
// Módulo de Monitoramento de Câmara Fria de Vacinas (2.0°C a 8.0°C)
// Atende: URS-03, URS-04, URS-05, URS-06, URS-07 | ALCOA+ | IN 134/2022

import { getData, saveData, getSession } from './storage.js';
import { logAudit } from './audit.js';
import { verifyElectronicSignature } from './auth.js';
import { openDeviationFromExcursion } from './deviations.js';

export const MIN_TEMP = 2.0;
export const MAX_TEMP = 8.0;

export const CHAMBERS = [
  'Câmara Fria 01 - Vacinas',
  'Câmara Fria 02 - Imunobiológicos',
  'Câmara Fria 03 - Contingência'
];

/**
 * Retorna todos os registros de temperatura (mais recentes primeiro)
 */
export function getTemperatureRecords() {
  const records = getData('TEMPERATURES') || [];
  return [...records].reverse();
}

/**
 * Registra nova leitura de temperatura (URS-03 e URS-04)
 * Se sair da faixa 2°C - 8°C, dispara alerta de excursão e abre desvio automático.
 */
export function registerTemperature({ chamber, value, notes = '' }) {
  const current = getSession();
  if (!current) {
    return { ok: false, message: 'Sessão expirada. Faça login novamente.' };
  }

  const numericValue = Number(String(value).replace(',', '.'));
  if (Number.isNaN(numericValue) || numericValue < -50 || numericValue > 60) {
    return { ok: false, message: 'Informe uma temperatura válida (ex: 4.5).' };
  }

  const isExcursion = numericValue < MIN_TEMP || numericValue > MAX_TEMP;
  const status = isExcursion ? 'EXCURSAO' : 'CONFORME';

  const records = getData('TEMPERATURES') || [];
  const nextNumber = String(records.length + 1).padStart(4, '0');

  const newRecord = {
    id: `TEMP-${nextNumber}`,
    chamber,
    value: numericValue,
    originalValue: numericValue,
    status,
    notes: notes.trim(),
    recordedBy: current.username,
    recordedByName: current.name,
    timestamp: new Date().toISOString(),
    corrected: false,
    correctionReason: '',
    lastCorrectedBy: null,
    lastCorrectedAt: null
  };

  records.push(newRecord);
  saveData('TEMPERATURES', records);

  logAudit({
    user: current.username,
    action: isExcursion ? 'REGISTRO_EXCURSAO' : 'REGISTRO_TEMPERATURA',
    target: `${newRecord.id} (${chamber})`,
    newValue: `${numericValue.toFixed(1)}°C (${status})`,
    reason: notes.trim() || 'Leitura de rotina registrada'
  });

  // Integração automática: excursão abre desvio no módulo de Qualidade
  let autoDeviation = null;
  if (isExcursion) {
    autoDeviation = openDeviationFromExcursion(newRecord);
  }

  return {
    ok: true,
    record: newRecord,
    isExcursion,
    autoDeviation
  };
}

/**
 * Corrige uma leitura registrada SEM apagar o dado original (ALCOA+ / URS-05 e URS-07)
 * Exige perfil ADMIN, justificativa obrigatória e Assinatura Eletrônica.
 */
export function correctTemperature({ recordId, newValue, reason, password }) {
  const current = getSession();
  if (!current) {
    return { ok: false, message: 'Sessão expirada. Faça login novamente.' };
  }

  if (current.role !== 'ADMIN') {
    logAudit({
      user: current.username,
      action: 'ACESSO_NEGADO_CORRECAO',
      target: recordId,
      reason: 'Operador tentou alterar registro sem permissão de ADMIN (URS-05)'
    });
    return { ok: false, message: 'Acesso negado: apenas Administrador pode corrigir registros.' };
  }

  const numericValue = Number(String(newValue).replace(',', '.'));
  if (Number.isNaN(numericValue) || numericValue < -50 || numericValue > 60) {
    return { ok: false, message: 'Informe um novo valor de temperatura válido.' };
  }

  if (!reason || reason.trim().length < 10) {
    return { ok: false, message: 'A justificativa da correção deve ter pelo menos 10 caracteres (ALCOA+).' };
  }

  // Valida Assinatura Eletrônica antes de gravar a alteração
  const signature = verifyElectronicSignature(
    password,
    `Correção de temperatura no registro ${recordId}`
  );
  if (!signature.ok) {
    return signature;
  }

  const records = getData('TEMPERATURES') || [];
  const index = records.findIndex(r => r.id === recordId);

  if (index === -1) {
    return { ok: false, message: 'Registro de temperatura não encontrado.' };
  }

  const oldValue = records[index].value;
  const newStatus = (numericValue < MIN_TEMP || numericValue > MAX_TEMP) ? 'EXCURSAO' : 'CONFORME';

  records[index].value = numericValue;
  records[index].status = newStatus;
  records[index].corrected = true;
  records[index].correctionReason = reason.trim();
  records[index].lastCorrectedBy = current.username;
  records[index].lastCorrectedAt = new Date().toISOString();

  saveData('TEMPERATURES', records);

  logAudit({
    user: current.username,
    action: 'CORRECAO_TEMPERATURA',
    target: `${recordId} (${records[index].chamber})`,
    oldValue: `${oldValue.toFixed(1)}°C`,
    newValue: `${numericValue.toFixed(1)}°C (${newStatus})`,
    reason: reason.trim()
  });

  return { ok: true, record: records[index] };
}